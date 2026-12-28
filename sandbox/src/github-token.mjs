import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { SecretsError, validateAgentAppPath } from './secrets.mjs'

export const TOKEN_REFRESH_AFTER_MS = 50 * 60 * 1000
export const TOKEN_LIFETIME_SECONDS = 60 * 60
const DEFAULT_WRAPPER = fileURLToPath(new URL('../bin/github-app-token.py', import.meta.url))
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const TOKEN_RE = /^ghs_[A-Za-z0-9_]{8,}$/

export function computeRefreshDelayMs({ mintedAtMs, nowMs = Date.now(), refreshAfterMs = TOKEN_REFRESH_AFTER_MS }) {
  return Math.max(1000, mintedAtMs + refreshAfterMs - nowMs)
}

export function mintGithubToken({
  repo,
  openbaoPath,
  apiUrl,
  env = process.env,
  pythonBin = 'python3',
  scriptPath = DEFAULT_WRAPPER,
  spawnSyncImpl = spawnSync,
  now = Date.now,
}) {
  if (typeof repo !== 'string' || !REPO_RE.test(repo)) {
    throw new SecretsError('GitHub App token target repository must be owner/name')
  }
  const appPath = validateAgentAppPath(openbaoPath)
  const args = [scriptPath, '--repo', repo, '--openbao-path', appPath]
  if (apiUrl) args.push('--api-url', apiUrl)
  const result = spawnSyncImpl(pythonBin, args, {
    encoding: 'utf8',
    timeout: 30000,
    env,
  })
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
