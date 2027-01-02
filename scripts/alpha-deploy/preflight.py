"""Read-only preflight for the dual-product alpha deploy."""

from __future__ import annotations

import base64
import json
import re
import subprocess
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

from checks import (
    classify_change_set,
    compute_pending_migrations,
    format_pod_waiting_failure,
    is_nonshipping_path,
    is_placeholder_tag,
    parse_refs_from_git_grep,
    pod_waiting_failure,
)
from command import CommandError, Runner
from config import (
    MIN_OPENBAO_TTL_SECONDS,
    ORG_SHARED_ROOT,
    PRODUCTS,
    REPOS_ROOT,
    Product,
)
from env_analysis import analyze_env
from github_app import AppClient, HelperError
from release_notes import classify_fragment_text, legacy_scratchpad_text_has_entries


def _run(runner, argv, cwd=None, check=False, env=None):
    try:
        return runner.run(argv, cwd=cwd, check=check, env=env)
    except CommandError as exc:
        return exc  # type: ignore[return-value]


def _git_out(runner, repo, args, check=False):
    result = runner.run(["git", "-C", str(repo), *args], check=False)
    return result


def _origin_matches(origin: str, repo: str) -> bool:
    normalized = origin.strip().replace(":", "/").rstrip("/")
    return normalized.endswith(repo + ".git") or normalized.endswith(repo)


def _is_ancestor(runner, repo, older: str, newer: str) -> bool:
    result = runner.run(
        ["git", "-C", str(repo), "merge-base", "--is-ancestor", older, newer],
        check=False,
    )
    return result.returncode == 0


def _git_show(runner, repo, ref: str, path: str) -> Optional[str]:
    result = runner.run(
        ["git", "-C", str(repo), "show", "%s:%s" % (ref, path)], check=False
    )
    return result.stdout if result.ok else None


def _locked_versions(text: str, names: Tuple[str, ...]) -> Dict[str, str]:
    try:
        data = json.loads(text)
    except Exception:
        return {}
    found: Dict[str, str] = {}
    for path, entry in (data.get("packages") or {}).items():
        for name in names:
            if path.endswith("node_modules/" + name):
                version = entry.get("version")
                if version:
                    found[name] = version
    return found


def _declared_range(runner, repo, package_json_paths: List[str], name: str) -> Optional[str]:
    for path in package_json_paths:
        text = _git_show(runner, repo, "origin/develop", path)
        if not text:
            continue
        try:
            data = json.loads(text)
        except Exception:
            continue
        for section in ("dependencies", "devDependencies", "optionalDependencies"):
            value = (data.get(section) or {}).get(name)
            if value:
                return value
    return None


def _range_accepts(declared: str, version: str) -> bool:
    if not declared or not re.match(r"^\d+\.\d+\.\d+$", version):
        return False
    if declared.startswith("^"):
        base = declared[1:].split(".")
        target = version.split(".")
        if base[0] != target[0]:
            return False
        if int(base[0]) == 0:
            if int(target[1]) != int(base[1]):
                return False
            if len(base) > 2 and int(base[2]) > 0 and int(target[2]) < int(base[2]):
                return False
            return int(target[2]) >= 0
        return int(target[1]) >= int(base[1]) and int(target[2]) >= 0
    if declared.startswith("~"):
        base = declared[1:].split(".")
        return version.startswith(".".join(base[:2]))
    return version == declared


def _npm_latest(runner, package: str) -> Optional[str]:
    result = runner.run(["npm", "view", package, "version"], check=False)
    if not result.ok:
        return None
    value = result.stdout.strip().splitlines()
    return value[-1].strip() if value else None


