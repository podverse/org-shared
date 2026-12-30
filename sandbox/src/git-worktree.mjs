import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const WORKSPACE_ROOT = '/workspace'

function hostGitEnv() {
  const env = { ...process.env }
  delete env.GIT_DIR
  delete env.GIT_COMMON_DIR
  delete env.GIT_WORK_TREE
  return env
}

function findRepoGitDirs(startDir) {
  let dir = path.resolve(startDir)
  while (true) {
    const dotGit = path.join(dir, '.git')
    let stat = null
    try {
      stat = fs.statSync(dotGit)
    } catch {
      stat = null
    }
    if (stat?.isDirectory()) {
      return { gitDir: dotGit, commonDir: resolveCommonDir(dotGit) }
    }
    if (stat?.isFile()) {
      try {
        const content = fs.readFileSync(dotGit, 'utf8')
        const match = content.match(/^gitdir:\s*(.+)$/m)
        if (match) {
          const gitDir = path.resolve(dir, match[1].trim())
          return { gitDir, commonDir: resolveCommonDir(gitDir) }
        }
      } catch {
        // Fall through to parent lookup when .git cannot be read.
      }
    }
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

function resolveCommonDir(gitDir) {
  try {
    const common = fs.readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim()
    if (common) return path.resolve(gitDir, common)
  } catch {
    // A primary repository or submodule has no commondir file.
  }
  return gitDir
}

function readCoreWorktree(configPath) {
  let content
  try {
    content = fs.readFileSync(configPath, 'utf8')
  } catch {
    return null
  }
  let section = ''
  let value = null
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#') || line.startsWith(';')) continue
    const sectionMatch = line.match(/^\[([^\]]+)\]$/)
    if (sectionMatch) {
      section = sectionMatch[1].trim().toLowerCase()
      continue
    }
    if (section !== 'core') continue
    const keyMatch = line.match(/^([A-Za-z0-9.-]+)\s*(?:=\s*(.*))?$/)
    if (!keyMatch || keyMatch[1].toLowerCase() !== 'worktree') continue
    let rawValue = (keyMatch[2] || '').trim()
    if (
      (rawValue.startsWith('"') && rawValue.endsWith('"')) ||
      (rawValue.startsWith("'") && rawValue.endsWith("'"))
    ) {
      rawValue = rawValue.slice(1, -1)
    }
    value = rawValue
  }
  return value
}

function isWorkspacePath(value) {
  if (!value) return false
  return path.resolve(value) === WORKSPACE_ROOT
}

function isDirectory(target) {
  try {
    return fs.statSync(target).isDirectory()
  } catch {
    return false
  }
}

