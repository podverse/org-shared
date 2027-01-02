import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  AdapterError,
  ADAPTER_METHODS,
  assertAdapterContract,
} from '../adapters/contract.mjs'
import {
  coderWorkspaceNameForSession,
  createCoderAdapter,
  formatDevEnvFile,
  parseCoderWorkspaceStatus,
} from '../adapters/coder.mjs'
import { getAdapter, listAdapters } from '../adapters/index.mjs'
import { getSandboxProfile } from '../src/profiles.mjs'

function tempEnv(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-coder-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return {
    WORKTREE_STATE_DIR: path.join(root, 'worktree-state'),
    ORG_SANDBOX_STATE_DIR: path.join(root, 'sandbox-state'),
  }
}

test('adapter contract requires provision, exec, status, stop, and destroy', () => {
  const adapter = {
    provision() {},
    exec() {},
    status() {},
    stop() {},
    destroy() {},
  }
  assert.equal(assertAdapterContract(adapter, 'fake'), adapter)
  for (const method of ADAPTER_METHODS) {
    const broken = { ...adapter }
    delete broken[method]
    assert.throws(() => assertAdapterContract(broken, 'fake'), AdapterError, method)
  }
  assert.throws(() => assertAdapterContract(null, 'fake'), AdapterError)
})

test('adapter registry exposes local-docker and coder and rejects unknown providers', () => {
  assert.deepEqual(listAdapters(), ['coder', 'local-docker'])
  assert.equal(getAdapter('local-docker').name, 'local-docker')
  assert.equal(getAdapter('coder').name, 'coder')
  assert.throws(() => getAdapter('unknown-cloud'), AdapterError)
})

test('coder workspace names are deterministic, DNS-safe, and bounded to 32 chars', () => {
  const short = coderWorkspaceNameForSession('podverse-s0-abcdef1234')
  assert.equal(short, 'podverse-s0-abcdef1234')
  assert.equal(coderWorkspaceNameForSession('podverse-s0-abcdef1234'), short)
  const long = coderWorkspaceNameForSession('a-very-long-repository-name-s0-abcdef1234')
  assert.ok(long.length <= 32, long)
  assert.match(long, /^[a-z0-9][a-z0-9-]+$/)
  assert.ok(long.endsWith('abcdef1234'))
})

test('parseCoderWorkspaceStatus normalizes Coder build/job states', () => {
  assert.equal(
    parseCoderWorkspaceStatus(
      JSON.stringify({ latest_build: { status: 'running', job: { status: 'succeeded' } } })
    ),
    'running'
  )
  assert.equal(
    parseCoderWorkspaceStatus(
      JSON.stringify({ latest_build: { status: 'running', job: { status: 'running' } } })
    ),
    'starting'
  )
  assert.equal(parseCoderWorkspaceStatus({ latest_build: { status: 'stopped' } }), 'stopped')
  assert.equal(parseCoderWorkspaceStatus({ latest_build: { status: 'failed' } }), 'failed')
  assert.equal(parseCoderWorkspaceStatus({ latest_build: { status: 'deleted' } }), 'missing')
  assert.equal(parseCoderWorkspaceStatus('not-json'), 'unknown')
})

test('formatDevEnvFile shell-quotes values without leaking them as arguments', () => {
  const text = formatDevEnvFile({
    PODCAST_INDEX_SECRET_KEY: "it's-secret",
    PODCAST_INDEX_AUTH_KEY: 'fake-auth',
  })
  assert.equal(
    text,
    "PODCAST_INDEX_AUTH_KEY='fake-auth'\nPODCAST_INDEX_SECRET_KEY='it'\\''s-secret'\n"
  )
})

