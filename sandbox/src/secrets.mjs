import { spawnSync } from 'node:child_process'
import { getSandboxProfile } from './profiles.mjs'

export class SecretsError extends Error {
  constructor(message) {
    super(message)
    this.name = 'SecretsError'
  }
}

const ENV_KEY_RE = /^[A-Z_][A-Z0-9_]*$/
const DEV_SECRET_PATH_RE = /^secret\/dev\/sandbox\/[A-Za-z0-9][A-Za-z0-9._/-]*$/
const AGENT_APP_PATH_RE = /^secret\/infra\/github\/agents\/[A-Za-z0-9][A-Za-z0-9._-]*$/

export function validateDevSecretPath(input) {
  if (typeof input !== 'string') {
    throw new SecretsError('OpenBao dev secret path is required')
  }
  const value = input.trim()
  if (
    !value ||
    value.includes('..') ||
    value.includes('//') ||
    value.endsWith('/') ||
    !DEV_SECRET_PATH_RE.test(value)
  ) {
    throw new SecretsError(
      'OpenBao dev secret path must be a child of secret/dev/sandbox/'
    )
  }
  return value
}

export function validateAgentAppPath(input) {
  if (typeof input !== 'string') {
    throw new SecretsError('Per-operator GitHub App OpenBao path is required')
  }
  const value = input.trim()
  if (/alpha[-_]?deploy/i.test(value)) {
    throw new SecretsError(
      'podverse-alpha-deploy credentials are excluded from org-sandbox'
    )
  }
  if (!value || value.includes('..') || !AGENT_APP_PATH_RE.test(value)) {
    throw new SecretsError(
      'GitHub App path must match secret/infra/github/agents/<handle>'
    )
  }
  return value
}

function extractKvData(payload) {
  if (!payload || typeof payload !== 'object') return {}
  const data = payload.data
  if (!data || typeof data !== 'object') return {}
  const inner = data.data
  return inner && typeof inner === 'object' && !Array.isArray(inner) ? inner : {}
}

export function parseKvPayload(raw, sourcePath = 'OpenBao secret') {
  let payload
  try {
    payload = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    throw new SecretsError('OpenBao secret response is invalid')
  }
  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload) ||
    !payload.data ||
    typeof payload.data !== 'object' ||
    Array.isArray(payload.data) ||
    !payload.data.data ||
    typeof payload.data.data !== 'object' ||
    Array.isArray(payload.data.data)
  ) {
    throw new SecretsError('OpenBao secret response is invalid')
  }
  const data = extractKvData(payload)
  const out = {}
  for (const [key, value] of Object.entries(data)) {
    if (!ENV_KEY_RE.test(key)) {
      throw new SecretsError(
        `OpenBao secret at ${sourcePath} contains a key that is not a valid environment name`
      )
    }
    if (
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'boolean'
    ) {
      throw new SecretsError(
        `OpenBao secret at ${sourcePath} contains a non-scalar value for ${key}`
      )
    }
    const text = String(value)
    if (text.length === 0) continue
    out[key] = text
  }
  return out
}

export function baoKvGet(path, { runnerEnv = process.env } = {}) {
  const cli = runnerEnv.BAO_BIN || 'bao'
  const result = spawnSync(cli, ['kv', 'get', '-format=json', path], {
    encoding: 'utf8',
    timeout: 30000,
    env: runnerEnv,
  })
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      throw new SecretsError(
        'OpenBao CLI (bao) is not available on the host; install bao and log in with ' +
          'your workstation user (workstation-<handle>) that can read this path: ' +
          'bao login -no-print -method=userpass username=workstation-<handle>'
      )
    }
    throw new SecretsError('Could not read OpenBao secret from the host')
  }
  if (result.status !== 0) {
    throw new SecretsError(
      `OpenBao secret is unavailable at ${path}; log in with your workstation user ` +
        `(workstation-<handle>) that can read this path: ` +
        `bao login -no-print -method=userpass username=workstation-<handle> ` +
        `(admin/break-glass actions use operator)`
    )
  }
  return result.stdout
}

export function loadDevSecrets({
  repo,
  profile,
  paths,
  runner,
  env = process.env,
}) {
  const repoProfile = profile || getSandboxProfile(repo)
  const selectedPaths = (paths && paths.length > 0 ? paths : repoProfile.devSecretPaths).map(
    validateDevSecretPath
  )
  const getSecret = runner || ((secretPath) => baoKvGet(secretPath, { runnerEnv: env }))
  const secrets = {}
  for (const secretPath of selectedPaths) {
    const payload = parseKvPayload(getSecret(secretPath), secretPath)
    for (const [key, value] of Object.entries(payload)) {
      if (Object.prototype.hasOwnProperty.call(secrets, key) && secrets[key] !== value) {
        throw new SecretsError(`Conflicting dev secret key from OpenBao: ${key}`)
      }
      secrets[key] = value
    }
  }
  return secrets
}

export const PROTECTED_CONTAINER_ENV_KEYS = new Set([
  'HOME',
  'PATH',
  'TERM',
  'LANG',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'NO_PROXY',
  'http_proxy',
  'https_proxy',
  'no_proxy',
  'GH_TOKEN',
  'GITHUB_TOKEN',
  'BAO_TOKEN',
  'VAULT_TOKEN',
  'OPENBAO_TOKEN',
])

export function assertSafeDevSecretKeys(keys) {
  for (const key of keys) {
    if (
      PROTECTED_CONTAINER_ENV_KEYS.has(key) ||
      key.startsWith('GIT_') ||
      key.startsWith('WORKTREE_') ||
      key.startsWith('ORG_SANDBOX_')
    ) {
      throw new SecretsError(`Refusing to inject protected environment key: ${key}`)
    }
  }
}
