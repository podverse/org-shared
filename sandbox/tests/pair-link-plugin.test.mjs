import assert from 'node:assert/strict'
import Module from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const pluginDir = path.resolve(import.meta.dirname, '../desktop-plugins/org-pair-link')
const { isPairingUrl, registerPairLinkHandler } = require(path.join(pluginDir, 'pair-link.js'))

function makeContext({
  available = true,
  openResult = { id: 'tab-1' },
  routedId = 'ses_routed',
  browserContract = null,
} = {}) {
  const calls = []
  const services = {
    Browser: {
      Available() {
        return available
      },
      Prepare(seconds) {
        calls.push(['prepare', seconds])
      },
      async OpenAsync(spec) {
        calls.push(['open', spec])
        return openResult
      },
    },
    Contracts: {
      Use(id) {
        calls.push(['contractUse', id])
        return {
          Get() {
            return browserContract
          },
        }
      },
    },
    Sessions: {
      Routed() {
        return routedId ? { id: routedId } : null
      },
    },
    Toast: {
      Error(title, message) {
        calls.push(['toast', title, message])
      },
    },
  }
  let linkHandler = null
  const ctx = {
    GetService(name) {
      return services[name]
    },
    AddLinkHandler(spec) {
      linkHandler = spec
      return { id: spec.id }
    },
  }
  return { ctx, calls, getLinkHandler: () => linkHandler }
}

test('recognizes local OpenCode pairing links only', () => {
  assert.equal(isPairingUrl('http://127.0.0.1:48000/auth/connect/H4gMCQyNNlxKEVY09B6Jxw'), true)
  assert.equal(isPairingUrl('http://localhost:4096/auth/connect/abc_DEF-123'), true)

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

test('opens matching links in the embedded browser for the link session', async () => {
  const { ctx, calls, getLinkHandler } = makeContext()
  const jobs = []
  registerPairLinkHandler(ctx, {
    spawn(callback) {
      jobs.push(callback())
    },
  })

  const handler = getLinkHandler()
  const url = 'http://127.0.0.1:48000/auth/connect/H4gMCQyNNlxKEVY09B6Jxw'
  assert.equal(handler.id, 'pair-link')
  assert.equal(handler.match({ href: url }), true)
  assert.equal(handler.exists({ href: url }), true)
  assert.equal(handler.match({ href: 'https://opencode.ai/docs/' }), false)

  handler.open({ href: url, sessionId: 'ses_link' })
  await Promise.all(jobs)

  assert.deepEqual(calls, [
    ['contractUse', 'browser'],
    ['prepare', 5],
    ['open', { url, sessionId: 'ses_link' }],
  ])
})

test('uses the browser contract for remote sandbox sessions before Browser.OpenAsync', async () => {
  const contractCalls = []
  const browserContract = {
    canOpen(sessionId, url) {
      contractCalls.push(['canOpen', sessionId, url])
      return true
    },
    open(sessionId, url) {
      contractCalls.push(['contractOpen', sessionId, url])
    },
  }
  const { ctx, calls, getLinkHandler } = makeContext({ browserContract })
  const jobs = []
  registerPairLinkHandler(ctx, {
    spawn(callback) {
      jobs.push(callback())
    },
  })

  const url = 'http://127.0.0.1:48000/auth/connect/H4gMCQyNNlxKEVY09B6Jxw'
  getLinkHandler().open({ href: url, sessionId: 'ses_link' })
  await Promise.all(jobs)

  assert.deepEqual(contractCalls, [
    ['canOpen', 'ses_link', url],
    ['contractOpen', 'ses_link', url],
  ])
  assert.deepEqual(
    calls.map((call) => call[0]),
    ['contractUse', 'prepare']
  )
})

test('falls back to the routed session when the link has no session id', async () => {
  const { ctx, calls, getLinkHandler } = makeContext({ routedId: 'ses_routed' })
  const jobs = []
  registerPairLinkHandler(ctx, {
    spawn(callback) {
      jobs.push(callback())
    },
  })

  getLinkHandler().open({ href: 'http://127.0.0.1:4096/auth/connect/abc123' })
  await Promise.all(jobs)

  assert.deepEqual(calls, [
    ['contractUse', 'browser'],
    ['prepare', 5],
    ['open', { url: 'http://127.0.0.1:4096/auth/connect/abc123', sessionId: 'ses_routed' }],
  ])
})

test('shows an error toast when the embedded browser is unavailable', async () => {
  const { ctx, calls, getLinkHandler } = makeContext({ available: false })
  const jobs = []
  registerPairLinkHandler(ctx, {
    spawn(callback) {
      jobs.push(callback())
    },
  })

  getLinkHandler().open({
    href: 'http://127.0.0.1:48000/auth/connect/abc123',
    sessionId: 'ses_link',
  })
  await Promise.all(jobs)

  assert.deepEqual(
    calls.map((call) => call[0]),
    ['contractUse', 'toast']
  )
})

test('shows an error toast when the browser pane declines to open', async () => {
  const { ctx, calls, getLinkHandler } = makeContext({ openResult: null })
  const jobs = []
  registerPairLinkHandler(ctx, {
    spawn(callback) {
      jobs.push(callback())
    },
  })

  getLinkHandler().open({
    href: 'http://127.0.0.1:48000/auth/connect/abc123',
    sessionId: 'ses_link',
  })
  await Promise.all(jobs)

  assert.deepEqual(
    calls.map((call) => call[0]),
    ['contractUse', 'prepare', 'open', 'toast']
  )
})

test('init.js registers the window plugin through the host plugin API', () => {
  const initPath = path.join(pluginDir, 'init.js')
  const originalLoad = Module._load
  let setup = null
  try {
    Module._load = function load(request, parent, isMain) {
      if (request === '@opencode/plugin') {
        return {
          defineWindow(callback) {
            setup = callback
            return { half: 'window', setup: callback }
          },
        }
      }
      return originalLoad.call(this, request, parent, isMain)
    }
    delete require.cache[require.resolve(initPath)]
    const half = require(initPath)
    assert.equal(half.half, 'window')
    assert.equal(typeof setup, 'function')
  } finally {
    Module._load = originalLoad
    delete require.cache[require.resolve(initPath)]
  }
})
