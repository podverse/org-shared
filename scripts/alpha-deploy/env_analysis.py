"""Classify env changes since the previous GitOps pin."""

from __future__ import annotations

import re
from typing import Dict, List, Optional, Set, Tuple

from checks import (
    IGNORED_ENV_KEYS,
    STALE_SENSITIVE_RE,
    determine_component,
    is_env_related_path,
    parse_env_file,
    parse_git_diff_env_keys,
    parse_required_keys,
    parse_validation_diff_keys,
)
from command import Runner


def _git_show(runner: Runner, repo, ref: str, path: str) -> Optional[str]:
    result = runner.run(
        ["git", "-C", str(repo), "show", "%s:%s" % (ref, path)],
        check=False,
    )
    if not result.ok:
        return None
    return result.stdout


def _files_at(runner: Runner, repo, ref: str, path: str) -> List[str]:
    out = runner.run(
        ["git", "-C", str(repo), "ls-tree", "-r", "--name-only", ref, "--", path],
        check=True,
    ).stdout
    return [line for line in out.splitlines() if line]


def _load_env_map(runner: Runner, repo, ref: str, paths: List[str]) -> Dict[str, Dict[str, str]]:
    values: Dict[str, Dict[str, str]] = {}
    for path in paths:
        text = _git_show(runner, repo, ref, path)
        if text is not None:
            values[path] = parse_env_file(text)
    return values


def _secret_key_names(runner: Runner, gitops_repo) -> Set[str]:
    names: Set[str] = set()
    for path in _files_at(runner, gitops_repo, "origin/main", "apps"):
        if not path.endswith(".env"):
            continue
        text = _git_show(runner, gitops_repo, "origin/main", path)
        if not text:
            continue
        for line in text.splitlines():
            if line.strip().startswith("#"):
                for match in re.findall(r"\b([A-Z][A-Z0-9_]{2,})\b", line):
                    names.add(match)
    sops = runner.run(
        ["git", "-C", str(gitops_repo), "grep", "-l", "ENC\\[", "origin/main"],
        check=False,
    )
    for line in sops.stdout.splitlines():
        path = line.split(":", 1)[0]
        text = _git_show(runner, gitops_repo, "origin/main", path)
        if not text:
            continue
        for match in re.finditer(r"(?m)^\s*([A-Za-z0-9_]+)\s*:\s*ENC\[", text):
            names.add(match.group(1))
    return names


def _required_keys(
    runner: Runner, repo, ref: str
) -> Dict[str, str]:
    required: Dict[str, str] = {}
    paths = _files_at(runner, repo, ref, "apps")
    for path in paths:
        if path.endswith(("src/lib/startup/validation.ts", "scripts/validate-env.ts")):
            text = _git_show(runner, repo, ref, path)
            component = determine_component(path) or ""
            for key in parse_required_keys(text or ""):
                required[key] = component
    return required


def _overlay_for_component(
    runner: Runner,
    gitops_repo,
    product,
    component: str,
) -> Tuple[List[str], Dict[str, str], Dict[str, str]]:
    prefix = "%s/%s" % (product.gitops_app_dir, component)
    files = [
        p
        for p in _files_at(runner, gitops_repo, "origin/main", product.gitops_app_dir)
        if p.startswith(prefix + "/") and p.endswith(".env")
    ]
    values_by_path = _load_env_map(runner, gitops_repo, "origin/main", files)
    merged: Dict[str, Tuple[str, str]] = {}
    for path, values in values_by_path.items():
        for key, value in values.items():
            merged.setdefault(key, (path, value))
    return files, values_by_path, merged