def _worktree_state(runner, product: Product, env=None) -> List[str]:
    blockers: List[str] = []
    repo = product.repo_path
    result = runner.run(["git", "-C", str(repo), "status", "--porcelain"], check=False)
    if not result.ok:
        return ["Cannot read %s worktree status." % product.display]
    lines = [line for line in result.stdout.splitlines() if line.strip()]
    if lines:
        if all(line.strip() == "M org-shared" or line == " M org-shared" for line in lines):
            recorded = runner.run(
                ["git", "-C", str(repo), "rev-parse", "HEAD:org-shared"], check=False
            )
            sub = repo / "org-shared"
            sub_head = runner.run(
                ["git", "-C", str(sub), "rev-parse", "HEAD"], check=False
            )
            sub_status = runner.run(
                ["git", "-C", str(sub), "status", "--porcelain"], check=False
            )
            if (
                recorded.ok
                and sub_head.ok
                and not sub_status.stdout.strip()
                and recorded.stdout.strip()
                and sub_head.stdout.strip()
                and recorded.stdout.strip() != sub_head.stdout.strip()
                and _is_ancestor(runner, repo, sub_head.stdout.strip(), recorded.stdout.strip())
            ):
                if env is not None:
                    update = runner.run(
                        ["git", "-C", str(repo), "submodule", "update", "--init", "--recursive"],
                        check=False,
                        env=env,
                    )
                    if update.ok:
                        recheck = runner.run(
                            ["git", "-C", str(repo), "status", "--porcelain"], check=False
                        )
                        lines = [line for line in recheck.stdout.splitlines() if line.strip()]
                        if not lines:
                            return []
            blockers.append(
                "Dirty org-shared submodule in %s. Resolve it per docs/ALPHA-DEPLOY.md before deploying."
                % product.display
            )
        else:
            blockers.append(
                "Dirty %s worktree: %s"
                % (product.display, ", ".join(line.strip() for line in lines))
            )
    return blockers


def _check_pin(runner, product: Product) -> Tuple[Optional[str], List[str]]:
    blockers: List[str] = []
    gitops = product.gitops_path
    out = runner.run(
        [
            "git",
            "-C",
            str(gitops),
            "grep",
            "-h",
            "-E",
            "ref=",
            "origin/main",
            "--",
            product.gitops_app_dir,
        ],
        check=False,
    )
    if not out.ok:
        return None, ["Cannot read the pinned tag from %s." % product.gitops_repo]
    refs = parse_refs_from_git_grep(out.stdout)
    if not refs:
        return None, ["No ?ref= pinned tag found in %s/%s." % (product.gitops_repo, product.gitops_app_dir)]
    if len(refs) > 1:
        return None, [
            "Multiple pinned tags in %s/%s: %s"
            % (product.gitops_repo, product.gitops_app_dir, ", ".join(refs))
        ]
    tag = refs[0]
    if is_placeholder_tag(tag):
        return tag, ["Pinned value %s is a placeholder, not a real staging tag." % tag]
    verify = runner.run(
        ["git", "-C", str(product.repo_path), "rev-parse", "--verify", "%s^{commit}" % tag],
        check=False,
    )
    if not verify.ok:
        return tag, ["Pinned tag %s does not exist in %s." % (tag, product.repo)]
    return tag, blockers


