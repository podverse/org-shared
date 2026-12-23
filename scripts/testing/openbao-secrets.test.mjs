import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { loadSecretEnv } from './openbao-secrets.mjs';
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

const LOADER = fileURLToPath(new URL('./openbao-secrets.mjs', import.meta.url));

function assertNoFixtureSecrets(output) {
  for (const value of [
    MOCK.username,
    MOCK.accessKey,
    MOCK.unmapped,
    MOCK.requestToken,
    MOCK.oidcJwt,
    MOCK.clientToken,
    MOCK.bodyLeak,
  ]) {
    assert.equal(output.includes(value), false, 'output must not include fixture secret values');
  }
}

function runLoader(env, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [LOADER, ...args], {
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

function loaderMappingArgs() {
  return [
    '--path',
    DEFAULT_PATH,
    '--map',
    'username=BROWSERSTACK_USERNAME',
    '--map',
    'access_key=BROWSERSTACK_ACCESS_KEY',
  ];
}

test('loads mapped KV keys with GitHub OIDC and injects them only into the child', async (t) => {
  const dir = makeTempDir(t);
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

  const result = await runLoader(env, [...loaderMappingArgs(), '--', ...child.args]);
  const output = `${result.stdout}${result.stderr}`;

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /child-ok/);
  assert.match(result.stderr, /loaded 2 credential\(s\)/);
  assertNoFixtureSecrets(output);

  const recorded = JSON.parse(readFileSync(child.resultPath, 'utf8'));
  assert.equal(recorded.BROWSERSTACK_USERNAME, MOCK.username);
  assert.equal(recorded.BROWSERSTACK_ACCESS_KEY, MOCK.accessKey);
  assert.equal(recorded.BROWSERSTACK_UNMAPPED, null);
  assert.equal(recorded.KEEP_ME, 'parent-value');

  assert.deepEqual(mock.requests, [
    { method: 'GET', path: '/oidc' },
    { method: 'POST', path: '/v1/auth/jwt/login' },
    { method: 'GET', path: `/v1/secret/data/${DEFAULT_PATH.slice('secret/'.length)}` },
  ]);
});

test('module loader returns only mapped env and does not mutate the source env', async (t) => {
  const dir = makeTempDir(t);
  const mock = await startMockOpenBao(t, { expectedRole: DEFAULT_ROLE });
  const sourceEnv = {
    ACTIONS_ID_TOKEN_REQUEST_URL: `${mock.baseUrl}/oidc`,
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: MOCK.requestToken,
  };
  const before = { ...sourceEnv };

  const result = await loadSecretEnv(
    {
      addr: mock.baseUrl,
      role: DEFAULT_ROLE,
      audience: 'openbao',
      auth: 'auto',
      authMount: 'jwt',
      tokenFile: '',
      namespace: '',
      timeoutMs: 5000,
      path: DEFAULT_PATH,
      mapping: [
        { logicalKey: 'username', envName: 'BROWSERSTACK_USERNAME' },
        { logicalKey: 'access_key', envName: 'BROWSERSTACK_ACCESS_KEY' },
      ],
    },
    { env: sourceEnv, homeDir: dir },
  );

  assert.deepEqual(sourceEnv, before);
  assert.deepEqual(result.secretEnv, {
    BROWSERSTACK_USERNAME: MOCK.username,
    BROWSERSTACK_ACCESS_KEY: MOCK.accessKey,
  });
  assert.deepEqual(result.envNames, ['BROWSERSTACK_USERNAME', 'BROWSERSTACK_ACCESS_KEY']);
  assert.equal(Object.hasOwn(result, 'token'), false);
  assertNoFixtureSecrets(
    JSON.stringify({
      envNames: result.envNames,
      path: result.path,
      authMode: result.authMode,
    }),
  );
});

test('uses a local bao login token file without OIDC exchange', async (t) => {
  const dir = makeTempDir(t);
  writeFileSync(path.join(dir, '.vault-token'), `${MOCK.clientToken}\n`);
  const mock = await startMockOpenBao(t);
  const child = recorderChild(dir, ['BROWSERSTACK_USERNAME']);
  const env = baseEnv(dir, { OPENBAO_ADDR: mock.baseUrl });

  const result = await runLoader(env, [...loaderMappingArgs(), '--', ...child.args]);

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /loaded 2 credential\(s\).*via token auth/);
  assertNoFixtureSecrets(`${result.stdout}${result.stderr}`);
  assert.equal(
    JSON.parse(readFileSync(child.resultPath, 'utf8')).BROWSERSTACK_USERNAME,
    MOCK.username,
  );
  assert.deepEqual(mock.requests, [
    { method: 'GET', path: `/v1/secret/data/${DEFAULT_PATH.slice('secret/'.length)}` },
  ]);
});

test('uses BAO_TOKEN for local token auth without OIDC exchange', async (t) => {
  const dir = makeTempDir(t);
  const mock = await startMockOpenBao(t);
  const child = recorderChild(dir, ['BROWSERSTACK_ACCESS_KEY']);
  const env = baseEnv(dir, {
    OPENBAO_ADDR: mock.baseUrl,
    BAO_TOKEN: MOCK.clientToken,
  });

  const result = await runLoader(env, [...loaderMappingArgs(), '--', ...child.args]);

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /via token auth/);
  assertNoFixtureSecrets(`${result.stdout}${result.stderr}`);
  assert.equal(
    JSON.parse(readFileSync(child.resultPath, 'utf8')).BROWSERSTACK_ACCESS_KEY,
    MOCK.accessKey,
  );
  assert.equal(
    mock.requests.some((request) => request.path === '/oidc'),
    false,
  );
  assert.equal(
    mock.requests.some((request) => request.path === '/v1/auth/jwt/login'),
    false,
  );
});

