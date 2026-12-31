import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  assessMergedWorktreeCleanup,
  inspectWorktree,
  removeSafeMergedWorktree,
  syncWorktreeSubmodules,
} from '../src/git-worktree.mjs'

function runGit(cwd, args, env) {
  const cleanEnv = { ...env }
  delete cleanEnv.GIT_DIR
  delete cleanEnv.GIT_COMMON_DIR
  delete cleanEnv.GIT_WORK_TREE
  const result = spawnSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    env: cleanEnv,
  })
  assert.equal(result.status, 0, result.stderr || result.stdout)
  return String(result.stdout || '').trim()
}

test('inspectWorktree ignores inherited GIT_DIR, GIT_COMMON_DIR, and GIT_WORK_TREE', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-env-isolation-'))
  const previous = {
    GIT_DIR: process.env.GIT_DIR,
    GIT_COMMON_DIR: process.env.GIT_COMMON_DIR,
    GIT_WORK_TREE: process.env.GIT_WORK_TREE,
  }
  try {
    const repo = path.join(temp, 'repo')
    const env = {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
    }
    delete env.GIT_DIR
    delete env.GIT_COMMON_DIR
    delete env.GIT_WORK_TREE
    fs.mkdirSync(repo)
    runGit(repo, ['init', '-q'], env)
    runGit(
      repo,
      ['-c', 'user.name=Org Sandbox Test', '-c', 'user.email=org-sandbox-test@example.invalid',
        'commit', '-q', '--allow-empty', '-m', 'initial'],
      env
    )

    process.env.GIT_DIR = path.join(temp, 'wrong-git-dir')
    process.env.GIT_COMMON_DIR = path.join(temp, 'wrong-common-dir')
    process.env.GIT_WORK_TREE = path.join(temp, 'wrong-work-tree')

    const info = inspectWorktree(repo)
    assert.equal(info.worktreePath, fs.realpathSync(repo))
    assert.equal(info.isPrimary, true)
    assert.equal(info.gitDir, path.join(fs.realpathSync(repo), '.git'))
    assert.equal(info.gitCommonDir, info.gitDir)
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    fs.rmSync(temp, { recursive: true, force: true })
  }
})

test('inspectWorktree reports leaked core.worktree = /workspace with an unset command', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-leaked-worktree-'))
  try {
    const repo = path.join(temp, 'repo')
    const env = {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
    }
    delete env.GIT_DIR
    delete env.GIT_COMMON_DIR
    delete env.GIT_WORK_TREE
    fs.mkdirSync(repo)
    runGit(repo, ['init', '-q'], env)
    runGit(repo, ['config', 'core.worktree', '/workspace'], env)

    assert.throws(
      () => inspectWorktree(repo),
      (error) => {
        assert.match(error.message, /Container path \/workspace leaked into host Git config/)
        assert.match(error.message, /core\.worktree/)
        assert.match(
          error.message,
          /git --git-dir .*\/\.git config --unset core\.worktree/
        )
        return true
      }
    )
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})

test('inspectWorktree reports leaked core.worktree = /workspace in config.worktree', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-leaked-config-worktree-'))
  try {
    const repo = path.join(temp, 'repo')
    const env = {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
    }
    delete env.GIT_DIR
    delete env.GIT_COMMON_DIR
    delete env.GIT_WORK_TREE
    fs.mkdirSync(repo)
    runGit(repo, ['init', '-q'], env)
    fs.writeFileSync(
      path.join(repo, '.git', 'config.worktree'),
      '[core]\n\tworktree = /workspace\n'
    )

    assert.throws(
      () => inspectWorktree(repo),
      (error) => {
        assert.match(error.message, /config\.worktree/)
        assert.match(error.message, /config --file .*config\.worktree --unset core\.worktree/)
        return true
      }
    )
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})

