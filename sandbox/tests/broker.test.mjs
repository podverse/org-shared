import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  BrokerHttpError,
  createBrokerServer,
  generateBrokerToken,
  loadOrCreateBrokerToken,
  validateSpawnRequest,
} from '../src/broker.mjs'
import {
  brokerBridgeNameForSession,
  buildBrokerBridgeArgs,
  buildContainerRunPlan,
  buildIngressProxyArgs,
  ingressProxyNameForSession,
  validateServePort,
} from '../src/container-plan.mjs'
import { getSandboxProfile } from '../src/profiles.mjs'
import {
  MAX_REFRESH_ERROR_LENGTH,
  applyRefreshFailure,
  applyRefreshSuccess,
  parseCliArgs,
  sanitizeRefreshError,
  sessionObservabilityFields,
} from '../bin/org-sandbox.mjs'

test('loadOrCreateBrokerToken reuses a valid token across restarts and replaces invalid ones', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-broker-token-'))
  try {
    const tokenPath = path.join(temp, 'broker.token')
    const first = loadOrCreateBrokerToken(tokenPath)
    assert.match(first, /^[a-f0-9]{64}$/)
    assert.equal(loadOrCreateBrokerToken(tokenPath), first)

    fs.writeFileSync(tokenPath, 'not-a-valid-token\n', { mode: 0o600 })
    const replaced = loadOrCreateBrokerToken(tokenPath)
    assert.match(replaced, /^[a-f0-9]{64}$/)
    assert.notEqual(replaced, first)
    assert.equal(fs.readFileSync(tokenPath, 'utf8').trim(), replaced)
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})

test('validateServePort accepts valid unprivileged ports and rejects invalid values', () => {
  assert.equal(validateServePort(null), null)
  assert.equal(validateServePort(undefined), null)
  assert.equal(validateServePort(4096), 4096)
  assert.equal(validateServePort('48210'), 48210)
  assert.throws(() => validateServePort(80), /1024 and 65535/)
  assert.throws(() => validateServePort(70000), /1024 and 65535/)
  assert.throws(() => validateServePort('abc'), /1024 and 65535/)
})

test('buildContainerRunPlan keeps agent container internal-only and configures servePort/brokerPort env', () => {
  const plan = buildContainerRunPlan({
    containerName: 'org-sandbox-podverse-s1-abc',
    image: 'org-sandbox:local',
    worktreePath: '/tmp/podverse_feat_gui',
    gitInfo: { isPrimary: true, worktreePath: '/tmp/podverse_feat_gui' },
    profile: getSandboxProfile('podverse'),
    slot: 1,
    slotEnv: {},
    gitIdentity: { name: 'Agent Test', email: 'agent@example.com' },
    containerUid: 1000,
    containerGid: 1000,
    proxyName: 'org-sandbox-egress-podverse-s1-abc',
    servePort: 4096,
    brokerPort: 48210,
  })

  // Agent container must never publish ports directly; ingress proxy owns 127.0.0.1 publishing.
  assert.equal(plan.args.indexOf('-p'), -1)
  assert.equal(plan.args.indexOf('--publish'), -1)
  assert.equal(plan.env.ORG_SANDBOX_SERVE_PORT, '4096')
  assert.equal(plan.env.ORG_SANDBOX_BROKER_URL, 'http://host.docker.internal:48210')
  assert.ok(plan.env.NO_PROXY.includes('host.docker.internal'))
  const addHostIndex = plan.args.indexOf('--add-host')
  assert.notEqual(addHostIndex, -1)
  assert.equal(plan.args[addHostIndex + 1], 'host.docker.internal:host-gateway')

  const ingressArgs = buildIngressProxyArgs({
    ingressProxyName: ingressProxyNameForSession('podverse-s1-abc'),
    targetContainerName: 'org-sandbox-podverse-s1-abc',
    port: 4096,
    sessionId: 'podverse-s1-abc',
  })
  assert.ok(ingressArgs.includes('org-sandbox-ingress-podverse-s1-abc'))
  assert.ok(ingressArgs.includes('org-sandbox-podverse-s1-abc'))
  assert.ok(ingressArgs.includes('4096'))
})

