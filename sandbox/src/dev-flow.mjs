import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { getRepoProfile } from '../../worktree-env/src/config.mjs'

export const DEV_PROFILES = ['all', 'main', 'management', 'workers', 'web', 'storybook', 'mcp']

export const DEFAULT_DEV_ENV_PORT = 4300
export const DEFAULT_DEV_ENV_HOST = 'org-dev-env'
export const DEFAULT_DEV_ENV_BRIDGE_SCRIPT_PATH =
  '/tmp/org-sandbox-bin/dev-env-bridge.mjs'

const DEV_PROFILE_COMMANDS = {
  podverse: {
    all: {
      command: 'npm run dev:all:watch',
      description: 'Full Podverse watch stack (packages, workers, API, web, management, sidecars, test-assets, MCP)',
    },
    main: {
      command: 'npm run dev:main:all',
      description: 'Main Podverse stack (packages, workers, API, web, sidecar, test-assets, MCP)',
    },
    management: {
      command: 'npm run dev:management:all',
      description: 'Management Podverse stack (packages, management API/web, sidecar, test-assets)',
    },
    workers: {
      command: 'npm run dev:workers:parsers',
      description: 'Podverse worker parser consumers',
    },
    web: {
      command: `./node_modules/.bin/concurrently --kill-others --names web-sc,web --prefix-colors cyan,green "npm run dev:web-sidecar" "sh -c 'curl -fsS --max-time 2 --retry 60 --retry-connrefused --retry-delay 1 http://127.0.0.1:\${WEB_SIDECAR_PORT:-3001}/runtime-config >/dev/null 2>&1 || { echo web runtime-config sidecar failed to start >&2; exit 1; }; exec npm run dev:web:watch'"`,
      description:
        'Podverse test-assets + web runtime-config sidecar + web watch stack',
    },
    mcp: {
      command: 'npm run dev:mcp',
      description: 'Podverse MCP HTTP/stdio server',
    },
  },
  metaboost: {
    all: {
      command: 'npm run dev:all:watch',
      description: 'Full MetaBoost watch stack (packages, ORM, API, management, web, sidecars, Storybook)',
    },
    main: {
      command: 'npm run dev:all',
      description: 'Narrower MetaBoost stack (API, web, sidecars, Storybook)',
    },
    storybook: {
      command: 'npm run storybook',
      description: 'MetaBoost packages/ui Storybook on the slot-isolated port',
    },
    web: {
      command: 'npm run dev:web',
      description: 'MetaBoost web dev server',
    },
  },
}

const SLOT_PORT_ENV_BY_PROP = {
  api: 'API_PORT',
  webSidecar: 'WEB_SIDECAR_PORT',
  web: 'WEB_PORT',
  managementApi: 'MANAGEMENT_API_PORT',
  managementWebSidecar: 'MANAGEMENT_WEB_SIDECAR_PORT',
  managementWeb: 'MANAGEMENT_WEB_PORT',
  mcp: 'MCP_HTTP_PORT',
  testAssets: 'TEST_ASSETS_PORT',
  e2eWebApi: 'E2E_WEB_API_PORT',
  e2eWebSidecar: 'E2E_WEB_SIDECAR_PORT',
  e2eWeb: 'E2E_WEB_PORT',
  e2eWebRegistry: 'E2E_WEB_REGISTRY_PORT',
  e2eManagementApi: 'E2E_MANAGEMENT_API_PORT',
  e2eManagementSidecar: 'E2E_MANAGEMENT_SIDECAR_PORT',
  e2eManagementWeb: 'E2E_MANAGEMENT_WEB_PORT',
  e2eManagementRegistry: 'E2E_MANAGEMENT_REGISTRY_PORT',
  e2eMobileApi: 'E2E_MOBILE_API_PORT',
  vitestApi: 'VITEST_API_PORT',
  vitestManagementApi: 'VITEST_MANAGEMENT_API_PORT',
  storybook: 'STORYBOOK_PORT',
}

