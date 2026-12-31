import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createBrokerServer, generateBrokerToken } from '../src/broker.mjs'
import {
  containerNameForSession,
  makeSessionId,
} from '../src/container-plan.mjs'
import { createBrokerHandlers } from '../bin/org-sandbox.mjs'
import {
  loadSessionState,
  loadStoppedSessionState,
  saveSessionState,
  saveStoppedSessionState,
} from '../src/session-store.mjs'
import {
  acquireSlot,
  listSlotStatus,
} from '../../worktree-env/src/slots.mjs'

function runGit(cwd, args) {
  const env = { ...process.env }
  delete env.GIT_DIR
  delete env.GIT_COMMON_DIR
  delete env.GIT_WORK_TREE
  env.GIT_CONFIG_NOSYSTEM = '1'
  env.GIT_TERMINAL_PROMPT = '0'
  const result = spawnSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    env,
  })
  assert.equal(result.status, 0, result.stderr || result.stdout)
  return String(result.stdout || '').trim()
}

async function withTempStateEnvAsync(fn) {
  const keys = ['WORKTREE_STATE_DIR', 'ORG_SANDBOX_STATE_DIR', 'WORKTREE_MAX_SLOTS']
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-broker-cleanup-'))
  const stateDir = path.join(temp, 'worktree-state')
  const sandboxStateDir = path.join(temp, 'sandbox-state')
  process.env.WORKTREE_STATE_DIR = stateDir
  process.env.ORG_SANDBOX_STATE_DIR = sandboxStateDir
  delete process.env.WORKTREE_MAX_SLOTS
  try {
    return await fn({ temp, stateDir, sandboxStateDir })
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else process.env[key] = previous[key]
    }
    fs.rmSync(temp, { recursive: true, force: true })
  }
}

function createLinkedWorktree({
  temp,
  branch = 'feat/merged',
  unmerged = false,
  originBranch = false,
  dirty = false,
  worktreeName = 'repo_merged_worktree',
} = {}) {
  const primary = path.join(temp, 'repo')
  fs.mkdirSync(primary, { recursive: true })
  runGit(primary, ['init', '-b', 'main'])
  runGit(primary, ['config', 'user.name', 'Broker Test'])
  runGit(primary, ['config', 'user.email', 'broker-test@example.invalid'])
  fs.writeFileSync(path.join(primary, 'README.md'), 'initial\n')
  runGit(primary, ['add', 'README.md'])
  runGit(primary, ['commit', '-m', 'initial'])
  runGit(primary, ['update-ref', 'refs/remotes/origin/main', 'main'])

  const worktree = path.join(temp, worktreeName)
  runGit(primary, ['worktree', 'add', '-b', branch, worktree, 'main'])
  if (unmerged || originBranch) {
    fs.writeFileSync(path.join(worktree, 'change.txt'), originBranch ? 'on origin\n' : 'not merged\n')
    runGit(worktree, ['add', 'change.txt'])
    runGit(worktree, ['commit', '-m', originBranch ? 'origin branch change' : 'unmerged change'])
  }
  if (dirty) {
    fs.writeFileSync(path.join(worktree, 'dirty.txt'), 'uncommitted\n')
  }
  if (originBranch) {
    runGit(primary, ['update-ref', `refs/remotes/origin/${branch}`, branch])
  }
  return {
    primary: fs.realpathSync(primary),
    worktree: fs.realpathSync(worktree),
  }
}

function baseEnv({ stateDir, sandboxStateDir, maxSlots }) {
  return {
    ...process.env,
    WORKTREE_STATE_DIR: stateDir,
    ORG_SANDBOX_STATE_DIR: sandboxStateDir,
    ...(maxSlots ? { WORKTREE_MAX_SLOTS: String(maxSlots) } : {}),
  }
}

