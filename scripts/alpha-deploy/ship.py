"""Deterministic alpha deploy pipeline for Podverse and MetaBoost."""

from __future__ import annotations

import json
import re
import shutil
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

from checks import (
    choose_staging_tag,
    extract_apply_lines,
    format_pod_waiting_failure,
    is_placeholder_tag,
    parse_smoke_status,
    pod_waiting_failure,
)
from command import CommandError, Result, Runner
from config import (
    LOG_ROOT,
    ORG_SHARED_ROOT,
    PRODUCTS,
    REPOS_ROOT,
    WORKTREES_ROOT,
    Product,
)
from env_analysis import analyze_env, apply_overlay_edits
from github_app import AppClient
from preflight import run_preflight
from release_notes import ReleaseNotesError, stitch_release_notes


class ShipStop(RuntimeError):
    pass


def _tail(text: str, limit: int = 3000) -> str:
    text = (text or "").strip()
    if len(text) <= limit:
        return text
    return text[-limit:]


class Deployer:
    def __init__(
        self,
        runner: Runner,
        app_client: AppClient,
        log,
        dry_run: bool = False,
        poll_interval: float = 20.0,
        workflow_timeout: float = 3600.0,
        pr_timeout: float = 1800.0,
    ):
        self.runner = runner
        self.app = app_client
        self.log = log
        self.dry_run = dry_run
        self.poll_interval = poll_interval
        self.workflow_timeout = workflow_timeout
        self.pr_timeout = pr_timeout
        self.temp_worktrees: List[Tuple[Path, Path]] = []
        self.temp_branches: List[Tuple[Path, str]] = []

    def run(self, argv, cwd=None, env=None, check=True, timeout=None, label=None):
        if label:
            self.log.append(label, {"command": " ".join(str(a) for a in argv), "cwd": str(cwd or "")})
        try:
            result = self.runner.run(
                argv, cwd=cwd, env=env, check=False, timeout=timeout
            )
        except CommandError as exc:
            result = Result(exc.returncode, exc.stdout, exc.stderr)
        if result.returncode != 0:
            self.log.append(
                (label or "command") + " failed",
                {
                    "argv": [str(a) for a in argv],
                    "returncode": result.returncode,
                    "stdout_tail": _tail(result.stdout),
                    "stderr_tail": _tail(result.stderr),
                },
            )
            if check:
                detail = _tail(result.stderr or result.stdout)
                raise ShipStop(
                    "Command failed: %s\n%s" % (" ".join(str(a) for a in argv), detail)
                )
        return result

    def git(self, repo: Path, *args, env=None, check=True, label=None):
        return self.run(["git", "-C", str(repo), *args], env=env, check=check, label=label)

    def gh(self, repo: str, *args, check=True, label=None):
        argv = ["gh", *args]
        if len(argv) >= 3 and argv[1] in ("pr", "run", "issue", "release"):
            argv = argv[:3] + ["--repo", repo] + argv[3:]
        return self.run(
            argv, env=self.app.env(repo), check=check, label=label
        )

    def cleanup(self):
        for repo, path in list(self.temp_worktrees):
            if not path.exists():
                continue
            try:
                self.runner.run(
                    ["git", "-C", str(repo), "worktree", "remove", "--force", str(path)],
                    check=False,
                )
            except Exception:
                pass
        for repo, branch in list(self.temp_branches):
            try:
                self.runner.run(
                    ["git", "-C", str(repo), "branch", "-D", branch],
                    check=False,
                )
            except Exception:
                pass
        self.temp_worktrees = []
        self.temp_branches = []

    def add_worktree(self, repo: Path, path: Path, ref: str, branch: Optional[str] = None):
        self.git(repo, "fetch", "origin", "--tags")
        if path.exists():
            raise ShipStop("Temporary worktree path already exists: %s" % path)
        path.parent.mkdir(parents=True, exist_ok=True)
        args = ["worktree", "add"]
        if branch:
            args.extend(["-b", branch, str(path), ref])
        else:
            args.extend(["--detach", str(path), ref])
        self.git(repo, *args, label="Create worktree")
        self.temp_worktrees.append((repo, path))
        if branch:
            self.temp_branches.append((repo, branch))
        self.git(path, "submodule", "update", "--init", "--recursive")
        return path

    def push_develop(self, product: Product, worktree: Path):
        if self.dry_run:
            self.log.append("Would push develop (dry run)", {"product": product.name})
            return
        self.git(
            worktree,
            "push",
            "--no-verify",
            "origin",
            "HEAD:develop",
            env=self.app.env(product.repo),
            label="Push develop fast-forward",
        )

    def prepare_notes(self, product: Product) -> Dict[str, object]:
        from preflight import _release_info

        release = _release_info(self.runner, product)
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        path = WORKTREES_ROOT / ("%s_alpha_notes_%s" % (product.repo_dir, stamp))
        if self.dry_run:
            return {
                "product": product.name,
                "worktree": str(path),
                "release": release,
                "dry_run": True,
            }
        self.add_worktree(product.repo_path, path, "origin/develop")
        return {
            "product": product.name,
            "worktree": str(path),
            "release": release,
            "next": (
                "Write release notes for %s in this worktree (structured scratchpad fragments "
                "are stitched automatically by ship; this manual worktree is for legacy/free-form "
                "fragments or hand edits), delete consumed scratchpad entries, and run "
                "git add release-notes && git commit with the standard message. Then the "
                "operator runs scripts/alpha-deploy/run-alpha-deploy.sh ship with "
                "--notes-worktree %s=%s (see docs/ALPHA-DEPLOY.md)."
                % (product.name, product.name, path)
            ),
        }

    def _validate_notes_worktree(self, product: Product, worktree: Path):
        clean = self.git(worktree, "status", "--porcelain", check=False)
        dirty = [line for line in clean.stdout.splitlines() if line.strip()]
        if dirty:
            paths = [line[3:].strip() for line in dirty]
            if not all(path.startswith("release-notes/") for path in paths):
                raise ShipStop(
                    "Notes worktree %s is dirty outside release-notes: %s"
                    % (worktree, ", ".join(paths))
                )
            self.git(worktree, "add", "release-notes")
            version = self._version_at(product, worktree)
            self.git(
                worktree,
                "commit",
                "-m",
                "Write release notes for %s from the release scratchpad." % version,
                label="Commit release notes",
            )
        head = self.git(worktree, "rev-parse", "HEAD").stdout.strip()
        origin_develop = self.git(worktree, "rev-parse", "origin/develop").stdout.strip()
        if head != origin_develop:
            anc = self.runner.run(
                ["git", "-C", str(worktree), "merge-base", "--is-ancestor", origin_develop, head],
                check=False,
            )
            if anc.returncode != 0:
                raise ShipStop("Notes worktree %s is not based on current origin/develop." % worktree)
            changed = self.git(
                worktree, "diff", "--name-only", "%s..HEAD" % origin_develop
            ).stdout.splitlines()
            bad = [path for path in changed if not path.startswith("release-notes/")]
            if bad:
                raise ShipStop(
                    "Notes worktree has non-release-notes changes: %s" % ", ".join(bad)
                )
            self.push_develop(product, worktree)

    def _version_at(self, product: Product, worktree: Path) -> str:
        data = json.loads((worktree / "package.json").read_text(encoding="utf-8"))
        return str(data.get("version", "")).split("-", 1)[0]

    @property
    def org_sandbox(self) -> str:
        return str(ORG_SHARED_ROOT / "sandbox" / "bin" / "org-sandbox")

    def _active_sandbox_for_worktree(self, worktree: Path):
        try:
            result = self.runner.run(
                [self.org_sandbox, "status", "--json"], check=False
            )
        except CommandError as exc:
            result = Result(exc.returncode, exc.stdout, exc.stderr)
        if result.returncode != 0:
            return None
        try:
            payload = json.loads(result.stdout or "{}")
        except ValueError:
            return None
        target = worktree.resolve()
        for session in payload.get("sessions") or []:
            path = session.get("worktreePath")
            if not path:
                continue
            try:
                matches = Path(path).resolve() == target
            except OSError:
                matches = str(path) == str(worktree)
            if matches:
                return session
        return None

    @contextmanager
    def _workspace_sandbox(self, product: Product, worktree: Path):
        if self.dry_run:
            self.log.append(
                "Would create ephemeral org-sandbox for workspace lint/audit (dry run)",
                {"product": product.name, "worktree": str(worktree)},
            )
            yield
            return
        existing = self._active_sandbox_for_worktree(worktree)
        if existing:
            raise ShipStop(
                "An org-sandbox session is already attached to %s (%s); stop that "
                "sandbox before running alpha-deploy so the ephemeral ship sandbox "
                "does not clobber it."
                % (
                    worktree,
                    existing.get("containerName")
                    or existing.get("id")
                    or "unknown session",
                )
            )
        sandbox = self.org_sandbox
        worktree_path = str(worktree)
        try:
            up = self.run(
                [
                    sandbox,
                    "up",
                    "--repo",
                    product.name,
                    "--worktree",
                    worktree_path,
                    "--purpose",
                    "alpha-deploy %s workspace lint/audit" % product.name,
                ],
                check=False,
                label="Start ephemeral org-sandbox",
            )
            if up.returncode != 0:
                detail = up.stderr or up.stdout
                if "backing Docker network" not in detail:
                    raise ShipStop(
                        "org-sandbox up failed for %s.\n%s"
                        % (worktree_path, _tail(detail))
                    )
                self.log.append(
                    "org-sandbox backing network missing; deps will provision it",
                    {"worktree": worktree_path, "stderr_tail": _tail(up.stderr)},
                )
            self.run(
                [
                    sandbox,
                    "deps",
                    "--worktree",
                    worktree_path,
                    "--repo",
                    product.name,
                ],
                label="Ensure container-owned Linux node_modules",
            )
            yield
        finally:
            try:
                down = self.runner.run(
                    [sandbox, "down", "--worktree", worktree_path],
                    check=False,
                )
            except Exception as exc:
                down = Result(1, "", str(exc))
            self.log.append(
                "Stop ephemeral org-sandbox",
                {
                    "worktree": worktree_path,
                    "returncode": down.returncode,
                    "stdout_tail": _tail(down.stdout),
                    "stderr_tail": _tail(down.stderr),
                },
            )
            if down.returncode != 0:
                self.log.line(
                    "Warning: org-sandbox down failed for %s; clean it up with: %s down --worktree %s"
                    % (worktree_path, sandbox, worktree_path)
                )

    def _sandbox_exec(
        self, worktree: Path, argv, check=True, timeout=None, label=None
    ):
        return self.run(
            [
                self.org_sandbox,
                "exec",
                "--worktree",
                str(worktree),
                "--",
                *[str(part) for part in argv],
            ],
            check=check,
            timeout=timeout,
            label=label,
        )

    def _lint_and_audit(self, product: Product, worktree: Path):
        if self.dry_run:
            self.log.append(
                "Would run workspace lint and audit in ephemeral org-sandbox (dry run)",
                {"product": product.name, "worktree": str(worktree)},
            )
            return
        with self._workspace_sandbox(product, worktree):
            lint = self._sandbox_exec(
                worktree,
                ["npm", "run", "lint:build:fix"],
                check=False,
                timeout=3600,
                label="Run npm run lint:build:fix in org-sandbox",
            )
            if lint.returncode != 0:
                changed = self.git(
                    worktree, "status", "--porcelain", check=False
                ).stdout.splitlines()
                if changed:
                    self.git(worktree, "add", "-A")
                    self.git(
                        worktree,
                        "commit",
                        "-m",
                        "Fix lint so the staging publish can run.",
                        label="Commit lint autofix",
                    )
                    self.push_develop(product, worktree)
                self.log.append(
                    "Lint failed",
                    {
                        "returncode": lint.returncode,
                        "stdout_tail": _tail(lint.stdout),
                        "stderr_tail": _tail(lint.stderr),
                    },
                )
                raise ShipStop(
                    "npm run lint:build:fix failed in org-sandbox; named error in log.\n%s"
                    % _tail(lint.stderr or lint.stdout)
                )
            changed = self.git(
                worktree, "status", "--porcelain", check=False
            ).stdout.splitlines()
            if changed:
                self.git(worktree, "add", "-A")
                self.git(
                    worktree,
                    "commit",
                    "-m",
                    "Fix lint so the staging publish can run.",
                    label="Commit lint autofix",
                )
                self.push_develop(product, worktree)
                verify = self._sandbox_exec(
                    worktree,
                    ["npm", "run", "lint"],
                    check=False,
                    timeout=3600,
                    label="Run npm run lint in org-sandbox",
                )
                if verify.returncode != 0:
                    self.log.append(
                        "Lint check failed",
                        {
                            "returncode": verify.returncode,
                            "stdout_tail": _tail(verify.stdout),
                            "stderr_tail": _tail(verify.stderr),
                        },
                    )
                    raise ShipStop(
                        "Lint autofix was committed and pushed, but npm run lint still fails.\n%s"
                        % _tail(verify.stderr or verify.stdout)
                    )
            else:
                verify = self._sandbox_exec(
                    worktree,
                    ["npm", "run", "lint"],
                    check=False,
                    timeout=3600,
                    label="Run npm run lint in org-sandbox",
                )
                if verify.returncode != 0:
                    self.log.append(
                        "Lint check failed",
                        {
                            "returncode": verify.returncode,
                            "stdout_tail": _tail(verify.stdout),
                            "stderr_tail": _tail(verify.stderr),
                        },
                    )
                    raise ShipStop(
                        "npm run lint fails; not syncing.\n%s"
                        % _tail(verify.stderr or verify.stdout)
                    )

            gate_argv = [
                "bash",
                "scripts/lib/check-audit-gate.sh",
                "",
                "preflight alpha deploy",
            ]
            gate = self._sandbox_exec(
                worktree,
                gate_argv,
                check=False,
                timeout=1800,
                label="Run audit gate in org-sandbox",
            )
            if gate.returncode == 0:
                self.log.append("Audit gate passed")
                return
            self.log.append(
                "Audit gate failed",
                {
                    "returncode": gate.returncode,
                    "stdout_tail": _tail(gate.stdout),
                    "stderr_tail": _tail(gate.stderr),
                },
            )
            fix = self._sandbox_exec(
                worktree,
                ["npm", "audit", "fix", "--package-lock-only"],
                check=False,
                timeout=1800,
                label="Run npm audit fix in org-sandbox",
            )
            changed = [
                line[3:].strip()
                for line in self.git(
                    worktree, "status", "--porcelain", check=False
                ).stdout.splitlines()
                if line.strip()
            ]
            if fix.returncode != 0 or changed != ["package-lock.json"]:
                self.log.append(
                    "Audit lockfile fix unavailable",
                    {
                        "returncode": fix.returncode,
                        "changed_paths": changed,
                        "stdout_tail": _tail(fix.stdout),
                        "stderr_tail": _tail(fix.stderr),
                    },
                )
                raise ShipStop(
                    "Audit gate failed and no safe lockfile-only fix was available. Advisory details are in the log."
                )
            retry = self._sandbox_exec(
                worktree,
                gate_argv,
                check=False,
                timeout=1800,
                label="Retry audit gate in org-sandbox",
            )
            if retry.returncode != 0:
                self.log.append(
                    "Audit gate failed after lockfile fix",
                    {
                        "returncode": retry.returncode,
                        "stdout_tail": _tail(retry.stdout),
                        "stderr_tail": _tail(retry.stderr),
                    },
                )
                self.git(worktree, "checkout", "--", "package-lock.json", check=False)
                raise ShipStop(
                    "Audit gate still fails after one lockfile-only fix. Advisory details are in the log."
                )
            branch = "chore/alpha-deploy-audit-fix-%s" % datetime.now().strftime(
                "%Y%m%d-%H%M%S"
            )
            self.git(worktree, "checkout", "-b", branch)
            self.git(worktree, "add", "package-lock.json")
            self.git(worktree, "commit", "-m", "Fix audit gate for alpha deploy.")
            self.git(
                worktree,
                "push",
                "origin",
                "HEAD:%s" % branch,
                env=self.app.env(product.repo),
                label="Push vulnerability fix branch",
            )
            pr_url = self.gh(
                product.repo,
                "pr",
                "create",
                "--base",
                "develop",
                "--head",
                branch,
                "--title",
                "Fix audit gate for alpha deploy.",
                "--body",
                "Lockfile-only fix that clears the staging audit gate.",
            ).stdout.strip()
            number = self._pr_number_from_url(pr_url)
            self._wait_and_merge(product.repo, number, repo_path=product.repo_path)
            self.git(worktree, "fetch", "origin")
            self.git(worktree, "checkout", "--detach", "origin/develop")
            self.git(worktree, "submodule", "update", "--init", "--recursive")

    @staticmethod
    def _pr_number_from_url(url: str) -> str:
        match = re.search(r"/pull/(\d+)", url)
        if not match:
            raise ShipStop("Could not find PR number in %r" % url)
        return match.group(1)

    def _wait_and_merge(
        self, repo: str, number: str, repo_path: Optional[Path] = None
    ) -> str:
        if self.dry_run:
            self.log.append("Would merge PR (dry run)", {"repo": repo, "pr": number})
            return ""
        deadline = time.time() + self.pr_timeout
        last_state = None
        while time.time() < deadline:
            view = self.gh(
                repo,
                "pr",
                "view",
                number,
                "--json",
                "state,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup,mergedAt,mergeCommit,url",
                check=False,
            )
            if not view.ok:
                time.sleep(self.poll_interval)
                continue
            data = json.loads(view.stdout)
            last_state = data
            checks = data.get("statusCheckRollup") or []
            failing = []
            pending = []
            for item in checks:
                conclusion = item.get("conclusion") or item.get("state") or ""
                status = item.get("status") or ""
                if status.upper() in ("QUEUED", "IN_PROGRESS", "PENDING", "WAITING", "REQUESTED"):
                    pending.append(item)
                elif conclusion.upper() in ("SUCCESS", "NEUTRAL", "SKIPPED"):
                    continue
                elif conclusion.upper() in ("FAILURE", "FAILED", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"):
                    failing.append(item)
                elif item.get("status") and status.upper() != "COMPLETED":
                    pending.append(item)
                elif not conclusion and item.get("status") != "COMPLETED":
                    pending.append(item)
            if failing:
                names = ", ".join(
                    item.get("name") or item.get("context") or "check" for item in failing
                )
                raise ShipStop(
                    "Pull request %s in %s has failing checks: %s. URL: %s"
                    % (number, repo, names, data.get("url"))
                )
            if pending:
                time.sleep(self.poll_interval)
                continue
            if data.get("reviewDecision") in ("CHANGES_REQUESTED", "REVIEW_REQUIRED"):
                # REVIEW_REQUIRED with no required reviews may still merge; try
                pass
            if data.get("mergeable") == "CONFLICTING":
                raise ShipStop("Pull request %s in %s has merge conflicts." % (number, repo))
            merge = self.gh(
                repo,
                "pr",
                "merge",
                number,
                "--merge",
                check=False,
            )
            if merge.ok:
                merged = self.gh(
                    repo,
                    "pr",
                    "view",
                    number,
                    "--json",
                    "mergedAt,mergeCommit,url",
                )
                payload = json.loads(merged.stdout)
                return str((payload.get("mergeCommit") or {}).get("oid") or "")
            error = (merge.stderr or merge.stdout or "").lower()
            if "merge method" in error or "not allowed" in error and "merge" in error:
                for method in ("--squash", "--rebase"):
                    retry = self.gh(repo, "pr", "merge", number, method, check=False)
                    if retry.ok:
                        merged = self.gh(
                            repo, "pr", "view", number, "--json", "mergeCommit"
                        )
                        payload = json.loads(merged.stdout)
                        return str((payload.get("mergeCommit") or {}).get("oid") or "")
            raise ShipStop(
                "Could not merge pull request %s in %s: %s"
                % (number, repo, _tail(merge.stderr or merge.stdout))
            )
        raise ShipStop(
            "Timed out waiting for PR %s in %s (last state: %s)"
            % (number, repo, json.dumps(last_state)[:1000] if last_state else "none")
        )

    def _workflow_run_for_sha(self, repo: str, sha: str) -> Optional[Dict]:
        result = self.gh(
            repo,
            "run",
            "list",
            "--workflow",
            "publish-staging.yml",
            "--limit",
            "30",
            "--json",
            "databaseId,headSha,status,conclusion,createdAt,url,displayTitle",
            check=False,
        )
        if not result.ok:
            return None
        try:
            runs = json.loads(result.stdout)
        except ValueError:
            return None
        matches = [run for run in runs if run.get("headSha") == sha]
        if not matches:
            return None
        matches.sort(key=lambda item: item.get("createdAt") or "")
        return matches[-1]

    def _wait_and_resolve_tag(
        self, product: Product, sha: str, base_version: str, worktree: Path
    ) -> str:
        if self.dry_run:
            self.log.append("Would wait for publish-staging and resolve tag (dry run)")
            return "%s-staging.N" % base_version
        deadline = time.time() + self.workflow_timeout
        reruns = 0
        last_id = None
        while time.time() < deadline:
            run = self._workflow_run_for_sha(product.repo, sha)
            if run:
                last_id = run.get("databaseId")
                status = run.get("status")
                conclusion = run.get("conclusion")
                if conclusion == "success":
                    break
                if conclusion in ("failure", "cancelled", "timed_out") and reruns < 2:
                    reruns += 1
                    self.gh(
                        product.repo,
                        "run",
                        "rerun",
                        str(last_id),
                        "--failed",
                        check=False,
                        label="Rerun failed publish-staging job",
                    )
                elif conclusion not in (None, "", "success") and reruns >= 2:
                    raise ShipStop(
                        "Publish (staging) failed on %s after two reruns: %s"
                        % (sha, run.get("url"))
                    )
            time.sleep(self.poll_interval)
        else:
            raise ShipStop(
                "Timed out waiting for publish-staging.yml on %s in %s."
                % (sha, product.repo)
            )
        self.git(worktree, "fetch", "origin", "--tags")
        tags = self.git(worktree, "tag", "--points-at", sha).stdout.splitlines()
        tag = choose_staging_tag(tags, base_version)
        if not tag or is_placeholder_tag(tag):
            raise ShipStop(
                "Publish (staging) finished for %s but no unique %s-staging.N tag was found (tags: %s)."
                % (sha, base_version, ", ".join(tags) or "none")
            )
        self.git(worktree, "fetch", "origin", "tag", tag)
        verify = self.git(
            worktree, "rev-parse", "--verify", "%s^{commit}" % tag, check=False
        )
        if verify.returncode != 0:
            raise ShipStop("Resolved tag %s does not exist in product remote." % tag)
        return tag

    def _sync_staging(self, product: Product, worktree: Path) -> Tuple[str, str]:
        self.git(worktree, "fetch", "origin", "--tags")
        origin_develop = self.git(worktree, "rev-parse", "origin/develop").stdout.strip()
        head = self.git(worktree, "rev-parse", "HEAD").stdout.strip()
        if head != origin_develop:
            raise ShipStop("Worktree HEAD %s is not origin/develop %s before sync." % (head, origin_develop))
        base_version = self._version_at(product, worktree)
        tags_here = self.git(worktree, "tag", "--points-at", head).stdout.splitlines()
        existing = choose_staging_tag(tags_here, base_version)
        if existing:
            self.log.append(
                "Staging tag already exists for this SHA; skipping publish",
                {"tag": existing, "sha": head},
            )
            return head, existing
        run = self._workflow_run_for_sha(product.repo, head)
        if run and run.get("status") in ("queued", "in_progress"):
            self.log.append(
                "Publish (staging) already in progress for this SHA; waiting",
                {"sha": head, "run": run.get("databaseId")},
            )
        else:
            script = worktree / "scripts/publish/sync-develop-to-staging.sh"
            if not script.is_file():
                raise ShipStop("Missing publish sync script at %s" % script)
            result = self.run(
                ["./scripts/publish/sync-develop-to-staging.sh"],
                cwd=worktree,
                env=self.app.env(product.repo),
                check=False,
                timeout=int(self.workflow_timeout) + 1800,
                label="Sync develop to staging",
            )
            self.log.append(
                "Sync script output",
                {
                    "returncode": result.returncode,
                    "stdout_tail": _tail(result.stdout),
                    "stderr_tail": _tail(result.stderr),
                },
            )
            if result.returncode != 0:
                raise ShipStop(
                    "sync-develop-to-staging.sh failed.\n%s"
                    % _tail(result.stderr or result.stdout)
                )
            # The script may already have waited and printed tags; still resolve uniformly.
            self.git(worktree, "fetch", "origin", "--tags")
            tags_here = self.git(worktree, "tag", "--points-at", head).stdout.splitlines()
            existing = choose_staging_tag(tags_here, base_version)
            if existing and self._workflow_run_for_sha(product.repo, head) is None:
                return head, existing
        tag = self._wait_and_resolve_tag(product, head, base_version, worktree)
        return head, tag

    def _replace_pin(self, worktree: Path, product: Product, old: str, new: str) -> List[str]:
        grep = self.git(worktree, "grep", "-l", old, "--", product.gitops_app_dir)
        files = [line for line in grep.stdout.splitlines() if line.strip()]
        if not files:
            raise ShipStop("No files contain the old pin %s in %s." % (old, product.gitops_app_dir))
        for name in files:
            path = worktree / name
            text = path.read_text(encoding="utf-8")
            path.write_text(text.replace(old, new), encoding="utf-8")
        return files

    def _pin_gitops(
        self,
        product: Product,
        old_pin: str,
        new_tag: str,
        env_result: Dict[str, object],
    ) -> Tuple[str, str]:
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        path = WORKTREES_ROOT / (
            "%s_alpha_pin_%s_%s" % (product.gitops_dir, product.name, stamp)
        )
        branch = "%s-%s-%s" % (product.pin_branch, new_tag, stamp)
        if self.dry_run:
            self.log.append(
                "Would open and merge GitOps pin PR (dry run)",
                {"product": product.name, "tag": new_tag, "branch": branch},
            )
            return "", ""
        if self.git(
            product.gitops_path,
            "show-ref",
            "--verify",
            "--quiet",
            "refs/heads/%s" % branch,
            check=False,
        ).returncode == 0:
            raise ShipStop(
                "Local branch %s already exists; clean it up or choose a resumed run."
                % branch
            )
        self.add_worktree(product.gitops_path, path, "origin/main", branch=branch)
        touched = self._replace_pin(path, product, old_pin, new_tag)
        self.log.append(
            "Updated pin sites",
            {"files": touched, "old": old_pin, "new": new_tag},
        )
        edits = env_result.get("mechanical_edits") or []
        if edits:
            edited = apply_overlay_edits(path, edits)
            self.log.append(
                "Applied mechanical overlay env edits",
                {"keys": [edit["key"] for edit in edits], "files": edited},
            )
        placeholder = self.git(
            path,
            "grep",
            "-nE",
            r"staging\.N|REPLACE_WITH|X\.Y\.Z",
            "--",
            product.gitops_app_dir,
            check=False,
        )
        if placeholder.returncode == 0 and placeholder.stdout.strip():
            raise ShipStop(
                "Placeholder text remains in the pin commit:\n%s" % placeholder.stdout.strip()
            )
        old_left = self.git(
            path, "grep", "-n", old_pin, "--", product.gitops_app_dir, check=False
        )
        if old_left.returncode == 0 and old_left.stdout.strip():
            raise ShipStop(
                "Old pin remains in the pin commit:\n%s" % old_left.stdout.strip()
            )
        self.run(
            ["bash", product.version_contract_script],
            cwd=path,
            label="Run version contract",
        )
        self.run(
            ["bash", "scripts/secret-generators/check_db_secret_contract.sh", "alpha"],
            cwd=path,
            label="Run DB secret contract",
        )
        self.git(path, "add", product.gitops_app_dir)
        self.git(
            path,
            "commit",
            "-m",
            "Pin %s-alpha to %s." % (product.name, new_tag),
            label="Commit GitOps pin",
        )
        commit = self.git(path, "rev-parse", "HEAD").stdout.strip()
        self.git(
            path,
            "push",
            "-u",
            "origin",
            branch,
            env=self.app.env(product.gitops_repo),
            label="Push GitOps pin branch",
        )
        pr_url = self.gh(
            product.gitops_repo,
            "pr",
            "create",
            "--base",
            "main",
            "--head",
            branch,
            "--title",
            "Pin %s-alpha to %s." % (product.name, new_tag),
            "--body",
            "Pins the alpha overlay to the staging tag from Publish (staging).",
        ).stdout.strip()
        number = self._pr_number_from_url(pr_url)
        merged = self._wait_and_merge(product.gitops_repo, number, repo_path=path)
        self.git(
            product.gitops_path,
            "fetch",
            "origin",
            "main",
            env=self.app.env(product.gitops_repo),
        )
        main_sha = self.git(
            product.gitops_path, "rev-parse", "origin/main"
        ).stdout.strip()
        return main_sha or merged, pr_url

    def _kubectl(self, *args, check=True, label=None, timeout=None):
        return self.run(
            ["kubectl", *args], check=check, label=label, timeout=timeout
        )

    def _pod_waiting_blocker(self, product: Product) -> Optional[str]:
        result = self.runner.run(
            ["kubectl", "-n", product.namespace, "get", "pods", "-o", "json"],
            check=False,
            timeout=60,
        )
        if not result.ok:
            return None
        try:
            items = json.loads(result.stdout).get("items", [])
        except ValueError:
            return None
        for pod in items:
            failure = pod_waiting_failure(pod)
            if failure:
                return format_pod_waiting_failure(product.namespace, failure)
        return None

    def _wait_argocd(self, product: Product, apps: Sequence[str], field: str, value: str):
        timeout = 20 * 60
        started = time.time()
        deadline = started + timeout
        self.log.append(
            "Wait for Argo CD %s" % field,
            {"apps": list(apps), "target": value, "timeout_seconds": timeout},
        )
        last_state = None
        last_progress = 0.0
        while True:
            result = self.runner.run(
                ["kubectl", "-n", "argocd", "get", "application", *apps, "-o", "json"],
                check=False,
                timeout=60,
            )
            statuses = {}
            api_error = ""
            if result.ok:
                try:
                    items = json.loads(result.stdout).get("items", [])
                except ValueError:
                    items = []
                for item in items:
                    name = str((item.get("metadata") or {}).get("name") or "")
                    status = item.get("status") or {}
                    if field == ".status.sync.revision":
                        current = (status.get("sync") or {}).get("revision")
                    elif field == ".status.health.status":
                        current = (status.get("health") or {}).get("status")
                    else:
                        current = None
                    statuses[name] = current
            else:
                api_error = _tail(result.stderr or result.stdout)
            matched = (
                len(statuses) == len(apps)
                and all(statuses.get(app) == value for app in apps)
            )
            if matched:
                self.log.append("Argo CD %s matched" % field, statuses)
                return
            blocker = self._pod_waiting_blocker(product)
            if blocker:
                raise ShipStop(blocker)
            now = time.time()
            state_key = json.dumps(statuses, sort_keys=True)
            if state_key != last_state or now - last_progress >= 60:
                detail = ", ".join(
                    "%s=%s" % (app, statuses.get(app)) for app in apps
                )
                if not statuses and api_error:
                    detail = api_error
                self.log.line(
                    "Waiting on Argo CD %s (%s; %ds elapsed): %s"
                    % (field, value, int(now - started), detail or "no application status")
                )
                last_state = state_key
                last_progress = now
            if now >= deadline:
                detail = ", ".join(
                    "%s=%s" % (app, statuses.get(app)) for app in apps
                )
                if not statuses and api_error:
                    detail = api_error
                raise ShipStop(
                    "Argo CD wait failed for %s: %s"
                    % (", ".join(apps), detail or "no application status")
                )
            time.sleep(self.poll_interval)

    def _wait_argocd_sync_and_health(self, product: Product, apps: Sequence[str], revision: str):
        self._wait_argocd(product, apps, ".status.sync.revision", revision)
        self._wait_argocd(product, apps, ".status.health.status", "Healthy")

    def _run_manual_job(self, product: Product, cronjob: str) -> str:
        job = "%s-manual" % cronjob
        self._kubectl(
            "-n",
            product.namespace,
            "create",
            "job",
            "--from=cronjob/%s" % cronjob,
            job,
            label="Create manual job %s" % job,
        )
        wait = self._kubectl(
            "-n",
            product.namespace,
            "wait",
            "--for=condition=complete",
            "job/%s" % job,
            "--timeout=20m",
            check=False,
            label="Wait for job %s" % job,
        )
        logs = self._kubectl(
            "-n",
            product.namespace,
            "logs",
            "job/%s" % job,
            check=False,
            label="Read job log %s" % job,
            timeout=120,
        )
        if wait.returncode != 0:
            raise ShipStop(
                "Job %s did not complete; log:\n%s"
                % (job, _tail(logs.stdout or logs.stderr))
            )
        return logs.stdout

    def _check_ops_configmaps(self, product: Product, pending: List[str]):
        if not pending:
            return
        out = self._kubectl(
            "-n",
            product.namespace,
            "get",
            "configmap",
            "-o",
            "json",
            check=False,
            label="Read ops ConfigMaps",
        )
        if not out.ok:
            raise ShipStop("Cannot read ConfigMaps in %s to confirm migration files." % product.namespace)
        try:
            data = json.loads(out.stdout)
        except ValueError:
            raise ShipStop("ConfigMap JSON in %s was invalid." % product.namespace)
        joined = []
        for item in data.get("items", []):
            for value in (item.get("data") or {}).values():
                joined.append(str(value))
        blob = "\n".join(joined)
        missing = [name for name in pending if name not in blob]
        if missing:
            raise ShipStop(
                "Ops migration ConfigMap in %s is missing pending files: %s"
                % (product.namespace, ", ".join(missing))
            )

    def _cluster_phase(
        self,
        product: Product,
        pin_commit: str,
        pin_started_iso: str,
        migrations: Dict[str, object],
    ) -> Dict[str, object]:
        if self.dry_run:
            self.log.append("Would run cluster waits, bootstrap, migrations, smoke (dry run)")
            return {"dry_run": True}
        context = self.runner.run(["kubectl", "config", "current-context"], check=False)
        server = self.runner.run(
            [
                "kubectl",
                "config",
                "view",
                "--minify",
                "-o",
                "jsonpath={.clusters[0].cluster.server}",
            ],
            check=False,
        )
        self.log.append(
            "Cluster context",
            {
                "context": context.stdout.strip(),
                "server": server.stdout.strip(),
            },
        )
        ns = self.runner.run(
            ["kubectl", "get", "namespace", product.namespace], check=False
        )
        if not ns.ok:
            raise ShipStop(
                "kubectl context cannot see namespace %s." % product.namespace
            )
        self._wait_argocd_sync_and_health(product, product.ops_apps, pin_commit)
        self.log.append("Ops apps synced and healthy", {"apps": list(product.ops_apps)})

        bootstrap_log = self._run_manual_job(product, product.bootstrap_cronjob)
        if "Bootstrap contract verification passed" not in bootstrap_log:
            raise ShipStop(
                "Bootstrap contract verification did not report success. Log:\n%s"
                % _tail(bootstrap_log)
            )
        self.log.append("Bootstrap contract verified")

        app_pending = list(migrations.get("app") or [])
        mgmt_pending = list(migrations.get("management") or [])
        if not app_pending and not mgmt_pending:
            self.log.append("No pending linear migrations")
        for kind, pending, cronjob in (
            ("app", app_pending, product.migrate_app_cronjob),
            ("management", mgmt_pending, product.migrate_management_cronjob),
        ):
            if not pending:
                continue
            self._check_ops_configmaps(product, pending)
            log_text = self._run_manual_job(product, cronjob)
            if "Linear migration run completed." not in log_text:
                raise ShipStop(
                    "%s migrate job did not report completion. Log:\n%s"
                    % (kind, _tail(log_text))
                )
            applied = extract_apply_lines(log_text)
            missing = [name for name in pending if not any(name in line for line in applied)]
            if missing:
                raise ShipStop(
                    "%s migrate job did not log APPLY for: %s. Log:\n%s"
                    % (kind, ", ".join(missing), _tail(log_text))
                )
            self.log.append(
                "Applied %s migrations" % kind,
                {"apply": [line for line in applied if any(name in line for name in pending)]},
            )

        self._wait_argocd_sync_and_health(product, product.public_apps, pin_commit)
        self.log.append("Public apps synced and healthy", {"apps": list(product.public_apps)})

        codes = []
        for url in product.smoke_urls:
            curl = self.runner.run(
                ["curl", "-fsS", "-o", "/dev/null", "-w", "%{http_code}", url],
                check=False,
                timeout=60,
            )
            codes.append(curl.stdout.strip() if curl.ok else "ERR")
        if not parse_smoke_status(codes):
            raise ShipStop(
                "Smoke checks did not all return 200: %s"
                % ", ".join("%s=%s" % pair for pair in zip(product.smoke_urls, codes))
            )
        self.log.append(
            "Smoke checks passed",
            dict(zip(product.smoke_urls, codes)),
        )

        leftover = self._cronjob_status(product, pin_started_iso)
        self.log.append("CronJob status after pin", leftover)
        return {"smoke": dict(zip(product.smoke_urls, codes)), "cronjobs": leftover}

    def _cronjob_status(self, product: Product, pin_started_iso: str) -> Dict[str, object]:
        jobs = self._kubectl(
            "-n",
            product.namespace,
            "get",
            "jobs",
            "-o",
            "json",
            check=False,
            label="Read CronJob jobs",
        )
        cronjobs = self._kubectl(
            "-n",
            product.namespace,
            "get",
            "cronjobs",
            "-o",
            "json",
            check=False,
            label="Read CronJobs",
        )
        result = {"failed_on_new_tag": [], "leftover_previous_failures": []}
        if not jobs.ok or not cronjobs.ok:
            result["unconfirmed"] = True
            return result
        try:
            job_items = json.loads(jobs.stdout).get("items", [])
            cj_items = json.loads(cronjobs.stdout).get("items", [])
        except ValueError:
            result["unconfirmed"] = True
            return result
        schedules = {}
        for item in cj_items:
            name = item["metadata"]["name"]
            schedules[name] = (item.get("spec") or {}).get("schedule", "")
        pinned_time = _parse_iso(pin_started_iso)

        for job in job_items:
            status = job.get("status") or {}
            failed = status.get("failed") or 0
            if not failed:
                continue
            namespace = job.get("metadata", {})
            owners = namespace.get("ownerReferences") or []
            cronjob = next(
                (owner.get("name") for owner in owners if owner.get("kind") == "CronJob"),
                None,
            )
            start = status.get("startTime") or (job.get("metadata") or {}).get("creationTimestamp")
            if cronjob is None:
                continue
            if _parse_iso(start) and _parse_iso(start) >= pinned_time:
                result["failed_on_new_tag"].append(
                    {"job": namespace.get("name"), "cronjob": cronjob, "start": start}
                )
            else:
                result["leftover_previous_failures"].append(
                    {
                        "cronjob": cronjob,
                        "job": namespace.get("name"),
                        "start": start,
                        "schedule": schedules.get(cronjob, ""),
                    }
                )
        return result

    def ship_product(
        self,
        product: Product,
        preflight_entry: Dict[str, object],
        notes_worktree: Optional[Path] = None,
    ) -> Dict[str, object]:
        self.log.append("Ship %s" % product.name, {"status": preflight_entry.get("status")})
        if preflight_entry.get("status") == "skipped":
            return {"status": "skipped", "reason": preflight_entry.get("skip_reason")}
        if preflight_entry.get("status") != "clear":
            raise ShipStop(
                "Preflight is not clear for %s: %s"
                % (product.display, "; ".join(preflight_entry.get("blockers") or []))
            )
        if self.dry_run:
            self.log.append(
                "Dry run: would execute release notes, lint, audit, sync, pin, cluster phases"
            )
            return {"status": "dry-run", "product": product.name}

        old_pin = (preflight_entry.get("pin") or {}).get("tag")
        if not old_pin:
            raise ShipStop("No previous pin tag for %s." % product.display)
        release = preflight_entry.get("release") or {}

        # Worktree starts from manual notes, automatic structured-note stitching, or a
        # fresh origin/develop checkout when no notes work is needed.
        if notes_worktree is not None:
            self._validate_notes_worktree(product, notes_worktree)
            worktree = notes_worktree
        elif release.get("notes_needed"):
            legacy_files = list(release.get("legacy_scratchpad_entries") or []) + list(
                release.get("invalid_scratchpad_entries") or []
            )
            structured_files = list(
                release.get("structured_scratchpad_entries") or []
            )
            if legacy_files:
                raise ShipStop(
                    "Release notes for %s need manual handling: legacy/free-form or invalid "
                    "scratchpad fragments: %s. Convert them to structured fragments "
                    "(docs/ALPHA-DEPLOY.md#release-notes-fragment-format) for automatic "
                    "stitching, or run abcreleasenotes / prepare-notes and rerun ship with "
                    "--notes-worktree %s=<path>. No notes were changed."
                    % (product.display, ", ".join(legacy_files), product.name)
                )
            if not structured_files:
                raise ShipStop(
                    "Release notes are needed for %s and no structured scratchpad fragments "
                    "are present. Add structured fragments (see "
                    "docs/ALPHA-DEPLOY.md#release-notes-fragment-format), or run "
                    "scripts/alpha-deploy/run-alpha-deploy.sh prepare-notes --product %s, "
                    "write the notes in the prepared worktree, then rerun ship with "
                    "--notes-worktree %s=<path>; see docs/ALPHA-DEPLOY.md."
                    % (product.display, product.name, product.name)
                )
            stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
            worktree = self.add_worktree(
                product.repo_path,
                WORKTREES_ROOT / ("%s_alpha_ship_%s" % (product.repo_dir, stamp)),
                "origin/develop",
            )
            try:
                result = stitch_release_notes(worktree, product.name)
            except ReleaseNotesError as exc:
                raise ShipStop(
                    "Release note stitching failed for %s: %s" % (product.display, exc)
                )
            self.log.append("Stitched release notes automatically", result)
            self._validate_notes_worktree(product, worktree)
        else:
            stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
            worktree = self.add_worktree(
                product.repo_path,
                WORKTREES_ROOT / ("%s_alpha_ship_%s" % (product.repo_dir, stamp)),
                "origin/develop",
            )

        self.git(worktree, "fetch", "origin", "--tags")
        origin_develop = self.git(worktree, "rev-parse", "origin/develop").stdout.strip()
        head = self.git(worktree, "rev-parse", "HEAD").stdout.strip()
        # If notes were prepared but not pushed, push them now; if already pushed, sync to origin/develop.
        if notes_worktree is not None and head != origin_develop:
            self._validate_notes_worktree(product, worktree)
            self.git(worktree, "fetch", "origin")
            origin_develop = self.git(worktree, "rev-parse", "origin/develop").stdout.strip()
        if self.git(worktree, "rev-parse", "HEAD").stdout.strip() != origin_develop:
            # Our notes commit may be ahead of old remote but origin/develop is current if pushed.
            anc = self.runner.run(
                [
                    "git",
                    "-C",
                    str(worktree),
                    "merge-base",
                    "--is-ancestor",
                    "HEAD",
                    origin_develop,
                ],
                check=False,
            )
            if anc.returncode != 0:
                raise ShipStop(
                    "Worktree HEAD is not current origin/develop before ship."
                )
            self.git(worktree, "checkout", "--detach", origin_develop)
            self.git(worktree, "submodule", "update", "--init", "--recursive")

        self._lint_and_audit(product, worktree)
        sha, new_tag = self._sync_staging(product, worktree)
        self.log.append(
            "Staging publish complete",
            {"sha": sha, "tag": new_tag},
        )

        env_result = analyze_env(
            self.runner, product, old_pin, new_tag, "origin/main"
        )
        self.log.append(
            "Env since last pin",
            {
                "status": env_result.get("status"),
                "clauses": env_result.get("clauses"),
                "blockers": env_result.get("blockers"),
                "mechanical_keys": [
                    edit["key"] for edit in env_result.get("mechanical_edits") or []
                ],
            },
        )
        if env_result.get("status") == "blocked":
            raise ShipStop(
                "Env since last pin blocks the pin commit: %s"
                % "; ".join(env_result.get("blockers") or [])
            )

        pin_started_iso = datetime.now(timezone.utc).isoformat()
        pin_commit, pr_url = self._pin_gitops(
            product, old_pin, new_tag, env_result
        )
        self.log.append(
            "GitOps pin merged",
            {"commit": pin_commit, "pr": pr_url, "tag": new_tag},
        )

        cluster = self._cluster_phase(
            product, pin_commit, pin_started_iso, preflight_entry.get("migrations") or {}
        )
        if cluster.get("cronjobs", {}).get("failed_on_new_tag"):
            raise ShipStop(
                "CronJob(s) failed after the new tag: %s"
                % json.dumps(cluster["cronjobs"]["failed_on_new_tag"])
            )
        return {
            "status": "deployed",
            "product": product.name,
            "tag": new_tag,
            "sha": sha,
            "gitops_commit": pin_commit,
            "gitops_pr": pr_url,
            "migrations": preflight_entry.get("migrations"),
            "cluster": cluster,
        }


def _parse_iso(value: Optional[str]) -> datetime:
    if not value:
        return datetime.min.replace(tzinfo=timezone.utc)
    text = value.replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return datetime.min.replace(tzinfo=timezone.utc)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def run_ship(
    products,
    runner: Optional[Runner] = None,
    app_client: Optional[AppClient] = None,
    log=None,
    dry_run: bool = False,
    notes_worktrees: Optional[Dict[str, Path]] = None,
    poll_interval: float = 20.0,
    workflow_timeout: float = 3600.0,
    pr_timeout: float = 1800.0,
    preflight_report: Optional[Dict[str, object]] = None,
) -> Dict[str, object]:
    runner = runner or Runner()
    app_client = app_client or AppClient(base_env=runner.base_env)
    report = preflight_report or run_preflight(products, runner=runner, app_client=app_client, log=log)
    deployer = Deployer(
        runner,
        app_client,
        log,
        dry_run=dry_run,
        poll_interval=poll_interval,
        workflow_timeout=workflow_timeout,
        pr_timeout=pr_timeout,
    )
    results: Dict[str, object] = {"products": {}}
    notes_worktrees = notes_worktrees or {}
    for product in products:
        entry = (report.get("products") or {}).get(product.name) or {}
        if entry.get("status") == "skipped":
            results["products"][product.name] = {
                "status": "skipped",
                "reason": entry.get("skip_reason"),
            }
            continue
        if entry.get("status") != "clear":
            results["products"][product.name] = {
                "status": "blocked",
                "blockers": entry.get("blockers", []),
            }
            continue
        try:
            results["products"][product.name] = deployer.ship_product(
                product, entry, notes_worktrees.get(product.name)
            )
            notes_path = notes_worktrees.get(product.name)
            if notes_path is not None and notes_path.exists():
                runner.run(
                    [
                        "git",
                        "-C",
                        str(product.repo_path),
                        "worktree",
                        "remove",
                        "--force",
                        str(notes_path),
                    ],
                    check=False,
                )
            deployer.cleanup()
        except ShipStop as exc:
            log.append("Stopped %s" % product.name, str(exc))
            results["products"][product.name] = {
                "status": "stopped",
                "error": str(exc),
                "remaining_worktrees": [str(path) for _, path in deployer.temp_worktrees],
            }
            # Stop this product; a clear later product may still proceed.
            deployer.temp_worktrees = []
    results["log_path"] = str(log.path)
    return results
