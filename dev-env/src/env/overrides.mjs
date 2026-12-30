#!/usr/bin/env node
/**
 * Writes `dev-env.env` into the Podverse and MetaBoost home override directories. The dev-env
 * Makefile materializes it into each worktree container via org-sandbox and the container
 * `make local_env_setup` applies it. org-dev-env owns only this file, so the operator's other
 * override files (and their real keys) stay untouched.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { DIRECTORY_PREFIX, resolveBaseUrl } from '../lib/config.mjs';

const FILE_NAME = 'dev-env.env';

function homeOverridesDir(envKey, product) {
  const raw = process.env[envKey];
  const value =
    raw !== undefined && raw.trim() !== ''
      ? raw
      : path.join(os.homedir(), '.config', product, 'local-env-overrides');
  return value.replace(/^~(?=$|\/)/, os.homedir());
}

function targets(enabled) {
  const baseUrl = resolveBaseUrl();
  return [
    {
      product: 'podverse',
      dir: homeOverridesDir('PODVERSE_HOME_OVERRIDES_DIR', 'podverse'),
      header: [
        '# Written by org-dev-env (`make link` / `make unlink`). Edit there, not here.',
        '# Materialized into worktree containers and applied by container `make local_env_setup`.',
      ],
      values: { ORG_DEV_ENV_DIRECTORY_URL: enabled ? `${baseUrl}${DIRECTORY_PREFIX}` : '' },
    },
    {
      product: 'metaboost',
      dir: homeOverridesDir('METABOOST_HOME_OVERRIDES_DIR', 'metaboost'),
      header: [
        '# Written by org-dev-env (`make link` / `make unlink`). Edit there, not here.',
        '# Materialized into the worktree container and applied by container `make local_env_setup`.',
      ],
      values: { API_RSS_ALLOW_LOOPBACK: enabled ? 'true' : '' },
    },
  ];
}

function formatLine(key, value) {
  return value === '' ? `${key}=` : `${key}="${value}"`;
}

function write(enabled) {
  for (const target of targets(enabled)) {
    fs.mkdirSync(target.dir, { recursive: true });
    const file = path.join(target.dir, FILE_NAME);
    const lines = [
      ...target.header,
      ...Object.entries(target.values).map(([key, value]) => formatLine(key, value)),
      '',
    ];
    fs.writeFileSync(file, lines.join('\n'));
    process.stdout.write(`${enabled ? 'Linked' : 'Cleared'} ${target.product}: ${file}\n`);
  }
}

function show() {
  for (const target of targets(true)) {
    const file = path.join(target.dir, FILE_NAME);
    const contents = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '(missing)';
    process.stdout.write(`== ${target.product}: ${file}\n${contents}\n`);
  }
}

const command = process.argv[2];
if (command === 'link') {
  write(true);
} else if (command === 'unlink') {
  write(false);
} else if (command === 'show') {
  show();
} else {
  process.stderr.write('Usage: node src/env/overrides.mjs <link|unlink|show>\n');
  process.exit(1);
}
