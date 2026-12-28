import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { getHostOverridesDir, getSandboxProfile } from './profiles.mjs'

const SENSITIVE_FILENAME_PATTERNS = [
  /(?:^|[._-])v4-database-url(?:[._-]|$)/i,
  /(?:^|[._-])(?:alpha|beta|prod|production)(?:[._-]|$)/i,
  /(?:^|[._-])(?:private[-_.]?key|id_rsa|id_ed25519|id_ecdsa|kubeconfig)(?:[._-]|$)/i,
  /\.(?:pem|key|p8|p12|pfx|crt|cer|jks)$/i,
]

const SENSITIVE_CONTENT_PATTERNS = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
  /\b(?:ghp|gho|ghs|ghu|ghr)_[A-Za-z0-9]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
]

const LOCAL_HOST_TOKEN = '(?:localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|\\[::1\\]|::1)'

export function isSensitiveFilename(name) {
  const base = path.basename(String(name))
  return SENSITIVE_FILENAME_PATTERNS.some((pattern) => pattern.test(base))
}

export function hasSensitiveContent(content) {
  return SENSITIVE_CONTENT_PATTERNS.some((pattern) => pattern.test(content))
}

function mappedPort(value, profile) {
  const target = profile.hostPortMap?.[value]
  if (!target) return value
  const idx = target.lastIndexOf(':')
  return idx === -1 ? target : target.slice(idx + 1)
}

/**
 * Rewrites container-side backing-service hosts in an env file without touching
 * unrelated localhost references (for example local web/API dev URLs).
 */