def _release_info(runner, product: Product) -> Dict[str, object]:
    repo = product.repo_path
    pkg_text = _git_show(runner, repo, "origin/develop", "package.json") or "{}"
    try:
        version = str(json.loads(pkg_text).get("version", ""))
    except Exception:
        version = ""
    version = version.split("-", 1)[0]
    scratch_files = runner.run(
        [
            "git",
            "-C",
            str(repo),
            "ls-tree",
            "-r",
            "--name-only",
            "origin/develop",
            "--",
            "release-notes/scratchpad",
        ],
        check=False,
    ).stdout.splitlines()
    entries = [
        path
        for path in scratch_files
        if path.endswith(".md") and not path.endswith("/README.md")
    ]
    structured_entries = []
    legacy_entries = []
    invalid_entries = []
    for path in entries:
        text = _git_show(runner, repo, "origin/develop", path) or ""
        kind = classify_fragment_text(text, product.name)
        if kind == "structured":
            structured_entries.append(path)
        elif kind == "legacy":
            legacy_entries.append(path)
        else:
            invalid_entries.append(path)
    legacy = _git_show(runner, repo, "origin/develop", "release-notes/scratchpad.md")
    legacy_scratchpad = legacy_scratchpad_text_has_entries(legacy, product.name)
    if legacy_scratchpad:
        legacy_entries.append("release-notes/scratchpad.md")
    notes_path = "release-notes/%s.md" % version
    notes_text = _git_show(runner, repo, "origin/develop", notes_path)
    notes_missing = not (notes_text and notes_text.strip())
    paths_to_check = [notes_path]
    if product.name == "podverse":
        paths_to_check.append("release-notes/mobile/%s.md" % version)
        paths_to_check.append("release-notes/web/%s.md" % version)
    missing_files = []
    for path in paths_to_check:
        text = _git_show(runner, repo, "origin/develop", path)
        if not (text and text.strip()):
            missing_files.append(path)
    return {
        "version": version,
        "scratchpad_entries": structured_entries + legacy_entries + invalid_entries,
        "structured_scratchpad_entries": structured_entries,
        "legacy_scratchpad_entries": legacy_entries,
        "invalid_scratchpad_entries": invalid_entries,
        "notes_file": notes_path,
        "missing_notes": missing_files,
        "notes_needed": bool(entries or legacy_scratchpad or missing_files),
    }


def _diff_paths(runner, repo, old: str, new: str) -> List[str]:
    result = runner.run(
        ["git", "-C", str(repo), "diff", "--name-only", "%s..%s" % (old, new)],
        check=False,
    )
    if not result.ok:
        return []
    return [line for line in result.stdout.splitlines() if line.strip()]


def _partytime_blockers(runner, product: Product, env=None) -> Tuple[List[str], List[str]]:
    blockers: List[str] = []
    warnings: List[str] = []
    if not product.partytime_dependency:
        return blockers, warnings
    partytime = REPOS_ROOT / "partytime"
    if not partytime.is_dir():
        return ["Partytime checkout is missing at %s." % partytime], warnings
    status = runner.run(["git", "-C", str(partytime), "status", "--porcelain"], check=False)
    if status.returncode != 0:
        blockers.append("Cannot read partytime worktree status.")
    elif status.stdout.strip():
        blockers.append("Partytime worktree is dirty: %s" % status.stdout.strip().replace("\n", ", "))
    if env is not None:
        fetch = runner.run(
            ["git", "-C", str(partytime), "fetch", "origin", "--tags"],
            check=False,
            env=env,
        )
        if not fetch.ok:
            warnings.append("Could not fetch partytime tags from origin; using local refs.")
    diverged = runner.run(
        ["git", "-C", str(partytime), "rev-list", "--left-right", "--count", "HEAD...origin/develop"],
        check=False,
    )
    if diverged.ok:
        parts = diverged.stdout.strip().split()
        if len(parts) == 2 and (int(parts[0]) > 0 and int(parts[1]) > 0):
            blockers.append("Partytime local develop diverged from origin/develop.")
    latest = _npm_latest(runner, "podverse-partytime")
    locks = {}
    for path in product.package_lock_paths:
        text = _git_show(runner, product.repo_path, "origin/develop", path)
        if text:
            found = _locked_versions(text, ("podverse-partytime",))
            if "podverse-partytime" in found:
                locks[path] = found["podverse-partytime"]
    declared = _declared_range(
        runner,
        product.repo_path,
        ["package.json", "apps/mobile/package.json"],
        "podverse-partytime",
    )
    if latest and locks:
        if any(version != latest and _range_accepts(declared or "", latest) for version in locks.values()):
            blockers.append(
                "Podverse needs a podverse-partytime lock bump (%s -> %s; declared %s). "
                "Published npm latest is %s; operator updates the Podverse lockfiles "
                "(this command does not edit consumer lockfiles)."
                % (
                    ", ".join(sorted(set(locks.values()))),
                    latest,
                    declared or "unpinned",
                    latest,
                )
            )
        elif any(version != latest for version in locks.values()):
            warnings.append(
                "podverse-partytime npm latest is %s while Podverse locks %s."
                % (latest, ", ".join(sorted(set(locks.values()))))
            )
    elif not latest:
        warnings.append("Could not read npm latest for podverse-partytime.")
    tags = runner.run(
        ["git", "-C", str(partytime), "tag", "--list", "--sort=-version:refname"], check=False
    ).stdout.splitlines()
    stable = None
    for tag in tags:
        if not re.match(r"^v\d+\.\d+\.\d+$", tag):
            continue
        on_main = runner.run(
            [
                "git",
                "-C",
                str(partytime),
                "merge-base",
                "--is-ancestor",
                tag,
                "origin/main",
            ],
            check=False,
        )
        if on_main.ok:
            stable = tag
            break
    if stable:
        changed = _diff_paths(runner, partytime, stable, "origin/develop")
        unpublished = [
            path
            for path in changed
            if path.startswith("src/") or path in ("package.json", "package-lock.json")
        ]
        if unpublished:
            blockers.append(
                "Partytime origin/develop has unreleased stable changes since %s: %s. "
                "Operator must run standalone-package-release before Podverse alpha deploy resumes."
                % (stable, ", ".join(unpublished))
            )
    return blockers, warnings


