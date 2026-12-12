---
name: config-type-safety
description: Use when editing config/index.ts or startup validation. Do not default an env var in config. The `!` assertion is allowed only there, after validation has run.
---

# Config type safety

Do not default an env var in `config/index.ts`. That includes `|| ''`, `|| 'default'`, and `?? ''`. A default lets the app start with a missing value.

`config/index.ts` is the one place a `!` assertion is allowed. Startup validation has already required the value, so the field is a `string`. Put this above the config object:

```typescript
/* eslint-disable @typescript-eslint/no-non-null-assertion -- env vars validated at startup in lib/startup/validation.ts */
```

Anywhere else, use a null check, optional chaining, a type guard, or a helper that throws. Do not use `!`.

Startup validation lives in `lib/startup/validation.ts` and runs before config is imported. A new env var is added there and in the app's `.env.example`. Next.js apps validate at build time in `scripts/validate-env.ts`.

Code samples for the validation call and the config object are in [reference.md](reference.md).
