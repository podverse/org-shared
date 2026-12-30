import path from 'node:path'

export const WORKTREES_DIR_NAME = 'worktrees'
export const WORKSPACES_DIR_NAME = 'workspaces'

export function branchSlug(branch) {
  return String(branch || '')
    .trim()
    .replace(/[/-]/g, '_')
}

export function worktreeName(repoPath, branch) {
  const repoName = path.basename(path.resolve(String(repoPath || '')))
  return `${repoName}_${branchSlug(branch)}`
}

export function worktreesRoot(reposRoot) {
  return path.join(path.resolve(reposRoot), WORKTREES_DIR_NAME)
}

export function workspacesRoot(reposRoot) {
  return path.join(path.resolve(reposRoot), WORKSPACES_DIR_NAME)
}

export function worktreePath(reposRoot, repoPath, branch) {
  return path.join(worktreesRoot(reposRoot), worktreeName(repoPath, branch))
}
