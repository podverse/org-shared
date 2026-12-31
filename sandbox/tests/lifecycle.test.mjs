import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  createBrokerHandlers,
  parseCliArgs,
  resolveUpLifecycleMetadata,
} from '../bin/org-sandbox.mjs'
import {
  LIFECYCLE_LOG_FILENAME,
  appendLifecycleLog,
  loadSessionState,
  loadStoppedSessionState,
  resolveLifecycleMetadata,
  saveSessionState,
  saveStoppedSessionState,
  touchSessionState,
} from '../src/session-store.mjs'

function makeTempStateEnv() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-lifecycle-'))
  const stateDir = path.join(temp, 'sandbox-state')
  const env = { ...process.env, ORG_SANDBOX_STATE_DIR: stateDir }
  return {
    temp,
    stateDir,
    env,
    cleanup: () => fs.rmSync(temp, { recursive: true, force: true }),
  }
}

function writeRawState(stateDir, state) {
  fs.mkdirSync(stateDir, { recursive: true })
  fs.writeFileSync(
    path.join(stateDir, `${state.id}.json`),
    `${JSON.stringify(state, null, 2)}\n`,
    { mode: 0o600 }
  )
}

test('parseCliArgs parses up --purpose and --keep with safe truncation', () => {
  const plain = parseCliArgs(['up', '--repo', 'podverse', '--worktree', '/tmp/wt'])
  assert.equal(plain.keep, undefined)
  assert.equal(plain.purpose, undefined)

  const keep = parseCliArgs([
    'up',
    '--repo',
    'podverse',
    '--worktree',
    '/tmp/wt',
    '--keep',
    '--purpose',
    '  verify\nbuild  ',
  ])
  assert.equal(keep.keep, true)
  assert.equal(keep.purpose, 'verify build')

  const longPurpose = 'x'.repeat(260)
  const truncated = parseCliArgs([
    'up',
    '--repo',
    'podverse',
    '--worktree',
    '/tmp/wt',
    '--purpose',
    longPurpose,
  ])
  assert.equal(truncated.purpose.length, 200)
})

test('resolveUpLifecycleMetadata derives defaults for spawn, up, keep, dev, overseer, and serve', () => {
  assert.deepEqual(resolveUpLifecycleMetadata({}), {
    origin: 'up',
    purpose: null,
    cleanupPolicy: 'ephemeral',
  })
  assert.deepEqual(resolveUpLifecycleMetadata({ keep: true }), {
    origin: 'up',
    purpose: null,
    cleanupPolicy: 'manual',
  })
  assert.deepEqual(resolveUpLifecycleMetadata({ keep: true, servePort: 4097 }), {
    origin: 'serve',
    purpose: null,
    cleanupPolicy: 'manual',
  })
  assert.deepEqual(resolveUpLifecycleMetadata({ servePort: 4097 }), {
    origin: 'serve',
    purpose: null,
    cleanupPolicy: 'session',
  })
  assert.deepEqual(resolveUpLifecycleMetadata({}, { origin: 'spawn' }), {
    origin: 'spawn',
    purpose: null,
    cleanupPolicy: 'session',
  })
  assert.deepEqual(resolveUpLifecycleMetadata({}, { devVolumes: true }), {
    origin: 'dev',
    purpose: null,
    cleanupPolicy: 'manual',
  })
  assert.deepEqual(resolveUpLifecycleMetadata({ brokerPort: 48210 }), {
    origin: 'overseer',
    purpose: null,
    cleanupPolicy: 'never',
  })
  assert.deepEqual(resolveUpLifecycleMetadata({ purpose: 'y'.repeat(250) }), {
    origin: 'up',
    purpose: 'y'.repeat(200),
    cleanupPolicy: 'ephemeral',
  })
})

