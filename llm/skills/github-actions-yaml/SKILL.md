---
name: github-actions-yaml
description: Use when editing a GitHub Actions workflow. A run block that emits markdown or a star uses a heredoc so YAML does not treat the star as an alias.
---

# GitHub Actions workflow YAML

Prettier quotes YAML strings. The failure mode this skill is for is a `run:` block whose shell
builds markdown or other text that contains `*`.

A `*` at the start of a value is a YAML alias. `&` is an anchor. Do not build that text with
`BODY="## Title\n**Bold**"`. Use a heredoc:

```yaml
run: |
  BODY=$(cat <<EOF
  ## Title
  **Field**: ${VALUE}
  EOF
  )
```

Quote a workflow input that may contain those characters. Use spaces for indentation, not tabs.
