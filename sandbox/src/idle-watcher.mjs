import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { loadSandboxConfig } from './capacity-router.mjs'
import {
  checkPullRequestMerged,
  enforceIdleGuardrails,
} from './guardrails.mjs'
import {
  deleteSessionState,
  listSessionStates,
  loadSessionState,
  saveSessionState,
} from './session-store.mjs'

const CLI_SCRIPT = fileURLToPath(new URL('../bin/org-sandbox.mjs', import.meta.url))

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function startIdleWatcher({ sessionId, env = process.env }) {
  const child = spawn(
    process.execPath,
    [CLI_SCRIPT, '__idle-watch', '--session-id', sessionId],
    {
      detached: true,
      stdio: 'ignore',
      env,
    }
  )
  child.unref()
  return child.pid
}

export function idleWatchIntervalMs(env = process.env) {
  const seconds = Number.parseInt(String(env.SANDBOX_IDLE_WATCH_INTERVAL_SECONDS || ''), 10)
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000
  return 60 * 1000
}

export async function runIdleWatcherLoop({
  sessionId,
  env = process.env,
  sleepImpl = sleep,
  intervalMs = idleWatchIntervalMs(env),
  logger = (message) => process.stderr.write(`org-sandbox: ${message}\n`),
  spawnSyncImpl,
  getAdapterImpl,
}) {
  const resolveAdapter =
    getAdapterImpl || (await import('../adapters/index.mjs')).getAdapter
  while (true) {
    const state = loadSessionState(sessionId, env)
    if (!state) return 0
    const config = loadSandboxConfig(env)
    const actions = await enforceIdleGuardrails({
      states: [state],
      getAdapter: resolveAdapter,
      saveState: (next) => saveSessionState(next, env),
      deleteState: (id) => deleteSessionState(id, env),
      config,
      logger,
      checkPrMerged: (candidate) =>
        checkPullRequestMerged({
          githubRepo: candidate.githubRepo,
          branch: candidate.branch,
          env,
          ...(spawnSyncImpl ? { spawnSyncImpl } : {}),
        }),
    })
    if (actions.length > 0) return 0
    await sleepImpl(intervalMs)
  }
}

export async function reapIdleSessions({
  env = process.env,
  logger = (message) => process.stderr.write(`org-sandbox: ${message}\n`),
  nowMs = Date.now(),
  spawnSyncImpl,
  states,
  getAdapterImpl,
}) {
  const resolveAdapter =
    getAdapterImpl || (await import('../adapters/index.mjs')).getAdapter
  const config = loadSandboxConfig(env)
  const candidates = states || listSessionStates(env)
  return enforceIdleGuardrails({
    states: candidates,
    getAdapter: resolveAdapter,
    saveState: (next) => saveSessionState(next, env),
    deleteState: (id) => deleteSessionState(id, env),
    config,
    nowMs,
    logger,
    checkPrMerged: (candidate) =>
      checkPullRequestMerged({
        githubRepo: candidate.githubRepo,
        branch: candidate.branch,
        env,
        ...(spawnSyncImpl ? { spawnSyncImpl } : {}),
      }),
  })
}