test('resolveLifecycleMetadata derives legacy fallback fields', () => {
  const createdAt = '2026-01-01T00:00:00.000Z'
  const updatedAt = '2026-01-02T00:00:00.000Z'
  assert.deepEqual(
    resolveLifecycleMetadata({ brokerPort: 48210, createdAt, updatedAt }),
    {
      origin: 'overseer',
      purpose: null,
      cleanupPolicy: 'never',
      createdAt,
      lastActivityAt: updatedAt,
      updatedAt,
      devRunning: false,
    }
  )
  assert.deepEqual(
    resolveLifecycleMetadata({ dev: { running: true }, createdAt }),
    {
      origin: 'dev',
      purpose: null,
      cleanupPolicy: 'manual',
      createdAt,
      lastActivityAt: createdAt,
      updatedAt: createdAt,
      devRunning: true,
    }
  )
  assert.equal(resolveLifecycleMetadata({ servePort: 4097 }).cleanupPolicy, 'session')
  assert.equal(resolveLifecycleMetadata({ servePort: 4097 }).origin, 'serve')
  assert.equal(resolveLifecycleMetadata({}).origin, 'up')
  assert.equal(resolveLifecycleMetadata({}).cleanupPolicy, 'ephemeral')
  assert.equal(resolveLifecycleMetadata({}).lastActivityAt, null)
})

test('session state preserves lifecycle metadata and touchSessionState refreshes lastActivityAt', () => {
  const { env, cleanup } = makeTempStateEnv()
  try {
    const createdAt = '2026-12-30T00:00:00.000Z'
    const firstActivity = '2026-12-30T01:00:00.000Z'
    const saved = saveSessionState(
      {
        id: 'org-shared-s1-abc',
        repo: 'org-shared',
        slot: 1,
        branch: 'feat/demo',
        worktreePath: '/tmp/worktrees/org-shared_feat_demo',
        origin: 'up',
        purpose: 'verify demo',
        cleanupPolicy: 'ephemeral',
        createdAt,
        lastActivityAt: firstActivity,
      },
      env
    )
    const loaded = loadSessionState('org-shared-s1-abc', env)
    assert.equal(loaded.origin, 'up')
    assert.equal(loaded.purpose, 'verify demo')
    assert.equal(loaded.cleanupPolicy, 'ephemeral')
    assert.equal(loaded.createdAt, createdAt)
    assert.equal(loaded.lastActivityAt, firstActivity)
    assert.equal(saved.updatedAt, loaded.updatedAt)

    const touchedAt = new Date('2026-12-30T02:00:00.000Z')
    const touched = touchSessionState(loaded, env, touchedAt)
    assert.equal(touched.lastActivityAt, touchedAt.toISOString())
    assert.equal(touched.createdAt, createdAt)
    assert.equal(touched.origin, 'up')
    assert.equal(touched.purpose, 'verify demo')
    assert.equal(touched.cleanupPolicy, 'ephemeral')
    assert.equal(loadSessionState('org-shared-s1-abc', env).lastActivityAt, touchedAt.toISOString())

    const resaved = saveSessionState(
      { ...touched, nodeModulesInstalledAt: '2026-12-30T03:00:00.000Z' },
      env
    )
    assert.equal(resaved.lastActivityAt, touchedAt.toISOString())
  } finally {
    cleanup()
  }
})

test('saveStoppedSessionState preserves origin, purpose, and cleanupPolicy on stop', () => {
  const { env, cleanup } = makeTempStateEnv()
  try {
    const stopped = saveStoppedSessionState(
      {
        id: 'org-shared-s2-manual',
        repo: 'org-shared',
        slot: 2,
        branch: 'feat/keep-me',
        worktreePath: '/tmp/worktrees/org-shared_feat_keep_me',
        containerName: 'org-sandbox-org-shared-s2-manual',
        origin: 'up',
        purpose: 'keep for review',
        cleanupPolicy: 'manual',
        createdAt: '2026-12-30T00:00:00.000Z',
        lastActivityAt: '2026-12-30T01:00:00.000Z',
      },
      env
    )
    assert.equal(stopped.origin, 'up')
    assert.equal(stopped.purpose, 'keep for review')
    assert.equal(stopped.cleanupPolicy, 'manual')
    assert.match(stopped.stoppedAt, /^\d{4}-\d{2}-\d{2}T/)
    assert.equal(loadStoppedSessionState('org-shared-s2-manual', env).origin, 'up')
    assert.equal(loadStoppedSessionState('org-shared-s2-manual', env).purpose, 'keep for review')
    assert.equal(
      loadStoppedSessionState('org-shared-s2-manual', env).cleanupPolicy,
      'manual'
    )

    const neverStopped = saveStoppedSessionState(
      {
        id: 'org-shared-s0-overseer',
        repo: 'org-shared',
        slot: 0,
        branch: 'main',
        worktreePath: '/tmp/org-shared',
        brokerPort: 48210,
        origin: 'overseer',
        purpose: 'coordinate',
        cleanupPolicy: 'never',
      },
      env
    )
    assert.equal(neverStopped.origin, 'overseer')
    assert.equal(neverStopped.purpose, 'coordinate')
    assert.equal(neverStopped.cleanupPolicy, 'never')
  } finally {
    cleanup()
  }
})

