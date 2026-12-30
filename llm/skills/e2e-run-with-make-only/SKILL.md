---
name: e2e-run-with-make-only
description: Use when running or telling the operator to run narrow web or management-web end-to-end tests. Agents run them inside org-sandbox with make targets, not a direct Playwright command.
---

# E2E commands use make

- `make e2e_test_web_report_spec SPEC=...` for web specs.
- `make e2e_test_management_web_report_spec SPEC=...` for management-web specs.
- `make e2e_test_report_scoped WEB_SPEC=... MGMT_SPEC=...` for both.
- `SPEC`, `WEB_SPEC`, and `MGMT_SPEC` may be one path or a comma-separated list.

Run narrow web and management-web E2E yourself inside `org-sandbox`, for the change you touched,
whenever the container test stack supports it; do not defer to the operator by default. Use the
make targets from the repo root inside the container.

Do not use `npx playwright test` or `npm run test:e2e -w ...` for a normal run. The make targets
install dependencies, seed, and write the report.

The sandbox image includes Playwright Chromium and `playwright` CLI matched to the repo lockfile
at `/opt/ms-playwright` (`PLAYWRIGHT_BROWSERS_PATH`). Do not depend on host Playwright or a Docker
socket. If a container-side make target cannot run because the sandbox or consumer test stack
lacks a browser, service, or port capability, report the exact missing capability as a setup gap
to fix, not an operator-only handoff. Hand off only genuinely operator-only checks (host
devices/Maestro, BrowserStack/cloud, secrets/credentials, or an environment gap outside the
container) with the exact step.
