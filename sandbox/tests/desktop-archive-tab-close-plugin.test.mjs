import assert from 'node:assert/strict'
import Module from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const pluginDir = path.resolve(import.meta.dirname, '../desktop-plugins/org-archive-tab-close')
const {
  ARCHIVED_EVENT,
  closeArchivedSessionTabs,
  registerArchiveTabClose,
} = require(path.join(pluginDir, 'archive-tab-close.js'))

function makeHarness(initialTabs) {
  const registrations = []
  const closed = []
  let openTabs = initialTabs.map((tab) => ({ ...tab }))
  let eventHandler = null

  const services = {
    Server: {
      OnEvent(type, options) {
        registrations.push({ type, options })
        return {
          Connect(handler) {
            eventHandler = handler
            return { Disconnect() {} }
          },
        }
      },
    },
    Tabs: {
      List() {
        return openTabs.slice()
      },
      Close(tabId) {
        closed.push(tabId)
        openTabs = openTabs.filter((tab) => tab.id !== tabId)
      },
    },
  }

  registerArchiveTabClose({
    GetService(name) {
      return services[name]
    },
  })

  return {
    registrations,
    closed,
    emit(event) {
      assert.ok(eventHandler, 'event handler was not registered')
      eventHandler(event)
    },
    remainingTabs() {
      return openTabs.map((tab) => tab.id)
    },
  }
}

test('subscribes to session.archived across all connected servers', () => {
  const { registrations } = makeHarness([])
  assert.deepEqual(registrations, [
    { type: ARCHIVED_EVENT, options: { allServers: true } },
  ])
  assert.equal(ARCHIVED_EVENT, 'session.archived')
})

test('closes matching session tabs for the archived session and server only', () => {
  const harness = makeHarness([
    {
      id: 'tab-a',
      kind: 'session',
      server: 'org-pair-link:port-48001',
      sessionId: 'ses_archived',
    },
    {
      id: 'tab-a-copy',
      kind: 'session',
      server: 'org-pair-link:port-48001',
      sessionId: 'ses_archived',
    },
    {
      id: 'tab-b',
      kind: 'session',
      server: 'org-pair-link:port-48002',
      sessionId: 'ses_archived',
    },
    {
      id: 'tab-c',
      kind: 'session',
      server: 'org-pair-link:port-48001',
      sessionId: 'ses_other',
    },
    {
      id: 'tab-draft',
      kind: 'draft',
      server: 'org-pair-link:port-48001',
      sessionId: 'ses_archived',
    },
  ])

  harness.emit({
    type: 'session.archived',
    serverId: 'org-pair-link:port-48001',
    server: 'org-pair-link:port-48001',
    data: { sessionID: 'ses_archived' },
  })
  assert.deepEqual(harness.closed, ['tab-a', 'tab-a-copy'])
  assert.deepEqual(harness.remainingTabs(), ['tab-b', 'tab-c', 'tab-draft'])

  harness.emit({
    type: 'session.archived',
    serverId: 'org-pair-link:port-48002',
    data: { sessionID: 'ses_archived' },
  })
  assert.deepEqual(harness.closed, ['tab-a', 'tab-a-copy', 'tab-b'])
  assert.deepEqual(harness.remainingTabs(), ['tab-c', 'tab-draft'])
})

test('uses the server alias and falls back when the event has no server key', () => {
  const harness = makeHarness([
    {
      id: 'tab-a',
      kind: 'session',
      server: 'server-a',
      sessionId: 'ses_1',
    },
    {
      id: 'tab-b',
      kind: 'session',
      server: 'server-b',
      sessionId: 'ses_1',
    },
    {
      id: 'tab-c',
      kind: 'session',
      server: 'server-a',
      sessionId: 'ses_2',
    },
  ])

  harness.emit({
    type: 'session.archived',
    server: 'server-a',
    data: { sessionID: 'ses_1' },
  })
  assert.deepEqual(harness.closed, ['tab-a'])

  harness.emit({
    type: 'session.archived',
    data: { sessionID: 'ses_2' },
  })
  assert.deepEqual(harness.closed, ['tab-a', 'tab-c'])
  assert.deepEqual(harness.remainingTabs(), ['tab-b'])
})

test('ignores events without a session id', () => {
  const harness = makeHarness([
    {
      id: 'tab-a',
      kind: 'session',
      server: 'server-a',
      sessionId: 'ses_1',
    },
  ])

  harness.emit({ type: 'session.archived', serverId: 'server-a', data: {} })
  harness.emit({ type: 'session.archived', serverId: 'server-a' })
  assert.deepEqual(harness.closed, [])
  assert.deepEqual(harness.remainingTabs(), ['tab-a'])
})

test('helper returns the number of closed tabs', () => {
  const closed = []
  const count = closeArchivedSessionTabs(
    { serverId: 'server-a', data: { sessionID: 'ses_1' } },
    [
      { id: 'tab-a', kind: 'session', server: 'server-a', sessionId: 'ses_1' },
      { id: 'tab-b', kind: 'session', server: 'server-b', sessionId: 'ses_1' },
    ],
    (tabId) => closed.push(tabId)
  )
  assert.equal(count, 1)
  assert.deepEqual(closed, ['tab-a'])
})

test('init.js registers as a window half through @opencode/plugin', () => {
  const initPath = path.join(pluginDir, 'init.js')
  const originalLoad = Module._load
  try {
    Module._load = function load(request, parent, isMain) {
      if (request === '@opencode/plugin') {
        return {
          defineWindow(callback) {
            return { half: 'window', setup: callback }
          },
        }
      }
      return originalLoad.call(this, request, parent, isMain)
    }
    delete require.cache[require.resolve(initPath)]
    const windowHalf = require(initPath)
    assert.equal(windowHalf.half, 'window')
    assert.equal(typeof windowHalf.setup, 'function')
  } finally {
    Module._load = originalLoad
    delete require.cache[require.resolve(initPath)]
  }
})
