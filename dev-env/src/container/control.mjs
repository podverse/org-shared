import fs from 'node:fs'
import { DATA_DIR, REPO_ROOT, resolveBaseUrl, resolvePort } from '../lib/config.mjs'
import {
  dockerConnectNetwork,
  dockerContainerStatus,
  dockerCreateNetworkIfMissing,
  dockerRemoveForce,
  dockerContainerRunning,
  runDocker,
} from './docker.mjs'
import {
  BACKING_NETWORKS,
  SERVICE_CONTAINER_NAME,
  TEMP_SERVICE_CONTAINER_NAME,
  buildCorpusRunArgs,
  buildServiceRunArgs,
  resolveServiceImage,
} from './service.mjs'

export const HEALTH_WAIT_MS = 15_000

export function currentUidGid() {
  const uid = typeof process.getuid === 'function' ? process.getuid() : 1000
  const gid = typeof process.getgid === 'function' ? process.getgid() : 1000
  return { uid: uid >= 0 ? uid : 1000, gid: gid >= 0 ? gid : 1000 }
}

export function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  return DATA_DIR
}

export function ensureBackingNetworks(networks = BACKING_NETWORKS) {
  for (const network of networks) {
    dockerCreateNetworkIfMissing(network)
  }
  return networks
}

export async function isHealthy(baseUrl = resolveBaseUrl(), timeoutMs = 1000) {
  try {
    const response = await fetch(`${baseUrl}/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    })
    return response.ok
  } catch {
    return false
  }
}

export async function waitForHealth(baseUrl, { timeoutMs = HEALTH_WAIT_MS, containerName } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await isHealthy(baseUrl, 1000)) return true
    if (containerName && !dockerContainerRunning(containerName)) return false
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return false
}

export async function startService({ port = resolvePort(), temp = false } = {}) {
  ensureDataDir()
  const networks = ensureBackingNetworks()
  const image = resolveServiceImage()
  const containerName = temp ? TEMP_SERVICE_CONTAINER_NAME : SERVICE_CONTAINER_NAME
  dockerRemoveForce(containerName)
  const { uid, gid } = currentUidGid()
  const args = buildServiceRunArgs({
    containerName,
    image,
    devEnvDir: REPO_ROOT,
    dataDir: DATA_DIR,
    port,
    uid,
    gid,
    networks,
  })
  runDocker(args)
  for (const network of networks.slice(1)) {
    dockerConnectNetwork(containerName, network)
  }
  const baseUrl = resolveBaseUrl(port)
  const ready = await waitForHealth(baseUrl, { containerName })
  if (!ready) {
    const logs = runDocker(['logs', containerName], { allowFailure: true })
    dockerRemoveForce(containerName)
    const detail = `${logs.stdout || ''}${logs.stderr || ''}`.trim()
    throw new Error(
      `org-dev-env service did not become healthy at ${baseUrl}${detail ? `\n${detail}` : ''}`
    )
  }
  return { containerName, port, baseUrl, temp }
}

export function stopServiceContainer(name = SERVICE_CONTAINER_NAME) {
  dockerRemoveForce(name)
}

export function stopAllServices() {
  stopServiceContainer(TEMP_SERVICE_CONTAINER_NAME)
  stopServiceContainer(SERVICE_CONTAINER_NAME)
}

export async function getServiceStatus({ port = resolvePort() } = {}) {
  const baseUrl = resolveBaseUrl(port)
  const healthy = await isHealthy(baseUrl)
  return {
    containerName: SERVICE_CONTAINER_NAME,
    status: dockerContainerStatus(SERVICE_CONTAINER_NAME),
    running: dockerContainerRunning(SERVICE_CONTAINER_NAME),
    port,
    baseUrl,
    healthy,
  }
}

export function runCorpusGeneration({
  size = 'small',
  seed = 42,
  port = resolvePort(),
  image = resolveServiceImage(),
} = {}) {
  ensureDataDir()
  const { uid, gid } = currentUidGid()
  const args = buildCorpusRunArgs({
    image,
    devEnvDir: REPO_ROOT,
    dataDir: DATA_DIR,
    port,
    uid,
    gid,
    size,
    seed,
  })
  runDocker(args, { inherit: true })
}

export async function runWithTemporaryServer({ port = resolvePort(), command }) {
  const baseUrl = resolveBaseUrl(port)
  const alreadyServing = await isHealthy(baseUrl)
  let temp = null
  if (!alreadyServing) {
    temp = await startService({ port, temp: true })
  }
  try {
    return await command()
  } finally {
    if (temp) stopServiceContainer(temp.containerName)
  }
}
