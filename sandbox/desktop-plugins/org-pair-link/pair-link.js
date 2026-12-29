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
  const Embeds = ctx.GetService('Embeds')
  const Layout = ctx.GetService('Layout')
  const Sessions = ctx.GetService('Sessions')
  const Toast = ctx.GetService('Toast')
  const ui = runtime.ui
  const changed = ctx.CreateSignal()
  let activeEmbed = null
  const spawn =
    runtime.spawn ||
    ((callback) => {
      if (typeof task !== 'undefined' && task && typeof task.spawn === 'function') {
        return task.spawn(callback)
      }
      return Promise.resolve().then(callback)
    })

  function closeEmbed() {
    const id = activeEmbed
    activeEmbed = null
    if (id) Embeds?.Close?.(id)
    changed.Fire()
  }

  ctx.AddPanel({
    id: 'pair-browser',
    title: 'Pair Link',
    description: 'Embedded OpenCode pairing link',
    transient: true,
    launcher: false,
    wide: true,
    render: (view) => {
      const embed = activeEmbed
      return view.Memo('pair-link', `${embed || 'empty'}:${changed.Version()}`, () => {
        if (!embed) {
          return ui.text('Open a pairing link to view it here.', { color: 'text-weak' })
        }
        return ui.embed({ embed, w: 'full', h: 'full', label: 'Pair link' })
      })
    },
    onClose: closeEmbed,
  })

  return ctx.AddLinkHandler({
    id: 'pair-link',
    priority: 100,
    match: (link) => Boolean(link && isPairingUrl(link.href)),
    exists: (link) => Boolean(link && isPairingUrl(link.href)),
    open: (link) => {
      const sessionId = link.sessionId || Sessions?.Routed?.()?.id || null
      if (!sessionId) {
        Toast?.Error?.('Pairing link not opened', 'There is no active session for the link.')
        return
      }
      spawn(async () => {
        if (!Embeds?.Available?.()) {
          Toast?.Error?.(
            'Pairing link not opened',
            'The embedded browser is unavailable in this build or window.'
          )
          return
        }
        try {
          const embedId = await Embeds.CreateAsync({ url: link.href, title: 'Pair Link' })
          if (!embedId) {
            Toast?.Error?.(
              'Pairing link not opened',
              'OpenCode could not create an embedded browser panel for the pairing URL.'
            )
            return
          }
          const previous = activeEmbed
          activeEmbed = embedId
          changed.Fire()
          if (previous) Embeds?.Close?.(previous)
          Layout?.OpenPanel?.('pair-browser', {
            sessionId,
            ...(link.background ? { background: true } : {}),
          })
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
