import assert from 'node:assert/strict'
import Module from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const pluginDir = path.resolve(import.meta.dirname, '../desktop-plugins/org-pair-link')
const {
  CONTRACT_ID,
  isPairingUrl,
  parsePairingUrl,
  pickLatestSession,
  registerPairLinkApp,
  registerPairLinkHandler,
} = require(path.join(pluginDir, 'pair-link.js'))

function makeHarness({
  fetchHandler,
  openTabResult = 'tab-1',
  listServerImmediately = true,
} = {}) {
  const calls = []
  let publishedEntries = []
  let providedContract = null
  let openTabs = []
  const tabChangedListeners = []

  const appServices = {
    Contracts: {
      Provide(id, value) {
        calls.push(['provide', id])
        providedContract = value
        return { id }
      },
    },
  }

  let serverSourceSpec = null
  const appCtx = {
    GetService(name) {
      return appServices[name]
    },
    AddServerSource(spec) {
      serverSourceSpec = spec
      return {
        SetEntries(entries, ready) {
          publishedEntries = entries.map((e) => ({ ...e }))
          calls.push(['setEntries', entries.map((e) => e.id), ready])
        },
        Withdraw() {
          calls.push(['withdraw'])
        },
      }
    },
  }

  registerPairLinkApp(appCtx)

  const windowServices = {
    Http: {
      async FetchAsync(req) {
        calls.push(['fetch', req.url, Boolean(req.basicAuth), req.method || 'GET', req.json || null])
        if (fetchHandler) return fetchHandler(req)
        if (req.url.includes('/auth/connect/')) {
          return { ok: true, status: 200, json: { token: 'tok_secret' }, text: '' }
        }
        if (req.url.endsWith('/api/session/ses_latest') && req.method === 'PATCH') {
          return { ok: true, status: 204, text: '' }
        }
        if (req.url.endsWith('/api/session?archived=false')) {
          return {
            ok: true,
            status: 200,
            json: {
              data: [
                {
                  id: 'ses_old',
                  title: 'older',
                  time: { updated: 100 },
                },
                {
                  id: 'ses_latest',
                  title: 'podverse: docs/smoke',
                  time: { updated: 200 },
                },
              ],
            },
            text: '',
          }
        }
        return { ok: false, status: 404, text: '' }
      },
    },
    Contracts: {
      Use(id) {
        return {
          Get() {
            return id === CONTRACT_ID ? providedContract : null
          },
        }
      },
    },
    Servers: {
      List() {
        if (!listServerImmediately) return []
        return publishedEntries.map((entry) => ({
          key: `org-pair-link:${entry.id}`,
          name: entry.name,
          state: entry.state,
        }))
      },
      Health(key) {
        if (!listServerImmediately) return null
        return publishedEntries.some((entry) => `org-pair-link:${entry.id}` === key)
          ? { healthy: true }
          : null
      },
      Connect(key) {
        calls.push(['connect', key])
      },
    },
    Tabs: {
      List() {
        return openTabs
      },
      Open(spec) {
        calls.push(['tabsOpen', spec])
        if (!openTabResult) return null
        openTabs.push({
          id: openTabResult,
          server: spec.server,
          sessionId: spec.sessionId,
        })
        return openTabResult
      },
      Changed: {
        Connect(listener) {
          tabChangedListeners.push(listener)
          return { Disconnect() {} }
        },
      },
    },
    Toast: {
      Error(title, message) {
        calls.push(['toast', title, message])
      },
    },
  }

  let linkHandler = null
  const windowCtx = {
    GetService(name) {
      return windowServices[name]
    },
    AddLinkHandler(spec) {
      linkHandler = spec
      return { id: spec.id }
    },
  }

  const jobs = []
  let clockMs = 1000
  registerPairLinkHandler(windowCtx, {
    spawn(callback) {
      jobs.push(callback())
    },
    async wait() {
      return 0
    },
    now: () => clockMs,
    closeGraceMs: 1500,
  })

  return {
    calls,
    handler: linkHandler,
    serverSourceSpec,
    getPublishedEntries: () => publishedEntries,
    advanceClock(ms) {
      clockMs += ms
    },
    setOpenTabs(tabs) {
      openTabs = tabs
      for (const listener of tabChangedListeners) listener()
    },
    async flush() {
      await Promise.all(jobs)
    },
  }
}

test('recognizes local OpenCode pairing links only', () => {
  assert.equal(isPairingUrl('http://127.0.0.1:48000/auth/connect/H4gMCQyNNlxKEVY09B6Jxw'), true)
  assert.equal(isPairingUrl('http://localhost:4096/auth/connect/abc_DEF-123'), true)
  assert.deepEqual(parsePairingUrl('http://127.0.0.1:48000/auth/connect/code123'), {
    href: 'http://127.0.0.1:48000/auth/connect/code123',
    baseUrl: 'http://127.0.0.1:48000',
    port: '48000',
    entryId: 'port-48000',
  })

  for (const value of [
    'https://example.com/auth/connect/abc',
    'http://127.0.0.1.evil.test:48000/auth/connect/abc',
    'http://127.0.0.1/auth/connect/abc',
    'http://127.0.0.1:48000/auth/connect/',
    'http://127.0.0.1:48000/auth/connect/abc?next=1',
    'http://127.0.0.1:48000/auth/connect/abc#frag',
    'http://user:pass@127.0.0.1:48000/auth/connect/abc',
    'https://127.0.0.1:48000/auth/connect/abc',
    'ftp://127.0.0.1:48000/auth/connect/abc',
    'not a url',
    '',
    null,
  ]) {
    assert.equal(isPairingUrl(value), false, String(value))
  }
})

