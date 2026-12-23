import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

import { computeFingerprint, normalizeMessage } from './fingerprint.mjs';
import { redactText } from './redact.mjs';

const SCRIPT_DIR = fileURLToPath(new URL('.', import.meta.url));
const NORMALIZE = join(SCRIPT_DIR, 'normalize.mjs');
const SUMMARY = join(SCRIPT_DIR, 'summary.mjs');
const REDACT = join(SCRIPT_DIR, 'redact.mjs');
const fixture = (name) => join(SCRIPT_DIR, 'fixtures', name);

function withTempDir(run) {
  const dir = mkdtempSync(join(tmpdir(), 'org-test-report-'));
  try {
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runNode(script, args, { cwd, input, env } = {}) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd,
    input,
    encoding: 'utf8',
    env: env ? { ...process.env, ...env } : process.env,
  });
  assert.equal(
    result.status,
    0,
    `${script} failed with status ${result.status}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
  );
  return result;
}

function runNormalize(args, cwd) {
  return runNode(NORMALIZE, args, { cwd });
}

function baseMeta(outPath) {
  return [
    '--repo',
    'podverse',
    '--ref',
    'refs/heads/develop',
    '--sha',
    'abc1234',
    '--workflow',
    'nightly-e2e.yml',
    '--run-id',
    '42',
    '--run-url',
    'https://github.com/podverse/podverse/actions/runs/42',
    '--tier',
    'full',
    '--started-at',
    '2026-12-23T10:00:00.000Z',
    '--finished-at',
    '2026-12-23T10:01:05.000Z',
    '--now',
    '2026-12-23T12:00:00.000Z',
    '--platform',
    'linux',
    '--runner',
    'github-actions',
    '--out',
    outPath,
  ];
}

function readSummary(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

test('normalizes and merges fragments from all adapters deterministically', () => {
  withTempDir((dir) => {
    const outOne = join(dir, 'summary-one.json');
    const outTwo = join(dir, 'summary-two.json');
    const fragmentPairs = [
      ['--fragment', `playwright:web:${fixture('playwright.json')}`],
      ['--fragment', `vitest:unit:${fixture('vitest.json')}`],
      ['--fragment', `mobile-failures:${fixture('mobile-failures.json')}`],
      ['--fragment', `generic:${fixture('generic.json')}`],
    ];
    runNormalize([...fragmentPairs.flat(), ...baseMeta(outOne)], dir);
    runNormalize([...fragmentPairs.slice().reverse().flat(), ...baseMeta(outTwo)], dir);

    const one = readSummary(outOne);
    const two = readSummary(outTwo);
    assert.deepEqual(one, two);
    assert.equal(one.schemaVersion, 1);
    assert.equal(one.status, 'failed');
    assert.equal(one.branch, 'develop');
    assert.equal(one.tier, 'full');
    assert.deepEqual(
      one.suites.map((suite) => suite.id),
      ['api-integration', 'mobile-android', 'mobile-ios', 'unit', 'web'],
    );
    assert.deepEqual(
      one.failures.map((failure) => failure.suiteId),
      ['api-integration', 'mobile-ios', 'unit', 'web'],
    );

    const web = one.suites.find((suite) => suite.id === 'web');
    assert.deepEqual(web.counts, {
      total: 2,
      passed: 1,
      failed: 1,
      skipped: 0,
      quarantined: 0,
    });
    assert.equal(web.status, 'failed');
    assert.equal(web.durationMs, 2000);
    assert.ok(web.reports.some((report) => report.endsWith('playwright.json')));

    const unit = one.suites.find((suite) => suite.id === 'unit');
    assert.equal(unit.counts.total, 2);
    assert.equal(unit.counts.failed, 1);

    const mobileIos = one.suites.find((suite) => suite.id === 'mobile-ios');
    assert.equal(mobileIos.platform, 'ios');
    assert.equal(mobileIos.counts.quarantined, 0);
    assert.equal(mobileIos.counts.failed, 1);
    const mobileFailure = one.failures.find((failure) => failure.suiteId === 'mobile-ios');
    assert.equal(mobileFailure.testName, 'Hello World Smoke');
    assert.equal(mobileFailure.file, 'apps/mobile/.maestro/flows/hello-world.yaml');

    const api = one.suites.find((suite) => suite.id === 'api-integration');
    assert.deepEqual(api.reports, [
      'reports/api-integration/index.html',
      'reports/api-integration/results.json',
    ]);

    const schema = JSON.parse(readFileSync(join(SCRIPT_DIR, 'schema.json'), 'utf8'));
    assert.equal(schema.properties.schemaVersion.const, 1);
    assert.deepEqual(
      Object.keys(one).sort(),
      schema.required.slice().sort(),
    );
    for (const suite of one.suites) {
      assert.deepEqual(Object.keys(suite).sort(), schema.$defs.suite.required.slice().sort());
    }
    for (const failure of one.failures) {
      assert.match(
        failure.fingerprint,
        /^test-failure\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*\/[0-9a-f]{12}$/,
      );
      assert.equal(failure.quarantined, false);
      const allowed = new Set([
        ...schema.$defs.failure.required,
        ...Object.keys(schema.$defs.failure.properties),
      ]);
      for (const key of Object.keys(failure)) assert.ok(allowed.has(key), `unexpected key ${key}`);
    }
  });
});

test('identical failures keep one fingerprint across runs; different errors differ', () => {
  withTempDir((dir) => {
    const base = {
      suiteId: 'web',
      platform: 'linux',
      file: 'apps/web/e2e/smoke.spec.ts',
      testName: 'smoke > opens a podcast',
      errorType: 'assertion',
      message:
        'expect(locator).toBeVisible() failed at /tmp/pw-run-a/smoke.spec.ts:42 on http://localhost:3001 at 2026-12-23T10:00:00.000Z',
    };
    const variant = {
      ...base,
      message:
        'expect(locator).toBeVisible()    failed\n at /private/var/folders/aa/bb/T/pw-run-b/smoke.spec.ts:99 on http://localhost:4567 at 2026-12-24T11:22:33.000Z',
    };
    const different = { ...base, message: 'expect(locator).toHaveText() failed' };

    const firstFingerprint = computeFingerprint(base);
    assert.equal(computeFingerprint(variant), firstFingerprint);
    assert.notEqual(computeFingerprint(different), firstFingerprint);
    assert.notEqual(computeFingerprint({ ...base, errorType: 'timeout' }), firstFingerprint);
    assert.match(
      firstFingerprint,
      /^test-failure\/web\/smoke-opens-a-podcast\/[0-9a-f]{12}$/,
    );
    const normalized = normalizeMessage(variant.message);
    assert.match(normalized, /<tmp>/);
    assert.match(normalized, /localhost:<port>/);
    assert.match(normalized, /<timestamp>/);

    function writeGeneric(name, message) {
      const path = join(dir, name);
      writeFileSync(
        path,
        JSON.stringify({
          suiteId: 'web',
          platform: 'linux',
          runner: 'github-actions',
          status: 'failed',
          counts: { total: 1, passed: 0, failed: 1, skipped: 0, quarantined: 0 },
          failures: [
            {
              testName: base.testName,
              file: base.file,
              errorType: base.errorType,
              message,
            },
          ],
        }),
        'utf8',
      );
      return path;
    }

    const outA = join(dir, 'a.json');
    const outB = join(dir, 'b.json');
    const outC = join(dir, 'c.json');
    runNormalize(
      ['--fragment', `generic:${writeGeneric('run-a.json', base.message)}`, ...baseMeta(outA)],
      dir,
    );
    runNormalize(
      [
        '--fragment',
        `generic:${writeGeneric('run-b.json', variant.message)}`,
        ...baseMeta(outB),
      ],
      dir,
    );
    runNormalize(
      [
        '--fragment',
        `generic:${writeGeneric('run-c.json', different.message)}`,
        ...baseMeta(outC),
      ],
      dir,
    );
    const fingerprintA = readSummary(outA).failures[0].fingerprint;
    const fingerprintB = readSummary(outB).failures[0].fingerprint;
    const fingerprintC = readSummary(outC).failures[0].fingerprint;
    assert.equal(fingerprintA, firstFingerprint);
    assert.equal(fingerprintB, firstFingerprint);
    assert.notEqual(fingerprintC, firstFingerprint);
  });
});

test('quarantine matches active entries, warns near expiry, and reports expired entries', () => {
  withTempDir((dir) => {
    const activeManifest = join(dir, 'active-quarantine.json');
    writeFileSync(
      activeManifest,
      JSON.stringify([
        {
          suite: 'web',
          test: 'smoke > opens a podcast',
          issue: '#101',
          expires: '2026-12-24',
          reason: 'Known flaky animation',
        },
      ]),
      'utf8',
    );
    const activeOut = join(dir, 'active-summary.json');
    runNormalize(
      [
        '--fragment',
        `playwright:web:${fixture('playwright.json')}`,
        '--quarantine',
        activeManifest,
        ...baseMeta(activeOut),
      ],
      dir,
    );
    const active = readSummary(activeOut);
    assert.equal(active.status, 'passed');
    assert.equal(active.suites[0].status, 'passed');
    assert.deepEqual(active.suites[0].counts, {
      total: 2,
      passed: 1,
      failed: 0,
      skipped: 0,
      quarantined: 1,
    });
    assert.equal(active.failures[0].quarantined, true);
    assert.equal(active.quarantine.entries, 1);
    assert.equal(active.quarantine.warnings.length, 1);
    assert.equal(active.quarantine.warnings[0].kind, 'expiring');
    assert.match(active.quarantine.warnings[0].message, /expires on 2026-12-24/);
    assert.deepEqual(active.quarantine.errors, []);

    const expiredManifest = join(dir, 'expired-quarantine.json');
    writeFileSync(
      expiredManifest,
      JSON.stringify([
        {
          suite: 'web',
          test: 'apps/web/e2e/smoke.spec.ts',
          issue: '#102',
          expires: '2026-12-20',
          reason: 'Expired fixture entry',
        },
      ]),
      'utf8',
    );
    const passingFragment = join(dir, 'passing.json');
    writeFileSync(
      passingFragment,
      JSON.stringify({
        suiteId: 'unit',
        platform: 'linux',
        runner: 'local',
        status: 'passed',
        counts: { total: 1, passed: 1, failed: 0, skipped: 0, quarantined: 0 },
        failures: [],
      }),
      'utf8',
    );
    const expiredOut = join(dir, 'expired-summary.json');
    runNormalize(
      [
        '--fragment',
        `generic:${passingFragment}`,
        '--quarantine',
        expiredManifest,
        ...baseMeta(expiredOut),
      ],
      dir,
    );
    const expired = readSummary(expiredOut);
    assert.equal(expired.status, 'failed');
    assert.equal(expired.suites[0].status, 'passed');
    assert.equal(expired.quarantine.errors.length, 1);
    assert.equal(expired.quarantine.errors[0].kind, 'expired');
    assert.match(expired.quarantine.errors[0].message, /expired on 2026-12-20/);

    const combinedOut = join(dir, 'combined-summary.json');
    runNormalize(
      [
        '--fragment',
        `playwright:web:${fixture('playwright.json')}`,
        '--fragment',
        `generic:${fixture('generic.json')}`,
        '--quarantine',
        fixture('quarantine.json'),
        ...baseMeta(combinedOut),
      ],
      dir,
    );
    const combined = readSummary(combinedOut);
    assert.equal(combined.status, 'failed');
    assert.equal(
      combined.failures.find((failure) => failure.suiteId === 'web').quarantined,
      true,
    );
    assert.equal(
      combined.failures.find((failure) => failure.suiteId === 'api-integration').quarantined,
      false,
    );
    assert.equal(combined.quarantine.errors[0].kind, 'expired');
    assert.equal(combined.quarantine.warnings[0].kind, 'expiring');
  });
});

test('redaction strips tokens, passwords, headers, and env assignments', () => {
  const input = [
    'Authorization: Bearer abc123.secret',
    'Cookie: session=very-secret-cookie',
    'GET https://example.test/callback?token=tok-123&password=p%40ss&ok=1',
    'GITHUB_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz0123456789',
    'DB_PASSWORD="hunter2"',
    '{"api_key":"json-secret-value"}',
    'plain diagnostic line',
  ].join('\n');
  const output = redactText(input);
  assert.match(output, /Authorization: \[REDACTED\]/);
  assert.match(output, /Cookie: \[REDACTED\]/);
  assert.match(output, /token=\[REDACTED\]&password=\[REDACTED\]&ok=1/);
  assert.match(output, /GITHUB_TOKEN=\[REDACTED\]/);
  assert.match(output, /DB_PASSWORD="\[REDACTED\]"/);
  assert.match(output, /"api_key":"\[REDACTED\]"/);
  assert.match(output, /plain diagnostic line/);
  for (const secret of [
    'abc123.secret',
    'very-secret-cookie',
    'tok-123',
    'p%40ss',
    'hunter2',
    'json-secret-value',
  ]) {
    assert.ok(!output.includes(secret), `redaction left ${secret}`);
  }

  const cli = runNode(REDACT, [], { input: 'token=cli-secret\n' });
  assert.equal(cli.stdout, 'token=[REDACTED]\n');
});

test('Markdown summary shows counts and fingerprints without raw secrets, and appends to job summary', () => {
  withTempDir((dir) => {
    const summaryPath = join(dir, 'test-run-summary.json');
    const activeManifest = join(dir, 'active-quarantine.json');
    writeFileSync(
      activeManifest,
      JSON.stringify([
        {
          suite: 'web',
          test: 'smoke > opens a podcast',
          issue: '#101',
          expires: '2026-12-24',
          reason: 'Known flaky animation',
        },
      ]),
      'utf8',
    );
    runNormalize(
      [
        '--fragment',
        `playwright:web:${fixture('playwright.json')}`,
        '--fragment',
        `generic:${fixture('generic.json')}`,
        '--quarantine',
        activeManifest,
        ...baseMeta(summaryPath),
      ],
      dir,
    );
    const summary = readSummary(summaryPath);
    const markdown = runNode(SUMMARY, ['--summary', summaryPath], { cwd: dir }).stdout;

    assert.match(markdown, /# Test run summary — podverse \(full\)/);
    assert.match(markdown, /\*\*Status:\*\* \*\*failed\*\*/);
    assert.match(markdown, /- \*\*Counts:\*\* 4 total · 2 passed · 1 failed · 0 skipped · 1 quarantined/);
    assert.match(markdown, /\| Suite \| Platform \| Runner \| Status \|/);
    assert.match(
      markdown,
      /\| web \| linux \| github-actions \| passed \| 2 \| 1 \| 0 \| 0 \| 1 \|/,
    );
    assert.match(markdown, /Quarantined: yes/);
    assert.match(markdown, /Quarantined: no/);
    assert.match(markdown, /reports\/api-integration\/index\.html/);
    assert.match(markdown, /https:\/\/github\.com\/podverse\/podverse\/actions\/runs\/42/);
    for (const failure of summary.failures) assert.ok(markdown.includes(failure.fingerprint));
    assert.ok(markdown.includes('[REDACTED]'));
    for (const secret of [
      'fixture-token-123',
      'fixture-password-789',
      'fixture-bearer-456',
    ]) {
      assert.ok(!markdown.includes(secret), `summary leaked ${secret}`);
    }

    const rawSummaryPath = join(dir, 'raw-summary.json');
    const rawSummary = structuredClone(summary);
    rawSummary.failures[0].message = 'token=raw-secret-909';
    writeFileSync(rawSummaryPath, JSON.stringify(rawSummary), 'utf8');
    const rawMarkdown = runNode(SUMMARY, ['--summary', rawSummaryPath], { cwd: dir }).stdout;
    assert.ok(!rawMarkdown.includes('raw-secret-909'));

    const stepSummaryPath = join(dir, 'step-summary.md');
    writeFileSync(stepSummaryPath, '# Existing job summary\n', 'utf8');
    const appended = runNode(
      SUMMARY,
      ['--summary', summaryPath, '--github-step-summary'],
      { cwd: dir, env: { GITHUB_STEP_SUMMARY: stepSummaryPath } },
    );
    assert.equal(appended.stdout, '');
    const stepSummary = readFileSync(stepSummaryPath, 'utf8');
    assert.match(stepSummary, /^# Existing job summary\n/);
    assert.ok(stepSummary.includes(markdown.trim()));
    assert.ok(!stepSummary.includes('fixture-token-123'));
  });
});
