import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import { getSandboxProfile, normalizeRepoName } from './profiles.mjs'
import { validateServePort } from './container-plan.mjs'

export const DEFAULT_BROKER_PORT = 48210
const PROTECTED_BRANCHES = new Set(['main', 'master', 'develop', 'staging'])
const SAFE_REPO_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/
const SAFE_BRANCH_RE = /^[a-z0-9][a-z0-9/_-]{1,80}$/
const SAFE_BASE_RE = /^[a-zA-Z0-9._/-]{1,80}$/
const SAFE_SESSION_ID_RE = /^[a-z0-9][a-z0-9-]{1,100}$/
const MAX_PROMPT_LENGTH = 16000
const MAX_BODY_BYTES = 64 * 1024

export function generateBrokerToken() {
  return crypto.randomBytes(32).toString('hex')
}

export function loadOrCreateBrokerToken(tokenPath) {
  try {
    const existing = fs.readFileSync(tokenPath, 'utf8').trim()
    if (/^[a-f0-9]{64}$/.test(existing)) {
      fs.chmodSync(tokenPath, 0o600)
      return existing
    }
  } catch (error) {
    if (!error || error.code !== 'ENOENT') throw error
  }
  const token = generateBrokerToken()
  fs.writeFileSync(tokenPath, `${token}\n`, { mode: 0o600 })
  return token
}

export function isAuthorized(req, expectedToken) {
  if (!expectedToken || typeof expectedToken !== 'string') return false
  const header = String(req.headers?.authorization || '')
  if (!header.startsWith('Bearer ')) return false
  const provided = header.slice('Bearer '.length)
  const expectedBuf = Buffer.from(expectedToken, 'utf8')
  const providedBuf = Buffer.from(provided, 'utf8')
  if (expectedBuf.length !== providedBuf.length) return false
  return crypto.timingSafeEqual(expectedBuf, providedBuf)
}

