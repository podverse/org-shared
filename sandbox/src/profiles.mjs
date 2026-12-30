import os from 'node:os'
import path from 'node:path'
import { acquireSlot } from '../../worktree-env/src/slots.mjs'
import { computeSlotEnv } from '../../worktree-env/src/ports.mjs'

export const INTERNAL_SANDBOX_NETWORK = 'podverse_sandbox_internal'
export const EGRESS_PROXY_NETWORK = 'podverse_sandbox_egress'
export const INGRESS_PROXY_NETWORK = 'podverse_sandbox_ingress'
export const EGRESS_PROXY_PORT = 3128
export const GUI_SERVE_PORT_RANGE_START = 48000
export const GUI_SERVE_PORT_RANGE_END = 48199
export const DEFAULT_SANDBOX_IMAGE = 'org-sandbox:local'
export const DEFAULT_INGRESS_PROXY_IMAGE = 'org-sandbox-ingress-proxy:local'

const PODVERSE_PROFILE = {
  repo: 'podverse',
  githubRepo: 'podverse/podverse',
  backingNetwork: 'podverse_local_network',
  overrideRelativeDir: 'dev/env-overrides/local',
  hostPortMap: {
    '5432': 'podverse_local_db:5432',
    '6379': 'podverse_local_keyvaldb:6379',
    // The host publishes MQ on 5684 for 5672 inside the network.
    '5684': 'podverse_local_mq:5672',
    '5672': 'podverse_local_mq:5672',
    '7700': 'podverse_local_directory_filter:7700',
    '1025': 'podverse_e2e_mailpit:1025',
    '8025': 'podverse_e2e_mailpit:8025',
  },
  hostEnvKeys: {
    DB_HOST: 'podverse_local_db',
    TEST_DB_HOST: 'podverse_local_db',
    KEYVALDB_HOST: 'podverse_local_keyvaldb',
    TEST_KEYVALDB_HOST: 'podverse_local_keyvaldb',
    MESSAGE_QUEUE_HOST: 'podverse_local_mq',
    TEST_MQ_HOST: 'podverse_local_mq',
    MAILER_HOST: 'podverse_e2e_mailpit',
    DIRECTORY_FILTER_HOST: 'podverse_local_directory_filter',
  },
  portEnvKeys: new Set([
    'DB_PORT',
    'TEST_DB_PORT',
    'KEYVALDB_PORT',
    'TEST_KEYVALDB_PORT',
    'MESSAGE_QUEUE_PORT',
    'TEST_MQ_PORT',
    'DIRECTORY_FILTER_PORT',
    'MAILER_PORT',
    'MAILPIT_HTTP_PORT',
  ]),
  backingHostnames: [
    'podverse_local_db',
    'podverse_local_keyvaldb',
    'podverse_local_mq',
    'podverse_local_directory_filter',
    'podverse_e2e_mailpit',
  ],
  appServiceNames: {
    podverse_local_api: 'API_PORT',
    podverse_local_management_api: 'MANAGEMENT_API_PORT',
    podverse_local_web_runtime_config: 'WEB_SIDECAR_PORT',
    podverse_local_management_web_runtime_config: 'MANAGEMENT_WEB_SIDECAR_PORT',
    podverse_local_web: 'WEB_PORT',
    podverse_local_management_web: 'MANAGEMENT_WEB_PORT',
    podverse_local_mcp: 'MCP_HTTP_PORT',
  },
  containerEnv: {
    HOST: '0.0.0.0',
    HOSTNAME: '0.0.0.0',
    COOKIE_DOMAIN: 'localhost',
    API_COOKIE_DOMAIN: 'localhost',
  },
  devSecretPaths: ['secret/dev/sandbox/podverse'],
}