test('missing mapped key fails closed before the child command runs', async (t) => {
  const dir = makeTempDir(t);
  const mock = await startMockOpenBao(t, {
    data: { username: MOCK.username, unmapped_key: MOCK.unmapped },
  });
  const child = recorderChild(dir, ['BROWSERSTACK_USERNAME']);
  const env = baseEnv(dir, {
    ACTIONS_ID_TOKEN_REQUEST_URL: `${mock.baseUrl}/oidc`,
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: MOCK.requestToken,
    OPENBAO_ADDR: mock.baseUrl,
    OPENBAO_ROLE: DEFAULT_ROLE,
  });

  const result = await runLoader(env, [...loaderMappingArgs(), '--', ...child.args]);
  const output = `${result.stdout}${result.stderr}`;

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /missing required key: access_key/);
  assertNoFixtureSecrets(output);
  assert.equal(existsSync(child.resultPath), false);
});

test('denied KV read fails closed without echoing the response body', async (t) => {
  const dir = makeTempDir(t);
  const mock = await startMockOpenBao(t, {
    kvStatus: 403,
    kvBody: { errors: [MOCK.bodyLeak] },
  });
  const child = recorderChild(dir, ['BROWSERSTACK_USERNAME']);
  const env = baseEnv(dir, {
    ACTIONS_ID_TOKEN_REQUEST_URL: `${mock.baseUrl}/oidc`,
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: MOCK.requestToken,
    OPENBAO_ADDR: mock.baseUrl,
    OPENBAO_ROLE: DEFAULT_ROLE,
  });

  const result = await runLoader(env, [...loaderMappingArgs(), '--', ...child.args]);
  const output = `${result.stdout}${result.stderr}`;

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /HTTP 403/);
  assert.match(result.stderr, new RegExp(DEFAULT_PATH));
  assertNoFixtureSecrets(output);
  assert.equal(existsSync(child.resultPath), false);
});

test('malformed KV response fails closed without leaking the response body', async (t) => {
  const dir = makeTempDir(t);
  const mock = await startMockOpenBao(t, {
    kvRaw: `not-json-${MOCK.bodyLeak}`,
  });
  const child = recorderChild(dir, ['BROWSERSTACK_USERNAME']);
  const env = baseEnv(dir, {
    ACTIONS_ID_TOKEN_REQUEST_URL: `${mock.baseUrl}/oidc`,
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: MOCK.requestToken,
    OPENBAO_ADDR: mock.baseUrl,
    OPENBAO_ROLE: DEFAULT_ROLE,
  });

  const result = await runLoader(env, [...loaderMappingArgs(), '--', ...child.args]);
  const output = `${result.stdout}${result.stderr}`;

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /malformed JSON/);
  assertNoFixtureSecrets(output);
  assert.equal(existsSync(child.resultPath), false);
});

test('loads a provider path and mapping from a manifest with local token auth', async (t) => {
  const dir = makeTempDir(t);
  const manifest = writeProviderManifest(dir, {
    browserstack: {
      secretPath: DEFAULT_PATH,
      credentials: {
        username: 'BROWSERSTACK_USERNAME',
        access_key: 'BROWSERSTACK_ACCESS_KEY',
      },
    },
  });
  writeFileSync(path.join(dir, '.vault-token'), `${MOCK.clientToken}\n`);
  const mock = await startMockOpenBao(t);
  const child = recorderChild(dir, ['BROWSERSTACK_USERNAME', 'BROWSERSTACK_ACCESS_KEY']);
  const env = baseEnv(dir, { OPENBAO_ADDR: mock.baseUrl });

  const result = await runLoader(env, [
    '--manifest',
    manifest,
    '--provider',
    'browserstack',
    '--',
    ...child.args,
  ]);

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /loaded 2 credential\(s\)/);
  assertNoFixtureSecrets(`${result.stdout}${result.stderr}`);
  assert.deepEqual(mock.requests, [
    { method: 'GET', path: `/v1/secret/data/${DEFAULT_PATH.slice('secret/'.length)}` },
  ]);
  const recorded = JSON.parse(readFileSync(child.resultPath, 'utf8'));
  assert.equal(recorded.BROWSERSTACK_USERNAME, MOCK.username);
  assert.equal(recorded.BROWSERSTACK_ACCESS_KEY, MOCK.accessKey);
});

test('malformed login response fails closed before reading the secret path', async (t) => {
  const dir = makeTempDir(t);
  const mock = await startMockOpenBao(t, { loginBody: { auth: {} } });
  const child = recorderChild(dir, ['BROWSERSTACK_USERNAME']);
  const env = baseEnv(dir, {
    ACTIONS_ID_TOKEN_REQUEST_URL: `${mock.baseUrl}/oidc`,
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: MOCK.requestToken,
    OPENBAO_ADDR: mock.baseUrl,
    OPENBAO_ROLE: DEFAULT_ROLE,
  });

  const result = await runLoader(env, [...loaderMappingArgs(), '--', ...child.args]);
  const output = `${result.stdout}${result.stderr}`;

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /missing auth\.client_token/);
  assertNoFixtureSecrets(output);
  assert.equal(existsSync(child.resultPath), false);
  assert.deepEqual(mock.requests, [
    { method: 'GET', path: '/oidc' },
    { method: 'POST', path: '/v1/auth/jwt/login' },
  ]);
});
