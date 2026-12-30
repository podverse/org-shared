import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  TOKEN_REFRESH_AFTER_MS,
  mintGithubToken,
  withoutOpenBaoTokenEnv,
} from './github-token.mjs'
import {
  getSandboxStateDir,
  loadSessionState,
  saveSessionState,
} from './session-store.mjs'

const CLI_SCRIPT = fileURLToPath(new URL('../bin/org-sandbox.mjs', import.meta.url))

export const MAX_REFRESH_ERROR_LENGTH = 300

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function sanitizeRefreshError(error, maxLength = MAX_REFRESH_ERROR_LENGTH) {
  const raw =
    typeof error === 'string'
      ? error
      : error && error.message
        ? String(error.message)
        : 'Token refresh failed'
  const singleLine = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
  const redacted = singleLine
    .replace(/ghs_[A-Za-z0-9._-]+/g, '[redacted]')
    .replace(/hvs\.[A-Za-z0-9._-]+/g, '[redacted]')
    .replace(/\bs\.[A-Za-z0-9._-]{8,}/g, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
  return (redacted || 'Token refresh failed').slice(0, Math.max(1, maxLength))
}

export function applyRefreshSuccess(state, minted) {
  return {
    ...state,
    githubTokenInjected: true,
    githubTokenExpiresAt: new Date(minted.expiresAtMs).toISOString(),
    githubTokenRefreshedAt: new Date(minted.mintedAtMs).toISOString(),
    lastRefreshError: null,
    lastRefreshErrorAt: null,
  }
}

export function applyRefreshFailure(state, error, now = new Date()) {
  const at = now instanceof Date ? now : new Date(now)
  return {
    ...state,
    lastRefreshError: sanitizeRefreshError(error),
    lastRefreshErrorAt: at.toISOString(),
  }
}

export function sessionObservabilityFields(state) {
  return {
    githubTokenInjected: Boolean(state.githubTokenInjected),
    githubTokenExpiresAt: state.githubTokenExpiresAt || null,
    githubTokenRefreshedAt: state.githubTokenRefreshedAt || null,
    lastRefreshError: state.lastRefreshError || null,
    lastRefreshErrorAt: state.lastRefreshErrorAt || null,
  }
}

export function appendRefreshLog(sessionId, message, env = process.env) {
  try {
    const dir = getSandboxStateDir(env)
    fs.mkdirSync(dir, { recursive: true })
    fs.appendFileSync(
      path.join(dir, `${sessionId}.refresh.log`),
      `${new Date().toISOString()} ${String(message).slice(0, 500)}\n`,
      { mode: 0o600 }
    )
  } catch {
    // Best-effort host log; never fail the refresher on logging.
  }
}

export function startTokenRefresher({
  sessionId,
  container,
  repo,
  openbaoPath,
  apiUrl,
  env = process.env,
}) {
  const args = [
    CLI_SCRIPT,
    '__refresh-token',
    '--repo',
    repo,
    '--openbao-path',
    openbaoPath,
    '--session-id',
    sessionId,
  ]
  if (container) args.push('--container', container)
  if (apiUrl) args.push('--api-url', apiUrl)
  const child = spawn(process.execPath, args, {
    detached: true,
    stdio: 'ignore',
    env: withoutOpenBaoTokenEnv(env),
  })
  child.unref()
  return child.pid
}

export async function runTokenRefresherLoop({
  sessionId,
  repo,
  openbaoPath,
  apiUrl,
  env = process.env,
  sleepImpl = sleep,
  adapterResolver,
  mintToken = mintGithubToken,
}) {
  const resolveAdapter =
    adapterResolver || (await import('../adapters/index.mjs')).getAdapter
  let nextAt = Date.now() + TOKEN_REFRESH_AFTER_MS
  while (true) {
    await sleepImpl(Math.max(1000, nextAt - Date.now()))
    const state = loadSessionState(sessionId, env)
    if (!state) return 0
    const adapter = resolveAdapter(
      state.adapter || (state.mode === 'cloud' ? 'coder' : 'local-docker')
    )
    try {
      const status = await adapter.status(state)
      if (status !== 'running') return 0
      if (typeof adapter.writeFile !== 'function') {
        throw new Error(`Adapter ${adapter.name} does not support RAM-only file writes`)
      }
      const minted = mintToken({
        repo,
        openbaoPath,
        apiUrl: apiUrl || undefined,
        env,
      })
      await adapter.writeFile(state, '/run/secrets/gh-token', minted.token, '0600')
      const latest = loadSessionState(sessionId, env)
      if (latest) saveSessionState(applyRefreshSuccess(latest, minted), env)
      nextAt = minted.mintedAtMs + TOKEN_REFRESH_AFTER_MS
    } catch (error) {
      const message = sanitizeRefreshError(error)
      appendRefreshLog(sessionId, `token refresh failed: ${message}`, env)
      const latest = loadSessionState(sessionId, env)
      if (latest) saveSessionState(applyRefreshFailure(latest, error), env)
      nextAt = Date.now() + 60 * 1000
    }
  }
}
