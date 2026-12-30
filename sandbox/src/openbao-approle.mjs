import { spawnSync } from 'node:child_process'
import { SecretsError } from './secrets.mjs'

export const APPROLE_KEYCHAIN_SERVICE_PREFIX = 'org-sandbox-openbao-approle'
export const APPROLE_ROLE_ID_SERVICE = `${APPROLE_KEYCHAIN_SERVICE_PREFIX}.role-id`
export const APPROLE_SECRET_ID_SERVICE = `${APPROLE_KEYCHAIN_SERVICE_PREFIX}.secret-id`
export const APPROLE_HANDLE_ENV = 'ORG_SANDBOX_APPROLE_HANDLE'

const APPROLE_HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/
const AGENT_APP_PATH_RE = /^secret\/infra\/github\/agents\/([^/]+)$/
const OPENBAO_TOKEN_ENV_KEYS = ['BAO_TOKEN', 'VAULT_TOKEN', 'OPENBAO_TOKEN']

function isValidApproleHandle(handle) {
  return (
    typeof handle === 'string' &&
    APPROLE_HANDLE_RE.test(handle) &&
    !handle.includes('--')
  )
}

export function validateApproleHandle(input) {
  const handle = String(input || '').trim()
  if (!isValidApproleHandle(handle)) {
    throw new SecretsError(
      'OpenBao AppRole handle must be 1-39 lowercase letters, digits, or single hyphens'
    )
  }
  return handle
}

export function deriveApproleHandle({ env = process.env, openbaoPath } = {}) {
  const configured = String(env?.[APPROLE_HANDLE_ENV] || '').trim()
  if (configured) return validateApproleHandle(configured)
  const rawPath = String(openbaoPath || env?.AGENT_GITHUB_APP_PATH || '').trim()
  const match = rawPath.match(AGENT_APP_PATH_RE)
  if (!match) return null
  return isValidApproleHandle(match[1]) ? match[1] : null
}

function redactSecrets(text, secrets = []) {
  let output = String(text || '')
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length >= 4) {
      output = output.split(secret).join('[redacted]')
    }
  }
  return output
    .replace(/ghs_[A-Za-z0-9._-]+/g, '[redacted]')
    .replace(/hvs\.[A-Za-z0-9._-]+/g, '[redacted]')
    .replace(/\bs\.[A-Za-z0-9._-]{8,}/g, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
}

function lastErrorLine(result) {
  return String(result?.stderr || '')
    .trim()
    .split('\n')
    .filter(Boolean)
    .pop()
}

function readKeychainItem(service, handle, { env, spawnSyncImpl }) {
  const result = spawnSyncImpl(
    'security',
    ['find-generic-password', '-w', '-s', service, '-a', handle],
    {
      encoding: 'utf8',
      timeout: 10000,
      env,
    }
  )
  if (result?.error) {
    if (result.error.code === 'ENOENT') return null
    throw new SecretsError('Could not read OpenBao AppRole credentials from macOS Keychain')
  }
  if (result?.status === 44) return null
  if (result?.status !== 0) {
    throw new SecretsError(
      `Could not read OpenBao AppRole Keychain item ${service} for account ${handle}`
    )
  }
  const value = String(result.stdout || '').trim()
  return value || null
}

export function readApproleCredentialsFromKeychain(
  handle,
  { env = process.env, spawnSyncImpl = spawnSync } = {}
) {
  const validatedHandle = validateApproleHandle(handle)
  const roleId = readKeychainItem(APPROLE_ROLE_ID_SERVICE, validatedHandle, {
    env,
    spawnSyncImpl,
  })
  if (!roleId) return null
  const secretId = readKeychainItem(APPROLE_SECRET_ID_SERVICE, validatedHandle, {
    env,
    spawnSyncImpl,
  })
  if (!secretId) return null
  return { roleId, secretId }
}

export function loginWithApprole({
  handle,
  roleId,
  secretId,
  env = process.env,
  spawnSyncImpl = spawnSync,
}) {
  const validatedHandle = validateApproleHandle(handle)
  if (typeof roleId !== 'string' || !roleId || typeof secretId !== 'string' || !secretId) {
    throw new SecretsError('OpenBao AppRole credentials are incomplete')
  }
  const childEnv = { ...env }
  for (const key of OPENBAO_TOKEN_ENV_KEYS) delete childEnv[key]
  const baoBin = env.BAO_BIN || 'bao'
  const result = spawnSyncImpl(
    baoBin,
    ['write', '-format=json', 'auth/approle/login', '-'],
    {
      encoding: 'utf8',
      timeout: 30000,
      input: JSON.stringify({ role_id: roleId, secret_id: secretId }),
      env: childEnv,
    }
  )
  if (result?.error) {
    if (result.error.code === 'ENOENT') {
      throw new SecretsError(
        'OpenBao CLI (bao) is not available on the host for AppRole login'
      )
    }
    throw new SecretsError('Could not log in to OpenBao with AppRole')
  }
  if (result?.status !== 0) {
    const detail = redactSecrets(lastErrorLine(result), [roleId, secretId])
    throw new SecretsError(
      detail
        ? `OpenBao AppRole login failed for ${validatedHandle}: ${detail.slice(0, 200)}`
        : `OpenBao AppRole login failed for ${validatedHandle}`
    )
  }
  let payload
  try {
    payload = JSON.parse(result.stdout)
  } catch {
    throw new SecretsError('OpenBao AppRole login response is invalid')
  }
  const token = payload?.auth?.client_token
  if (
    typeof token !== 'string' ||
    token.length === 0 ||
    /\s/.test(token)
  ) {
    throw new SecretsError('OpenBao AppRole login response did not include a valid token')
  }
  return token
}

export function loadApproleToken({
  openbaoPath,
  env = process.env,
  spawnSyncImpl = spawnSync,
} = {}) {
  const handle = deriveApproleHandle({ env, openbaoPath })
  if (!handle) return null
  const credentials = readApproleCredentialsFromKeychain(handle, {
    env,
    spawnSyncImpl,
  })
  if (!credentials) return null
  const token = loginWithApprole({
    handle,
    roleId: credentials.roleId,
    secretId: credentials.secretId,
    env,
    spawnSyncImpl,
  })
  return { handle, token }
}
