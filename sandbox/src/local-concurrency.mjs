import fs from 'node:fs'
import path from 'node:path'
import { loadWorkstationConfig, parseEnvFile } from '../../worktree-env/src/config.mjs'
import { isProcessAlive, withDirLock } from '../../worktree-env/src/lock.mjs'
import { dockerContainerRunning } from './docker.mjs'
import { getSandboxStateDir, listSessionStates } from './session-store.mjs'

export const SANDBOX_MAX_LOCAL_SANDBOXES_ENV = 'SANDBOX_MAX_LOCAL_SANDBOXES'
export const DEFAULT_MAX_LOCAL_SANDBOXES = 4

const RESERVATIONS_DIR_NAME = 'local-capacity-reservations'
const LOCK_DIR_NAME = 'local-capacity.lock'
const MAX_RESERVATION_AGE_MS = 60 * 60 * 1000

export class LocalSandboxCapacityError extends Error {
  constructor(message, capacity) {
    super(message)
    this.name = 'LocalSandboxCapacityError'
    this.code = 'LOCAL_SANDBOX_CAPACITY_REACHED'
    this.capacity = capacity
  }
}

export function parseMaxLocalSandboxes(raw, fallback = DEFAULT_MAX_LOCAL_SANDBOXES) {
  if (raw === undefined || raw === null) return fallback
  const text = String(raw).trim()
  if (!/^[0-9]+$/.test(text)) return fallback
  const value = Number(text)
  if (!Number.isSafeInteger(value) || value < 1) return fallback
  return value
}

export function loadLocalSandboxConfig(env = process.env) {
  const workstation = loadWorkstationConfig(env)
  const fileValues = parseEnvFile(workstation.workstationEnvPath)
  const envValue = env[SANDBOX_MAX_LOCAL_SANDBOXES_ENV]
  const raw =
    envValue !== undefined && String(envValue).trim() !== ''
      ? envValue
      : fileValues[SANDBOX_MAX_LOCAL_SANDBOXES_ENV]
  return {
    maxLocalSandboxes: parseMaxLocalSandboxes(raw),
    workstationEnvPath: workstation.workstationEnvPath,
    orgConfigDir: workstation.orgConfigDir,
  }
}

export function loadMaxLocalSandboxes(env = process.env) {
  return loadLocalSandboxConfig(env).maxLocalSandboxes
}

export function isOverseerSandboxState(state) {
  return Boolean(state?.brokerPort) || state?.origin === 'overseer'
}

function formatCapacityError({ usedCount, maxCount, workstationEnvPath }) {
  return (
    `Local sandbox concurrency cap reached (${usedCount}/${maxCount}). ` +
    'Stop an idle sandbox with `org-sandbox down --worktree <path>` (or `POST /sandboxes/:id/down`), ' +
    'inspect sessions with `org-sandbox status`, or raise ' +
    `${SANDBOX_MAX_LOCAL_SANDBOXES_ENV} in ${workstationEnvPath} (or the environment).`
  )
}

function reservationsDir(env) {
  return path.join(getSandboxStateDir(env), RESERVATIONS_DIR_NAME)
}

function safeReservationName(value) {
  return String(value).replace(/[^a-zA-Z0-9._-]/g, '_')
}

function isStaleReservation(reservation, nowMs = Date.now()) {
  if (!reservation || !Number.isInteger(reservation.pid) || reservation.pid <= 0) {
    return true
  }
  if (!isProcessAlive(reservation.pid)) return true
  const createdAt = Date.parse(reservation.createdAt || '')
  if (Number.isFinite(createdAt) && nowMs - createdAt > MAX_RESERVATION_AGE_MS) {
    return true
  }
  return false
}

function readReservations(env, { prune = true } = {}) {
  const dir = reservationsDir(env)
  if (!fs.existsSync(dir)) return []
  const reservations = []
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith('.json')) continue
    const file = path.join(dir, name)
    let reservation = null
    try {
      reservation = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {
      reservation = null
    }
    if (isStaleReservation(reservation)) {
      if (prune) {
        try {
          fs.unlinkSync(file)
        } catch {
          // Another process may have pruned or released it first.
        }
      }
      continue
    }
    reservations.push({ ...reservation, file })
  }
  return reservations
}

