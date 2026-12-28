"""Pure helpers used by preflight and ship."""

from __future__ import annotations

import re
from typing import Dict, Iterable, List, Optional, Sequence, Set, Tuple

STAGING_TAG_RE = re.compile(r"^(\d+\.\d+\.\d+)-staging\.(\d+)$")
ENV_LINE_RE = re.compile(r"^([A-Za-z_][A-Za-z0-9_]*)=(.*)$")
VALIDATE_REQUIRED_RE = re.compile(
    r"validateRequired\(\s*['\"]([A-Z0-9_]+)['\"]"
)
ENV_FILE_PATTERNS = (
    re.compile(r"^apps/[^/]+/(?:sidecar/)?\.env\.example$"),
    re.compile(r"^infra/k8s/base/.*/source/[^/]+\.env$"),
    re.compile(r"^infra/config/env-templates/[^/]+\.env\.example$"),
    re.compile(r"^apps/(?:api|management-api)/src/lib/startup/validation\.ts$"),
    re.compile(r"^apps/(?:web|management-web)/scripts/validate-env\.ts$"),
)
STALE_SENSITIVE_RE = re.compile(
    r"(URL|HOST|SECRET|PASSWORD|TOKEN|DOMAIN|ORIGIN|COOKIE|_KEY$|_ENABLED$|_FLAG$|USER_AGENT)"
)
IGNORED_ENV_KEYS = frozenset(
    {
        "API_RELEASE",
        "READINESS_API_EXPECTED_RELEASE",
        "MANAGEMENT_API_RELEASE",
    }
)


def parse_env_file(text: str) -> Dict[str, str]:
    values: Dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        match = ENV_LINE_RE.match(line)
        if not match:
            continue
        value = match.group(2).strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        values[match.group(1)] = value
    return values


def parse_required_keys(text: str) -> Set[str]:
    return set(VALIDATE_REQUIRED_RE.findall(text))


def is_env_related_path(path: str) -> bool:
    return any(pattern.match(path) for pattern in ENV_FILE_PATTERNS)


def is_placeholder_tag(tag: str) -> bool:
    if not tag or "staging.N" in tag or "X.Y.Z" in tag or "REPLACE_WITH" in tag:
        return True
    return not bool(STAGING_TAG_RE.match(tag))


def choose_staging_tag(tags: Iterable[str], base_version: str) -> Optional[str]:
    matches: List[Tuple[int, str]] = []
    for tag in tags:
        match = STAGING_TAG_RE.match(tag)
        if not match or match.group(1) != base_version:
            continue
        if tag.endswith(".N"):
            continue
        matches.append((int(match.group(2)), tag))
    if not matches:
        return None
    matches.sort()
    if len(matches) > 1 and matches[-1][0] == matches[-2][0]:
        return None
    return matches[-1][1]


def parse_refs_from_git_grep(output: str) -> List[str]:
    refs = []
    for match in re.finditer(r"[?&]ref=([A-Za-z0-9._-]+)", output):
        value = match.group(1).rstrip(".")
        if value and value not in refs:
            refs.append(value)
    return refs


def is_server_path(path: str, has_mobile: bool) -> bool:
    lower = path.lower()
    base = lower.rsplit("/", 1)[-1]
    if base == "dockerfile" or base.startswith("dockerfile.") or lower.endswith(".dockerfile"):
        return True
    if has_mobile and path.startswith("apps/mobile/"):
        return False
    if path.startswith("apps/") or path.startswith("packages/"):
        return True
    if path.startswith("infra/k8s/base/"):
        return True
    return False


def is_mobile_path(path: str) -> bool:
    return path.startswith("apps/mobile/")


def is_nonshipping_path(path: str) -> bool:
    if path.startswith(("docs/", ".cursor/", ".agents/", "release-notes/", ".github/")):
        return True
    if path.endswith((".md", ".mdx")):
        return True
    if path.startswith("apps/mobile/e2e/") or "/e2e/" in path:
        return True
    if "/test/" in path or "/tests/" in path or "__tests__" in path:
        return True
    base = path.rsplit("/", 1)[-1]
    if ".test." in base or ".spec." in base:
        return True
    return False


def classify_change_set(paths: Iterable[str], has_mobile: bool) -> Dict[str, object]:
    server = []
    mobile = []
    ignored = []
    for path in paths:
        if is_nonshipping_path(path):
            ignored.append(path)
        elif has_mobile and is_mobile_path(path):
            mobile.append(path)
        elif is_server_path(path, has_mobile):
            server.append(path)
        else:
            ignored.append(path)
    return {
        "server": server,
        "mobile": mobile,
        "ignored": ignored,
        "has_server": bool(server),
        "has_mobile": bool(mobile),
        "nothing": not server and not mobile,
    }


