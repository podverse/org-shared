import fs from 'node:fs'
import path from 'node:path'

const DEFAULT_LOCK_TIMEOUT_MS = 10_000
const DEFAULT_POLL_MS = 25

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    // EPERM means the process exists but belongs to another user.
    return err && err.code === 'EPERM'
  }
}

function sleepSync(ms) {
  const buf = new SharedArrayBuffer(4)
  const arr = new Int32Array(buf)
  Atomics.wait(arr, 0, 0, ms)
}

function tryReclaimStaleLock(lockDir) {
  const ownerFile = path.join(lockDir, 'owner.json')
  try {
    const stat = fs.statSync(lockDir)
    if (fs.existsSync(ownerFile)) {
      const data = JSON.parse(fs.readFileSync(ownerFile, 'utf8'))
      if (data && Number.isInteger(data.pid) && isProcessAlive(data.pid)) {
        return false
      }
      fs.rmSync(lockDir, { recursive: true, force: true })
      return true
    }
    // If lockDir has no owner.json and is older than 5 seconds, treat it as stale.
    if (Date.now() - stat.mtimeMs > 5_000) {
      fs.rmSync(lockDir, { recursive: true, force: true })
      return true
    }
  } catch {
    return false
  }
  return false
}

/**
 * Executes `fn` while holding an atomic directory lock at `lockDir`.
 * Uses `fs.mkdirSync` (atomic on POSIX) and reclaims locks held by dead PIDs.
 */
export function withDirLock(lockDir, fn, { timeoutMs = DEFAULT_LOCK_TIMEOUT_MS } = {}) {
  fs.mkdirSync(path.dirname(lockDir), { recursive: true })
  const deadline = Date.now() + timeoutMs
  let acquired = false

  while (!acquired) {
    try {
      fs.mkdirSync(lockDir)
      fs.writeFileSync(
        path.join(lockDir, 'owner.json'),
        JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() })
      )
      acquired = true
    } catch (err) {
      if (!err || err.code !== 'EEXIST') throw err
      if (tryReclaimStaleLock(lockDir)) continue
      if (Date.now() >= deadline) {
        throw new Error(`Timed out waiting for lock: ${lockDir}`)
      }
      sleepSync(DEFAULT_POLL_MS)
    }
  }

  try {
    return fn()
  } finally {
    try {
      fs.rmSync(lockDir, { recursive: true, force: true })
    } catch {
      // ignore cleanup race
    }
  }
}
