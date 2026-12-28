import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  DEFAULT_IDLE_TIMEOUT_MINUTES,
  DEFAULT_MAX_CLOUD_WORKSPACES,
  DEFAULT_MIN_FREE_RAM_GB,
  getLocalSlotCapacity,
  loadSandboxConfig,
  resolveExecutionTarget,
} from '../src/capacity-router.mjs'
import { parseCliArgs } from '../bin/org-sandbox.mjs'

const GIB = 1024 ** 3

function makeEnv(t, workstationLines = [], extra = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-capacity-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const env = { WORKTREE_STATE_DIR: root, ...extra }
  const config = loadSandboxConfig(env)
  if (workstationLines.length > 0) {
    fs.mkdirSync(path.dirname(config.workstationEnvPath), { recursive: true })
    fs.writeFileSync(config.workstationEnvPath, `${workstationLines.join('\n')}\n`)
  }
  return { root, env, config }
}

function slotStatusFor(repo, paths) {
  const slots = {}
  paths.forEach((worktreePath, index) => {
    slots[String(index + 1)] = { worktreePath, branch: 'feat/demo' }
  })
  return { repos: { [repo]: slots } }
}

test('safety defaults are local-first with cloud burst disabled', (t) => {
  const { env, config } = makeEnv(t)
  assert.equal(config.cloudBurst, false)
  assert.equal(config.minFreeRamGb, DEFAULT_MIN_FREE_RAM_GB)
  assert.equal(config.maxCloudWorkspaces, DEFAULT_MAX_CLOUD_WORKSPACES)
  assert.equal(config.idleTimeoutMinutes, DEFAULT_IDLE_TIMEOUT_MINUTES)
  assert.equal(config.cloudAdapter, 'coder')
  assert.equal(config.workstationEnvPath, path.join(env.WORKTREE_STATE_DIR, 'workstation.env'))
})

test('loadSandboxConfig reads workstation.env and lets process env override it', (t) => {
  const { env, config: initial } = makeEnv(t, [
    'SANDBOX_CLOUD_BURST=1',
    'SANDBOX_MIN_FREE_RAM_GB=2',
    'SANDBOX_MAX_CLOUD_WORKSPACES=5',
    'SANDBOX_IDLE_TIMEOUT_MINUTES=30',
    'SANDBOX_IDLE_TEARDOWN_DAYS=3',
    'SANDBOX_CLOUD_ADAPTER=coder',
  ])
  const config = loadSandboxConfig(env)
  assert.equal(config.cloudBurst, true)
  assert.equal(config.minFreeRamGb, 2)
  assert.equal(config.maxCloudWorkspaces, 5)
  assert.equal(config.idleTimeoutMinutes, 30)
  assert.equal(config.idleTeardownDays, 3)
  const overridden = loadSandboxConfig({
    ...env,
    SANDBOX_CLOUD_BURST: '0',
    SANDBOX_MAX_CLOUD_WORKSPACES: '2',
  })
  assert.equal(overridden.cloudBurst, false)
  assert.equal(overridden.maxCloudWorkspaces, 2)
  assert.ok(initial.workstationEnvPath.endsWith('workstation.env'))
})

test('auto mode chooses local when a slot and RAM headroom are available', (t) => {
  const { env, config } = makeEnv(t)
  const route = resolveExecutionTarget({
    target: 'auto',
    repo: 'podverse',
    worktreePath: '/tmp/wt-new',
    env,
    config,
    freeMemBytes: 16 * GIB,
    slotStatus: slotStatusFor('podverse', ['/tmp/wt-a']),
    activeCloudWorkspaces: 0,
  })
  assert.equal(route.mode, 'local')
  assert.equal(route.adapter, 'local-docker')
  assert.equal(route.reason, 'local-capacity')
})

test('auto mode reuses the worktree existing slot even when all slots are occupied', (t) => {
  const { env, config } = makeEnv(t)
  const route = resolveExecutionTarget({
    target: 'auto',
    repo: 'podverse',
    worktreePath: '/tmp/wt-a',
    env,
    config: { ...config, maxSlots: 1 },
    freeMemBytes: 8 * GIB,
    slotStatus: slotStatusFor('podverse', ['/tmp/wt-a']),
  })
  assert.equal(route.mode, 'local')
  assert.equal(route.local.hasOwnSlot, true)
})

test('auto mode never spends cloud money when local is full and burst is disabled', (t) => {
  const { env, config } = makeEnv(t)
  assert.throws(
    () =>
      resolveExecutionTarget({
        target: 'auto',
        repo: 'podverse',
        worktreePath: '/tmp/wt-new',
        env,
        config,
        freeMemBytes: 16 * GIB,
        slotStatus: slotStatusFor('podverse', ['/tmp/wt-a', '/tmp/wt-b', '/tmp/wt-c', '/tmp/wt-d']),
        activeCloudWorkspaces: 0,
      }),
    /cloud burst is disabled/
  )
})

