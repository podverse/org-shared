import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  hasSensitiveContent,
  isSensitiveFilename,
  materializeWorktreeEnv,
  rewriteHostsForContainer,
} from '../src/env-materializer.mjs'
import { getSandboxProfile } from '../src/profiles.mjs'

function tempDir(t, prefix = 'org-sandbox-env-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, content)
}

test('rewrites localhost backing-service hosts for podverse and leaves app URLs alone', () => {
  const profile = getSandboxProfile('podverse')
  const input = [
    '# local overrides',
    'DB_HOST=localhost',
    'DB_PORT="5432"',
    "KEYVALDB_HOST='127.0.0.1'",
    'KEYVALDB_PORT=6379',
    'MESSAGE_QUEUE_HOST=localhost',
    'MESSAGE_QUEUE_PORT=5684',
    'MAILER_HOST="localhost"',
    'MAILER_PORT=1025',
    'DIRECTORY_FILTER_URL=http://127.0.0.1:7700',
    'DATABASE_URL="postgresql://user:pass@localhost:5432/podverse_app"',
    'API_PUBLIC_BASE_URL=http://localhost:3000',
    'LOCAL_API_HOST=localhost',
    'UNRELATED=http://example.com',
  ].join('\n')

  const out = rewriteHostsForContainer(input, profile)
  assert.match(out, /^DB_HOST=podverse_local_db$/m)
  assert.match(out, /^DB_PORT="5432"$/m)
  assert.match(out, /^KEYVALDB_HOST='podverse_local_keyvaldb'$/m)
  assert.match(out, /^MESSAGE_QUEUE_HOST=podverse_local_mq$/m)
  assert.match(out, /^MESSAGE_QUEUE_PORT=5672$/m)
  assert.match(out, /^MAILER_HOST="podverse_e2e_mailpit"$/m)
  assert.match(out, /^MAILER_PORT=1025$/m)
  assert.match(out, /^DIRECTORY_FILTER_URL=http:\/\/podverse_local_directory_filter:7700$/m)
  assert.match(
    out,
    /^DATABASE_URL="postgresql:\/\/user:pass@podverse_local_db:5432\/podverse_app"$/m
  )
  assert.match(out, /^API_PUBLIC_BASE_URL=http:\/\/localhost:3000$/m)
  assert.match(out, /^LOCAL_API_HOST=localhost$/m)
  assert.match(out, /^UNRELATED=http:\/\/example\.com$/m)
})

test('rewrites metaboost host ports to container-internal service ports', () => {
  const profile = getSandboxProfile('metaboost')
  const input = [
    'DB_HOST=localhost',
    'DB_PORT=5532',
    'KEYVALDB_HOST=localhost',
    'KEYVALDB_PORT=6479',
    'MAILER_HOST=localhost',
    'MAILER_PORT=1026',
    'DATABASE_URL="postgres://u:p@localhost:5532/metaboost_app"',
    'REDIS_URL="redis://localhost:6479/2"',
  ].join('\n')

  const out = rewriteHostsForContainer(input, profile)
  assert.match(out, /^DB_HOST=metaboost_local_postgres$/m)
  assert.match(out, /^DB_PORT=5432$/m)
  assert.match(out, /^KEYVALDB_HOST=metaboost_local_valkey$/m)
  assert.match(out, /^KEYVALDB_PORT=6379$/m)
  assert.match(out, /^MAILER_HOST=metaboost_e2e_mailpit$/m)
  assert.match(out, /^MAILER_PORT=1025$/m)
  assert.match(out, /^DATABASE_URL="postgres:\/\/u:p@metaboost_local_postgres:5432\/metaboost_app"$/m)
  assert.match(out, /^REDIS_URL="redis:\/\/metaboost_local_valkey:6379\/2"$/m)
})