def _org_shared_blockers(runner, product: Product) -> Tuple[List[str], List[str]]:
    blockers: List[str] = []
    warnings: List[str] = []
    org_shared = REPOS_ROOT / "org-shared"
    if not org_shared.is_dir():
        return ["org-shared checkout is missing at %s." % org_shared], warnings
    locks: Dict[str, str] = {}
    for path in product.package_lock_paths:
        text = _git_show(runner, product.repo_path, "origin/develop", path)
        if text:
            try:
                data = json.loads(text)
            except Exception:
                continue
            for key, entry in (data.get("packages") or {}).items():
                if key.endswith("node_modules/@podverse/org-tokens") or key.endswith(
                    "node_modules/@podverse/org-react-web"
                ) or key.endswith("node_modules/@podverse/org-react-native"):
                    name = key.rsplit("node_modules/", 1)[1]
                    if entry.get("version"):
                        locks[name] = entry["version"]
    dir_map = {
        "@podverse/org-tokens": "packages/tokens",
        "@podverse/org-react-web": "packages/react-web",
        "@podverse/org-react-native": "packages/react-native",
    }
    for name, locked in sorted(locks.items()):
        latest = _npm_latest(runner, name)
        if not latest:
            warnings.append("Could not read npm latest for %s." % name)
            continue
        if locked != latest:
            warnings.append(
                "%s lock %s differs from npm latest %s; alpha image keeps the lock version."
                % (name, locked, latest)
            )
        short = name.split("/", 1)[1]
        tags = runner.run(
            [
                "git",
                "-C",
                str(org_shared),
                "tag",
                "--list",
                "*%s-v*" % short,
                "--sort=-version:refname",
            ],
            check=False,
        ).stdout.splitlines()
        tag = next((t for t in tags if re.match(r"^%s-v\d+\.\d+\.\d+$" % re.escape(short), t)), None)
        if tag:
            unpublished = runner.run(
                [
                    "git",
                    "-C",
                    str(org_shared),
                    "log",
                    "--oneline",
                    "%s..origin/main" % tag,
                    "--",
                    dir_map[name],
                ],
                check=False,
            ).stdout.strip()
            if unpublished:
                blockers.append(
                    "%s has unpublished changes on org-shared origin/main since %s. "
                    "Operator runs org-packages-release; this command does not merge or publish org-shared."
                    % (name, tag)
                )
    return blockers, warnings


