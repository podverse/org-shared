import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { loadWorkstationConfig } from './config.mjs'
import { withDirLock } from './lock.mjs'

function runGit(cwd, args) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

export function canonicalPath(dir) {
  try {
    return fs.realpathSync(dir)
  } catch {
    return path.resolve(dir)
  }
}

/**
 * Detects whether `cwd` is a primary git checkout or a linked worktree,
 * plus its canonical top-level path, primary repo name, and current branch.
 */
export function inspectCheckout(cwd) {
  const resolved = canonicalPath(cwd)
  const topLevel = canonicalPath(runGit(resolved, ['rev-parse', '--show-toplevel']))
  const gitDir = canonicalPath(
    runGit(topLevel, ['rev-parse', '--path-format=absolute', '--git-dir'])
  )
  const gitCommonDir = canonicalPath(
    runGit(topLevel, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  )
  const isPrimary = gitDir === gitCommonDir
  const primaryRoot = canonicalPath(path.dirname(gitCommonDir))
  const repoName = path.basename(primaryRoot).toLowerCase()

  let branch = ''
  try {
    branch = runGit(topLevel, ['symbolic-ref', '--short', 'HEAD'])
  } catch {
    branch = runGit(topLevel, ['rev-parse', '--short', 'HEAD'])
  }

  return {
    worktreePath: topLevel,
    primaryRoot,
    repoName,
    branch,
    isPrimary,
  }
}

function registryPaths(slotsDir, repoName) {
  const safeRepo = String(repoName).replace(/[^a-zA-Z0-9._-]/g, '_')
  return {
    file: path.join(slotsDir, `${safeRepo}.json`),
    lock: path.join(slotsDir, `${safeRepo}.lock`),
  }
}

function readRegistry(file) {
  if (!fs.existsSync(file)) {
    return { version: 1, slots: {} }
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (parsed && typeof parsed === 'object' && parsed.slots && typeof parsed.slots === 'object') {
      return parsed
    }
  } catch {
    // fall through to clean registry
  }
  return { version: 1, slots: {} }
}

function writeRegistry(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
}

function isGitFileValid(worktreePath, gitFilePath) {
  let contents
  try {
    contents = fs.readFileSync(gitFilePath, 'utf8')
  } catch {
    return false
  }
  const gitdirLine = contents
    .split(/\r?\n/)
    .find((line) => line.trim().startsWith('gitdir:'))
  if (!gitdirLine) return false
  const rawTarget = gitdirLine.slice(gitdirLine.indexOf(':') + 1).trim()
  if (!rawTarget) return false
  const target = path.isAbsolute(rawTarget)
    ? rawTarget
    : path.resolve(worktreePath, rawTarget)
  try {
    return fs.statSync(target).isDirectory()
  } catch {
    return false
  }
}

function isGitCheckout(worktreePath) {
  if (!worktreePath) return false
  try {
    if (!fs.statSync(worktreePath).isDirectory()) return false
    const dotGitPath = path.join(worktreePath, '.git')
    const dotGit = fs.statSync(dotGitPath)
    if (dotGit.isDirectory()) return true
    if (!dotGit.isFile()) return false
    return isGitFileValid(worktreePath, dotGitPath)
  } catch {
    return false
  }
}

function pruneStaleEntries(registry) {
  const removed = []
  for (const [slotKey, entry] of Object.entries(registry.slots)) {
    if (
      !entry ||
      !entry.worktreePath ||
      !fs.existsSync(entry.worktreePath) ||
      !isGitCheckout(entry.worktreePath)
    ) {
      removed.push({ slot: Number(slotKey), ...entry })
      delete registry.slots[slotKey]
    }
  }
  return removed
}

/**
 * Acquires (or returns existing) sticky slot for a checkout.
 * Primary checkout always returns slot 0 without consuming a pool slot.
 */
export function acquireSlot({
  cwd = process.cwd(),
  repoName: explicitRepo,
  isPrimary: explicitIsPrimary,
  branch: explicitBranch,
  env = process.env,
} = {}) {
  const config = loadWorkstationConfig(env)

  let info
  if (explicitRepo && explicitIsPrimary !== undefined) {
    info = {
      worktreePath: canonicalPath(cwd),
      repoName: explicitRepo.toLowerCase(),
      branch: explicitBranch || '',
      isPrimary: Boolean(explicitIsPrimary),
    }
  } else {
    info = inspectCheckout(cwd)
    if (explicitRepo) info.repoName = explicitRepo.toLowerCase()
    if (explicitBranch) info.branch = explicitBranch
  }

  if (info.isPrimary) {
    return {
      repoName: info.repoName,
      slot: 0,
      isPrimary: true,
      worktreePath: info.worktreePath,
      branch: info.branch,
      maxSlots: config.maxSlots,
      reused: true,
    }
  }

  const { file, lock } = registryPaths(config.slotsDir, info.repoName)

  return withDirLock(lock, () => {
    const registry = readRegistry(file)
    pruneStaleEntries(registry)

    // Reuse sticky slot if this worktree already holds one.
    for (const [slotKey, entry] of Object.entries(registry.slots)) {
      if (entry.worktreePath === info.worktreePath) {
        entry.branch = info.branch
        entry.updatedAt = new Date().toISOString()
        writeRegistry(file, registry)
        return {
          repoName: info.repoName,
          slot: Number(slotKey),
          isPrimary: false,
          worktreePath: info.worktreePath,
          branch: info.branch,
          maxSlots: config.maxSlots,
          reused: true,
        }
      }
    }

    // Allocate lowest available slot in 1..maxSlots.
    for (let slot = 1; slot <= config.maxSlots; slot += 1) {
      if (!registry.slots[String(slot)]) {
        const now = new Date().toISOString()
        registry.slots[String(slot)] = {
          worktreePath: info.worktreePath,
          branch: info.branch,
          acquiredAt: now,
          updatedAt: now,
        }
        writeRegistry(file, registry)
        return {
          repoName: info.repoName,
          slot,
          isPrimary: false,
          worktreePath: info.worktreePath,
          branch: info.branch,
          maxSlots: config.maxSlots,
          reused: false,
        }
      }
    }

    const activeList = Object.entries(registry.slots)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([k, v]) => `  slot ${k}: ${v.worktreePath} (${v.branch || 'unknown'})`)
      .join('\n')

    throw new Error(
      `No free worktree slots for "${info.repoName}" (limit: ${config.maxSlots}).\n` +
        `Active slots:\n${activeList}\n` +
        `Remove an unused worktree with remove-worktree.sh, run "worktree-slot release --repo ${info.repoName} --slot <N>", ` +
        `or raise WORKTREE_MAX_SLOTS in ${config.workstationEnvPath}.`
    )
  })
}