test('parseCliArgs parses up --serve-port/--broker-port, serve, spawn, and broker', () => {
  const upOpts = parseCliArgs([
    'up',
    '--repo',
    'podverse',
    '--worktree',
    '../worktrees/podverse_feat_gui',
    '--serve-port',
    '4096',
    '--broker-port',
    '48210',
  ])
  assert.equal(upOpts.servePort, 4096)
  assert.equal(upOpts.brokerPort, 48210)

  const serveOpts = parseCliArgs(['serve', '--worktree', '../worktrees/podverse_feat_gui', '--port', '4096'])
  assert.equal(serveOpts.command, 'serve')
  assert.equal(serveOpts.port, 4096)

  const spawnOpts = parseCliArgs([
    'spawn',
    '--repo',
    'podverse',
    '--branch',
    'feat/search-filter',
    '--serve-port',
    '4097',
    '--prompt',
    'Implement search filter',
  ])
  assert.equal(spawnOpts.command, 'spawn')
  assert.equal(spawnOpts.repo, 'podverse')
  assert.equal(spawnOpts.branch, 'feat/search-filter')
  assert.equal(spawnOpts.servePort, 4097)
  assert.equal(spawnOpts.prompt, 'Implement search filter')

  const brokerOpts = parseCliArgs(['broker', '--port', '48211'])
  assert.equal(brokerOpts.command, 'broker')
  assert.equal(brokerOpts.port, 48211)
})

test('validateSpawnRequest accepts valid payloads and rejects protected branches or bad inputs', () => {
  const ok = validateSpawnRequest({
    repo: 'podverse',
    branch: 'feat/podcast-search-filter',
    servePort: 4097,
    prompt: 'Add search filter',
  })
  assert.equal(ok.repo, 'podverse')
  assert.equal(ok.branch, 'feat/podcast-search-filter')
  assert.equal(ok.servePort, 4097)

  assert.throws(
    () => validateSpawnRequest({ repo: 'podverse', branch: 'develop' }),
    /safe non-protected branch/
  )
  assert.throws(
    () => validateSpawnRequest({ repo: 'podverse', branch: 'main' }),
    /safe non-protected branch/
  )
  assert.throws(
    () => validateSpawnRequest({ repo: 'podverse', branch: '../escape' }),
    /safe non-protected branch/
  )
  assert.throws(
    () => validateSpawnRequest({ repo: '../escape', branch: 'feat/test' }),
    /Invalid --repo value/i
  )
})

test('createBrokerServer enforces bearer auth and routes health, sandboxes, and spawn', async () => {
  const token = generateBrokerToken()
  const spawned = []
  const server = createBrokerServer({
    token,
    listSandboxes: () => [
      { id: 'podverse-s1-abc', repo: 'podverse', status: 'running', serveUrl: 'http://127.0.0.1:4097' },
    ],
    spawnSandbox: (req) => {
      spawned.push(req)
      return { sessionId: 'podverse-s2-def', ...req }
    },
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  const baseUrl = `http://127.0.0.1:${port}`

  try {
    const health = await fetch(`${baseUrl}/health`)
    assert.equal(health.status, 200)
    assert.deepEqual(await health.json(), { ok: true })

    const unauth = await fetch(`${baseUrl}/sandboxes`)
    assert.equal(unauth.status, 401)

    const list = await fetch(`${baseUrl}/sandboxes`, {
      headers: { authorization: `Bearer ${token}` },
    })
    assert.equal(list.status, 200)
    const listBody = await list.json()
    assert.equal(listBody.sandboxes.length, 1)
    assert.equal(listBody.sandboxes[0].id, 'podverse-s1-abc')

    const badSpawn = await fetch(`${baseUrl}/sandboxes/spawn`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ repo: 'podverse', branch: 'develop' }),
    })
    assert.equal(badSpawn.status, 400)

    const goodSpawn = await fetch(`${baseUrl}/sandboxes/spawn`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        repo: 'podverse',
        branch: 'feat/podcast-search-filter',
        servePort: 4097,
      }),
    })
    assert.equal(goodSpawn.status, 201)
    const spawnBody = await goodSpawn.json()
    assert.equal(spawnBody.sessionId, 'podverse-s2-def')
    assert.equal(spawned.length, 1)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('buildContainerRunPlan routes broker traffic through dedicated brokerBridgeName when provided', () => {
  const bridgeName = brokerBridgeNameForSession('org-shared-s0-abc')
  assert.equal(bridgeName, 'org-sandbox-broker-org-shared-s0-abc')

  const plan = buildContainerRunPlan({
    containerName: 'org-sandbox-org-shared-s0-abc',
    image: 'org-sandbox:local',
    worktreePath: '/tmp/org-shared',
    gitInfo: { isPrimary: true, worktreePath: '/tmp/org-shared' },
    profile: getSandboxProfile('org-shared'),
    slot: 0,
    slotEnv: {},
    gitIdentity: { name: 'Agent Test', email: 'agent@example.com' },
    containerUid: 1000,
    containerGid: 1000,
    proxyName: 'org-sandbox-egress-org-shared-s0-abc',
    servePort: 4096,
    brokerPort: 48210,
    brokerBridgeName: bridgeName,
  })

  assert.equal(plan.env.ORG_SANDBOX_BROKER_URL, `http://${bridgeName}:48210`)
  assert.ok(plan.env.NO_PROXY.includes(bridgeName))
  assert.equal(plan.args.indexOf('--add-host'), -1)

  const bridgeArgs = buildBrokerBridgeArgs({
    brokerBridgeName: bridgeName,
    brokerPort: 48210,
    sessionId: 'org-shared-s0-abc',
  })
  assert.ok(bridgeArgs.includes('--no-publish'))
  assert.ok(bridgeArgs.includes('--add-host'))
  assert.ok(bridgeArgs.includes('host.docker.internal:host-gateway'))
  assert.ok(bridgeArgs.includes('48210'))
})

