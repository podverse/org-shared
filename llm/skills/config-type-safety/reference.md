# Config type safety samples

`@scope` stands in for this repo's package scope.

## Startup validation

```typescript
import { validateRequired } from '@scope/helpers';

export const validateStartupRequirements = (): void => {
  const results = [];
  results.push(validateRequired('DB_HOST', 'App database'));
  results.push(validateRequired('DB_APP_NAME', 'App database'));
  results.push(validateRequired('API_PORT', 'API'));

  if (results.some(r => !r.isValid && r.isRequired)) {
    throw new Error('Missing required environment variables');
  }
};
```

Call it before importing config:

```typescript
import { validateStartupRequirements } from './lib/startup/validation';

validateStartupRequirements();

import { config } from './config';
```

## Config object

```typescript
/* eslint-disable @typescript-eslint/no-non-null-assertion -- env vars validated at startup in lib/startup/validation.ts */

export const config = {
  dbHost: process.env.DB_HOST!,
  apiPort: process.env.API_PORT!,
};
```
