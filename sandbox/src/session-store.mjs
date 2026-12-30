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
  const payload = {
    id: state.id,
    repo: state.repo,
    slot: state.slot,
    branch: state.branch || '',
    worktreePath: state.worktreePath,
    containerName: state.containerName || null,
    brokerPort: state.brokerPort || null,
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