def _metaboost_signing_warnings(runner, product: Product) -> List[str]:
    if product.name != "metaboost":
        return []
    tags = runner.run(
        [
            "git",
            "-C",
            str(product.repo_path),
            "tag",
            "--list",
            "metaboost-signing-v*",
            "--sort=-version:refname",
        ],
        check=False,
    ).stdout.splitlines()
    if not tags:
        return []
    changed = _diff_paths(
        runner, product.repo_path, tags[0], "origin/develop"
    )
    shippable = [
        path
        for path in changed
        if path.startswith("packages/metaboost-signing/")
        and not path.endswith((".test.ts", ".test.mjs"))
    ]
    if shippable:
        return [
            "metaboost-signing changed on develop since %s; npm publish is a product consequence, "
            "the alpha image ships the monorepo copy." % tags[0]
        ]
    return []


def _migration_state(
    runner,
    product: Product,
    cluster_ok: bool,
    namespace_ok: bool,
) -> Dict[str, object]:
    repo = product.repo_path
    base = "infra/k8s/base/ops/source/database/linear-migrations"
    result = {"status": "none", "app": [], "management": [], "blockers": []}
    if not namespace_ok or not cluster_ok:
        result["status"] = "unconfirmed"
        result["blockers"].append(
            "Cannot read %s cluster migrations; pending list is unconfirmed." % product.display
        )
        return result
    git_files = {}
    for db in ("app", "management"):
        files = runner.run(
            [
                "git",
                "-C",
                str(repo),
                "ls-tree",
                "-r",
                "--name-only",
                "origin/develop",
                "--",
                "%s/%s" % (base, db),
            ],
            check=False,
        ).stdout.splitlines()
        git_files[db] = [path for path in files if path.endswith(".sql")]

    def query(db_name: str) -> Optional[List[str]]:
        escaped = db_name.replace("'", "")
        sql = "SELECT migration_filename FROM linear_migration_history ORDER BY 1;"
        cmd = (
            'psql -U "$POSTGRES_USER" -d %s -tAc "%s"' % (escaped, sql)
        )
        out = runner.run(
            [
                "kubectl",
                "-n",
                product.namespace,
                "exec",
                product.db_pod,
                "--",
                "bash",
                "-c",
                cmd,
            ],
            check=False,
        )
        if not out.ok:
            return None
        return [line.strip() for line in out.stdout.splitlines() if line.strip()]

    app_db_out = runner.run(
        [
            "kubectl",
            "-n",
            product.namespace,
            "exec",
            product.db_pod,
            "--",
            "bash",
            "-c",
            'printf "%s" "$POSTGRES_DB"',
        ],
        check=False,
    )
    if not app_db_out.ok or not app_db_out.stdout.strip():
        result["status"] = "unconfirmed"
        result["blockers"].append(
            "Cannot read the %s app database name; pending migrations are unconfirmed."
            % product.display
        )
        return result
    applied_app = query(app_db_out.stdout.strip())
    if applied_app is None:
        result["status"] = "unconfirmed"
        result["blockers"].append(
            "Cannot read linear_migration_history from %s app database." % product.display
        )
        return result

    mgmt_name = None
    overlay_guess = _git_show(
        runner,
        product.gitops_path,
        "origin/main",
        "%s/management-api/source/management-api.env" % product.gitops_app_dir,
    )
    if overlay_guess:
        from checks import parse_env_file

        mgmt_name = parse_env_file(overlay_guess).get("DB_MANAGEMENT_NAME")
    if not mgmt_name:
        encoded = runner.run(
            [
                "kubectl",
                "-n",
                product.namespace,
                "get",
                "secret",
                product.db_secret,
                "-o",
                "jsonpath={.data.%s}" % product.db_management_secret_key,
            ],
            check=False,
        )
        if encoded.ok and encoded.stdout.strip():
            try:
                mgmt_name = base64.b64decode(encoded.stdout.strip()).decode("utf-8").strip()
            except Exception:
                mgmt_name = None
    if not mgmt_name:
        result["status"] = "unconfirmed"
        result["blockers"].append(
            "Cannot determine the %s management database name; pending migrations are unconfirmed."
            % product.display
        )
        return result
    applied_mgmt = query(mgmt_name)
    if applied_mgmt is None:
        result["status"] = "unconfirmed"
        result["blockers"].append(
            "Cannot read linear_migration_history from %s management database." % product.display
        )
        return result

    app_pending = compute_pending_migrations(git_files["app"], applied_app)
    mgmt_pending = compute_pending_migrations(git_files["management"], applied_mgmt)
    result["app"] = app_pending
    result["management"] = mgmt_pending
    result["status"] = "pending" if app_pending or mgmt_pending else "none"
    return result


