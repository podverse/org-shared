---
name: e2e-run-with-make-only
description: Use when telling the operator to run web or management-web end-to-end tests. Use make targets from the repo root, not a direct Playwright command.
---

# E2E commands use make

- `make e2e_test_web_report_spec SPEC=...` for web specs.
- `make e2e_test_management_web_report_spec SPEC=...` for management-web specs.
- `make e2e_test_report_scoped WEB_SPEC=... MGMT_SPEC=...` for both.
- `SPEC`, `WEB_SPEC`, and `MGMT_SPEC` may be one path or a comma-separated list.

Do not give `npx playwright test` or `npm run test:e2e -w ...` for a normal run. The make
targets install dependencies, seed, and write the report.
