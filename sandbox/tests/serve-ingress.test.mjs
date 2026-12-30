import assert from 'node:assert/strict'
import net from 'node:net'
import test from 'node:test'
import {
  buildIngressProxyArgs,
  ingressProxyNameForSession,
} from '../src/container-plan.mjs'
import {
  INGRESS_PROXY_NETWORK,
  INTERNAL_SANDBOX_NETWORK,
} from '../src/profiles.mjs'
import {
  allocateServePort,
  archiveIdleOpenCodeSessions,
  assertLocalPortAvailable,
  basicAuthHeader,
  createOpenCodeSession,
  fetchSandboxSessionSummary,
  findConflictingSessionForPort,
  generateServePassword,
  probeOpenCodeApi,
  requestPairingCode,
  sanitizeServerLogs,
  sendOpenCodePrompt,
  waitForOpenCodeServerReady,
} from '../src/serve.mjs'

test('ingressProxyNameForSession and buildIngressProxyArgs scope relay to one container and port', () => {
  const name = ingressProxyNameForSession('org-shared-s0-961a0a602a')
  assert.equal(name, 'org-sandbox-ingress-org-shared-s0-961a0a602a')

  const args = buildIngressProxyArgs({
    ingressProxyName: name,
    targetContainerName: 'org-sandbox-org-shared-s0-961a0a602a',
    port: 4096,
    sessionId: 'org-shared-s0-961a0a602a',
  })

  assert.equal(args[0], 'up')
  assert.equal(args[args.indexOf('--name') + 1], name)
  assert.equal(args[args.indexOf('--target-host') + 1], 'org-sandbox-org-shared-s0-961a0a602a')
  assert.equal(args[args.indexOf('--target-port') + 1], '4096')
  assert.equal(args[args.indexOf('--listen-port') + 1], '4096')
  assert.equal(args[args.indexOf('--internal-network') + 1], INTERNAL_SANDBOX_NETWORK)
  assert.equal(args[args.indexOf('--ingress-network') + 1], INGRESS_PROXY_NETWORK)
  assert.equal(args[args.indexOf('--session-id') + 1], 'org-shared-s0-961a0a602a')

  assert.throws(
    () =>
      buildIngressProxyArgs({
        ingressProxyName: name,
        targetContainerName: 'org-sandbox-org-shared-s0-961a0a602a',
        port: 80,
      }),
    /1024 and 65535/
  )
})

test('findConflictingSessionForPort detects active collisions and ignores same or stopped sessions', () => {
  const sessions = [
    { id: 's1', servePort: 4096, worktreePath: '/tmp/wt1', active: true },
    { id: 's2', servePort: 4097, worktreePath: '/tmp/wt2', active: false },
  ]

  assert.equal(
    findConflictingSessionForPort(sessions, 4096, {
      excludeSessionId: 's1',
      isSessionActive: (s) => s.active,
    }),
    null
  )
  assert.equal(
    findConflictingSessionForPort(sessions, 4096, {
      excludeSessionId: 's3',
      isSessionActive: (s) => s.active,
    })?.id,
    's1'
  )
  assert.equal(
    findConflictingSessionForPort(sessions, 4097, {
      excludeSessionId: 's3',
      isSessionActive: (s) => s.active,
    }),
    null
  )
})

test('assertLocalPortAvailable detects occupied localhost ports cleanly', async () => {
  const server = net.createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    await assert.rejects(
      () => assertLocalPortAvailable(port),
      new RegExp(`127\\.0\\.0\\.1:${port} is already in use`)
    )
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
  await assert.doesNotReject(() => assertLocalPortAvailable(port))
})

