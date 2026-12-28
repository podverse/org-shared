import assert from 'node:assert/strict'
import test from 'node:test'
import {
  checkPullRequestMerged,
  enforceIdleGuardrails,
  evaluateGuardrailAction,
  touchSessionActivity,
} from '../src/guardrails.mjs'

const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

function cloudState(overrides = {}) {
  return {
    id: 'podverse-s0-abc123',
    mode: 'cloud',
    adapter: 'coder',
    workspaceName: 'podverse-s0-abc123',
    worktreePath: '/tmp/wt',
    githubRepo: 'podverse/podverse',
    branch: 'feat/demo',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    lastActivityAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

test('local sessions and active execs are never stopped by idle guardrails', () => {
  const nowMs = Date.parse('2026-01-10T00:00:00.000Z')
  assert.equal(evaluateGuardrailAction({ ...cloudState(), mode: 'local' }, { nowMs }), 'none')
  assert.equal(
    evaluateGuardrailAction(cloudState({ activeExecPid: 1234 }), {
      nowMs,
      isAlive: (pid) => pid === 1234,
    }),
    'none'
  )
})

test('cloud idle auto-stop triggers after 20 minutes and is configurable', () => {
  const base = Date.parse('2026-01-01T00:00:00.000Z')
  const state = cloudState()
  assert.equal(evaluateGuardrailAction(state, { nowMs: base + 19 * MINUTE }), 'none')
  assert.equal(evaluateGuardrailAction(state, { nowMs: base + 20 * MINUTE }), 'stop')
  assert.equal(
    evaluateGuardrailAction(state, { nowMs: base + 30 * MINUTE, idleTimeoutMinutes: 45 }),
    'none'
  )
  assert.equal(
    evaluateGuardrailAction({ ...state, stoppedAt: '2026-01-01T00:20:00.000Z' }, {
      nowMs: base + 60 * MINUTE,
    }),
    'none'
  )
})

test('cloud workspaces are destroyed after 7 days idle or PR merge', () => {
  const base = Date.parse('2026-01-01T00:00:00.000Z')
  const state = cloudState()
  assert.equal(evaluateGuardrailAction(state, { nowMs: base + 6 * DAY }), 'stop')
  assert.equal(evaluateGuardrailAction(state, { nowMs: base + 7 * DAY }), 'destroy')
  assert.equal(evaluateGuardrailAction(state, { nowMs: base + MINUTE, prMerged: true }), 'destroy')
  assert.equal(
    evaluateGuardrailAction(cloudState({ destroyedAt: '2026-01-01T00:00:00.000Z' }), {
      nowMs: base + 8 * DAY,
    }),
    'none'
  )
})

test('touchSessionActivity refreshes the idle clock', () => {
  const nowMs = Date.parse('2026-02-01T12:00:00.000Z')
  const next = touchSessionActivity(cloudState(), nowMs)
  assert.equal(next.lastActivityAt, '2026-02-01T12:00:00.000Z')
  assert.equal(evaluateGuardrailAction(next, { nowMs: nowMs + 5 * MINUTE }), 'none')
})

test('checkPullRequestMerged only reports MERGED and tolerates gh failures', () => {
  const calls = []
  const runner = (bin, args) => {
    calls.push({ bin, args })
    return { status: 0, stdout: 'MERGED\n' }
  }
  assert.equal(
    checkPullRequestMerged({
      githubRepo: 'podverse/podverse',
      branch: 'feat/demo',
      spawnSyncImpl: runner,
    }),
    true
  )
  assert.equal(calls[0].bin, 'gh')
  assert.ok(calls[0].args.includes('feat/demo'))
  assert.ok(calls[0].args.includes('podverse/podverse'))
  assert.equal(
    checkPullRequestMerged({
      githubRepo: 'podverse/podverse',
      branch: 'feat/demo',
      spawnSyncImpl: () => ({ status: 0, stdout: 'OPEN\n' }),
    }),
    false
  )
  assert.equal(
    checkPullRequestMerged({
      githubRepo: 'podverse/podverse',
      branch: 'feat/demo',
      spawnSyncImpl: () => ({ error: new Error('missing'), status: null }),
    }),
    false
  )
  assert.equal(checkPullRequestMerged({ githubRepo: 'podverse/podverse', branch: '' }), false)
})

test('enforceIdleGuardrails stops or destroys cloud workspaces and updates state', async () => {
  const events = []
  const state = cloudState()
  const adapter = {
    async stop(target) {
      events.push(['stop', target.id])
    },
    async destroy(target) {
      events.push(['destroy', target.id])
    },
  }
  const saved = []
  const deleted = []
  const config = { idleTimeoutMinutes: 20, idleTeardownDays: 7, cloudAdapter: 'coder' }
  const base = Date.parse('2026-01-01T00:00:00.000Z')

  const stopped = await enforceIdleGuardrails({
    states: [state],
    getAdapter: () => adapter,
    saveState: (next) => saved.push(next),
    deleteState: (id) => deleted.push(id),
    config,
    nowMs: base + 21 * MINUTE,
  })
  assert.equal(stopped.length, 1)
  assert.equal(stopped[0].action, 'stop')
  assert.deepEqual(events, [['stop', state.id]])
  assert.equal(saved[0].stoppedAt, new Date(base + 21 * MINUTE).toISOString())
  assert.deepEqual(deleted, [])

  const destroyed = await enforceIdleGuardrails({
    states: [state],
    getAdapter: () => adapter,
    saveState: () => {},
    deleteState: (id) => deleted.push(id),
    config,
    nowMs: base + MINUTE,
    checkPrMerged: () => true,
  })
  assert.equal(destroyed[0].action, 'destroy')
  assert.deepEqual(events[1], ['destroy', state.id])
  assert.deepEqual(deleted, [state.id])
})