function collectRunningLocalContainerNames({
  states,
  isContainerRunning,
  excludeSessionIds = [],
  excludeContainerNames = [],
}) {
  const excludedIds = new Set(excludeSessionIds.filter(Boolean))
  const excludedNames = new Set(excludeContainerNames.filter(Boolean))
  const runningNames = new Set()
  for (const state of states || []) {
    if (!state || state.mode === 'cloud') continue
    if (isOverseerSandboxState(state)) continue
    if (state.id && excludedIds.has(state.id)) continue
    const containerName = state.containerName
    if (!containerName || excludedNames.has(containerName)) continue
    if (isContainerRunning(containerName)) runningNames.add(containerName)
  }
  return runningNames
}

export function computeLocalSandboxCapacity({
  env = process.env,
  states,
  isContainerRunning = dockerContainerRunning,
  excludeSessionIds = [],
  excludeContainerNames = [],
  reservations = null,
} = {}) {
  const config = loadLocalSandboxConfig(env)
  const stateList = states || listSessionStates(env)
  const excludedIds = new Set(excludeSessionIds.filter(Boolean))
  const excludedNames = new Set(excludeContainerNames.filter(Boolean))
  const activeContainerNames = collectRunningLocalContainerNames({
    states: stateList,
    isContainerRunning,
    excludeSessionIds,
    excludeContainerNames,
  })
  const reservationList = reservations || readReservations(env)
  for (const reservation of reservationList) {
    if (!reservation || !reservation.containerName) continue
    if (reservation.sessionId && excludedIds.has(reservation.sessionId)) continue
    if (excludedNames.has(reservation.containerName)) continue
    activeContainerNames.add(reservation.containerName)
  }

  const maxCount = config.maxLocalSandboxes
  const usedCount = activeContainerNames.size
  return {
    maxCount,
    usedCount,
    availableCount: Math.max(0, maxCount - usedCount),
    workstationEnvPath: config.workstationEnvPath,
  }
}

export function assertLocalSandboxCapacity(options = {}) {
  const capacity = computeLocalSandboxCapacity(options)
  if (capacity.usedCount >= capacity.maxCount) {
    throw new LocalSandboxCapacityError(formatCapacityError(capacity), capacity)
  }
  return capacity
}

export function reserveLocalSandboxSlot({
  env = process.env,
  sessionId,
  containerName,
  worktreePath = null,
  states,
  isContainerRunning = dockerContainerRunning,
} = {}) {
  if (!sessionId) throw new Error('sessionId is required to reserve a local sandbox slot')
  if (!containerName) {
    throw new Error('containerName is required to reserve a local sandbox slot')
  }
  const stateDir = getSandboxStateDir(env)
  const lockDir = path.join(stateDir, LOCK_DIR_NAME)

  return withDirLock(lockDir, () => {
    const config = loadLocalSandboxConfig(env)
    const stateList = states || listSessionStates(env)
    const reservations = readReservations(env)
    const capacity = computeLocalSandboxCapacity({
      env,
      states: stateList,
      isContainerRunning,
      excludeSessionIds: [sessionId],
      excludeContainerNames: [containerName],
      reservations,
    })
    if (capacity.usedCount >= capacity.maxCount) {
      throw new LocalSandboxCapacityError(formatCapacityError(capacity), capacity)
    }

    const dir = reservationsDir(env)
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    const file = path.join(
      dir,
      `${process.pid}-${safeReservationName(sessionId)}.json`
    )
    fs.writeFileSync(
      file,
      `${JSON.stringify(
        {
          pid: process.pid,
          sessionId,
          containerName,
          worktreePath,
          createdAt: new Date().toISOString(),
        },
        null,
        2
      )}\n`,
      { mode: 0o600 }
    )

    let released = false
    return {
      ...capacity,
      availableCount: Math.max(0, capacity.maxCount - (capacity.usedCount + 1)),
      reservationFile: file,
      release() {
        if (released) return
        released = true
        try {
          fs.unlinkSync(file)
        } catch {
          // Reservation may already have been pruned.
        }
      },
    }
  })
}
