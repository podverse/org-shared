import crypto from 'node:crypto'
import net from 'node:net'

export const OPENCODE_SERVE_PASSWORD_PATH = '/run/secrets/opencode-serve-password'
export const OPENCODE_SERVE_LOG_PATH = '/tmp/opencode-serve.log'
export const OPENCODE_AUTH_USERNAME = 'opencode'

export function generateServePassword() {
  return crypto.randomBytes(32).toString('base64url')
}

export function basicAuthHeader(password) {
  const encoded = Buffer.from(`${OPENCODE_AUTH_USERNAME}:${password}`, 'utf8').toString('base64')
  return `Basic ${encoded}`
}

export function sanitizeServerLogs(raw) {
  if (!raw) return ''
  return String(raw)
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== '')
    .filter((line) => !/(server\s+password|authorization:|bearer\s+|\/auth\/connect\/|ghs_|token["']?\s*:)/i.test(line))
    .slice(-10)
    .join('\n')
}

export function findConflictingSessionForPort(
  sessions,
  port,
  { excludeSessionId = null, isSessionActive = () => true } = {}
) {
  const targetPort = Number(port)
  if (!Number.isInteger(targetPort)) return null
  for (const session of sessions || []) {
    if (!session || session.id === excludeSessionId) continue
    if (Number(session.servePort) !== targetPort) continue
    if (isSessionActive(session)) return session
  }
  return null
}

export function assertLocalPortAvailable(port, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.once('error', (error) => {
      if (error && error.code === 'EADDRINUSE') {
        reject(
          new Error(
            `Port ${host}:${port} is already in use by another process; stop the conflicting service or choose a different port`
          )
        )
        return
      }
      reject(new Error(`Could not verify availability of ${host}:${port}: ${error.message}`))
    })
    server.listen({ host, port, exclusive: true }, () => {
      server.close((closeErr) => {
        if (closeErr) {
          reject(closeErr)
          return
        }
        resolve()
      })
    })
  })
}

async function fetchWithTimeout(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

export async function probeOpenCodeApi({
  port,
  password,
  fetchImpl = fetch,
  timeoutMs = 2000,
}) {
  if (!password) {
    return { ok: false, status: 0, unauthorized: false, reason: 'missing server password' }
  }
  const url = `http://127.0.0.1:${port}/api/config`
  let response
  try {
    response = await fetchWithTimeout(
      fetchImpl,
      url,
      {
        method: 'GET',
        headers: {
          authorization: basicAuthHeader(password),
          accept: 'application/json',
        },
      },
      timeoutMs
    )
  } catch (error) {
    return {
      ok: false,
      status: 0,
      unauthorized: false,
      reason: error?.name === 'AbortError' ? 'request timed out' : error?.message || 'connection failed',
    }
  }

  if (response.status === 401) {
    return {
      ok: false,
      status: 401,
      unauthorized: true,
      reason: 'server on 127.0.0.1:' + port + ' rejected this session credentials (port may belong to another server)',
    }
  }

  const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase()
  if (response.status !== 200) {
    return {
      ok: false,
      status: response.status,
      unauthorized: false,
      reason: `unexpected HTTP ${response.status} from /api/config`,
    }
  }
  if (!contentType.includes('application/json')) {
    return {
      ok: false,
      status: response.status,
      unauthorized: false,
      reason: `expected JSON from /api/config but received ${contentType || 'unknown content-type'}`,
    }
  }

  try {
    const payload = await response.json()
    if (!Array.isArray(payload)) {
      return {
        ok: false,
        status: response.status,
        unauthorized: false,
        reason: 'unexpected JSON shape from /api/config',
      }
    }
    return { ok: true, status: 200, unauthorized: false, reason: '' }
  } catch {
    return {
      ok: false,
      status: response.status,
      unauthorized: false,
      reason: 'invalid JSON response from /api/config',
    }
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function waitForOpenCodeServerReady({
  port,
  password,
  containerName,
  ingressProxyName,
  isContainerRunning,
  isIngressRunning,
  fetchImpl = fetch,
  timeoutMs = 15000,
  pollIntervalMs = 250,
  requestTimeoutMs = 2000,
  getFailureLogs = null,
}) {
  const deadline = Date.now() + timeoutMs
  let lastProbe = { ok: false, status: 0, unauthorized: false, reason: 'timed out waiting for server' }

  while (true) {
    if (!isContainerRunning()) {
      throw new Error(
        `Sandbox container ${containerName} stopped while starting OpenCode server on 127.0.0.1:${port}`
      )
    }
    if (!isIngressRunning()) {
      throw new Error(
        `Ingress proxy ${ingressProxyName} stopped while starting OpenCode server on 127.0.0.1:${port}`
      )
    }

    lastProbe = await probeOpenCodeApi({
      port,
      password,
      fetchImpl,
      timeoutMs: requestTimeoutMs,
    })
    if (lastProbe.ok) {
      return { ok: true }
    }

    if (Date.now() >= deadline) break
    await delay(Math.min(pollIntervalMs, Math.max(10, deadline - Date.now())))
  }

  let logDetail = ''
  if (typeof getFailureLogs === 'function') {
    try {
      const sanitized = sanitizeServerLogs(getFailureLogs())
      if (sanitized) logDetail = `\nServer log tail:\n${sanitized}`
    } catch {
      // Best-effort diagnostics only.
    }
  }

  throw new Error(
    `OpenCode server in ${containerName} did not become ready on http://127.0.0.1:${port} via ${ingressProxyName} within ${timeoutMs}ms (${lastProbe.reason})${logDetail}`
  )
}

export async function requestPairingCode({
  port,
  password,
  fetchImpl = fetch,
  timeoutMs = 5000,
}) {
  if (!password) {
    throw new Error('Cannot request pairing code without server credentials')
  }
  const url = `http://127.0.0.1:${port}/api/pair`
  let response
  try {
    response = await fetchWithTimeout(
      fetchImpl,
      url,
      {
        method: 'POST',
        headers: {
          authorization: basicAuthHeader(password),
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: '{}',
      },
      timeoutMs
    )
  } catch (error) {
    throw new Error(
      `Failed to request pairing code from http://127.0.0.1:${port}/api/pair: ${error?.message || 'request failed'}`
    )
  }

  if (response.status !== 200) {
    throw new Error(
      `OpenCode server at http://127.0.0.1:${port} rejected pairing request with HTTP ${response.status}`
    )
  }

  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error(`OpenCode server at http://127.0.0.1:${port} returned invalid JSON from /api/pair`)
  }

  const code = typeof payload?.code === 'string' ? payload.code.trim() : ''
  if (!code) {
    throw new Error(`OpenCode server at http://127.0.0.1:${port} did not return a pairing code`)
  }
  const expiresIn =
    typeof payload?.expires_in === 'number' && Number.isFinite(payload.expires_in)
      ? payload.expires_in
      : 300

  return {
    code,
    expiresIn,
    pairUrl: `http://127.0.0.1:${port}/auth/connect/${code}`,
  }
}
