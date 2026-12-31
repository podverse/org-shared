import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_INGRESS_PROXY_IMAGE,
  DEFAULT_SANDBOX_IMAGE,
  EGRESS_PROXY_PORT,
  INGRESS_PROXY_NETWORK,
  INTERNAL_SANDBOX_NETWORK,
} from './profiles.mjs'
import { assertSafeDevSecretKeys } from './secrets.mjs'

export const SANDBOX_DEFAULT_PATH =
  '/tmp/org-sandbox-bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'

export const SANDBOX_GIT_COMMON_OVERLAY = '/tmp/org-sandbox-git/common'
export const SANDBOX_CONTAINER_PLAN_REVISION = '2'
export const SANDBOX_ORG_SHARED_SKILLS_TARGET = '/run/org-shared/llm/skills'
export const SANDBOX_ABC_SKILLS_TMPFS_SIZE = '4m'
export const SANDBOX_NPM_CACHE_TMPFS_SIZE = '4g'

export const SANDBOX_GIT_COMMON_OVERLAY_INIT_SCRIPT = [
  'set -eu',
  'source_dir="$1"',
  'overlay="$2"',
  'if [ -z "$source_dir" ] || [ ! -d "$source_dir" ]; then',
  '  printf "org-sandbox: git common source is missing: %s\\n" "$source_dir" >&2',
  '  exit 1',
  'fi',
  'if [ -z "$overlay" ] || [ "$overlay" = "/" ]; then',
  '  printf "org-sandbox: refusing invalid git common overlay path: %s\\n" "$overlay" >&2',
  '  exit 1',
  'fi',
  'rm -rf "$overlay"',
  'mkdir -p "$overlay"',
  'shopt -s dotglob nullglob',
  'for entry in "$source_dir"/*; do',
  '  name="$(basename "$entry")"',
  '  case "$name" in',
  '    config|config.lock|config.worktree|config.worktree.lock) continue ;;',
  '  esac',
  '  ln -s "$entry" "$overlay/$name"',
  'done',
  'if [ -f "$source_dir/config" ]; then',
  '  cp "$source_dir/config" "$overlay/config"',
  '  chmod u+rw "$overlay/config"',
  'fi',
  'shopt -u dotglob nullglob',
].join('\n')

export function getSandboxImageName(env = process.env) {
  const value = String(env.ORG_SANDBOX_IMAGE || '').trim()
  return value || DEFAULT_SANDBOX_IMAGE
}

export function getIngressProxyImageName(env = process.env) {
  const value = String(env.INGRESS_PROXY_IMAGE || '').trim()
  return value || DEFAULT_INGRESS_PROXY_IMAGE
}

export function getOrgSharedLlmSkillsPath() {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../llm/skills')
}

export function makeSessionId({ repo, slot, worktreePath }) {
  const hash = crypto
    .createHash('sha256')
    .update(path.resolve(worktreePath))
    .digest('hex')
    .slice(0, 10)
  const safeRepo = String(repo).replace(/[^a-z0-9-]/gi, '-').toLowerCase()
  return `${safeRepo}-s${slot}-${hash}`
}

export function containerNameForSession(sessionId) {
  return `org-sandbox-${sessionId}`
}

export function proxyNameForSession(sessionId) {
  return `org-sandbox-egress-${sessionId}`
}

export function ingressProxyNameForSession(sessionId) {
  return `org-sandbox-ingress-${sessionId}`
}

export function brokerBridgeNameForSession(sessionId) {
  return `org-sandbox-broker-${sessionId}`
}

export function buildBrokerBridgeArgs({
  brokerBridgeName,
  brokerPort,
  sessionId = '',
  image = DEFAULT_INGRESS_PROXY_IMAGE,
  internalNetwork = INTERNAL_SANDBOX_NETWORK,
  ingressNetwork = INGRESS_PROXY_NETWORK,
}) {
  if (!brokerBridgeName) throw new Error('brokerBridgeName is required')
  const validatedPort = validateServePort(brokerPort)
  if (!validatedPort) throw new Error('brokerPort is required for broker bridge')
  const args = [
    'up',
    '--name',
    brokerBridgeName,
    '--target-host',
    'host.docker.internal',
    '--target-port',
    String(validatedPort),
    '--listen-port',
    String(validatedPort),
    '--no-publish',
    '--add-host',
    'host.docker.internal:host-gateway',
    '--internal-network',
    internalNetwork,
    '--ingress-network',
    ingressNetwork,
    '--image',
    image,
  ]
  if (sessionId) {
    args.push('--session-id', sessionId)
  }
  return args
}

