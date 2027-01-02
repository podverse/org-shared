import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createBrokerServer, generateBrokerToken } from '../src/broker.mjs'
import {
  DEFAULT_MAX_LOCAL_SANDBOXES,
  DEFAULT_MIN_FREE_RAM_GB,
  LocalSandboxCapacityError,
  LocalSandboxMemoryError,
  assertHostMemoryAvailable,
  assertLocalSandboxCapacity,
  computeLocalSandboxCapacity,
  getAvailableHostMemoryGb,
  loadLocalSandboxConfig,
  loadMaxLocalSandboxes,
  loadMinFreeRamGb,
  parseDarwinVmStatGb,
  parseLinuxMemAvailableKb,
  parseMinFreeRamGb,
  reserveLocalSandboxSlot,
} from '../src/local-concurrency.mjs'
import { saveSessionState } from '../src/session-store.mjs'
import { createBrokerHandlers, parseCliArgs } from '../bin/org-sandbox.mjs'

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

test('SANDBOX_MAX_LOCAL_SANDBOXES defaults to 8, reads workstation.env, and lets env override', (t) => {
  const { root, env } = makeTempEnv(t)
  assert.equal(DEFAULT_MAX_LOCAL_SANDBOXES, 8)
  assert.equal(loadMaxLocalSandboxes(env), 8)

  fs.writeFileSync(path.join(root, 'workstation.env'), 'SANDBOX_MAX_LOCAL_SANDBOXES=10\n')
  assert.equal(loadMaxLocalSandboxes(env), 10)
  assert.equal(loadMaxLocalSandboxes({ ...env, SANDBOX_MAX_LOCAL_SANDBOXES: ' 2 ' }), 2)
})

test('invalid SANDBOX_MAX_LOCAL_SANDBOXES values keep the conservative default cap', (t) => {
  const { env } = makeTempEnv(t)
  for (const invalid of ['', '  ', '0', '-1', 'abc', '2.5', '1e3', '999999999999999999999999']) {
    assert.equal(
      loadMaxLocalSandboxes({ ...env, SANDBOX_MAX_LOCAL_SANDBOXES: invalid }),
      8,
      `expected invalid value ${JSON.stringify(invalid)} to fall back to 8`
    )
  }

  fs.writeFileSync(path.join(env.WORKTREE_STATE_DIR, 'workstation.env'), 'SANDBOX_MAX_LOCAL_SANDBOXES=0\n')
  assert.equal(loadMaxLocalSandboxes(env), 8)
})

test('invalid cap value does not disable enforcement at capacity', (t) => {
  const { env } = makeTempEnv(t)
  const states = Array.from({ length: 8 }, (_, index) =>
    makeState({ id: `podverse-s${index + 1}-invalid`, slot: index + 1 })
  )
  assert.throws(
    () =>
      assertLocalSandboxCapacity({
        env: { ...env, SANDBOX_MAX_LOCAL_SANDBOXES: 'not-a-number' },
        states,
        isContainerRunning: () => true,
        availableRamGb: 16,
      }),
    /Local sandbox concurrency cap reached \(8\/8\)/
  )
})

test('SANDBOX_MIN_FREE_RAM_GB defaults to 4, reads workstation.env, and rejects invalid values', (t) => {
  const { root, env } = makeTempEnv(t)
  assert.equal(DEFAULT_MIN_FREE_RAM_GB, 4)
  assert.equal(loadMinFreeRamGb(env), 4)
  assert.equal(loadLocalSandboxConfig(env).minFreeRamGb, 4)

  fs.writeFileSync(path.join(root, 'workstation.env'), 'SANDBOX_MIN_FREE_RAM_GB=6.5\n')
  assert.equal(loadMinFreeRamGb(env), 6.5)
  assert.equal(loadMinFreeRamGb({ ...env, SANDBOX_MIN_FREE_RAM_GB: ' 2.5 ' }), 2.5)
  assert.equal(parseMinFreeRamGb('3'), 3)

  fs.writeFileSync(path.join(root, 'workstation.env'), '')
  for (const invalid of ['', '  ', '0', '0.0', '-1', 'abc', '4gb', '1e3', 'NaN']) {
    assert.equal(
      loadMinFreeRamGb({ ...env, SANDBOX_MIN_FREE_RAM_GB: invalid }),
      4,
      `expected invalid value ${JSON.stringify(invalid)} to fall back to 4`
    )
  }
})

