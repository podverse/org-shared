'use strict'

const PLUGIN_ID = 'org-pair-link'
const CONTRACT_ID = 'org-pair-link'
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost'])
const PAIR_PATH_RE = /^\/auth\/connect\/[A-Za-z0-9_-]+$/

function isPairingUrl(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) {
    return false
  }
  let url
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.protocol !== 'http:') return false
  if (!LOOPBACK_HOSTS.has(url.hostname)) return false
  if (!url.port) return false
  if (url.username || url.password) return false
  if (url.search || url.hash) return false
  return PAIR_PATH_RE.test(url.pathname)
}

function parsePairingUrl(value) {
  if (!isPairingUrl(value)) return null
  const url = new URL(value)
  return {
    href: value,
    baseUrl: url.origin,
    port: url.port,
    entryId: `port-${url.port}`,
  }
}

function pickLatestSession(payload) {
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : []
  const candidates = list.filter(
    (item) => item && typeof item.id === 'string' && !item.archived && !item.time?.archived
  )
  if (candidates.length === 0) return null
  candidates.sort((a, b) => {
    const aTime = Number(a?.time?.updated || a?.updatedAt || 0)
    const bTime = Number(b?.time?.updated || b?.updatedAt || 0)
    return bTime - aTime
  })
  const latest = candidates[0]
  return {
    id: latest.id,
    title: typeof latest.title === 'string' && latest.title.trim() ? latest.title.trim() : null,
  }
}

function registerPairLinkApp(ctx) {
  const Contracts = ctx.GetService('Contracts')
  const entries = new Map()

  const source = ctx.AddServerSource({
    id: 'sandboxes',
    title: 'Org Sandboxes',
    order: 20,
    remove: (id) => {
      if (entries.delete(id)) {
        publish()
      }
    },
  })

  function publish() {
    const list = Array.from(entries.values())
    list.sort((a, b) => a.name.localeCompare(b.name))
    source.SetEntries(list, true)
  }

  publish()

  const api = {
    register(spec) {
      if (!spec || typeof spec.id !== 'string' || !spec.id) {
        throw new Error('Server entry id is required')
      }
      if (typeof spec.url !== 'string' || !spec.url) {
        throw new Error('Server entry url is required')
      }
      entries.set(spec.id, {
        id: spec.id,
        name: typeof spec.name === 'string' && spec.name.trim() ? spec.name.trim() : spec.id,
        label: 'Sandbox',
        state: 'ready',
        listed: true,
        managed: false,
        http: {
          url: spec.url,
          ...(spec.password ? { password: spec.password } : {}),
        },
      })
      publish()
      return `${PLUGIN_ID}:${spec.id}`
    },
    unregister(id) {
      if (entries.delete(id)) {
        publish()
        return true
      }
      return false
    },
  }

  Contracts.Provide(CONTRACT_ID, api)
  return { source, api }
}