export function buildIngressProxyArgs({
  ingressProxyName,
  targetContainerName,
  port,
  sessionId = '',
  image = DEFAULT_INGRESS_PROXY_IMAGE,
  internalNetwork = INTERNAL_SANDBOX_NETWORK,
  ingressNetwork = INGRESS_PROXY_NETWORK,
}) {
  if (!ingressProxyName) throw new Error('ingressProxyName is required')
  if (!targetContainerName) throw new Error('targetContainerName is required')
  const validatedPort = validateServePort(port)
  if (!validatedPort) throw new Error('port is required for ingress proxy')
  const args = [
    'up',
    '--name',
    ingressProxyName,
    '--target-host',
    targetContainerName,
    '--target-port',
    String(validatedPort),
    '--listen-port',
    String(validatedPort),
    '--internal-network',
    internalNetwork,
    '--ingress-network',
    ingressNetwork,
    '--image',
    image,
  ]
  if (sessionId) {
    args.push('--session-id', sessionId)
  }
  return args
}

export function buildMultiIngressProxyArgs({
  ingressProxyName,
  targetContainerName,
  forwards,
  sessionId = '',
  image = DEFAULT_INGRESS_PROXY_IMAGE,
  internalNetwork = INTERNAL_SANDBOX_NETWORK,
  ingressNetwork = INGRESS_PROXY_NETWORK,
}) {
  if (!ingressProxyName) throw new Error('ingressProxyName is required')
  if (!targetContainerName) throw new Error('targetContainerName is required')
  if (!Array.isArray(forwards) || forwards.length === 0) {
    throw new Error('forwards are required for multi-port ingress proxy')
  }
  const args = [
    'up',
    '--name',
    ingressProxyName,
    '--target-host',
    targetContainerName,
    '--internal-network',
    internalNetwork,
    '--ingress-network',
    ingressNetwork,
    '--image',
    image,
  ]
  for (const forward of forwards) {
    const listenPort = validateServePort(forward.listenPort ?? forward.port)
    const targetPort = validateServePort(forward.targetPort ?? forward.port)
    if (!listenPort || !targetPort) {
      throw new Error('each ingress forward requires listenPort and targetPort')
    }
    args.push('--forward', `${listenPort}:${targetPort}`)
  }
  if (sessionId) {
    args.push('--session-id', sessionId)
  }
  return args
}

export function devIngressProxyNameForSession(sessionId) {
  if (!sessionId) throw new Error('sessionId is required for dev ingress proxy')
  return `org-sandbox-dev-ingress-${sessionId}`
}

function translateSlotEnvForContainer(slotEnv, profile) {
  const out = { ...(slotEnv || {}) }
  const portMap = profile.hostPortMap || {}
  for (const key of profile.portEnvKeys || []) {
    if (out[key] === undefined) continue
    const target = portMap[String(out[key])]
    if (!target) continue
    const idx = target.lastIndexOf(':')
    out[key] = idx === -1 ? target : target.slice(idx + 1)
  }
  return out
}

export function opencodeDataVolumeName(repo, slot = 0) {
  const safeRepo = String(repo).replace(/[^a-z0-9-]/gi, '-').toLowerCase()
  const base = `org-sandbox-opencode-data-${safeRepo}`
  const slotNumber = Number(slot)
  if (!Number.isInteger(slotNumber) || slotNumber < 0) {
    throw new Error(`Invalid sandbox slot for OpenCode data volume: ${slot}`)
  }
  return slotNumber === 0 ? base : `${base}-s${slotNumber}`
}