test('host memory readers parse Linux MemAvailable, macOS vm_stat, and fail safely', () => {
  assert.equal(
    parseLinuxMemAvailableKb(
      'MemTotal:       16353280 kB\nMemFree:         1000000 kB\nMemAvailable:    8388608 kB\n'
    ),
    8388608
  )
  assert.equal(
    parseLinuxMemAvailableKb(
      'MemTotal: 16353280 kB\nMemFree: 4194304 kB\nBuffers: 1048576 kB\nCached: 3145728 kB\n'
    ),
    8388608
  )
  assert.equal(parseLinuxMemAvailableKb('MemTotal: 1000 kB\n'), null)

  const linuxGb = getAvailableHostMemoryGb({
    platform: 'linux',
    readFile: () => 'MemTotal: 16353280 kB\nMemAvailable: 8388608 kB\n',
  })
  assert.equal(linuxGb, 8)

  const darwinOutput = [
    'Mach Virtual Memory Statistics: (page size of 16384 bytes)',
    'Pages free: 1000.',
    'Pages active: 5000.',
    'Pages inactive: 500.',
    'Pages speculative: 100.',
  ].join('\n')
  const expectedDarwinGb = (1600 * 16384) / 1024 ** 3
  assert.ok(Math.abs(parseDarwinVmStatGb(darwinOutput) - expectedDarwinGb) < 1e-9)
  const darwinGb = getAvailableHostMemoryGb({
    platform: 'darwin',
    spawnSyncImpl: () => ({ status: 0, stdout: darwinOutput }),
  })
  assert.ok(Math.abs(darwinGb - expectedDarwinGb) < 1e-9)

  assert.equal(
    getAvailableHostMemoryGb({
      platform: 'linux',
      readFile: () => {
        throw new Error('missing /proc/meminfo')
      },
      freemem: () => {
        throw new Error('unavailable')
      },
    }),
    null
  )
  assert.equal(
    getAvailableHostMemoryGb({
      platform: 'freebsd',
      freemem: () => 4 * 1024 ** 3,
    }),
    4
  )
})

test('free-RAM admission passes above the floor, rejects below it, and skips safely when unavailable', (t) => {
  const { env } = makeTempEnv(t, ['SANDBOX_MIN_FREE_RAM_GB=4'])

  const pass = assertHostMemoryAvailable({ env, availableRamGb: 12 })
  assert.deepEqual(
    { freeRamGb: pass.freeRamGb, minFreeRamGb: pass.minFreeRamGb },
    { freeRamGb: 12, minFreeRamGb: 4 }
  )

  assert.throws(
    () => assertHostMemoryAvailable({ env, availableRamGb: 2 }),
    (error) => {
      assert.equal(error instanceof LocalSandboxMemoryError, true)
      assert.equal(error.code, 'LOCAL_SANDBOX_FREE_RAM_LOW')
      assert.match(error.message, /free RAM is below the local sandbox floor/)
      assert.match(error.message, /2 GB free < 4 GB minimum/)
      assert.match(error.message, /org-sandbox down --worktree/)
      assert.match(error.message, /SANDBOX_MIN_FREE_RAM_GB/)
      assert.match(error.message, /workstation\.env/)
      return true
    }
  )

  assert.equal(assertHostMemoryAvailable({ env, availableRamGb: null }).freeRamGb, null)

  const configured = assertHostMemoryAvailable({
    env: { ...env, SANDBOX_MIN_FREE_RAM_GB: '1.5' },
    availableRamGb: 2,
  })
  assert.equal(configured.minFreeRamGb, 1.5)
})

test('computeLocalSandboxCapacity counts running local non-overseer containers only', (t) => {
  const { env } = makeTempEnv(t, ['SANDBOX_MAX_LOCAL_SANDBOXES=3', 'SANDBOX_MIN_FREE_RAM_GB=4'])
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
    availableRamGb: 12.345,
  })

  assert.deepEqual(
    {
      maxCount: capacity.maxCount,
      usedCount: capacity.usedCount,
      availableCount: capacity.availableCount,
      freeRamGb: capacity.freeRamGb,
      minFreeRamGb: capacity.minFreeRamGb,
    },
    { maxCount: 3, usedCount: 2, availableCount: 1, freeRamGb: 12.35, minFreeRamGb: 4 }
  )
})