test('appendLifecycleLog writes sanitized 0600 JSONL lifecycle entries without secrets', () => {
  const { stateDir, env, cleanup } = makeTempStateEnv()
  try {
    const state = {
      id: 'podverse-s2-def456',
      repo: 'podverse',
      slot: 2,
      branch: 'feat/lifecycle',
      worktreePath: '/tmp/worktrees/podverse_feat_lifecycle',
      origin: 'up',
      purpose: 'verify\nlifecycle',
      cleanupPolicy: 'ephemeral',
      createdAt: '2026-12-30T00:00:00.000Z',
      updatedAt: '2026-12-30T01:00:00.000Z',
      env: { GITHUB_TOKEN: 'ghs_supersecretvalue123' },
      secrets: { OPENBAO_TOKEN: 'hvs.supersecretvalue456' },
    }
    assert.equal(appendLifecycleLog('created', state, { env }), true)
    assert.equal(appendLifecycleLog('stopped', state, { env }), true)
    assert.equal(
      appendLifecycleLog('cleanup_refused', state, {
        env,
        reason: 'failed with ghs_supersecretvalue123\nnext line',
      }),
      true
    )
    assert.equal(appendLifecycleLog('cleaned', state, { env }), true)

    const file = path.join(stateDir, LIFECYCLE_LOG_FILENAME)
    assert.equal(fs.statSync(file).mode & 0o777, 0o600)
    const raw = fs.readFileSync(file, 'utf8')
    assert.equal(raw.includes('ghs_'), false)
    assert.equal(raw.includes('hvs.'), false)
    assert.equal(raw.includes('supersecretvalue'), false)

    const entries = raw
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    assert.deepEqual(
      entries.map((entry) => entry.event),
      ['created', 'stopped', 'cleanup_refused', 'cleaned']
    )
    for (const entry of entries) {
      assert.ok(entry.timestamp)
      assert.equal(entry.id, state.id)
      assert.equal(entry.repo, 'podverse')
      assert.equal(entry.branch, 'feat/lifecycle')
      assert.equal(entry.slot, 2)
      assert.equal(entry.worktreePath, state.worktreePath)
      assert.equal(entry.origin, 'up')
      assert.equal(entry.purpose, 'verify lifecycle')
      assert.equal(entry.cleanupPolicy, 'ephemeral')
    }
    assert.match(entries[2].reason, /\[redacted\]/)
  } finally {
    cleanup()
  }
})