export function assertSafeMountSource(
  source,
  { homeDir = os.homedir() } = {}
) {
  const resolved = path.resolve(source)
  const home = path.resolve(homeDir)
  if (resolved === path.parse(resolved).root) {
    throw new Error('Refusing to mount filesystem root into the sandbox')
  }
  if (resolved === home) {
    throw new Error('Refusing to mount the host home directory into the sandbox')
  }
  const sensitiveHomePaths = ['.config', '.ssh', '.aws', '.kube', '.gnupg', '.docker']
  for (const name of sensitiveHomePaths) {
    const sensitive = path.join(home, name)
    if (resolved === sensitive || resolved.startsWith(`${sensitive}${path.sep}`)) {
      throw new Error(`Refusing to mount sensitive host path: ~/${name}`)
    }
  }
  if (
    resolved === '/var/run/docker.sock' ||
    resolved.endsWith('/docker.sock') ||
    resolved === path.join(home, '.gitconfig')
  ) {
    throw new Error(`Refusing to mount sensitive host path: ${source}`)
  }
  return resolved
}

function isRegularFile(filePath) {
  try {
    return fs.statSync(filePath).isFile()
  } catch {
    return false
  }
}

function decodeGitConfigEscapes(value) {
  let out = ''
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i]
    if (ch !== '\\') {
      out += ch
      continue
    }
    const next = value[i + 1]
    if (next === undefined) return null
    i += 1
    if (next === 'n') out += '\n'
    else if (next === 't') out += '\t'
    else if (next === 'b') out += '\b'
    else out += next
  }
  return out
}

function parseGitConfigValue(rawValue) {
  const value = rawValue.trim()
  if (!value) return ''
  if (value[0] === '"') {
    let escaped = false
    let end = -1
    for (let i = 1; i < value.length; i += 1) {
      const ch = value[i]
      if (escaped) {
        escaped = false
        continue
      }
      if (ch === '\\') {
        escaped = true
        continue
      }
      if (ch === '"') {
        end = i
        break
      }
    }
    if (end === -1) return null
    return decodeGitConfigEscapes(value.slice(1, end))
  }
  const commentIndex = value.search(/[#;]/)
  return (commentIndex === -1 ? value : value.slice(0, commentIndex)).trim()
}

function normalizeSubmoduleRelativePath(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.includes('\0') || trimmed.includes('\\')) return null
  if (trimmed.startsWith('/') || /^[A-Za-z]:/.test(trimmed)) return null
  const segments = trimmed.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    return null
  }
  return segments.join('/')
}

function readSubmoduleEntries(canonicalWorktree) {
  const gitmodulesPath = path.join(canonicalWorktree, '.gitmodules')
  if (!isRegularFile(gitmodulesPath)) return []
  let content
  try {
    content = fs.readFileSync(gitmodulesPath, 'utf8')
  } catch {
    return []
  }
  const entries = []
  let current = null
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#') || line.startsWith(';')) continue
    if (line.startsWith('[')) {
      const match = line.match(/^\[submodule\s+"((?:\\.|[^"\\])*)"\]\s*(?:[#;].*)?$/i)
      if (!match) {
        current = null
        continue
      }
      const name = decodeGitConfigEscapes(match[1])
      if (name === null) {
        current = null
        continue
      }
      current = { name, path: null }
      entries.push(current)
      continue
    }
    if (!current) continue
    const pathMatch = line.match(/^path\s*=\s*(.*)$/i)
    if (pathMatch) {
      const value = parseGitConfigValue(pathMatch[1])
      if (value !== null) current.path = value
    }
  }
  return entries
}

