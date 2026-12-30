import { getRepoProfile } from './config.mjs'

/**
 * Derives deterministic ports, database names, Valkey DB indices, and prefixes
 * for a given (repoName, slot).
 *
 * Slot 0 (primary checkout) keeps all legacy default ports and DB names.
 * Slot N (1..MAX_SLOTS) receives a dedicated non-overlapping 100-port block:
 *   base = profile.slotBasePort + N * profile.slotStride
 */
export function computeSlotEnv(repoName, slot, { basePort } = {}) {
  if (!Number.isInteger(slot) || slot < 0) {
    throw new Error(`Invalid slot number: ${slot}`)
  }

  const profile = getRepoProfile(repoName, { basePort })
  const isPrimary = slot === 0
  const suffix = isPrimary ? '' : `_s${slot}`
  const base = profile.slotBasePort + slot * profile.slotStride

  const ports = isPrimary
    ? { ...profile.slot0Ports }
    : {
        api: base + 0,
        webSidecar: base + 1,
        web: base + 2,
        managementApi: base + 10,
        managementWebSidecar: base + 11,
        managementWeb: base + 12,
        ...(profile.slot0Ports.mcp !== undefined ? { mcp: base + 20 } : {}),
        e2eWebApi: base + 30,
        e2eWebSidecar: base + 31,
        e2eWeb: base + 32,
        ...(profile.slot0Ports.e2eWebRegistry !== undefined
          ? { e2eWebRegistry: base + 33 }
          : {}),
        e2eManagementApi: base + 40,
        e2eManagementSidecar: base + 41,
        e2eManagementWeb: base + 42,
        ...(profile.slot0Ports.e2eManagementRegistry !== undefined
          ? { e2eManagementRegistry: base + 43 }
          : {}),
        ...(profile.slot0Ports.e2eMobileApi !== undefined
          ? { e2eMobileApi: base + 50 }
          : {}),
        ...(profile.slot0Ports.testAssets !== undefined
          ? { testAssets: base + 60 }
          : {}),
        vitestApi: base + 70,
        vitestManagementApi: base + 71,
        ...(profile.slot0Ports.storybook !== undefined
          ? { storybook: base + 80 }
          : {}),
      }

  const keyvaldbDb = slot * 2
  const testKeyvaldbDb = slot * 2 + 1

  const env = {
    WORKTREE_REPO: profile.name,
    WORKTREE_SLOT: String(slot),
    WORKTREE_DB_SUFFIX: suffix,
    DB_PORT: String(profile.backingInfra.dbPort),
    DB_APP_NAME: `${profile.databases.app}${suffix}`,
    DB_MANAGEMENT_NAME: `${profile.databases.management}${suffix}`,
    TEST_DB_PORT: String(profile.backingInfra.dbPort),
    TEST_DB_NAME: `${profile.databases.appTest}${suffix}`,
    TEST_MANAGEMENT_DB_NAME: `${profile.databases.managementTest}${suffix}`,
    KEYVALDB_PORT: String(profile.backingInfra.keyvaldbPort),
    KEYVALDB_DB: String(keyvaldbDb),
    TEST_KEYVALDB_PORT: String(profile.backingInfra.keyvaldbPort),
    TEST_KEYVALDB_DB: String(testKeyvaldbDb),
    MAILER_PORT: String(profile.backingInfra.mailerPort),
    MAILPIT_HTTP_PORT: String(profile.backingInfra.mailpitHttpPort),
    API_PORT: String(ports.api),
    WEB_SIDECAR_PORT: String(ports.webSidecar),
    WEB_PORT: String(ports.web),
    MANAGEMENT_API_PORT: String(ports.managementApi),
    MANAGEMENT_WEB_SIDECAR_PORT: String(ports.managementWebSidecar),
    MANAGEMENT_WEB_PORT: String(ports.managementWeb),
    E2E_WEB_API_PORT: String(ports.e2eWebApi),
    E2E_WEB_SIDECAR_PORT: String(ports.e2eWebSidecar),
    E2E_WEB_PORT: String(ports.e2eWeb),
    E2E_MANAGEMENT_API_PORT: String(ports.e2eManagementApi),
    E2E_MANAGEMENT_SIDECAR_PORT: String(ports.e2eManagementSidecar),
    E2E_MANAGEMENT_WEB_PORT: String(ports.e2eManagementWeb),
    VITEST_API_PORT: String(ports.vitestApi),
    VITEST_MANAGEMENT_API_PORT: String(ports.vitestManagementApi),
  }

  if (profile.backingInfra.mqPort !== undefined) {
    env.MESSAGE_QUEUE_PORT = String(profile.backingInfra.mqPort)
    env.TEST_MQ_PORT = String(profile.backingInfra.mqPort)
    env.MQ_QUEUE_PREFIX = isPrimary ? '' : `s${slot}-`
  }

  if (profile.backingInfra.directoryFilterPort !== undefined) {
    env.DIRECTORY_FILTER_PORT = String(profile.backingInfra.directoryFilterPort)
    env.MEILI_INDEX_PREFIX = isPrimary ? '' : `s${slot}_`
  }

  if (ports.mcp !== undefined) {
    env.MCP_HTTP_PORT = String(ports.mcp)
  }

  if (ports.testAssets !== undefined) {
    env.TEST_ASSETS_PORT = String(ports.testAssets)
  }

  if (ports.e2eMobileApi !== undefined) {
    env.E2E_MOBILE_API_PORT = String(ports.e2eMobileApi)
  }

  if (ports.e2eWebRegistry !== undefined) {
    env.E2E_WEB_REGISTRY_PORT = String(ports.e2eWebRegistry)
  }

  if (ports.e2eManagementRegistry !== undefined) {
    env.E2E_MANAGEMENT_REGISTRY_PORT = String(ports.e2eManagementRegistry)
  }

  if (ports.storybook !== undefined) {
    env.STORYBOOK_PORT = String(ports.storybook)
  }

  return env
}
