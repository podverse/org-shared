import os from 'node:os'
import path from 'node:path'
import { loadWorkstationConfig, parseEnvFile } from '../../worktree-env/src/config.mjs'
import { listSlotStatus } from '../../worktree-env/src/slots.mjs'

export const TARGETS = ['auto', 'local', 'cloud']
export const DEFAULT_MIN_FREE_RAM_GB = 4
export const DEFAULT_MAX_CLOUD_WORKSPACES = 3
export const DEFAULT_IDLE_TIMEOUT_MINUTES = 20
export const DEFAULT_IDLE_TEARDOWN_DAYS = 7
export const DEFAULT_CLOUD_ADAPTER = 'coder'

function parseBoolean(raw, fallback = false) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback
  const value = String(raw).trim().toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(value)) return true
  if (['0', 'false', 'no', 'off'].includes(value)) return false
  return fallback
}

function parseNumber(raw, fallback, { allowZero = false, min = 0 } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback
  const value = Number(String(raw).trim())
  if (!Number.isFinite(value)) return fallback
  if (!allowZero && value <= 0) return fallback
  if (value < min) return fallback
  return value
}

function pickValue(env, fileValues, key) {
  if (env[key] !== undefined && String(env[key]).trim() !== '') return env[key]
  return fileValues[key]
}

export function loadSandboxConfig(env = process.env) {
  const workstation = loadWorkstationConfig(env)
  const fileValues = parseEnvFile(workstation.workstationEnvPath)
  const cloudAdapter = String(
    pickValue(env, fileValues, 'SANDBOX_CLOUD_ADAPTER') || DEFAULT_CLOUD_ADAPTER
  )
    .trim()
    .toLowerCase()

  return {
    orgConfigDir: workstation.orgConfigDir,
    workstationEnvPath: workstation.workstationEnvPath,
    maxSlots: workstation.maxSlots,
    minFreeRamGb: parseNumber(
      pickValue(env, fileValues, 'SANDBOX_MIN_FREE_RAM_GB'),
      DEFAULT_MIN_FREE_RAM_GB,
      { allowZero: true, min: 0 }
    ),
    cloudBurst: parseBoolean(
      pickValue(env, fileValues, 'SANDBOX_CLOUD_BURST'),
      false
    ),
    maxCloudWorkspaces: Math.floor(
      parseNumber(
        pickValue(env, fileValues, 'SANDBOX_MAX_CLOUD_WORKSPACES'),
        DEFAULT_MAX_CLOUD_WORKSPACES,
        { min: 1 }
      )
    ),
    idleTimeoutMinutes: parseNumber(
      pickValue(env, fileValues, 'SANDBOX_IDLE_TIMEOUT_MINUTES'),
      DEFAULT_IDLE_TIMEOUT_MINUTES,
      { min: 1 }
    ),
    idleTeardownDays: parseNumber(
      pickValue(env, fileValues, 'SANDBOX_IDLE_TEARDOWN_DAYS'),
      DEFAULT_IDLE_TEARDOWN_DAYS,
      { min: 1 }
    ),
    cloudAdapter,
  }
}

function canonicalPath(value) {
  return path.resolve(value)
}

export function getLocalSlotCapacity({
  repo,
  worktreePath,
  maxSlots = 4,
  isPrimary = false,
  env = process.env,
  slotStatus,
} = {}) {
  if (isPrimary) {
    return { usedSlots: 0, maxSlots, hasOwnSlot: true, available: true, why: 'primary-checkout' }
  }
  const status = slotStatus || listSlotStatus({ repoName: repo, env })
  const slots = status?.repos?.[repo] || {}
  const entries = Object.values(slots)
  const target = canonicalPath(worktreePath)
  const hasOwnSlot = entries.some(
    (entry) => entry?.worktreePath && canonicalPath(entry.worktreePath) === target
  )
  const usedSlots = entries.length
  const available = hasOwnSlot || usedSlots < maxSlots
  return {
    usedSlots,
    maxSlots,
    hasOwnSlot,
    available,
    why: available
      ? hasOwnSlot
        ? 'existing-slot'
        : 'free-slot'
      : 'slots-full',
  }
}