test('auto mode routes to cloud when local slots are full and cloud burst is enabled', (t) => {
  const { env, config } = makeEnv(t, ['SANDBOX_CLOUD_BURST=1'])
  const loaded = loadSandboxConfig(env)
  const route = resolveExecutionTarget({
    target: 'auto',
    repo: 'podverse',
    worktreePath: '/tmp/wt-new',
    env,
    config: loaded,
    freeMemBytes: 16 * GIB,
    slotStatus: slotStatusFor('podverse', ['/tmp/wt-a', '/tmp/wt-b', '/tmp/wt-c', '/tmp/wt-d']),
    activeCloudWorkspaces: 1,
  })
  assert.equal(route.mode, 'cloud')
  assert.equal(route.adapter, 'coder')
  assert.equal(route.reason, 'local-capacity-full-cloud-burst')
  assert.equal(route.cloud.activeWorkspaces, 1)
  assert.match(route.blockerText, /slots/)
  assert.ok(config)
})

test('auto mode checks RAM headroom and routes or refuses based on burst setting', (t) => {
  const { env, config } = makeEnv(t)
  const common = {
    target: 'auto',
    repo: 'podverse',
    worktreePath: '/tmp/wt-new',
    env,
    freeMemBytes: 1 * GIB,
    slotStatus: slotStatusFor('podverse', []),
  }
  assert.throws(
    () => resolveExecutionTarget({ ...common, config }),
    /free RAM/
  )
  const burstConfig = loadSandboxConfig({
    ...env,
    SANDBOX_CLOUD_BURST: '1',
    SANDBOX_MIN_FREE_RAM_GB: '6',
  })
  const route = resolveExecutionTarget({
    ...common,
    env: { ...env, SANDBOX_CLOUD_BURST: '1', SANDBOX_MIN_FREE_RAM_GB: '6' },
    config: burstConfig,
  })
  assert.equal(route.mode, 'cloud')
  assert.match(route.blockerText, /free RAM/)
})

test('explicit cloud routes without cloud burst, while explicit local bypasses routing checks', (t) => {
  const { env, config } = makeEnv(t)
  const full = slotStatusFor('podverse', ['/tmp/a', '/tmp/b', '/tmp/c', '/tmp/d'])
  const cloud = resolveExecutionTarget({
    target: 'cloud',
    repo: 'podverse',
    worktreePath: '/tmp/wt-new',
    env,
    config,
    freeMemBytes: 0,
    slotStatus: full,
    activeCloudWorkspaces: 0,
  })
  assert.equal(cloud.mode, 'cloud')
  assert.equal(cloud.reason, 'explicit-cloud')

  const local = resolveExecutionTarget({
    target: 'local',
    repo: 'podverse',
    worktreePath: '/tmp/wt-new',
    env,
    config,
    freeMemBytes: 0,
    slotStatus: full,
    activeCloudWorkspaces: 3,
  })
  assert.equal(local.mode, 'local')
  assert.equal(local.reason, 'explicit-local')
})

test('cloud workspace cap rejects further cloud provisioning', (t) => {
  const { env, config } = makeEnv(t, [
    'SANDBOX_CLOUD_BURST=1',
    'SANDBOX_MAX_CLOUD_WORKSPACES=3',
  ])
  const loaded = loadSandboxConfig(env)
  assert.throws(
    () =>
      resolveExecutionTarget({
        target: 'cloud',
        repo: 'podverse',
        worktreePath: '/tmp/wt-new',
        env,
        config: loaded,
        freeMemBytes: 16 * GIB,
        slotStatus: slotStatusFor('podverse', []),
        activeCloudWorkspaces: 3,
      }),
    /Cloud workspace cap reached \(3\/3\)/
  )
  assert.ok(config)
})

test('primary checkout is always eligible for local execution', () => {
  const capacity = getLocalSlotCapacity({
    repo: 'podverse',
    worktreePath: '/tmp/primary',
    maxSlots: 1,
    isPrimary: true,
  })
  assert.equal(capacity.available, true)
  assert.equal(capacity.why, 'primary-checkout')
})

test('CLI parser accepts --target and rejects invalid targets', () => {
  assert.equal(parseCliArgs(['up', '--repo', 'podverse', '--worktree', '/tmp/wt']).target, 'auto')
  assert.equal(
    parseCliArgs(['up', '--repo', 'podverse', '--worktree', '/tmp/wt', '--target', 'cloud']).target,
    'cloud'
  )
  assert.equal(
    parseCliArgs(['up', '--repo', 'podverse', '--worktree', '/tmp/wt', '--target', 'local']).target,
    'local'
  )
  assert.throws(
    () => parseCliArgs(['up', '--repo', 'podverse', '--worktree', '/tmp/wt', '--target', 'bogus']),
    /Invalid --target/
  )
})
