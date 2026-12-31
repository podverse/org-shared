#!/usr/bin/env bash
# Fixture check for scripts/migrate/migrate-worktree-layout.mjs. Uses temp repos only.
set -euo pipefail

# Use each temp repo's own .git, not an inherited sandbox worktree GIT_* pointer.
unset GIT_DIR GIT_COMMON_DIR GIT_WORK_TREE

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="${here}/../../scripts/migrate/migrate-worktree-layout.mjs"
tmp="$(mktemp -d "${TMPDIR:-/tmp}/migrate-worktree-layout.XXXXXX")"
cleanup() {
  rm -rf "$tmp"
}
trap cleanup EXIT

run_migrate() {
  (cd "$tmp" && WORKTREE_STATE_DIR="$state" node "$script" --root "$root" "$@")
}

root="$tmp/root"
state="$tmp/state"
mkdir -p "$root/subsrc" "$state/slots" "$state/sandbox"
git -C "$root/subsrc" init -q -b main
git -C "$root/subsrc" -c user.email=test@example.invalid -c user.name=Test commit --allow-empty -qm init
git -C "$root" init -q -b main super
git -C "$root/super" -c user.email=test@example.invalid -c user.name=Test commit --allow-empty -qm init
git -C "$root/super" -c protocol.file.allow=always submodule add -q ../subsrc sub
git -C "$root/super" -c user.email=test@example.invalid -c user.name=Test commit -qm addsub
git -C "$root/super" worktree add -q -b feature/x "$root/super_feature_x"
git -C "$root/super_feature_x" -c protocol.file.allow=always submodule update --init --recursive >/dev/null 2>&1
git -C "$root/super" -c protocol.file.allow=always submodule update --init --recursive >/dev/null 2>&1
git -C "$root/super/sub" worktree add -q -b feature/y "$root/sub_feature_y"
git -C "$root/super_feature_x/sub" worktree add -q -b feature/z "$root/sub_feature_z"
rm -rf "$root/super/sub"

cat > "$root/example.code-workspace" <<'JSON'
{
	"folders": [
		{
			"name": "super",
			"path": "super"
		}
	]
}
JSON

cat > "$state/slots/super.json" <<JSON
{
  "version": 1,
  "slots": {
    "1": {
      "worktreePath": "$root/super_feature_x",
      "branch": "feature/x"
    }
  }
}
JSON
cat > "$state/sandbox/super-s1-abc.json" <<JSON
{"id":"super-s1-abc","worktreePath":"$root/super_feature_x"}
JSON
cat > "$state/slots/sub.json" <<JSON
{
  "version": 1,
  "slots": {
    "1": {
      "worktreePath": "$root/sub_feature_y",
      "branch": "feature/y"
    }
  }
}
JSON
cat > "$state/sandbox/sub-s1-def.json" <<JSON
{"id":"sub-s1-def","worktreePath":"$root/sub_feature_z"}
JSON

run_migrate --dry-run >/dev/null
[[ -d "$root/super_feature_x" ]] || { echo 'dry run moved worktree' >&2; exit 1; }
[[ -d "$root/sub_feature_y" ]] || { echo 'dry run moved submodule worktree' >&2; exit 1; }
[[ -d "$root/sub_feature_z" ]] || { echo 'dry run moved linked-superproject submodule worktree' >&2; exit 1; }

run_migrate >/dev/null
[[ -d "$root/worktrees/super_feature_x" ]] || { echo 'worktree not moved' >&2; exit 1; }
[[ ! -e "$root/super_feature_x" ]] || { echo 'old worktree remains' >&2; exit 1; }
[[ -f "$root/workspaces/example.code-workspace" ]] || { echo 'workspace not moved' >&2; exit 1; }
grep -q '"path": "../super"' "$root/workspaces/example.code-workspace" || {
  echo 'workspace path not rewritten' >&2
  exit 1
}
git -C "$root/worktrees/super_feature_x" status --porcelain | grep -q . && {
  echo 'moved worktree is dirty' >&2
  exit 1
}
git -C "$root/worktrees/super_feature_x" submodule status >/dev/null
grep -q "$root/worktrees/super_feature_x" "$state/slots/super.json"
grep -q "$root/worktrees/super_feature_x" "$state/sandbox/super-s1-abc.json"
[[ -d "$root/worktrees/sub_feature_y" ]] || { echo 'submodule worktree not moved' >&2; exit 1; }
[[ ! -e "$root/sub_feature_y" ]] || { echo 'old submodule worktree remains' >&2; exit 1; }
git -C "$root/worktrees/sub_feature_y" status --porcelain | grep -q . && {
  echo 'moved submodule worktree is dirty' >&2
  exit 1
}
git --git-dir="$root/super/.git/modules/sub" --work-tree="$root/super/.git/modules/sub" worktree list --porcelain | grep -q "worktree $root/worktrees/sub_feature_y"
grep -q "$root/worktrees/sub_feature_y" "$state/slots/sub.json"
[[ -d "$root/worktrees/sub_feature_z" ]] || {
  echo 'linked-superproject submodule worktree not moved' >&2
  exit 1
}
[[ ! -e "$root/sub_feature_z" ]] || {
  echo 'old linked-superproject submodule worktree remains' >&2
  exit 1
}
git -C "$root/worktrees/sub_feature_z" status --porcelain | grep -q . && {
  echo 'moved linked-superproject submodule worktree is dirty' >&2
  exit 1
}
git --git-dir="$root/super/.git/worktrees/super_feature_x/modules/sub" --work-tree="$root/super/.git/worktrees/super_feature_x/modules/sub" worktree list --porcelain | grep -q "worktree $root/worktrees/sub_feature_z"
grep -q "$root/worktrees/sub_feature_z" "$state/sandbox/sub-s1-def.json"

run_migrate >/dev/null
[[ -d "$root/worktrees/super_feature_x" ]] || { echo 'second run broke worktree' >&2; exit 1; }
[[ -d "$root/worktrees/sub_feature_y" ]] || { echo 'second run broke submodule worktree' >&2; exit 1; }
git -C "$root/worktrees/sub_feature_y" status --porcelain | grep -q . && {
  echo 'second run made submodule worktree dirty' >&2
  exit 1
}

printf '%s\n' 'migrate-worktree-layout.sh ok'
