import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../..')

function makeFakeDocker(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-publish-'))
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  const log = path.join(temp, 'docker.log')
  const docker = path.join(temp, 'docker')
  fs.writeFileSync(
    docker,
    `#!/bin/sh\nprintf '%s\\n' "$*" >> "$DOCKER_LOG"\n`,
    { mode: 0o755 }
  )
  return { temp, log }
}

function parseDockerLog(log) {
  return fs
    .readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .map((line) => line.split(' '))
}

test('sandbox image build publishes tagged multi-arch images with buildx', (t) => {
  const { temp, log } = makeFakeDocker(t)
  const result = spawnSync('bash', ['sandbox/image/build.sh'], {
    cwd: root,
    env: {
      ...process.env,
      PATH: `${temp}:${process.env.PATH}`,
      DOCKER_LOG: log,
      IMAGE_REPO: 'ghcr.io/podverse/org-sandbox',
      PLATFORM: 'linux/amd64,linux/arm64',
      PUSH: '1',
      EXTRA_TAGS: '0.1.0-abc123456789 sha-abc123456789 latest',
    },
    encoding: 'utf8',
  })
  assert.equal(result.status, 0, result.stderr)
  const calls = parseDockerLog(log)
  assert.equal(calls.length, 1)
  const args = calls[0]
  assert.equal(args[0], 'buildx')
  assert.equal(args[1], 'build')
  assert.ok(args.includes('--push'))
  assert.ok(args.includes('linux/amd64,linux/arm64'))
  for (const tag of [
    'ghcr.io/podverse/org-sandbox:0.1.0-abc123456789',
    'ghcr.io/podverse/org-sandbox:sha-abc123456789',
    'ghcr.io/podverse/org-sandbox:latest',
  ]) {
    assert.ok(args.includes(tag), `missing tag ${tag}`)
  }
  assert.equal(fs.existsSync(path.join(root, 'sandbox/image/core-AGENTS.md')), false)
})

test('sandbox image build requires explicit tags when pushing', (t) => {
  const { temp } = makeFakeDocker(t)
  const result = spawnSync('bash', ['sandbox/image/build.sh'], {
    cwd: root,
    env: {
      ...process.env,
      PATH: `${temp}:${process.env.PATH}`,
      PUSH: '1',
      EXTRA_TAGS: '',
    },
    encoding: 'utf8',
  })
  assert.equal(result.status, 2)
  assert.match(result.stderr, /EXTRA_TAGS/)
})

test('sandbox image publish workflow builds natively per architecture and creates manifests', () => {
  const workflow = fs.readFileSync(
    path.join(root, '.github/workflows/publish-sandbox-image.yml'),
    'utf8'
  )
  assert.match(workflow, /ubuntu-24\.04-arm/)
  assert.match(workflow, /platform: linux\/amd64/)
  assert.match(workflow, /platform: linux\/arm64/)
  assert.match(workflow, /docker buildx imagetools create/)
  assert.match(workflow, /sha-\$\{short_sha\}-\$\{\{ matrix\.arch \}\}/)
  assert.doesNotMatch(workflow, /setup-qemu-action/)
})

test('egress proxy build publishes tagged multi-arch images with buildx', (t) => {
  const { temp, log } = makeFakeDocker(t)
  const result = spawnSync('bash', ['sandbox/egress-proxy/egress-proxy.sh', 'build'], {
    cwd: root,
    env: {
      ...process.env,
      PATH: `${temp}:${process.env.PATH}`,
      DOCKER_LOG: log,
      PLATFORM: 'linux/amd64,linux/arm64',
      PUSH: '1',
      EXTRA_TAGS: 'sha-abc123456789 latest',
    },
    encoding: 'utf8',
  })
  assert.equal(result.status, 0, result.stderr)
  const calls = parseDockerLog(log)
  assert.equal(calls.length, 1)
  const args = calls[0]
  assert.equal(args[0], 'buildx')
  assert.ok(args.includes('--push'))
  assert.ok(args.includes('linux/amd64,linux/arm64'))
  assert.ok(args.includes('ghcr.io/podverse/org-sandbox-egress-proxy:sha-abc123456789'))
  assert.ok(args.includes('ghcr.io/podverse/org-sandbox-egress-proxy:latest'))
})
