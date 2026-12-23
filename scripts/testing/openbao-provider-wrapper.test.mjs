import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_PATH,
  DEFAULT_ROLE,
  MOCK,
  baseEnv,
  makeTempDir,
  recorderChild,
  startMockOpenBao,
  writeProviderManifest,
} from './openbao-test-fixtures.mjs';

const WRAPPER = fileURLToPath(new URL('./openbao-provider-wrapper.mjs', import.meta.url));

function assertNoFixtureSecrets(output, extra = []) {
  for (const value of [
    MOCK.username,
    MOCK.accessKey,
    MOCK.unmapped,
    MOCK.requestToken,
    MOCK.oidcJwt,
    MOCK.clientToken,
    MOCK.bodyLeak,
    ...extra,
  ]) {
    assert.equal(output.includes(value), false, 'output must not include fixture secret values');
  }
}

function browserstackManifest(dir) {
  return writeProviderManifest(dir, {
    browserstack: {
      secretPath: DEFAULT_PATH,
      credentials: {
        username: 'BROWSERSTACK_USERNAME',
        access_key: 'BROWSERSTACK_ACCESS_KEY',
      },
      capabilities: { cloud: true },
    },
  });
}

function runWrapper(env, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [WRAPPER, ...args], {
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

test('unset OPENBAO_ADDR preserves existing environment fallback without network calls', async (t) => {
  const dir = makeTempDir(t);
  const manifest = browserstackManifest(dir);
  const mock = await startMockOpenBao(t);
  const child = recorderChild(dir, ['BROWSERSTACK_USERNAME', 'BROWSERSTACK_ACCESS_KEY', 'KEEP_ME']);
  const env = baseEnv(dir, {
    BAO_ADDR: mock.baseUrl,
    BAO_TOKEN: MOCK.clientToken,
    BROWSERSTACK_USERNAME: 'github-fallback-user',
    BROWSERSTACK_ACCESS_KEY: 'github-fallback-key',
    KEEP_ME: 'parent-value',
  });

  const result = await runWrapper(env, [
    '--manifest',
    manifest,
    '--provider',
    'browserstack',
    '--',
    ...child.args,
  ]);
  const output = `${result.stdout}${result.stderr}`;

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /child-ok/);
  assert.match(result.stderr, /OpenBao not configured/);
  assertNoFixtureSecrets(output, ['github-fallback-user', 'github-fallback-key']);
  assert.deepEqual(mock.requests, []);

  const recorded = JSON.parse(readFileSync(child.resultPath, 'utf8'));
  assert.equal(recorded.BROWSERSTACK_USERNAME, 'github-fallback-user');
  assert.equal(recorded.BROWSERSTACK_ACCESS_KEY, 'github-fallback-key');
  assert.equal(recorded.KEEP_ME, 'parent-value');
});

test('configured OpenBao loads provider mapping from the manifest into the child only', async (t) => {
  const dir = makeTempDir(t);
  const manifest = browserstackManifest(dir);
  const mock = await startMockOpenBao(t, { expectedRole: DEFAULT_ROLE });
  const child = recorderChild(dir, [
    'BROWSERSTACK_USERNAME',
    'BROWSERSTACK_ACCESS_KEY',
    'BROWSERSTACK_UNMAPPED',
    'KEEP_ME',
  ]);
  const env = baseEnv(dir, {
    ACTIONS_ID_TOKEN_REQUEST_URL: `${mock.baseUrl}/oidc`,
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: MOCK.requestToken,
    OPENBAO_ADDR: mock.baseUrl,
    OPENBAO_ROLE: DEFAULT_ROLE,
    KEEP_ME: 'parent-value',
  });

  const result = await runWrapper(env, [
    '--manifest',
    manifest,
    '--provider',
    'browserstack',
    '--',
    ...child.args,
  ]);
  const output = `${result.stdout}${result.stderr}`;

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /child-ok/);
  assert.match(result.stderr, /loaded 2 credential\(s\) for provider browserstack/);
  assertNoFixtureSecrets(output);
  assert.deepEqual(mock.requests, [
    { method: 'GET', path: '/oidc' },
    { method: 'POST', path: '/v1/auth/jwt/login' },
    { method: 'GET', path: `/v1/secret/data/${DEFAULT_PATH.slice('secret/'.length)}` },
  ]);

  const recorded = JSON.parse(readFileSync(child.resultPath, 'utf8'));
  assert.equal(recorded.BROWSERSTACK_USERNAME, MOCK.username);
  assert.equal(recorded.BROWSERSTACK_ACCESS_KEY, MOCK.accessKey);
  assert.equal(recorded.BROWSERSTACK_UNMAPPED, null);
  assert.equal(recorded.KEEP_ME, 'parent-value');
});

