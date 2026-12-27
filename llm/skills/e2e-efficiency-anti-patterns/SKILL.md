---
name: e2e-efficiency-anti-patterns
description: Use when writing, reviewing, or consolidating Playwright or mobile Maestro E2E tests and CI runners. Prevents cold-start bloat, optional-wait stalls, excessive CI retries, and brittle locators.
---

# E2E efficiency and anti-patterns

Keep Playwright and mobile Maestro suites fast, deterministic, and high-signal without dropping behavioral coverage.

## Playwright (web and management-web)

- **Cap CI `retries` at `1` (`retries: process.env.CI ? 1 : 0`).** `retries: 2` triples deterministic failure cost (3× attempts) and hides chronic flakiness; `1` retry catches one-off flakes while cutting failure cost by a third.
- **Scope locators to a container.** Avoid unscoped broad locators such as `page.getByLabel('Search', { exact: true })` or `page.getByTestId(...)` when the same label can appear in chrome/navbar and main content. Scope to `page.getByRole('main')`, `page.getByRole('dialog')`, or a section `data-testid` to prevent suite-wide strict-mode collisions.
- **Do not delete E2E specs as "duplicates" of unit tests.** Unit tests verify pure builders/policies; E2E specs verify SSR routes, HTTP headers, and browser/runtime wiring. Fix drifted locators or trim repeated setup instead of removing coverage layers.

## Mobile Maestro (local and device cloud)

- **Never put `TIMEOUT_SLOWEST` (or any multi-minute timeout) on an `optional: true` wait.** When the optional element does not appear on a platform (for example, Android auto-connecting past a Dev Client launcher), Maestro silently burns the entire timeout on every single flow. Always guard optional waits with `when: notVisible: <ready-id>` and cap them at `TIMEOUT_FAST` or `TIMEOUT_SLOW` (≤8 s).
- **Avoid tiny single-assertion top-level YAML flows.** Each top-level Maestro flow pays ~60–120 s of device-cloud cold-start/Dev Client overhead. Group closely related, read-only, or cleanly sequenced checks that share the same auth state into one cohesive `*-journey.yaml` flow.
- **Keep state-mutating or exact-count flows isolated.** Do not merge flows that toggle Offline Mode, plant conflicting fixtures, mutate overlapping download/account state, or assert exact list/error-log counts into a shared journey; failures in segment 1 also mask downstream segments.
- **Preserve real UI login coverage.** Programmatic quick-login helpers skip the login form. When consolidating auth flows, keep at least one flow exercising the real UI login form (`login-seeded-user-ui.yaml`).
- **Keep runner allowlists in sync.** When adding, renaming, or merging Maestro flows, update the local runner's API/asset allowlists (`flow_needs_e2e_api`, `flow_needs_test_assets`) and any CI flow-discovery tests in the same change.