const SLOT_PORT_LABELS = {
  api: { label: 'API', path: '/' },
  webSidecar: { label: 'Web runtime-config sidecar', path: '/runtime-config' },
  web: { label: 'Web', path: '/' },
  managementApi: { label: 'Management API', path: '/' },
  managementWebSidecar: {
    label: 'Management web runtime-config sidecar',
    path: '/runtime-config',
  },
  managementWeb: { label: 'Management Web', path: '/' },
  mcp: { label: 'MCP HTTP', path: '/mcp' },
  testAssets: { label: 'Test assets', path: '/' },
  e2eWebApi: { label: 'Web E2E API', path: '/' },
  e2eWebSidecar: { label: 'Web E2E sidecar', path: '/runtime-config' },
  e2eWeb: { label: 'Web E2E', path: '/' },
  e2eWebRegistry: { label: 'Web E2E registry', path: '/' },
  e2eManagementApi: { label: 'Management E2E API', path: '/' },
  e2eManagementSidecar: { label: 'Management E2E sidecar', path: '/runtime-config' },
  e2eManagementWeb: { label: 'Management E2E Web', path: '/' },
  e2eManagementRegistry: { label: 'Management E2E registry', path: '/' },
  e2eMobileApi: { label: 'Mobile E2E API', path: '/' },
  vitestApi: { label: 'Vitest API', path: '/' },
  vitestManagementApi: { label: 'Vitest management API', path: '/' },
  storybook: { label: 'Storybook', path: '/' },
}

export function normalizeDevProfile(raw) {
  const profile = String(raw || 'all').trim().toLowerCase()
  if (!DEV_PROFILES.includes(profile)) {
    throw new Error(
      `Invalid --profile value: ${raw}. Expected one of: ${DEV_PROFILES.join(', ')}`
    )
  }
  return profile
}

export function devProfilesForRepo(repo) {
  const profiles = DEV_PROFILE_COMMANDS[String(repo || '').toLowerCase()] || {}
  return Object.keys(profiles)
}

export function resolveDevProfileCommand(repo, profileName, { commandOverride } = {}) {
  const repoName = String(repo || '').toLowerCase()
  const profile = normalizeDevProfile(profileName)
  const override = commandOverride ? String(commandOverride).trim() : ''
  const entry = DEV_PROFILE_COMMANDS[repoName]?.[profile]
  if (!entry && !override) {
    const supported = devProfilesForRepo(repoName)
    const supportText = supported.length > 0 ? supported.join(', ') : 'none'
    throw new Error(
      `Dev profile "${profile}" is not supported for repo "${repoName}" (supported: ${supportText}); pass --command <cmd> to override`
    )
  }
  return {
    profile,
    command: override || entry.command,
    description: override ? 'Custom dev command' : entry.description,
  }
}

export function getSlotPortEnvMap(profile) {
  const repoProfile = getRepoProfile(profile.repo)
  const slot0Ports = repoProfile.slot0Ports || {}
  const entries = []
  for (const [prop, envKey] of Object.entries(SLOT_PORT_ENV_BY_PROP)) {
    if (slot0Ports[prop] === undefined) continue
    entries.push({ prop, envKey, legacyPort: Number(slot0Ports[prop]) })
  }
  return entries
}

export function selectPublishedPorts(profile, slotEnv = {}) {
  const ports = []
  for (const entry of getSlotPortEnvMap(profile)) {
    const rawPort = slotEnv[entry.envKey]
    if (rawPort === undefined || rawPort === null || rawPort === '') continue
    const port = Number(rawPort)
    if (!Number.isInteger(port) || port <= 0 || port > 65535) continue
    const meta = SLOT_PORT_LABELS[entry.prop] || { label: entry.prop, path: '/' }
    ports.push({
      key: entry.prop,
      envKey: entry.envKey,
      label: meta.label,
      port,
      targetPort: port,
      url: `http://localhost:${port}${meta.path}`,
    })
  }
  return ports
}

export function formatPublishedPorts(ports, { json = false } = {}) {
  if (json) return `${JSON.stringify({ ports }, null, 2)}\n`
  if (!ports || ports.length === 0) return 'No published dev ports.\n'
  const lines = ['Host-browser URLs (published on 127.0.0.1):']
  for (const port of ports) {
    lines.push(`  ${port.label.padEnd(38)} ${port.url}`)
  }
  return `${lines.join('\n')}\n`
}

function isDirectory(filePath) {
  try {
    return fs.statSync(filePath).isDirectory()
  } catch {
    return false
  }
}

function isFile(filePath) {
  try {
    return fs.statSync(filePath).isFile()
  } catch {
    return false
  }
}

function expandWorkspacePattern(root, pattern) {
  const parts = String(pattern)
    .replaceAll('\\', '/')
    .split('/')
    .filter((part) => part && part !== '.')
  let rels = ['']
  for (const part of parts) {
    const next = []
    for (const rel of rels) {
      if (part === '*') {
        const abs = path.join(root, rel)
        if (!isDirectory(abs)) continue
        for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue
          if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
          next.push(path.posix.join(rel, entry.name))
        }
      } else {
        const candidate = path.posix.join(rel, part)
        if (isDirectory(path.join(root, candidate))) next.push(candidate)
      }
    }
    rels = next
  }
  return rels.filter((rel) => rel && isFile(path.join(root, rel, 'package.json')))
}

