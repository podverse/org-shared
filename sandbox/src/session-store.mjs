import fs from 'node:fs'
import path from 'node:path'
import { getOrgConfigDir } from '../../worktree-env/src/config.mjs'

export function getSandboxStateDir(env = process.env) {
  if (env.ORG_SANDBOX_STATE_DIR && env.ORG_SANDBOX_STATE_DIR.trim() !== '') {
    return path.resolve(env.ORG_SANDBOX_STATE_DIR.trim())
  }
  return path.join(getOrgConfigDir(env), 'sandbox')
}

export function canonicalDirPath(dir) {
  try {
    return fs.realpathSync(dir)
  } catch {
    return path.resolve(dir)
  }
}

export const MAX_LIFECYCLE_PURPOSE_LENGTH = 200
export const LIFECYCLE_LOG_FILENAME = 'lifecycle.log'

export function normalizeLifecyclePurpose(
  purpose,
  maxLength = MAX_LIFECYCLE_PURPOSE_LENGTH
) {
  if (purpose === undefined || purpose === null) return null
  const singleLine = String(purpose)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!singleLine) return null
  return singleLine.slice(0, Math.max(1, maxLength))
}

function defaultCleanupPolicyForOrigin(origin) {
  switch (origin) {
    case 'overseer':
      return 'never'
    case 'dev':
      return 'manual'
    case 'serve':
    case 'spawn':
      return 'session'
    case 'up':
    default:
      return 'ephemeral'
  }
}

export function resolveLifecycleMetadata(state = {}) {
  const safeState = state && typeof state === 'object' ? state : {}
  let origin = safeState.origin
  if (!origin) {
    if (safeState.brokerPort) origin = 'overseer'
    else if (safeState.dev) origin = 'dev'
    else if (safeState.servePort) origin = 'serve'
    else origin = 'up'
  }
  const cleanupPolicy =
    safeState.cleanupPolicy || defaultCleanupPolicyForOrigin(origin)
  const createdAt = safeState.createdAt || safeState.updatedAt || null
  const updatedAt = safeState.updatedAt || safeState.createdAt || null
  const lastActivityAt = safeState.lastActivityAt || updatedAt || createdAt || null
  const purpose = normalizeLifecyclePurpose(safeState.purpose)
  return {
    origin,
    purpose,
    cleanupPolicy,
    createdAt,
    lastActivityAt,
    updatedAt,
    devRunning: Boolean(safeState.dev?.running),
  }
}

function sanitizeLifecycleLogValue(value, maxLength = 500) {
  if (value === undefined || value === null) return null
  const singleLine = String(value)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!singleLine) return null
  return singleLine
    .replace(/ghs_[A-Za-z0-9._-]+/g, '[redacted]')
    .replace(/hvs\.[A-Za-z0-9._-]+/g, '[redacted]')
    .replace(/\bs\.[A-Za-z0-9._-]{8,}/g, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .slice(0, Math.max(1, maxLength))
}

export function appendLifecycleLog(event, state, options = {}) {
  if (!state || typeof state !== 'object') return false
  const safeEvent = sanitizeLifecycleLogValue(event, 80)
  if (!safeEvent) return false
  let env = process.env
  let reason = null
  if (options && typeof options === 'object') {
    if (options.env && typeof options.env === 'object') env = options.env
    else if (options.ORG_SANDBOX_STATE_DIR !== undefined) env = options
    if (options.reason !== undefined) reason = options.reason
  }
  try {
    const dir = getSandboxStateDir(env)
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    const lifecycle = resolveLifecycleMetadata(state)
    const entry = {
      timestamp: new Date().toISOString(),
      event: safeEvent,
      id: state.id || null,
      repo: state.repo || null,
      branch: state.branch || '',
      slot: Number.isInteger(state.slot) ? state.slot : null,
      worktreePath: state.worktreePath || null,
      origin: lifecycle.origin,
      purpose: lifecycle.purpose,
      cleanupPolicy: lifecycle.cleanupPolicy,
    }
    const safeReason = sanitizeLifecycleLogValue(reason, 300)
    if (safeReason) entry.reason = safeReason
    const file = path.join(dir, LIFECYCLE_LOG_FILENAME)
    const fd = fs.openSync(file, 'a', 0o600)
    try {
      fs.writeSync(fd, `${JSON.stringify(entry)}\n`)
      fs.fchmodSync(fd, 0o600)
    } finally {
      fs.closeSync(fd)
    }
    return true
  } catch {
    return false
  }
}

