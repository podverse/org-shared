import { Plugin } from '@opencode/plugin'

const REFRESH_INTERVAL_MS = 5 * 60_000

/**
 * OpenCode Desktop keeps a saved worktree inventory and only discovers external
 * `git worktree add` checkouts when `/api/worktree/refresh` is called. Keep the
 * inventory fresh for org-shared so new sibling worktrees show up without a
 * manual refresh.
 */
export default Plugin.define({
  id: 'org-shared.worktree-refresh',
  async setup(ctx) {
    const projectID = ctx.location.project.id
    let stopped = false

    const refresh = async () => {
      if (stopped) return
      try {
        await ctx.worktree.refresh({ projectID })
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        console.warn(`[org-shared.worktree-refresh] refresh failed: ${detail}`)
      }
    }

    const kickoff = setTimeout(() => {
      void refresh()
    }, 1_000)
    const timer = setInterval(() => {
      void refresh()
    }, REFRESH_INTERVAL_MS)

    return () => {
      stopped = true
      clearTimeout(kickoff)
      clearInterval(timer)
    }
  },
})