function shellQuote(value) {
  const text = String(value)
  if (/^[A-Za-z0-9_./:=@%+-]+$/.test(text)) return text
  return `'${text.replace(/'/g, `'\\''`)}'`
}

function configPathsForDirs(dirs) {
  const paths = [
    path.join(dirs.gitDir, 'config'),
    path.join(dirs.gitDir, 'config.worktree'),
  ]
  if (dirs.commonDir !== dirs.gitDir) {
    paths.push(
      path.join(dirs.commonDir, 'config'),
      path.join(dirs.commonDir, 'config.worktree')
    )
  }
  return paths
}

function detectLeakedCoreWorktree(cwd) {
  const dirs = findRepoGitDirs(cwd)
  if (!dirs) return null
  for (const configPath of configPathsForDirs(dirs)) {
    if (isWorkspacePath(readCoreWorktree(configPath))) {
      return { cwd, gitDir: dirs.commonDir, configPath }
    }
  }
  return null
}

function isLeakedWorkspaceFailure(detail) {
  return /cannot change to ['"]?\/workspace['"]?/.test(detail)
}

function workspaceLeakError({ cwd, gitDir, configPath, detail }) {
  const commandGitDir = gitDir || path.join(path.resolve(cwd), '.git')
  const effectiveConfigPath = configPath || path.join(commandGitDir, 'config')
  const command =
    path.basename(effectiveConfigPath) === 'config.worktree'
      ? `git --git-dir ${commandGitDir} config --file ${effectiveConfigPath} --unset core.worktree`
      : `git --git-dir ${commandGitDir} config --unset core.worktree`
  const reported = detail ? ` Git reported: ${detail}` : ''
  return new Error(
    `Container path ${WORKSPACE_ROOT} leaked into host Git config as core.worktree (${effectiveConfigPath}). ` +
      `This breaks host git, direnv/nix, and org-sandbox. Fix it on the host with: ${command}.${reported}`
  )
}

function brokenGitfileMessage({ worktreePath, gitFile, gitDir, commonDir, detail }) {
  const parts = [`Broken .git gitfile at ${gitFile}`]
  if (detail) parts.push(detail)
  if (gitDir && !isDirectory(gitDir)) parts.push(`missing gitdir ${gitDir}`)
  const pruneDir = commonDir && isDirectory(commonDir) ? commonDir : null
  const pruneInstruction = pruneDir
    ? `git --git-dir ${shellQuote(pruneDir)} worktree prune (git worktree prune in the owning primary checkout)`
    : 'git worktree prune in the owning primary checkout'
  const removeInstruction = `rm -rf ${shellQuote(worktreePath)}`
  return `${parts.join('; ')}. Repair on the host with: ${pruneInstruction} and ${removeInstruction}. The worktree was preserved for operator recovery.`
}

function diagnoseBrokenGitfile(worktreePath) {
  const resolvedWorktree = path.resolve(worktreePath)
  const gitFile = path.join(resolvedWorktree, '.git')
  let stat
  try {
    stat = fs.statSync(gitFile)
  } catch {
    return null
  }
  if (!stat.isFile()) return null
  let content
  try {
    content = fs.readFileSync(gitFile, 'utf8')
  } catch (error) {
    return {
      reason: brokenGitfileMessage({
        worktreePath: resolvedWorktree,
        gitFile,
        gitDir: null,
        commonDir: null,
        detail: `cannot read gitfile: ${error.message}`,
      }),
    }
  }
  const match = content.match(/^gitdir:\s*(.+)$/m)
  if (!match) {
    return {
      reason: brokenGitfileMessage({
        worktreePath: resolvedWorktree,
        gitFile,
        gitDir: null,
        commonDir: null,
        detail: 'invalid gitfile format (expected gitdir: <path>)',
      }),
    }
  }
  const gitDir = path.resolve(resolvedWorktree, match[1].trim())
  let commonDir = gitDir
  try {
    const common = fs.readFileSync(path.join(gitDir, 'commondir'), 'utf8').trim()
    if (common) commonDir = path.resolve(gitDir, common)
  } catch {
    if (path.basename(path.dirname(gitDir)) === 'worktrees') {
      commonDir = path.dirname(path.dirname(gitDir))
    }
  }
  const gitDirExists = isDirectory(gitDir)
  const commonDirExists = isDirectory(commonDir)
  const hasHead = gitDirExists && fs.existsSync(path.join(gitDir, 'HEAD'))
  if (!gitDirExists || !commonDirExists || !hasHead) {
    const detail = !gitDirExists
      ? 'gitfile does not point to a valid repository (missing gitdir)'
      : !commonDirExists
        ? 'gitfile does not point to a valid repository (missing common git dir)'
        : 'gitfile does not point to a valid repository (missing HEAD)'
    return {
      reason: brokenGitfileMessage({
        worktreePath: resolvedWorktree,
        gitFile,
        gitDir,
        commonDir,
        detail,
      }),
    }
  }
  return null
}

function git(cwd, args) {
  const leaked = detectLeakedCoreWorktree(cwd)
  if (leaked) {
    throw workspaceLeakError(leaked)
  }
  const result = spawnSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: hostGitEnv(),
  })
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      throw new Error('git is required on the host')
    }
    throw new Error(`Could not run git: ${result.error.message}`)
  }
  if (result.status !== 0) {
    const detail = String(result.stderr || '').trim()
    if (isLeakedWorkspaceFailure(detail)) {
      const dirs = findRepoGitDirs(cwd)
      throw workspaceLeakError({
        cwd,
        gitDir: dirs?.commonDir,
        configPath: dirs?.commonDir ? path.join(dirs.commonDir, 'config') : undefined,
        detail,
      })
    }
    throw new Error(detail ? `git ${args.join(' ')} failed: ${detail}` : `git ${args.join(' ')} failed`)
  }
  return String(result.stdout || '').trim()
}

function canonicalPath(value) {
  try {
    return fs.realpathSync(value)
  } catch {
    return path.resolve(value)
  }
}

export function inspectWorktree(worktreePath) {
  if (!worktreePath) throw new Error('--worktree is required')
  const resolved = canonicalPath(worktreePath)
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`Worktree path is not a directory: ${worktreePath}`)
  }
  const topLevel = canonicalPath(git(resolved, ['rev-parse', '--show-toplevel']))
  const gitDir = canonicalPath(
    git(topLevel, ['rev-parse', '--path-format=absolute', '--git-dir'])
  )
  const gitCommonDir = canonicalPath(
    git(topLevel, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  )
  const isPrimary = gitDir === gitCommonDir
  const primaryRoot = canonicalPath(path.dirname(gitCommonDir))
  let branch = ''
  try {
    branch = git(topLevel, ['symbolic-ref', '--short', 'HEAD'])
  } catch {
    branch = git(topLevel, ['rev-parse', '--short', 'HEAD'])
  }
  return {
    worktreePath: topLevel,
    primaryRoot,
    repoName: path.basename(primaryRoot).toLowerCase(),
    branch,
    gitDir,
    gitCommonDir,
    isPrimary,
  }
}

export function syncWorktreeSubmodules(worktreePath) {
  git(worktreePath, ['submodule', 'sync', '--recursive'])
  git(worktreePath, ['submodule', 'update', '--init', '--recursive'])
}

export function getHostGitIdentity(worktreePath) {
  let name = ''
  let email = ''
  try {
    name = git(worktreePath, ['config', '--get', 'user.name'])
  } catch {
    name = ''
  }
  try {
    email = git(worktreePath, ['config', '--get', 'user.email'])
  } catch {
    email = ''
  }
  if (!name || !email) {
    throw new Error(
      'Host git identity is missing; configure git user.name and user.email before starting org-sandbox'
    )
  }
  return { name, email }
}

function isHeadReachableFromOriginRemote(worktreePath) {
  const result = spawnSync(
    'git',
    [
      '-C',
      worktreePath,
      'for-each-ref',
      '--contains',
      'HEAD',
      '--format=%(refname)',
      'refs/remotes/origin/',
    ],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: hostGitEnv(),
    }
  )
  return result.status === 0 && String(result.stdout || '').trim().length > 0
}

export function assessMergedWorktreeCleanup(worktreePath, { baseRef = 'origin/main' } = {}) {
  if (!worktreePath || !fs.existsSync(worktreePath)) {
    return { safe: false, reason: 'Worktree path does not exist on disk' }
  }
  const brokenGitfile = diagnoseBrokenGitfile(worktreePath)
  if (brokenGitfile) {
    return { safe: false, reason: brokenGitfile.reason }
  }
  let gitInfo
  try {
    gitInfo = inspectWorktree(worktreePath)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    if (/gitfile|not a git repository|does not point to a valid repository/i.test(detail)) {
      const gitFile = path.join(path.resolve(worktreePath), '.git')
      return {
        safe: false,
        reason: brokenGitfileMessage({
          worktreePath: path.resolve(worktreePath),
          gitFile,
          gitDir: null,
          commonDir: null,
          detail,
        }),
      }
    }
    return {
      safe: false,
      reason: `Worktree is not safe to clean up: ${detail}`,
    }
  }
  if (gitInfo.isPrimary) {
    return { safe: false, reason: 'Refusing to remove primary repository checkout' }
  }
  const statusOut = git(gitInfo.worktreePath, ['status', '--porcelain'])
  if (statusOut.length > 0) {
    return { safe: false, reason: 'Worktree has uncommitted or untracked changes' }
  }
  const ancestor = spawnSync(
    'git',
    ['-C', gitInfo.worktreePath, 'merge-base', '--is-ancestor', 'HEAD', baseRef],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: hostGitEnv(),
    }
  )
  if (ancestor.status !== 0 && !isHeadReachableFromOriginRemote(gitInfo.worktreePath)) {
    return {
      safe: false,
      reason: `Branch HEAD is not merged into ${baseRef} and has unpushed commits`,
    }
  }
  return { safe: true, gitInfo }
}

export function removeSafeMergedWorktree(
  worktreePath,
  {
    baseRef = 'origin/main',
    removeScriptPath = path.resolve(
      path.dirname(new URL(import.meta.url).pathname),
      '../../llm/scripts/remove-worktree.sh'
    ),
  } = {}
) {
  const check = assessMergedWorktreeCleanup(worktreePath, { baseRef })
  if (!check.safe) {
    return { removed: false, reason: check.reason }
  }
  const result = spawnSync('bash', [removeScriptPath, '--delete-branch', check.gitInfo.worktreePath], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: hostGitEnv(),
  })
  if (result.status !== 0) {
    const detail = String(result.stderr || result.stdout || '').trim()
    // remove-worktree.sh exits nonzero when the worktree is removed but the
    // zero-unpushed local branch is left in place because it is not merged into
    // the primary checkout tip. The worktree cleanup itself succeeded.
    if (!fs.existsSync(check.gitInfo.worktreePath)) {
      return {
        removed: true,
        worktreePath: check.gitInfo.worktreePath,
        branch: check.gitInfo.branch,
      }
    }
    return { removed: false, reason: detail || 'remove-worktree.sh failed' }
  }
  return {
    removed: true,
    worktreePath: check.gitInfo.worktreePath,
    branch: check.gitInfo.branch,
  }
}
