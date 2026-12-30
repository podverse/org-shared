import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { SecretsError, validateAgentAppPath } from './secrets.mjs'
import { loadApproleToken } from './openbao-approle.mjs'

export const TOKEN_REFRESH_AFTER_MS = 50 * 60 * 1000
export const TOKEN_LIFETIME_SECONDS = 60 * 60
export const OPENBAO_TOKEN_ENV_KEYS = Object.freeze(['BAO_TOKEN', 'VAULT_TOKEN', 'OPENBAO_TOKEN'])
const DEFAULT_WRAPPER = fileURLToPath(new URL('../bin/github-app-token.py', import.meta.url))
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const TOKEN_RE = /^ghs_\S{8,}$/

export function computeRefreshDelayMs({ mintedAtMs, nowMs = Date.now(), refreshAfterMs = TOKEN_REFRESH_AFTER_MS }) {
  return Math.max(1000, mintedAtMs + refreshAfterMs - nowMs)
}

export function withoutOpenBaoTokenEnv(env = process.env) {
  const sanitized = { ...env }
  for (const key of OPENBAO_TOKEN_ENV_KEYS) delete sanitized[key]
  return sanitized
}

export function buildGithubGitEnv(token, baseEnv = process.env) {
  if (
    typeof token !== 'string' ||
    !TOKEN_RE.test(token) ||
    anyWhitespace(token)
  ) {
    throw new SecretsError('GitHub App token helper did not return a ghs_ installation token')
  }
  const env = { ...baseEnv }
  delete env.GITHUB_TOKEN
  env.GH_TOKEN = token
  env.GH_PROMPT_DISABLED = '1'
  env.GIT_TERMINAL_PROMPT = '0'
  env.GIT_CONFIG_COUNT = '1'
  env.GIT_CONFIG_KEY_0 = 'http.extraHeader'
  const credentials = Buffer.from(`x-access-token:${token}`, 'ascii').toString('base64')
  env.GIT_CONFIG_VALUE_0 = `Authorization: Basic ${credentials}`
  return env
}

function anyWhitespace(value) {
  return /\s/.test(value)
}

function hasOpenBaoTokenEnv(env) {
  return OPENBAO_TOKEN_ENV_KEYS.some((key) => typeof env[key] === 'string' && env[key] !== '')
}

export function mintGithubToken({
  repo,
  openbaoPath,
  apiUrl,
  env = process.env,
  pythonBin = 'python3',
  scriptPath = DEFAULT_WRAPPER,
  spawnSyncImpl = spawnSync,
  approleSpawnSyncImpl = spawnSync,
  now = Date.now,
}) {
  if (typeof repo !== 'string' || !REPO_RE.test(repo)) {
    throw new SecretsError('GitHub App token target repository must be owner/name')
  }
  const appPath = validateAgentAppPath(openbaoPath)
  const approle = loadApproleToken({
    openbaoPath: appPath,
    env,
    spawnSyncImpl: approleSpawnSyncImpl,
  })
  const args = [scriptPath, '--repo', repo, '--openbao-path', appPath]
  if (apiUrl) args.push('--api-url', apiUrl)
  if (approle?.token) args.push('--approle-token-stdin')
  const run = (runEnv, input) =>
    spawnSyncImpl(pythonBin, args, {
      encoding: 'utf8',
      timeout: 30000,
      env: runEnv,
      ...(input === undefined ? {} : { input }),
    })
  let result
  if (approle?.token) {
    result = run(
      withoutOpenBaoTokenEnv(env),
      JSON.stringify({ openbao_token: approle.token })
    )
  } else {
    result = run(env)
    if (result.status !== 0 && hasOpenBaoTokenEnv(env)) {
      const fallback = run(withoutOpenBaoTokenEnv(env))
      if (fallback.status === 0) result = fallback
    }
  }
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      throw new SecretsError('python3 is required on the host to mint GitHub App tokens')
    }
    throw new SecretsError('Could not run the host GitHub App token helper')
  }
  if (result.status !== 0) {
    const detail = String(result.stderr || '').trim().split('\n').filter(Boolean).pop()
    throw new SecretsError(
      detail ? `GitHub App token helper failed: ${detail}` : 'GitHub App token helper failed'
    )
  }
  let payload
  try {
    payload = JSON.parse(result.stdout)
  } catch {
    throw new SecretsError('GitHub App token helper returned invalid JSON')
  }
  const token = payload?.token
  const expiresAt = Number(payload?.expires_at)
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) {
    throw new SecretsError('GitHub App token helper did not return a ghs_ installation token')
  }
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) {
    throw new SecretsError('GitHub App token helper did not return a valid expiry')
  }
  return {
    token,
    expiresAtMs: expiresAt * 1000,
    mintedAtMs: now(),
  }
}
