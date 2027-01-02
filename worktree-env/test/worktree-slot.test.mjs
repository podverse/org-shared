import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { loadWorkstationConfig } from '../src/config.mjs'
import { computeSlotEnv } from '../src/ports.mjs'
import { acquireE2eToken, acquireHeavyToken } from '../src/semaphore.mjs'
import { acquireSlot, listSlotStatus, pruneSlots, releaseSlot } from '../src/slots.mjs'

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function makeWorktreeDir(prefix) {
  const dir = makeTmpDir(prefix)
  fs.mkdirSync(path.join(dir, '.git'))
  return dir
}

test('loadWorkstationConfig reads workstation.env and respects env overrides', () => {
  const stateDir = makeTmpDir('wt-cfg-')
  try {
    fs.writeFileSync(
      path.join(stateDir, 'workstation.env'),
      'WORKTREE_MAX_SLOTS=3\nWORKTREE_MAX_CONCURRENT_E2E=1\n',
      'utf8'
    )
    const fromFile = loadWorkstationConfig({ WORKTREE_STATE_DIR: stateDir })
    assert.equal(fromFile.maxSlots, 3)
    assert.equal(fromFile.maxConcurrentE2e, 1)
    assert.equal(fromFile.maxHeavyJobs, 1)

    const fromEnv = loadWorkstationConfig({
      WORKTREE_STATE_DIR: stateDir,
      WORKTREE_MAX_SLOTS: '6',
      WORKTREE_MAX_CONCURRENT_E2E: '3',
    })
    assert.equal(fromEnv.maxSlots, 6)
    assert.equal(fromEnv.maxConcurrentE2e, 3)
    assert.equal(fromEnv.maxHeavyJobs, 3)
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true })
  }
})

test('heavy-work semaphore defaults to 2 and supports SANDBOX_MAX_HEAVY_JOBS overrides safely', () => {
  const stateDir = makeTmpDir('wt-heavy-cfg-')
  try {
    const base = loadWorkstationConfig({ WORKTREE_STATE_DIR: stateDir })
    assert.equal(base.maxHeavyJobs, 2)
    assert.equal(base.maxConcurrentE2e, 2)
    assert.equal(base.heavySemaphoreDir, base.e2eSemaphoreDir)

    fs.writeFileSync(
      path.join(stateDir, 'workstation.env'),
      'SANDBOX_MAX_HEAVY_JOBS=3\n',
      'utf8'
    )
    assert.equal(loadWorkstationConfig({ WORKTREE_STATE_DIR: stateDir }).maxHeavyJobs, 3)

    const envOverride = loadWorkstationConfig({
      WORKTREE_STATE_DIR: stateDir,
      SANDBOX_MAX_HEAVY_JOBS: '4',
      WORKTREE_MAX_CONCURRENT_E2E: '1',
    })
    assert.equal(envOverride.maxHeavyJobs, 4)
    assert.equal(envOverride.maxConcurrentE2e, 4)

    for (const invalid of ['', '0', '-2', 'abc', '2.5']) {
      fs.writeFileSync(
        path.join(stateDir, 'workstation.env'),
        `SANDBOX_MAX_HEAVY_JOBS=${invalid}\nWORKTREE_MAX_CONCURRENT_E2E=1\n`,
        'utf8'
      )
      const fallback = loadWorkstationConfig({ WORKTREE_STATE_DIR: stateDir })
      assert.equal(fallback.maxHeavyJobs, 1, `invalid value ${JSON.stringify(invalid)}`)
    }

    fs.writeFileSync(path.join(stateDir, 'workstation.env'), 'SANDBOX_MAX_HEAVY_JOBS=0\n', 'utf8')
    assert.equal(loadWorkstationConfig({ WORKTREE_STATE_DIR: stateDir }).maxHeavyJobs, 2)
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true })
  }
})