test('configured OpenBao failure fails closed and does not run the provider command', async (t) => {
  const dir = makeTempDir(t);
  const manifest = browserstackManifest(dir);
  const mock = await startMockOpenBao(t, {
    expectedRole: DEFAULT_ROLE,
    kvStatus: 403,
    kvBody: { errors: [MOCK.bodyLeak] },
  });
  const child = recorderChild(dir, ['BROWSERSTACK_USERNAME']);
  const env = baseEnv(dir, {
    ACTIONS_ID_TOKEN_REQUEST_URL: `${mock.baseUrl}/oidc`,
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: MOCK.requestToken,
    OPENBAO_ADDR: mock.baseUrl,
    OPENBAO_ROLE: DEFAULT_ROLE,
    BROWSERSTACK_USERNAME: 'github-fallback-user',
  });

  const result = await runWrapper(env, [
    '--manifest',
    manifest,
    '--provider',
    'browserstack',
    '--',
    ...child.args,
  ]);
  const output = `${result.stdout}${result.stderr}`;

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /HTTP 403/);
  assertNoFixtureSecrets(output, ['github-fallback-user']);
  assert.equal(existsSync(child.resultPath), false);
  assert.equal(
    mock.requests.some((request) => request.path.includes('/v1/secret/data/')),
    true,
  );
});

test('missing provider in the manifest fails closed before any network call', async (t) => {
  const dir = makeTempDir(t);
  const manifest = writeProviderManifest(dir, {
    anotherprovider: {
      secretPath: 'secret/ci/podverse/providers/anotherprovider',
      credentials: { key: 'ANOTHER_PROVIDER_KEY' },
    },
  });
  const mock = await startMockOpenBao(t, { expectedRole: DEFAULT_ROLE });
  const child = recorderChild(dir, ['BROWSERSTACK_USERNAME']);
  const env = baseEnv(dir, {
    ACTIONS_ID_TOKEN_REQUEST_URL: `${mock.baseUrl}/oidc`,
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: MOCK.requestToken,
    OPENBAO_ADDR: mock.baseUrl,
    OPENBAO_ROLE: DEFAULT_ROLE,
  });

  const result = await runWrapper(env, [
    '--manifest',
    manifest,
    '--provider',
    'browserstack',
    '--',
    ...child.args,
  ]);
  const output = `${result.stdout}${result.stderr}`;

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /no entry for provider: browserstack/);
  assertNoFixtureSecrets(output);
  assert.equal(existsSync(child.resultPath), false);
  assert.deepEqual(mock.requests, []);
});

test('configured wrapper supports local bao login token mode without a role', async (t) => {
  const dir = makeTempDir(t);
  const manifest = browserstackManifest(dir);
  writeFileSync(path.join(dir, '.vault-token'), `${MOCK.clientToken}\n`);
  const mock = await startMockOpenBao(t);
  const child = recorderChild(dir, ['BROWSERSTACK_USERNAME', 'BROWSERSTACK_ACCESS_KEY']);
  const env = baseEnv(dir, { OPENBAO_ADDR: mock.baseUrl });

  const result = await runWrapper(env, [
    '--manifest',
    manifest,
    '--provider',
    'browserstack',
    '--',
    ...child.args,
  ]);

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /via token auth/);
  assertNoFixtureSecrets(`${result.stdout}${result.stderr}`);
  assert.deepEqual(mock.requests, [
    { method: 'GET', path: `/v1/secret/data/${DEFAULT_PATH.slice('secret/'.length)}` },
  ]);
  const recorded = JSON.parse(readFileSync(child.resultPath, 'utf8'));
  assert.equal(recorded.BROWSERSTACK_USERNAME, MOCK.username);
  assert.equal(recorded.BROWSERSTACK_ACCESS_KEY, MOCK.accessKey);
});
