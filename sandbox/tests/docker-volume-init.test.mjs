import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  buildVolumeOwnershipInitArgs,
  dockerEnsureVolumeOwnership,
} from '../src/docker.mjs'

test('volume ownership init mounts only target volumes in a hardened one-shot helper', () => {
  const args = buildVolumeOwnershipInitArgs({
    image: 'org-sandbox:local',
    uid: 501,
    gid: 1000,
    volumes: [
      'org-sandbox-node-modules-podverse-root',
      'org-sandbox-node-modules-podverse-mobile',
      'org-sandbox-node-modules-podverse-root',
    ],
  })

  assert.equal(args[0], 'run')
  assert.equal(args[1], '--rm')
  for (const expected of [
    '--network',
    'none',
    '--read-only',
    '--cap-drop=ALL',
    '--cap-add=CHOWN',
    '--cap-add=DAC_OVERRIDE',
    '--cap-add=FOWNER',
    '--security-opt=no-new-privileges:true',
    '--user',
    '0:0',
    '--entrypoint',
    'sh',
  ]) {
    assert.ok(
      args.some((arg, index) => arg === expected && (expected !== 'sh' || args[index - 1] === '--entrypoint')),
      expected
    )
  }

  const mountArgs = []
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--mount') mountArgs.push(args[i + 1])
  }
  assert.deepEqual(mountArgs, [
    'type=volume,source=org-sandbox-node-modules-podverse-root,target=/volumes/0',
    'type=volume,source=org-sandbox-node-modules-podverse-mobile,target=/volumes/1',
  ])
  assert.equal(args.some((arg) => arg.startsWith('type=bind')), false)
  assert.equal(args.some((arg) => arg.includes('docker.sock')), false)
  assert.ok(args.includes('org-sandbox:local'))

  const scriptIndex = args.indexOf('-c')
  assert.ok(scriptIndex > 0)
  const script = args[scriptIndex + 1]
  assert.match(script, /stat -c "%u:%g"/)
  assert.match(script, /chown -R "\$\{target_uid\}:\$\{target_gid\}" "\$path"/)
  assert.match(script, /chmod -R u\+rwX "\$path"/)
  assert.deepEqual(args.slice(scriptIndex + 2), [
    'sh',
    '501',
    '1000',
    '/volumes/0',
    '/volumes/1',
  ])
})

test('volume ownership init validates image, ids, and volume names', () => {
  assert.throws(
    () => buildVolumeOwnershipInitArgs({ image: '', uid: 501, gid: 1000, volumes: ['vol'] }),
    /image is required/
  )
  assert.throws(
    () => buildVolumeOwnershipInitArgs({ image: 'img', uid: -1, gid: 1000, volumes: ['vol'] }),
    /Invalid volume ownership uid/
  )
  assert.throws(
    () => buildVolumeOwnershipInitArgs({ image: 'img', uid: 501, gid: 1.5, volumes: ['vol'] }),
    /Invalid volume ownership gid/
  )
  assert.throws(
    () => buildVolumeOwnershipInitArgs({ image: 'img', uid: 501, gid: 1000, volumes: [] }),
    /At least one volume/
  )
  assert.throws(
    () =>
      buildVolumeOwnershipInitArgs({
        image: 'img',
        uid: 501,
        gid: 1000,
        volumes: ['bad,volume'],
      }),
    /Invalid volume name/
  )
})

test('volume ownership init script is idempotent for already-owned directories', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-volume-init-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const args = buildVolumeOwnershipInitArgs({
    image: 'org-sandbox:local',
    uid: process.getuid(),
    gid: process.getgid(),
    volumes: ['vol'],
  })
  const scriptIndex = args.indexOf('-c')
  const script = args[scriptIndex + 1]
  const result = spawnSync('sh', ['-eu', '-c', script, 'sh', String(process.getuid()), String(process.getgid()), dir], {
    encoding: 'utf8',
  })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(fs.statSync(dir).uid, process.getuid())
  assert.equal(fs.statSync(dir).gid, process.getgid())
})

test('dockerEnsureVolumeOwnership runs the helper through Docker and reports failures', () => {
  const calls = []
  assert.equal(
    dockerEnsureVolumeOwnership({
      image: 'org-sandbox:local',
      uid: 501,
      gid: 1000,
      volumes: ['vol-a'],
      spawnSyncImpl: (bin, args, options) => {
        calls.push({ bin, args, options })
        return { status: 0, stdout: '', stderr: '' }
      },
    }),
    true
  )
  assert.equal(calls.length, 1)
  assert.equal(calls[0].bin, 'docker')
  assert.equal(calls[0].args[0], 'run')
  assert.equal(calls[0].options.encoding, 'utf8')

  assert.throws(
    () =>
      dockerEnsureVolumeOwnership({
        image: 'org-sandbox:local',
        uid: 501,
        gid: 1000,
        volumes: ['vol-a'],
        spawnSyncImpl: () => ({
          status: 1,
          stdout: '',
          stderr: 'permission denied\n',
        }),
      }),
    /docker run failed: permission denied/
  )
})
