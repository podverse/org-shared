// Close a session's TUI tab when it is archived (including via @abcarchive).
export default {
  id: "org.archive-tab-close",
  setup(context) {
    return context.data.on("session.archived", (event) => {
      const sessionID = event.data.sessionID
      if (typeof sessionID === "string" && sessionID.length > 0) {
        context.ui.tabs.close(sessionID)
      }
    })
  },
}
