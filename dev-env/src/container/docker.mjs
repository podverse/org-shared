import { spawnSync } from 'node:child_process'

export function runDocker(args, { allowFailure = false, inherit = false } = {}) {
  const result = spawnSync('docker', args, {
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
  })
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      throw new Error('Docker CLI is not available on the host')
    }
    throw new Error(`Could not run docker: ${result.error.message}`)
  }
  if (result.status !== 0 && !allowFailure) {
    const detail = String(result.stderr || result.stdout || '').trim()
    throw new Error(detail ? `docker ${args[0]} failed: ${detail}` : `docker ${args[0]} failed`)
  }
  return result
}

export function dockerContainerExists(container) {
  return runDocker(['inspect', container], { allowFailure: true }).status === 0
}

export function dockerContainerRunning(container) {
  const result = runDocker(['inspect', '-f', '{{.State.Running}}', container], {
    allowFailure: true,
  })
  return result.status === 0 && String(result.stdout || '').trim() === 'true'
}

export function dockerContainerStatus(container) {
  const result = runDocker(['inspect', '-f', '{{.State.Status}}', container], {
    allowFailure: true,
  })
  if (result.status !== 0) return 'missing'
  return String(result.stdout || '').trim() || 'unknown'
}

export function dockerRemoveForce(container) {
  if (!container) return
  runDocker(['rm', '-f', container], { allowFailure: true })
}

export function dockerNetworkExists(network) {
  return runDocker(['network', 'inspect', network], { allowFailure: true }).status === 0
}

export function dockerCreateNetworkIfMissing(network) {
  if (dockerNetworkExists(network)) return false
  runDocker(['network', 'create', network])
  return true
}

export function dockerConnectNetwork(container, network) {
  runDocker(['network', 'connect', network, container])
}