export function validateSpawnRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('Request body must be a JSON object')
  }
  const repo = normalizeRepoName(body.repo)
  if (!repo || !SAFE_REPO_RE.test(repo) || repo.includes('..')) {
    throw new Error('repo must be a valid repository name')
  }
  getSandboxProfile(repo)

  const branch = String(body.branch || '').trim()
  if (
    !branch ||
    !SAFE_BRANCH_RE.test(branch) ||
    branch.includes('..') ||
    branch.includes('//') ||
    branch.endsWith('/') ||
    PROTECTED_BRANCHES.has(branch)
  ) {
    throw new Error(
      'branch must be a safe non-protected branch name (for example feat/my-change)'
    )
  }

  let base = null
  if (body.base !== undefined && body.base !== null && body.base !== '') {
    base = String(body.base).trim()
    if (!SAFE_BASE_RE.test(base) || base.includes('..') || base.startsWith('/')) {
      throw new Error('base must be a valid git ref name')
    }
  }

  let prompt = null
  if (body.prompt !== undefined && body.prompt !== null && body.prompt !== '') {
    if (typeof body.prompt !== 'string') {
      throw new Error('prompt must be a string')
    }
    if (body.prompt.length > MAX_PROMPT_LENGTH) {
      throw new Error(`prompt exceeds maximum length of ${MAX_PROMPT_LENGTH} characters`)
    }
    prompt = body.prompt
  }

  const allowDomains = []
  if (body.allowDomains !== undefined) {
    if (!Array.isArray(body.allowDomains)) {
      throw new Error('allowDomains must be an array of strings')
    }
    for (const domain of body.allowDomains) {
      if (typeof domain !== 'string' || !domain.trim()) {
        throw new Error('Each allowDomains entry must be a non-empty string')
      }
      allowDomains.push(domain.trim())
    }
  }

  const withDevSecrets = Boolean(body.withDevSecrets)
  const servePort = validateServePort(body.servePort)

  return {
    repo,
    branch,
    base,
    prompt,
    allowDomains,
    withDevSecrets,
    servePort,
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (!raw) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(raw))
      } catch {
        reject(new Error('Invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

export class BrokerHttpError extends Error {
  constructor(statusCode, message) {
    super(message)
    this.name = 'BrokerHttpError'
    this.statusCode = statusCode
  }
}

export function createBrokerServer({
  token,
  listSandboxes,
  spawnSandbox,
  getSandboxSummary = null,
  pairSandbox = null,
  stopSandbox = null,
  cleanupSandbox = null,
}) {
  if (!token) throw new Error('Broker token is required')
  if (typeof listSandboxes !== 'function') {
    throw new Error('listSandboxes handler is required')
  }
  if (typeof spawnSandbox !== 'function') {
    throw new Error('spawnSandbox handler is required')
  }

  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')

    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, { ok: true })
      return
    }

    if (!isAuthorized(req, token)) {
      sendJson(res, 401, { error: 'Unauthorized' })
      return
    }

    if (req.method === 'GET' && url.pathname === '/sandboxes') {
      try {
        const result = await listSandboxes()
        if (Array.isArray(result)) {
          sendJson(res, 200, { sandboxes: result })
        } else {
          sendJson(res, 200, result)
        }
      } catch (err) {
        const status = err instanceof BrokerHttpError ? err.statusCode : 500
        sendJson(res, status, { error: err?.message || 'Failed to list sandboxes' })
      }
      return
    }

    if (req.method === 'POST' && url.pathname === '/sandboxes/spawn') {
      let validated
      try {
        const body = await readJsonBody(req)
        validated = validateSpawnRequest(body)
      } catch (err) {
        sendJson(res, 400, { error: err?.message || 'Invalid spawn request' })
        return
      }
      try {
        const result = await spawnSandbox(validated)
        sendJson(res, 201, result)
      } catch (err) {
        const status = err instanceof BrokerHttpError ? err.statusCode : 500
        sendJson(res, status, { error: err?.message || 'Failed to spawn sandbox' })
      }
      return
    }

    const sessionActionMatch = url.pathname.match(/^\/sandboxes\/([^/]+)\/(summary|pair|down|cleanup)$/)
    if (sessionActionMatch) {
      const sessionId = decodeURIComponent(sessionActionMatch[1])
      const action = sessionActionMatch[2]
      if (!SAFE_SESSION_ID_RE.test(sessionId)) {
        sendJson(res, 400, { error: 'Invalid sandbox session ID' })
        return
      }

      if (action === 'summary' && req.method === 'GET') {
        if (typeof getSandboxSummary !== 'function') {
          sendJson(res, 404, { error: 'Not found' })
          return
        }
        try {
          const summary = await getSandboxSummary(sessionId)
          sendJson(res, 200, summary)
        } catch (err) {
          const status = err instanceof BrokerHttpError ? err.statusCode : 500
          sendJson(res, status, { error: err?.message || 'Failed to read sandbox summary' })
        }
        return
      }

      if (action === 'pair' && req.method === 'POST') {
        if (typeof pairSandbox !== 'function') {
          sendJson(res, 404, { error: 'Not found' })
          return
        }
        try {
          const pairing = await pairSandbox(sessionId)
          sendJson(res, 200, pairing)
        } catch (err) {
          const status = err instanceof BrokerHttpError ? err.statusCode : 500
          sendJson(res, status, { error: err?.message || 'Failed to generate pairing link' })
        }
        return
      }

      if (action === 'down' && req.method === 'POST') {
        if (typeof stopSandbox !== 'function') {
          sendJson(res, 404, { error: 'Not found' })
          return
        }
        try {
          const stopped = await stopSandbox(sessionId)
          sendJson(res, 200, stopped)
        } catch (err) {
          const status = err instanceof BrokerHttpError ? err.statusCode : 500
          sendJson(res, status, { error: err?.message || 'Failed to stop sandbox' })
        }
        return
      }

      if (action === 'cleanup' && req.method === 'POST') {
        if (typeof cleanupSandbox !== 'function') {
          sendJson(res, 404, { error: 'Not found' })
          return
        }
        try {
          const cleaned = await cleanupSandbox(sessionId)
          sendJson(res, 200, cleaned)
        } catch (err) {
          const status = err instanceof BrokerHttpError ? err.statusCode : 500
          sendJson(res, status, { error: err?.message || 'Failed to clean up sandbox worktree' })
        }
        return
      }
    }

    sendJson(res, 404, { error: 'Not found' })
  })
}
