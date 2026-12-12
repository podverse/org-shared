# Sourced by a pre-push hook. refuse_protected_push reads that hook's stdin.
# Return 0 to keep going, 10 when every updated ref is a tag, and 11 when a
# protected branch ref is in the push. On 11, PROTECTED_PUSH_REF is that ref.
# Protected names: main, master, develop, staging.

refuse_protected_push() {
  local remote_ref=""
  local saw=false
  local nontag=false
  PROTECTED_PUSH_REF=""
  while IFS=' ' read -r _local_ref _local_sha remote_ref _remote_sha; do
    [[ -n "${remote_ref}" ]] || continue
    saw=true
    case "${remote_ref}" in
      refs/tags/*) ;;
      refs/heads/main | refs/heads/master | refs/heads/develop | refs/heads/staging)
        PROTECTED_PUSH_REF="${remote_ref}"
        return 11
        ;;
      *)
        nontag=true
        ;;
    esac
  done
  if [[ "${saw}" == true && "${nontag}" == false ]]; then
    return 10
  fi
  return 0
}
