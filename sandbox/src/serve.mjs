import crypto from 'node:crypto'
import net from 'node:net'
import {
  GUI_SERVE_PORT_RANGE_END,
  GUI_SERVE_PORT_RANGE_START,
} from './profiles.mjs'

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

export async function allocateServePort({
  sessions = [],
  isSessionActive = () => true,
  checkPortAvailable = assertLocalPortAvailable,
  rangeStart = GUI_SERVE_PORT_RANGE_START,
  rangeEnd = GUI_SERVE_PORT_RANGE_END,
} = {}) {
  const usedPorts = new Set()
  for (const session of sessions) {
    if (!session || !session.servePort) continue
    if (isSessionActive(session)) {
      usedPorts.add(Number(session.servePort))
    }
  }

  for (let port = rangeStart; port <= rangeEnd; port += 1) {
    if (usedPorts.has(port)) continue
    try {
      await checkPortAvailable(port)
      return port
    } catch {
      // Port occupied on host; try next candidate in safe range.
    }
  }

  throw new Error(
    `No free GUI serve ports available in reserved range ${rangeStart}-${rangeEnd}; stop unused sandboxes first`
  )
}

export async function createOpenCodeSession({
  port,
  password,
  directory = '/workspace',
  title = '',
  model = null,
  fetchImpl = fetch,
  timeoutMs = 5000,
}) {
  if (!password) {
    throw new Error('Cannot create OpenCode session without server credentials')
  }
  const payload = { directory }
  if (title) payload.title = title
  if (model) payload.model = model

  const response = await fetchWithTimeout(
    fetchImpl,
    `http://127.0.0.1:${port}/api/session`,
    {
      method: 'POST',
      headers: {
        authorization: basicAuthHeader(password),
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(payload),
    },
    timeoutMs
  )
  if (response.status !== 200 && response.status !== 201) {
    throw new Error(
      `OpenCode server at http://127.0.0.1:${port} rejected session creation with HTTP ${response.status}`
    )
  }
  const body = await response.json()
  const sessionId = body?.data?.id || body?.id || ''
  if (!sessionId || typeof sessionId !== 'string') {
    throw new Error(`OpenCode server at http://127.0.0.1:${port} did not return a session ID`)
  }
  return { sessionId }
}

export async function sendOpenCodePrompt({
  port,
  password,
  sessionId,
  text,
  fetchImpl = fetch,
  timeoutMs = 10000,
}) {
  if (!password) {
    throw new Error('Cannot send OpenCode prompt without server credentials')
  }
  if (!sessionId) throw new Error('sessionId is required')
  if (!text || typeof text !== 'string') throw new Error('prompt text is required')

  const response = await fetchWithTimeout(
    fetchImpl,
    `http://127.0.0.1:${port}/api/session/${encodeURIComponent(sessionId)}/prompt`,
    {
      method: 'POST',
      headers: {
        authorization: basicAuthHeader(password),
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({ text }),
    },
    timeoutMs
  )
  if (response.status !== 200 && response.status !== 201 && response.status !== 202) {
    throw new Error(
      `OpenCode server at http://127.0.0.1:${port} rejected prompt submission with HTTP ${response.status}`
    )
  }
  const body = await response.json().catch(() => ({}))
  return { messageId: body?.data?.id || body?.id || null }
}

function extractMessageText(message) {
  if (!message || typeof message !== 'object') return ''
  if (typeof message.text === 'string' && message.text.trim()) {
    return message.text.trim()
  }
  if (typeof message.payload?.text === 'string' && message.payload.text.trim()) {
    return message.payload.text.trim()
  }
  if (Array.isArray(message.content)) {
    const parts = message.content
      .filter((part) => part && part.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text.trim())
      .filter(Boolean)
    if (parts.length > 0) return parts.join('\n')
  }
  return ''
}

function truncateSanitized(raw, maxLen = 500) {
  const cleaned = sanitizeServerLogs(raw)
  if (cleaned.length <= maxLen) return cleaned
  return `${cleaned.slice(0, maxLen - 3)}...`
}

export async function archiveIdleOpenCodeSessions({
  port,
  password,
  excludeSessionIds = [],
  fetchImpl = fetch,
  timeoutMs = 5000,
}) {
  if (!port || !password) {
    return { archivedIds: [] }
  }
  const headers = {
    authorization: basicAuthHeader(password),
    accept: 'application/json',
  }
  const excluded = new Set(excludeSessionIds.filter(Boolean))

  try {
    const [sessionsRes, activeRes] = await Promise.all([
      fetchWithTimeout(
        fetchImpl,
        `http://127.0.0.1:${port}/api/session?archived=false`,
        { method: 'GET', headers },
        timeoutMs
      ),
      fetchWithTimeout(
        fetchImpl,
        `http://127.0.0.1:${port}/api/session/active`,
        { method: 'GET', headers },
        timeoutMs
      ),
    ])

    if (sessionsRes.status !== 200) {
      return { archivedIds: [] }
    }

    const sessionsBody = await sessionsRes.json().catch(() => ({}))
    const activeBody = activeRes.status === 200 ? await activeRes.json().catch(() => ({})) : {}
    const list = Array.isArray(sessionsBody?.data) ? sessionsBody.data : []
    const activeMap =
      activeBody?.data && typeof activeBody.data === 'object' && !Array.isArray(activeBody.data)
        ? activeBody.data
        : {}
    const activeIds = new Set(Object.keys(activeMap))

    const archivedIds = []
    for (const session of list) {
      if (!session || typeof session.id !== 'string') continue
      if (session.archived || session.time?.archived) continue
      if (activeIds.has(session.id) || excluded.has(session.id)) continue
      try {
        const patchRes = await fetchWithTimeout(
          fetchImpl,
          `http://127.0.0.1:${port}/api/session/${encodeURIComponent(session.id)}`,
          {
            method: 'PATCH',
            headers: {
              ...headers,
              'content-type': 'application/json',
            },
            body: JSON.stringify({ archived: true }),
          },
          timeoutMs
        )
        if (patchRes.status >= 200 && patchRes.status < 300) {
          archivedIds.push(session.id)
        }
      } catch {
        // Best-effort per session; do not block spawning a new session.
      }
    }

    return { archivedIds }
  } catch {
    return { archivedIds: [] }
  }
}

function timestampToIso(value) {
  if (value === null || value === undefined || value === false || value === '' || typeof value === 'boolean') {
    return null
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function timestampToMs(value) {
  if (value === null || value === undefined || value === false || value === '' || typeof value === 'boolean') {
    return 0
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

function archivedTimestampOf(session) {
  const timeArchived = session?.time?.archived
  if (timeArchived !== undefined && timeArchived !== null && timeArchived !== false) {
    return timeArchived
  }
  if (session?.archivedAt !== undefined && session?.archivedAt !== null) {
    return session.archivedAt
  }
  if (typeof session?.archived === 'number' || typeof session?.archived === 'string') {
    return session.archived
  }
  return null
}

async function fetchArchivedSessionList({ port, headers, fetchImpl, timeoutMs }) {
  try {
    const response = await fetchWithTimeout(
      fetchImpl,
      `http://127.0.0.1:${port}/api/session?archived=true`,
      { method: 'GET', headers },
      timeoutMs
    )
    if (response.status !== 200) return []
    const body = await response.json().catch(() => ({}))
    return Array.isArray(body?.data) ? body.data : []
  } catch {
    return []
  }
}

export async function fetchSandboxSessionSummary({
  port,
  password,
  includeMessages = false,
  fetchImpl = fetch,
  timeoutMs = 3000,
}) {
  const emptySummary = {
    reachable: false,
    busy: false,
    activeCount: 0,
    sessionCount: 0,
    latestSession: null,
    archivedCount: 0,
    latestArchivedSession: null,
  }
  if (!port || !password) {
    return emptySummary
  }
  const headers = {
    authorization: basicAuthHeader(password),
    accept: 'application/json',
  }

  try {
    const [sessionsRes, activeRes, archivedList] = await Promise.all([
      fetchWithTimeout(
        fetchImpl,
        `http://127.0.0.1:${port}/api/session?archived=false`,
        { method: 'GET', headers },
        timeoutMs
      ),
      fetchWithTimeout(fetchImpl, `http://127.0.0.1:${port}/api/session/active`, { method: 'GET', headers }, timeoutMs),
      fetchArchivedSessionList({ port, headers, fetchImpl, timeoutMs }),
    ])

    if (sessionsRes.status !== 200) {
      return emptySummary
    }

    const sessionsBody = await sessionsRes.json().catch(() => ({}))
    const activeBody = activeRes.status === 200 ? await activeRes.json().catch(() => ({})) : {}

    const list = Array.isArray(sessionsBody?.data) ? sessionsBody.data : []
    const activeMap =
      activeBody?.data && typeof activeBody.data === 'object' && !Array.isArray(activeBody.data)
        ? activeBody.data
        : {}
    const activeIds = new Set(Object.keys(activeMap))

    const loadMessageFields = async (sessionId) => {
      const msgRes = await fetchWithTimeout(
        fetchImpl,
        `http://127.0.0.1:${port}/api/session/${encodeURIComponent(sessionId)}/message`,
        { method: 'GET', headers },
        timeoutMs
      )
      if (msgRes.status !== 200) return null
      const msgBody = await msgRes.json().catch(() => ({}))
      const messages = Array.isArray(msgBody?.data) ? msgBody.data : []
      const newestUser = messages.find((m) => m?.type === 'user' && extractMessageText(m))
      const newestAssistant = messages.find((m) => m?.type === 'assistant' && extractMessageText(m))
      return {
        lastUserText: newestUser ? truncateSanitized(extractMessageText(newestUser)) : null,
        lastAssistantText: newestAssistant ? truncateSanitized(extractMessageText(newestAssistant)) : null,
      }
    }

    const sorted = [...list].sort(
      (a, b) => Number(b?.time?.updated || b?.time?.created || 0) - Number(a?.time?.updated || a?.time?.created || 0)
    )
    const latest = sorted[0] || null

    let latestSession = null
    if (latest && latest.id) {
      latestSession = {
        id: latest.id,
        title: typeof latest.title === 'string' ? latest.title : '(untitled)',
        updatedAt: latest.time?.updated ? new Date(latest.time.updated).toISOString() : null,
        busy: activeIds.has(latest.id),
      }

      if (includeMessages) {
        const messageFields = await loadMessageFields(latest.id)
        if (messageFields) Object.assign(latestSession, messageFields)
      }
    }

    const sortedArchived = [...archivedList].sort((a, b) => {
      const aArchived = archivedTimestampOf(a)
      const bArchived = archivedTimestampOf(b)
      const aTime = aArchived
        ? timestampToMs(aArchived)
        : Number(a?.time?.updated || a?.time?.created || 0)
      const bTime = bArchived
        ? timestampToMs(bArchived)
        : Number(b?.time?.updated || b?.time?.created || 0)
      return bTime - aTime
    })
    const latestArchived = sortedArchived[0] || null

    let latestArchivedSession = null
    if (latestArchived && latestArchived.id) {
      latestArchivedSession = {
        id: latestArchived.id,
        title: typeof latestArchived.title === 'string' ? latestArchived.title : '(untitled)',
        updatedAt: timestampToIso(latestArchived.time?.updated),
        archivedAt: timestampToIso(archivedTimestampOf(latestArchived)),
      }

      if (includeMessages) {
        try {
          const messageFields = await loadMessageFields(latestArchived.id)
          if (messageFields) Object.assign(latestArchivedSession, messageFields)
        } catch {
          // Best-effort message tails; archived session evidence must remain available.
        }
      }
    }

    return {
      reachable: true,
      busy: activeIds.size > 0,
      activeCount: activeIds.size,
      sessionCount: list.length,
      latestSession,
      archivedCount: archivedList.length,
      latestArchivedSession,
    }
  } catch {
    return emptySummary
  }
}