test('createBrokerServer supports capacity, summary, pair, and down endpoints with auth and validation', async () => {
  const token = generateBrokerToken()
  const stopped = []
  const server = createBrokerServer({
    token,
    listSandboxes: async () => ({
      sandboxes: [
        { id: 'podverse-s1-abc', repo: 'podverse', status: 'running', busy: false },
      ],
      capacity: {
        maxSlotsPerRepo: 4,
        repos: { podverse: { usedSlots: 1, maxSlots: 4, availableSlots: 3 } },
        guiPortRange: { start: 48000, end: 48199, usedCount: 1, availableCount: 199 },
      },
    }),
    spawnSandbox: async (req) => ({ sessionId: 'podverse-s2-def', ...req }),
    getSandboxSummary: async (id) => {
      if (id !== 'podverse-s1-abc') throw new BrokerHttpError(404, 'Unknown session')
      return { id, busy: false, sessionCount: 1, latestSession: { id: 'ses_1', title: 'Demo' } }
    },
    pairSandbox: async (id) => {
      if (id !== 'podverse-s1-abc') throw new BrokerHttpError(404, 'Unknown session')
      return { id, serveUrl: 'http://127.0.0.1:48000', pairUrl: 'http://127.0.0.1:48000/auth/connect/xyz', expiresIn: 300 }
    },
    stopSandbox: async (id) => {
      if (id === 'org-shared-s0-overseer') throw new BrokerHttpError(403, 'Cannot stop overseer')
      stopped.push(id)
      return { stopped: true, id }
    },
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  const baseUrl = `http://127.0.0.1:${port}`
  const headers = { authorization: `Bearer ${token}` }

  try {
    const listRes = await fetch(`${baseUrl}/sandboxes`, { headers })
    assert.equal(listRes.status, 200)
    const listBody = await listRes.json()
    assert.equal(listBody.capacity.guiPortRange.start, 48000)
    assert.equal(listBody.capacity.repos.podverse.availableSlots, 3)

    const summaryRes = await fetch(`${baseUrl}/sandboxes/podverse-s1-abc/summary`, { headers })
    assert.equal(summaryRes.status, 200)
    const summaryBody = await summaryRes.json()
    assert.equal(summaryBody.latestSession.title, 'Demo')

    const missingSummary = await fetch(`${baseUrl}/sandboxes/unknown-s1-xyz/summary`, { headers })
    assert.equal(missingSummary.status, 404)

    const pairRes = await fetch(`${baseUrl}/sandboxes/podverse-s1-abc/pair`, {
      method: 'POST',
      headers,
    })
    assert.equal(pairRes.status, 200)
    const pairBody = await pairRes.json()
    assert.match(pairBody.pairUrl, /\/auth\/connect\/xyz$/)

    const badSelfStop = await fetch(`${baseUrl}/sandboxes/org-shared-s0-overseer/down`, {
      method: 'POST',
      headers,
    })
    assert.equal(badSelfStop.status, 403)

    const downRes = await fetch(`${baseUrl}/sandboxes/podverse-s1-abc/down`, {
      method: 'POST',
      headers,
    })
    assert.equal(downRes.status, 200)
    assert.deepEqual(stopped, ['podverse-s1-abc'])
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('refresh state helpers sanitize errors, clear them on success, and expose observability fields', () => {
  const original = {
    id: 'org-shared-s1-abc',
    githubTokenInjected: true,
    githubTokenExpiresAt: '2026-12-30T00:00:00.000Z',
    githubTokenRefreshedAt: '2026-12-29T23:00:00.000Z',
  }
  const error = new Error(
    `refresh failed\ntoken ghs_${'a'.repeat(24)} ` + 'detail '.repeat(100)
  )
  const failed = applyRefreshFailure(original, error, new Date('2026-12-30T00:50:00.000Z'))
  assert.equal(failed.lastRefreshErrorAt, '2026-12-30T00:50:00.000Z')
  assert.equal(failed.lastRefreshError.includes('\n'), false)
  assert.equal(failed.lastRefreshError.includes('ghs_'), false)
  assert.ok(failed.lastRefreshError.length <= MAX_REFRESH_ERROR_LENGTH)
  assert.equal(original.lastRefreshError, undefined)
  assert.equal(sanitizeRefreshError('one\ntwo', 3), 'one')
  assert.equal(sanitizeRefreshError('', 100), 'Token refresh failed')

  const refreshed = applyRefreshSuccess(failed, {
    expiresAtMs: Date.parse('2026-12-30T01:50:00.000Z'),
    mintedAtMs: Date.parse('2026-12-30T00:50:00.000Z'),
  })
  assert.equal(refreshed.lastRefreshError, null)
  assert.equal(refreshed.lastRefreshErrorAt, null)
  assert.equal(refreshed.githubTokenExpiresAt, '2026-12-30T01:50:00.000Z')
  assert.equal(refreshed.githubTokenRefreshedAt, '2026-12-30T00:50:00.000Z')
  assert.deepEqual(sessionObservabilityFields(refreshed), {
    githubTokenInjected: true,
    githubTokenExpiresAt: '2026-12-30T01:50:00.000Z',
    githubTokenRefreshedAt: '2026-12-30T00:50:00.000Z',
    lastRefreshError: null,
    lastRefreshErrorAt: null,
  })
})

test('broker GET /sandboxes returns token expiry and last refresh error fields', async () => {
  const token = generateBrokerToken()
  const server = createBrokerServer({
    token,
    listSandboxes: async () => [
      {
        id: 'org-shared-s1-abc',
        repo: 'org-shared',
        status: 'running',
        ...sessionObservabilityFields({
          githubTokenInjected: true,
          githubTokenExpiresAt: '2026-12-30T01:50:00.000Z',
          githubTokenRefreshedAt: '2026-12-30T00:50:00.000Z',
          lastRefreshError: 'OpenBao AppRole login failed for alice',
          lastRefreshErrorAt: '2026-12-30T00:50:00.000Z',
        }),
      },
    ],
    spawnSandbox: async (req) => ({ sessionId: 'org-shared-s2-def', ...req }),
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    const response = await fetch(`http://127.0.0.1:${port}/sandboxes`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.sandboxes.length, 1)
    assert.equal(body.sandboxes[0].githubTokenExpiresAt, '2026-12-30T01:50:00.000Z')
    assert.equal(body.sandboxes[0].lastRefreshError, 'OpenBao AppRole login failed for alice')
    assert.equal(body.sandboxes[0].lastRefreshErrorAt, '2026-12-30T00:50:00.000Z')
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('createBrokerServer routes POST /sandboxes/:id/cleanup with auth', async () => {
  const token = 'c'.repeat(64)
  const cleaned = []
  const server = createBrokerServer({
    token,
    listSandboxes: async () => [],
    spawnSandbox: async () => ({}),
    cleanupSandbox: async (id) => {
      cleaned.push(id)
      return { cleaned: true, id }
    },
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    const res = await fetch(`http://127.0.0.1:${port}/sandboxes/org-shared-s2-abc/cleanup`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.deepEqual(body, { cleaned: true, id: 'org-shared-s2-abc' })
    assert.deepEqual(cleaned, ['org-shared-s2-abc'])
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})