export function listWorkspaceDirs(worktreePath) {
  const packageJsonPath = path.join(worktreePath, 'package.json')
  if (!isFile(packageJsonPath)) return []
  let packageJson
  try {
    packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'))
  } catch {
    return []
  }
  const rawWorkspaces = Array.isArray(packageJson.workspaces)
    ? packageJson.workspaces
    : Array.isArray(packageJson.workspaces?.packages)
      ? packageJson.workspaces.packages
      : []
  const dirs = new Set()
  for (const pattern of rawWorkspaces) {
    for (const rel of expandWorkspacePattern(worktreePath, pattern)) {
      dirs.add(rel)
    }
  }
  if (
    isFile(path.join(worktreePath, 'apps/mobile/package.json')) &&
    !dirs.has('apps/mobile')
  ) {
    // Podverse apps/mobile is a standalone npm tree outside root workspaces.
    dirs.add('apps/mobile')
  }
  return [...dirs].sort()
}

export function listNodeModulesPaths(worktreePath) {
  const paths = ['node_modules']
  for (const workspaceDir of listWorkspaceDirs(worktreePath)) {
    paths.push(`${workspaceDir}/node_modules`)
  }
  return [...new Set(paths)]
}

function shortHash(value, length = 10) {
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, length)
}

function safeSlug(value) {
  const slug = String(value)
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'root'
}

export function worktreeVolumeHash(worktreePath) {
  return shortHash(path.resolve(worktreePath))
}

export function nodeModulesVolumeName({ repo, worktreePath, relativeNodeModulesPath }) {
  const safeRepo = safeSlug(String(repo).toLowerCase())
  const worktreeHash = worktreeVolumeHash(worktreePath)
  const rel = String(relativeNodeModulesPath)
  const base = rel === 'node_modules' ? 'root' : safeSlug(rel.replace(/\/node_modules$/, ''))
  const pathHash = shortHash(rel, 8)
  return `org-sandbox-node-modules-${safeRepo}-${worktreeHash}-${base}-${pathHash}`
}

export function buildNodeModulesSpecs({ repo, worktreePath }) {
  const canonical = path.resolve(worktreePath)
  return listNodeModulesPaths(canonical).map((relativePath) => ({
    relativePath,
    targetPath: `/workspace/${relativePath}`,
    hostPath: path.join(canonical, relativePath),
    volumeName: nodeModulesVolumeName({
      repo,
      worktreePath: canonical,
      relativeNodeModulesPath: relativePath,
    }),
    labels: {
      'org.podverse.sandbox.node_modules': '1',
      'org.podverse.sandbox.repo': String(repo).toLowerCase(),
      'org.podverse.sandbox.worktree': canonical,
      'org.podverse.sandbox.node_modules.path': relativePath,
    },
  }))
}

export function buildNodeModulesMounts(specs) {
  return specs.map((spec) => ({
    type: 'volume',
    source: spec.volumeName,
    target: spec.targetPath,
    readonly: false,
  }))
}

export const DEPS_SUCCESS_SENTINEL = 'node_modules/.org-sandbox-deps-installed'

export function containerDepsInstallCommand({ worktreePath }) {
  const depsInit = path.join(worktreePath, 'scripts/dev/deps-init.sh')
  if (isFile(depsInit)) {
    return 'bash scripts/dev/deps-init.sh --ci --skip-clean'
  }
  return 'npm ci'
}

export function buildDepsInstallShellCommand({ worktreePath, workspacePath = '/workspace' }) {
  const installCommand = containerDepsInstallCommand({ worktreePath })
  const sentinel = `${workspacePath}/${DEPS_SUCCESS_SENTINEL}`
  return [
    'set -e',
    `cd ${shellQuote(workspacePath)}`,
    `rm -f -- ${shellQuote(sentinel)}`,
    installCommand,
    `printf '%s\\n' installed > ${shellQuote(sentinel)}`,
  ].join('\n')
}

export function depsMarkerPaths({ worktreePath }) {
  const markers = ['package-lock.json']
  if (isFile(path.join(worktreePath, 'apps/mobile/package-lock.json'))) {
    markers.push('apps/mobile/package-lock.json')
  }
  return markers
}

export function nodeModulesInstalledShellCheck({ worktreePath }) {
  const checks = [
    'test -f package.json',
    `test -s ${DEPS_SUCCESS_SENTINEL}`,
    'test -f node_modules/.package-lock.json',
    'test ! package-lock.json -nt node_modules/.package-lock.json',
    `test ! package-lock.json -nt ${DEPS_SUCCESS_SENTINEL}`,
  ]
  if (isFile(path.join(worktreePath, 'apps/mobile/package-lock.json'))) {
    checks.push('test -f apps/mobile/node_modules/.package-lock.json')
    checks.push(
      'test ! apps/mobile/package-lock.json -nt apps/mobile/node_modules/.package-lock.json'
    )
    checks.push(
      `test ! apps/mobile/package-lock.json -nt ${DEPS_SUCCESS_SENTINEL}`
    )
  }
  return checks.join(' && ')
}