test('computeSlotEnv preserves slot 0 legacy defaults and isolates slots 1..4 with zero collisions', () => {
  const pv0 = computeSlotEnv('podverse', 0)
  assert.equal(pv0.WORKTREE_SLOT, '0')
  assert.equal(pv0.DB_PORT, '5432')
  assert.equal(pv0.DB_APP_NAME, 'podverse_app')
  assert.equal(pv0.TEST_DB_NAME, 'podverse_app_test')
  assert.equal(pv0.KEYVALDB_DB, '0')
  assert.equal(pv0.TEST_KEYVALDB_DB, '1')
  assert.equal(pv0.API_PORT, '3000')
  assert.equal(pv0.WEB_PORT, '3002')
  assert.equal(pv0.E2E_WEB_API_PORT, '4030')
  assert.equal(pv0.E2E_WEB_PORT, '4032')

  const mb0 = computeSlotEnv('metaboost', 0)
  assert.equal(mb0.WORKTREE_SLOT, '0')
  assert.equal(mb0.DB_PORT, '5532')
  assert.equal(mb0.DB_APP_NAME, 'metaboost_app')
  assert.equal(mb0.MAILER_PORT, '1026')
  assert.equal(mb0.MAILPIT_HTTP_PORT, '8026')
  assert.equal(mb0.STORYBOOK_PORT, '6006')
  assert.equal(pv0.STORYBOOK_PORT, undefined)
  assert.notEqual(pv0.MAILER_PORT, mb0.MAILER_PORT)
  assert.notEqual(pv0.MAILPIT_HTTP_PORT, mb0.MAILPIT_HTTP_PORT)

  // Verify zero app/test port collisions across all slots 0..4 of both repos
  const appPortKeys = [
    'API_PORT',
    'WEB_SIDECAR_PORT',
    'WEB_PORT',
    'MANAGEMENT_API_PORT',
    'MANAGEMENT_WEB_SIDECAR_PORT',
    'MANAGEMENT_WEB_PORT',
    'MCP_HTTP_PORT',
    'TEST_ASSETS_PORT',
    'E2E_WEB_API_PORT',
    'E2E_WEB_SIDECAR_PORT',
    'E2E_WEB_PORT',
    'E2E_WEB_REGISTRY_PORT',
    'E2E_MANAGEMENT_API_PORT',
    'E2E_MANAGEMENT_SIDECAR_PORT',
    'E2E_MANAGEMENT_WEB_PORT',
    'E2E_MANAGEMENT_REGISTRY_PORT',
    'E2E_MOBILE_API_PORT',
    'VITEST_API_PORT',
    'VITEST_MANAGEMENT_API_PORT',
    'STORYBOOK_PORT',
  ]

  const seenPorts = new Map()
  for (const repo of ['podverse', 'metaboost']) {
    for (let slot = 0; slot <= 4; slot += 1) {
      const env = computeSlotEnv(repo, slot)
      for (const key of appPortKeys) {
        if (!env[key]) continue
        const label = `${repo}:slot${slot}:${key}`
        assert.equal(
          seenPorts.has(env[key]),
          false,
          `Port collision on ${env[key]}: ${seenPorts.get(env[key])} vs ${label}`
        )
        seenPorts.set(env[key], label)
      }
    }
  }

  // Verify slot 2 DB names and Valkey DB indices
  const pv2 = computeSlotEnv('podverse', 2)
  assert.equal(pv2.DB_APP_NAME, 'podverse_app_s2')
  assert.equal(pv2.TEST_DB_NAME, 'podverse_app_test_s2')
  assert.equal(pv2.KEYVALDB_DB, '4')
  assert.equal(pv2.TEST_KEYVALDB_DB, '5')
  assert.equal(pv2.API_PORT, '13200')
  assert.equal(pv2.E2E_WEB_PORT, '13232')
  assert.equal(computeSlotEnv('metaboost', 1).STORYBOOK_PORT, '14180')
  assert.equal(computeSlotEnv('podverse', 1).TEST_ASSETS_PORT, '13160')
  assert.equal(computeSlotEnv('podverse', 1).MCP_HTTP_PORT, '13120')
  assert.equal(pv2.MQ_QUEUE_PREFIX, 's2-')
  assert.equal(pv2.MEILI_INDEX_PREFIX, 's2_')

  // Verify future next-gen repo with custom basePort
  const nextGen1 = computeSlotEnv('nextgen', 1, { basePort: 15000 })
  assert.equal(nextGen1.DB_APP_NAME, 'nextgen_app_s1')
  assert.equal(nextGen1.API_PORT, '15100')
})

