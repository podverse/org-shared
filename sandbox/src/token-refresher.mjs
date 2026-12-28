import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { TOKEN_REFRESH_AFTER_MS, mintGithubToken } from './github-token.mjs'
import {
  getSandboxStateDir,
  loadSessionState,
  saveSessionState,
} from './session-store.mjs'

const CLI_SCRIPT = fileURLToPath(new URL('../bin/org-sandbox.mjs', import.meta.url))

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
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
  if (apiUrl) args.push('--api-url', apiUrl)
  const child = spawn(process.execPath, args, {
    detached: true,
    stdio: 'ignore',
    env,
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
      const minted = mintToken({
        repo,
        openbaoPath,
        apiUrl: apiUrl || undefined,
        env,
      })
      await adapter.writeFile(state, '/run/secrets/gh-token', minted.token, '0600')
      const latest = loadSessionState(sessionId, env)
      if (latest) {
        saveSessionState(
          {
            ...latest,
            githubTokenExpiresAt: new Date(minted.expiresAtMs).toISOString(),
            githubTokenRefreshedAt: new Date(minted.mintedAtMs).toISOString(),
          },
          env
        )
      }
      nextAt = minted.mintedAtMs + TOKEN_REFRESH_AFTER_MS
    } catch (error) {
      appendRefreshLog(sessionId, `token refresh failed: ${error.message}`, env)
      nextAt = Date.now() + 60 * 1000
    }
  }
}
