import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadWorkstationConfig, parseEnvFile } from '../../worktree-env/src/config.mjs'
import { isProcessAlive, withDirLock } from '../../worktree-env/src/lock.mjs'
import { dockerContainerRunning } from './docker.mjs'
import { getSandboxStateDir, listSessionStates } from './session-store.mjs'

export const SANDBOX_MAX_LOCAL_SANDBOXES_ENV = 'SANDBOX_MAX_LOCAL_SANDBOXES'
export const DEFAULT_MAX_LOCAL_SANDBOXES = 8
export const SANDBOX_MIN_FREE_RAM_GB_ENV = 'SANDBOX_MIN_FREE_RAM_GB'
export const DEFAULT_MIN_FREE_RAM_GB = 4

const RESERVATIONS_DIR_NAME = 'local-capacity-reservations'
const LOCK_DIR_NAME = 'local-capacity.lock'
const MAX_RESERVATION_AGE_MS = 60 * 60 * 1000
const BYTES_PER_GB = 1024 ** 3
const KB_PER_GB = 1024 * 1024

export class LocalSandboxCapacityError extends Error {
  constructor(message, capacity) {
    super(message)
    this.name = 'LocalSandboxCapacityError'
    this.code = 'LOCAL_SANDBOX_CAPACITY_REACHED'
    this.capacity = capacity
  }
}