test('coder adapter provisions an ephemeral cloud workspace, injects files, and controls lifecycle', async (t) => {
  const env = tempEnv(t)
  const calls = []
  let shownStatus = 'running'
  let createdWorkspaceName = ''
  const adapter = createCoderAdapter({
    env,
    spawnSyncImpl: (bin, args, options) => {
      calls.push({ bin, args, options })
      if (args[0] === 'list') {
        return {
          status: 0,
          stdout: JSON.stringify([
            {
              name: createdWorkspaceName,
              latest_build: { status: shownStatus, job: { status: 'succeeded' } },
            },
          ]),
        }
      }
      if (args[0] === 'create') {
        createdWorkspaceName = args[1] || ''
        return { status: 0, stdout: '', stderr: '' }
      }
      if (args[0] === 'stop' || args[0] === 'delete') {
        return { status: 0, stdout: '', stderr: '' }
      }
      if (args[0] === 'ssh') return { status: 0, stdout: '', stderr: '' }
      return { status: 1, stderr: `unexpected coder command ${args[0]}` }
    },
    sleepImpl: async () => {},
    startTokenRefresherImpl: () => 111,
    startIdleWatcherImpl: () => 222,
  })

  const result = await adapter.provision({
    repo: 'podverse',
    profile: getSandboxProfile('podverse'),
    worktreePath: '/tmp/podverse_feat_demo',
    gitInfo: { branch: 'feat/demo' },
    gitIdentity: { name: 'Operator Name', email: 'operator@example.com' },
    allowDomains: ['feeds.example.org'],
    withDevSecrets: false,
    githubAppPath: '',
  })

  const createCall = calls.find((call) => call.args[0] === 'create')
  assert.ok(createCall)
  assert.ok(createCall.args.includes('--template'))
  assert.ok(createCall.args.includes('agent-sandbox-aws-spot'))
  assert.ok(createCall.args.includes('repo=podverse'))
  assert.ok(createCall.args.includes('github_repo=podverse/podverse'))
  assert.ok(createCall.args.includes('branch=feat/demo'))
  assert.ok(createCall.args.includes('extra_allowed_domains=feeds.example.org'))
  assert.equal(
    createCall.args.some((arg) => /ghs_|TOKEN|SECRET/.test(arg)),
    false,
    'no token or secret value is passed on the coder create command line'
  )
  const sshCalls = calls.filter((call) => call.args[0] === 'ssh')
  assert.ok(sshCalls.length >= 4)
  assert.ok(
    sshCalls.some(
      (call) =>
        call.args.includes('/run/secrets/gh-token') === false &&
        call.options.input === undefined
    )
  )
  assert.ok(
    calls.some(
      (call) =>
        call.args.includes('org-sandbox') &&
        call.args.includes('/tmp/org-sandbox-bin/org-sandbox-run') &&
        call.args.some((arg) => String(arg).includes('git -c credential.helper'))
    ),
    'bootstrap clones the branch through the sandbox container'
  )
  assert.equal(result.state.mode, 'cloud')
  assert.equal(result.state.adapter, 'coder')
  assert.equal(result.state.slot, 0)
  assert.equal(result.state.idleWatcherPid, 222)
  assert.ok(result.summary.some((line) => /mode cloud/.test(line)))
  assert.ok(result.summary.some((line) => /auto-stop after 20m idle/.test(line)))

  const execResult = await adapter.exec(result.state, ['npm', 'test'])
  assert.equal(execResult, 0)
  const execCall = calls.filter((call) => call.args[0] === 'ssh').at(-1)
  assert.ok(execCall.args.includes('docker'))
  assert.ok(execCall.args.includes('/tmp/org-sandbox-bin/org-sandbox-run'))
  assert.ok(execCall.args.includes('npm'))

  assert.equal(await adapter.status(result.state), 'running')
  await adapter.writeFile(result.state, '/run/secrets/test-file', 'hidden-value', '0600')
  const writeCall = calls.filter((call) => call.args[0] === 'ssh').at(-1)
  assert.equal(writeCall.options.input, 'hidden-value')
  assert.equal(writeCall.args.includes('hidden-value'), false)

  await adapter.stop(result.state)
  assert.ok(calls.some((call) => call.args[0] === 'stop' && call.args.includes(result.state.workspaceName)))

  shownStatus = 'running'
  await adapter.destroy(result.state)
  assert.ok(calls.some((call) => call.args[0] === 'delete' && call.args.includes('--yes')))
})