export function releaseSlot({
  repoName,
  worktreePath,
  slot,
  env = process.env,
} = {}) {
  const config = loadWorkstationConfig(env)
  const targetPath = worktreePath ? canonicalPath(worktreePath) : null

  const reposToScan = repoName
    ? [repoName.toLowerCase()]
    : fs.existsSync(config.slotsDir)
      ? fs
          .readdirSync(config.slotsDir)
          .filter((f) => f.endsWith('.json'))
          .map((f) => f.slice(0, -'.json'.length))
      : []

  const released = []

  for (const repo of reposToScan) {
    const { file, lock } = registryPaths(config.slotsDir, repo)
    if (!fs.existsSync(file)) continue

    withDirLock(lock, () => {
      const registry = readRegistry(file)
      let changed = false

      for (const [slotKey, entry] of Object.entries(registry.slots)) {
        const matchSlot = slot !== undefined && Number(slotKey) === Number(slot)
        const matchPath =
          targetPath !== null &&
          (entry.worktreePath === targetPath ||
            (worktreePath && entry.worktreePath === path.resolve(worktreePath)))
        if (matchSlot || matchPath) {
          released.push({ repoName: repo, slot: Number(slotKey), ...entry })
          delete registry.slots[slotKey]
          changed = true
        }
      }

      if (changed) {
        writeRegistry(file, registry)
      }
    })
  }

  return released
}

export function pruneSlots({ repoName, env = process.env } = {}) {
  const config = loadWorkstationConfig(env)
  if (!fs.existsSync(config.slotsDir)) return []

  const repos = repoName
    ? [repoName.toLowerCase()]
    : fs
        .readdirSync(config.slotsDir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.slice(0, -'.json'.length))

  const allRemoved = []
  for (const repo of repos) {
    const { file, lock } = registryPaths(config.slotsDir, repo)
    if (!fs.existsSync(file)) continue
    withDirLock(lock, () => {
      const registry = readRegistry(file)
      const removed = pruneStaleEntries(registry)
      if (removed.length > 0) {
        writeRegistry(file, registry)
        for (const item of removed) {
          allRemoved.push({ repoName: repo, ...item })
        }
      }
    })
  }
  return allRemoved
}

export function listSlotStatus({ repoName, env = process.env } = {}) {
  const config = loadWorkstationConfig(env)
  const result = {
    configDir: config.orgConfigDir,
    workstationEnvPath: config.workstationEnvPath,
    maxSlots: config.maxSlots,
    maxConcurrentE2e: config.maxConcurrentE2e,
    maxHeavyJobs: config.maxHeavyJobs,
    repos: {},
  }

  if (!fs.existsSync(config.slotsDir)) return result

  const repos = repoName
    ? [repoName.toLowerCase()]
    : fs
        .readdirSync(config.slotsDir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.slice(0, -'.json'.length))

  for (const repo of repos) {
    const { file, lock } = registryPaths(config.slotsDir, repo)
    if (!fs.existsSync(file)) continue
    withDirLock(lock, () => {
      const registry = readRegistry(file)
      const removed = pruneStaleEntries(registry)
      if (removed.length > 0) writeRegistry(file, registry)
      result.repos[repo] = registry.slots
    })
  }

  return result
}