test('sensitive filename and content checks', () => {
  for (const name of [
    'v4-database-url',
    'v4-database-url.env',
    'alpha.env',
    'prod-credentials.env',
    'production.env',
    'private-key.pem',
    'server.key',
  ]) {
    assert.equal(isSensitiveFilename(name), true, name)
  }
  for (const name of [
    'local-secrets.env',
    'private-services.env',
    'podcast-index.env',
    'mailer.env',
    'api.env',
  ]) {
    assert.equal(isSensitiveFilename(name), false, name)
  }
  assert.equal(hasSensitiveContent('KEY="-----BEGIN RSA PRIVATE KEY-----"'), true)
  assert.equal(hasSensitiveContent('TOKEN=ghp_' + 'a'.repeat(30)), true)
  assert.equal(hasSensitiveContent('LOCALE=en-US'), false)
})

test('materializes real files replacing symlinks and never writes through them', (t) => {
  const root = tempDir(t)
  const homeDir = path.join(root, 'home')
  const worktree = path.join(root, 'worktree')
  const outside = path.join(root, 'outside.txt')
  writeFile(outside, 'SENTINEL-UNCHANGED\n')
  writeFile(
    path.join(homeDir, '.config/podverse/local-env-overrides/api.env'),
    'DB_HOST=localhost\nDIRECTORY_FILTER_URL=http://127.0.0.1:7700\n'
  )
  const destDir = path.join(worktree, 'dev/env-overrides/local')
  fs.mkdirSync(destDir, { recursive: true })
  const dest = path.join(destDir, 'api.env')
  fs.symlinkSync(outside, dest)

  const result = materializeWorktreeEnv({ worktreePath: worktree, repo: 'podverse', homeDir })
  assert.deepEqual(result.written, ['api.env'])
  assert.equal(fs.lstatSync(dest).isSymbolicLink(), false)
  assert.equal(fs.readFileSync(dest, 'utf8'), 'DB_HOST=podverse_local_db\nDIRECTORY_FILTER_URL=http://podverse_local_directory_filter:7700\n')
  assert.equal(fs.readFileSync(outside, 'utf8'), 'SENTINEL-UNCHANGED\n')
})

test('blocks symlinks escaping host overrides before writing', (t) => {
  const root = tempDir(t)
  const homeDir = path.join(root, 'home')
  const worktree = path.join(root, 'worktree')
  const overrides = path.join(homeDir, '.config/podverse/local-env-overrides')
  fs.mkdirSync(overrides, { recursive: true })
  fs.mkdirSync(worktree, { recursive: true })

  const outside = path.join(root, 'outside.env')
  writeFile(outside, 'OUTSIDE=1\n')
  fs.symlinkSync(outside, path.join(overrides, 'leak.env'))
  writeFile(path.join(overrides, 'ok.env'), 'DB_HOST=localhost\n')
  assert.throws(
    () => materializeWorktreeEnv({ worktreePath: worktree, repo: 'podverse', homeDir }),
    /symlink escaping/
  )
  assert.equal(
    fs.existsSync(path.join(worktree, 'dev/env-overrides/local/ok.env')),
    false,
    'valid files are not partially written when another candidate is blocked'
  )
})

test('skips sensitive filenames and private-key content while materializing safe files', (t) => {
  const root = tempDir(t)
  const homeDir = path.join(root, 'home')
  const worktree = path.join(root, 'worktree')
  const overrides = path.join(homeDir, '.config/podverse/local-env-overrides')
  fs.mkdirSync(worktree, { recursive: true })
  writeFile(path.join(overrides, 'ok.env'), 'DB_HOST=localhost\n')
  writeFile(path.join(overrides, 'v4-database-url.env'), 'V4=1\n')
  writeFile(path.join(overrides, 'alpha-credentials.env'), 'ALPHA=1\n')
  writeFile(path.join(overrides, 'credentials.env'), 'KEY="-----BEGIN PRIVATE KEY-----"\n')
  writeFile(path.join(overrides, 'v4-database-url'), 'V4=1\n')

  const result = materializeWorktreeEnv({ worktreePath: worktree, repo: 'podverse', homeDir })
  assert.deepEqual(result.written, ['ok.env'])
  assert.deepEqual(
    result.skipped.map((item) => `${item.name}:${item.reason}`).sort(),
    [
      'alpha-credentials.env:sensitive-filename',
      'credentials.env:sensitive-content',
      'v4-database-url:sensitive-filename',
      'v4-database-url.env:sensitive-filename',
    ].sort()
  )
  for (const blocked of ['v4-database-url.env', 'alpha-credentials.env', 'credentials.env', 'v4-database-url']) {
    assert.equal(
      fs.existsSync(path.join(worktree, 'dev/env-overrides/local', blocked)),
      false,
      blocked
    )
  }
})