function discoverSubmoduleMountInfo(canonicalWorktree) {
  const result = []
  const seen = new Set()
  for (const entry of readSubmoduleEntries(canonicalWorktree)) {
    const normalizedPath = normalizeSubmoduleRelativePath(entry.path)
    const normalizedName = normalizeSubmoduleRelativePath(entry.name)
    const adminNames = []
    if (normalizedName) adminNames.push(normalizedName)
    if (normalizedPath) {
      const baseName = path.posix.basename(normalizedPath)
      const normalizedBase = normalizeSubmoduleRelativePath(baseName)
      if (normalizedBase && !adminNames.includes(normalizedBase)) {
        adminNames.push(normalizedBase)
      }
    }
    if (!normalizedPath && adminNames.length === 0) continue
    const key = `${normalizedPath ?? ''}\0${adminNames.join('\0')}`
    if (seen.has(key)) continue
    seen.add(key)
    let gitFile = null
    if (normalizedPath) {
      const candidate = path.join(
        canonicalWorktree,
        ...normalizedPath.split('/'),
        '.git'
      )
      if (isRegularFile(candidate)) gitFile = candidate
    }
    result.push({ path: normalizedPath, adminNames, gitFile })
  }
  return result
}

function findExistingSubmoduleConfig(modulesDir, adminNames) {
  for (const adminName of adminNames) {
    const adminDir = path.join(modulesDir, ...adminName.split('/'))
    const files = []
    for (const fileName of ['config', 'config.worktree']) {
      const source = path.join(adminDir, fileName)
      if (isRegularFile(source)) files.push({ source, fileName })
    }
    if (files.length > 0) return { adminName, files }
  }
  return null
}

function addSubmoduleMounts({ mounts, gitInfo, submodules, aliases }) {
  const addMount = (mount) => {
    if (mounts.some((existing) => existing.target === mount.target)) return
    mounts.push(mount)
  }
  for (const submodule of submodules) {
    if (!submodule.gitFile || !submodule.path) continue
    addMount({
      type: 'bind',
      source: submodule.gitFile,
      target: `/workspace/${submodule.path}/.git`,
      readonly: true,
    })
    if (aliases) {
      addMount({
        type: 'bind',
        source: submodule.gitFile,
        target: `/${aliases.worktreeName}/${submodule.path}/.git`,
        readonly: true,
      })
    }
  }
  if (!gitInfo || gitInfo.isPrimary) return
  const gitDir = path.resolve(gitInfo.gitDir)
  const gitCommonDir = path.resolve(gitInfo.gitCommonDir)
  const worktreeGitDirName = path.basename(gitDir)
  for (const submodule of submodules) {
    const linkedConfig = findExistingSubmoduleConfig(
      path.join(gitDir, 'modules'),
      submodule.adminNames
    )
    if (linkedConfig) {
      for (const file of linkedConfig.files) {
        addMount({
          type: 'bind',
          source: file.source,
          target:
            `/run/git/common/worktrees/${worktreeGitDirName}/modules/` +
            `${linkedConfig.adminName}/${file.fileName}`,
          readonly: true,
        })
        if (aliases) {
          addMount({
            type: 'bind',
            source: file.source,
            target:
              `/${aliases.primaryName}/.git/worktrees/${worktreeGitDirName}/modules/` +
              `${linkedConfig.adminName}/${file.fileName}`,
            readonly: true,
          })
        }
      }
    }
    const commonConfig = findExistingSubmoduleConfig(
      path.join(gitCommonDir, 'modules'),
      submodule.adminNames
    )
    if (commonConfig) {
      for (const file of commonConfig.files) {
        addMount({
          type: 'bind',
          source: file.source,
          target: `/run/git/common/modules/${commonConfig.adminName}/${file.fileName}`,
          readonly: true,
        })
        if (aliases) {
          addMount({
            type: 'bind',
            source: file.source,
            target:
              `/${aliases.primaryName}/.git/modules/${commonConfig.adminName}/` +
              file.fileName,
            readonly: true,
          })
        }
      }
    }
  }
}

function submoduleAliasPaths({ canonicalWorktree, gitInfo }) {
  if (!gitInfo || gitInfo.isPrimary) return null
  if (!fs.existsSync(path.join(canonicalWorktree, '.gitmodules'))) return null
  const gitCommonDir = path.resolve(gitInfo.gitCommonDir)
  const primaryName = path.basename(path.dirname(gitCommonDir))
  const worktreeName = path.basename(canonicalWorktree)
  for (const name of [primaryName, worktreeName]) {
    if (!name || name === '.' || name === '..' || name.includes('/')) {
      throw new Error('Invalid repository or worktree name for submodule git mounts')
    }
  }
  return {
    gitCommonDir,
    primaryName,
    worktreeName,
  }
}

