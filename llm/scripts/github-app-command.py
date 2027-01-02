#!/usr/bin/env python3
"""Run one command with a GitHub App installation token from OpenBao.

App credentials stay in OpenBao. The default path comes from
AGENT_GITHUB_APP_PATH (for example secret/infra/github/agents/<handle>) and can
be overridden with --openbao-path. A host-only call may name a dedicated App
path such as secret/infra/github/workflow-push for workflow-file pushes. The
helper discovers the App installation for --repo, mints a short-lived
installation token, and injects it through the environment (GH_TOKEN and git's
http.extraHeader), never argv.

The per-operator workstation-agent App has Contents, Pull requests, and Issues
read/write plus Metadata read. It must not have Workflows write, Administration,
or Ruleset bypass. The host-only podverse-workflow-push App (Workflows write,
Contents write, Metadata read) is for explicit --openbao-path pushes on the host
and must never be injected into org-sandbox containers.

Requires a logged-in OpenBao session that can read the configured path. Routine
per-operator work uses the daily workstation user (`workstation-<handle>`):
  bao login -no-print -method=userpass username=workstation-<handle>

Admin and break-glass actions, including the host-only workflow-push path, use
the `operator` login (or a per-person admin with the `openbao-operator` policy) instead.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

OPENBAO_PATH_ENV = "AGENT_GITHUB_APP_PATH"
DEFAULT_API_URL = "https://api.github.com"
REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")


class HelperError(RuntimeError):
    pass


def _b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=")


def _credential_data(payload):
    if not isinstance(payload, dict):
        return {}
    data = payload.get("data")
    if not isinstance(data, dict):
        return {}
    inner = data.get("data")
    return inner if isinstance(inner, dict) else {}


def load_app_credentials(path=None, runner=None):
    if path is None:
        path = os.environ.get(OPENBAO_PATH_ENV, "")
    if not isinstance(path, str) or not path.strip():
        raise HelperError(
            OPENBAO_PATH_ENV + " is not set; set it or pass --openbao-path"
        )
    path = path.strip()
    if not path.startswith("secret/"):
        raise HelperError("invalid OpenBao path")
    if runner is None:
        try:
            out = subprocess.run(
                ["bao", "kv", "get", "-format=json", path],
                capture_output=True,
                text=True,
                timeout=30,
                check=False,
            )
        except (OSError, subprocess.SubprocessError):
            raise HelperError("could not read OpenBao credentials") from None
        if out.returncode != 0:
            stderr = (out.stderr or "").lower()
            if "no value found" in stderr:
                raise HelperError(
                    f"OpenBao path not found ({path}); verify the path and that the current OpenBao identity can read it"
                )
            raise HelperError(
                "OpenBao credential is unavailable; log in with an OpenBao identity that can read "
                "this path, then run bao login -no-print first"
            )
        raw = out.stdout
    else:
        raw = runner(path)
    try:
        payload = json.loads(raw)
    except (TypeError, ValueError):
        raise HelperError("OpenBao credential response is invalid") from None
    data = _credential_data(payload)
    app_id = str(data.get("app_id", "")).strip()
    private_key = data.get("github_app_pem", "")
    if not app_id.isdigit():
        raise HelperError("OpenBao app_id is missing or invalid")
    if not isinstance(private_key, str) or "PRIVATE KEY" not in private_key:
        raise HelperError("OpenBao github_app_pem is missing or invalid")
    return app_id, private_key


def _openssl_sign(private_key_pem, signing_input):
    if shutil.which("openssl") is None:
        raise HelperError("openssl is required to sign the GitHub App assertion")
    handle = tempfile.NamedTemporaryFile(
        "w", prefix="github-app-key-", suffix=".pem", delete=False
    )
    path = Path(handle.name)
    try:
        handle.write(private_key_pem)
        handle.close()
        os.chmod(path, 0o600)
        done = subprocess.run(
            ["openssl", "dgst", "-sha256", "-sign", str(path)],
            input=signing_input,
            capture_output=True,
            timeout=30,
            check=False,
        )
    except OSError:
        raise HelperError("could not sign GitHub App assertion") from None
    finally:
        try:
            path.unlink()
        except OSError:
            pass
    if done.returncode != 0:
        raise HelperError("could not sign GitHub App assertion")
    return done.stdout


def create_app_jwt(app_id, private_key_pem, now=None, signer=None):
    if not isinstance(app_id, str) or not app_id.isdigit():
        raise HelperError("invalid GitHub App id")
    if not isinstance(private_key_pem, str) or "PRIVATE KEY" not in private_key_pem:
        raise HelperError("invalid GitHub App private key")
    now = int(time.time() if now is None else now)
    header = _b64url(json.dumps({"alg": "RS256", "typ": "JWT"}, separators=(",", ":")).encode())
    payload = _b64url(
        json.dumps(
            {"iat": now - 60, "exp": now + 540, "iss": app_id},
            separators=(",", ":"),
        ).encode()
    )
    signing_input = header + b"." + payload
    signature = (signer or _openssl_sign)(private_key_pem, signing_input)
    return (signing_input + b"." + _b64url(signature)).decode("ascii")


def github_request(method, path, token, body=None, api_url=DEFAULT_API_URL):
    url = path if path.startswith("http") else api_url.rstrip("/") + path
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "github-app-command-helper",
        "Authorization": "Bearer " + token,
    }
    if data is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            payload = response.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        raise HelperError("GitHub API error: " + str(exc.code)) from None
    except (urllib.error.URLError, OSError, TimeoutError):
        raise HelperError("GitHub API is unavailable") from None
    if not payload:
        return {}
    try:
        return json.loads(payload)
    except ValueError:
        raise HelperError("GitHub API returned invalid JSON") from None


def find_installation_id(repo, jwt, api_url=DEFAULT_API_URL, request=None):
    if not isinstance(repo, str) or not REPO_RE.match(repo):
        raise HelperError("invalid repository name")
    call = request or github_request
    result = call(
        "GET",
        "/repos/" + repo + "/installation",
        token=jwt,
        api_url=api_url,
    )
    if not isinstance(result, dict):
        raise HelperError("GitHub App installation response is invalid")
    installation_id = result.get("id")
    if (
        not isinstance(installation_id, int)
        or isinstance(installation_id, bool)
        or installation_id <= 0
    ):
        raise HelperError("GitHub App is not installed on " + repo)
    return str(installation_id)


def mint_installation_token(
    jwt, installation_id, api_url=DEFAULT_API_URL, request=None
):
    if not isinstance(installation_id, str) or not installation_id.isdigit():
        raise HelperError("invalid GitHub App installation id")
    call = request or github_request
    result = call(
        "POST",
        "/app/installations/" + installation_id + "/access_tokens",
        token=jwt,
        body={},
        api_url=api_url,
    )
    token = result.get("token") if isinstance(result, dict) else None
    if (
        not isinstance(token, str)
        or not token.startswith("ghs_")
        or len(token) < 12
        or any(ch.isspace() for ch in token)
    ):
        raise HelperError("GitHub App token response was not an installation token")
    return token


def token_for_repo(
    repo, credentials, api_url=DEFAULT_API_URL, request=None, signer=None
):
    app_id, private_key = credentials
    jwt = create_app_jwt(app_id, private_key, signer=signer)
    installation_id = find_installation_id(
        repo, jwt, api_url=api_url, request=request
    )
    return mint_installation_token(
        jwt, installation_id, api_url=api_url, request=request
    )


def command_env(token, base_env=None):
    if (
        not isinstance(token, str)
        or not token.startswith("ghs_")
        or len(token) < 12
        or any(ch.isspace() for ch in token)
    ):
        raise HelperError("invalid installation token")
    env = dict(os.environ if base_env is None else base_env)
    env.pop("GITHUB_TOKEN", None)
    env["GH_TOKEN"] = token
    env["GH_PROMPT_DISABLED"] = "1"
    env["GIT_TERMINAL_PROMPT"] = "0"
    credentials = base64.b64encode(
        ("x-access-token:" + token).encode("ascii")
    ).decode("ascii")
    entries = [
        ("http.extraHeader", "Authorization: Basic " + credentials),
        ("url.https://github.com/.insteadOf", "git@github.com:"),
        ("url.https://github.com/.insteadOf", "ssh://git@github.com/"),
    ]
    env["GIT_CONFIG_COUNT"] = str(len(entries))
    for index, (key, value) in enumerate(entries):
        env["GIT_CONFIG_KEY_%d" % index] = key
        env["GIT_CONFIG_VALUE_%d" % index] = value
    return env


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", required=True, help="owner/repository for the installation")
    parser.add_argument(
        "--openbao-path",
        default=os.environ.get(OPENBAO_PATH_ENV, ""),
        help="OpenBao path with app_id and github_app_pem (default: $" + OPENBAO_PATH_ENV + ")",
    )
    parser.add_argument(
        "--api-url", default=os.environ.get("GITHUB_API_URL", DEFAULT_API_URL)
    )
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args(argv)
    command = list(args.command)
    if command and command[0] == "--":
        command = command[1:]
    if not args.repo or not REPO_RE.match(args.repo):
        parser.error("--repo must be owner/name")
    if not command:
        parser.error("a command is required after --")
    args.command = command
    return args


def main(argv=None):
    args = parse_args(argv)
    try:
        credentials = load_app_credentials(args.openbao_path)
        token = token_for_repo(args.repo, credentials, api_url=args.api_url)
        env = command_env(token)
        os.execvpe(args.command[0], args.command, env)
    except HelperError as exc:
        print("github-app-command: " + str(exc), file=sys.stderr)
        return 2
    except OSError as exc:
        print("github-app-command: could not run command: " + str(exc), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
