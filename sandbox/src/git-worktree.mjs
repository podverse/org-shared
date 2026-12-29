import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

function git(cwd, args) {
  const result = spawnSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      throw new Error('git is required on the host')
    }
    throw new Error(`Could not run git: ${result.error.message}`)
  }
  if (result.status !== 0) {
    const detail = String(result.stderr || '').trim()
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
