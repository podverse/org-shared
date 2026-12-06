#!/usr/bin/env bash
# Sync org GitHub labels from labels.json.
# Dry run unless --apply. Never deletes a label.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LABELS_JSON="${SCRIPT_DIR}/labels.json"
REPOS_JSON="${SCRIPT_DIR}/repos.json"
APPLY=0
ONLY_REPO=""

usage() {
  echo "Usage: ./labels/sync-labels.sh [--apply] [--repo owner/name]"
  echo "Dry run is the default. --apply creates and updates labels."
  echo "Labels that are not in the org list are printed and left in place."
}

fail() {
  echo "$1" >&2
  exit 1
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --apply)
      APPLY=1
      shift
      ;;
    --repo)
      [[ $# -ge 2 ]] || fail "--repo needs owner/name."
      ONLY_REPO="$2"
      shift 2
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      usage >&2
      fail "Unknown argument: $1"
      ;;
  esac
done

command -v gh >/dev/null 2>&1 || fail "GitHub CLI (gh) is not on PATH. Install gh, then run: gh auth login"
command -v jq >/dev/null 2>&1 || fail "jq is not on PATH. Run this from a shell in the org-shared repo so the Nix flake provides jq."

if ! gh auth status >/dev/null 2>&1; then
  fail "Not authenticated with GitHub. Run: gh auth login"
fi

dupes="$(jq -r '[.profiles[][].name] | group_by(.) | map(select(length > 1) | .[0]) | .[]' "$LABELS_JSON")"
[[ -z "$dupes" ]] || fail "A label is in more than one profile: ${dupes}"

if [[ -n "$ONLY_REPO" ]]; then
  found="$(jq -r --arg only "$ONLY_REPO" 'map(select(.repo == $only)) | length' "$REPOS_JSON")"
  [[ "$found" -eq 1 ]] || fail "${ONLY_REPO} is not in labels/repos.json."
fi

if [[ "$APPLY" -eq 1 ]]; then
  echo "Applying labels. Nothing is deleted."
else
  echo "Dry run. Pass --apply to create and update labels. Nothing is deleted."
fi
echo ""

while IFS= read -r repo_entry; do
  [[ -n "$repo_entry" ]] || continue
  repo="$(jq -r '.repo' <<<"$repo_entry")"
  profiles="$(jq -c '.profiles' <<<"$repo_entry")"

  missing="$(jq -r --argjson profiles "$profiles" '.profiles as $all | $profiles[] | select($all[.] == null)' "$LABELS_JSON")"
  [[ -z "$missing" ]] || fail "${repo} uses an unknown profile: ${missing}"

  wanted="$(jq -c --argjson profiles "$profiles" '[.profiles as $all | $profiles[] as $name | $all[$name][]]' "$LABELS_JSON")"

  err_file="$(mktemp)"
  if ! remote="$(gh label list --repo "$repo" --limit 200 --json name,color,description 2>"$err_file")"; then
    detail="$(cat "$err_file")"
    rm -f "$err_file"
    fail "Failed to list labels for ${repo}: ${detail}"
  fi
  rm -f "$err_file"

  echo "${repo}"
  remote_count="$(jq 'length' <<<"$remote")"
  if [[ "$remote_count" -eq 200 ]]; then
    echo "  Warning: listed 200 labels. The report may be missing some."
  fi

  create_lines=""
  update_lines=""
  same_lines=""

  while IFS= read -r label; do
    [[ -n "$label" ]] || continue
    name="$(jq -r '.name' <<<"$label")"
    color="$(jq -r '.color' <<<"$label")"
    description="$(jq -r '.description' <<<"$label")"
    existing="$(jq -c --arg name "$name" '.[] | select(.name == $name)' <<<"$remote")"

    if [[ -z "$existing" ]]; then
      create_lines+="    ${name}"$'\n'
      if [[ "$APPLY" -eq 1 ]]; then
        gh label create "$name" --repo "$repo" --color "$color" --description "$description" --force >/dev/null
      fi
      continue
    fi

    existing_color="$(jq -r '.color // ""' <<<"$existing")"
    existing_desc="$(jq -r '.description // ""' <<<"$existing")"
    want_color="$(printf '%s' "$color" | tr '[:upper:]' '[:lower:]')"
    have_color="$(printf '%s' "${existing_color#\#}" | tr '[:upper:]' '[:lower:]')"

    if [[ "$want_color" == "$have_color" && "$description" == "$existing_desc" ]]; then
      same_lines+="    ${name}"$'\n'
      continue
    fi

    changed=""
    [[ "$want_color" == "$have_color" ]] || changed="color"
    if [[ "$description" != "$existing_desc" ]]; then
      [[ -n "$changed" ]] && changed+=", "
      changed+="description"
    fi
    update_lines+="    ${name} (${changed})"$'\n'
    if [[ "$APPLY" -eq 1 ]]; then
      gh label create "$name" --repo "$repo" --color "$color" --description "$description" --force >/dev/null
    fi
  done < <(jq -c '.[]' <<<"$wanted")

  if [[ "$APPLY" -eq 1 ]]; then
    echo "  Created:"
  else
    echo "  Would create:"
  fi
  if [[ -n "$create_lines" ]]; then
    printf '%s' "$create_lines"
  else
    echo "    (none)"
  fi

  if [[ "$APPLY" -eq 1 ]]; then
    echo "  Updated:"
  else
    echo "  Would update:"
  fi
  if [[ -n "$update_lines" ]]; then
    printf '%s' "$update_lines"
  else
    echo "    (none)"
  fi

  echo "  Left alone:"
  if [[ -n "$same_lines" ]]; then
    printf '%s' "$same_lines"
  else
    echo "    (none)"
  fi

  echo "  Not in the org list:"
  extras="$(jq -r --argjson wanted "$wanted" '[.[].name] - [$wanted[].name] | sort | .[]' <<<"$remote")"
  if [[ -n "$extras" ]]; then
    while IFS= read -r extra; do
      [[ -n "$extra" ]] || continue
      echo "    - ${extra}"
    done <<<"$extras"
  else
    echo "    (none)"
  fi
  echo ""
done < <(
  jq -c --arg only "$ONLY_REPO" '
    if $only == "" then . else map(select(.repo == $only)) end
    | .[]
  ' "$REPOS_JSON"
)
