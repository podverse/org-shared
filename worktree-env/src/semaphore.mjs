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

/**
 * Acquires one of `maxConcurrentE2e` machine-wide E2E semaphore tokens.
 * Waits until a token is available (reclaiming stale tokens from dead PIDs).
 */
export async function acquireE2eToken({
  env = process.env,
  label = '',
  pollMs = 500,
  timeoutMs = 0,
  onWait,
} = {}) {
  const config = loadWorkstationConfig(env)
  fs.mkdirSync(config.e2eSemaphoreDir, { recursive: true })

  const startedAt = Date.now()
  let notifiedWait = false

  while (true) {
    for (let i = 1; i <= config.maxConcurrentE2e; i += 1) {
      const tokenDir = path.join(config.e2eSemaphoreDir, `token-${i}.lock`)
      try {
        fs.mkdirSync(tokenDir)
        fs.writeFileSync(
          path.join(tokenDir, 'owner.json'),
          JSON.stringify({
            pid: process.pid,
            label,
            acquiredAt: new Date().toISOString(),
          })
        )
        return {
          token: i,
          tokenDir,
          maxConcurrentE2e: config.maxConcurrentE2e,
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
      throw new Error(
        `Timed out waiting for an E2E concurrency slot (limit: ${config.maxConcurrentE2e}).`
      )
    }

    if (!notifiedWait && typeof onWait === 'function') {
      notifiedWait = true
      onWait(config.maxConcurrentE2e)
    }
    await sleep(pollMs)
  }
}

/**
 * Runs a child command under the machine-wide E2E concurrency semaphore.
 */
export async function execWithE2eSemaphore(command, args, { env = process.env, label = '' } = {}) {
  const lease = await acquireE2eToken({
    env,
    label: label || [command, ...args].join(' '),
    onWait(limit) {
      process.stderr.write(
        `[worktree-slot] Waiting for E2E concurrency slot (limit: ${limit}; configure WORKTREE_MAX_CONCURRENT_E2E in ~/.config/podverse-org/workstation.env)...\n`
      )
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
          WORKTREE_E2E_TOKEN: String(lease.token),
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