test('broker list and summary expose lifecycle fields with legacy fallbacks and no-port summaries', async () => {
  const { stateDir, env, cleanup } = makeTempStateEnv()
  try {
    const createdAt = '2026-01-01T00:00:00.000Z'
    const updatedAt = '2026-01-02T00:00:00.000Z'
    const legacyStates = [
      {
        id: 'legacy-overseer-1',
        containerName: 'c-overseer',
        repo: 'org-shared',
        slot: 0,
        branch: 'main',
        worktreePath: '/tmp/wt-overseer',
        brokerPort: 48210,
        servePort: null,
        dev: null,
        createdAt,
        updatedAt,
      },
      {
        id: 'legacy-dev-1',
        containerName: 'c-dev',
        repo: 'podverse',
        slot: 1,
        branch: 'feat/dev',
        worktreePath: '/tmp/wt-dev',
        brokerPort: null,
        servePort: null,
        dev: { running: true, profile: 'all' },
        createdAt,
      },
      {
        id: 'legacy-serve-1',
        containerName: 'c-serve',
        repo: 'podverse',
        slot: 2,
        branch: 'feat/serve',
        worktreePath: '/tmp/wt-serve',
        brokerPort: null,
        servePort: 4097,
        dev: null,
        createdAt,
        updatedAt,
      },
      {
        id: 'legacy-up-1',
        containerName: 'c-up',
        repo: 'metaboost',
        slot: 3,
        branch: 'feat/up',
        worktreePath: '/tmp/wt-up',
        brokerPort: null,
        servePort: null,
        dev: null,
        createdAt,
        updatedAt,
      },
      {
        id: 'spawn-1',
        containerName: 'c-spawn',
        repo: 'podverse',
        slot: 4,
        branch: 'feat/spawn',
        worktreePath: '/tmp/wt-spawn',
        brokerPort: null,
        servePort: 4098,
        dev: null,
        origin: 'spawn',
        purpose: 'implement feature',
        cleanupPolicy: 'session',
        createdAt,
        updatedAt,
        lastActivityAt: '2026-01-03T00:00:00.000Z',
      },
    ]
    for (const state of legacyStates) writeRawState(stateDir, state)

    const handlers = createBrokerHandlers({
      env,
      isContainerRunning: () => false,
      spawnImpl: async () => {
        throw new Error('spawn should not be called')
      },
    })
    const { sandboxes } = await handlers.listSandboxes()
    const byId = Object.fromEntries(sandboxes.map((sandbox) => [sandbox.id, sandbox]))

    assert.equal(byId['legacy-overseer-1'].origin, 'overseer')
    assert.equal(byId['legacy-overseer-1'].cleanupPolicy, 'never')
    assert.equal(byId['legacy-overseer-1'].purpose, null)
    assert.equal(byId['legacy-overseer-1'].createdAt, createdAt)
    assert.equal(byId['legacy-overseer-1'].lastActivityAt, updatedAt)
    assert.equal(byId['legacy-overseer-1'].updatedAt, updatedAt)
    assert.equal(byId['legacy-overseer-1'].devRunning, false)

    assert.equal(byId['legacy-dev-1'].origin, 'dev')
    assert.equal(byId['legacy-dev-1'].cleanupPolicy, 'manual')
    assert.equal(byId['legacy-dev-1'].lastActivityAt, createdAt)
    assert.equal(byId['legacy-dev-1'].devRunning, true)

    assert.equal(byId['legacy-serve-1'].origin, 'serve')
    assert.equal(byId['legacy-serve-1'].cleanupPolicy, 'session')
    assert.equal(byId['legacy-up-1'].origin, 'up')
    assert.equal(byId['legacy-up-1'].cleanupPolicy, 'ephemeral')

    assert.equal(byId['spawn-1'].origin, 'spawn')
    assert.equal(byId['spawn-1'].purpose, 'implement feature')
    assert.equal(byId['spawn-1'].cleanupPolicy, 'session')
    assert.equal(byId['spawn-1'].lastActivityAt, '2026-01-03T00:00:00.000Z')

    const summary = await handlers.getSandboxSummary('legacy-up-1')
    assert.equal(summary.id, 'legacy-up-1')
    assert.equal(summary.origin, 'up')
    assert.equal(summary.purpose, null)
    assert.equal(summary.cleanupPolicy, 'ephemeral')
    assert.equal(summary.createdAt, createdAt)
    assert.equal(summary.lastActivityAt, updatedAt)
    assert.equal(summary.updatedAt, updatedAt)
    assert.equal(summary.devRunning, false)
    assert.equal(summary.serveUrl, null)
    assert.equal(summary.sessionCount, 0)
    assert.equal(summary.archivedCount, 0)
    assert.equal(summary.latestSession, null)
    assert.equal(summary.latestArchivedSession, null)

    const spawnSummary = await handlers.getSandboxSummary('spawn-1')
    assert.equal(spawnSummary.origin, 'spawn')
    assert.equal(spawnSummary.purpose, 'implement feature')
    assert.equal(spawnSummary.cleanupPolicy, 'session')
  } finally {
    cleanup()
  }
})