test('removes pre-existing escaping symlinks in the override target directory', (t) => {
  const root = tempDir(t)
  const homeDir = path.join(root, 'home')
  const worktree = path.join(root, 'worktree')
  const outside = path.join(root, 'outside.env')
  writeFile(outside, 'OUTSIDE=1\n')
  writeFile(
    path.join(homeDir, '.config/podverse/local-env-overrides/api.env'),
    'DB_HOST=localhost\n'
  )
  const destDir = path.join(worktree, 'dev/env-overrides/local')
  fs.mkdirSync(destDir, { recursive: true })
  fs.symlinkSync(outside, path.join(destDir, 'stale.env'))

  const result = materializeWorktreeEnv({ worktreePath: worktree, repo: 'podverse', homeDir })
  assert.deepEqual(result.written, ['api.env'])
  assert.deepEqual(result.removedEscapingSymlinks, ['stale.env'])
  assert.equal(fs.existsSync(path.join(destDir, 'stale.env')), false)
})

test('refuses a destination directory symlink escaping the worktree', (t) => {
  const root = tempDir(t)
  const homeDir = path.join(root, 'home')
  const worktree = path.join(root, 'worktree')
  const outsideDir = path.join(root, 'outside')
  writeFile(
    path.join(homeDir, '.config/podverse/local-env-overrides/api.env'),
    'DB_HOST=localhost\n'
  )
  fs.mkdirSync(outsideDir, { recursive: true })
  fs.mkdirSync(path.join(worktree, 'dev/env-overrides'), { recursive: true })
  fs.symlinkSync(outsideDir, path.join(worktree, 'dev/env-overrides/local'))

  assert.throws(
    () => materializeWorktreeEnv({ worktreePath: worktree, repo: 'podverse', homeDir }),
    /symlink escaping the worktree/
  )
  assert.equal(fs.existsSync(path.join(outsideDir, 'api.env')), false)
})

test('container slot mode keeps browser URLs on localhost slot ports and backing services on DNS', () => {
  const profile = getSandboxProfile('podverse')
  const slotEnv = {
    API_PORT: '13200',
    WEB_SIDECAR_PORT: '13201',
    WEB_PORT: '13202',
    MANAGEMENT_API_PORT: '13210',
    MANAGEMENT_WEB_SIDECAR_PORT: '13211',
    MANAGEMENT_WEB_PORT: '13212',
    MCP_HTTP_PORT: '13220',
    TEST_ASSETS_PORT: '13260',
    E2E_WEB_API_PORT: '13230',
    E2E_WEB_SIDECAR_PORT: '13231',
    E2E_WEB_PORT: '13232',
    E2E_MANAGEMENT_API_PORT: '13240',
    E2E_MANAGEMENT_SIDECAR_PORT: '13241',
    E2E_MANAGEMENT_WEB_PORT: '13242',
    E2E_MOBILE_API_PORT: '13250',
    VITEST_API_PORT: '13270',
    VITEST_MANAGEMENT_API_PORT: '13271',
  }
  const input = [
    'DB_HOST=localhost',
    'DB_PORT=5432',
    'KEYVALDB_HOST=localhost',
    'MESSAGE_QUEUE_PORT=5684',
    'API_PUBLIC_BASE_URL=http://localhost:3000',
    'API_ALLOWED_CORS_ORIGINS=http://localhost:3002',
    'COOKIE_DOMAIN=localhost',
    'RUNTIME_CONFIG_URL=http://localhost:3001',
    'API_SERVER_BASE_URL=http://podverse_local_api:3000',
    'RUNTIME_CONFIG_URL_DOCKER=http://podverse_local_web_runtime_config:3001',
    'NEXT_PUBLIC_API_PORT=3000',
    'NEXT_PUBLIC_SSR_API_PORT=3001',
    'MCP_HTTP_PORT=3010',
    'MCP_API_BASE_URL=http://localhost:3000/api/v2',
    'TEST_ASSETS_URL=http://localhost:2111/themes',
    'NEXT_PUBLIC_CUSTOM_THEMES_URL=http://localhost:2111/themes/theme.json',
    'ORG_DEV_ENV_DIRECTORY_URL=http://localhost:4300/api/1.0',
  ].join('\n')

  const out = rewriteHostsForContainer(input, profile, { slotEnv })
  assert.match(out, /^DB_HOST=podverse_local_db$/m)
  assert.match(out, /^MESSAGE_QUEUE_PORT=5672$/m)
  assert.match(out, /^API_PUBLIC_BASE_URL=http:\/\/localhost:13200$/m)
  assert.match(out, /^API_ALLOWED_CORS_ORIGINS=http:\/\/localhost:13202$/m)
  assert.match(out, /^COOKIE_DOMAIN=localhost$/m)
  assert.match(out, /^RUNTIME_CONFIG_URL=http:\/\/localhost:13201$/m)
  assert.match(out, /^API_SERVER_BASE_URL=http:\/\/localhost:13200$/m)
  assert.match(out, /^RUNTIME_CONFIG_URL_DOCKER=http:\/\/localhost:13201$/m)
  assert.match(out, /^NEXT_PUBLIC_API_PORT=13200$/m)
  assert.match(out, /^NEXT_PUBLIC_SSR_API_PORT=13201$/m)
  assert.match(out, /^MCP_HTTP_PORT=13220$/m)
  assert.match(out, /^MCP_API_BASE_URL=http:\/\/localhost:13200\/api\/v2$/m)
  assert.match(out, /^TEST_ASSETS_URL=http:\/\/localhost:13260\/themes$/m)
  assert.match(out, /^NEXT_PUBLIC_CUSTOM_THEMES_URL=http:\/\/localhost:13260\/themes\/theme\.json$/m)
  assert.match(out, /^ORG_DEV_ENV_DIRECTORY_URL=http:\/\/localhost:4300\/api\/1\.0$/m)
  assert.doesNotMatch(out, /podverse_local_(api|web_runtime_config):/)
})

