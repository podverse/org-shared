import { spawnSync } from 'node:child_process'

export const DEFAULT_IDLE_TIMEOUT_MINUTES = 20
export const DEFAULT_IDLE_TEARDOWN_DAYS = 7

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

export function sessionLastActivityMs(state) {
  const timestamp = Date.parse(state?.lastActivityAt || state?.updatedAt || state?.createdAt || '')
  return Number.isFinite(timestamp) ? timestamp : 0
}

export function touchSessionActivity(state, nowMs = Date.now()) {
  return { ...state, lastActivityAt: new Date(nowMs).toISOString() }
}

export function evaluateGuardrailAction(
  state,
  {
    nowMs = Date.now(),
    idleTimeoutMinutes = DEFAULT_IDLE_TIMEOUT_MINUTES,
    idleTeardownDays = DEFAULT_IDLE_TEARDOWN_DAYS,
    prMerged = false,
    isAlive = isProcessAlive,
  } = {}
) {
  if (!state || state.mode !== 'cloud' || state.destroyedAt) return 'none'
  if (Number.isInteger(state.activeExecPid) && isAlive(state.activeExecPid)) return 'none'
  if (prMerged) return 'destroy'

  const lastActivity = sessionLastActivityMs(state)
  if (lastActivity <= 0) return 'none'
  const idleMs = Math.max(0, nowMs - lastActivity)
  const teardownMs = idleTeardownDays * 24 * 60 * 60 * 1000
  if (idleMs >= teardownMs) return 'destroy'
  if (state.stoppedAt) return 'none'
  if (idleMs >= idleTimeoutMinutes * 60 * 1000) return 'stop'
  return 'none'
}

export function checkPullRequestMerged({
  githubRepo,
  branch,
  env = process.env,
  spawnSyncImpl = spawnSync,
} = {}) {
  if (!githubRepo || !branch) return false
  const result = spawnSyncImpl(
    'gh',
    ['pr', 'view', branch, '--repo', githubRepo, '--json', 'state', '--jq', '.state'],
    {
      encoding: 'utf8',
      timeout: 15000,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  )
  if (result.error || result.status !== 0) return false
  return String(result.stdout || '').trim().toUpperCase() === 'MERGED'
}

export async function enforceIdleGuardrails({
  states,
  getAdapter,
  saveState,
  deleteState,
  config,
  nowMs = Date.now(),
  isAlive = isProcessAlive,
  checkPrMerged = () => false,
  logger = () => {},
  adapters: adaptersOverride,
}) {
  const actions = []
  for (const state of states) {
    if (!state || state.mode !== 'cloud' || state.destroyedAt) continue
    const prMerged = checkPrMerged(state)
    const action = evaluateGuardrailAction(state, {
      nowMs,
      idleTimeoutMinutes: config.idleTimeoutMinutes,
      idleTeardownDays: config.idleTeardownDays,
      prMerged,
      isAlive,
    })
    if (action === 'none') continue

    const adapterName = state.adapter || config.cloudAdapter || 'coder'
    const adapter = adaptersOverride?.[adapterName] || getAdapter(adapterName)
    try {
      if (action === 'stop') {
        await adapter.stop(state, { quiet: true })
        const next = {
          ...state,
          stoppedAt: new Date(nowMs).toISOString(),
          stopReason: 'idle-timeout',
          updatedAt: new Date(nowMs).toISOString(),
        }
        saveState(next)
        logger(`Stopped idle cloud workspace ${state.id} (${state.worktreePath})`)
        actions.push({ id: state.id, action: 'stop', reason: 'idle-timeout' })
      } else if (action === 'destroy') {
        const reason = prMerged ? 'pr-merged' : 'idle-teardown'
        await adapter.destroy(state, { quiet: true })
        deleteState(state.id)
        logger(`Destroyed cloud workspace ${state.id} (${reason})`)
        actions.push({ id: state.id, action: 'destroy', reason })
      }
    } catch (error) {
      logger(`Guardrail ${action} failed for ${state.id}: ${error.message}`)
    }
  }
  return actions
}