def parse_git_diff_env_keys(diff_text: str) -> Dict[str, str]:
    """Return key -> change kind for .env example/source diffs."""
    changes: Dict[str, str] = {}
    removed: Dict[str, str] = {}
    for line in diff_text.splitlines():
        if line.startswith("---") or line.startswith("+++"):
            continue
        if line.startswith("-"):
            match = ENV_LINE_RE.match(line[1:].strip())
            if match:
                removed[match.group(1)] = match.group(2)
            continue
        if line.startswith("+"):
            match = ENV_LINE_RE.match(line[1:].strip())
            if not match:
                continue
            key = match.group(1)
            if key in removed:
                changes[key] = "changed" if removed[key] != match.group(2) else "seen"
            else:
                changes.setdefault(key, "added")
            continue
    for key in removed:
        if key not in changes:
            changes[key] = "removed"
    return changes


def parse_validation_diff_keys(diff_text: str) -> Set[str]:
    keys = set()
    for line in diff_text.splitlines():
        if line.startswith("+++") or line.startswith("---"):
            continue
        if line.startswith("+") or line.startswith("-"):
            for key in VALIDATE_REQUIRED_RE.findall(line):
                keys.add(key)
    return keys


def compute_pending_migrations(
    git_files: Iterable[str], applied: Iterable[str]
) -> List[str]:
    applied_set = set(applied)
    pending = []
    for path in git_files:
        name = path.rsplit("/", 1)[-1]
        if not name.endswith(".sql"):
            continue
        if name not in applied_set:
            pending.append(name)
    return sorted(pending)


def determine_component(path: str) -> Optional[str]:
    parts = path.split("/")
    if len(parts) >= 2 and parts[0] == "apps":
        # apps/api/src/... or apps/api/.env.example
        return parts[1]
    if len(parts) >= 5 and parts[0] == "infra" and parts[1] == "k8s" and parts[2] == "base":
        return parts[3]
    if len(parts) >= 4 and parts[0] == "infra" and parts[1] == "config" and parts[2] == "env-templates":
        return parts[3].split(".")[0]
    return None


def base_env_name_for_component(component: str, path: str) -> str:
    base = path.rsplit("/", 1)[-1]
    if base.endswith(".env"):
        return base
    return component + ".env"


def extract_apply_lines(log_text: str) -> List[str]:
    return [line.strip() for line in log_text.splitlines() if "APPLY " in line]


def parse_smoke_status(outputs: Sequence[str]) -> bool:
    return all(str(item).strip() == "200" for item in outputs)


POD_WAITING_FAILURE_REASONS = frozenset(
    {
        "CrashLoopBackOff",
        "CreateContainerConfigError",
        "ErrImagePull",
        "ImagePullBackOff",
        "InvalidImageName",
        "RunContainerError",
    }
)
IMAGE_PULL_FAILURE_REASONS = frozenset(
    {"ErrImagePull", "ImagePullBackOff", "InvalidImageName"}
)


def pod_waiting_failure(pod: Dict) -> Optional[Dict[str, str]]:
    """Return the first fatal container waiting reason for a pod, if any."""
    status = pod.get("status") or {}
    metadata = pod.get("metadata") or {}
    for field in ("initContainerStatuses", "containerStatuses"):
        for entry in status.get(field) or []:
            waiting = ((entry.get("state") or {}).get("waiting") or {})
            reason = waiting.get("reason")
            if reason not in POD_WAITING_FAILURE_REASONS:
                continue
            return {
                "pod": str(metadata.get("name") or ""),
                "container": str(entry.get("name") or ""),
                "image": str(entry.get("image") or ""),
                "reason": str(reason),
                "message": str(waiting.get("message") or reason),
            }
    return None


def format_pod_waiting_failure(namespace: str, failure: Dict[str, str]) -> str:
    text = "Pod %s in %s cannot start (%s, container %s): %s" % (
        failure.get("pod", "?"),
        namespace,
        failure.get("reason", "?"),
        failure.get("container", "?"),
        failure.get("message", ""),
    )
    if failure.get("reason") in IMAGE_PULL_FAILURE_REASONS:
        text += (
            " Check the namespace imagePullSecret and that the pinned image exists in the registry."
        )
    return text