export function rewriteHostsForContainer(content, profile) {
  const portMap = profile.hostPortMap || {}
  const hostEnvKeys = profile.hostEnvKeys || {}
  const portEnvKeys = profile.portEnvKeys || new Set()
  const lines = String(content).split('\n')

  const rewritten = lines.map((line) => {
    const match = line.match(/^(\s*(?:export\s+)?)([A-Za-z_][A-Za-z0-9_]*)(\s*=\s*)(.*)$/)
    if (!match) return line
    const [, prefix, key, eq, rawValue] = match
    let value = rawValue

    // Rewrite host:port pairs whose port belongs to a shared backing service.
    if (Object.keys(portMap).length > 0) {
      const hostPortPattern = new RegExp(
        `(?<![A-Za-z0-9._-])${LOCAL_HOST_TOKEN}:(\\d{2,5})(?!\\d)`,
        'g'
      )
      value = value.replace(hostPortPattern, (whole, port) => portMap[port] ?? whole)
    }

    // Rewrite hostname-only assignments such as DB_HOST=localhost.
    const serviceHost = hostEnvKeys[key]
    if (serviceHost) {
      const localHostOnly = new RegExp(
        `(?<![A-Za-z0-9._-])${LOCAL_HOST_TOKEN}(?![A-Za-z0-9._-])`,
        'g'
      )
      value = value.replace(localHostOnly, serviceHost)
    }

    // Rewrite bare port assignments for known backing-service ports.
    if (portEnvKeys.has(key)) {
      const portMatch = value.match(/^(\s*["']?)(\d{2,5})(["']?\s*(?:#.*)?)$/)
      if (portMatch) {
        const nextPort = mappedPort(portMatch[2], profile)
        if (nextPort !== portMatch[2]) {
          value = `${portMatch[1]}${nextPort}${portMatch[3]}`
        }
      }
    }

    if (value === rawValue) return line
    return `${prefix}${key}${eq}${value}`
  })

  return rewritten.join('\n')
}

function isInside(rootRealPath, candidatePath) {
  const resolved = path.resolve(candidatePath)
  return resolved === rootRealPath || resolved.startsWith(`${rootRealPath}${path.sep}`)
}

function ensureDestinationDirInsideWorktree(worktreeRoot, relativeDir) {
  const worktreeReal = fs.realpathSync(worktreeRoot)
  const target = path.resolve(worktreeReal, relativeDir)
  if (!isInside(worktreeReal, target)) {
    throw new Error(`Refusing to materialize env outside worktree: ${relativeDir}`)
  }

  // Walk up to the nearest existing ancestor and make sure an existing symlink
  // does not point outside the worktree.
  let existing = target
  while (!fs.existsSync(existing)) {
    const parent = path.dirname(existing)
    if (parent === existing) break
    existing = parent
  }
  if (fs.existsSync(existing)) {
    const existingReal = fs.realpathSync(existing)
    if (!isInside(worktreeReal, existingReal)) {
      throw new Error('Refusing to materialize env through a symlink escaping the worktree')
    }
  }

  fs.mkdirSync(target, { recursive: true })
  const targetReal = fs.realpathSync(target)
  if (!isInside(worktreeReal, targetReal)) {
    throw new Error('Refusing to materialize env through a symlink escaping the worktree')
  }
  return targetReal
}

function writeRegularFileAtomic(destPath, content) {
  let existing = null
  try {
    existing = fs.lstatSync(destPath)
  } catch {
    existing = null
  }
  if (existing?.isDirectory()) {
    throw new Error(`Refusing to replace directory with env file: ${destPath}`)
  }
  if (existing?.isSymbolicLink()) {
    // Remove the symlink itself; never follow it or touch its target.
    fs.unlinkSync(destPath)
  }

  const tmpPath = `${destPath}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmpPath, content, { mode: 0o600 })
  try {
    fs.renameSync(tmpPath, destPath)
  } catch (error) {
    try {
      fs.unlinkSync(tmpPath)
    } catch {
      // ignore cleanup failure
    }
    throw error
  }
  fs.chmodSync(destPath, 0o600)
}

function collectOverrideFiles(sourceDir, profile, logger) {
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  )
  const files = []
  const skipped = []

  for (const entry of entries) {
    const name = entry.name
    if (!name.endsWith('.env')) {
      if (isSensitiveFilename(name)) {
        skipped.push({ name, reason: 'sensitive-filename' })
        logger(`Skipped sensitive host override file: ${name}`)
      }
      continue
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.env$/.test(name)) {
      skipped.push({ name, reason: 'invalid-filename' })
      continue
    }
    if (isSensitiveFilename(name)) {
      skipped.push({ name, reason: 'sensitive-filename' })
      logger(`Skipped sensitive host override file: ${name}`)
      continue
    }

    const sourcePath = path.join(sourceDir, name)
    const lstat = fs.lstatSync(sourcePath)
    let realSource = sourcePath
    if (lstat.isSymbolicLink()) {
      realSource = fs.realpathSync(sourcePath)
      if (!isInside(sourceDir, realSource)) {
        throw new Error(`Blocked symlink escaping host overrides directory: ${name}`)
      }
    }
    const stat = fs.statSync(realSource)
    if (!stat.isFile()) {
      skipped.push({ name, reason: 'not-a-file' })
      continue
    }
    const content = fs.readFileSync(realSource, 'utf8')
    if (hasSensitiveContent(content)) {
      skipped.push({ name, reason: 'sensitive-content' })
      logger(`Skipped host override file with sensitive content: ${name}`)
      continue
    }
    files.push({
      name,
      content: rewriteHostsForContainer(content, profile),
    })
  }
  return { files, skipped }
}

/**
 * Materializes host-side non-secret override .env files as real files inside the
 * single worktree (replacing symlinks), rewriting backing-service hosts for the
 * shared Docker network.
 */
export function materializeWorktreeEnv({
  worktreePath,
  repo,
  profile,
  homeDir = os.homedir(),
  overridesDir,
  logger = () => {},
}) {
  const canonicalWorktree = fs.realpathSync(worktreePath)
  const repoProfile = profile || getSandboxProfile(repo)
  const sourceDirRaw = overridesDir || getHostOverridesDir(repoProfile.repo, { homeDir })
  let sourceDir
  try {
    if (!fs.statSync(sourceDirRaw).isDirectory()) {
      return {
        overridesSourceDir: sourceDirRaw,
        overridesTargetDir: null,
        written: [],
        skipped: [],
        missingSource: true,
      }
    }
    sourceDir = fs.realpathSync(sourceDirRaw)
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return {
        overridesSourceDir: sourceDirRaw,
        overridesTargetDir: null,
        written: [],
        skipped: [],
        missingSource: true,
      }
    }
    throw error
  }

  // Validate all candidates before writing anything so a blocked file cannot
  // leave a partially materialized worktree.
  const { files, skipped } = collectOverrideFiles(sourceDir, repoProfile, logger)
  const targetDir = ensureDestinationDirInsideWorktree(
    canonicalWorktree,
    repoProfile.overrideRelativeDir
  )

  const written = []
  for (const file of files) {
    const destPath = path.join(targetDir, file.name)
    if (!isInside(targetDir, destPath)) {
      throw new Error(`Refusing to materialize env outside target directory: ${file.name}`)
    }
    writeRegularFileAtomic(destPath, file.content)
    written.push(file.name)
  }

  // Remove any unrelated symlinks left in the override directory that escape
  // the worktree (for example stale links from a previous host setup).
  const removedEscapingSymlinks = []
  for (const entry of fs.readdirSync(targetDir, { withFileTypes: true })) {
    if (!entry.isSymbolicLink()) continue
    const entryPath = path.join(targetDir, entry.name)
    let escapes = true
    try {
      escapes = !isInside(canonicalWorktree, fs.realpathSync(entryPath))
    } catch {
      escapes = true
    }
    if (escapes) {
      fs.unlinkSync(entryPath)
      removedEscapingSymlinks.push(entry.name)
      logger(`Removed symlink escaping worktree: ${entry.name}`)
    }
  }

  return {
    overridesSourceDir: sourceDir,
    overridesTargetDir: targetDir,
    written,
    skipped,
    removedEscapingSymlinks,
    missingSource: false,
  }
}
