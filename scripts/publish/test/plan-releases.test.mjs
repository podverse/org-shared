import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  bumpPatch,
  coerceNpmVersion,
  isPublishChange,
  planReleases,
  satisfiesRange,
} from '../plan-releases.mjs';

function pkg(overrides) {
  return {
    name: '@podverse/org-tokens',
    dir: 'tokens',
    version: '0.1.0',
    npmVersion: '0.1.0',
    baseVersion: '0.1.0',
    changed: false,
    dependencies: [],
    ...overrides,
  };
}

function reactWeb(overrides) {
  return pkg({
    name: '@podverse/org-react-web',
    dir: 'react-web',
    dependencies: [{ name: '@podverse/org-tokens', range: '^0.1.0' }],
    ...overrides,
  });
}

test('a patch publishes one step above npm, including when package.json is behind', () => {
  assert.equal(bumpPatch('0.1.9'), '0.1.10');

  const stale = planReleases([pkg({ version: '0.1.0', npmVersion: '0.1.4', changed: true })]);
  assert.equal(stale.ok, true);
  assert.deepEqual(stale.releases, [
    { name: '@podverse/org-tokens', dir: 'tokens', version: '0.1.5', reason: 'patch' },
  ]);

  const unchanged = planReleases([pkg()]);
  assert.equal(unchanged.ok, true);
  assert.deepEqual(unchanged.releases, []);
});

test('a 0.0.0 placeholder reserves the name and is not a release', () => {
  assert.deepEqual(coerceNpmVersion('0.0.0-stage'), { known: true, version: null });
  assert.deepEqual(coerceNpmVersion('0.1.0'), { known: true, version: '0.1.0' });
  assert.deepEqual(coerceNpmVersion('1.2.3-rc.1'), { known: false, version: null });

  const initial = planReleases([
    pkg({
      name: '@podverse/org-react-native',
      dir: 'react-native',
      version: '0.1.0',
      npmVersion: null,
      baseVersion: null,
      changed: true,
    }),
  ]);
  assert.equal(initial.ok, true);
  assert.equal(initial.releases[0].version, '0.1.0');
  assert.equal(initial.releases[0].reason, 'initial');
});

test('a version set above npm publishes as written, and a version that is not does not', () => {
  const explicit = planReleases([
    pkg({ version: '0.2.0', npmVersion: '0.1.4', baseVersion: '0.1.0', changed: true }),
  ]);
  assert.equal(explicit.ok, true);
  assert.equal(explicit.releases[0].version, '0.2.0');
  assert.equal(explicit.releases[0].reason, 'explicit');

  const notAbove = planReleases([
    pkg({ version: '0.1.2', npmVersion: '0.1.4', baseVersion: '0.1.0', changed: true }),
  ]);
  assert.equal(notAbove.ok, false);
  assert.deepEqual(notAbove.releases, []);
  assert.match(notAbove.errors[0], /not above npm/);

  const initial = planReleases([
    pkg({ version: '0.1.0', npmVersion: null, baseVersion: null, changed: true }),
  ]);
  assert.equal(initial.ok, true);
  assert.equal(initial.releases[0].version, '0.1.0');
  assert.equal(initial.releases[0].reason, 'initial');
});

test('a workspace range must allow the version that will publish, and tokens publish first', () => {
  assert.equal(satisfiesRange('^0.1.0', '0.1.10'), true);
  assert.equal(satisfiesRange('^0.1.0', '0.2.0'), false);
  assert.equal(satisfiesRange('^0.0.1', '0.0.2'), false);
  assert.equal(satisfiesRange('~1.2.3', '1.2.9'), true);
  assert.equal(satisfiesRange('~1.2.3', '1.3.0'), false);

  const blocked = planReleases([
    reactWeb(),
    pkg({ version: '0.2.0', npmVersion: '0.1.0', baseVersion: '0.1.0', changed: true }),
  ]);
  assert.equal(blocked.ok, false);
  assert.match(blocked.errors[0], /does not allow 0\.2\.0/);

  const both = planReleases([
    reactWeb({
      changed: true,
      dependencies: [{ name: '@podverse/org-tokens', range: '^0.2.0' }],
    }),
    pkg({ version: '0.2.0', npmVersion: '0.1.0', baseVersion: '0.1.0', changed: true }),
  ]);
  assert.equal(both.ok, true);
  assert.deepEqual(
    both.releases.map((release) => release.name),
    ['@podverse/org-tokens', '@podverse/org-react-web'],
  );
  assert.equal(both.releases[1].version, '0.1.1');
});

test('publish changes ignore tests, markdown, and stories', () => {
  assert.equal(isPublishChange('src/index.ts'), true);
  assert.equal(isPublishChange('package.json'), true);
  assert.equal(isPublishChange('test/css.test.ts'), false);
  assert.equal(isPublishChange('README.md'), false);
  assert.equal(isPublishChange('src/Button.stories.tsx'), false);
});

test('a dependency cycle fails the plan', () => {
  const cycle = planReleases([
    pkg({
      name: '@podverse/org-a',
      dir: 'a',
      npmVersion: null,
      baseVersion: null,
      changed: true,
      dependencies: [{ name: '@podverse/org-b', range: '0.1.0' }],
    }),
    pkg({
      name: '@podverse/org-b',
      dir: 'b',
      npmVersion: null,
      baseVersion: null,
      changed: true,
      dependencies: [{ name: '@podverse/org-a', range: '0.1.0' }],
    }),
  ]);
  assert.equal(cycle.ok, false);
  assert.match(cycle.errors.join('\n'), /cycle/);
});