const METABOOST_PROFILE = {
  repo: 'metaboost',
  githubRepo: 'podverse/metaboost',
  backingNetwork: 'metaboost_local_network',
  overrideRelativeDir: 'dev/env-overrides/local',
  hostPortMap: {
    '5532': 'metaboost_local_postgres:5432',
    '5432': 'metaboost_local_postgres:5432',
    '6479': 'metaboost_local_valkey:6379',
    '6379': 'metaboost_local_valkey:6379',
    '1026': 'metaboost_e2e_mailpit:1025',
    '1025': 'metaboost_e2e_mailpit:1025',
    '8026': 'metaboost_e2e_mailpit:8025',
    '8025': 'metaboost_e2e_mailpit:8025',
  },
  hostEnvKeys: {
    DB_HOST: 'metaboost_local_postgres',
    TEST_DB_HOST: 'metaboost_local_postgres',
    KEYVALDB_HOST: 'metaboost_local_valkey',
    TEST_KEYVALDB_HOST: 'metaboost_local_valkey',
    MAILER_HOST: 'metaboost_e2e_mailpit',
  },
  portEnvKeys: new Set([
    'DB_PORT',
    'TEST_DB_PORT',
    'KEYVALDB_PORT',
    'TEST_KEYVALDB_PORT',
    'MAILER_PORT',
    'MAILPIT_HTTP_PORT',
  ]),
  backingHostnames: [
    'metaboost_local_postgres',
    'metaboost_local_valkey',
    'metaboost_e2e_mailpit',
  ],
  appServiceNames: {
    metaboost_local_api: 'API_PORT',
    metaboost_local_management_api: 'MANAGEMENT_API_PORT',
    metaboost_local_web_sidecar: 'WEB_SIDECAR_PORT',
    metaboost_local_web_runtime_config: 'WEB_SIDECAR_PORT',
    metaboost_local_management_web_sidecar: 'MANAGEMENT_WEB_SIDECAR_PORT',
    metaboost_local_management_web_runtime_config: 'MANAGEMENT_WEB_SIDECAR_PORT',
    metaboost_local_web: 'WEB_PORT',
    metaboost_local_management_web: 'MANAGEMENT_WEB_PORT',
  },
  containerEnv: {
    HOST: '0.0.0.0',
    HOSTNAME: '0.0.0.0',
    COOKIE_DOMAIN: 'localhost',
    API_COOKIE_DOMAIN: 'localhost',
  },
  devSecretPaths: ['secret/dev/sandbox/metaboost'],
}

const KNOWN_PROFILES = {
  podverse: PODVERSE_PROFILE,
  metaboost: METABOOST_PROFILE,
  'org-shared': {
    repo: 'org-shared',
    githubRepo: 'podverse/org-shared',
    backingNetwork: null,
    overrideRelativeDir: 'dev/env-overrides/local',
    hostPortMap: {},
    hostEnvKeys: {},
    portEnvKeys: new Set(),
    backingHostnames: [],
    appServiceNames: {},
    containerEnv: {},
    devSecretPaths: ['secret/dev/sandbox/org-shared'],
  },
  'metaboost-registry': {
    repo: 'metaboost-registry',
    githubRepo: 'v4v-io/metaboost-registry',
    backingNetwork: null,
    overrideRelativeDir: 'dev/env-overrides/local',
    hostPortMap: {},
    hostEnvKeys: {},
    portEnvKeys: new Set(),
    backingHostnames: [],
    appServiceNames: {},
    containerEnv: {},
    devSecretPaths: ['secret/dev/sandbox/metaboost-registry'],
  },
}

export function normalizeRepoName(raw) {
  const repo = String(raw || '').trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(repo)) {
    throw new Error(`Invalid --repo value: ${raw}`)
  }
  return repo
}

export function getSandboxProfile(rawRepo) {
  const repo = normalizeRepoName(rawRepo)
  if (KNOWN_PROFILES[repo]) {
    return KNOWN_PROFILES[repo]
  }
  return {
    repo,
    githubRepo: `podverse/${repo}`,
    backingNetwork: null,
    overrideRelativeDir: 'dev/env-overrides/local',
    hostPortMap: {},
    hostEnvKeys: {},
    portEnvKeys: new Set(),
    backingHostnames: [],
    appServiceNames: {},
    containerEnv: {},
    devSecretPaths: [`secret/dev/sandbox/${repo}`],
  }
}

export function getHostOverridesDir(repo, { homeDir } = {}) {
  const repoName = normalizeRepoName(repo)
  return path.join(homeDir || os.homedir(), '.config', repoName, 'local-env-overrides')
}

export function acquireWorktreeSlot({ worktreePath, repo, env = process.env }) {
  const repoName = normalizeRepoName(repo)
  const result = acquireSlot({
    cwd: worktreePath,
    repoName,
    env,
  })
  const slotEnv = computeSlotEnv(repoName, result.slot)
  return { ...result, env: slotEnv }
}