function assertCloudCapacity({ activeCloudWorkspaces, maxCloudWorkspaces }) {
  if (activeCloudWorkspaces >= maxCloudWorkspaces) {
    throw new Error(
      `Cloud workspace cap reached (${activeCloudWorkspaces}/${maxCloudWorkspaces}). ` +
        `Run org-sandbox down/status for an idle cloud workspace first, or raise ` +
        `SANDBOX_MAX_CLOUD_WORKSPACES in workstation.env.`
    )
  }
}

export function resolveExecutionTarget({
  target = 'auto',
  repo,
  worktreePath,
  isPrimary = false,
  env = process.env,
  config = loadSandboxConfig(env),
  freeMemBytes = os.freemem(),
  slotStatus,
  activeCloudWorkspaces = 0,
}) {
  if (!TARGETS.includes(target)) {
    throw new Error(`Invalid --target value: ${target} (expected auto, local, or cloud)`)
  }
  if (!repo) throw new Error('repo is required for sandbox target routing')
  if (!worktreePath) throw new Error('worktreePath is required for sandbox target routing')

  const minFreeRamBytes = config.minFreeRamGb * 1024 * 1024 * 1024
  const freeRamGb = freeMemBytes / (1024 * 1024 * 1024)
  const local = getLocalSlotCapacity({
    repo,
    worktreePath,
    maxSlots: config.maxSlots,
    isPrimary,
    env,
    slotStatus,
  })

  if (target === 'local') {
    return {
      target,
      mode: 'local',
      adapter: 'local-docker',
      reason: 'explicit-local',
      local: { ...local, freeRamGb, minFreeRamGb: config.minFreeRamGb },
      cloud: null,
    }
  }

  if (target === 'cloud') {
    assertCloudCapacity({
      activeCloudWorkspaces,
      maxCloudWorkspaces: config.maxCloudWorkspaces,
    })
    return {
      target,
      mode: 'cloud',
      adapter: config.cloudAdapter,
      reason: 'explicit-cloud',
      local: { ...local, freeRamGb, minFreeRamGb: config.minFreeRamGb },
      cloud: {
        activeWorkspaces: activeCloudWorkspaces,
        maxWorkspaces: config.maxCloudWorkspaces,
      },
    }
  }

  const enoughRam = freeMemBytes >= minFreeRamBytes
  if (local.available && enoughRam) {
    return {
      target,
      mode: 'local',
      adapter: 'local-docker',
      reason: 'local-capacity',
      local: { ...local, freeRamGb, minFreeRamGb: config.minFreeRamGb },
      cloud: null,
    }
  }

  const blockers = []
  if (!local.available) {
    blockers.push(
      `all ${config.maxSlots} local worktree slots for ${repo} are in use`
    )
  }
  if (!enoughRam) {
    blockers.push(
      `free RAM ${freeRamGb.toFixed(2)} GiB is below SANDBOX_MIN_FREE_RAM_GB=${config.minFreeRamGb}`
    )
  }
  const blockerText = blockers.join(' and ')

  if (!config.cloudBurst) {
    throw new Error(
      `Local sandbox capacity is unavailable (${blockerText}) and cloud burst is disabled. ` +
        `Free local capacity, set SANDBOX_CLOUD_BURST=1 in ${config.workstationEnvPath}, ` +
        `or pass --target cloud explicitly.`
    )
  }

  assertCloudCapacity({
    activeCloudWorkspaces,
    maxCloudWorkspaces: config.maxCloudWorkspaces,
  })
  return {
    target,
    mode: 'cloud',
    adapter: config.cloudAdapter,
    reason: 'local-capacity-full-cloud-burst',
    local: { ...local, freeRamGb, minFreeRamGb: config.minFreeRamGb },
    cloud: {
      activeWorkspaces: activeCloudWorkspaces,
      maxWorkspaces: config.maxCloudWorkspaces,
    },
    blockerText,
  }
}