test('metaboost slot mode maps Storybook and API cookie/URL values to localhost slot origins', () => {
  const profile = getSandboxProfile('metaboost')
  const slotEnv = {
    API_PORT: '14100',
    WEB_SIDECAR_PORT: '14101',
    WEB_PORT: '14102',
    MANAGEMENT_API_PORT: '14110',
    MANAGEMENT_WEB_SIDECAR_PORT: '14111',
    MANAGEMENT_WEB_PORT: '14112',
    STORYBOOK_PORT: '14180',
  }
  const input = [
    'DB_HOST=localhost',
    'DB_PORT=5532',
    'KEYVALDB_HOST=localhost',
    'KEYVALDB_PORT=6479',
    'API_COOKIE_DOMAIN="localhost"',
    'API_PUBLIC_BASE_URL=http://localhost:4000',
    'API_CORS_ORIGINS=http://localhost:4002',
    'RUNTIME_CONFIG_URL=http://metaboost_local_web_sidecar:4001',
    'API_SERVER_BASE_URL=http://metaboost_local_api:4000',
    'STORYBOOK_PORT=6006',
    'STORYBOOK_URL=http://localhost:6006',
  ].join('\n')

  const out = rewriteHostsForContainer(input, profile, { slotEnv })
  assert.match(out, /^DB_HOST=metaboost_local_postgres$/m)
  assert.match(out, /^DB_PORT=5432$/m)
  assert.match(out, /^KEYVALDB_PORT=6379$/m)
  assert.match(out, /^API_COOKIE_DOMAIN="localhost"$/m)
  assert.match(out, /^API_PUBLIC_BASE_URL=http:\/\/localhost:14100$/m)
  assert.match(out, /^API_CORS_ORIGINS=http:\/\/localhost:14102$/m)
  assert.match(out, /^RUNTIME_CONFIG_URL=http:\/\/localhost:14101$/m)
  assert.match(out, /^API_SERVER_BASE_URL=http:\/\/localhost:14100$/m)
  assert.match(out, /^STORYBOOK_PORT=14180$/m)
  assert.match(out, /^STORYBOOK_URL=http:\/\/localhost:14180$/m)
})