test('pickLatestSession selects newest non-archived session', () => {
  assert.deepEqual(
    pickLatestSession({
      data: [
        { id: 'ses_arch', title: 'archived', archived: true, time: { updated: 999 } },
        { id: 'ses_arch_time', title: 'archived by time', time: { updated: 998, archived: 998 } },
        { id: 'ses_1', title: 'first', time: { updated: 10 } },
        { id: 'ses_2', title: 'second', time: { updated: 20 } },
      ],
    }),
    { id: 'ses_2', title: 'second' }
  )
  assert.equal(pickLatestSession({ data: [] }), null)
})

test('redeems pairing link, registers native server, opens top-level tab, and cleans up on tab close', async () => {
  const { handler, calls, getPublishedEntries, advanceClock, setOpenTabs, flush } = makeHarness()
  const url = 'http://127.0.0.1:48000/auth/connect/H4gMCQyNNlxKEVY09B6Jxw'

  assert.equal(handler.id, 'pair-link')
  assert.equal(handler.match({ href: url }), true)
  assert.equal(handler.exists({ href: url }), true)
  assert.equal(handler.match({ href: 'https://opencode.ai/docs/' }), false)

  handler.open({ href: url })
  await flush()

  assert.deepEqual(getPublishedEntries(), [
    {
      id: 'port-48000',
      name: 'podverse: docs/smoke',
      label: 'Sandbox',
      state: 'ready',
      listed: true,
      managed: false,
      http: { url: 'http://127.0.0.1:48000', password: 'tok_secret' },
    },
  ])
  assert.ok(
    calls.some(
      (c) =>
        c[0] === 'tabsOpen' &&
        c[1].server === 'org-pair-link:port-48000' &&
        c[1].sessionId === 'ses_latest' &&
        c[1].focus === true
    )
  )

  // Tabs.Changed firing before the tab appears in Tabs.List() must not unregister the server.
  setOpenTabs([])
  assert.equal(getPublishedEntries().length, 1)

  // Once the tab is observed in Tabs.List() and then closed after the grace period, clean up.
  setOpenTabs([{ id: 'tab-1', server: 'org-pair-link:port-48000', sessionId: 'ses_latest' }])
  assert.equal(getPublishedEntries().length, 1)

  advanceClock(2000)
  setOpenTabs([])
  await flush()
  assert.deepEqual(getPublishedEntries(), [])
  assert.ok(
    calls.some(
      (c) =>
        c[0] === 'fetch' &&
        c[1] === 'http://127.0.0.1:48000/api/session/ses_latest' &&
        c[2] === true &&
        c[3] === 'PATCH' &&
        c[4]?.archived === true
    )
  )
})

test('replaces existing entry when a port is reused with a new pairing link', async () => {
  let tokenCount = 0
  const { handler, getPublishedEntries, flush } = makeHarness({
    fetchHandler(req) {
      if (req.url.includes('/auth/connect/')) {
        tokenCount += 1
        return { ok: true, status: 200, json: { token: `tok_${tokenCount}` }, text: '' }
      }
      return { ok: true, status: 200, json: { data: [] }, text: '' }
    },
  })

  handler.open({ href: 'http://127.0.0.1:48000/auth/connect/first' })
  await flush()
  handler.open({ href: 'http://127.0.0.1:48000/auth/connect/second' })
  await flush()

  assert.equal(getPublishedEntries().length, 1)
  assert.equal(getPublishedEntries()[0].http.password, 'tok_2')
})

test('shows expired toast on 401 without registering a server', async () => {
  const { handler, calls, getPublishedEntries, flush } = makeHarness({
    fetchHandler() {
      return { ok: false, status: 401, text: '' }
    },
  })

  handler.open({ href: 'http://127.0.0.1:48000/auth/connect/expired' })
  await flush()

  assert.deepEqual(getPublishedEntries(), [])
  assert.ok(calls.some((c) => c[0] === 'toast' && c[1] === 'Pairing link expired'))
})

test('app.js and init.js register through @opencode/plugin', () => {
  const appPath = path.join(pluginDir, 'app.js')
  const initPath = path.join(pluginDir, 'init.js')
  const originalLoad = Module._load
  try {
    Module._load = function load(request, parent, isMain) {
      if (request === '@opencode/plugin') {
        return {
          defineApp(callback) {
            return { half: 'app', setup: callback }
          },
          defineWindow(callback) {
            return { half: 'window', setup: callback }
          },
        }
      }
      return originalLoad.call(this, request, parent, isMain)
    }
    delete require.cache[require.resolve(appPath)]
    delete require.cache[require.resolve(initPath)]
    const appHalf = require(appPath)
    const windowHalf = require(initPath)
    assert.equal(appHalf.half, 'app')
    assert.equal(typeof appHalf.setup, 'function')
    assert.equal(windowHalf.half, 'window')
    assert.equal(typeof windowHalf.setup, 'function')
  } finally {
    Module._load = originalLoad
    delete require.cache[require.resolve(appPath)]
    delete require.cache[require.resolve(initPath)]
  }
})
