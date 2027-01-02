import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { loadWorkstationConfig } from './config.mjs'
import { isProcessAlive } from './lock.mjs'

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function tryReclaimStaleToken(tokenDir) {
  const ownerPath = path.join(tokenDir, 'owner.json')
  try {
    if (fs.existsSync(ownerPath)) {
      const data = JSON.parse(fs.readFileSync(ownerPath, 'utf8'))
      if (data && Number.isInteger(data.pid) && isProcessAlive(data.pid)) {
        return false
      }
      fs.rmSync(tokenDir, { recursive: true, force: true })
      return true
    }
    const stat = fs.statSync(tokenDir)
    if (Date.now() - stat.mtimeMs > 5_000) {
      fs.rmSync(tokenDir, { recursive: true, force: true })
      return true
    }
  } catch {
    return false
  }
  return false
}

async function acquireSemaphoreToken({
  env = process.env,
  label = '',
  kind = 'heavy',
  pollMs = 500,
  timeoutMs = 0,
  onWait,
} = {}) {
  const config = loadWorkstationConfig(env)
  const semaphoreDir = config.heavySemaphoreDir || config.e2eSemaphoreDir
  const limit = config.maxHeavyJobs
  fs.mkdirSync(semaphoreDir, { recursive: true })

  const startedAt = Date.now()
  let notifiedWait = false

  while (true) {
    for (let i = 1; i <= limit; i += 1) {
      const tokenDir = path.join(semaphoreDir, `token-${i}.lock`)
      try {
        fs.mkdirSync(tokenDir)
        fs.writeFileSync(
          path.join(tokenDir, 'owner.json'),
          JSON.stringify({
            pid: process.pid,
            label,
            kind,
            acquiredAt: new Date().toISOString(),
          })
        )
        return {
          token: i,
          tokenDir,
          kind,
          maxConcurrentE2e: config.maxConcurrentE2e,
          maxHeavyJobs: limit,
          release() {
            try {
              fs.rmSync(tokenDir, { recursive: true, force: true })
            } catch {
              // ignore
            }
          },
        }
      } catch (err) {
        if (!err || err.code !== 'EEXIST') throw err
        tryReclaimStaleToken(tokenDir)
      }
    }

    if (timeoutMs > 0 && Date.now() - startedAt >= timeoutMs) {
      const name = kind === 'e2e' ? 'an E2E' : 'a heavy-work'
      throw new Error(
        `Timed out waiting for ${name} concurrency slot (limit: ${limit}).`
      )
    }

    if (!notifiedWait && typeof onWait === 'function') {
      notifiedWait = true
      onWait(limit)
    }
    await sleep(pollMs)
  }
}

/**
 * Acquires one of `maxHeavyJobs` machine-wide heavy-work semaphore tokens.
 * E2E and other heavy container commands share the same budget. Waits until a
 * token is available and reclaims stale tokens held by dead PIDs.
 */
export async function acquireHeavyToken({
  env = process.env,
  label = '',
  pollMs = 500,
  timeoutMs = 0,
  onWait,
} = {}) {
  return acquireSemaphoreToken({
    env,
    label,
    kind: 'heavy',
    pollMs,
    timeoutMs,
    onWait,
  })
}

/**
 * Acquires one of `maxConcurrentE2e` machine-wide E2E semaphore tokens.
 * Backwards-compatible alias over the shared heavy-work semaphore.
 */
export async function acquireE2eToken({
  env = process.env,
  label = '',
  pollMs = 500,
  timeoutMs = 0,
  onWait,
} = {}) {
  return acquireSemaphoreToken({
    env,
    label,
    kind: 'e2e',
    pollMs,
    timeoutMs,
    onWait,
  })
}

async function execWithSemaphore(
  command,
  args,
  {
    env = process.env,
    label = '',
    kind = 'heavy',
    tokenEnvVar = 'WORKTREE_HEAVY_TOKEN',
    waitMessage,
  } = {}
) {
  const acquire = kind === 'e2e' ? acquireE2eToken : acquireHeavyToken
  const lease = await acquire({
    env,
    label: label || [command, ...args].join(' '),
    onWait(limit) {
      process.stderr.write(waitMessage(limit))
    },
  })

  let child = null
  const forwardSignal = (sig) => {
    if (child && !child.killed) {
      child.kill(sig)
    }
  }
  process.on('SIGINT', forwardSignal)
  process.on('SIGTERM', forwardSignal)

  try {
    const exitCode = await new Promise((resolve, reject) => {
      child = spawn(command, args, {
        stdio: 'inherit',
        env: {
          ...env,
          [tokenEnvVar]: String(lease.token),
        },
      })
      child.on('error', reject)
      child.on('exit', (code, signal) => {
        if (signal) {
          resolve(128)
        } else {
          resolve(code ?? 1)
        }
      })
    })
    return exitCode
  } finally {
    process.off('SIGINT', forwardSignal)
    process.off('SIGTERM', forwardSignal)
    lease.release()
  }
}

/**
 * Runs a child command under the shared machine-wide heavy-work semaphore.
 */
export async function execWithHeavySemaphore(command, args, { env = process.env, label = '' } = {}) {
  return execWithSemaphore(command, args, {
    env,
    label,
    kind: 'heavy',
    tokenEnvVar: 'WORKTREE_HEAVY_TOKEN',
    waitMessage(limit) {
      return `[worktree-slot] Waiting for a heavy-work concurrency slot (limit: ${limit}; configure SANDBOX_MAX_HEAVY_JOBS or WORKTREE_MAX_CONCURRENT_E2E in ~/.config/podverse-org/workstation.env)...\n`
    },
  })
}

/**
 * Runs a child command under the machine-wide E2E concurrency semaphore.
 */
export async function execWithE2eSemaphore(command, args, { env = process.env, label = '' } = {}) {
  return execWithSemaphore(command, args, {
    env,
    label,
    kind: 'e2e',
    tokenEnvVar: 'WORKTREE_E2E_TOKEN',
    waitMessage(limit) {
      return `[worktree-slot] Waiting for an E2E concurrency slot (limit: ${limit}; configure WORKTREE_MAX_CONCURRENT_E2E or SANDBOX_MAX_HEAVY_JOBS in ~/.config/podverse-org/workstation.env)...\n`
    },
  })
}