export function buildBindMounts({
  worktreePath,
  gitInfo,
  homeDir = os.homedir(),
  orgSharedSkillsPath = getOrgSharedLlmSkillsPath(),
}) {
  const canonicalWorktree = path.resolve(worktreePath)
  const mounts = [
    {
      type: 'bind',
      source: canonicalWorktree,
      target: '/workspace',
      readonly: false,
    },
  ]
  const submodules = discoverSubmoduleMountInfo(canonicalWorktree)
  if (gitInfo && gitInfo.isPrimary) {
    const primaryGitDir = path.join(canonicalWorktree, '.git')
    const gitConfigPath = path.join(primaryGitDir, 'config')
    if (isRegularFile(gitConfigPath)) {
      // Keep repository config read-only so container-side git cannot rewrite
      // host core.worktree (or other shared settings) while objects/refs stay writable.
      mounts.push({
        type: 'bind',
        source: gitConfigPath,
        target: '/workspace/.git/config',
        readonly: true,
      })
    }
    const worktreeConfigPath = path.join(primaryGitDir, 'config.worktree')
    if (isRegularFile(worktreeConfigPath)) {
      mounts.push({
        type: 'bind',
        source: worktreeConfigPath,
        target: '/workspace/.git/config.worktree',
        readonly: true,
      })
    }
    addSubmoduleMounts({
      mounts,
      gitInfo,
      submodules,
      aliases: null,
    })
  }
  if (gitInfo && !gitInfo.isPrimary) {
    const gitDir = path.resolve(gitInfo.gitDir)
    const gitCommonDir = path.resolve(gitInfo.gitCommonDir)
    if (gitDir.includes(`${path.sep}.config${path.sep}`) || gitCommonDir.includes(`${path.sep}.config${path.sep}`)) {
      throw new Error('Refusing to mount git metadata from a .config path')
    }
    const worktreeGitDirName = path.basename(gitDir)
    mounts.push(
      {
        type: 'bind',
        source: gitCommonDir,
        target: '/run/git/common',
        readonly: false,
      },
      {
        type: 'bind',
        source: gitDir,
        target: `/run/git/common/worktrees/${worktreeGitDirName}`,
        readonly: false,
      }
    )
    const commonConfigPath = path.join(gitCommonDir, 'config')
    const hasCommonConfig = isRegularFile(commonConfigPath)
    if (hasCommonConfig) {
      mounts.push({
        type: 'bind',
        source: commonConfigPath,
        target: '/run/git/common/config',
        readonly: true,
      })
    }
    const worktreeConfigPath = path.join(gitDir, 'config.worktree')
    const hasWorktreeConfig = isRegularFile(worktreeConfigPath)
    if (hasWorktreeConfig) {
      mounts.push({
        type: 'bind',
        source: worktreeConfigPath,
        target: `/run/git/common/worktrees/${worktreeGitDirName}/config.worktree`,
        readonly: true,
      })
    }
    const gitFile = path.join(canonicalWorktree, '.git')
    const hasGitFile = isRegularFile(gitFile)
    if (hasGitFile) {
      // Keep the host gitdir pointer read-only so container-side git cannot
      // rewrite it with a container-only /run/git/common path.
      mounts.push({
        type: 'bind',
        source: gitFile,
        target: '/workspace/.git',
        readonly: true,
      })
    }
    const aliases = submoduleAliasPaths({ canonicalWorktree, gitInfo })
    if (aliases) {
      // Submodule .git files use paths relative to the host layout; mirror only those
      // exact alias paths so submodule metadata resolves inside the container.
      mounts.push(
        {
          type: 'bind',
          source: aliases.gitCommonDir,
          target: `/${aliases.primaryName}/.git`,
          readonly: false,
        },
        {
          type: 'bind',
          source: canonicalWorktree,
          target: `/${aliases.worktreeName}`,
          readonly: false,
        }
      )
      if (hasGitFile) {
        mounts.push({
          type: 'bind',
          source: gitFile,
          target: `/${aliases.worktreeName}/.git`,
          readonly: true,
        })
      }
      if (hasCommonConfig) {
        mounts.push({
          type: 'bind',
          source: commonConfigPath,
          target: `/${aliases.primaryName}/.git/config`,
          readonly: true,
        })
      }
      if (hasWorktreeConfig) {
        mounts.push({
          type: 'bind',
          source: worktreeConfigPath,
          target:
            `/${aliases.primaryName}/.git/worktrees/${worktreeGitDirName}/config.worktree`,
          readonly: true,
        })
      }
    }
    addSubmoduleMounts({
      mounts,
      gitInfo,
      submodules,
      aliases,
    })
  }
  const orgSharedSkillsSource = path.resolve(orgSharedSkillsPath)
  if (!mounts.some((mount) => mount.target === SANDBOX_ORG_SHARED_SKILLS_TARGET)) {
    mounts.push({
      type: 'bind',
      source: orgSharedSkillsSource,
      target: SANDBOX_ORG_SHARED_SKILLS_TARGET,
      readonly: true,
    })
  }
  for (const mount of mounts) {
    assertSafeMountSource(mount.source, { homeDir })
    const targetBase = path.basename(mount.target)
    if (
      mount.type === 'bind' &&
      (targetBase === 'config' || targetBase === 'config.worktree') &&
      !mount.readonly
    ) {
      throw new Error(`Refusing to mount host git config writable: ${mount.target}`)
    }
  }
  return mounts
}