test('acquireSlot assigns sticky slots, enforces cap, reclaims stale dirs, and releases', () => {
  const stateDir = makeTmpDir('wt-state-')
  const wt1 = makeWorktreeDir('wt-1-')
  const wt2 = makeWorktreeDir('wt-2-')
  const wt3 = makeWorktreeDir('wt-3-')
  const env = { WORKTREE_STATE_DIR: stateDir, WORKTREE_MAX_SLOTS: '2' }

  try {
    const primary = acquireSlot({
      cwd: wt1,
      repoName: 'podverse',
      isPrimary: true,
      branch: 'develop',
      env,
    })
    assert.equal(primary.slot, 0)

    const a1 = acquireSlot({
      cwd: wt1,
      repoName: 'podverse',
      isPrimary: false,
      branch: 'feature/one',
      env,
    })
    assert.equal(a1.slot, 1)
    assert.equal(a1.reused, false)

    // Re-acquiring returns same sticky slot
    const a1Again = acquireSlot({
      cwd: wt1,
      repoName: 'podverse',
      isPrimary: false,
      branch: 'feature/one',
      env,
    })
    assert.equal(a1Again.slot, 1)
    assert.equal(a1Again.reused, true)

    const a2 = acquireSlot({
      cwd: wt2,
      repoName: 'podverse',
      isPrimary: false,
      branch: 'feature/two',
      env,
    })
    assert.equal(a2.slot, 2)

    // Exceeding WORKTREE_MAX_SLOTS=2 throws actionable error
    assert.throws(
      () =>
        acquireSlot({
          cwd: wt3,
          repoName: 'podverse',
          isPrimary: false,
          branch: 'feature/three',
          env,
        }),
      /No free worktree slots for "podverse" \(limit: 2\)/
    )

    // Deleting wt1 directory allows automatic stale-slot reclamation
    fs.rmSync(wt1, { recursive: true, force: true })
    const a3 = acquireSlot({
      cwd: wt3,
      repoName: 'podverse',
      isPrimary: false,
      branch: 'feature/three',
      env,
    })
    assert.equal(a3.slot, 1)

    // Release by path frees slot 2
    const released = releaseSlot({ worktreePath: wt2, env })
    assert.equal(released.length, 1)
    assert.equal(released[0].slot, 2)

    const status = listSlotStatus({ repoName: 'podverse', env })
    assert.deepEqual(Object.keys(status.repos.podverse), ['1'])

    // Prune after deleting wt3 clears slot 1
    fs.rmSync(wt3, { recursive: true, force: true })
    const pruned = pruneSlots({ repoName: 'podverse', env })
    assert.equal(pruned.length, 1)
    assert.equal(pruned[0].slot, 1)
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true })
    fs.rmSync(wt1, { recursive: true, force: true })
    fs.rmSync(wt2, { recursive: true, force: true })
    fs.rmSync(wt3, { recursive: true, force: true })
  }
})

test('pruneStaleEntries reclaims a slot whose directory exists but is not a git checkout', () => {
  const stateDir = makeTmpDir('wt-state-')
  const wt = makeWorktreeDir('wt-leftover-')
  const env = { WORKTREE_STATE_DIR: stateDir, WORKTREE_MAX_SLOTS: '1' }
  try {
    const acquired = acquireSlot({
      cwd: wt,
      repoName: 'podverse',
      isPrimary: false,
      branch: 'feature/leftover',
      env,
    })
    assert.equal(acquired.slot, 1)

    // Leave the directory on disk but remove its git checkout marker.
    fs.rmSync(path.join(wt, '.git'), { recursive: true, force: true })
    assert.equal(fs.existsSync(wt), true)

    const pruned = pruneSlots({ repoName: 'podverse', env })
    assert.equal(pruned.length, 1)
    assert.equal(pruned[0].slot, 1)
    assert.deepEqual(listSlotStatus({ repoName: 'podverse', env }).repos.podverse, {})

    const nextWt = makeWorktreeDir('wt-next-')
    try {
      const next = acquireSlot({
        cwd: nextWt,
        repoName: 'podverse',
        isPrimary: false,
        branch: 'feature/next',
        env,
      })
      assert.equal(next.slot, 1)
    } finally {
      fs.rmSync(nextWt, { recursive: true, force: true })
    }
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true })
    fs.rmSync(wt, { recursive: true, force: true })
  }
})

