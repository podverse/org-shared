import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createBrokerServer, generateBrokerToken } from '../src/broker.mjs'
import {
  DEFAULT_MAX_LOCAL_SANDBOXES,
  LocalSandboxCapacityError,
  assertLocalSandboxCapacity,
  computeLocalSandboxCapacity,
  loadMaxLocalSandboxes,
  reserveLocalSandboxSlot,
} from '../src/local-concurrency.mjs'
import { saveSessionState } from '../src/session-store.mjs'
import { createBrokerHandlers } from '../bin/org-sandbox.mjs'

function makeTempEnv(t, workstationLines = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-local-cap-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  if (workstationLines.length > 0) {
    fs.writeFileSync(path.join(root, 'workstation.env'), `${workstationLines.join('\n')}\n`)
  }
  return { root, env: { WORKTREE_STATE_DIR: root } }
}

function makeState({
  id,
  repo = 'podverse',
  branch = 'feat/demo',
  slot = 1,
  mode = 'local',
  brokerPort = null,
  origin = 'up',
}) {
  return {
    version: 1,
    id,
    containerName: `org-sandbox-${id}`,
    repo,
    slot,
    branch,
    worktreePath: `/tmp/${id}`,
    mode,
    servePort: null,
    brokerPort,
    origin,
    cleanupPolicy: brokerPort ? 'never' : 'ephemeral',
  }
}

test('SANDBOX_MAX_LOCAL_SANDBOXES defaults to 4, reads workstation.env, and lets env override', (t) => {
  const { root, env } = makeTempEnv(t)
  assert.equal(DEFAULT_MAX_LOCAL_SANDBOXES, 4)
  assert.equal(loadMaxLocalSandboxes(env), 4)

  fs.writeFileSync(path.join(root, 'workstation.env'), 'SANDBOX_MAX_LOCAL_SANDBOXES=6\n')
  assert.equal(loadMaxLocalSandboxes(env), 6)
  assert.equal(loadMaxLocalSandboxes({ ...env, SANDBOX_MAX_LOCAL_SANDBOXES: ' 2 ' }), 2)
})

test('invalid SANDBOX_MAX_LOCAL_SANDBOXES values keep the conservative default cap', (t) => {
  const { env } = makeTempEnv(t)
  for (const invalid of ['', '  ', '0', '-1', 'abc', '2.5', '1e3', '999999999999999999999999']) {
    assert.equal(
      loadMaxLocalSandboxes({ ...env, SANDBOX_MAX_LOCAL_SANDBOXES: invalid }),
      4,
      `expected invalid value ${JSON.stringify(invalid)} to fall back to 4`
    )
  }

  fs.writeFileSync(path.join(env.WORKTREE_STATE_DIR, 'workstation.env'), 'SANDBOX_MAX_LOCAL_SANDBOXES=0\n')
  assert.equal(loadMaxLocalSandboxes(env), 4)
})

test('invalid cap value does not disable enforcement at capacity', (t) => {
  const { env } = makeTempEnv(t)
  const states = [1, 2, 3, 4].map((n) =>
    makeState({ id: `podverse-s${n}-invalid`, slot: n })
  )
  assert.throws(
    () =>
      assertLocalSandboxCapacity({
        env: { ...env, SANDBOX_MAX_LOCAL_SANDBOXES: 'not-a-number' },
        states,
        isContainerRunning: () => true,
      }),
    /Local sandbox concurrency cap reached \(4\/4\)/
  )
})

test('computeLocalSandboxCapacity counts running local non-overseer containers only', (t) => {
  const { env } = makeTempEnv(t, ['SANDBOX_MAX_LOCAL_SANDBOXES=3'])
  const runningA = makeState({ id: 'podverse-s1-a', slot: 1 })
  const runningB = makeState({ id: 'metaboost-s1-b', repo: 'metaboost', slot: 1 })
  const stopped = makeState({ id: 'org-shared-s1-c', repo: 'org-shared', slot: 1 })
  const overseer = makeState({
    id: 'org-shared-s0-overseer',
    repo: 'org-shared',
    slot: 0,
    branch: 'main',
    brokerPort: 48210,
    origin: 'overseer',
  })
  const cloud = makeState({ id: 'podverse-cloud-a', slot: 0, mode: 'cloud' })
  const running = new Set([runningA.containerName, runningB.containerName, overseer.containerName])

  const capacity = computeLocalSandboxCapacity({
    env,
    states: [runningA, runningB, stopped, overseer, cloud],
    isContainerRunning: (name) => running.has(name),
  })

  assert.deepEqual(
    {
      maxCount: capacity.maxCount,
      usedCount: capacity.usedCount,
      availableCount: capacity.availableCount,
    },
    { maxCount: 3, usedCount: 2, availableCount: 1 }
  )
})