function linkedWorktreeGitDirContainerPath(gitInfo) {
  if (!gitInfo || gitInfo.isPrimary) return '/run/git/common'
  return `/run/git/common/worktrees/${path.basename(path.resolve(gitInfo.gitDir))}`
}

function renderMountArg(mount) {
  const parts = [
    `type=${mount.type}`,
    `source=${mount.source}`,
    `target=${mount.target}`,
  ]
  if (mount.readonly) parts.push('readonly')
  return parts.join(',')
}

function validateEnvValue(key, value) {
  if (typeof value !== 'string') {
    throw new Error(`Environment value for ${key} must be a string`)
  }
  if (value.includes('\0') || value.includes('\n') || value.includes('\r')) {
    throw new Error(`Environment value for ${key} must be a single line`)
  }
}

export function validateServePort(port) {
  if (port === undefined || port === null || port === '') return null
  const parsed = Number(port)
  if (!Number.isInteger(parsed) || parsed < 1024 || parsed > 65535) {
    throw new Error(`servePort must be an integer between 1024 and 65535 (got ${port})`)
  }
  return parsed
}

export function buildContainerRunPlan({
  containerName,
  image,
  worktreePath,
  gitInfo,
  profile,
  slot,
  slotEnv,
  gitIdentity,
  containerUid,
  containerGid,
  proxyName,
  devSecretKeys = [],
  servePort = null,
  brokerPort = null,
  brokerBridgeName = null,
  nodeModulesMounts = [],
  devEnvPort = null,
  homeDir = os.homedir(),
  orgSharedSkillsPath = getOrgSharedLlmSkillsPath(),
}) {
  if (!containerName) throw new Error('containerName is required')
  if (!proxyName) throw new Error('proxyName is required')
  if (!gitIdentity?.name || !gitIdentity?.email) {
    throw new Error('Host git user.name and user.email are required')
  }
  assertSafeDevSecretKeys(devSecretKeys)
  const validatedServePort = validateServePort(servePort)
  const validatedBrokerPort = validateServePort(brokerPort)

  const mounts = buildBindMounts({ worktreePath, gitInfo, homeDir, orgSharedSkillsPath })
  for (const mount of nodeModulesMounts) {
    if (!mount || mount.type !== 'volume' || !mount.source || !mount.target) {
      throw new Error('nodeModulesMounts entries require type=volume, source, and target')
    }
    if (!mount.target.startsWith('/workspace/')) {
      throw new Error(`Refusing to mount node_modules outside /workspace: ${mount.target}`)
    }
    mounts.push({
      type: 'volume',
      source: mount.source,
      target: mount.target,
      readonly: false,
    })
  }
  const brokerHost = brokerBridgeName || 'host.docker.internal'
  const noProxy = [
    'localhost',
    '127.0.0.1',
    '.local',
    ...(validatedBrokerPort ? [brokerHost] : []),
    ...(profile.backingHostnames || []),
  ].join(',')
  const proxyUrl = `http://${proxyName}:${EGRESS_PROXY_PORT}`
  const aliases = submoduleAliasPaths({ canonicalWorktree: path.resolve(worktreePath), gitInfo })
  const gitConfigEntries = [
    ['safe.directory', '/workspace'],
    ['safe.directory', '/run/git/common'],
    ['safe.directory', linkedWorktreeGitDirContainerPath(gitInfo)],
    ['credential.helper', '!/tmp/org-sandbox-bin/git-credential-helper'],
    ['url.https://github.com/.insteadOf', 'git@github.com:'],
    ['url.https://github.com/.insteadOf', 'ssh://git@github.com/'],
  ]
  if (aliases) {
    gitConfigEntries.push(
      ['safe.directory', `/${aliases.primaryName}`],
      ['safe.directory', `/${aliases.worktreeName}`]
    )
  }
  const gitConfigEnv = {
    GIT_CONFIG_COUNT: String(gitConfigEntries.length),
  }
  for (const [index, [key, value]] of gitConfigEntries.entries()) {
    gitConfigEnv[`GIT_CONFIG_KEY_${index}`] = key
    gitConfigEnv[`GIT_CONFIG_VALUE_${index}`] = value
  }

  const env = {
    HOME: '/home/agent',
    XDG_CACHE_HOME: '/home/agent/.cache',
    XDG_CONFIG_HOME: '/home/agent/.config',
    XDG_DATA_HOME: '/home/agent/.local/share',
    npm_config_cache: '/home/agent/.npm',
    PLAYWRIGHT_BROWSERS_PATH: '/opt/ms-playwright',
    PATH: SANDBOX_DEFAULT_PATH,
    TERM: 'xterm-256color',
    LANG: 'C.UTF-8',
    WORKTREE_STATE_DIR: '/run/secrets/worktree-env',
    ...(profile.hostEnvKeys || {}),
    ...translateSlotEnvForContainer(slotEnv, profile),
    ...(profile.containerEnv || {}),
    WORKTREE_REPO: profile.repo,
    WORKTREE_SLOT: String(slot),
    ORG_SANDBOX_REPO: profile.repo,
    ORG_SANDBOX_WORKTREE: '/workspace',
    ORG_SANDBOX_CONTAINER: '1',
    ORG_SANDBOX_PLAN_REVISION: SANDBOX_CONTAINER_PLAN_REVISION,
    ORG_SANDBOX_ORG_SHARED_SKILLS: SANDBOX_ORG_SHARED_SKILLS_TARGET,
    HTTP_PROXY: proxyUrl,
    HTTPS_PROXY: proxyUrl,
    http_proxy: proxyUrl,
    https_proxy: proxyUrl,
    NO_PROXY: noProxy,
    no_proxy: noProxy,
    GIT_AUTHOR_NAME: gitIdentity.name,
    GIT_AUTHOR_EMAIL: gitIdentity.email,
    GIT_COMMITTER_NAME: gitIdentity.name,
    GIT_COMMITTER_EMAIL: gitIdentity.email,
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_NOSYSTEM: '1',
    ...gitConfigEnv,
    GH_PROMPT_DISABLED: '1',
  }

  if (gitInfo && gitInfo.isPrimary) {
    env.GIT_COMMON_DIR = SANDBOX_GIT_COMMON_OVERLAY
    env.ORG_SANDBOX_GIT_COMMON_SOURCE = '/workspace/.git'
    env.ORG_SANDBOX_GIT_COMMON_OVERLAY = SANDBOX_GIT_COMMON_OVERLAY
  }
  if (gitInfo && !gitInfo.isPrimary) {
    env.GIT_DIR = linkedWorktreeGitDirContainerPath(gitInfo)
    env.GIT_COMMON_DIR = SANDBOX_GIT_COMMON_OVERLAY
    env.GIT_WORK_TREE = '/workspace'
    env.ORG_SANDBOX_GIT_COMMON_SOURCE = '/run/git/common'
    env.ORG_SANDBOX_GIT_COMMON_OVERLAY = SANDBOX_GIT_COMMON_OVERLAY
  }
  if (validatedServePort) {
    env.ORG_SANDBOX_SERVE_PORT = String(validatedServePort)
  }
  if (validatedBrokerPort) {
    env.ORG_SANDBOX_BROKER_URL = `http://${brokerHost}:${validatedBrokerPort}`
  }
  if (devEnvPort !== null && devEnvPort !== undefined) {
    env.DEV_ENV_PORT = String(devEnvPort)
    env.ORG_SANDBOX_DEV_ENV_PORT = String(devEnvPort)
  }

  for (const key of devSecretKeys) {
    if (Object.prototype.hasOwnProperty.call(env, key)) {
      throw new Error(`Refusing to override sandbox environment key: ${key}`)
    }
  }
  for (const [key, value] of Object.entries(env)) {
    validateEnvValue(key, value)
  }

  const uid = Number.isInteger(containerUid) && containerUid > 0 ? containerUid : 1000
  const gid = Number.isInteger(containerGid) && containerGid > 0 ? containerGid : 1000

  const args = [
    'run',
    '-d',
    '--name',
    containerName,
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges:true',
    '--read-only',
    '--network',
    INTERNAL_SANDBOX_NETWORK,
    '--workdir',
    '/workspace',
    '--tmpfs',
    '/tmp:rw,nosuid,nodev,exec,size=512m',
    '--tmpfs',
    `/run/secrets:rw,noexec,nosuid,nodev,size=16m,uid=${uid},gid=${gid},mode=0700`,
    '--tmpfs',
    `/home/agent/.cache:rw,nosuid,nodev,exec,size=512m,uid=${uid},gid=${gid}`,
    '--tmpfs',
    `/home/agent/.config:rw,nosuid,nodev,exec,size=64m,uid=${uid},gid=${gid}`,
    '--tmpfs',
    `/home/agent/.local:rw,nosuid,nodev,exec,size=256m,uid=${uid},gid=${gid}`,
    '--mount',
    `type=volume,source=${opencodeDataVolumeName(profile.repo, slot)},target=/home/agent/.local/share/opencode`,
    '--tmpfs',
    `/home/agent/.agents:rw,nosuid,nodev,exec,size=${SANDBOX_ABC_SKILLS_TMPFS_SIZE},uid=${uid},gid=${gid}`,
    '--tmpfs',
    `/home/agent/.npm:rw,nosuid,nodev,exec,size=${SANDBOX_NPM_CACHE_TMPFS_SIZE},uid=${uid},gid=${gid}`,
    '--label',
    'org.podverse.sandbox=1',
    '--label',
    `org.podverse.sandbox.repo=${profile.repo}`,
    '--label',
    `org.podverse.sandbox.slot=${slot}`,
    '--label',
    'org.podverse.sandbox.mode=local',
  ]

  if (validatedBrokerPort && !brokerBridgeName) {
    args.push('--add-host', 'host.docker.internal:host-gateway')
  }
  for (const mount of mounts) {
    args.push('--mount', renderMountArg(mount))
  }
  for (const key of Object.keys(env).sort()) {
    args.push('-e', `${key}=${env[key]}`)
  }
  for (const key of [...devSecretKeys].sort()) {
    args.push('-e', key)
  }
  args.push(image, 'sleep', 'infinity')

  return {
    containerName,
    args,
    env,
    mounts,
    nodeModulesMounts: nodeModulesMounts.map((mount) => ({ ...mount })),
    secretEnvKeys: [...devSecretKeys].sort(),
  }
}
