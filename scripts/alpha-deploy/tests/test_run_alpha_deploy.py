#!/usr/bin/env python3
"""Tests for the operator-only alpha deploy host wrapper."""

from __future__ import annotations

import json
import os
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

WRAPPER = Path(__file__).resolve().parents[1] / "run-alpha-deploy.sh"
SECRET_SENTINEL = "SENTINEL_SECRET_VALUE_DO_NOT_PRINT"
APP_ID_SENTINEL = "SENTINEL_APP_ID_DO_NOT_PRINT"
VALID_POLICIES = json.dumps({"data": {"policies": ["alpha-deploy"]}})
VALID_SECRET = json.dumps(
    {
        "data": {
            "data": {
                "app_id": "123456",
                "github_app_pem": "-----BEGIN PRIVATE KEY-----\n" + SECRET_SENTINEL + "\n-----END PRIVATE KEY-----\n",
            }
        }
    }
)


def write_executable(path: Path, content: str):
    path.write_text(content, encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)


def make_fake_bin(root: Path):
    bin_dir = root / "fakebin"
    bin_dir.mkdir()
    real_python = sys.executable
    write_executable(
        bin_dir / "python3",
        """#!/bin/bash
if [[ -n "${FAKE_PYTHON_LOG:-}" ]]; then
  for arg in "$@"; do
    case "${arg}" in
      *"scripts/alpha-deploy/cli.py")
        printf '%s\\n' "$@" > "${FAKE_PYTHON_LOG}"
        if [[ -n "${FAKE_PYTHON_ENV_LOG:-}" ]]; then
          printf 'GIT_TERMINAL_PROMPT=%s\\nGH_PROMPT_DISABLED=%s\\n' "${GIT_TERMINAL_PROMPT:-}" "${GH_PROMPT_DISABLED:-}" > "${FAKE_PYTHON_ENV_LOG}"
        fi
        exit 0
        ;;
    esac
  done
fi
exec __REAL_PYTHON__ "$@"
""".replace("__REAL_PYTHON__", real_python),
    )
    write_executable(
        bin_dir / "git",
        """#!/bin/bash
if [[ "$*" == *"rev-parse --is-inside-work-tree"* ]]; then
  if [[ -n "${FAKE_GIT_NOT_REPO_PATH:-}" && "$*" == *"${FAKE_GIT_NOT_REPO_PATH}"* ]]; then
    exit 1
  fi
  printf 'true\\n'
  exit 0
fi
if [[ "$*" == *"remote get-url origin"* ]]; then
  path=""
  prev=""
  for arg in "$@"; do
    if [[ "${prev}" == "-C" ]]; then
      path="${arg}"
    fi
    prev="${arg}"
  done
  name="${path##*/}"
  if [[ -n "${FAKE_GIT_NO_ORIGIN_REPO:-}" && "${name}" == "${FAKE_GIT_NO_ORIGIN_REPO}" ]]; then
    exit 1
  fi
  if [[ -n "${FAKE_GIT_BAD_ORIGIN_REPO:-}" && "${name}" == "${FAKE_GIT_BAD_ORIGIN_REPO}" ]]; then
    printf 'https://github.com/wrong/%s.git\\n' "${name}"
    exit 0
  fi
  case "${name}" in
    podverse|metaboost) printf 'git@github.com:podverse/%s.git\\n' "${name}" ;;
    k.podcastdj.com|metaboost.cc) printf 'https://github.com/podverse/%s.git\\n' "${name}" ;;
  esac
  exit 0
fi
exit 0
""",
    )
    write_executable(
        bin_dir / "bao",
        """#!/bin/bash
if [[ "${1:-}" == "token" && "${2:-}" == "lookup" ]]; then
  if [[ -n "${FAKE_BAO_TOKEN_FAIL:-}" ]]; then
    exit 1
  fi
  printf '%s\\n' "${FAKE_BAO_POLICIES_JSON}"
  exit 0
fi
if [[ "${1:-}" == "kv" && "${2:-}" == "get" ]]; then
  if [[ -n "${FAKE_BAO_KV_FAIL:-}" ]]; then
    exit 2
  fi
  printf '%s\\n' "${FAKE_BAO_SECRET_JSON}"
  exit 0
fi
exit 1
""",
    )
    write_executable(
        bin_dir / "kubectl",
        """#!/bin/bash
if [[ "${1:-}" == "config" && "${2:-}" == "current-context" ]]; then
  printf '%s\\n' "${FAKE_KUBECTL_CONTEXT-k3s-alpha}"
  exit 0
fi
if [[ "${1:-}" == "config" && "${2:-}" == "view" ]]; then
  printf '%s\\n' "${FAKE_KUBECTL_SERVER-https://api.example.invalid}"
  exit 0
fi
if [[ "${1:-}" == "get" && "${2:-}" == "namespace" ]]; then
  namespace="${3:-}"
  case ",${FAKE_KUBECTL_MISSING_NAMESPACES:-}," in
    *",${namespace},"*) exit 1 ;;
  esac
  printf 'namespace/%s\\n' "${namespace}"
  exit 0
fi
exit 1
""",
    )
    for name in ("jq", "openssl", "curl", "node", "npm"):
        write_executable(bin_dir / name, "#!/bin/bash\nexit 0\n")
    return bin_dir


