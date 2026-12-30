import { spawnSync } from 'node:child_process'
import { SANDBOX_DEFAULT_PATH } from './container-plan.mjs'

const BASE_ENV_KEYS = [
  'PATH',
  'HOME',
  'TMPDIR',
  'DOCKER_HOST',
  'DOCKER_CONTEXT',
  'DOCKER_CONFIG',
  'DOCKER_CERT_PATH',
  'DOCKER_TLS_VERIFY',
]

export function baseDockerEnv(sourceEnv = process.env, extraEnv = {}) {
  const env = {}
  for (const key of BASE_ENV_KEYS) {
    if (sourceEnv[key] !== undefined) env[key] = String(sourceEnv[key])
  }
  for (const [key, value] of Object.entries(extraEnv)) {
    if (value !== undefined) env[key] = String(value)
  }
  return env
}

export function dockerRunSync(
  args,
  { input, inherit = false, extraEnv = {}, spawnSyncImpl = spawnSync } = {}
) {
  return spawnSyncImpl('docker', args, {
    encoding: 'utf8',
    input,
    stdio: inherit ? 'inherit' : 'pipe',
    env: baseDockerEnv(process.env, extraEnv),
  })
}

export function runDocker(args, { input, extraEnv = {}, allowFailure = false } = {}) {
  const result = dockerRunSync(args, { input, extraEnv })
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      throw new Error('Docker CLI is not available on the host')
    }
    throw new Error(`Could not run docker: ${result.error.message}`)
  }
  if (result.status !== 0 && !allowFailure) {
    const detail = String(result.stderr || '').trim()
    throw new Error(detail ? `docker ${args[0]} failed: ${detail}` : `docker ${args[0]} failed`)
  }
  return result
}

export function dockerImageExists(image) {
  return dockerRunSync(['image', 'inspect', image]).status === 0
}

export function getImageUserIds(image) {
  const uidResult = runDocker(['run', '--rm', '--entrypoint', 'id', image, '-u'])
  const gidResult = runDocker(['run', '--rm', '--entrypoint', 'id', image, '-g'])
  const uid = Number.parseInt(String(uidResult.stdout).trim(), 10)
  const gid = Number.parseInt(String(gidResult.stdout).trim(), 10)
  if (!Number.isInteger(uid) || !Number.isInteger(gid)) {
    throw new Error(`Could not determine container user ids for image ${image}`)
  }
  return { uid, gid }
}

export function dockerNetworkExists(network) {
  return dockerRunSync(['network', 'inspect', network]).status === 0
}

export function dockerConnectNetwork(container, network) {
  runDocker(['network', 'connect', network, container])
}

export function dockerCreateNetworkIfMissing(network) {
  if (dockerNetworkExists(network)) return false
  runDocker(['network', 'create', network])
  return true
}

export function dockerVolumeExists(volume) {
  return dockerRunSync(['volume', 'inspect', volume]).status === 0
}

export function dockerVolumeCreate(volume, labels = {}) {
  if (dockerVolumeExists(volume)) return false
  const args = ['volume', 'create']
  for (const [key, value] of Object.entries(labels)) {
    args.push('--label', `${key}=${value}`)
  }
  args.push(volume)
  runDocker(args)
  return true
}

export function dockerListVolumesByLabels(filters = {}) {
  const args = ['volume', 'ls', '-q']
  for (const [key, value] of Object.entries(filters)) {
    args.push('--filter', `label=${key}${value === undefined ? '' : `=${value}`}`)
  }
  const result = runDocker(args)
  return String(result.stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

export function dockerRemoveVolume(volume) {
  return dockerRunSync(['volume', 'rm', volume]).status === 0
}

export function dockerExecDetached(container, command) {
  runDocker(['exec', '-d', '-e', `PATH=${SANDBOX_DEFAULT_PATH}`, container, ...command])
}

export function dockerContainerExists(container) {
  return dockerRunSync(['inspect', container]).status === 0
}

export function dockerContainerRunning(container) {
  const result = dockerRunSync(['inspect', '-f', '{{.State.Running}}', container])
  return result.status === 0 && String(result.stdout).trim() === 'true'
}

export function dockerContainerStatus(container) {
  const result = dockerRunSync([
    'inspect',
    '-f',
    '{{.State.Status}}',
    container,
  ])
  if (result.status !== 0) return 'missing'
  return String(result.stdout).trim() || 'unknown'
}

export function dockerRemoveForce(container) {
  if (!container) return
  dockerRunSync(['rm', '-f', container])
}

export function dockerContainerPort(container, port) {
  const result = dockerRunSync(['port', container, `${port}/tcp`])
  if (result.status !== 0) return ''
  return String(result.stdout || '').trim()
}

export function dockerReadFile(container, filePath) {
  const result = dockerRunSync(['exec', container, 'sh', '-eu', '-c', 'cat "$1"', 'sh', filePath])
  if (result.status !== 0) return null
  return String(result.stdout || '')
}

export function buildDockerExecArgs(container, command, { interactive = false } = {}) {
  const args = ['exec']
  if (interactive) args.push('-it')
  args.push('-e', `PATH=${SANDBOX_DEFAULT_PATH}`, container, ...command)
  return args
}

export function dockerExecInteractive(
  container,
  command,
  {
    interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY),
    spawnSyncImpl = spawnSync,
  } = {}
) {
  const args = buildDockerExecArgs(container, command, { interactive: Boolean(interactive) })
  const result = dockerRunSync(args, { inherit: true, spawnSyncImpl })
  if (result.error) {
    throw new Error(`Could not run docker exec: ${result.error.message}`)
  }
  if (result.signal) {
    return 1
  }
  return typeof result.status === 'number' ? result.status : 1
}

/**
 * Writes a file inside the running container over stdin so secret content never
 * appears in host or container argv.
 */
export function dockerWriteFile(container, filePath, content, mode = '0600') {
  if (!/^[0-7]{3,4}$/.test(mode)) {
    throw new Error(`Invalid file mode: ${mode}`)
  }
  const parent = filePath.replace(/\/[^/]*$/, '') || '/'
  const script =
    'umask 077; mkdir -p "$1"; tmp="$2.$$.tmp"; cat > "$tmp"; chmod "$3" "$tmp"; mv -f "$tmp" "$2"'
  runDocker(
    ['exec', '-i', container, 'sh', '-eu', '-c', script, 'sh', parent, filePath, mode],
    { input: String(content) }
  )
}

export function runSandboxScript(scriptPath, args) {
  const result = spawnSync('bash', [scriptPath, ...args], {
    encoding: 'utf8',
    env: baseDockerEnv(process.env),
  })
  if (result.error) {
    throw new Error(`Could not run ${scriptPath}: ${result.error.message}`)
  }
  if (result.status !== 0) {
    const detail = String(result.stderr || result.stdout || '').trim()
    throw new Error(detail ? detail : `${scriptPath} failed`)
  }
  return result
}