def analyze_env(
    runner: Runner,
    product,
    old_tag: str,
    new_ref: str = "origin/develop",
    gitops_ref: str = "origin/main",
) -> Dict[str, object]:
    changed = runner.run(
        [
            "git",
            "-C",
            str(product.repo_path),
            "diff",
            "--name-only",
            "%s..%s" % (old_tag, new_ref),
        ],
        check=True,
    ).stdout.splitlines()
    env_paths = [path for path in changed if is_env_related_path(path)]
    if not env_paths:
        return {
            "status": "none",
            "clauses": [],
            "blockers": [],
            "mechanical_edits": [],
        }

    base_source_paths = [
        path
        for path in _files_at(runner, product.repo_path, new_ref, "infra/k8s/base")
        if "/source/" in path and path.endswith(".env")
    ]
    base_new = _load_env_map(runner, product.repo_path, new_ref, base_source_paths)
    base_old = _load_env_map(runner, product.repo_path, old_tag, base_source_paths)

    example_paths = [
        path
        for path in _files_at(runner, product.repo_path, new_ref, "apps")
        if path.endswith("/.env.example")
    ] + [
        path
        for path in _files_at(
            runner, product.repo_path, new_ref, "infra/config/env-templates"
        )
        if path.endswith(".env.example")
    ]
    examples_new = _load_env_map(runner, product.repo_path, new_ref, example_paths)
    examples_old = _load_env_map(runner, product.repo_path, old_tag, example_paths)

    required = _required_keys(runner, product.repo_path, new_ref)
    secret_names = _secret_key_names(runner, product.gitops_path)

    key_info: Dict[str, Dict[str, object]] = {}
    for path in env_paths:
        component = determine_component(path) or ""
        diff = runner.run(
            [
                "git",
                "-C",
                str(product.repo_path),
                "diff",
                "-U0",
                "%s..%s" % (old_tag, new_ref),
                "--",
                path,
            ],
            check=True,
        ).stdout
        if path.endswith(("validation.ts", "validate-env.ts")):
            keys = parse_validation_diff_keys(diff)
            for key in keys:
                key_info.setdefault(
                    key, {"component": component, "required": False, "kinds": set(), "path": path}
                )
                key_info[key]["required"] = True
            continue
        keys = parse_git_diff_env_keys(diff)
        for key, kind in keys.items():
            if key in IGNORED_ENV_KEYS or kind == "seen":
                continue
            info = key_info.setdefault(
                key, {"component": component, "required": False, "kinds": set(), "path": path}
            )
            info["kinds"].add(kind)
            if not info["component"]:
                info["component"] = component

    clauses: List[str] = []
    blockers: List[str] = []
    edits: List[Dict[str, str]] = []
    for key in sorted(key_info):
        if key in IGNORED_ENV_KEYS:
            continue
        info = key_info[key]
        component = str(info["component"] or required.get(key, ""))
        is_required = bool(info["required"]) or key in required
        if key in required and not component:
            component = required[key]

        base_path_values = {
            path: values
            for path, values in base_new.items()
            if component and ("/%s/" % component) in path
        }
        base_path, base_val = None, None
        for path, values in base_path_values.items():
            if key in values:
                base_path, base_val = path, values[key]
                break
        old_base_val = None
        if base_path and base_path in base_old and key in base_old[base_path]:
            old_base_val = base_old[base_path][key]

        overlay_files, overlay_values_by_path, overlay_merged = _overlay_for_component(
            runner, product.gitops_path, product, component
        )
        overlay_entry = overlay_merged.get(key)
        overlay_val = overlay_entry[1] if overlay_entry else None
        overlay_path = overlay_entry[0] if overlay_entry else None

        example_val = None
        example_path = None
        for path, values in examples_new.items():
            if determine_component(path) != component:
                continue
            if key in values:
                example_path, example_val = path, values[key]
                break
        old_example_val = None
        if example_path and example_path in examples_old and key in examples_old[example_path]:
            old_example_val = examples_old[example_path][key]

        old_source_val = old_base_val if old_base_val is not None else old_example_val
        new_base_val = base_val if base_path is not None else example_val
        base_changed = False
        if base_path is not None:
            if old_source_val != new_base_val or "changed" in info["kinds"]:
                base_changed = True
        elif example_path is not None and old_example_val != example_val:
            base_changed = True

        if is_required and not base_val and not example_val and not overlay_val:
            if key not in secret_names:
                blockers.append(
                    "Env key %s is required at startup but is missing from base, alpha overlay, and secrets."
                    % key
                )
                continue

        if overlay_entry and base_changed:
            if key.upper().find("URL") >= 0 or STALE_SENSITIVE_RE.search(key.upper()):
                blockers.append(
                    "Env key %s is stale in %s (sensitive key; alpha value must be chosen)."
                    % (key, overlay_path)
                )
            elif overlay_val == old_source_val and new_base_val is not None:
                edits.append(
                    {
                        "path": overlay_path,
                        "key": key,
                        "value": new_base_val,
                        "reason": "overlay copied old base value",
                    }
                )
                clauses.append(
                    "%s — stale in %s; pin commit updates it to the new base value."
                    % (key, overlay_path)
                )
            else:
                blockers.append(
                    "Env key %s is stale in %s; alpha value differs from the base and must be chosen."
                    % (key, overlay_path)
                )
            continue

        if base_val is None and example_val is not None and not overlay_entry:
            if is_required:
                if key not in secret_names:
                    blockers.append(
                        "Env key %s is required at startup but is missing from base env and alpha overlay."
                        % key
                    )
            else:
                clauses.append(
                    "%s — optional new key; absent from base env and alpha overlay."
                    % key
                )
            continue

        if "removed" in info["kinds"] and overlay_entry:
            clauses.append(
                "%s — removed from base but still set in %s; confirm alpha copy."
                % (key, overlay_path)
            )
        elif "removed" in info["kinds"] and not overlay_entry:
            clauses.append("%s — removed since the last pin." % key)

    if blockers:
        status = "blocked"
    elif clauses or edits:
        status = "confirm"
    else:
        status = "none"
    return {
        "status": status,
        "clauses": clauses,
        "blockers": blockers,
        "mechanical_edits": edits,
    }


def apply_overlay_edits(gitops_repo, edits: List[Dict[str, str]]) -> List[str]:
    """Apply mechanical overlay edits in a gitops worktree. Returns touched paths."""
    touched: List[str] = []
    for edit in edits:
        path = gitops_repo / edit["path"]
        if not path.is_file():
            raise RuntimeError("overlay file is missing: %s" % edit["path"])
        lines = path.read_text(encoding="utf-8").splitlines()
        key = edit["key"]
        value = edit["value"]
        replaced = False
        for index, line in enumerate(lines):
            if line.startswith(key + "="):
                lines[index] = "%s=%s" % (key, value)
                replaced = True
                break
        if not replaced:
            lines.append("%s=%s" % (key, value))
        path.write_text("\n".join(lines) + "\n", encoding="utf-8")
        touched.append(edit["path"])
    return touched
