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
  embedId = null,
  createError = null,
  routedId = 'ses_routed',
} = {}) {
  const calls = []
  let embedCounter = 0
  let signalVersion = 0
  const services = {
    Embeds: {
      Available() {
        return available
      },
      async CreateAsync(options) {
        calls.push(['create', options])
        if (createError) throw createError
        return embedId ?? `embed-${++embedCounter}`
      },
      Close(id) {
        calls.push(['close', id])
      },
    },
    Layout: {
      OpenPanel(panelId, options) {
        calls.push(['openPanel', panelId, options])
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
  const panels = []
  const ctx = {
    GetService(name) {
      return services[name]
    },
    CreateSignal() {
      return {
        Version() {
          return signalVersion
        },
        Fire() {
          signalVersion += 1
          calls.push(['fire'])
        },
      }
    },
    AddPanel(spec) {
      panels.push(spec)
      return { id: spec.id }
    },
    AddLinkHandler(spec) {
      linkHandler = spec
      return { id: spec.id }
    },
  }
  const ui = {
    text(text, props) {
      return { kind: 'text', text, props }
    },
    embed(props) {
      return { kind: 'embed', props }
    },
  }
  return { ctx, calls, panels, ui, getLinkHandler: () => linkHandler }
}

function setup(options = {}) {
  const context = makeContext(options)
  const jobs = []
  registerPairLinkHandler(context.ctx, {
    ui: context.ui,
    spawn(callback) {
      jobs.push(callback())
    },
  })
  return {
    ...context,
    handler: context.getLinkHandler(),
    panel: context.panels[0],
    async flush() {
      await Promise.all(jobs)
    },
  }
}

const renderView = {
  Memo(_key, _version, build) {
    return build()
  },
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

test('opens matching links in an embedded panel for the link session', async () => {
  const { handler, panel, calls, flush } = setup()
  const url = 'http://127.0.0.1:48000/auth/connect/H4gMCQyNNlxKEVY09B6Jxw'

  assert.equal(handler.id, 'pair-link')
  assert.equal(handler.priority, 100)
  assert.equal(handler.match({ href: url }), true)
  assert.equal(handler.exists({ href: url }), true)
  assert.equal(handler.match({ href: 'https://opencode.ai/docs/' }), false)
  assert.equal(panel.id, 'pair-browser')
  assert.equal(panel.transient, true)
  assert.equal(panel.launcher, false)

  handler.open({ href: url, sessionId: 'ses_link' })
  await flush()

  assert.deepEqual(calls, [
    ['create', { url, title: 'Pair Link' }],
    ['fire'],
    ['openPanel', 'pair-browser', { sessionId: 'ses_link' }],
  ])
  assert.deepEqual(panel.render(renderView), {
    kind: 'embed',
    props: { embed: 'embed-1', w: 'full', h: 'full', label: 'Pair link' },
  })
})

test('replaces the previous embed when another pairing link is opened', async () => {
  const { handler, calls, flush } = setup()
  const first = 'http://127.0.0.1:48000/auth/connect/first'
  const second = 'http://127.0.0.1:48001/auth/connect/second'

  handler.open({ href: first, sessionId: 'ses_first' })
  await flush()
  handler.open({ href: second, sessionId: 'ses_second' })
  await flush()

  assert.deepEqual(
    calls.map((call) => call[0]),
    ['create', 'fire', 'openPanel', 'create', 'fire', 'close', 'openPanel']
  )
  assert.deepEqual(calls[5], ['close', 'embed-1'])
  assert.deepEqual(calls[6], ['openPanel', 'pair-browser', { sessionId: 'ses_second' }])
})

test('falls back to the routed session when the link has no session id', async () => {
  const { handler, calls, flush } = setup({ routedId: 'ses_routed' })

  handler.open({ href: 'http://127.0.0.1:4096/auth/connect/abc123' })
  await flush()

  assert.deepEqual(calls, [
    ['create', { url: 'http://127.0.0.1:4096/auth/connect/abc123', title: 'Pair Link' }],
    ['fire'],
    ['openPanel', 'pair-browser', { sessionId: 'ses_routed' }],
  ])
})

test('does not open a link without an active session', async () => {
  const { handler, calls, flush } = setup({ routedId: null })

  handler.open({ href: 'http://127.0.0.1:48000/auth/connect/abc123' })
  await flush()

  assert.equal(calls.length, 1)
  assert.equal(calls[0][0], 'toast')
})

test('shows an error toast when the embed engine is unavailable', async () => {
  const { handler, calls, flush } = setup({ available: false })

  handler.open({
    href: 'http://127.0.0.1:48000/auth/connect/abc123',
    sessionId: 'ses_link',
  })
  await flush()

  assert.equal(calls.length, 1)
  assert.equal(calls[0][0], 'toast')
})

test('shows an error toast when embed creation fails', async () => {
  const { handler, calls, flush } = setup({ createError: new Error('engine failed') })

  handler.open({
    href: 'http://127.0.0.1:48000/auth/connect/abc123',
    sessionId: 'ses_link',
  })
  await flush()

  assert.deepEqual(
    calls.map((call) => call[0]),
    ['create', 'toast']
  )
})

test('closes the embed and clears the panel when the tab closes', async () => {
  const { handler, panel, calls, flush } = setup()
  const url = 'http://127.0.0.1:48000/auth/connect/abc123'
  handler.open({ href: url, sessionId: 'ses_link' })
  await flush()

  calls.length = 0
  panel.onClose()

  assert.deepEqual(
    calls.map((call) => call[0]),
    ['close', 'fire']
  )
  assert.deepEqual(panel.render(renderView), {
    kind: 'text',
    text: 'Open a pairing link to view it here.',
    props: { color: 'text-weak' },
  })
})

test('init.js registers the window plugin through the host plugin API', () => {
  const initPath = path.join(pluginDir, 'init.js')
  const originalLoad = Module._load
  let setup = null
  const uiStub = { embed() {}, text() {} }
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
      if (request === '@opencode/ui') return uiStub
      return originalLoad.call(this, request, parent, isMain)
    }
    delete require.cache[require.resolve(initPath)]
    const half = require(initPath)
    assert.equal(half.half, 'window')
    assert.equal(typeof setup, 'function')

    const context = makeContext()
    setup(context.ctx)
    assert.equal(context.panels.length, 1)
    assert.equal(context.getLinkHandler().id, 'pair-link')
  } finally {
    Module._load = originalLoad
    delete require.cache[require.resolve(initPath)]
  }
})
