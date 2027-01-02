import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { generateKeyPairSync, verify } from 'node:crypto';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  REPO_CONFIGS,
  classifyWorkflowRun,
  createAppJwt,
  evaluateChangeGate,
  isDocsOnlyPath,
  isMobileRelevantPath,
  isScheduledHour,
  runScheduler,
  selectBaselinesFromRuns,
} from './nightly-e2e-scheduler.mjs';

const SCRIPT = fileURLToPath(new URL('./nightly-e2e-scheduler.mjs', import.meta.url));
const PODVERSE = REPO_CONFIGS[0];
const METABOOST = REPO_CONFIGS[1];
const OLD_SHA = 'a'.repeat(40);
const HEAD_SHA = 'b'.repeat(40);
const GUARD_ONLY_SHA = 'c'.repeat(40);
const META_OLD_SHA = 'd'.repeat(40);
const META_HEAD_SHA = 'e'.repeat(40);

function testPrivateKey() {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return privateKey.export({ type: 'pkcs8', format: 'pem' });
}

function mockGitHubServer() {
  const requests = [];
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => {
      const parsedBody = body ? JSON.parse(body) : null;
      requests.push({
        method: request.method,
        path: request.url,
        body: parsedBody,
        authorization: request.headers.authorization ?? '',
      });
      const url = new URL(request.url, 'http://127.0.0.1');
      const send = (status, payload) => {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(payload === undefined ? '' : JSON.stringify(payload));
      };

      if (url.pathname === '/repos/podverse/podverse/installation') {
        send(200, { id: 101 });
        return;
      }
      if (url.pathname === '/app/installations/101/access_tokens') {
        send(201, { token: 'ghs_podverse_fixture_token' });
        return;
      }
      if (url.pathname === '/repos/podverse/metaboost/installation') {
        send(200, { id: 202 });
        return;
      }
      if (url.pathname === '/app/installations/202/access_tokens') {
        send(201, { token: 'ghs_metaboost_fixture_token' });
        return;
      }
      if (url.pathname === '/repos/podverse/podverse/branches/develop') {
        send(200, { commit: { sha: HEAD_SHA } });
        return;
      }
      if (url.pathname === '/repos/podverse/metaboost/branches/develop') {
        send(200, { commit: { sha: META_HEAD_SHA } });
        return;
      }
      if (url.pathname === '/repos/podverse/podverse/actions/workflows/nightly-e2e.yml/runs') {
        send(200, {
          workflow_runs: [
            {
              id: 501,
              head_sha: GUARD_ONLY_SHA,
              head_branch: 'develop',
              conclusion: 'success',
              created_at: '2027-01-01T10:03:00Z',
            },
            {
              id: 500,
              head_sha: OLD_SHA,
              head_branch: 'develop',
              conclusion: 'failure',
              created_at: '2026-12-31T10:03:00Z',
            },
          ],
        });
        return;
      }
      if (url.pathname === '/repos/podverse/podverse/actions/runs/501/jobs') {
        send(200, { jobs: [{ name: 'guard', conclusion: 'success' }] });
        return;
      }
      if (url.pathname === '/repos/podverse/podverse/actions/runs/500/jobs') {
        send(200, {
          jobs: [
            { name: 'unit-tests', conclusion: 'failure' },
            { name: 'mobile (ios)', conclusion: 'success' },
          ],
        });
        return;
      }
      if (url.pathname === `/repos/podverse/podverse/compare/${OLD_SHA}...${HEAD_SHA}`) {
        send(200, { status: 'ahead', files: [{ filename: 'apps/api/src/index.ts' }] });
        return;
      }
      if (
        url.pathname === '/repos/podverse/podverse/actions/workflows/nightly-e2e.yml/dispatches'
      ) {
        send(204);
        return;
      }
      if (url.pathname === '/repos/podverse/metaboost/actions/workflows/nightly-e2e.yml/runs') {
        send(200, {
          workflow_runs: [
            {
              id: 601,
              head_sha: META_OLD_SHA,
              head_branch: 'develop',
              conclusion: 'success',
              created_at: '2026-12-31T10:03:00Z',
            },
          ],
        });
        return;
      }
      if (url.pathname === '/repos/podverse/metaboost/actions/runs/601/jobs') {
        send(200, { jobs: [{ name: 'unit-tests', conclusion: 'success' }] });
        return;
      }
      if (url.pathname === `/repos/podverse/metaboost/compare/${META_OLD_SHA}...${META_HEAD_SHA}`) {
        send(200, { status: 'ahead', files: [{ filename: 'docs/guide.md' }] });
        return;
      }
      send(404, { message: 'unexpected' });
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${address.port}`,
        requests,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

function runCli(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

test('scheduled hour follows America/Chicago across DST', () => {
  assert.equal(isScheduledHour(new Date('2027-01-02T10:00:00Z')), true);
  assert.equal(isScheduledHour(new Date('2027-01-02T09:00:00Z')), false);
  assert.equal(isScheduledHour(new Date('2027-07-02T09:00:00Z')), true);
  assert.equal(isScheduledHour(new Date('2027-07-02T10:00:00Z')), false);
});

test('docs-only and mobile-relevant path classification fails closed', () => {
  assert.equal(isDocsOnlyPath('docs/testing/TEST-TIERS.md'), true);
  assert.equal(isDocsOnlyPath('.llm/plans/example/00-overview.md'), true);
  assert.equal(isDocsOnlyPath('LICENSE'), true);
  assert.equal(isDocsOnlyPath('apps/web/src/app.tsx'), false);
  assert.equal(isMobileRelevantPath('apps/web/src/app.tsx'), false);
  assert.equal(isMobileRelevantPath('apps/management-web/src/app.tsx'), false);
  assert.equal(isMobileRelevantPath('docs/testing/TEST-TIERS.md'), false);
  assert.equal(isMobileRelevantPath('apps/api/src/index.ts'), true);
  assert.equal(isMobileRelevantPath('new-shared-package/index.ts'), true);
});

test('change gate skips unchanged/docs-only changes and fails closed on uncertainty', () => {
  const now = new Date('2027-01-02T10:00:00Z');
  const base = {
    repo: PODVERSE,
    now,
    headSha: HEAD_SHA,
    lastTestedSha: OLD_SHA,
    lastMobileSha: OLD_SHA,
  };

  assert.equal(
    evaluateChangeGate({ ...base, now: new Date('2027-01-02T09:00:00Z') }).skipReason,
    'outside-window'
  );
  assert.deepEqual(evaluateChangeGate({ ...base, lastTestedSha: null, lastMobileSha: null }), {
    ref: 'develop',
    sha: HEAD_SHA,
    lastTestedSha: null,
    lastMobileSha: null,
    runSuite: true,
    runMobile: true,
    skipReason: null,
    mobileSkipReason: null,
  });
  assert.equal(evaluateChangeGate({ ...base, lastTestedSha: HEAD_SHA }).skipReason, 'no-changes');
  assert.equal(
    evaluateChangeGate({
      ...base,
      changedSinceLastTest: ['docs/testing/TEST-TIERS.md'],
    }).skipReason,
    'docs-only'
  );
  const failedDiff = evaluateChangeGate({
    ...base,
    changedSinceLastTest: null,
    changedSinceLastMobile: null,
  });
  assert.equal(failedDiff.runSuite, true);
  assert.equal(failedDiff.runMobile, true);

  const mobileNoChange = evaluateChangeGate({
    ...base,
    lastMobileSha: HEAD_SHA,
    changedSinceLastTest: ['apps/api/src/index.ts'],
  });
  assert.equal(mobileNoChange.runSuite, true);
  assert.equal(mobileNoChange.runMobile, false);
  assert.equal(mobileNoChange.mobileSkipReason, 'mobile-no-changes');

  const nonMobile = evaluateChangeGate({
    ...base,
    lastMobileSha: GUARD_ONLY_SHA,
    changedSinceLastTest: ['apps/web/src/app.tsx'],
    changedSinceLastMobile: ['apps/web/src/app.tsx'],
  });
  assert.equal(nonMobile.runSuite, true);
  assert.equal(nonMobile.runMobile, false);
  assert.equal(nonMobile.mobileSkipReason, 'mobile-not-relevant');

  const meta = evaluateChangeGate({
    repo: METABOOST,
    now,
    headSha: HEAD_SHA,
    lastTestedSha: OLD_SHA,
    changedSinceLastTest: ['apps/api/src/index.ts'],
  });
  assert.equal(meta.runSuite, true);
  assert.equal(meta.runMobile, false);
  assert.equal(meta.mobileSkipReason, 'not-configured');
});

test('baseline selection ignores cancelled and guard-only runs', () => {
  const runs = [
    {
      id: 4,
      head_sha: GUARD_ONLY_SHA,
      head_branch: 'develop',
      conclusion: 'success',
      created_at: '2027-01-02T10:00:00Z',
      jobs: [{ name: 'guard', conclusion: 'success' }],
    },
    {
      id: 3,
      head_sha: 'f'.repeat(40),
      head_branch: 'develop',
      conclusion: 'cancelled',
      created_at: '2027-01-02T09:30:00Z',
      jobs: [{ name: 'unit-tests', conclusion: 'cancelled' }],
    },
    {
      id: 2,
      head_sha: HEAD_SHA,
      head_branch: 'develop',
      conclusion: 'failure',
      created_at: '2027-01-01T10:00:00Z',
      jobs: [
        { name: 'unit-tests', conclusion: 'failure' },
        { name: 'mobile (ios)', conclusion: 'success' },
      ],
    },
    {
      id: 1,
      head_sha: OLD_SHA,
      head_branch: 'develop',
      conclusion: 'success',
      created_at: '2026-12-31T10:00:00Z',
      jobs: [{ name: 'report', conclusion: 'success' }],
    },
  ];
  assert.deepEqual(selectBaselinesFromRuns(runs, 'develop', PODVERSE), {
    lastTestedSha: HEAD_SHA,
    lastMobileSha: HEAD_SHA,
  });
  assert.deepEqual(selectBaselinesFromRuns(runs, 'develop', METABOOST), {
    lastTestedSha: HEAD_SHA,
    lastMobileSha: null,
  });
  assert.equal(
    classifyWorkflowRun({ head_sha: HEAD_SHA, conclusion: 'cancelled', jobs: [] }, PODVERSE)
      .conclusion,
    'cancelled'
  );
});

test('createAppJwt signs a short-lived RS256 app assertion', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const nowSeconds = 1_700_000_000;
  const jwt = createAppJwt('12345', pem, nowSeconds);
  const [header, payload, signature] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(header, 'base64url').toString()), {
    alg: 'RS256',
    typ: 'JWT',
  });
  assert.deepEqual(JSON.parse(Buffer.from(payload, 'base64url').toString()), {
    iat: nowSeconds - 60,
    exp: nowSeconds + 540,
    iss: '12345',
  });
  assert.equal(
    verify(
      'RSA-SHA256',
      Buffer.from(`${header}.${payload}`),
      publicKey,
      Buffer.from(signature, 'base64url')
    ),
    true
  );
});

test('scheduler skips outside the 04:00 window without calling GitHub', async () => {
  let calls = 0;
  const results = await runScheduler({
    appId: '12345',
    privateKeyPem: testPrivateKey(),
    now: new Date('2027-01-02T09:00:00Z'),
    fetchImpl: async () => {
      calls += 1;
      throw new Error('unexpected call');
    },
    logger: { warn() {} },
  });
  assert.equal(calls, 0);
  assert.deepEqual(
    results.map((result) => [result.repo, result.action, result.skipReason]),
    [
      ['podverse/podverse', 'skip', 'outside-window'],
      ['podverse/metaboost', 'skip', 'outside-window'],
    ]
  );
});

test('CLI dispatches Podverse and skips MetaBoost docs-only without leaking credentials', async (t) => {
  const server = await mockGitHubServer();
  t.after(() => server.close());
  const privateKeyPem = testPrivateKey();
  const result = await runCli(['--now', '2030-01-02T10:00:00Z', '--json'], {
    ...process.env,
    NIGHTLY_SCHEDULER_APP_ID: '12345',
    NIGHTLY_SCHEDULER_APP_PRIVATE_KEY: privateKeyPem,
    GITHUB_API_URL: server.baseUrl,
  });
  assert.equal(result.status, 0, result.stderr);
  const output = `${result.stdout}${result.stderr}`;
  assert.equal(output.includes('ghs_podverse_fixture_token'), false);
  assert.equal(output.includes(privateKeyPem), false);

  const decisions = JSON.parse(result.stdout);
  assert.equal(decisions.length, 2);
  assert.equal(decisions[0].repo, 'podverse/podverse');
  assert.equal(decisions[0].action, 'dispatch');
  assert.equal(decisions[0].runMobile, true);
  assert.equal(decisions[0].skipReason, null);
  assert.equal(decisions[1].repo, 'podverse/metaboost');
  assert.equal(decisions[1].action, 'skip');
  assert.equal(decisions[1].skipReason, 'docs-only');

  const dispatches = server.requests.filter((request) =>
    request.path.endsWith('/actions/workflows/nightly-e2e.yml/dispatches')
  );
  assert.equal(dispatches.length, 1);
  assert.equal(
    dispatches[0].path,
    '/repos/podverse/podverse/actions/workflows/nightly-e2e.yml/dispatches'
  );
  assert.deepEqual(dispatches[0].body, {
    ref: 'develop',
    inputs: {
      ref: 'develop',
      mode: 'full',
      source: 'scheduler',
      mobile: 'run',
    },
  });
  const runReads = server.requests.filter((request) =>
    request.path.includes('/actions/workflows/nightly-e2e.yml/runs')
  );
  assert.equal(runReads.length, 2);
  assert.equal(
    server.requests.some((request) => request.authorization.startsWith('Bearer ghs_')),
    true
  );
  const appRequest = server.requests.find((request) =>
    request.path.endsWith('/repos/podverse/podverse/installation')
  );
  const appJwt = appRequest.authorization.replace(/^Bearer /, '');
  const appJwtPayload = JSON.parse(Buffer.from(appJwt.split('.')[1], 'base64url').toString('utf8'));
  assert.ok(
    Math.abs(appJwtPayload.iat + 60 - Date.now() / 1000) < 120,
    'App JWT must use the real clock, not the --now dry-run gate time'
  );
});
