'use strict'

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

function registerPairLinkHandler(ctx, runtime = {}) {
  const Browser = ctx.GetService('Browser')
  const Contracts = ctx.GetService('Contracts')
  const Sessions = ctx.GetService('Sessions')
  const Toast = ctx.GetService('Toast')
  const spawn =
    runtime.spawn ||
    ((callback) => {
      if (typeof task !== 'undefined' && task && typeof task.spawn === 'function') {
        return task.spawn(callback)
      }
      return Promise.resolve().then(callback)
    })

  return ctx.AddLinkHandler({
    id: 'pair-link',
    priority: 100,
    match: (link) => Boolean(link && isPairingUrl(link.href)),
    exists: (link) => Boolean(link && isPairingUrl(link.href)),
    open: (link) => {
      const sessionId = link.sessionId || Sessions?.Routed?.()?.id || null
      spawn(async () => {
        if (sessionId) {
          try {
            const browserContract = Contracts?.Use?.('browser')?.Get?.()
            if (browserContract?.canOpen?.(sessionId, link.href)) {
              Browser?.Prepare?.(5)
              browserContract.open(sessionId, link.href)
              return
            }
          } catch {
            // Fall through to the Browser service below.
          }
        }
        if (!Browser?.Available?.()) {
          Toast?.Error?.(
            'Pairing link not opened',
            'The embedded browser is unavailable in this build or window.'
          )
          return
        }
        Browser?.Prepare?.(5)
        try {
          const tab = await Browser.OpenAsync({
            url: link.href,
            ...(sessionId ? { sessionId } : {}),
          })
          if (!tab) {
            Toast?.Error?.(
              'Pairing link not opened',
              'OpenCode could not open the pairing URL in an embedded browser tab.'
            )
          }
        } catch (error) {
          Toast?.Error?.(
            'Pairing link not opened',
            error?.message ? String(error.message) : String(error)
          )
        }
      })
    },
  })
}

module.exports = { isPairingUrl, registerPairLinkHandler }
