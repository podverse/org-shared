import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  SANDBOX_GIT_COMMON_OVERLAY_INIT_SCRIPT,
} from '../src/container-plan.mjs'

function runOverlayScript(source, overlay) {
  return spawnSync(
    'bash',
    ['-eu', '-c', SANDBOX_GIT_COMMON_OVERLAY_INIT_SCRIPT, 'sh', source, overlay],
    { encoding: 'utf8' }
  )
}

function cleanGitEnv(extra = {}) {
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (key.startsWith('GIT_CONFIG_KEY_') || key.startsWith('GIT_CONFIG_VALUE_')) {
      delete env[key]
    }
  }
  delete env.GIT_DIR
  delete env.GIT_COMMON_DIR
  delete env.GIT_WORK_TREE
  delete env.GIT_CONFIG_COUNT
  return {
    ...env,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    ...extra,
  }
}

function runGit(cwd, args, env = cleanGitEnv()) {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env })
  assert.equal(result.status, 0, result.stderr)
  return String(result.stdout || '').trim()
}

test('git common overlay symlinks metadata and copies config writable', (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-git-overlay-'))
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  const source = path.join(temp, 'common')
  const overlay = path.join(temp, 'overlay', 'common')
  const configPath = path.join(source, 'config')
  const objectsDir = path.join(source, 'objects')
  fs.mkdirSync(objectsDir, { recursive: true })
  fs.mkdirSync(path.join(source, 'refs'), { recursive: true })
  fs.writeFileSync(configPath, '[core]\n\trepositoryformatversion = 0\n')
  fs.chmodSync(configPath, 0o444)
  fs.writeFileSync(path.join(source, 'packed-refs'), '# pack-refs\n')
  fs.writeFileSync(path.join(source, 'config.lock'), 'stale\n')
  fs.writeFileSync(path.join(source, 'config.worktree'), '[core]\n\tworktree = /host/only\n')

  const result = runOverlayScript(source, overlay)
  assert.equal(result.status, 0, result.stderr)

  const overlayConfig = path.join(overlay, 'config')
  assert.equal(fs.lstatSync(overlayConfig).isSymbolicLink(), false)
  assert.equal(fs.readFileSync(overlayConfig, 'utf8'), fs.readFileSync(configPath, 'utf8'))
  assert.notEqual(fs.statSync(overlayConfig).mode & 0o200, 0, 'overlay config must be writable')
  assert.equal(fs.realpathSync(path.join(overlay, 'objects')), fs.realpathSync(objectsDir))
  assert.equal(fs.lstatSync(path.join(overlay, 'packed-refs')).isSymbolicLink(), true)
  assert.equal(fs.existsSync(path.join(overlay, 'config.lock')), false)
  assert.equal(fs.existsSync(path.join(overlay, 'config.worktree')), false)
  assert.equal(fs.statSync(configPath).mode & 0o777, 0o444)
})

test('git common overlay script rejects missing source and root overlay', (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-git-overlay-bad-'))
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  assert.notEqual(runOverlayScript(path.join(temp, 'missing'), path.join(temp, 'out')).status, 0)
  assert.notEqual(runOverlayScript(temp, '/').status, 0)
})

test('container-local git common overlay accepts local config writes without touching host config', (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-git-config-write-'))
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  const primary = path.join(temp, 'primary')
  const worktree = path.join(temp, 'worktree')
  fs.mkdirSync(primary)
  const baseEnv = cleanGitEnv()
  runGit(primary, ['init', '-q', '-b', 'main'], baseEnv)
  runGit(primary, ['config', 'user.name', 'Sandbox Test'], baseEnv)
  runGit(primary, ['config', 'user.email', 'sandbox-test@example.invalid'], baseEnv)
  runGit(primary, ['commit', '-q', '--allow-empty', '-m', 'init'], baseEnv)
  runGit(primary, ['worktree', 'add', '-q', '-b', 'feat/overlay', worktree], baseEnv)

  const commonDir = path.join(primary, '.git')
  const worktreeGitDir = fs.realpathSync(
    runGit(worktree, ['rev-parse', '--path-format=absolute', '--git-dir'], baseEnv)
  )
  const hostConfig = path.join(commonDir, 'config')
  const overlay = path.join(temp, 'overlay')
  const result = runOverlayScript(commonDir, overlay)
  assert.equal(result.status, 0, result.stderr)

  const containerEnv = cleanGitEnv({
    GIT_DIR: worktreeGitDir,
    GIT_COMMON_DIR: overlay,
    GIT_WORK_TREE: worktree,
  })
  const configResult = spawnSync(
    'git',
    ['-C', worktree, 'config', '--local', 'core.hooksPath', '.githooks'],
    { encoding: 'utf8', env: containerEnv }
  )
  assert.equal(configResult.status, 0, configResult.stderr)
  assert.equal(
    runGit(worktree, ['config', '--local', '--get', 'core.hooksPath'], containerEnv),
    '.githooks'
  )
  assert.equal(fs.readFileSync(path.join(overlay, 'config'), 'utf8').includes('hooksPath'), true)
  assert.equal(fs.readFileSync(hostConfig, 'utf8').includes('hooksPath'), false)
  assert.equal(fs.readFileSync(hostConfig, 'utf8').includes('core.worktree'), false)
})

test('container-local core.worktree writes stay in the overlay for primary and linked worktrees', (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-git-worktree-write-'))
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  const primary = path.join(temp, 'primary')
  const linked = path.join(temp, 'linked')
  fs.mkdirSync(primary)
  const baseEnv = cleanGitEnv()
  runGit(primary, ['init', '-q', '-b', 'main'], baseEnv)
  runGit(primary, ['config', 'user.name', 'Sandbox Test'], baseEnv)
  runGit(primary, ['config', 'user.email', 'sandbox-test@example.invalid'], baseEnv)
  runGit(primary, ['commit', '-q', '--allow-empty', '-m', 'init'], baseEnv)
  runGit(primary, ['worktree', 'add', '-q', '-b', 'feat/overlay', linked], baseEnv)

  const commonDir = path.join(primary, '.git')
  const linkedGitDir = fs.realpathSync(
    runGit(linked, ['rev-parse', '--path-format=absolute', '--git-dir'], baseEnv)
  )
  const hostConfig = path.join(commonDir, 'config')
  const overlay = path.join(temp, 'overlay-primary')
  assert.equal(runOverlayScript(commonDir, overlay).status, 0)
  const primaryEnv = cleanGitEnv({ GIT_COMMON_DIR: overlay })
  runGit(primary, ['config', '--local', 'core.worktree', '/workspace'], primaryEnv)
  assert.equal(fs.readFileSync(path.join(overlay, 'config'), 'utf8').includes('worktree = /workspace'), true)
  assert.equal(fs.readFileSync(hostConfig, 'utf8').includes('worktree = /workspace'), false)

  const linkedOverlay = path.join(temp, 'overlay-linked')
  assert.equal(runOverlayScript(commonDir, linkedOverlay).status, 0)
  const linkedEnv = cleanGitEnv({
    GIT_DIR: linkedGitDir,
    GIT_COMMON_DIR: linkedOverlay,
    GIT_WORK_TREE: linked,
  })
  runGit(linked, ['config', '--local', 'core.worktree', '/workspace'], linkedEnv)
  assert.equal(fs.readFileSync(path.join(linkedOverlay, 'config'), 'utf8').includes('worktree = /workspace'), true)
  assert.equal(fs.readFileSync(hostConfig, 'utf8').includes('worktree = /workspace'), false)
})
