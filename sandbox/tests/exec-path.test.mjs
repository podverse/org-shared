import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { SANDBOX_DEFAULT_PATH } from '../src/container-plan.mjs'
import { buildDockerExecArgs, dockerExecInteractive } from '../src/docker.mjs'

const root = path.resolve(import.meta.dirname, '../..')
const EXPECTED_PATH =
  '/tmp/org-sandbox-bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'

test('Dockerfile sets /tmp/org-sandbox-bin first on ENV PATH for every container process', () => {
  const dockerfile = fs.readFileSync(path.join(root, 'sandbox/image/Dockerfile'), 'utf8')
  assert.match(dockerfile, new RegExp(`^ENV PATH=${EXPECTED_PATH.replaceAll('/', '\\/')}$`, 'm'))
})

test('non-login docker exec prepends /tmp/org-sandbox-bin to PATH', () => {
  assert.equal(SANDBOX_DEFAULT_PATH, EXPECTED_PATH)
  assert.deepEqual(
    buildDockerExecArgs('org-sandbox-demo', ['gh', 'issue', 'view', '310'], {
      interactive: false,
    }),
    [
      'exec',
      '-e',
      `PATH=${EXPECTED_PATH}`,
      'org-sandbox-demo',
      'gh',
      'issue',
      'view',
      '310',
    ]
  )
})

test('dockerExecInteractive passes the sandbox PATH for non-login commands', () => {
  const calls = []
  const status = dockerExecInteractive('org-sandbox-demo', ['gh', '--version'], {
    interactive: false,
    spawnSyncImpl: (bin, args, options) => {
      calls.push({ bin, args, options })
      return { status: 0, stdout: '', stderr: '' }
    },
  })
  assert.equal(status, 0)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].bin, 'docker')
  assert.deepEqual(calls[0].args, [
    'exec',
    '-e',
    `PATH=${EXPECTED_PATH}`,
    'org-sandbox-demo',
    'gh',
    '--version',
  ])
  assert.equal(calls[0].options.stdio, 'inherit')
})

test('dockerExecInteractive keeps interactive flags and still sets PATH', () => {
  let capturedArgs
  dockerExecInteractive('org-sandbox-demo', ['bash'], {
    interactive: true,
    spawnSyncImpl: (_bin, args) => {
      capturedArgs = args
      return { status: 0 }
    },
  })
  assert.deepEqual(capturedArgs, [
    'exec',
    '-it',
    '-e',
    `PATH=${EXPECTED_PATH}`,
    'org-sandbox-demo',
    'bash',
  ])
})