test('pruneSlots reclaims broken .git gitfiles while keeping valid gitfiles', () => {
  const stateDir = makeTmpDir('wt-state-')
  const root = makeTmpDir('wt-gitfiles-')
  const env = { WORKTREE_STATE_DIR: stateDir, WORKTREE_MAX_SLOTS: '3' }
  const broken = path.join(root, 'broken')
  const malformed = path.join(root, 'malformed')
  const valid = path.join(root, 'worktrees', 'valid')
  const brokenGitDir = path.join(root, 'podverse', '.git', 'worktrees', 'broken')
  const validGitDir = path.join(root, 'podverse', '.git', 'worktrees', 'valid')

  try {
    for (const [worktree, gitDir, target] of [
      [broken, brokenGitDir, brokenGitDir],
      [malformed, path.join(root, 'podverse', '.git', 'worktrees', 'malformed'), '/tmp'],
      [valid, validGitDir, path.relative(valid, validGitDir)],
    ]) {
      fs.mkdirSync(worktree, { recursive: true })
      fs.mkdirSync(gitDir, { recursive: true })
      fs.writeFileSync(path.join(worktree, '.git'), `gitdir: ${target}\n`)
    }

    const brokenSlot = acquireSlot({
      cwd: broken,
      repoName: 'podverse',
      isPrimary: false,
      branch: 'fix/broken',
      env,
    })
    const malformedSlot = acquireSlot({
      cwd: malformed,
      repoName: 'podverse',
      isPrimary: false,
      branch: 'fix/malformed',
      env,
    })
    const validSlot = acquireSlot({
      cwd: valid,
      repoName: 'podverse',
      isPrimary: false,
      branch: 'fix/valid',
      env,
    })
    assert.equal(brokenSlot.slot, 1)
    assert.equal(malformedSlot.slot, 2)
    assert.equal(validSlot.slot, 3)

    fs.writeFileSync(
      path.join(broken, '.git'),
      'gitdir: /run/git/common/worktrees/podverse_fix_broken\n'
    )
    fs.writeFileSync(path.join(malformed, '.git'), 'not a gitdir line\n')

    const pruned = pruneSlots({ repoName: 'podverse', env })
    assert.deepEqual(
      pruned.map((item) => item.slot).sort((a, b) => a - b),
      [1, 2]
    )
    const remaining = listSlotStatus({ repoName: 'podverse', env }).repos.podverse
    assert.deepEqual(Object.keys(remaining), ['3'])
    assert.equal(remaining['3'].worktreePath, valid)
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true })
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('acquireE2eToken enforces maxConcurrentE2e and reclaims dead-PID locks', async () => {
  const stateDir = makeTmpDir('wt-e2e-')
  const env = { WORKTREE_STATE_DIR: stateDir, WORKTREE_MAX_CONCURRENT_E2E: '2' }

  try {
    const t1 = await acquireE2eToken({ env, label: 'run-1' })
    const t2 = await acquireE2eToken({ env, label: 'run-2' })
    assert.equal(t1.token, 1)
    assert.equal(t2.token, 2)

    // Third concurrent acquire times out while t1 & t2 are held
    await assert.rejects(
      () => acquireE2eToken({ env, label: 'run-3', pollMs: 20, timeoutMs: 60 }),
      /Timed out waiting for an E2E concurrency slot/
    )

    // Releasing t1 allows run-3 to acquire token 1 immediately
    t1.release()
    const t3 = await acquireE2eToken({ env, label: 'run-3', pollMs: 20, timeoutMs: 200 })
    assert.equal(t3.token, 1)

    // Simulate a crashed process holding token 2 (dead PID)
    fs.writeFileSync(
      path.join(t2.tokenDir, 'owner.json'),
      JSON.stringify({ pid: 99999999, label: 'crashed' })
    )
    const t4 = await acquireE2eToken({ env, label: 'run-4', pollMs: 20, timeoutMs: 200 })
    assert.equal(t4.token, 2)

    t3.release()
    t4.release()
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true })
  }
})

test('heavy-work semaphore shares the E2E budget, honors SANDBOX_MAX_HEAVY_JOBS, and reclaims dead-PID locks', async () => {
  const stateDir = makeTmpDir('wt-heavy-sem-')
  const env = { WORKTREE_STATE_DIR: stateDir }

  try {
    const h1 = await acquireHeavyToken({ env, label: 'build-1' })
    const h2 = await acquireHeavyToken({ env, label: 'lint-2' })
    assert.equal(h1.token, 1)
    assert.equal(h2.token, 2)
    assert.equal(h1.maxHeavyJobs, 2)

    await assert.rejects(
      () => acquireHeavyToken({ env, label: 'e2e-3', pollMs: 20, timeoutMs: 60 }),
      /Timed out waiting for a heavy-work concurrency slot \(limit: 2\)/
    )
    await assert.rejects(
      () => acquireE2eToken({ env, label: 'e2e-3', pollMs: 20, timeoutMs: 60 }),
      /Timed out waiting for an E2E concurrency slot \(limit: 2\)/
    )

    h1.release()
    const e2e = await acquireE2eToken({ env, label: 'e2e-shared', pollMs: 20, timeoutMs: 200 })
    assert.equal(e2e.token, 1)

    fs.writeFileSync(
      path.join(h2.tokenDir, 'owner.json'),
      JSON.stringify({ pid: 99999999, label: 'crashed' })
    )
    const reclaimed = await acquireHeavyToken({
      env,
      label: 'after-crash',
      pollMs: 20,
      timeoutMs: 200,
    })
    assert.equal(reclaimed.token, 2)

    e2e.release()
    reclaimed.release()

    const configured = await acquireHeavyToken({
      env: { ...env, SANDBOX_MAX_HEAVY_JOBS: '3' },
      label: 'third',
    })
    assert.equal(configured.maxHeavyJobs, 3)
    configured.release()
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true })
  }
})