async function startBroker(handlers) {
  const token = generateBrokerToken()
  const server = createBrokerServer({ token, ...handlers })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    headers: { authorization: `Bearer ${token}` },
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

test('broker /down followed by /cleanup removes a stopped clean merged linked worktree', async () => {
  await withTempStateEnvAsync(async ({ temp, stateDir, sandboxStateDir }) => {
    const { worktree } = createLinkedWorktree({ temp })
    const env = baseEnv({ stateDir, sandboxStateDir })
    const acquired = acquireSlot({
      cwd: worktree,
      repoName: 'org-shared',
      isPrimary: false,
      branch: 'feat/merged',
      env,
    })
    const sessionId = makeSessionId({
      repo: 'org-shared',
      slot: acquired.slot,
      worktreePath: worktree,
    })
    saveSessionState(
      {
        version: 1,
        id: sessionId,
        containerName: containerNameForSession(sessionId),
        repo: 'org-shared',
        slot: acquired.slot,
        branch: 'feat/merged',
        worktreePath: worktree,
        servePort: null,
        brokerPort: null,
      },
      env
    )

    const handlers = createBrokerHandlers({
      env,
      isContainerRunning: () => false,
      spawnImpl: async () => {
        throw new Error('spawn should not be called during cleanup')
      },
    })
    const broker = await startBroker(handlers)
    try {
      const down = await fetch(`${broker.baseUrl}/sandboxes/${sessionId}/down`, {
        method: 'POST',
        headers: broker.headers,
      })
      assert.equal(down.status, 200)
      assert.equal(loadSessionState(sessionId, env), null)
      assert.equal(loadStoppedSessionState(sessionId, env).worktreePath, worktree)
      assert.equal(fs.existsSync(worktree), true)

      const cleanup = await fetch(`${broker.baseUrl}/sandboxes/${sessionId}/cleanup`, {
        method: 'POST',
        headers: broker.headers,
      })
      assert.equal(cleanup.status, 200)
      const body = await cleanup.json()
      assert.equal(body.cleaned, true)
      assert.equal(body.id, sessionId)
      assert.equal(body.worktreePath, worktree)
      assert.equal(fs.existsSync(worktree), false)
      assert.equal(loadStoppedSessionState(sessionId, env), null)
      assert.deepEqual(
        Object.keys(listSlotStatus({ repoName: 'org-shared', env }).repos['org-shared'] || {}),
        []
      )
      const lifecycleEvents = fs
        .readFileSync(path.join(sandboxStateDir, 'lifecycle.log'), 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
      assert.deepEqual(
        lifecycleEvents.map((entry) => entry.event),
        ['stopped', 'cleaned']
      )
      assert.equal(lifecycleEvents[0].origin, 'up')
      assert.equal(lifecycleEvents[0].cleanupPolicy, 'ephemeral')
    } finally {
      await broker.close()
    }
  })
})

test('broker /down followed by /cleanup removes a clean worktree pushed to an origin branch', async () => {
  await withTempStateEnvAsync(async ({ temp, stateDir, sandboxStateDir }) => {
    const branch = 'feat/remote-only'
    const { worktree } = createLinkedWorktree({ temp, branch, originBranch: true })
    const env = baseEnv({ stateDir, sandboxStateDir })
    const acquired = acquireSlot({
      cwd: worktree,
      repoName: 'org-shared',
      isPrimary: false,
      branch,
      env,
    })
    const sessionId = makeSessionId({
      repo: 'org-shared',
      slot: acquired.slot,
      worktreePath: worktree,
    })
    saveSessionState(
      {
        version: 1,
        id: sessionId,
        containerName: containerNameForSession(sessionId),
        repo: 'org-shared',
        slot: acquired.slot,
        branch,
        worktreePath: worktree,
        servePort: null,
        brokerPort: null,
      },
      env
    )

    const handlers = createBrokerHandlers({
      env,
      isContainerRunning: () => false,
      spawnImpl: async () => {
        throw new Error('spawn should not be called during cleanup')
      },
    })
    const broker = await startBroker(handlers)
    try {
      const down = await fetch(`${broker.baseUrl}/sandboxes/${sessionId}/down`, {
        method: 'POST',
        headers: broker.headers,
      })
      assert.equal(down.status, 200)

      const cleanup = await fetch(`${broker.baseUrl}/sandboxes/${sessionId}/cleanup`, {
        method: 'POST',
        headers: broker.headers,
      })
      assert.equal(cleanup.status, 200)
      const body = await cleanup.json()
      assert.equal(body.cleaned, true)
      assert.equal(body.id, sessionId)
      assert.equal(body.worktreePath, worktree)
      assert.equal(fs.existsSync(worktree), false)
      assert.equal(loadStoppedSessionState(sessionId, env), null)
      assert.deepEqual(
        Object.keys(listSlotStatus({ repoName: 'org-shared', env }).repos['org-shared'] || {}),
        []
      )
    } finally {
      await broker.close()
    }
  })
})

test('broker /cleanup after /down still returns 409 for a worktree with an unpushed local commit', async () => {
  await withTempStateEnvAsync(async ({ temp, stateDir, sandboxStateDir }) => {
    const { worktree } = createLinkedWorktree({ temp, unmerged: true })
    const env = baseEnv({ stateDir, sandboxStateDir })
    const acquired = acquireSlot({
      cwd: worktree,
      repoName: 'org-shared',
      isPrimary: false,
      branch: 'feat/merged',
      env,
    })
    const sessionId = makeSessionId({
      repo: 'org-shared',
      slot: acquired.slot,
      worktreePath: worktree,
    })
    saveSessionState(
      {
        version: 1,
        id: sessionId,
        containerName: containerNameForSession(sessionId),
        repo: 'org-shared',
        slot: acquired.slot,
        branch: 'feat/merged',
        worktreePath: worktree,
        servePort: null,
        brokerPort: null,
      },
      env
    )

    const handlers = createBrokerHandlers({
      env,
      isContainerRunning: () => false,
      spawnImpl: async () => {
        throw new Error('spawn should not be called during cleanup')
      },
    })
    const broker = await startBroker(handlers)
    try {
      const down = await fetch(`${broker.baseUrl}/sandboxes/${sessionId}/down`, {
        method: 'POST',
        headers: broker.headers,
      })
      assert.equal(down.status, 200)

      const cleanup = await fetch(`${broker.baseUrl}/sandboxes/${sessionId}/cleanup`, {
        method: 'POST',
        headers: broker.headers,
      })
      assert.equal(cleanup.status, 409)
      assert.match((await cleanup.json()).error, /unpushed/i)
      assert.equal(fs.existsSync(worktree), true)
      assert.notEqual(loadStoppedSessionState(sessionId, env), null)
    } finally {
      await broker.close()
    }
  })
})

test('broker /cleanup returns 409 with repair guidance for a broken .git gitfile', async () => {
  await withTempStateEnvAsync(async ({ temp, stateDir, sandboxStateDir }) => {
    const { worktree } = createLinkedWorktree({ temp })
    const env = baseEnv({ stateDir, sandboxStateDir })
    const acquired = acquireSlot({
      cwd: worktree,
      repoName: 'org-shared',
      isPrimary: false,
      branch: 'feat/merged',
      env,
    })
    const sessionId = makeSessionId({
      repo: 'org-shared',
      slot: acquired.slot,
      worktreePath: worktree,
    })
    saveSessionState(
      {
        version: 1,
        id: sessionId,
        containerName: containerNameForSession(sessionId),
        repo: 'org-shared',
        slot: acquired.slot,
        branch: 'feat/merged',
        worktreePath: worktree,
        servePort: null,
        brokerPort: null,
      },
      env
    )

    const handlers = createBrokerHandlers({
      env,
      isContainerRunning: () => false,
      spawnImpl: async () => {
        throw new Error('spawn should not be called during cleanup')
      },
    })
    const broker = await startBroker(handlers)
    try {
      const down = await fetch(`${broker.baseUrl}/sandboxes/${sessionId}/down`, {
        method: 'POST',
        headers: broker.headers,
      })
      assert.equal(down.status, 200)

      fs.writeFileSync(
        path.join(worktree, '.git'),
        `gitdir: ${path.join(temp, 'missing-gitdir')}\n`
      )

      const cleanup = await fetch(`${broker.baseUrl}/sandboxes/${sessionId}/cleanup`, {
        method: 'POST',
        headers: broker.headers,
      })
      assert.equal(cleanup.status, 409)
      const body = await cleanup.json()
      assert.match(body.error, /Broken \.git gitfile/)
      assert.match(body.error, /git worktree prune/)
      assert.match(body.error, /rm -rf/)
      assert.equal(fs.existsSync(worktree), true)
      assert.notEqual(loadStoppedSessionState(sessionId, env), null)
      assert.notEqual(listSlotStatus({ repoName: 'org-shared', env }).repos['org-shared'], undefined)
      const lifecycleEvents = fs
        .readFileSync(path.join(sandboxStateDir, 'lifecycle.log'), 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
      assert.equal(lifecycleEvents.at(-1).event, 'cleanup_refused')
      assert.equal(lifecycleEvents.at(-1).reason.includes('Broken .git gitfile'), true)
    } finally {
      await broker.close()
    }
  })
})

test('broker spawnSandbox auto-reclaims a stopped merged worktree from the slot registry when slots are full', async () => {
  await withTempStateEnvAsync(async ({ temp, stateDir, sandboxStateDir }) => {
    const { worktree } = createLinkedWorktree({ temp })
    const env = baseEnv({ stateDir, sandboxStateDir, maxSlots: 1 })
    const acquired = acquireSlot({
      cwd: worktree,
      repoName: 'org-shared',
      isPrimary: false,
      branch: 'feat/merged',
      env,
    })
    assert.equal(acquired.slot, 1)
    assert.equal(loadSessionState(makeSessionId({
      repo: 'org-shared',
      slot: acquired.slot,
      worktreePath: worktree,
    }), env), null)

    let spawned = null
    const handlers = createBrokerHandlers({
      env,
      isContainerRunning: () => false,
      spawnImpl: async (req, opts) => {
        spawned = { req, opts }
        return { sessionId: 'org-shared-s1-new' }
      },
    })
    const broker = await startBroker(handlers)
    try {
      const spawn = await fetch(`${broker.baseUrl}/sandboxes/spawn`, {
        method: 'POST',
        headers: {
          ...broker.headers,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ repo: 'org-shared', branch: 'feat/next' }),
      })
      assert.equal(spawn.status, 201)
      assert.equal(fs.existsSync(worktree), false)
      assert.deepEqual(
        Object.keys(listSlotStatus({ repoName: 'org-shared', env }).repos['org-shared'] || {}),
        []
      )
      assert.ok(spawned)
      assert.equal(spawned.req.repo, 'org-shared')
      assert.equal(spawned.req.branch, 'feat/next')
      assert.equal(spawned.opts.autoAllocateServePort, true)
    } finally {
      await broker.close()
    }
  })
})


test('broker GET /sandboxes lists stoppedWorktrees from slot registry and stopped metadata', async () => {
  await withTempStateEnvAsync(async ({ temp, stateDir, sandboxStateDir }) => {
    const branchRoot = (name) => {
      const dir = path.join(temp, name)
      fs.mkdirSync(dir, { recursive: true })
      return dir
    }
    const slotOnly = createLinkedWorktree({
      temp: branchRoot('slot-only'),
      worktreeName: 'repo_slot_only',
    })
    const stoppedMeta = createLinkedWorktree({
      temp: branchRoot('stopped-meta'),
      branch: 'feat/stopped-meta',
      worktreeName: 'repo_stopped_meta',
    })
    const runningTree = createLinkedWorktree({
      temp: branchRoot('running'),
      branch: 'feat/running',
      worktreeName: 'repo_running',
    })
    const activeTree = createLinkedWorktree({
      temp: branchRoot('active'),
      branch: 'feat/active',
      worktreeName: 'repo_active',
    })
    const env = baseEnv({ stateDir, sandboxStateDir })
    const acquire = (worktree, branch) =>
      acquireSlot({
        cwd: worktree,
        repoName: 'org-shared',
        isPrimary: false,
        branch,
        env,
      })

    const slotOnlySlot = acquire(slotOnly.worktree, 'feat/merged')
    const stoppedMetaSlot = acquire(stoppedMeta.worktree, 'feat/stopped-meta')
    const runningSlot = acquire(runningTree.worktree, 'feat/running')
    const activeSlot = acquire(activeTree.worktree, 'feat/active')
    const slotOnlyId = makeSessionId({
      repo: 'org-shared',
      slot: slotOnlySlot.slot,
      worktreePath: slotOnly.worktree,
    })
    const stoppedMetaId = makeSessionId({
      repo: 'org-shared',
      slot: stoppedMetaSlot.slot,
      worktreePath: stoppedMeta.worktree,
    })
    const runningId = makeSessionId({
      repo: 'org-shared',
      slot: runningSlot.slot,
      worktreePath: runningTree.worktree,
    })
    const activeId = makeSessionId({
      repo: 'org-shared',
      slot: activeSlot.slot,
      worktreePath: activeTree.worktree,
    })

    saveStoppedSessionState(
      {
        id: stoppedMetaId,
        repo: 'org-shared',
        slot: stoppedMetaSlot.slot,
        branch: 'feat/stopped-meta',
        worktreePath: stoppedMeta.worktree,
        containerName: containerNameForSession(stoppedMetaId),
        origin: 'up',
        purpose: 'preserve manual notes',
        cleanupPolicy: 'manual',
      },
      env
    )
    saveSessionState(
      {
        version: 1,
        id: activeId,
        containerName: containerNameForSession(activeId),
        repo: 'org-shared',
        slot: activeSlot.slot,
        branch: 'feat/active',
        worktreePath: activeTree.worktree,
        servePort: null,
        brokerPort: null,
      },
      env
    )

    const runningContainers = new Set([containerNameForSession(runningId)])
    const handlers = createBrokerHandlers({
      env,
      isContainerRunning: (name) => runningContainers.has(name),
      spawnImpl: async () => {
        throw new Error('spawn should not be called during list')
      },
    })
    const { sandboxes, stoppedWorktrees, capacity } = await handlers.listSandboxes()
    assert.deepEqual(
      sandboxes.map((sandbox) => sandbox.id),
      [activeId]
    )
    assert.equal(capacity.repos['org-shared'].usedSlots, 4)

    const byId = Object.fromEntries(stoppedWorktrees.map((entry) => [entry.id, entry]))
    assert.deepEqual(Object.keys(byId).sort(), [slotOnlyId, stoppedMetaId].sort())
    assert.equal(byId[runningId], undefined)
    assert.equal(byId[activeId], undefined)

    assert.equal(byId[slotOnlyId].repo, 'org-shared')
    assert.equal(byId[slotOnlyId].slot, slotOnlySlot.slot)
    assert.equal(byId[slotOnlyId].branch, '')
    assert.equal(byId[slotOnlyId].worktreePath, slotOnly.worktree)
    assert.equal(byId[slotOnlyId].stoppedAt, null)
    assert.equal(byId[slotOnlyId].origin, 'unknown')
    assert.equal(byId[slotOnlyId].cleanupPolicy, 'ephemeral')

    assert.equal(byId[stoppedMetaId].repo, 'org-shared')
    assert.equal(byId[stoppedMetaId].slot, stoppedMetaSlot.slot)
    assert.equal(byId[stoppedMetaId].branch, 'feat/stopped-meta')
    assert.equal(byId[stoppedMetaId].worktreePath, stoppedMeta.worktree)
    assert.match(byId[stoppedMetaId].stoppedAt, /^\d{4}-\d{2}-\d{2}T/)
    assert.equal(byId[stoppedMetaId].origin, 'up')
    assert.equal(byId[stoppedMetaId].purpose, 'preserve manual notes')
    assert.equal(byId[stoppedMetaId].cleanupPolicy, 'manual')
  })
})

test('broker /cleanup removes a stoppedWorktrees slot-registry entry without a stopped state', async () => {
  await withTempStateEnvAsync(async ({ temp, stateDir, sandboxStateDir }) => {
    const { worktree } = createLinkedWorktree({ temp })
    const env = baseEnv({ stateDir, sandboxStateDir })
    const acquired = acquireSlot({
      cwd: worktree,
      repoName: 'org-shared',
      isPrimary: false,
      branch: 'feat/merged',
      env,
    })
    const sessionId = makeSessionId({
      repo: 'org-shared',
      slot: acquired.slot,
      worktreePath: worktree,
    })
    const handlers = createBrokerHandlers({
      env,
      isContainerRunning: () => false,
      spawnImpl: async () => {
        throw new Error('spawn should not be called during cleanup')
      },
    })
    const broker = await startBroker(handlers)
    try {
      const list = await fetch(`${broker.baseUrl}/sandboxes`, { headers: broker.headers })
      assert.equal(list.status, 200)
      const listBody = await list.json()
      assert.equal(listBody.stoppedWorktrees.length, 1)
      assert.equal(listBody.stoppedWorktrees[0].id, sessionId)
      assert.equal(listBody.stoppedWorktrees[0].origin, 'unknown')
      assert.equal(listBody.stoppedWorktrees[0].cleanupPolicy, 'ephemeral')

      const cleanup = await fetch(`${broker.baseUrl}/sandboxes/${sessionId}/cleanup`, {
        method: 'POST',
        headers: broker.headers,
      })
      assert.equal(cleanup.status, 200)
      const body = await cleanup.json()
      assert.equal(body.cleaned, true)
      assert.equal(body.id, sessionId)
      assert.equal(fs.existsSync(worktree), false)
      assert.deepEqual(
        Object.keys(listSlotStatus({ repoName: 'org-shared', env }).repos['org-shared'] || {}),
        []
      )
    } finally {
      await broker.close()
    }
  })
})

test('broker /cleanup returns 409 for dirty and unpushed stoppedWorktrees entries and preserves them', async () => {
  await withTempStateEnvAsync(async ({ temp, stateDir, sandboxStateDir }) => {
    const unmergedRoot = path.join(temp, 'unmerged')
    fs.mkdirSync(unmergedRoot, { recursive: true })
    const dirtyRoot = path.join(temp, 'dirty')
    fs.mkdirSync(dirtyRoot, { recursive: true })
    const unmergedTree = createLinkedWorktree({
      temp: unmergedRoot,
      branch: 'feat/unpushed',
      unmerged: true,
      worktreeName: 'repo_unpushed',
    })
    const dirtyTree = createLinkedWorktree({
      temp: dirtyRoot,
      branch: 'feat/dirty',
      dirty: true,
      worktreeName: 'repo_dirty',
    })
    const env = baseEnv({ stateDir, sandboxStateDir })
    const unmergedSlot = acquireSlot({
      cwd: unmergedTree.worktree,
      repoName: 'org-shared',
      isPrimary: false,
      branch: 'feat/unpushed',
      env,
    })
    const dirtySlot = acquireSlot({
      cwd: dirtyTree.worktree,
      repoName: 'org-shared',
      isPrimary: false,
      branch: 'feat/dirty',
      env,
    })
    const unmergedId = makeSessionId({
      repo: 'org-shared',
      slot: unmergedSlot.slot,
      worktreePath: unmergedTree.worktree,
    })
    const dirtyId = makeSessionId({
      repo: 'org-shared',
      slot: dirtySlot.slot,
      worktreePath: dirtyTree.worktree,
    })
    const handlers = createBrokerHandlers({
      env,
      isContainerRunning: () => false,
      spawnImpl: async () => {
        throw new Error('spawn should not be called during cleanup')
      },
    })
    const broker = await startBroker(handlers)
    try {
      const list = await fetch(`${broker.baseUrl}/sandboxes`, { headers: broker.headers })
      const listBody = await list.json()
      const stoppedIds = listBody.stoppedWorktrees.map((entry) => entry.id)
      assert.equal(stoppedIds.includes(unmergedId), true)
      assert.equal(stoppedIds.includes(dirtyId), true)

      const unpushed = await fetch(`${broker.baseUrl}/sandboxes/${unmergedId}/cleanup`, {
        method: 'POST',
        headers: broker.headers,
      })
      assert.equal(unpushed.status, 409)
      assert.match((await unpushed.json()).error, /unpushed/i)
      assert.equal(fs.existsSync(unmergedTree.worktree), true)

      const dirty = await fetch(`${broker.baseUrl}/sandboxes/${dirtyId}/cleanup`, {
        method: 'POST',
        headers: broker.headers,
      })
      assert.equal(dirty.status, 409)
      assert.match((await dirty.json()).error, /uncommitted|untracked/i)
      assert.equal(fs.existsSync(dirtyTree.worktree), true)
      assert.equal(
        Object.keys(listSlotStatus({ repoName: 'org-shared', env }).repos['org-shared'] || {})
          .length,
        2
      )
    } finally {
      await broker.close()
    }
  })
})

test('broker list and cleanup prune a stale slot entry whose directory no longer exists', async () => {
  await withTempStateEnvAsync(async ({ temp, stateDir, sandboxStateDir }) => {
    const firstRoot = path.join(temp, 'missing')
    fs.mkdirSync(firstRoot, { recursive: true })
    const missingTree = createLinkedWorktree({
      temp: firstRoot,
      worktreeName: 'repo_missing',
    })
    const secondRoot = path.join(temp, 'missing-state')
    fs.mkdirSync(secondRoot, { recursive: true })
    const missingStateTree = createLinkedWorktree({
      temp: secondRoot,
      branch: 'feat/missing-state',
      worktreeName: 'repo_missing_state',
    })
    const env = baseEnv({ stateDir, sandboxStateDir })
    const missingSlot = acquireSlot({
      cwd: missingTree.worktree,
      repoName: 'org-shared',
      isPrimary: false,
      branch: 'feat/merged',
      env,
    })
    const missingStateSlot = acquireSlot({
      cwd: missingStateTree.worktree,
      repoName: 'org-shared',
      isPrimary: false,
      branch: 'feat/missing-state',
      env,
    })
    const missingId = makeSessionId({
      repo: 'org-shared',
      slot: missingSlot.slot,
      worktreePath: missingTree.worktree,
    })
    const missingStateId = makeSessionId({
      repo: 'org-shared',
      slot: missingStateSlot.slot,
      worktreePath: missingStateTree.worktree,
    })
    saveStoppedSessionState(
      {
        id: missingStateId,
        repo: 'org-shared',
        slot: missingStateSlot.slot,
        branch: 'feat/missing-state',
        worktreePath: missingStateTree.worktree,
        containerName: containerNameForSession(missingStateId),
        origin: 'up',
        purpose: 'stale directory test',
        cleanupPolicy: 'ephemeral',
      },
      env
    )
    fs.rmSync(missingTree.worktree, { recursive: true, force: true })
    fs.rmSync(missingStateTree.worktree, { recursive: true, force: true })

    const handlers = createBrokerHandlers({
      env,
      isContainerRunning: () => false,
      spawnImpl: async () => {
        throw new Error('spawn should not be called during cleanup')
      },
    })
    const broker = await startBroker(handlers)
    try {
      const list = await fetch(`${broker.baseUrl}/sandboxes`, { headers: broker.headers })
      assert.equal(list.status, 200)
      const listBody = await list.json()
      assert.equal(listBody.capacity.repos['org-shared'].usedSlots, 0)
      assert.deepEqual(
        listBody.stoppedWorktrees.map((entry) => entry.id),
        [missingStateId]
      )
      assert.equal(missingId === missingStateId, false)
      assert.deepEqual(
        Object.keys(listSlotStatus({ repoName: 'org-shared', env }).repos['org-shared'] || {}),
        []
      )

      const cleanup = await fetch(
        `${broker.baseUrl}/sandboxes/${missingStateId}/cleanup`,
        { method: 'POST', headers: broker.headers }
      )
      assert.equal(cleanup.status, 200)
      const cleanupBody = await cleanup.json()
      assert.equal(cleanupBody.cleaned, true)
      assert.equal(cleanupBody.pruned, true)
      assert.equal(loadStoppedSessionState(missingStateId, env), null)
      assert.deepEqual(
        Object.keys(listSlotStatus({ repoName: 'org-shared', env }).repos['org-shared'] || {}),
        []
      )
    } finally {
      await broker.close()
    }
  })
})
