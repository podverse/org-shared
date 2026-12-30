export const SERVICE_CONTAINER_NAME = 'org-dev-env'
export const TEMP_SERVICE_CONTAINER_NAME = 'org-dev-env-seed'
export const BACKING_NETWORKS = ['podverse_local_network', 'metaboost_local_network']
export const DEFAULT_SERVICE_IMAGE = 'org-sandbox:local'

export function resolveServiceImage(env = process.env) {
  const value = String(env.ORG_SANDBOX_IMAGE || '').trim()
  return value || DEFAULT_SERVICE_IMAGE
}

function mountArg(source, target, { readonly = false } = {}) {
  const parts = ['type=bind', `source=${source}`, `target=${target}`]
  if (readonly) parts.push('readonly')
  return parts.join(',')
}

export function buildServiceRunArgs({
  containerName = SERVICE_CONTAINER_NAME,
  image = DEFAULT_SERVICE_IMAGE,
  devEnvDir,
  dataDir,
  port,
  uid = 1000,
  gid = 1000,
  networks = BACKING_NETWORKS,
}) {
  if (!devEnvDir) throw new Error('devEnvDir is required')
  if (!dataDir) throw new Error('dataDir is required')
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`Invalid dev-env port: ${port}`)
  }
  const args = [
    'run',
    '-d',
    '--name',
    containerName,
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges:true',
    '--read-only',
    '--user',
    `${uid}:${gid}`,
    '--memory=256m',
    '--pids-limit=128',
    '--tmpfs',
    '/tmp:rw,nosuid,nodev,exec,size=64m',
    '--workdir',
    '/app',
    '--entrypoint',
    'node',
    '--mount',
    mountArg(devEnvDir, '/app', { readonly: true }),
    '--mount',
    mountArg(dataDir, '/app/.data'),
    '--publish',
    `127.0.0.1:${port}:${port}`,
    '-e',
    'HOME=/tmp',
    '-e',
    `DEV_ENV_PORT=${port}`,
    '-e',
    'DEV_ENV_CORPUS_DIR=/app/.data/corpus',
    '--label',
    'org.podverse.dev-env=1',
    '--label',
    `org.podverse.dev-env.port=${port}`,
  ]
  if (networks.length > 0) {
    args.push('--network', networks[0])
  }
  args.push(image, 'src/server/serve.mjs')
  return args
}

export function buildCorpusRunArgs({
  image = DEFAULT_SERVICE_IMAGE,
  devEnvDir,
  dataDir,
  port,
  uid = 1000,
  gid = 1000,
  size = 'small',
  seed = 42,
}) {
  if (!devEnvDir) throw new Error('devEnvDir is required')
  if (!dataDir) throw new Error('dataDir is required')
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`Invalid dev-env port: ${port}`)
  }
  return [
    'run',
    '--rm',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges:true',
    '--read-only',
    '--user',
    `${uid}:${gid}`,
    '--tmpfs',
    '/tmp:rw,nosuid,nodev,exec,size=64m',
    '--workdir',
    '/app',
    '--entrypoint',
    'node',
    '--mount',
    mountArg(devEnvDir, '/app', { readonly: true }),
    '--mount',
    mountArg(dataDir, '/app/.data'),
    '-e',
    'HOME=/tmp',
    '-e',
    `DEV_ENV_PORT=${port}`,
    '-e',
    'DEV_ENV_CORPUS_DIR=/app/.data/corpus',
    '--label',
    'org.podverse.dev-env.corpus=1',
    image,
    'src/corpus/generate.mjs',
    '--size',
    String(size),
    '--seed',
    String(seed),
  ]
}