def make_repos(root: Path, names=("podverse", "metaboost", "k.podcastdj.com", "metaboost.cc")):
    repos = root / "repos"
    repos.mkdir()
    for name in names:
        (repos / name).mkdir()
    return repos


class RunAlphaDeployTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.fake_bin = make_fake_bin(self.root)

    def base_env(self, **extra):
        env = dict(os.environ)
        env["PATH"] = str(self.fake_bin)
        env["FAKE_BAO_POLICIES_JSON"] = VALID_POLICIES
        env["FAKE_BAO_SECRET_JSON"] = VALID_SECRET
        env.pop("ORG_SANDBOX_CONTAINER", None)
        env.pop("container", None)
        env.pop("KUBERNETES_SERVICE_HOST", None)
        env.update(extra)
        return env

    def run_direct(self, args, env=None):
        return subprocess.run(
            ["/bin/bash", str(WRAPPER), *args],
            env=env or self.base_env(),
            text=True,
            capture_output=True,
            check=False,
        )

    def run_sourced(self, args, repos, env=None):
        command = """
source "$1"
is_inside_container() { return 1; }
unset ORG_SANDBOX_CONTAINER container KUBERNETES_SERVICE_HOST
REPOS_ROOT="$2"
shift 2
main "$@"
"""
        env = env or self.base_env()
        return subprocess.run(
            ["/bin/bash", "-c", command, "bash", str(WRAPPER), str(repos), *args],
            env=env,
            text=True,
            capture_output=True,
            check=False,
        )

    def test_help_lists_supported_subcommands(self):
        result = self.run_direct(["--help"])
        self.assertEqual(result.returncode, 0, result.stderr)
        for word in ("preflight", "prepare-notes", "stitch-notes", "ship", "operator-only"):
            self.assertIn(word, result.stdout.lower())

    def test_refuses_org_sandbox_flag(self):
        result = self.run_direct(
            ["preflight"], env=self.base_env(ORG_SANDBOX_CONTAINER="1")
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("inside org-sandbox/container", result.stderr)
        self.assertIn("operator-only", result.stderr)

    def test_refuses_container_marker_environment(self):
        result = self.run_direct(
            ["preflight"], env=self.base_env(container="docker")
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("inside org-sandbox/container", result.stderr)

    def test_missing_tooling_lists_every_missing_command(self):
        empty_bin = self.root / "empty-bin"
        empty_bin.mkdir()
        repos = make_repos(self.root)
        result = self.run_sourced(
            ["preflight"], repos, env=self.base_env(PATH=str(empty_bin))
        )
        self.assertNotEqual(result.returncode, 0)
        for tool in ("python3", "git", "jq", "kubectl", "bao", "openssl", "curl", "node", "npm"):
            self.assertIn(tool, result.stderr)
        self.assertIn("Nix dev shell", result.stderr)
        self.assertIn("direnv", result.stderr)

    def test_openbao_missing_policy_refused_without_printing_secret(self):
        repos = make_repos(self.root)
        env = self.base_env(
            FAKE_BAO_POLICIES_JSON=json.dumps({"data": {"policies": ["workstation-mitch"]}})
        )
        result = self.run_sourced(["preflight"], repos, env=env)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("openbao-operator", result.stderr)
        self.assertIn("alpha-deploy", result.stderr)
        self.assertNotIn(SECRET_SENTINEL, result.stdout + result.stderr)
        self.assertNotIn("BEGIN PRIVATE KEY", result.stdout + result.stderr)

    def test_openbao_missing_key_refused_without_printing_secret(self):
        repos = make_repos(self.root)
        secret = json.dumps({"data": {"data": {"app_id": APP_ID_SENTINEL}}})
        result = self.run_sourced(
            ["preflight"], repos, env=self.base_env(FAKE_BAO_SECRET_JSON=secret)
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("github_app_pem", result.stderr)
        self.assertNotIn(APP_ID_SENTINEL, result.stdout + result.stderr)
        self.assertNotIn(SECRET_SENTINEL, result.stdout + result.stderr)

    def test_missing_sibling_checkouts_are_named(self):
        repos = make_repos(self.root, names=("podverse",))
        result = self.run_sourced(["preflight"], repos)
        self.assertNotEqual(result.returncode, 0)
        for name in ("metaboost", "k.podcastdj.com", "metaboost.cc"):
            self.assertIn(str(repos / name), result.stderr)

    def test_wrong_sibling_origin_is_named(self):
        repos = make_repos(self.root)
        result = self.run_sourced(
            ["preflight"],
            repos,
            env=self.base_env(FAKE_GIT_BAD_ORIGIN_REPO="metaboost"),
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("wrong/metaboost", result.stderr)
        self.assertIn("podverse/metaboost", result.stderr)

    def test_kubectl_context_server_and_namespaces_required(self):
        repos = make_repos(self.root)
        result = self.run_sourced(
            ["preflight"],
            repos,
            env=self.base_env(
                FAKE_KUBECTL_CONTEXT="",
                FAKE_KUBECTL_SERVER="",
                FAKE_KUBECTL_MISSING_NAMESPACES="podverse-alpha,metaboost-alpha",
            ),
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("current-context is empty", result.stderr)
        self.assertIn("cluster server is empty", result.stderr)
        self.assertIn("podverse-alpha", result.stderr)
        self.assertIn("metaboost-alpha", result.stderr)

    def test_success_hands_off_to_engine_with_args_preserved(self):
        repos = make_repos(self.root)
        log = self.root / "python-args.log"
        args = [
            "ship",
            "--product",
            "metaboost",
            "--notes-worktree",
            "metaboost=/tmp/notes",
            "--dry-run",
        ]
        result = self.run_sourced(
            args,
            repos,
            env=self.base_env(FAKE_PYTHON_LOG=str(log)),
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        lines = log.read_text(encoding="utf-8").splitlines()
        self.assertTrue(lines[0].endswith("scripts/alpha-deploy/cli.py"), lines)
        self.assertEqual(lines[1:], args)
        self.assertNotIn(SECRET_SENTINEL, result.stdout + result.stderr)

    def test_handoff_env_disables_git_and_gh_prompts(self):
        repos = make_repos(self.root)
        log = self.root / "python-args.log"
        env_log = self.root / "python-env.log"
        result = self.run_sourced(
            ["preflight"],
            repos,
            env=self.base_env(
                FAKE_PYTHON_LOG=str(log),
                FAKE_PYTHON_ENV_LOG=str(env_log),
                GIT_TERMINAL_PROMPT="1",
                GH_PROMPT_DISABLED="0",
            ),
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(
            env_log.read_text(encoding="utf-8").splitlines(),
            ["GIT_TERMINAL_PROMPT=0", "GH_PROMPT_DISABLED=1"],
        )

    def test_stitch_notes_hands_off_to_engine(self):
        repos = make_repos(self.root)
        log = self.root / "python-args.log"
        args = [
            "stitch-notes",
            "--product",
            "podverse",
            "--worktree",
            "/tmp/podverse-notes",
            "--dry-run",
        ]
        result = self.run_sourced(
            args,
            repos,
            env=self.base_env(FAKE_PYTHON_LOG=str(log)),
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        lines = log.read_text(encoding="utf-8").splitlines()
        self.assertTrue(lines[0].endswith("scripts/alpha-deploy/cli.py"), lines)
        self.assertEqual(lines[1:], args)


if __name__ == "__main__":
    unittest.main()