function sessionStatePath(sessionId, env = process.env) {
  return path.join(getSandboxStateDir(env), `${sessionId}.json`)
}

function stoppedSessionStateDir(env = process.env) {
  return path.join(getSandboxStateDir(env), 'stopped-sessions')
}

function stoppedSessionStatePath(sessionId, env = process.env) {
  return path.join(stoppedSessionStateDir(env), `${sessionId}.json`)
}

export function saveSessionState(state, env = process.env) {
  const dir = getSandboxStateDir(env)
  fs.mkdirSync(dir, { recursive: true })
  const file = sessionStatePath(state.id, env)
  const now = new Date().toISOString()
  const payload = { ...state, updatedAt: now }
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 })
  fs.renameSync(tmp, file)
  fs.chmodSync(file, 0o600)
  return payload
}

export function loadSessionState(sessionId, env = process.env) {
  const file = sessionStatePath(sessionId, env)
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

export function touchSessionState(sessionOrId, env = process.env, now = new Date()) {
  const state =
    typeof sessionOrId === 'string' ? loadSessionState(sessionOrId, env) : sessionOrId
  if (!state || typeof state !== 'object' || !state.id) return null
  const at = now instanceof Date ? now : new Date(now)
  return saveSessionState(
    { ...state, lastActivityAt: at.toISOString() },
    env
  )
}

export function deleteSessionState(sessionId, env = process.env) {
  const file = sessionStatePath(sessionId, env)
  try {
    fs.unlinkSync(file)
  } catch (error) {
    if (!error || error.code !== 'ENOENT') throw error
  }
}

export function saveStoppedSessionState(state, env = process.env) {
  if (!state || typeof state.id !== 'string' || !state.id) {
    throw new Error('Cannot save stopped session state without an id')
  }
  const dir = stoppedSessionStateDir(env)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = stoppedSessionStatePath(state.id, env)
  const now = new Date().toISOString()
  const lifecycle = resolveLifecycleMetadata(state)
  const payload = {
    id: state.id,
    repo: state.repo,
    slot: state.slot,
    branch: state.branch || '',
    worktreePath: state.worktreePath,
    containerName: state.containerName || null,
    brokerPort: state.brokerPort || null,
    origin: lifecycle.origin,
    purpose: lifecycle.purpose,
    cleanupPolicy: lifecycle.cleanupPolicy,
    createdAt: lifecycle.createdAt,
    lastActivityAt: lifecycle.lastActivityAt,
    stoppedAt: now,
    updatedAt: now,
  }
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 })
  fs.renameSync(tmp, file)
  fs.chmodSync(file, 0o600)
  return payload
}

export function loadStoppedSessionState(sessionId, env = process.env) {
  const file = stoppedSessionStatePath(sessionId, env)
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

export function deleteStoppedSessionState(sessionId, env = process.env) {
  const file = stoppedSessionStatePath(sessionId, env)
  try {
    fs.unlinkSync(file)
  } catch (error) {
    if (!error || error.code !== 'ENOENT') throw error
  }
}

export function listStoppedSessionStates(env = process.env) {
  const dir = stoppedSessionStateDir(env)
  if (!fs.existsSync(dir)) return []
  const states = []
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith('.json')) continue
    try {
      const state = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))
      if (state && typeof state.id === 'string') states.push(state)
    } catch {
      // ignore corrupt state files
    }
  }
  return states
}

export function deleteStoppedSessionStatesForWorktree(worktreePath, env = process.env) {
  if (!worktreePath) return
  const target = canonicalDirPath(worktreePath)
  for (const state of listStoppedSessionStates(env)) {
    if (!state.worktreePath) continue
    if (canonicalDirPath(state.worktreePath) === target) {
      deleteStoppedSessionState(state.id, env)
    }
  }
}

export function listSessionStates(env = process.env) {
  const dir = getSandboxStateDir(env)
  if (!fs.existsSync(dir)) return []
  const states = []
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith('.json')) continue
    try {
      const state = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))
      if (state && typeof state.id === 'string') states.push(state)
    } catch {
      // ignore corrupt state files
    }
  }
  return states
}

export function findSessionByWorktree(worktreePath, env = process.env) {
  const target = canonicalDirPath(worktreePath)
  const states = listSessionStates(env)
  const matches = states.filter(
    (state) => state.worktreePath && canonicalDirPath(state.worktreePath) === target
  )
  if (matches.length === 0) return null
  matches.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
  return matches[0]
}
