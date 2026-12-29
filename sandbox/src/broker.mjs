import crypto from 'node:crypto'
import http from 'node:http'
import { getSandboxProfile, normalizeRepoName } from './profiles.mjs'
import { validateServePort } from './container-plan.mjs'

export const DEFAULT_BROKER_PORT = 48210
const PROTECTED_BRANCHES = new Set(['main', 'master', 'develop', 'staging'])
const SAFE_REPO_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/
const SAFE_BRANCH_RE = /^[a-z0-9][a-z0-9/_-]{1,80}$/
const SAFE_BASE_RE = /^[a-zA-Z0-9._/-]{1,80}$/
const MAX_PROMPT_LENGTH = 16000
const MAX_BODY_BYTES = 64 * 1024

export function generateBrokerToken() {
  return crypto.randomBytes(32).toString('hex')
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

export function createBrokerServer({ token, listSandboxes, spawnSandbox }) {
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
        const sandboxes = await listSandboxes()
        sendJson(res, 200, { sandboxes })
      } catch (err) {
        sendJson(res, 500, { error: err?.message || 'Failed to list sandboxes' })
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
        sendJson(res, 500, { error: err?.message || 'Failed to spawn sandbox' })
      }
      return
    }

    sendJson(res, 404, { error: 'Not found' })
  })
}
