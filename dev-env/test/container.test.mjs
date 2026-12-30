import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import {
  BACKING_NETWORKS,
  buildCorpusRunArgs,
  buildServiceRunArgs,
  resolveServiceImage,
} from '../src/container/service.mjs';

test('service container is hardened, publishes only loopback, and mounts dev-env data read-write', () => {
  const args = buildServiceRunArgs({
    image: 'org-sandbox:local',
    devEnvDir: '/repo/org-shared/dev-env',
    dataDir: '/repo/org-shared/dev-env/.data',
    port: 4310,
    uid: 501,
    gid: 20,
  });
  assert.ok(args.includes('--cap-drop=ALL'));
  assert.ok(args.includes('--security-opt=no-new-privileges:true'));
  assert.ok(args.includes('--read-only'));
  assert.ok(args.includes('--memory=256m'));
  assert.ok(args.includes('--pids-limit=128'));
  const publishIndex = args.indexOf('--publish');
  assert.equal(args[publishIndex + 1], '127.0.0.1:4310:4310');
  const mounts = args
    .map((arg, index) => (arg === '--mount' ? args[index + 1] : null))
    .filter(Boolean);
  assert.deepEqual(mounts, [
    'type=bind,source=/repo/org-shared/dev-env,target=/app,readonly',
    'type=bind,source=/repo/org-shared/dev-env/.data,target=/app/.data',
  ]);
  assert.ok(args.includes('DEV_ENV_PORT=4310'));
  assert.ok(args.includes('--network'));
  assert.equal(args[args.indexOf('--network') + 1], BACKING_NETWORKS[0]);
  assert.ok(args.includes('--entrypoint'));
  assert.equal(args[args.indexOf('--entrypoint') + 1], 'node');
  assert.equal(args.at(-1), 'src/server/serve.mjs');
  assert.equal(args.at(-2), 'org-sandbox:local');
  assert.ok(args.includes('--user'));
  assert.equal(args[args.indexOf('--user') + 1], '501:20');
});

test('corpus generation runs in a one-off hardened container with size and seed', () => {
  const args = buildCorpusRunArgs({
    devEnvDir: '/repo/org-shared/dev-env',
    dataDir: '/repo/org-shared/dev-env/.data',
    port: 4300,
    size: 'tiny',
    seed: 7,
  });
  assert.ok(args.includes('--rm'));
  assert.ok(args.includes('--read-only'));
  assert.ok(args.includes('--cap-drop=ALL'));
  assert.ok(!args.includes('--publish'));
  assert.ok(args.includes('--label'));
  assert.ok(args.includes('org.podverse.dev-env.corpus=1'));
  assert.deepEqual(args.slice(-5), [
    'src/corpus/generate.mjs',
    '--size',
    'tiny',
    '--seed',
    '7',
  ]);
  assert.ok(args.includes('DEV_ENV_PORT=4300'));
});

test('service image respects ORG_SANDBOX_IMAGE and dev-env Makefile drives org-sandbox, not direnv', () => {
  assert.equal(resolveServiceImage({}), 'org-sandbox:local');
  assert.equal(resolveServiceImage({ ORG_SANDBOX_IMAGE: 'custom:tag' }), 'custom:tag');

  const makefile = fs.readFileSync(new URL('../Makefile', import.meta.url), 'utf8');
  assert.doesNotMatch(makefile, /direnv exec/);
  assert.match(makefile, /org-sandbox/);
  assert.match(makefile, /deps --repo podverse/);
  assert.match(makefile, /deps --repo metaboost/);
  assert.match(makefile, /dev up --repo podverse/);
  assert.match(makefile, /dev up --repo metaboost/);
  assert.match(makefile, /@\$\(CONTAINER_CLI\) serve/);
});