test('reserveLocalSandboxSlot allows below capacity, rejects at capacity, and allows an already-counted target', (t) => {
  const { env } = makeTempEnv(t, ['SANDBOX_MAX_LOCAL_SANDBOXES=2'])
  const existing = makeState({ id: 'podverse-s1-existing', slot: 1 })
  saveSessionState(existing, env)
  const running = new Set([existing.containerName])
  const isContainerRunning = (name) => running.has(name)

  const first = reserveLocalSandboxSlot({
    env,
    sessionId: 'podverse-s2-first',
    containerName: 'org-sandbox-podverse-s2-first',
    isContainerRunning,
  })
  assert.equal(first.usedCount, 1)
  assert.equal(first.availableCount, 0)
  assert.equal(fs.existsSync(first.reservationFile), true)

  assert.throws(
    () =>
      reserveLocalSandboxSlot({
        env,
        sessionId: 'podverse-s3-second',
        containerName: 'org-sandbox-podverse-s3-second',
        isContainerRunning,
      }),
    (error) => {
      assert.equal(error instanceof LocalSandboxCapacityError, true)
      assert.match(error.message, /Local sandbox concurrency cap reached \(2\/2\)/)
      assert.match(error.message, /org-sandbox down --worktree/)
      assert.match(error.message, /SANDBOX_MAX_LOCAL_SANDBOXES/)
      assert.match(error.message, /workstation\.env/)
      return true
    }
  )

  const alreadyCounted = reserveLocalSandboxSlot({
    env,
    sessionId: existing.id,
    containerName: existing.containerName,
    isContainerRunning,
  })
  assert.equal(alreadyCounted.usedCount, 1)
  alreadyCounted.release()
  first.release()

  const afterRelease = reserveLocalSandboxSlot({
    env,
    sessionId: 'podverse-s3-second',
    containerName: 'org-sandbox-podverse-s3-second',
    isContainerRunning,
  })
  assert.equal(afterRelease.usedCount, 1)
  afterRelease.release()
})

test('broker POST /sandboxes/spawn rejects at capacity with actionable error and allows below capacity', async (t) => {
  const { env } = makeTempEnv(t, ['SANDBOX_MAX_LOCAL_SANDBOXES=2'])
  const first = makeState({ id: 'podverse-s1-first', branch: 'feat/first', slot: 1 })
  const second = makeState({ id: 'podverse-s2-second', branch: 'feat/second', slot: 2 })
  saveSessionState(first, env)
  saveSessionState(second, env)
  const running = new Set([first.containerName, second.containerName])
  const spawned = []
  const handlers = createBrokerHandlers({
    env,
    isContainerRunning: (name) => running.has(name),
    spawnImpl: async (req) => {
      spawned.push(req)
      return { sessionId: `spawn-${spawned.length}`, ...req }
    },
  })
  const token = generateBrokerToken()
  const server = createBrokerServer({ token, ...handlers })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  const baseUrl = `http://127.0.0.1:${port}`
  const headers = {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  }

  try {
    const rejected = await fetch(`${baseUrl}/sandboxes/spawn`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ repo: 'podverse', branch: 'feat/new-task' }),
    })
    assert.equal(rejected.status, 409)
    const rejectedBody = await rejected.json()
    assert.match(rejectedBody.error, /Local sandbox concurrency cap reached \(2\/2\)/)
    assert.match(rejectedBody.error, /org-sandbox down --worktree/)
    assert.match(rejectedBody.error, /SANDBOX_MAX_LOCAL_SANDBOXES/)
    assert.equal(spawned.length, 0)

    const reuse = await fetch(`${baseUrl}/sandboxes/spawn`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ repo: 'podverse', branch: 'feat/first' }),
    })
    assert.equal(reuse.status, 201)
    assert.equal(spawned.length, 1)

    running.delete(second.containerName)
    const belowCap = await fetch(`${baseUrl}/sandboxes/spawn`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ repo: 'podverse', branch: 'feat/new-task' }),
    })
    assert.equal(belowCap.status, 201)
    assert.equal(spawned.length, 2)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('broker GET /sandboxes capacity exposes local cap and usage without changing per-repo fields', async (t) => {
  const { env } = makeTempEnv(t, ['SANDBOX_MAX_LOCAL_SANDBOXES=3'])
  const runningState = makeState({ id: 'podverse-s1-running', slot: 1 })
  const stoppedState = makeState({ id: 'metaboost-s1-stopped', repo: 'metaboost', slot: 1 })
  saveSessionState(runningState, env)
  saveSessionState(stoppedState, env)
  const handlers = createBrokerHandlers({
    env,
    isContainerRunning: (name) => name === runningState.containerName,
    spawnImpl: async () => {
      throw new Error('spawn should not be called during list')
    },
  })

  const { capacity } = await handlers.listSandboxes()
  assert.equal(capacity.maxSlotsPerRepo, 4)
  assert.equal(capacity.repos.podverse.maxSlots, 4)
  assert.equal(typeof capacity.repos.podverse.usedSlots, 'number')
  assert.equal(typeof capacity.repos.podverse.availableSlots, 'number')
  assert.equal(capacity.guiPortRange.start, 48000)
  assert.equal(capacity.guiPortRange.end, 48199)
  assert.deepEqual(capacity.localSandboxes, {
    maxCount: 3,
    usedCount: 1,
    availableCount: 2,
  })
})
