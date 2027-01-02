import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const DEFAULT_MAX_SLOTS = 4
export const DEFAULT_MAX_CONCURRENT_E2E = 2
export const DEFAULT_MAX_HEAVY_JOBS = 2

/**
 * Known org monorepos and their non-overlapping port/backing-infra profiles.
 * Future next-gen repos can either add an entry here (reserving a 1000-port block
 * like 15000, 16000, ...) or pass --base-port on the CLI.
 */
export const REPO_PROFILES = {
  podverse: {
    name: 'podverse',
    slotBasePort: 13000,
    slotStride: 100,
    backingInfra: {
      dbPort: 5432,
      keyvaldbPort: 6379,
      mqPort: 5684,
      directoryFilterPort: 7700,
      mailerPort: 1025,
      mailpitHttpPort: 8025,
    },
    databases: {
      app: 'podverse_app',
      management: 'podverse_management',
      appTest: 'podverse_app_test',
      managementTest: 'podverse_management_test',
    },
    slot0Ports: {
      api: 3000,
      webSidecar: 3001,
      web: 3002,
      managementApi: 3100,
      managementWebSidecar: 3101,
      managementWeb: 3102,
      mcp: 3010,
      testAssets: 2111,
      e2eWebApi: 4030,
      e2eWebSidecar: 4031,
      e2eWeb: 4032,
      e2eManagementApi: 4130,
      e2eManagementSidecar: 4131,
      e2eManagementWeb: 4132,
      e2eMobileApi: 4230,
      vitestApi: 29999,
      vitestManagementApi: 19999,
    },
  },
  metaboost: {
    name: 'metaboost',
    slotBasePort: 14000,
    slotStride: 100,
    backingInfra: {
      dbPort: 5532,
      keyvaldbPort: 6479,
      mailerPort: 1026,
      mailpitHttpPort: 8026,
    },
    databases: {
      app: 'metaboost_app',
      management: 'metaboost_management',
      appTest: 'metaboost_app_test',
      managementTest: 'metaboost_management_test',
    },
    slot0Ports: {
      api: 4000,
      webSidecar: 4001,
      web: 4002,
      managementApi: 4100,
      managementWebSidecar: 4101,
      managementWeb: 4102,
      e2eWebApi: 4010,
      e2eWebSidecar: 4011,
      e2eWeb: 4012,
      e2eWebRegistry: 4020,
      e2eManagementApi: 4110,
      e2eManagementSidecar: 4111,
      e2eManagementWeb: 4112,
      e2eManagementRegistry: 4120,
      vitestApi: 3999,
      vitestManagementApi: 4199,
      storybook: 6006,
    },
  },
}

export function getOrgConfigDir(env = process.env) {
  if (env.WORKTREE_STATE_DIR && env.WORKTREE_STATE_DIR.trim() !== '') {
    return path.resolve(env.WORKTREE_STATE_DIR.trim())
  }
  const xdg = env.XDG_CONFIG_HOME && env.XDG_CONFIG_HOME.trim() !== ''
    ? path.resolve(env.XDG_CONFIG_HOME.trim())
    : path.join(os.homedir(), '.config')
  return path.join(xdg, 'podverse-org')
}

export function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {}
  const out = {}
  const content = fs.readFileSync(filePath, 'utf8')
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let val = line.slice(eq + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    out[key] = val
  }
  return out
}

function parsePositiveInt(raw, fallback) {
  if (raw === undefined || raw === null) return fallback
  const text = String(raw).trim()
  if (!/^[0-9]+$/.test(text)) return fallback
  const n = Number(text)
  return Number.isSafeInteger(n) && n > 0 ? n : fallback
}

export function loadWorkstationConfig(env = process.env) {
  const orgConfigDir = getOrgConfigDir(env)
  const workstationEnvPath = path.join(orgConfigDir, 'workstation.env')
  const fileValues = parseEnvFile(workstationEnvPath)

  const maxSlots = parsePositiveInt(
    env.WORKTREE_MAX_SLOTS ?? fileValues.WORKTREE_MAX_SLOTS,
    DEFAULT_MAX_SLOTS
  )
  const e2eRaw = env.WORKTREE_MAX_CONCURRENT_E2E ?? fileValues.WORKTREE_MAX_CONCURRENT_E2E
  const heavyRaw = env.SANDBOX_MAX_HEAVY_JOBS ?? fileValues.SANDBOX_MAX_HEAVY_JOBS
  const e2eLimit = parsePositiveInt(e2eRaw, DEFAULT_MAX_CONCURRENT_E2E)
  // Heavy-work and E2E commands share one machine-wide semaphore. The newer
  // SANDBOX_MAX_HEAVY_JOBS name takes precedence when set; WORKTREE_MAX_CONCURRENT_E2E
  // remains a supported alias and invalid values fall back safely.
  const maxHeavyJobs = parsePositiveInt(heavyRaw, e2eLimit)
  const maxConcurrentE2e = maxHeavyJobs
  const e2eSemaphoreDir = path.join(orgConfigDir, 'e2e-locks')

  return {
    orgConfigDir,
    slotsDir: path.join(orgConfigDir, 'slots'),
    e2eSemaphoreDir,
    heavySemaphoreDir: e2eSemaphoreDir,
    workstationEnvPath,
    maxSlots,
    maxConcurrentE2e,
    maxHeavyJobs,
  }
}

export function getRepoProfile(repoName, { basePort } = {}) {
  const key = String(repoName || '').trim().toLowerCase()
  if (REPO_PROFILES[key]) {
    return REPO_PROFILES[key]
  }
  const slotBasePort = Number.isFinite(basePort) && basePort >= 1024 ? basePort : 15000
  const safePrefix = key.replace(/[^a-z0-9_]/g, '_') || 'app'
  return {
    name: key || 'app',
    slotBasePort,
    slotStride: 100,
    backingInfra: {
      dbPort: 5432,
      keyvaldbPort: 6379,
      mailerPort: 1025,
      mailpitHttpPort: 8025,
    },
    databases: {
      app: `${safePrefix}_app`,
      management: `${safePrefix}_management`,
      appTest: `${safePrefix}_app_test`,
      managementTest: `${safePrefix}_management_test`,
    },
    slot0Ports: {
      api: 3000,
      webSidecar: 3001,
      web: 3002,
      managementApi: 3100,
      managementWebSidecar: 3101,
      managementWeb: 3102,
      e2eWebApi: 4030,
      e2eWebSidecar: 4031,
      e2eWeb: 4032,
      e2eManagementApi: 4130,
      e2eManagementSidecar: 4131,
      e2eManagementWeb: 4132,
      vitestApi: 29999,
      vitestManagementApi: 19999,
    },
  }
}
