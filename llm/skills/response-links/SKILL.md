---
name: response-links
description: Use when a response cites an issue, PR, or commit. Link it with Markdown, not bare text or code.
---

# Link references in responses

Every GitHub issue, pull request, and commit named in a response is a clickable Markdown link
with the full URL. A bare `#987`, `PR #990`, or commit hash does not link in OpenCode, and
wrapping the link syntax in backticks prints `[label](url)` literally.

- Issue: `[#987](https://github.com/podverse/podverse/issues/987)`
- Pull request: `[PR #990](https://github.com/podverse/podverse/pull/990)`
- Commit: `[abc1234](https://github.com/podverse/podverse/commit/abc1234)`

Use the repository the reference belongs to, not the current checkout by default. Label issues
`#<number>`, pull requests `PR #<number>`, and commits with the short hash. Docs or other pages
with a URL follow the same named-link form instead of a bare URL when the label reads better.

When instructing the operator to visit a web page or UI (such as GitHub organization settings,
GitHub Apps installations, workflow runs, or vendor dashboards), include a direct clickable
Markdown link to the exact page whenever the URL is known, instead of only naming the menu path.

Keep the link outside code formatting so the client renders it as a link, not as raw syntax.
