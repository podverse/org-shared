---
name: openapi-sync
description: Use when changing an HTTP route, its request or response, or its auth check. Update the matching OpenAPI spec in the same change.
---

# OpenAPI sync

A change to HTTP behavior updates the matching spec in the same change:

- `apps/api/openapi.yml`
- `apps/management-api/openapi.yml`

That includes a new, removed, or renamed route or method, a request-validation change, a response shape or status code, and an auth or permission change.

Each changed operation keeps a stable unique `operationId`, an accurate `security` (`security: []` for a public endpoint), a documented request body and responses, and at least one realistic example on a mutating operation.

The pull request notes the `openapi:check` result, the changed method and path, the matching spec path and `operationId`, and 401 versus 403 when auth changed. When a route change does not need a spec edit, the pull request says why.