def _kubectl_context(runner) -> Dict[str, object]:
    ctx = runner.run(["kubectl", "config", "current-context"], check=False)
    server = runner.run(
        ["kubectl", "config", "view", "--minify", "-o", "jsonpath={.clusters[0].cluster.server}"],
        check=False,
    )
    return {
        "context": ctx.stdout.strip() if ctx.ok else "",
        "server": server.stdout.strip() if server.ok else "",
        "ok": bool(ctx.ok and ctx.stdout.strip()),
    }


def _pod_waiting_blockers(runner, product: Product) -> List[str]:
    result = runner.run(
        ["kubectl", "-n", product.namespace, "get", "pods", "-o", "json"],
        check=False,
    )
    if not result.ok:
        return []
    try:
        items = json.loads(result.stdout).get("items", [])
    except ValueError:
        return []
    blockers: List[str] = []
    seen = set()
    for pod in items:
        failure = pod_waiting_failure(pod)
        if not failure:
            continue
        key = (failure.get("pod"), failure.get("reason"))
        if key in seen:
            continue
        seen.add(key)
        blockers.append(format_pod_waiting_failure(product.namespace, failure))
    return blockers


def run_preflight(
    products,
    runner: Optional[Runner] = None,
    app_client: Optional[AppClient] = None,
    log=None,
    check_external: bool = True,
) -> Dict[str, object]:
    runner = runner or Runner()
    app_client = app_client or AppClient()
    report: Dict[str, object] = {
        "timestamp": None,
        "openbao": {},
        "kubectl": {},
        "products": {},
    }

    global_blockers: List[str] = []

    # OpenBao session
    token = runner.run(["bao", "token", "lookup", "-format=json"], check=False)
    if not token.ok:
        global_blockers.append(
            "OpenBao is not logged in. On the host, log in with an identity that has the "
            "openbao-operator or alpha-deploy policy; see docs/ALPHA-DEPLOY.md."
        )
        report["openbao"] = {"ok": False}
    else:
        try:
            payload = json.loads(token.stdout)
            ttl = int((payload.get("data") or {}).get("ttl", payload.get("ttl", 0)))
        except Exception:
            ttl = 0
        report["openbao"] = {"ok": ttl >= MIN_OPENBAO_TTL_SECONDS, "ttl_seconds": ttl}
        if ttl < MIN_OPENBAO_TTL_SECONDS:
            global_blockers.append(
                "OpenBao token TTL is %ds (< %ds). Renew the host operator login; see "
                "docs/ALPHA-DEPLOY.md." % (ttl, MIN_OPENBAO_TTL_SECONDS)
            )

    kubectl = _kubectl_context(runner)
    report["kubectl"] = kubectl
    if not kubectl["ok"]:
        global_blockers.append("Cannot read kubectl current context.")

    # GitHub App auth for installed repos
    app_ok = True
    for repo in (
        "podverse/podverse",
        "podverse/metaboost",
        "podverse/k.podcastdj.com",
        "podverse/metaboost.cc",
    ):
        try:
            app_client.token(repo)
        except HelperError as exc:
            app_ok = False
            global_blockers.append(
                "podverse-alpha-deploy GitHub App cannot authenticate for %s: %s" % (repo, exc)
            )
    report["github_app"] = {"ok": app_ok}

    for product in products:
        entry: Dict[str, object] = {
            "name": product.name,
            "display": product.display,
            "status": "blocked",
            "blockers": [],
            "warnings": [],
            "notes": [],
            "env": {},
            "migrations": {},
            "changes": {},
            "pin": {},
        }
        blockers: List[str] = list(global_blockers)
        warnings: List[str] = list(entry["warnings"])
        repo = product.repo_path
        gitops = product.gitops_path
        try:
            product_env = app_client.env(product.repo)
        except HelperError:
            product_env = None

        if not repo.is_dir():
            blockers.append("%s checkout is missing at %s." % (product.display, repo))
        else:
            origin = runner.run(
                ["git", "-C", str(repo), "remote", "get-url", "origin"], check=False
            )
            if not origin.ok or not _origin_matches(origin.stdout, product.repo):
                blockers.append(
                    "%s origin does not match %s." % (product.display, product.repo)
                )
            blockers.extend(_worktree_state(runner, product, env=product_env))
            if runner.run(
                ["git", "-C", str(repo), "rev-parse", "--verify", "refs/heads/develop"],
                check=False,
            ).ok:
                local = runner.run(
                    ["git", "-C", str(repo), "rev-parse", "refs/heads/develop"], check=False
                ).stdout.strip()
                remote = runner.run(
                    ["git", "-C", str(repo), "rev-parse", "origin/develop"], check=False
                ).stdout.strip()
                if local and remote and local != remote:
                    if not (
                        _is_ancestor(runner, repo, local, remote)
                        or _is_ancestor(runner, repo, remote, local)
                    ):
                        blockers.append(
                            "Local develop has diverged from origin/develop in %s." % product.display
                        )
            if not _is_ancestor(runner, repo, "origin/staging", "origin/develop"):
                blockers.append(
                    "origin/staging is not a fast-forward ancestor of origin/develop in %s."
                    % product.display
                )
            if product_env is None:
                blockers.append(
                    "Cannot fetch %s: GitHub App authentication is unavailable."
                    % product.display
                )
            else:
                fetch = runner.run(
                    ["git", "-C", str(repo), "fetch", "origin", "--tags"],
                    check=False,
                    env=product_env,
                )
                if not fetch.ok:
                    blockers.append("Cannot fetch %s." % product.display)

        if not gitops.is_dir():
            blockers.append(
                "%s GitOps checkout is missing at %s." % (product.display, gitops)
            )
        else:
            origin = runner.run(
                ["git", "-C", str(gitops), "remote", "get-url", "origin"], check=False
            )
            if not origin.ok or not _origin_matches(origin.stdout, product.gitops_repo):
                blockers.append(
                    "%s origin does not match %s." % (product.display, product.gitops_repo)
                )

        pin, pin_blockers = _check_pin(runner, product) if repo.is_dir() and gitops.is_dir() else (None, [])
        blockers.extend(pin_blockers)
        entry["pin"] = {"tag": pin}

        if pin and repo.is_dir():
            paths = _diff_paths(runner, repo, pin, "origin/develop")
            change = classify_change_set(paths, product.has_mobile)
            entry["changes"] = {
                "count": len(paths),
                "server_count": len(change["server"]),
                "mobile_count": len(change["mobile"]),
                "has_server": change["has_server"],
                "has_mobile": change["has_mobile"],
                "sample_server": change["server"][:10],
                "sample_mobile": change["mobile"][:10],
            }
            if not change["has_server"]:
                if not blockers:
                    entry["status"] = "skipped"
                    entry["skip_reason"] = "Nothing to ship: no server changes since %s." % pin
                    entry["notes"].append(
                        "Cluster is already on the pinned tag %s." % pin
                    )
                    if change["has_mobile"]:
                        entry["notes"].append(
                            "Mobile changes exist; this command does not build or submit them."
                        )
                report["products"][product.name] = entry
                continue

        if repo.is_dir() and gitops.is_dir() and not any("Pin" in b for b in blockers):
            env_result = analyze_env(runner, product, pin or "", "origin/develop", "origin/main")
            entry["env"] = env_result
            blockers.extend(env_result.get("blockers", []))
            for clause in env_result.get("clauses", []):
                warnings.append("Env: %s" % clause)

        if repo.is_dir():
            release = _release_info(runner, product)
            entry["release"] = release
            if release["notes_needed"]:
                if release.get("legacy_scratchpad_entries") or release.get(
                    "invalid_scratchpad_entries"
                ):
                    detail = "legacy/free-form or invalid fragments need manual handling: " + ", ".join(
                        release.get("legacy_scratchpad_entries", [])
                        + release.get("invalid_scratchpad_entries", [])
                    )
                elif release.get("structured_scratchpad_entries"):
                    detail = "structured fragments auto-stitch on ship: " + ", ".join(
                        release["structured_scratchpad_entries"]
                    )
                    if release.get("missing_notes"):
                        detail += " (also missing notes: " + ", ".join(release["missing_notes"]) + ")"
                elif release["scratchpad_entries"]:
                    detail = "scratchpad entries: " + ", ".join(release["scratchpad_entries"])
                else:
                    detail = "missing/empty notes: " + ", ".join(release["missing_notes"])
                entry["notes"].append(
                    "Release notes needed for %s: %s" % (release["notes_file"], detail)
                )

        if check_external and repo.is_dir():
            pt_blockers, pt_warnings = _partytime_blockers(
                runner, product, env=product_env
            )
            blockers.extend(pt_blockers)
            warnings.extend(pt_warnings)
            os_blockers, os_warnings = _org_shared_blockers(runner, product)
            blockers.extend(os_blockers)
            warnings.extend(os_warnings)
            warnings.extend(_metaboost_signing_warnings(runner, product))

        if repo.is_dir():
            ns_ok = False
            if kubectl["ok"]:
                ns = runner.run(
                    ["kubectl", "get", "namespace", product.namespace], check=False
                )
                ns_ok = ns.ok
                if not ns_ok:
                    blockers.append(
                        "kubectl context %s cannot see namespace %s."
                        % (kubectl.get("context"), product.namespace)
                    )
                if ns_ok:
                    blockers.extend(_pod_waiting_blockers(runner, product))
            migrations = _migration_state(runner, product, bool(kubectl["ok"]), ns_ok)
            entry["migrations"] = migrations
            blockers.extend(migrations.get("blockers", []))

        entry["blockers"] = blockers
        entry["warnings"] = warnings
        if blockers:
            entry["status"] = "blocked"
        elif entry["status"] != "skipped":
            entry["status"] = "clear"
        report["products"][product.name] = entry

    if log is not None:
        log.append("Preflight", report)
    return report


