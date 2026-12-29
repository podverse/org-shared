import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { inspectWorktree, syncWorktreeSubmodules } from '../src/git-worktree.mjs'

function runGit(cwd, args, env) {
  const result = spawnSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    env,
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
