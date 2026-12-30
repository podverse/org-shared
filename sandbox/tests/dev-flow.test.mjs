import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  DEPS_SUCCESS_SENTINEL,
  buildDepsInstallShellCommand,
  buildDevEnvBridgeCleanupCommand,
  buildDevEnvBridgeProbeCommand,
  buildDevEnvBridgeScript,
  buildDevStartShellCommand,
  buildDevStopShellCommand,
  buildNodeModulesMounts,
  buildNodeModulesSpecs,
  nodeModulesVolumeName,
  containerDepsInstallCommand,
  formatPublishedPorts,
  listNodeModulesPaths,
  listWorkspaceDirs,
  nodeModulesInstalledShellCheck,
  normalizeDevProfile,
  resolveDevEnvPort,
  resolveDevProfileCommand,
  selectPublishedPorts,
} from '../src/dev-flow.mjs'
import { getSandboxProfile } from '../src/profiles.mjs'
import { computeSlotEnv } from '../../worktree-env/src/ports.mjs'

function makeTempWorktree(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-dev-flow-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`)
}

test('dev profiles resolve repo-specific commands and reject unsupported combinations', () => {
  assert.equal(normalizeDevProfile(undefined), 'all')
  assert.equal(normalizeDevProfile('STORYBOOK'), 'storybook')
  assert.throws(() => normalizeDevProfile('bad'), /Invalid --profile/)

  assert.equal(resolveDevProfileCommand('podverse', 'all').command, 'npm run dev:all:watch')
  assert.equal(resolveDevProfileCommand('podverse', 'workers').command, 'npm run dev:workers:parsers')
  assert.equal(resolveDevProfileCommand('podverse', 'mcp').command, 'npm run dev:mcp')
  assert.equal(resolveDevProfileCommand('metaboost', 'all').command, 'npm run dev:all:watch')
  assert.equal(resolveDevProfileCommand('metaboost', 'storybook').command, 'npm run storybook')
  assert.equal(
    resolveDevProfileCommand('metaboost', 'storybook', { commandOverride: 'npm run custom' })
      .command,
    'npm run custom'
  )
  assert.throws(
    () => resolveDevProfileCommand('podverse', 'storybook'),
    /not supported for repo "podverse"/
  )
})

test('Podverse web profile includes the runtime-config sidecar and keeps process-group stop semantics', () => {
  const web = resolveDevProfileCommand('podverse', 'web')
  assert.match(web.command, /dev:web-sidecar/)
  assert.match(web.command, /dev:web:watch/)
  assert.match(web.command, /--kill-others/)
  assert.match(web.command, /runtime-config/)
  assert.match(web.command, /--retry-connrefused/)
  assert.match(web.description, /runtime-config sidecar/)

  const start = buildDevStartShellCommand({
    command: web.command,
    logPath: '/tmp/org-sandbox-dev.log',
    pidPath: '/tmp/org-sandbox-dev.pid',
  })
  assert.match(start, /command -v setsid/)
  assert.match(start, /exec setsid sh -c/)
  assert.match(start, /cd \/workspace/)

  const stop = buildDevStopShellCommand({ pidPath: '/tmp/org-sandbox-dev.pid' })
  assert.match(stop, /kill -TERM -"\$p"/)
  assert.match(stop, /kill -KILL -"\$p"/)
  assert.match(stop, /pkill -TERM -P "\$p"/)
})

test('published ports cover Podverse test-assets/MCP and MetaBoost Storybook per slot', () => {
  const podverseSlot1 = selectPublishedPorts(
    getSandboxProfile('podverse'),
    computeSlotEnv('podverse', 1)
  )
  const byKey = Object.fromEntries(podverseSlot1.map((entry) => [entry.key, entry]))
  assert.equal(byKey.api.port, 13100)
  assert.equal(byKey.api.url, 'http://localhost:13100/')
  assert.equal(byKey.mcp.port, 13120)
  assert.equal(byKey.mcp.url, 'http://localhost:13120/mcp')
  assert.equal(byKey.testAssets.port, 13160)
  assert.equal(byKey.webSidecar.url, 'http://localhost:13101/runtime-config')
  assert.equal(byKey.managementWeb.port, 13112)
  assert.equal(byKey.e2eMobileApi.port, 13150)
  assert.equal(byKey.vitestApi.port, 13170)

  const gas = [
    'DB_PORT',
    'KEYVALDB_PORT',
    'MESSAGE_QUEUE_PORT',
    'DIRECTORY_FILTER_PORT',
    'MAILER_PORT',
    'MAILPIT_HTTP_PORT',
  ]
  for (const entry of podverseSlot1) {
    assert.equal(gas.includes(entry.envKey), false, `backing key published: ${entry.envKey}`)
  }

  const metaboostSlot2 = selectPublishedPorts(
    getSandboxProfile('metaboost'),
    computeSlotEnv('metaboost', 2)
  )
  const mbByKey = Object.fromEntries(metaboostSlot2.map((entry) => [entry.key, entry]))
  assert.equal(mbByKey.storybook.port, 14280)
  assert.equal(mbByKey.storybook.url, 'http://localhost:14280/')
  assert.equal(mbByKey.api.port, 14200)
  assert.equal(mbByKey.managementWeb.port, 14212)
  assert.equal(mbByKey.webSidecar.url, 'http://localhost:14201/runtime-config')

  const text = formatPublishedPorts(podverseSlot1)
  assert.match(text, /http:\/\/localhost:13100\//)
  assert.match(text, /MCP HTTP/)
})

test('workspace node_modules paths include root, workspaces, nested workspaces, and mobile', (t) => {
  const worktree = makeTempWorktree(t)
  writeJson(path.join(worktree, 'package.json'), {
    name: 'demo',
    workspaces: ['packages/*', 'extensions/*', 'apps/*', 'apps/web/sidecar', 'tools/*/*'],
  })
  for (const dir of [
    'packages/helpers',
    'extensions/prometheus',
    'apps/web',
    'apps/web/sidecar',
    'apps/mobile',
    'tools/qa',
    'tools/qa/lens',
  ]) {
    writeJson(path.join(worktree, dir, 'package.json'), { name: dir })
  }
  fs.mkdirSync(path.join(worktree, 'packages/empty'), { recursive: true })

  assert.deepEqual(listWorkspaceDirs(worktree), [
    'apps/mobile',
    'apps/web',
    'apps/web/sidecar',
    'extensions/prometheus',
    'packages/helpers',
    'tools/qa/lens',
  ])
  assert.deepEqual(listNodeModulesPaths(worktree), [
    'node_modules',
    'apps/mobile/node_modules',
    'apps/web/node_modules',
    'apps/web/sidecar/node_modules',
    'extensions/prometheus/node_modules',
    'packages/helpers/node_modules',
    'tools/qa/lens/node_modules',
  ])

  const specs = buildNodeModulesSpecs({ repo: 'podverse', worktreePath: worktree })
  assert.equal(specs.length, 7)
  assert.equal(specs[0].relativePath, 'node_modules')
  assert.equal(specs[0].targetPath, '/workspace/node_modules')
  assert.equal(specs[0].labels['org.podverse.sandbox.node_modules'], '1')
  assert.equal(specs[0].labels['org.podverse.sandbox.worktree'], worktree)
  assert.equal(specs[0].labels['org.podverse.sandbox.node_modules.path'], 'node_modules')
  assert.notEqual(specs[0].volumeName, specs[1].volumeName)
  assert.match(specs[0].volumeName, /^org-sandbox-node-modules-podverse-/)
  assert.equal(
    specs[0].volumeName,
    nodeModulesVolumeName({
      repo: 'podverse',
      worktreePath: worktree,
      relativeNodeModulesPath: 'node_modules',
    })
  )
  assert.deepEqual(buildNodeModulesMounts(specs).slice(0, 2), [
    {
      type: 'volume',
      source: specs[0].volumeName,
      target: '/workspace/node_modules',
      readonly: false,
    },
    {
      type: 'volume',
      source: specs[1].volumeName,
      target: '/workspace/apps/mobile/node_modules',
      readonly: false,
    },
  ])
})

test('deps install command prefers lockfile-strict deps-init and avoids clean on mountpoints', (t) => {
  const plain = makeTempWorktree(t)
  writeJson(path.join(plain, 'package.json'), { name: 'plain' })
  assert.equal(containerDepsInstallCommand({ worktreePath: plain }), 'npm ci')
  const plainCheck = nodeModulesInstalledShellCheck({ worktreePath: plain })
  assert.equal(plainCheck.includes('apps/mobile'), false)
  assert.match(plainCheck, new RegExp(DEPS_SUCCESS_SENTINEL.replaceAll('.', '\\.')))

  fs.mkdirSync(path.join(plain, 'scripts/dev'), { recursive: true })
  fs.writeFileSync(path.join(plain, 'scripts/dev/deps-init.sh'), '#!/usr/bin/env bash\n')
  writeJson(path.join(plain, 'apps/mobile/package.json'), { name: 'mobile' })
  fs.writeFileSync(path.join(plain, 'apps/mobile/package-lock.json'), '{}\n')
  assert.equal(
    containerDepsInstallCommand({ worktreePath: plain }),
    'bash scripts/dev/deps-init.sh --ci --skip-clean'
  )
  assert.match(nodeModulesInstalledShellCheck({ worktreePath: plain }), /apps\/mobile\/package-lock\.json/)
})

test('deps success sentinel is cleared before install and written only after exit 0', (t) => {
  const worktree = makeTempWorktree(t)
  writeJson(path.join(worktree, 'package.json'), { name: 'plain' })
  const lockfile = path.join(worktree, 'package-lock.json')
  fs.writeFileSync(lockfile, '{}\n')
  fs.mkdirSync(path.join(worktree, 'scripts/dev'), { recursive: true })
  fs.writeFileSync(
    path.join(worktree, 'scripts/dev/deps-init.sh'),
    [
      '#!/usr/bin/env bash',
      'set -eu',
      'mkdir -p node_modules',
      'date > node_modules/.package-lock.json',
      'if [ "${FAKE_INSTALL_FAIL:-0}" = "1" ]; then exit 7; fi',
    ].join('\n')
  )
  const sentinelPath = path.join(worktree, DEPS_SUCCESS_SENTINEL)
  fs.mkdirSync(path.dirname(sentinelPath), { recursive: true })
  fs.writeFileSync(sentinelPath, 'stale\n')
  const command = buildDepsInstallShellCommand({
    worktreePath: worktree,
    workspacePath: worktree,
  })

  const failed = spawnSync('sh', ['-lc', command], {
    encoding: 'utf8',
    env: { ...process.env, FAKE_INSTALL_FAIL: '1' },
  })
  assert.equal(failed.status, 7)
  assert.equal(fs.existsSync(sentinelPath), false)
  assert.equal(fs.existsSync(path.join(worktree, 'node_modules/.package-lock.json')), true)

  const succeeded = spawnSync('sh', ['-lc', command], {
    encoding: 'utf8',
    env: { ...process.env, FAKE_INSTALL_FAIL: '0' },
  })
  assert.equal(succeeded.status, 0)
  assert.equal(fs.existsSync(sentinelPath), true)
  assert.equal(fs.readFileSync(sentinelPath, 'utf8').trim(), 'installed')

  const checkCommand = nodeModulesInstalledShellCheck({ worktreePath: worktree })
  const check = spawnSync('sh', ['-lc', checkCommand], { cwd: worktree, encoding: 'utf8' })
  assert.equal(check.status, 0)
  const future = new Date(Date.now() + 5000)
  fs.utimesSync(lockfile, future, future)
  const staleCheck = spawnSync('sh', ['-lc', checkCommand], {
    cwd: worktree,
    encoding: 'utf8',
  })
  assert.notEqual(staleCheck.status, 0)
})

test('dev-env bridge script and port resolution are explicit and bounded', () => {
  const script = buildDevEnvBridgeScript()
  assert.match(script, /process\.argv\[2\]/)
  assert.match(script, /socket|net\.createServer/)
  assert.match(script, /127\.0\.0\.1/)
  assert.match(script, /targetHost/)

  assert.equal(resolveDevEnvPort({}), 4300)
  assert.equal(resolveDevEnvPort({ DEV_ENV_PORT: '4310' }), 4310)
  assert.throws(() => resolveDevEnvPort({ DEV_ENV_PORT: '80' }), /DEV_ENV_PORT/)
  assert.throws(() => resolveDevEnvPort({ DEV_ENV_PORT: 'abc' }), /DEV_ENV_PORT/)
})

function getFreeLoopbackPort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

function waitForChildOutput(child, pattern, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => {
      cleanup()
      reject(new Error(`Timed out waiting for child output; saw: ${output}`))
    }, timeoutMs)
    const cleanup = () => {
      clearTimeout(timer)
      child.stdout.off('data', onData)
      child.off('exit', onExit)
      child.off('error', onError)
    }
    const onData = (chunk) => {
      output += chunk.toString()
      if (pattern.test(output)) {
        cleanup()
        resolve(output)
      }
    }
    const onExit = (code, signal) => {
      cleanup()
      reject(new Error(`Child exited before output (code=${code}, signal=${signal}): ${output}`))
    }
    const onError = (error) => {
      cleanup()
      reject(error)
    }
    child.stdout.on('data', onData)
    child.once('exit', onExit)
    child.once('error', onError)
  })
}

function waitForChildExit(child, timeoutMs = 5000) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Timed out waiting for bridge process to exit'))
    }, timeoutMs)
    child.once('exit', () => {
      clearTimeout(timer)
      resolve()
    })
  })
}

test('dev-env bridge probe and cleanup commands cannot match their own shell', () => {
  const probe = buildDevEnvBridgeProbeCommand({ port: 4300 })
  const cleanup = buildDevEnvBridgeCleanupCommand()
  assert.match(probe, /\[d\]ev-env-bridge\\\.mjs 4300 /)
  assert.match(cleanup, /\[d\]ev-env-bridge\\\.mjs/)
  assert.equal(probe.includes('dev-env-bridge.mjs'), false)
  assert.equal(cleanup.includes('dev-env-bridge.mjs'), false)
  assert.throws(() => buildDevEnvBridgeProbeCommand({ port: 0 }), /Invalid dev-env bridge port/)
  assert.throws(
    () => buildDevEnvBridgeProbeCommand({ port: 70000 }),
    /Invalid dev-env bridge port/
  )
})

test('dev-env bridge probes, proxies, leaves unrelated ports alone, and cleans up safely', async (t) => {
  const dir = makeTempWorktree(t)
  const scriptPath = path.join(dir, 'dev-env-bridge.mjs')
  fs.writeFileSync(scriptPath, buildDevEnvBridgeScript(), { mode: 0o700 })

  const upstream = net.createServer((socket) => socket.end('org-dev-env-ok'))
  await new Promise((resolve, reject) => {
    upstream.once('error', reject)
    upstream.listen(0, '127.0.0.1', resolve)
  })
  t.after(() => upstream.close())
  const upstreamPort = upstream.address().port

  const bridgePort = await getFreeLoopbackPort()
  const otherPort = await getFreeLoopbackPort()
  const probeCommand = buildDevEnvBridgeProbeCommand({ port: bridgePort })
  const probeOtherCommand = buildDevEnvBridgeProbeCommand({ port: otherPort })
  const cleanupCommand = buildDevEnvBridgeCleanupCommand()

  const probeBefore = spawnSync('sh', ['-eu', '-c', probeCommand], { encoding: 'utf8' })
  assert.notEqual(probeBefore.status, 0, 'probe must not match its own sh -c command line')
  const cleanupBefore = spawnSync('sh', ['-eu', '-c', cleanupCommand], { encoding: 'utf8' })
  assert.equal(cleanupBefore.status, 0, 'cleanup must not signal its own shell')

  const child = spawn(
    'node',
    [scriptPath, String(bridgePort), '127.0.0.1', String(upstreamPort)],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  )
  t.after(() => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  })
  await waitForChildOutput(child, /dev-env bridge 127\.0\.0\.1:/)

  const probeRunning = spawnSync('sh', ['-eu', '-c', probeCommand], { encoding: 'utf8' })
  assert.equal(probeRunning.status, 0, probeRunning.stderr)
  const probeOther = spawnSync('sh', ['-eu', '-c', probeOtherCommand], { encoding: 'utf8' })
  assert.notEqual(probeOther.status, 0, 'probe must be specific to the configured port')

  const response = await new Promise((resolve, reject) => {
    const client = net.connect({ host: '127.0.0.1', port: bridgePort })
    let data = ''
    client.setEncoding('utf8')
    client.setTimeout(5000, () => client.destroy(new Error('bridge client timed out')))
    client.on('data', (chunk) => {
      data += chunk
    })
    client.on('end', () => resolve(data))
    client.on('error', reject)
  })
  assert.equal(response, 'org-dev-env-ok')

  const cleanupRunning = spawnSync('sh', ['-eu', '-c', cleanupCommand], { encoding: 'utf8' })
  assert.equal(cleanupRunning.status, 0, cleanupRunning.stderr)
  await waitForChildExit(child)
  const probeAfter = spawnSync('sh', ['-eu', '-c', probeCommand], { encoding: 'utf8' })
  assert.notEqual(probeAfter.status, 0, 'probe should fail after cleanup')
})