export class LocalSandboxMemoryError extends Error {
  constructor(message, memory) {
    super(message)
    this.name = 'LocalSandboxMemoryError'
    this.code = 'LOCAL_SANDBOX_FREE_RAM_LOW'
    this.memory = memory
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

export function parseMinFreeRamGb(raw, fallback = DEFAULT_MIN_FREE_RAM_GB) {
  if (raw === undefined || raw === null) return fallback
  const text = String(raw).trim()
  if (!/^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(text)) return fallback
  const value = Number(text)
  if (!Number.isFinite(value) || value <= 0) return fallback
  return value
}

function readConfigValue(env, fileValues, key) {
  const envValue = env[key]
  if (envValue !== undefined && String(envValue).trim() !== '') return envValue
  return fileValues[key]
}

export function loadLocalSandboxConfig(env = process.env) {
  const workstation = loadWorkstationConfig(env)
  const fileValues = parseEnvFile(workstation.workstationEnvPath)
  const rawMax = readConfigValue(env, fileValues, SANDBOX_MAX_LOCAL_SANDBOXES_ENV)
  const rawMinRam = readConfigValue(env, fileValues, SANDBOX_MIN_FREE_RAM_GB_ENV)
  return {
    maxLocalSandboxes: parseMaxLocalSandboxes(rawMax),
    minFreeRamGb: parseMinFreeRamGb(rawMinRam),
    workstationEnvPath: workstation.workstationEnvPath,
    orgConfigDir: workstation.orgConfigDir,
  }
}

export function loadMaxLocalSandboxes(env = process.env) {
  return loadLocalSandboxConfig(env).maxLocalSandboxes
}

export function loadMinFreeRamGb(env = process.env) {
  return loadLocalSandboxConfig(env).minFreeRamGb
}

function parseMeminfoKb(text, label) {
  const match = String(text || '').match(
    new RegExp(`^${label}:\\s+([0-9]+)\\s+kB\\s*$`, 'm')
  )
  return match ? Number(match[1]) : null
}

export function parseLinuxMemAvailableKb(meminfoText) {
  const memAvailable = parseMeminfoKb(meminfoText, 'MemAvailable')
  if (Number.isFinite(memAvailable) && memAvailable >= 0) return memAvailable
  const parts = ['MemFree', 'Buffers', 'Cached', 'SReclaimable'].map((label) =>
    parseMeminfoKb(meminfoText, label)
  )
  if (!Number.isFinite(parts[0])) return null
  const total = parts.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0)
  const shmem = parseMeminfoKb(meminfoText, 'Shmem')
  const adjusted = total - (Number.isFinite(shmem) ? shmem : 0)
  return adjusted >= 0 ? adjusted : total
}

export function parseDarwinVmStatGb(output) {
  const text = String(output || '')
  if (!/Pages free:/i.test(text)) return null
  const pageSizeMatch = text.match(/page size of (\d+) bytes/i)
  const pageSize = pageSizeMatch ? Number(pageSizeMatch[1]) : 4096
  if (!Number.isFinite(pageSize) || pageSize <= 0) return null
  const readPages = (label) => {
    const match = text.match(new RegExp(`^${label}:\\s+([0-9]+)\\.`, 'mi'))
    return match ? Number(match[1]) : 0
  }
  const pages =
    readPages('Pages free') + readPages('Pages inactive') + readPages('Pages speculative')
  if (!Number.isFinite(pages) || pages < 0) return null
  return (pages * pageSize) / BYTES_PER_GB
}

/**
 * Reads available host memory in GB without failing when platform tooling is
 * missing. Returns null when no safe reading is available.
 */
export function getAvailableHostMemoryGb({
  platform = process.platform,
  readFile = (filePath) => fs.readFileSync(filePath, 'utf8'),
  spawnSyncImpl = spawnSync,
  freemem = () => os.freemem(),
} = {}) {
  try {
    if (platform === 'linux') {
      const kb = parseLinuxMemAvailableKb(readFile('/proc/meminfo'))
      if (Number.isFinite(kb) && kb >= 0) return kb / KB_PER_GB
    } else if (platform === 'darwin') {
      const result = spawnSyncImpl('vm_stat', [], {
        encoding: 'utf8',
        timeout: 5000,
      })
      if (result && !result.error && result.status === 0) {
        const gb = parseDarwinVmStatGb(result.stdout)
        if (Number.isFinite(gb) && gb >= 0) return gb
      }
    }
    const bytes = freemem()
    return Number.isFinite(bytes) && bytes >= 0 ? bytes / BYTES_PER_GB : null
  } catch {
    try {
      const bytes = freemem()
      return Number.isFinite(bytes) && bytes >= 0 ? bytes / BYTES_PER_GB : null
    } catch {
      return null
    }
  }
}

function roundGb(value) {
  return Math.round(value * 100) / 100
}

function resolveAvailableRamGb(availableRamGb) {
  if (availableRamGb === undefined) return getAvailableHostMemoryGb()
  if (availableRamGb === null) return null
  const value = Number(availableRamGb)
  return Number.isFinite(value) && value >= 0 ? value : null
}

export function computeHostMemoryInfo({ env = process.env, availableRamGb } = {}) {
  const config = loadLocalSandboxConfig(env)
  const free = resolveAvailableRamGb(availableRamGb)
  return {
    freeRamGb: free === null ? null : roundGb(free),
    minFreeRamGb: config.minFreeRamGb,
    workstationEnvPath: config.workstationEnvPath,
  }
}

function formatGb(value) {
  return Number.isInteger(value) ? String(value) : String(roundGb(value))
}

function formatMemoryError({ freeRamGb, minFreeRamGb, workstationEnvPath }) {
  return (
    `Host free RAM is below the local sandbox floor (${formatGb(freeRamGb)} GB free < ` +
    `${formatGb(minFreeRamGb)} GB minimum). Wait for memory to free, stop an idle sandbox with ` +
    '`org-sandbox down --worktree <path>` (or `POST /sandboxes/:id/down`), or lower ' +
    `${SANDBOX_MIN_FREE_RAM_GB_ENV} in ${workstationEnvPath} (or the environment).`
  )
}

function assertMemoryInfo(memory) {
  if (memory.freeRamGb !== null && memory.freeRamGb < memory.minFreeRamGb) {
    throw new LocalSandboxMemoryError(formatMemoryError(memory), memory)
  }
  return memory
}

export function assertHostMemoryAvailable(options = {}) {
  return assertMemoryInfo(computeHostMemoryInfo(options))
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
  availableRamGb,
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

  const freeRamGb = resolveAvailableRamGb(availableRamGb)
  const maxCount = config.maxLocalSandboxes
  const usedCount = activeContainerNames.size
  return {
    maxCount,
    usedCount,
    availableCount: Math.max(0, maxCount - usedCount),
    freeRamGb: freeRamGb === null ? null : roundGb(freeRamGb),
    minFreeRamGb: config.minFreeRamGb,
    workstationEnvPath: config.workstationEnvPath,
  }
}

export function assertLocalSandboxCapacity(options = {}) {
  const capacity = computeLocalSandboxCapacity(options)
  if (capacity.usedCount >= capacity.maxCount) {
    throw new LocalSandboxCapacityError(formatCapacityError(capacity), capacity)
  }
  if (!options.skipMemoryCheck) {
    assertMemoryInfo(capacity)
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
  availableRamGb,
  skipMemoryCheck = false,
} = {}) {
  if (!sessionId) throw new Error('sessionId is required to reserve a local sandbox slot')
  if (!containerName) {
    throw new Error('containerName is required to reserve a local sandbox slot')
  }
  const stateDir = getSandboxStateDir(env)
  const lockDir = path.join(stateDir, LOCK_DIR_NAME)

  return withDirLock(lockDir, () => {
    const stateList = states || listSessionStates(env)
    const reservations = readReservations(env)
    const capacity = computeLocalSandboxCapacity({
      env,
      states: stateList,
      isContainerRunning,
      excludeSessionIds: [sessionId],
      excludeContainerNames: [containerName],
      reservations,
      availableRamGb: skipMemoryCheck ? null : availableRamGb,
    })
    if (capacity.usedCount >= capacity.maxCount) {
      throw new LocalSandboxCapacityError(formatCapacityError(capacity), capacity)
    }
    if (!skipMemoryCheck) {
      assertMemoryInfo(capacity)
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
