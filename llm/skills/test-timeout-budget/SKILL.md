---
name: test-timeout-budget
description: Use when editing a unit test or a Playwright spec. The default timeout stays at 10 seconds. Raise it only as a documented one-off.
---

# Test timeout budget

Playwright configs in `apps/web` and `apps/management-web` set `timeout: 10_000`. Do not add `test.setTimeout(...)` above 10 seconds unless that test is genuinely slow. Do not set a per-assertion timeout, such as `toBeVisible({ timeout: 15_000 })`, above the test budget. A one-off gets a short comment that says why.

Vitest tests stay fast. Do not add a long `vi.waitFor` or a polling loop to hide a flake. Fix the cause.

When a test fails at 10 seconds, tell slowness from instability, then fix the cause. Raise the timeout only when the step is slow and stable, and document that one test.

For CI retries (`retries: 1`), mobile Maestro `optional: true` wait caps, and journey consolidation rules, see **e2e-efficiency-anti-patterns**.

```typescript
await expect(portal).toBeVisible();

test('cold-start integration smoke', async () => {
  test.setTimeout(20_000); // first-run webpack compile on CI only
});
```