def format_preflight(report: Dict[str, object]) -> str:
    lines = []
    for name, entry in report.get("products", {}).items():
        lines.append("%s: %s" % (entry["display"], entry["status"]))
        pin = (entry.get("pin") or {}).get("tag")
        if pin:
            lines.append("  pin: %s" % pin)
        changes = entry.get("changes") or {}
        if changes:
            lines.append(
                "  changes: %d server, %d mobile"
                % (changes.get("server_count", 0), changes.get("mobile_count", 0))
            )
        migrations = entry.get("migrations") or {}
        if migrations:
            lines.append(
                "  migrations: %s (app=%d, management=%d)"
                % (
                    migrations.get("status", "unconfirmed"),
                    len(migrations.get("app", [])),
                    len(migrations.get("management", [])),
                )
            )
        env = entry.get("env") or {}
        if env:
            lines.append("  env: %s" % env.get("status", "unconfirmed"))
            for clause in env.get("clauses", []):
                lines.append("    - %s" % clause)
        for note in entry.get("notes", []):
            lines.append("  note: %s" % note)
        for warning in entry.get("warnings", []):
            lines.append("  warning: %s" % warning)
        for blocker in entry.get("blockers", []):
            lines.append("  BLOCKER: %s" % blocker)
    return "\n".join(lines)
