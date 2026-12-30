'use strict'

const ARCHIVED_EVENT = 'session.archived'

function closeArchivedSessionTabs(event, tabs, close) {
  const sessionId = event?.data?.sessionID
  if (typeof sessionId !== 'string' || sessionId.length === 0) return 0

  const serverId =
    typeof event.serverId === 'string' && event.serverId.length > 0
      ? event.serverId
      : typeof event.server === 'string' && event.server.length > 0
        ? event.server
        : null

  let closed = 0
  for (const tab of tabs || []) {
    if (!tab || tab.kind !== 'session' || tab.sessionId !== sessionId) continue
    if (serverId && tab.server !== serverId) continue
    if (typeof tab.id !== 'string' || tab.id.length === 0) continue
    close(tab.id)
    closed += 1
  }
  return closed
}

function registerArchiveTabClose(ctx) {
  const Server = ctx.GetService('Server')
  const Tabs = ctx.GetService('Tabs')

  Server.OnEvent(ARCHIVED_EVENT, { allServers: true }).Connect((event) => {
    const tabs = typeof Tabs?.List === 'function' ? Tabs.List() : []
    closeArchivedSessionTabs(event, tabs, (tabId) => Tabs.Close(tabId))
  })
}

module.exports = {
  ARCHIVED_EVENT,
  closeArchivedSessionTabs,
  registerArchiveTabClose,
}