test('assessMergedWorktreeCleanup returns repair guidance for a broken .git gitfile', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-broken-gitfile-'))
  try {
    const primary = path.join(temp, 'repo')
    fs.mkdirSync(primary)
    runGit(primary, ['init', '-b', 'main'])
    runGit(primary, ['config', 'user.name', 'Test'])
    runGit(primary, ['config', 'user.email', 'test@example.com'])
    fs.writeFileSync(path.join(primary, 'a.txt'), 'v1\n')
    runGit(primary, ['add', 'a.txt'])
    runGit(primary, ['commit', '-m', 'init'])

    const wt = path.join(temp, 'repo_feat_broken')
    runGit(primary, ['worktree', 'add', '-b', 'feat/broken', wt, 'main'])
    const wtReal = fs.realpathSync(wt)
    const worktreeGitDir = fs.realpathSync(
      runGit(wt, ['rev-parse', '--path-format=absolute', '--git-dir'])
    )
    fs.rmSync(worktreeGitDir, { recursive: true, force: true })

    const check = assessMergedWorktreeCleanup(wtReal, { baseRef: 'main' })
    assert.equal(check.safe, false)
    assert.match(check.reason, /Broken \.git gitfile/)
    assert.match(check.reason, /git worktree prune/)
    assert.match(check.reason, new RegExp(`rm -rf ${wtReal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
    assert.match(check.reason, /worktree was preserved/i)

    const removed = removeSafeMergedWorktree(wtReal, { baseRef: 'main' })
    assert.equal(removed.removed, false)
    assert.match(removed.reason, /Broken \.git gitfile/)
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})

test('syncWorktreeSubmodules checks out the recorded submodule commit in a new worktree', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-submodule-sync-'))
  const previousGitConfigGlobal = process.env.GIT_CONFIG_GLOBAL
  try {
    const gitConfig = path.join(temp, 'gitconfig')
    fs.writeFileSync(gitConfig, '[protocol "file"]\n\tallow = always\n')
    process.env.GIT_CONFIG_GLOBAL = gitConfig
    const env = {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
    }
    const git = (cwd, args) =>
      runGit(
        cwd,
        [
          '-c',
          'protocol.file.allow=always',
          '-c',
          'user.name=Org Sandbox Test',
          '-c',
          'user.email=org-sandbox-test@example.invalid',
          ...args,
        ],
        env
      )

    const sub = path.join(temp, 'sub')
    const superRepo = path.join(temp, 'super')
    const worktree = path.join(temp, 'super_wt')
    fs.mkdirSync(sub)
    fs.mkdirSync(superRepo)
    git(sub, ['init', '-q'])
    fs.writeFileSync(path.join(sub, 'marker.txt'), 'recorded commit\n')
    git(sub, ['add', 'marker.txt'])
    git(sub, ['commit', '-q', '-m', 'submodule v1'])
    const subHead = git(sub, ['rev-parse', 'HEAD'])

    git(superRepo, ['init', '-q'])
    fs.writeFileSync(path.join(superRepo, 'README.md'), 'super\n')
    git(superRepo, ['add', 'README.md'])
    git(superRepo, ['commit', '-q', '-m', 'super initial'])
    git(superRepo, ['submodule', 'add', '-q', sub, 'org-shared'])
    fs.writeFileSync(path.join(superRepo, 'README.md'), 'super v2\n')
    git(superRepo, ['add', 'README.md'])
    git(superRepo, ['commit', '-q', '-m', 'record submodule'])
    if (fs.existsSync(path.join(superRepo, 'org-shared'))) {
      git(superRepo, ['submodule', 'deinit', '-f', 'org-shared'])
    }
    git(superRepo, ['worktree', 'add', '-q', '-b', 'feat/test', worktree, 'HEAD'])

    syncWorktreeSubmodules(worktree)

    const subWorktree = path.join(worktree, 'org-shared')
    assert.equal(fs.readFileSync(path.join(subWorktree, 'marker.txt'), 'utf8'), 'recorded commit\n')
    assert.equal(git(subWorktree, ['rev-parse', 'HEAD']), subHead)
  } finally {
    if (previousGitConfigGlobal === undefined) delete process.env.GIT_CONFIG_GLOBAL
    else process.env.GIT_CONFIG_GLOBAL = previousGitConfigGlobal
    fs.rmSync(temp, { recursive: true, force: true })
  }
})

test('assessMergedWorktreeCleanup allows only clean, merged linked worktrees', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-cleanup-check-'))
  try {
    const primary = path.join(tmp, 'repo')
    fs.mkdirSync(primary, { recursive: true })
    runGit(primary, ['init', '-b', 'main'])
    runGit(primary, ['config', 'user.name', 'Test'])
    runGit(primary, ['config', 'user.email', 'test@example.com'])
    fs.writeFileSync(path.join(primary, 'a.txt'), 'v1\n')
    runGit(primary, ['add', 'a.txt'])
    runGit(primary, ['commit', '-m', 'init'])

    // Primary checkout must be refused.
    const primaryCheck = assessMergedWorktreeCleanup(primary, { baseRef: 'main' })
    assert.equal(primaryCheck.safe, false)
    assert.match(primaryCheck.reason, /primary/i)

    // Linked worktree at same commit as main -> safe.
    const wt = path.join(tmp, 'repo_feat_merged')
    runGit(primary, ['worktree', 'add', '-b', 'feat/merged', wt, 'main'])
    const mergedCheck = assessMergedWorktreeCleanup(wt, { baseRef: 'main' })
    assert.equal(mergedCheck.safe, true)

    // Dirty linked worktree -> refused.
    fs.writeFileSync(path.join(wt, 'untracked.txt'), 'dirty\n')
    const dirtyCheck = assessMergedWorktreeCleanup(wt, { baseRef: 'main' })
    assert.equal(dirtyCheck.safe, false)
    assert.match(dirtyCheck.reason, /uncommitted|untracked/i)
    fs.unlinkSync(path.join(wt, 'untracked.txt'))

    // Unmerged commit -> refused.
    fs.writeFileSync(path.join(wt, 'b.txt'), 'unmerged\n')
    runGit(wt, ['add', 'b.txt'])
    runGit(wt, ['commit', '-m', 'unmerged'])
    const unmergedCheck = assessMergedWorktreeCleanup(wt, { baseRef: 'main' })
    assert.equal(unmergedCheck.safe, false)
    assert.match(unmergedCheck.reason, /not merged/i)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('assessMergedWorktreeCleanup allows clean origin-branch worktrees and refuses unpushed commits', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-cleanup-origin-branch-'))
  try {
    const primary = path.join(tmp, 'repo')
    fs.mkdirSync(primary, { recursive: true })
    runGit(primary, ['init', '-b', 'main'])
    runGit(primary, ['config', 'user.name', 'Test'])
    runGit(primary, ['config', 'user.email', 'test@example.com'])
    fs.writeFileSync(path.join(primary, 'a.txt'), 'v1\n')
    runGit(primary, ['add', 'a.txt'])
    runGit(primary, ['commit', '-m', 'init'])
    runGit(primary, ['update-ref', 'refs/remotes/origin/main', 'main'])

    const wt = path.join(tmp, 'repo_feat_origin')
    runGit(primary, ['worktree', 'add', '-b', 'feat/origin-only', wt, 'main'])
    fs.writeFileSync(path.join(wt, 'b.txt'), 'on origin branch\n')
    runGit(wt, ['add', 'b.txt'])
    runGit(wt, ['commit', '-m', 'origin branch commit'])
    runGit(primary, ['update-ref', 'refs/remotes/origin/feat/origin-only', 'feat/origin-only'])

    const originBranchCheck = assessMergedWorktreeCleanup(wt, { baseRef: 'origin/main' })
    assert.equal(originBranchCheck.safe, true)

    fs.writeFileSync(path.join(wt, 'c.txt'), 'unpushed\n')
    runGit(wt, ['add', 'c.txt'])
    runGit(wt, ['commit', '-m', 'unpushed local commit'])
    const unpushedCheck = assessMergedWorktreeCleanup(wt, { baseRef: 'origin/main' })
    assert.equal(unpushedCheck.safe, false)
    assert.match(unpushedCheck.reason, /unpushed/i)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