test('reserveLocalSandboxSlot allows below capacity, rejects at capacity, allows an already-counted target, and enforces RAM', (t) => {
  const { env } = makeTempEnv(t, ['SANDBOX_MAX_LOCAL_SANDBOXES=2', 'SANDBOX_MIN_FREE_RAM_GB=4'])
  const existing = makeState({ id: 'podverse-s1-existing', slot: 1 })
  saveSessionState(existing, env)
  const running = new Set([existing.containerName])
  const isContainerRunning = (name) => running.has(name)

  const first = reserveLocalSandboxSlot({
    env,
    sessionId: 'podverse-s2-first',
    containerName: 'org-sandbox-podverse-s2-first',
    isContainerRunning,
    availableRamGb: 16,
  })
  assert.equal(first.usedCount, 1)
  assert.equal(first.availableCount, 0)
  assert.equal(first.freeRamGb, 16)
  assert.equal(first.minFreeRamGb, 4)
  assert.equal(fs.existsSync(first.reservationFile), true)

  assert.throws(
    () =>
      reserveLocalSandboxSlot({
        env,
        sessionId: 'podverse-s3-second',
        containerName: 'org-sandbox-podverse-s3-second',
        isContainerRunning,
        availableRamGb: 16,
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
    availableRamGb: 16,
  })
  assert.equal(alreadyCounted.usedCount, 1)
  alreadyCounted.release()
  first.release()

  const afterRelease = reserveLocalSandboxSlot({
    env,
    sessionId: 'podverse-s3-second',
    containerName: 'org-sandbox-podverse-s3-second',
    isContainerRunning,
    availableRamGb: 16,
  })
  assert.equal(afterRelease.usedCount, 1)
  afterRelease.release()

  assert.throws(
    () =>
      reserveLocalSandboxSlot({
        env,
        sessionId: 'podverse-s4-low-mem',
        containerName: 'org-sandbox-podverse-s4-low-mem',
        isContainerRunning,
        availableRamGb: 1,
      }),
    LocalSandboxMemoryError
  )

  const reuse = reserveLocalSandboxSlot({
    env,
    sessionId: existing.id,
    containerName: existing.containerName,
    isContainerRunning,
    availableRamGb: 1,
    skipMemoryCheck: true,
  })
  assert.equal(reuse.usedCount, 0)
  reuse.release()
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
    getAvailableRamGb: () => 16,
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

test('broker POST /sandboxes/spawn rejects low free RAM unless reusing a running branch', async (t) => {
  const { env } = makeTempEnv(t, ['SANDBOX_MIN_FREE_RAM_GB=4'])
  const existing = makeState({ id: 'podverse-s1-existing', branch: 'feat/existing', slot: 1 })
  saveSessionState(existing, env)
  const running = new Set([existing.containerName])
  const spawned = []
  const handlers = createBrokerHandlers({
    env,
    isContainerRunning: (name) => running.has(name),
    getAvailableRamGb: () => 1,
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
      body: JSON.stringify({ repo: 'podverse', branch: 'feat/new-low-mem' }),
    })
    assert.equal(rejected.status, 409)
    const body = await rejected.json()
    assert.match(body.error, /free RAM is below the local sandbox floor/)
    assert.match(body.error, /SANDBOX_MIN_FREE_RAM_GB/)
    assert.equal(spawned.length, 0)

    const reuse = await fetch(`${baseUrl}/sandboxes/spawn`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ repo: 'podverse', branch: 'feat/existing' }),
    })
    assert.equal(reuse.status, 201)
    assert.equal(spawned.length, 1)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('broker GET /sandboxes capacity exposes local cap, RAM, and usage without changing per-repo fields', async (t) => {
  const { env } = makeTempEnv(t, [
    'SANDBOX_MAX_LOCAL_SANDBOXES=3',
    'SANDBOX_MIN_FREE_RAM_GB=4',
  ])
  const runningState = makeState({ id: 'podverse-s1-running', slot: 1 })
  const stoppedState = makeState({ id: 'metaboost-s1-stopped', repo: 'metaboost', slot: 1 })
  saveSessionState(runningState, env)
  saveSessionState(stoppedState, env)
  const handlers = createBrokerHandlers({
    env,
    isContainerRunning: (name) => name === runningState.containerName,
    getAvailableRamGb: () => 12.5,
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
    freeRamGb: 12.5,
    minFreeRamGb: 4,
  })

  const unavailable = createBrokerHandlers({
    env,
    isContainerRunning: (name) => name === runningState.containerName,
    getAvailableRamGb: () => null,
    spawnImpl: async () => {
      throw new Error('spawn should not be called during list')
    },
  })
  const unavailableCapacity = (await unavailable.listSandboxes()).capacity
  assert.equal(unavailableCapacity.localSandboxes.freeRamGb, null)
  assert.equal(unavailableCapacity.localSandboxes.minFreeRamGb, 4)
})

test('parseCliArgs supports exec --heavy without marking lightweight exec as heavy', () => {
  const lightweight = parseCliArgs(['exec', '--worktree', '/tmp/wt', '--', 'npm', 'test'])
  assert.equal(Boolean(lightweight.heavy), false)
  const heavy = parseCliArgs([
    'exec',
    '--heavy',
    '--worktree',
    '/tmp/wt',
    '--',
    'npm',
    'run',
    'test:e2e',
  ])
  assert.equal(heavy.heavy, true)
  assert.deepEqual(heavy.commandArgs, ['npm', 'run', 'test:e2e'])
})