export function resolveDevEnvPort(env = process.env) {
  const raw = env.DEV_ENV_PORT
  if (raw === undefined || String(raw).trim() === '') return DEFAULT_DEV_ENV_PORT
  const port = Number.parseInt(String(raw), 10)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`DEV_ENV_PORT must be a port number between 1024 and 65535 (got ${raw})`)
  }
  return port
}

export function resolveDevEnvHost(env = process.env) {
  const raw = String(env.ORG_SANDBOX_DEV_ENV_HOST || '').trim()
  return raw || DEFAULT_DEV_ENV_HOST
}

export function buildDevEnvBridgeProbeCommand({ port }) {
  const parsedPort = Number(port)
  if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
    throw new Error(`Invalid dev-env bridge port: ${port}`)
  }
  // Bracket the first character so the shell command line itself cannot match
  // the pgrep pattern when running under `sh -c`.
  return `pgrep -f '[d]ev-env-bridge\\.mjs ${parsedPort} ' >/dev/null 2>&1`
}

export function buildDevEnvBridgeCleanupCommand() {
  // Same bracket trick for pkill so cleanup cannot signal its own shell.
  return "pkill -f '[d]ev-env-bridge\\.mjs ' >/dev/null 2>&1 || true"
}

export function buildDevEnvBridgeScript() {
  return `import net from 'node:net'

const listenPort = Number(process.argv[2])
const targetHost = process.argv[3]
const targetPort = Number(process.argv[4])
if (
  !Number.isInteger(listenPort) ||
  !Number.isInteger(targetPort) ||
  !targetHost
) {
  process.stderr.write('usage: dev-env-bridge.mjs <listen-port> <target-host> <target-port>\\n')
  process.exit(2)
}

const server = net.createServer((client) => {
  const upstream = net.connect({ host: targetHost, port: targetPort })
  const closeBoth = () => {
    client.destroy()
    upstream.destroy()
  }
  client.on('error', closeBoth)
  upstream.on('error', closeBoth)
  client.on('close', () => upstream.destroy())
  upstream.on('close', () => client.destroy())
  client.pipe(upstream)
  upstream.pipe(client)
})

server.on('error', (error) => {
  process.stderr.write(\`dev-env bridge failed on 127.0.0.1:\${listenPort}: \${error.message}\\n\`)
  process.exit(1)
})
server.listen(listenPort, '127.0.0.1', () => {
  process.stdout.write(
    \`dev-env bridge 127.0.0.1:\${listenPort} -> \${targetHost}:\${targetPort}\\n\`
  )
})
`
}

export function buildDevLogPath() {
  return '/tmp/org-sandbox-dev.log'
}

export function buildDevPidPath() {
  return '/tmp/org-sandbox-dev.pid'
}

export function shellQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`
}

export function buildDevStartShellCommand({ command, logPath, pidPath }) {
  const log = shellQuote(logPath || buildDevLogPath())
  const pid = shellQuote(pidPath || buildDevPidPath())
  const cmd = shellQuote(command)
  const inner = 'printf "%s\\n" "$$" > "$1"; cd /workspace; exec sh -lc "$2" >> "$3" 2>&1'
  return [
    'cd /workspace',
    `: > ${log}`,
    'if command -v setsid >/dev/null 2>&1; then',
    `  exec setsid sh -c ${shellQuote(inner)} sh ${pid} ${cmd} ${log}`,
    'else',
    `  printf '%s\\n' "$$" > ${pid}`,
    `  exec sh -lc ${cmd} >> ${log} 2>&1`,
    'fi',
  ].join('\n')
}
export function buildDevStopShellCommand({ pidPath }) {
  const pid = pidPath || buildDevPidPath()
  return [
    `if [ -f ${pid} ]; then`,
    `  p=$(cat ${pid} 2>/dev/null || true);`,
    `  if [ -n "$p" ]; then`,
    `    kill -TERM -"$p" 2>/dev/null || kill -TERM "$p" 2>/dev/null || true;`,
    `    pkill -TERM -P "$p" 2>/dev/null || true;`,
    `    sleep 1;`,
    `    kill -KILL -"$p" 2>/dev/null || kill -KILL "$p" 2>/dev/null || true;`,
    `    pkill -KILL -P "$p" 2>/dev/null || true;`,
    `  fi;`,
    `  rm -f ${pid};`,
    `fi`,
  ].join(' ')
}
