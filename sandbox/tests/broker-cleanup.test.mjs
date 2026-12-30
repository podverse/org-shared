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
} = {}) {
  const primary = path.join(temp, 'repo')
  fs.mkdirSync(primary)
  runGit(primary, ['init', '-b', 'main'])
  runGit(primary, ['config', 'user.name', 'Broker Test'])
  runGit(primary, ['config', 'user.email', 'broker-test@example.invalid'])
  fs.writeFileSync(path.join(primary, 'README.md'), 'initial\n')
  runGit(primary, ['add', 'README.md'])
  runGit(primary, ['commit', '-m', 'initial'])
  runGit(primary, ['update-ref', 'refs/remotes/origin/main', 'main'])

  const worktree = path.join(temp, 'repo_merged_worktree')
  runGit(primary, ['worktree', 'add', '-b', branch, worktree, 'main'])
  if (unmerged || originBranch) {
    fs.writeFileSync(path.join(worktree, 'change.txt'), originBranch ? 'on origin\n' : 'not merged\n')
    runGit(worktree, ['add', 'change.txt'])
    runGit(worktree, ['commit', '-m', originBranch ? 'origin branch change' : 'unmerged change'])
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