function registerPairLinkHandler(ctx, runtime = {}) {
  const Http = ctx.GetService('Http')
  const Contracts = ctx.GetService('Contracts')
  const Tabs = ctx.GetService('Tabs')
  const Servers = ctx.GetService('Servers')
  const Toast = ctx.GetService('Toast')

  const spawn =
    runtime.spawn ||
    ((callback) => {
      if (typeof task !== 'undefined' && task && typeof task.spawn === 'function') {
        return task.spawn(callback)
      }
      return Promise.resolve().then(callback)
    })
  const wait =
    runtime.wait ||
    ((seconds) => {
      if (typeof task !== 'undefined' && task && typeof task.wait === 'function') {
        return task.wait(seconds)
      }
      return Promise.resolve(seconds)
    })

  const now = runtime.now || (() => Date.now())
  const closeGraceMs = typeof runtime.closeGraceMs === 'number' ? runtime.closeGraceMs : 1500

  // Tracks sandbox servers opened by this window so closing the last tab removes the server entry.
  const trackedServers = new Map()

  function syncTrackedTabs() {
    if (trackedServers.size === 0) return
    const openTabs = Tabs?.List?.() || []
    const openServers = new Set(openTabs.map((tab) => tab?.server).filter(Boolean))
    const registry = Contracts?.Use?.(CONTRACT_ID)?.Get?.()

    for (const [serverKey, info] of trackedServers.entries()) {
      if (openServers.has(serverKey)) {
        info.sawTab = true
        continue
      }
      if (info.sawTab && now() - info.openedAt >= closeGraceMs) {
        trackedServers.delete(serverKey)
        registry?.unregister?.(info.entryId)
        if (info.sessionId && info.baseUrl && info.token) {
          spawn(async () => {
            try {
              await Http.FetchAsync({
                url: `${info.baseUrl}/api/session/${encodeURIComponent(info.sessionId)}`,
                method: 'PATCH',
                basicAuth: { user: 'opencode', password: info.token },
                headers: { accept: 'application/json' },
                json: { archived: true },
                timeout: 5,
              })
            } catch {
              // Best-effort archive; the worktree and session remain intact either way.
            }
          })
        }
      }
    }
  }

  Tabs?.Changed?.Connect?.(syncTrackedTabs)

  async function waitForTabListed(serverKey) {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const list = Tabs?.List?.() || []
      if (list.some((tab) => tab && tab.server === serverKey)) {
        return true
      }
      await wait(0.1)
    }
    return false
  }

  async function openServerTab(serverKey, sessionId, focus) {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const health = Servers?.Health?.(serverKey)
      const list = Servers?.List?.() || []
      const listed = list.some((item) => item && item.key === serverKey)
      if (listed && (!Servers?.Health || health?.healthy)) {
        const tabId = Tabs?.Open?.({
          server: serverKey,
          ...(sessionId ? { sessionId } : {}),
          focus,
        })
        if (tabId) {
          const entry = trackedServers.get(serverKey)
          if (entry && (await waitForTabListed(serverKey))) {
            entry.sawTab = true
          }
          return tabId
        }
      }
      await wait(0.1)
    }
    return null
  }

  return ctx.AddLinkHandler({
    id: 'pair-link',
    priority: 100,
    match: (link) => Boolean(link && isPairingUrl(link.href)),
    exists: (link) => Boolean(link && isPairingUrl(link.href)),
    open: (link) => {
      const parsed = parsePairingUrl(link?.href)
      if (!parsed) return
      spawn(async () => {
        const registry = Contracts?.Use?.(CONTRACT_ID)?.Get?.()
        if (!registry?.register) {
          Toast?.Error?.(
            'Pairing link not opened',
            'The Org Pair Link server registry is not ready. Reload the plugin and try again.'
          )
          return
        }

        let token = ''
        try {
          const redeem = await Http.FetchAsync({
            url: parsed.href,
            method: 'GET',
            headers: { accept: 'application/json' },
            timeout: 10,
          })
          if (redeem.status === 401) {
            Toast?.Error?.(
              'Pairing link expired',
              'This pairing link expired or was already used. Ask abcagentmanager for a fresh link.'
            )
            return
          }
          if (!redeem.ok) {
            Toast?.Error?.(
              'Pairing link failed',
              redeem.error || `Sandbox returned HTTP ${redeem.status}.`
            )
            return
          }
          const payload = redeem.json || (redeem.text ? JSON.parse(redeem.text) : null)
          token = typeof payload?.token === 'string' ? payload.token.trim() : ''
          if (!token) {
            Toast?.Error?.(
              'Pairing link failed',
              'Sandbox did not return a session token.'
            )
            return
          }
        } catch (error) {
          Toast?.Error?.(
            'Pairing link failed',
            error?.message ? String(error.message) : String(error)
          )
          return
        }

        let sessionId = null
        let serverName = `Sandbox :${parsed.port}`
        try {
          const sessionsRes = await Http.FetchAsync({
            url: `${parsed.baseUrl}/api/session?archived=false`,
            method: 'GET',
            basicAuth: { user: 'opencode', password: token },
            headers: { accept: 'application/json' },
            timeout: 5,
          })
          if (sessionsRes.ok) {
            const payload =
              sessionsRes.json || (sessionsRes.text ? JSON.parse(sessionsRes.text) : null)
            const latest = pickLatestSession(payload)
            if (latest) {
              sessionId = latest.id
              if (latest.title) serverName = latest.title
            }
          }
        } catch {
          // Best-effort session lookup; we can still open the server without a session ID.
        }

        const serverKey = registry.register({
          id: parsed.entryId,
          name: serverName,
          url: parsed.baseUrl,
          password: token,
        })

        trackedServers.set(serverKey, {
          entryId: parsed.entryId,
          baseUrl: parsed.baseUrl,
          token,
          sessionId,
          sawTab: false,
          openedAt: now(),
        })

        const tabId = await openServerTab(serverKey, sessionId, !link.background)
        if (!tabId) {
          Servers?.Connect?.(serverKey)
          Toast?.Error?.(
            'Sandbox registered',
            `Registered ${serverName}, but could not open its tab automatically. Open it from Settings → Servers.`
          )
        }
      })
    },
  })
}

module.exports = {
  CONTRACT_ID,
  PLUGIN_ID,
  isPairingUrl,
  parsePairingUrl,
  pickLatestSession,
  registerPairLinkApp,
  registerPairLinkHandler,
}