test('probeOpenCodeApi verifies JSON API auth and rejects HTML or unauthorized responses', async () => {
  const pw = generateServePassword()
  const expectedAuth = basicAuthHeader(pw)

  const ok = await probeOpenCodeApi({
    port: 4096,
    password: pw,
    fetchImpl: async (url, init) => {
      assert.equal(url, 'http://127.0.0.1:4096/api/config')
      assert.equal(init.headers.authorization, expectedAuth)
      return new Response(JSON.stringify([{ type: 'directory', path: '/home/agent/.config/opencode' }]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })
  assert.equal(ok.ok, true)

  const htmlFallback = await probeOpenCodeApi({
    port: 4096,
    password: pw,
    fetchImpl: async () =>
      new Response('<!doctype html><html><body>OpenCode</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
  })
  assert.equal(htmlFallback.ok, false)
  assert.match(htmlFallback.reason, /expected JSON/)

  const mismatch = await probeOpenCodeApi({
    port: 4096,
    password: pw,
    fetchImpl: async () =>
      new Response(JSON.stringify({ _tag: 'UnauthorizedError' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
  })
  assert.equal(mismatch.ok, false)
  assert.equal(mismatch.unauthorized, true)
  assert.doesNotMatch(mismatch.reason, new RegExp(pw))
})

test('waitForOpenCodeServerReady retries until ready and fails fast on stopped containers or timeout', async () => {
  const pw = generateServePassword()
  let attempts = 0

  await waitForOpenCodeServerReady({
    port: 4096,
    password: pw,
    containerName: 'org-sandbox-demo',
    ingressProxyName: 'org-sandbox-ingress-demo',
    isContainerRunning: () => true,
    isIngressRunning: () => true,
    timeoutMs: 2000,
    pollIntervalMs: 10,
    fetchImpl: async () => {
      attempts += 1
      if (attempts < 3) throw new Error('ECONNREFUSED')
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })
  assert.equal(attempts, 3)

  await assert.rejects(
    () =>
      waitForOpenCodeServerReady({
        port: 4096,
        password: pw,
        containerName: 'org-sandbox-demo',
        ingressProxyName: 'org-sandbox-ingress-demo',
        isContainerRunning: () => false,
        isIngressRunning: () => true,
        timeoutMs: 1000,
        pollIntervalMs: 10,
      }),
    /Sandbox container org-sandbox-demo stopped/
  )

  await assert.rejects(
    () =>
      waitForOpenCodeServerReady({
        port: 4096,
        password: pw,
        containerName: 'org-sandbox-demo',
        ingressProxyName: 'org-sandbox-ingress-demo',
        isContainerRunning: () => true,
        isIngressRunning: () => false,
        timeoutMs: 1000,
        pollIntervalMs: 10,
      }),
    /Ingress proxy org-sandbox-ingress-demo stopped/
  )

  await assert.rejects(
    () =>
      waitForOpenCodeServerReady({
        port: 4096,
        password: pw,
        containerName: 'org-sandbox-demo',
        ingressProxyName: 'org-sandbox-ingress-demo',
        isContainerRunning: () => true,
        isIngressRunning: () => true,
        timeoutMs: 40,
        pollIntervalMs: 10,
        fetchImpl: async () => {
          throw new Error('ECONNREFUSED')
        },
        getFailureLogs: () =>
          'server listening on http://0.0.0.0:4096\nserver password SUPERSECRET\nfatal startup error',
      }),
    (err) => {
      assert.match(err.message, /did not become ready/)
      assert.match(err.message, /fatal startup error/)
      assert.doesNotMatch(err.message, /SUPERSECRET/)
      return true
    }
  )
})

test('requestPairingCode mints one-time link from the target server and rejects bad responses', async () => {
  const pw = generateServePassword()
  const result = await requestPairingCode({
    port: 4097,
    password: pw,
    fetchImpl: async (url, init) => {
      assert.equal(url, 'http://127.0.0.1:4097/api/pair')
      assert.equal(init.method, 'POST')
      assert.equal(init.headers.authorization, basicAuthHeader(pw))
      return new Response(JSON.stringify({ code: 'abc123XYZ', expires_in: 300 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    },
  })
  assert.equal(result.code, 'abc123XYZ')
  assert.equal(result.expiresIn, 300)
  assert.equal(result.pairUrl, 'http://127.0.0.1:4097/auth/connect/abc123XYZ')

  await assert.rejects(
    () =>
      requestPairingCode({
        port: 4097,
        password: pw,
        fetchImpl: async () => new Response('{}', { status: 401 }),
      }),
    /rejected pairing request with HTTP 401/
  )
})

test('sanitizeServerLogs redacts passwords, tokens, and pairing URLs', () => {
  const cleaned = sanitizeServerLogs(
    [
      'server listening on http://0.0.0.0:4096',
      'server password abcdef123456',
      'Authorization: Basic dXNlcjpwYXNz',
      'http://127.0.0.1:4096/auth/connect/secretcode',
      'ghs_secret_github_token',
      'bind failed: address already in use',
    ].join('\n')
  )
  assert.equal(
    cleaned,
    'server listening on http://0.0.0.0:4096\nbind failed: address already in use'
  )
})

test('allocateServePort picks first free port in 48000-48199 and skips active or occupied ports', async () => {
  const port = await allocateServePort({
    sessions: [
      { id: 's1', servePort: 48000, active: true },
      { id: 's2', servePort: 48001, active: false },
    ],
    isSessionActive: (s) => s.active,
    checkPortAvailable: async (candidate) => {
      if (candidate === 48001) throw new Error('EADDRINUSE')
    },
    rangeStart: 48000,
    rangeEnd: 48005,
  })
  assert.equal(port, 48002)

  await assert.rejects(
    () =>
      allocateServePort({
        sessions: [{ id: 's1', servePort: 48000, active: true }],
        isSessionActive: (s) => s.active,
        checkPortAvailable: async () => {
          throw new Error('EADDRINUSE')
        },
        rangeStart: 48000,
        rangeEnd: 48001,
      }),
    /No free GUI serve ports available/
  )
})

test('createOpenCodeSession, sendOpenCodePrompt, and fetchSandboxSessionSummary work with OpenCode v2 API', async () => {
  const pw = generateServePassword()
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body })
    assert.equal(init.headers.authorization, basicAuthHeader(pw))
    if (url.endsWith('/api/session') && init.method === 'POST') {
      return new Response(JSON.stringify({ data: { id: 'ses_demo123' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (url.endsWith('/api/session/ses_demo123/prompt') && init.method === 'POST') {
      return new Response(JSON.stringify({ data: { id: 'msg_1' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (url.endsWith('/api/session?archived=false') && init.method === 'GET') {
      return new Response(
        JSON.stringify({
          data: [{ id: 'ses_demo123', title: 'podverse: feat/demo', time: { updated: 1700000000000 } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    }
    if (url.endsWith('/api/session/active')) {
      return new Response(JSON.stringify({ data: { ses_demo123: { busy: true } } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (url.endsWith('/api/session/ses_demo123/message')) {
      return new Response(
        JSON.stringify({
          data: [
            { type: 'assistant', text: 'PR opened\nserver password SECRET_SHOULD_STRIP' },
            { type: 'user', text: 'Make a harmless test change' },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    }
    return new Response('not found', { status: 404 })
  }

  const created = await createOpenCodeSession({
    port: 48000,
    password: pw,
    title: 'podverse: feat/demo',
    model: { providerID: 'opencode-go', id: 'deepseek-v4.1-flash' },
    fetchImpl,
  })
  assert.equal(created.sessionId, 'ses_demo123')
  const sessionCreate = calls.find(
    (call) => call.url.endsWith('/api/session') && call.method === 'POST'
  )
  assert.deepEqual(JSON.parse(sessionCreate.body), {
    directory: '/workspace',
    title: 'podverse: feat/demo',
    model: { providerID: 'opencode-go', id: 'deepseek-v4.1-flash' },
  })

  const sent = await sendOpenCodePrompt({
    port: 48000,
    password: pw,
    sessionId: created.sessionId,
    text: 'Make a harmless test change',
    fetchImpl,
  })
  assert.equal(sent.messageId, 'msg_1')

  const summary = await fetchSandboxSessionSummary({
    port: 48000,
    password: pw,
    includeMessages: true,
    fetchImpl,
  })
  assert.equal(summary.reachable, true)
  assert.equal(summary.busy, true)
  assert.equal(summary.activeCount, 1)
  assert.equal(summary.sessionCount, 1)
  assert.equal(summary.latestSession.title, 'podverse: feat/demo')
  assert.equal(summary.latestSession.lastUserText, 'Make a harmless test change')
  assert.equal(summary.latestSession.lastAssistantText, 'PR opened')
  assert.equal(summary.archivedCount, 0)
  assert.equal(summary.latestArchivedSession, null)
})

test('fetchSandboxSessionSummary exposes archived-only session evidence with message tails', async () => {
  const pw = generateServePassword()
  const fetchImpl = async (url, init) => {
    assert.equal(init.headers.authorization, basicAuthHeader(pw))
    if (url.endsWith('/api/session?archived=false')) {
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (url.endsWith('/api/session?archived=true')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'ses_archived_demo',
              title: 'podverse: fix/archived-task',
              time: { updated: 1700000000000, archived: 1700000005000 },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    }
    if (url.endsWith('/api/session/active')) {
      return new Response(JSON.stringify({ data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (url.endsWith('/api/session/ses_archived_demo/message')) {
      return new Response(
        JSON.stringify({
          data: [
            { type: 'assistant', text: 'Completed work and PR merged\nserver password SECRET_SHOULD_STRIP' },
            { type: 'user', text: 'Finish the archived task' },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    }
    return new Response('not found', { status: 404 })
  }

  const summary = await fetchSandboxSessionSummary({
    port: 48000,
    password: pw,
    includeMessages: true,
    fetchImpl,
  })
  assert.equal(summary.reachable, true)
  assert.equal(summary.busy, false)
  assert.equal(summary.activeCount, 0)
  assert.equal(summary.sessionCount, 0)
  assert.equal(summary.latestSession, null)
  assert.equal(summary.archivedCount, 1)
  assert.equal(summary.latestArchivedSession.id, 'ses_archived_demo')
  assert.equal(summary.latestArchivedSession.title, 'podverse: fix/archived-task')
  assert.equal(
    summary.latestArchivedSession.updatedAt,
    new Date(1700000000000).toISOString()
  )
  assert.equal(
    summary.latestArchivedSession.archivedAt,
    new Date(1700000005000).toISOString()
  )
  assert.equal(
    summary.latestArchivedSession.lastAssistantText,
    'Completed work and PR merged'
  )
  assert.equal(summary.latestArchivedSession.lastUserText, 'Finish the archived task')
})

test('fetchSandboxSessionSummary degrades gracefully when the archived sessions endpoint fails', async () => {
  const pw = generateServePassword()
  const liveSession = {
    id: 'ses_live',
    title: 'podverse: feat/live',
    time: { updated: 1700000000000 },
  }
  const createFetchImpl = (archivedResponse) => async (url, init) => {
    assert.equal(init.headers.authorization, basicAuthHeader(pw))
    if (url.endsWith('/api/session?archived=false')) {
      return new Response(JSON.stringify({ data: [liveSession] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (url.endsWith('/api/session?archived=true')) {
      if (archivedResponse === 'throw') throw new Error('archived endpoint unavailable')
      return new Response('server error', { status: 500 })
    }
    if (url.endsWith('/api/session/active')) {
      return new Response(JSON.stringify({ data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response('not found', { status: 404 })
  }

  for (const failureMode of ['throw', 'status']) {
    const summary = await fetchSandboxSessionSummary({
      port: 48000,
      password: pw,
      fetchImpl: createFetchImpl(failureMode),
    })
    assert.equal(summary.reachable, true)
    assert.equal(summary.busy, false)
    assert.equal(summary.activeCount, 0)
    assert.equal(summary.sessionCount, 1)
    assert.equal(summary.latestSession.id, 'ses_live')
    assert.equal(summary.latestSession.title, 'podverse: feat/live')
    assert.equal(summary.latestSession.busy, false)
    assert.equal(summary.archivedCount, 0)
    assert.equal(summary.latestArchivedSession, null)
  }
})

test('fetchSandboxSessionSummary keeps non-archived fields separate from archived evidence', async () => {
  const pw = generateServePassword()
  const fetchImpl = async (url, init) => {
    assert.equal(init.headers.authorization, basicAuthHeader(pw))
    if (url.endsWith('/api/session?archived=false')) {
      return new Response(
        JSON.stringify({
          data: [
            { id: 'ses_live_new', title: 'new live', time: { updated: 1700000000000 } },
            { id: 'ses_live_old', title: 'old live', time: { updated: 1600000000000 } },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    }
    if (url.endsWith('/api/session?archived=true')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'ses_archived_old',
              title: 'old archived',
              time: { updated: 1500000000000, archived: 1500000001000 },
            },
            {
              id: 'ses_archived_new',
              title: 'new archived',
              time: { updated: 1650000000000, archived: 1650000000500 },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    }
    if (url.endsWith('/api/session/active')) {
      return new Response(JSON.stringify({ data: { ses_live_new: { busy: true } } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response('not found', { status: 404 })
  }

  const summary = await fetchSandboxSessionSummary({
    port: 48000,
    password: pw,
    fetchImpl,
  })
  assert.equal(summary.reachable, true)
  assert.equal(summary.busy, true)
  assert.equal(summary.activeCount, 1)
  assert.equal(summary.sessionCount, 2)
  assert.equal(summary.latestSession.id, 'ses_live_new')
  assert.equal(summary.latestSession.busy, true)
  assert.equal(summary.archivedCount, 2)
  assert.equal(summary.latestArchivedSession.id, 'ses_archived_new')
  assert.equal(
    summary.latestArchivedSession.archivedAt,
    new Date(1650000000500).toISOString()
  )
})

test('fetchSandboxSessionSummary unreachable default shape includes archived evidence fields', async () => {
  const summary = await fetchSandboxSessionSummary({ port: null, password: null })
  assert.deepEqual(summary, {
    reachable: false,
    busy: false,
    activeCount: 0,
    sessionCount: 0,
    latestSession: null,
    archivedCount: 0,
    latestArchivedSession: null,
  })
})

test('archiveIdleOpenCodeSessions archives idle sessions and skips active, archived, and excluded ones', async () => {
  const pw = generateServePassword()
  const patched = []
  const fetchImpl = async (url, init) => {
    assert.equal(init.headers.authorization, basicAuthHeader(pw))
    if (url.endsWith('/api/session?archived=false') && init.method === 'GET') {
      return new Response(
        JSON.stringify({
          data: [
            { id: 'ses_idle_1', title: 'old idle', time: { updated: 100 } },
            { id: 'ses_busy', title: 'running', time: { updated: 200 } },
            { id: 'ses_archived', title: 'already archived', time: { updated: 300, archived: 300 } },
            { id: 'ses_keep', title: 'excluded', time: { updated: 400 } },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    }
    if (url.endsWith('/api/session/active') && init.method === 'GET') {
      return new Response(JSON.stringify({ data: { ses_busy: { type: 'running' } } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (init.method === 'PATCH' && url.includes('/api/session/')) {
      patched.push({ url, body: JSON.parse(init.body) })
      return new Response(null, { status: 204 })
    }
    return new Response('not found', { status: 404 })
  }

  const result = await archiveIdleOpenCodeSessions({
    port: 48000,
    password: pw,
    excludeSessionIds: ['ses_keep'],
    fetchImpl,
  })
  assert.deepEqual(result.archivedIds, ['ses_idle_1'])
  assert.deepEqual(patched, [
    {
      url: 'http://127.0.0.1:48000/api/session/ses_idle_1',
      body: { archived: true },
    },
  ])
})
