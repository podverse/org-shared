#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  EGRESS_PROXY_NETWORK,
  GUI_SERVE_PORT_RANGE_END,
  GUI_SERVE_PORT_RANGE_START,
  INGRESS_PROXY_NETWORK,
  INTERNAL_SANDBOX_NETWORK,
  acquireWorktreeSlot,
  getSandboxProfile,
  normalizeRepoName,
} from '../src/profiles.mjs'
import { listSlotStatus, pruneSlots } from '../../worktree-env/src/slots.mjs'
import { acquireHeavyToken } from '../../worktree-env/src/semaphore.mjs'
import { worktreePath as worktreePathForBranch } from '../../worktree-env/src/layout.mjs'
import { materializeWorktreeEnv } from '../src/env-materializer.mjs'
import {
  SecretsError,
  assertSafeDevSecretKeys,
  loadDevSecrets,
  validateAgentAppPath,
} from '../src/secrets.mjs'
import {
  TOKEN_REFRESH_AFTER_MS,
  buildGithubGitEnv,
  mintGithubToken,
  withoutOpenBaoTokenEnv,
} from '../src/github-token.mjs'
import {
  SANDBOX_CONTAINER_PLAN_REVISION,
  SANDBOX_GIT_COMMON_OVERLAY,
  SANDBOX_GIT_COMMON_OVERLAY_INIT_SCRIPT,
  brokerBridgeNameForSession,
  buildBrokerBridgeArgs,
  buildContainerRunPlan,
  buildIngressProxyArgs,
  buildMultiIngressProxyArgs,
  containerNameForSession,
  devIngressProxyNameForSession,
  getIngressProxyImageName,
  getSandboxImageName,
  ingressProxyNameForSession,
  makeSessionId,
  proxyNameForSession,
  validateServePort,
} from '../src/container-plan.mjs'
import { computeSlotEnv } from '../../worktree-env/src/ports.mjs'
import {
  DEFAULT_DEV_ENV_BRIDGE_SCRIPT_PATH,
  buildDepsInstallShellCommand,
  buildDevEnvBridgeCleanupCommand,
  buildDevEnvBridgeProbeCommand,
  buildDevEnvBridgeScript,
  buildDevLogPath,
  buildDevPidPath,
  buildDevStartShellCommand,
  buildDevStopShellCommand,
  buildNodeModulesMounts,
  buildNodeModulesSpecs,
  containerDepsInstallCommand,
  formatPublishedPorts,
  nodeModulesInstalledShellCheck,
  normalizeDevProfile,
  resolveDevEnvHost,
  resolveDevEnvPort,
  resolveDevProfileCommand,
  selectPublishedPorts,
} from '../src/dev-flow.mjs'
import {
  BrokerHttpError,
  DEFAULT_BROKER_PORT,
  createBrokerServer,
  loadOrCreateBrokerToken,
} from '../src/broker.mjs'
import {
  LocalSandboxCapacityError,
  LocalSandboxMemoryError,
  assertHostMemoryAvailable,
  assertLocalSandboxCapacity,
  computeLocalSandboxCapacity,
  getAvailableHostMemoryGb,
  loadLocalSandboxConfig,
  reserveLocalSandboxSlot,
} from '../src/local-concurrency.mjs'
import {
  dockerConnectNetwork,
  dockerContainerPort,
  dockerContainerRunning,
  dockerContainerStatus,
  dockerCreateNetworkIfMissing,
  dockerExecDetached,
  dockerExecInteractive,
  dockerImageExists,
  dockerListVolumesByLabels,
  dockerNetworkExists,
  dockerReadFile,
  dockerRemoveForce,
  dockerRemoveVolume,
  dockerEnsureVolumeOwnership,
  dockerVolumeCreate,
  dockerWriteFile,
  getImageUserIds,
  runDocker,
  runSandboxScript,
} from '../src/docker.mjs'
import {
  OPENCODE_SERVE_LOG_PATH,
  OPENCODE_SERVE_PASSWORD_PATH,
  allocateServePort,
  assertLocalPortAvailable,
  archiveIdleOpenCodeSessions,
  createOpenCodeSession,
  fetchSandboxSessionSummary,
  findConflictingSessionForPort,
  generateServePassword,
  probeOpenCodeApi,
  requestPairingCode,
  sendOpenCodePrompt,
  waitForOpenCodeServerReady,
} from '../src/serve.mjs'
import {
  appendLifecycleLog,
  deleteSessionState,
  deleteStoppedSessionState,
  deleteStoppedSessionStatesForWorktree,
  findSessionByWorktree,
  getSandboxStateDir,
  listSessionStates,
  listStoppedSessionStates,
  loadSessionState,
  loadStoppedSessionState,
  normalizeLifecyclePurpose,
  resolveLifecycleMetadata,
  saveSessionState,
  saveStoppedSessionState,
  touchSessionState,
} from '../src/session-store.mjs'
import { getHostGitIdentity, inspectWorktree, removeSafeMergedWorktree, syncWorktreeSubmodules } from '../src/git-worktree.mjs'
import {
  readOpenCodeAuthFile,
  getOpenCodeAuthPath,
  writeOpenCodeAuthFile,
} from '../src/opencode-auth.mjs'

const SANDBOX_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const EGRESS_PROXY_SCRIPT = path.join(SANDBOX_DIR, 'egress-proxy', 'egress-proxy.sh')
const INGRESS_PROXY_SCRIPT = path.join(SANDBOX_DIR, 'ingress-proxy', 'ingress-proxy.sh')
const VALIDATE_DOMAIN_SCRIPT = path.join(
  SANDBOX_DIR,
  'egress-proxy',
  'validate-domain.sh'
)
const CLI_SCRIPT = fileURLToPath(import.meta.url)

const GH_WRAPPER = `#!/bin/sh
set -eu
token_file=/run/secrets/gh-token
if [ -s "$token_file" ]; then
  GH_TOKEN="$(cat "$token_file")"
  export GH_TOKEN
  unset GITHUB_TOKEN || true
else
  unset GH_TOKEN || true
  unset GITHUB_TOKEN || true
fi
exec /usr/bin/gh "$@"
`

const GIT_CREDENTIAL_HELPER = `#!/bin/sh
set -eu
action="\${1:-}"
token_file=/run/secrets/gh-token
case "$action" in
  get)
    if [ ! -s "$token_file" ]; then
      exit 1
    fi
    token="$(cat "$token_file")"
    printf 'username=x-access-token\\npassword=%s\\n' "$token"
    ;;
  store|erase) ;;
  *) exit 1 ;;
esac
`

export function usage() {
  return `Usage: org-sandbox <command> [options]

Commands:
  up --repo <name> --worktree <path> [--serve-port <port>] [--broker-port <port>] [--purpose <text>] [--keep] [--allow-domain <host>]... [--with-dev-secrets]
      Materialize host .env overrides, acquire the worktree slot, start the
      per-session egress proxy and hardened container, and inject secrets.
      Plain up records ephemeral cleanup metadata; --keep marks it manual and
      --purpose records intent (truncated to 200 chars).

  serve --worktree <path> [--port <port>]
      Start opencode serve inside the running sandbox and print a GUI pairing link.

  spawn --repo <name> --branch <type/slug> [--base <ref>] [--worktree <path>] [--serve-port <port>] [--allow-domain <host>]... [--with-dev-secrets] [--prompt <text>]
      Create a worktree under <repos-root>/worktrees/ with submodules synced, start its org-sandbox
      container, and optionally start opencode serve and an initial OpenCode session.

  broker [--port <port>]
      Run the loopback-only host sandbox broker (default port 48210) so the
      abcagentmanager overseer can list sandboxes and request new worktree sandboxes.

  exec [--heavy] --worktree <path> -- <command> [args...]
      Run a command inside the running worktree sandbox container. Pass
      --heavy to serialize Playwright/Chromium E2E, full builds, type-check/lint,
      dev stacks, or API integration through the machine-wide heavy-work
      semaphore without blocking lightweight sandboxes.

  refresh-env --worktree <path> [--repo <name>]
      Re-materialize host override .env files into the worktree.

  refresh-token --worktree <path> [--repo <name>]
      Mint and inject a fresh 1-hour GitHub App token into a running container.

  export-opencode-auth --worktree <path>
      Export the OpenCode provider credentials from a running authenticated
      sandbox to ~/.config/podverse-org/sandbox/opencode-auth.json (0600).

  down --worktree <path>
      Stop/remove the sandbox container, per-session egress proxy, and any GUI ingress proxy.

  dev up --repo <name> --worktree <path> [--profile <all|main|management|workers|web|storybook|mcp>] [--detach] [--command <cmd>]
      Provision/reuse the worktree container with container-owned Linux node_modules
      volumes, publish its slot ports on 127.0.0.1, and start the repo dev/watch stack.

  dev logs|status|ports|down --worktree <path>
      Inspect logs, status, or host-browser URLs for the long-running dev stack, or
      stop the dev process and unpublish its ports (container stays up).

  deps --worktree <path> [--repo <name>] [--refresh]
      Provision/refresh container-owned Linux node_modules inside the container without
      touching any host node_modules tree.

  status [--json]
      List org-sandbox sessions with container status, slot, mode, published dev URLs,
      and node_modules volume ownership.

Environment:
  AGENT_GITHUB_APP_PATH      Host OpenBao path secret/infra/github/agents/<handle>
                             for 1-hour GitHub App token injection (read with the
                             daily workstation-<handle> OpenBao login).
  ORG_SANDBOX_APPROLE_HANDLE Optional GitHub handle for macOS Keychain AppRole
                             credentials; defaults to the handle in
                             AGENT_GITHUB_APP_PATH when those entries exist.
  ORG_SANDBOX_IMAGE          Sandbox image tag (default: org-sandbox:local).
  ORG_SANDBOX_STATE_DIR      Session state directory (default:
                             ~/.config/podverse-org/sandbox).
  SANDBOX_MAX_LOCAL_SANDBOXES Host-wide cap on concurrently running local
                             sandbox containers across all repos, excluding the
                             overseer (default: 8; also read from
                             ~/.config/podverse-org/workstation.env).
  SANDBOX_MIN_FREE_RAM_GB    Minimum host free RAM (GB) required before starting
                             a new local sandbox container (default: 4; also
                             read from ~/.config/podverse-org/workstation.env).
  SANDBOX_MAX_HEAVY_JOBS     Machine-wide heavy-work semaphore limit (default: 2;
                             WORKTREE_MAX_CONCURRENT_E2E is an alias; also read
                             from ~/.config/podverse-org/workstation.env).
  WORKTREE_STATE_DIR         worktree-env state/config directory.
`
}

function takeValue(argv, index, flag) {
  const value = argv[index + 1]
  if (value === undefined || value === '') {
    throw new Error(`${flag} requires a value`)
  }
  return value
}

export function parseCliArgs(argv) {
  if (argv.length === 0 || argv[0] === '-h' || argv[0] === '--help' || argv[0] === 'help') {
    return { command: 'help' }
  }
  const command = argv[0]
  const rest = argv.slice(1)
  const opts = {
    command,
    allowDomains: [],
    withDevSecrets: false,
    json: false,
  }

  if (command === 'up') {
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i]
      if (arg === '--repo') {
        opts.repo = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--worktree') {
        opts.worktree = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--allow-domain') {
        opts.allowDomains.push(takeValue(rest, i, arg))
        i += 1
      } else if (arg === '--serve-port') {
        opts.servePort = validateServePort(takeValue(rest, i, arg))
        i += 1
      } else if (arg === '--broker-port') {
        opts.brokerPort = validateServePort(takeValue(rest, i, arg))
        i += 1
      } else if (arg === '--purpose') {
        opts.purpose = normalizeLifecyclePurpose(takeValue(rest, i, arg))
        i += 1
      } else if (arg === '--keep') {
        opts.keep = true
      } else if (arg === '--with-dev-secrets') {
        opts.withDevSecrets = true
      } else if (arg === '-h' || arg === '--help') {
        return { command: 'help' }
      } else {
        throw new Error(`Unknown option for up: ${arg}`)
      }
    }
    if (!opts.repo) throw new Error('up requires --repo <name>')
    if (!opts.worktree) throw new Error('up requires --worktree <path>')
    return opts
  }

  if (command === 'dev') {
    const devCommand = rest[0]
    if (!devCommand || devCommand === '-h' || devCommand === '--help') {
      return { command: 'help' }
    }
    if (!['up', 'logs', 'status', 'ports', 'down'].includes(devCommand)) {
      throw new Error(`Unknown dev subcommand: ${devCommand}`)
    }
    const devOpts = {
      command: 'dev',
      devCommand,
      allowDomains: [],
      withDevSecrets: false,
      json: false,
    }
    if (devCommand === 'up') {
      devOpts.profile = 'all'
      devOpts.detach = false
      for (let i = 1; i < rest.length; i += 1) {
        const arg = rest[i]
        if (arg === '--repo') {
          devOpts.repo = takeValue(rest, i, arg)
          i += 1
        } else if (arg === '--worktree') {
          devOpts.worktree = takeValue(rest, i, arg)
          i += 1
        } else if (arg === '--profile') {
          devOpts.profile = normalizeDevProfile(takeValue(rest, i, arg))
          i += 1
        } else if (arg === '--command') {
          devOpts.devCommandOverride = takeValue(rest, i, arg)
          i += 1
        } else if (arg === '--allow-domain') {
          devOpts.allowDomains.push(takeValue(rest, i, arg))
          i += 1
        } else if (arg === '--with-dev-secrets') {
          devOpts.withDevSecrets = true
        } else if (arg === '--detach') {
          devOpts.detach = true
        } else if (arg === '-h' || arg === '--help') {
          return { command: 'help' }
        } else {
          throw new Error(`Unknown option for dev up: ${arg}`)
        }
      }
      if (!devOpts.repo) throw new Error('dev up requires --repo <name>')
      if (!devOpts.worktree) throw new Error('dev up requires --worktree <path>')
      return devOpts
    }
    for (let i = 1; i < rest.length; i += 1) {
      const arg = rest[i]
      if (arg === '--worktree') {
        devOpts.worktree = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--lines' && devCommand === 'logs') {
        const raw = takeValue(rest, i, arg)
        const lines = Number.parseInt(raw, 10)
        if (!Number.isInteger(lines) || lines <= 0) {
          throw new Error(`--lines must be a positive integer (got ${raw})`)
        }
        devOpts.lines = lines
        i += 1
      } else if (arg === '-h' || arg === '--help') {
        return { command: 'help' }
      } else {
        throw new Error(`Unknown option for dev ${devCommand}: ${arg}`)
      }
    }
    if (!devOpts.worktree) throw new Error(`dev ${devCommand} requires --worktree <path>`)
    if (devCommand === 'logs' && devOpts.lines === undefined) devOpts.lines = 200
    return devOpts
  }

  if (command === 'deps') {
    const opts = {
      command: 'deps',
      allowDomains: [],
      withDevSecrets: false,
      json: false,
      refresh: false,
    }
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i]
      if (arg === '--worktree') {
        opts.worktree = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--repo') {
        opts.repo = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--refresh' || arg === '--force') {
        opts.refresh = true
      } else if (arg === '-h' || arg === '--help') {
        return { command: 'help' }
      } else {
        throw new Error(`Unknown option for deps: ${arg}`)
      }
    }
    if (!opts.worktree) throw new Error('deps requires --worktree <path>')
    return opts
  }

  if (command === '__cleanup-worktree') {
    const opts = {
      command: '__cleanup-worktree',
      allowDomains: [],
      withDevSecrets: false,
      json: false,
    }
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i]
      if (arg === '--worktree') {
        opts.worktree = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '-h' || arg === '--help') {
        return { command: 'help' }
      } else {
        throw new Error(`Unknown option for __cleanup-worktree: ${arg}`)
      }
    }
    if (!opts.worktree) throw new Error('__cleanup-worktree requires --worktree <path>')
    return opts
  }

  if (command === 'serve') {
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i]
      if (arg === '--worktree') {
        opts.worktree = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--port') {
        opts.port = validateServePort(takeValue(rest, i, arg))
        i += 1
      } else if (arg === '-h' || arg === '--help') {
        return { command: 'help' }
      } else {
        throw new Error(`Unknown option for serve: ${arg}`)
      }
    }
    if (!opts.worktree) throw new Error('serve requires --worktree <path>')
    return opts
  }

  if (command === 'spawn') {
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i]
      if (arg === '--repo') {
        opts.repo = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--branch') {
        opts.branch = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--base') {
        opts.base = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--worktree') {
        opts.worktree = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--serve-port') {
        opts.servePort = validateServePort(takeValue(rest, i, arg))
        i += 1
      } else if (arg === '--allow-domain') {
        opts.allowDomains.push(takeValue(rest, i, arg))
        i += 1
      } else if (arg === '--with-dev-secrets') {
        opts.withDevSecrets = true
      } else if (arg === '--prompt') {
        opts.prompt = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '-h' || arg === '--help') {
        return { command: 'help' }
      } else {
        throw new Error(`Unknown option for spawn: ${arg}`)
      }
    }
    if (!opts.repo) throw new Error('spawn requires --repo <name>')
    if (!opts.branch) throw new Error('spawn requires --branch <type/slug>')
    return opts
  }

  if (command === 'broker') {
    opts.port = DEFAULT_BROKER_PORT
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i]
      if (arg === '--port') {
        opts.port = validateServePort(takeValue(rest, i, arg))
        i += 1
      } else if (arg === '-h' || arg === '--help') {
        return { command: 'help' }
      } else {
        throw new Error(`Unknown option for broker: ${arg}`)
      }
    }
    return opts
  }

  if (command === 'exec') {
    let afterDash = false
    const commandArgs = []
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i]
      if (afterDash) {
        commandArgs.push(arg)
        continue
      }
      if (arg === '--') {
        afterDash = true
      } else if (arg === '--worktree') {
        opts.worktree = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--heavy') {
        opts.heavy = true
      } else if (arg === '-h' || arg === '--help') {
        return { command: 'help' }
      } else {
        throw new Error(`Unknown option for exec: ${arg} (put the command after --)`)
      }
    }
    if (!opts.worktree) throw new Error('exec requires --worktree <path>')
    if (!afterDash || commandArgs.length === 0) {
      throw new Error('exec requires a command after --')
    }
    opts.commandArgs = commandArgs
    return opts
  }

  if (
    command === 'refresh-env' ||
    command === 'refresh-token' ||
    command === 'export-opencode-auth' ||
    command === 'down'
  ) {
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i]
      if (arg === '--worktree') {
        opts.worktree = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--repo' && (command === 'refresh-env' || command === 'refresh-token')) {
        opts.repo = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '-h' || arg === '--help') {
        return { command: 'help' }
      } else {
        throw new Error(`Unknown option for ${command}: ${arg}`)
      }
    }
    if (!opts.worktree) throw new Error(`${command} requires --worktree <path>`)
    return opts
  }

  if (command === 'status') {
    for (const arg of rest) {
      if (arg === '--json') {
        opts.json = true
      } else if (arg === '-h' || arg === '--help') {
        return { command: 'help' }
      } else {
        throw new Error(`Unknown option for status: ${arg}`)
      }
    }
    return opts
  }

  if (command === '__refresh-token') {
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i]
      if (arg === '--repo') {
        opts.repo = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--openbao-path') {
        opts.openbaoPath = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--container') {
        opts.container = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--session-id') {
        opts.sessionId = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--api-url') {
        opts.apiUrl = takeValue(rest, i, arg)
        i += 1
      } else {
        throw new Error(`Unknown option for __refresh-token: ${arg}`)
      }
    }
    if (!opts.repo || !opts.openbaoPath || !opts.container || !opts.sessionId) {
      throw new Error('__refresh-token requires --repo, --openbao-path, --container, --session-id')
    }
    return opts
  }

  throw new Error(`Unknown command: ${command}`)
}

function validateAllowedDomains(domains) {
  const validated = []
  for (const domain of domains || []) {
    const result = spawnSync('bash', [VALIDATE_DOMAIN_SCRIPT, domain], {
      encoding: 'utf8',
      env: process.env,
    })
    if (result.status !== 0) {
      const detail = String(result.stderr || '').trim()
      throw new Error(detail || `Invalid --allow-domain value: ${domain}`)
    }
    validated.push(String(result.stdout).trim())
  }
  return validated
}

function hostHomeDir() {
  return process.env.HOME || os.homedir()
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function waitForContainerRunning(container, timeoutMs = 5000) {
  const started = Date.now()
  while (Date.now() - started <= timeoutMs) {
    if (dockerContainerRunning(container)) return
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
  }
  throw new Error(`Sandbox container ${container} did not start`)
}

export const MAX_REFRESH_ERROR_LENGTH = 300

export function sanitizeRefreshError(error, maxLength = MAX_REFRESH_ERROR_LENGTH) {
  const raw =
    typeof error === 'string'
      ? error
      : error && error.message
        ? String(error.message)
        : 'Token refresh failed'
  const singleLine = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
  const redacted = singleLine
    .replace(/ghs_[A-Za-z0-9._-]+/g, '[redacted]')
    .replace(/hvs\.[A-Za-z0-9._-]+/g, '[redacted]')
    .replace(/\bs\.[A-Za-z0-9._-]{8,}/g, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
  return (redacted || 'Token refresh failed').slice(0, Math.max(1, maxLength))
}

export function applyRefreshSuccess(state, minted) {
  return {
    ...state,
    githubTokenInjected: true,
    githubTokenExpiresAt: new Date(minted.expiresAtMs).toISOString(),
    githubTokenRefreshedAt: new Date(minted.mintedAtMs).toISOString(),
    lastRefreshError: null,
    lastRefreshErrorAt: null,
  }
}

export function applyRefreshFailure(state, error, now = new Date()) {
  const at = now instanceof Date ? now : new Date(now)
  return {
    ...state,
    lastRefreshError: sanitizeRefreshError(error),
    lastRefreshErrorAt: at.toISOString(),
  }
}

export function sessionObservabilityFields(state) {
  return {
    githubTokenInjected: Boolean(state.githubTokenInjected),
    githubTokenExpiresAt: state.githubTokenExpiresAt || null,
    githubTokenRefreshedAt: state.githubTokenRefreshedAt || null,
    lastRefreshError: state.lastRefreshError || null,
    lastRefreshErrorAt: state.lastRefreshErrorAt || null,
  }
}

export function resolveUpLifecycleMetadata(opts = {}, internal = {}) {
  let origin
  let cleanupPolicy
  if (internal.devVolumes) {
    origin = 'dev'
    cleanupPolicy = 'manual'
  } else if (opts.brokerPort) {
    origin = 'overseer'
    cleanupPolicy = 'never'
  } else if (internal.origin === 'spawn') {
    origin = 'spawn'
    cleanupPolicy = 'session'
  } else if (opts.servePort) {
    origin = 'serve'
    cleanupPolicy = opts.keep ? 'manual' : 'session'
  } else if (opts.keep) {
    origin = 'up'
    cleanupPolicy = 'manual'
  } else {
    origin = 'up'
    cleanupPolicy = 'ephemeral'
  }
  return {
    origin,
    purpose: normalizeLifecyclePurpose(opts.purpose ?? internal.purpose),
    cleanupPolicy,
  }
}

function applyDevLifecycle(state, now = new Date().toISOString()) {
  if (state.brokerPort || state.origin === 'overseer') {
    return { ...state, lastActivityAt: now }
  }
  return {
    ...state,
    origin: 'dev',
    cleanupPolicy: 'manual',
    lastActivityAt: now,
  }
}

function applyServeLifecycle(state, now = new Date().toISOString()) {
  const lifecycle = resolveLifecycleMetadata(state)
  if (lifecycle.origin === 'up' && lifecycle.cleanupPolicy === 'ephemeral') {
    return {
      ...state,
      origin: 'serve',
      cleanupPolicy: 'session',
      lastActivityAt: now,
    }
  }
  return { ...state, lastActivityAt: now }
}

function appendRefreshLog(sessionId, message) {
  try {
    const dir = getSandboxStateDir(process.env)
    fs.mkdirSync(dir, { recursive: true })
    fs.appendFileSync(
      path.join(dir, `${sessionId}.refresh.log`),
      `${new Date().toISOString()} ${String(message).slice(0, 500)}\n`,
      { mode: 0o600 }
    )
  } catch {
    // Best-effort host log; never fail the refresher on logging.
  }
}

async function runTokenRefresherLoop(opts) {
  let nextAt = Date.now() + TOKEN_REFRESH_AFTER_MS
  while (true) {
    await sleep(Math.max(1000, nextAt - Date.now()))
    if (!dockerContainerRunning(opts.container)) return 0
    try {
      const minted = mintGithubToken({
        repo: opts.repo,
        openbaoPath: opts.openbaoPath,
        apiUrl: opts.apiUrl || undefined,
      })
      dockerWriteFile(opts.container, '/run/secrets/gh-token', minted.token, '0600')
      const state = loadSessionState(opts.sessionId, process.env)
      if (state) saveSessionState(applyRefreshSuccess(state, minted), process.env)
      nextAt = minted.mintedAtMs + TOKEN_REFRESH_AFTER_MS
    } catch (error) {
      const message = sanitizeRefreshError(error)
      appendRefreshLog(opts.sessionId, `token refresh failed: ${message}`)
      const state = loadSessionState(opts.sessionId, process.env)
      if (state) saveSessionState(applyRefreshFailure(state, error), process.env)
      nextAt = Date.now() + 60 * 1000
    }
  }
}

function startTokenRefresher({ sessionId, container, repo, openbaoPath, apiUrl }) {
  const args = [
    CLI_SCRIPT,
    '__refresh-token',
    '--repo',
    repo,
    '--openbao-path',
    openbaoPath,
    '--container',
    container,
    '--session-id',
    sessionId,
  ]
  if (apiUrl) args.push('--api-url', apiUrl)
  const child = spawn(process.execPath, args, {
    detached: true,
    stdio: 'ignore',
    env: withoutOpenBaoTokenEnv(process.env),
  })
  child.unref()
  return child.pid
}

function initializeGitCommonOverlay(containerName, gitInfo) {
  if (!gitInfo) return
  const sourceDir = gitInfo.isPrimary ? '/workspace/.git' : '/run/git/common'
  runDocker([
    'exec',
    containerName,
    'bash',
    '--noprofile',
    '--norc',
    '-eu',
    '-c',
    SANDBOX_GIT_COMMON_OVERLAY_INIT_SCRIPT,
    'sh',
    sourceDir,
    SANDBOX_GIT_COMMON_OVERLAY,
  ])
}

function containerDevRuntimeReady(containerName, gitInfo) {
  if (!gitInfo) return true
  const sourceDir = gitInfo.isPrimary ? '/workspace/.git' : '/run/git/common'
  const result = runDocker(
    [
      'exec',
      containerName,
      'sh',
      '-eu',
      '-c',
      [
        'test "$GIT_COMMON_DIR" = "$1"',
        'test "$ORG_SANDBOX_GIT_COMMON_SOURCE" = "$2"',
        'test -d "$1"',
        'test "$ORG_SANDBOX_PLAN_REVISION" = "$3"',
      ].join(' && '),
      'sh',
      SANDBOX_GIT_COMMON_OVERLAY,
      sourceDir,
      SANDBOX_CONTAINER_PLAN_REVISION,
    ],
    { allowFailure: true }
  )
  return result.status === 0
}

async function initializeContainer({
  containerName,
  gitInfo,
  slot,
  repo,
  githubToken,
}) {
  initializeGitCommonOverlay(containerName, gitInfo)
  await dockerWriteFile(containerName, '/tmp/org-sandbox-bin/gh', GH_WRAPPER, '0700')
  await dockerWriteFile(
    containerName,
    '/tmp/org-sandbox-bin/git-credential-helper',
    GIT_CREDENTIAL_HELPER,
    '0700'
  )

  if (slot > 0) {
    const now = new Date().toISOString()
    const registry = {
      version: 1,
      slots: {
        [String(slot)]: {
          worktreePath: '/workspace',
          branch: gitInfo.branch || '',
          acquiredAt: now,
          updatedAt: now,
        },
      },
    }
    await dockerWriteFile(
      containerName,
      `/run/secrets/worktree-env/slots/${repo.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`,
      `${JSON.stringify(registry, null, 2)}\n`,
      '0600'
    )
  }

  if (githubToken) {
    await dockerWriteFile(containerName, '/run/secrets/gh-token', githubToken.token, '0600')
  }
}

function stopIngressProxy(name, { quiet = false } = {}) {
  if (!name) return
  try {
    runSandboxScript(INGRESS_PROXY_SCRIPT, ['down', '--name', name])
  } catch (error) {
    dockerRemoveForce(name)
    if (!quiet) process.stderr.write(`org-sandbox: ${error.message}\n`)
  }
}

async function ensureDevEnvBridge(containerName, { repo }) {
  if (!['podverse', 'metaboost'].includes(repo)) return null
  const port = resolveDevEnvPort(process.env)
  const host = resolveDevEnvHost(process.env)
  const scriptPath = DEFAULT_DEV_ENV_BRIDGE_SCRIPT_PATH
  await dockerWriteFile(containerName, scriptPath, buildDevEnvBridgeScript(), '0700')
  const probe = runDocker(
    [
      'exec',
      containerName,
      'sh',
      '-eu',
      '-c',
      buildDevEnvBridgeProbeCommand({ port }),
    ],
    { allowFailure: true }
  )
  if (probe.status === 0) return { port, host }
  runDocker(
    [
      'exec',
      containerName,
      'sh',
      '-eu',
      '-c',
      buildDevEnvBridgeCleanupCommand(),
    ],
    { allowFailure: true }
  )
  dockerExecDetached(containerName, [
    'node',
    scriptPath,
    String(port),
    host,
    String(port),
  ])
  return { port, host }
}

function cleanupEmptyNodeModulesDirs(entries) {
  if (!Array.isArray(entries)) return
  for (const entry of entries) {
    const hostPath = entry?.hostPath
    if (!hostPath) continue
    try {
      if (fs.statSync(hostPath).isDirectory()) fs.rmdirSync(hostPath)
    } catch {
      // Keep non-empty directories (for example macOS-native mobile deps).
    }
  }
}

function devStackStopShell() {
  return buildDevStopShellCommand({ pidPath: buildDevPidPath() })
}

async function stopDevProcess(containerName) {
  if (!containerName) return
  if (!dockerContainerRunning(containerName)) return
  runDocker(
    ['exec', containerName, 'sh', '-lc', devStackStopShell()],
    { allowFailure: true }
  )
}

function stopDevIngressRelays(state, { quiet = true } = {}) {
  if (!state) return
  const names = new Set()
  if (state.devIngressProxyName) names.add(state.devIngressProxyName)
  if (state.id) names.add(devIngressProxyNameForSession(state.id))
  for (const name of names) stopIngressProxy(name, { quiet })
}

function assertNoSessionPortConflict(port, excludeSessionIds = []) {
  const excluded = new Set(excludeSessionIds.filter(Boolean))
  const conflict = findConflictingSessionForPort(listSessionStates(process.env), port, {
    isSessionActive: (session) => {
      if (excluded.has(session.id)) return false
      return (
        dockerContainerRunning(session.containerName) ||
        Boolean(session.ingressProxyName && dockerContainerRunning(session.ingressProxyName))
      )
    },
  })
  if (conflict) {
    throw new Error(
      `Port 127.0.0.1:${port} is already assigned to running org-sandbox session ${conflict.id} (${conflict.worktreePath}); choose a different port or stop that session first`
    )
  }
}

async function ensureIngressProxy({
  sessionId,
  containerName,
  port,
  ingressProxyName,
  ingressImage = getIngressProxyImageName(process.env),
}) {
  if (!dockerImageExists(ingressImage)) {
    throw new Error(
      `Ingress proxy image ${ingressImage} is missing; build it first with ./sandbox/ingress-proxy/ingress-proxy.sh build`
    )
  }
  assertNoSessionPortConflict(port, [sessionId])
  stopIngressProxy(ingressProxyName, { quiet: true })
  await assertLocalPortAvailable(port)
  const ingressArgs = buildIngressProxyArgs({
    ingressProxyName,
    targetContainerName: containerName,
    port,
    sessionId,
    image: ingressImage,
    internalNetwork: INTERNAL_SANDBOX_NETWORK,
    ingressNetwork: INGRESS_PROXY_NETWORK,
  })
  runSandboxScript(INGRESS_PROXY_SCRIPT, ingressArgs)
}

async function stopSession(state, { quiet = false, env = process.env } = {}) {
  if (!state) return
  if (Number.isInteger(state.refresherPid) && state.refresherPid > 0) {
    try {
      process.kill(state.refresherPid, 'SIGTERM')
    } catch {
      // Refresher may already have exited.
    }
  }
  const relayNames = new Set()
  if (state.ingressProxyName) relayNames.add(state.ingressProxyName)
  if (state.brokerBridgeName) relayNames.add(state.brokerBridgeName)
  if (state.devIngressProxyName) relayNames.add(state.devIngressProxyName)
  if (state.id) {
    relayNames.add(ingressProxyNameForSession(state.id))
    relayNames.add(brokerBridgeNameForSession(state.id))
    relayNames.add(devIngressProxyNameForSession(state.id))
  }
  for (const relayName of relayNames) {
    stopIngressProxy(relayName, { quiet })
  }
  if (state.containerName) dockerRemoveForce(state.containerName)
  cleanupEmptyNodeModulesDirs(state.nodeModules)
  if (state.proxyName) {
    try {
      runSandboxScript(EGRESS_PROXY_SCRIPT, ['down', '--name', state.proxyName])
    } catch (error) {
      if (!quiet) process.stderr.write(`org-sandbox: ${error.message}\n`)
    }
  }
  if (state.id) {
    deleteSessionState(state.id, env)
    saveStoppedSessionState(state, env)
    appendLifecycleLog('stopped', state, { env })
  }
  if (!quiet) {
    process.stdout.write(`Stopped org-sandbox session ${state.id} (${state.worktreePath})\n`)
  }
}

async function cmdUp(opts, internal = {}) {
  const repo = normalizeRepoName(opts.repo)
  const profile = getSandboxProfile(repo)
  const gitInfo = inspectWorktree(opts.worktree)
  const worktreePath = gitInfo.worktreePath
  const allowDomains = validateAllowedDomains(opts.allowDomains)

  const rawGithubAppPath = String(process.env.AGENT_GITHUB_APP_PATH || '').trim()
  const githubAppPath = rawGithubAppPath ? validateAgentAppPath(rawGithubAppPath) : ''

  const image = getSandboxImageName(process.env)
  if (!dockerImageExists(image)) {
    throw new Error(
      `Sandbox image ${image} is missing; build it first with ./sandbox/image/build.sh`
    )
  }
  const proxyImage = process.env.EGRESS_PROXY_IMAGE || 'org-sandbox-egress-proxy:local'
  if (!dockerImageExists(proxyImage)) {
    throw new Error(
      `Egress proxy image ${proxyImage} is missing; build it first with ./sandbox/egress-proxy/egress-proxy.sh build`
    )
  }
  const ingressImage = getIngressProxyImageName(process.env)
  if ((opts.servePort || opts.brokerPort) && !dockerImageExists(ingressImage)) {
    throw new Error(
      `Ingress proxy image ${ingressImage} is missing; build it first with ./sandbox/ingress-proxy/ingress-proxy.sh build`
    )
  }
  if (profile.backingNetwork && !dockerNetworkExists(profile.backingNetwork)) {
    if (internal.ensureBackingNetwork) {
      dockerCreateNetworkIfMissing(profile.backingNetwork)
    } else {
      throw new Error(
        `Shared backing Docker network ${profile.backingNetwork} is missing; start the ${repo} local infra stack first`
      )
    }
  }

  const gitIdentity = getHostGitIdentity(worktreePath)
  const acquired = acquireWorktreeSlot({ worktreePath, repo: profile.repo, env: process.env })
  const slot = acquired.slot
  const slotEnv = acquired.env
  const envResult = materializeWorktreeEnv({
    worktreePath,
    repo: profile.repo,
    profile,
    homeDir: hostHomeDir(),
    slotEnv,
    logger: (message) => process.stderr.write(`org-sandbox: ${message}\n`),
  })
  const { uid, gid } = getImageUserIds(image)
  const devEnvPort = internal.devEnvPort ?? resolveDevEnvPort(process.env)
  const nodeModuleSpecs = internal.devVolumes
    ? buildNodeModulesSpecs({ repo: profile.repo, worktreePath })
    : []
  for (const spec of nodeModuleSpecs) {
    dockerVolumeCreate(spec.volumeName, spec.labels)
  }
  if (nodeModuleSpecs.length > 0) {
    dockerEnsureVolumeOwnership({
      image,
      uid,
      gid,
      volumes: nodeModuleSpecs.map((spec) => spec.volumeName),
    })
  }
  const nodeModulesMounts = buildNodeModulesMounts(nodeModuleSpecs)

  let devSecrets = {}
  let devSecretKeys = []
  if (opts.withDevSecrets) {
    devSecrets = loadDevSecrets({ repo: profile.repo, profile, env: process.env })
    devSecretKeys = Object.keys(devSecrets).sort()
    assertSafeDevSecretKeys(devSecretKeys)
  }

  const githubToken = githubAppPath
    ? mintGithubToken({
        repo: profile.githubRepo,
        openbaoPath: githubAppPath,
        env: process.env,
      })
    : null
  if (!githubAppPath) {
    process.stderr.write(
      'org-sandbox: AGENT_GITHUB_APP_PATH is not set; GitHub App token injection disabled\n'
    )
  }

  const sessionId = makeSessionId({ repo: profile.repo, slot, worktreePath })
  const containerName = containerNameForSession(sessionId)
  const proxyName = proxyNameForSession(sessionId)
  const ingressProxyName = opts.servePort ? ingressProxyNameForSession(sessionId) : null
  const brokerBridgeName = opts.brokerPort ? brokerBridgeNameForSession(sessionId) : null

  const existing =
    loadSessionState(sessionId, process.env) ||
    findSessionByWorktree(worktreePath, process.env)

  if (opts.servePort) {
    assertNoSessionPortConflict(opts.servePort, [sessionId, existing?.id])
  }

  const reuseExistingRunning = Boolean(
    existing && existing.containerName && dockerContainerRunning(existing.containerName)
  )
  if (!opts.brokerPort && !reuseExistingRunning) {
    assertHostMemoryAvailable({ env: process.env })
  }

  if (existing) await stopSession(existing, { quiet: true })

  if (opts.servePort) {
    await assertLocalPortAvailable(opts.servePort)
  }

  let capacityLease = null
  if (!opts.brokerPort) {
    capacityLease = reserveLocalSandboxSlot({
      env: process.env,
      sessionId,
      containerName,
      worktreePath,
      skipMemoryCheck: true,
    })
  }

  let proxyStarted = false
  let containerStarted = false
  let ingressProxyStarted = false
  let brokerBridgeStarted = false
  try {
    const proxyArgs = [
      'up',
      '--name',
      proxyName,
      '--internal-network',
      INTERNAL_SANDBOX_NETWORK,
      '--egress-network',
      EGRESS_PROXY_NETWORK,
      '--image',
      proxyImage,
    ]
    for (const domain of allowDomains) proxyArgs.push('--allow-domain', domain)
    runSandboxScript(EGRESS_PROXY_SCRIPT, proxyArgs)
    proxyStarted = true

    if (opts.brokerPort && brokerBridgeName) {
      const bridgeArgs = buildBrokerBridgeArgs({
        brokerBridgeName,
        brokerPort: opts.brokerPort,
        sessionId,
        image: ingressImage,
        internalNetwork: INTERNAL_SANDBOX_NETWORK,
        ingressNetwork: INGRESS_PROXY_NETWORK,
      })
      runSandboxScript(INGRESS_PROXY_SCRIPT, bridgeArgs)
      brokerBridgeStarted = true
    }

    const plan = buildContainerRunPlan({
      containerName,
      image,
      worktreePath,
      gitInfo,
      profile,
      slot,
      slotEnv,
      gitIdentity,
      containerUid: uid,
      containerGid: gid,
      proxyName,
      devSecretKeys,
      servePort: opts.servePort ?? null,
      brokerPort: opts.brokerPort ?? null,
      brokerBridgeName,
      nodeModulesMounts,
      devEnvPort,
      homeDir: hostHomeDir(),
    })

    runDocker(plan.args, { extraEnv: devSecrets })
    containerStarted = true
    waitForContainerRunning(containerName)

    if (profile.backingNetwork) {
      dockerConnectNetwork(containerName, profile.backingNetwork)
    }

    await initializeContainer({
      containerName,
      gitInfo,
      slot,
      repo: profile.repo,
      githubToken,
    })
    await ensureDevEnvBridge(containerName, { repo: profile.repo })

    if (!(await importOpenCodeAuthToContainer(containerName))) {
      process.stderr.write(
        `org-sandbox: OpenCode provider auth file not found at ${getOpenCodeAuthPath(process.env)}; run org-sandbox export-opencode-auth --worktree <path> from an authenticated sandbox to seed it\n`
      )
    }

    if (opts.brokerPort) {
      const brokerTokenPath = path.join(getSandboxStateDir(process.env), 'broker.token')
      if (fs.existsSync(brokerTokenPath)) {
        const brokerToken = fs.readFileSync(brokerTokenPath, 'utf8').trim()
        if (brokerToken) {
          await dockerWriteFile(containerName, '/run/secrets/broker-token', brokerToken, '0600')
        }
      }
    }

    if (opts.servePort && ingressProxyName) {
      const ingressArgs = buildIngressProxyArgs({
        ingressProxyName,
        targetContainerName: containerName,
        port: opts.servePort,
        sessionId,
        image: ingressImage,
        internalNetwork: INTERNAL_SANDBOX_NETWORK,
        ingressNetwork: INGRESS_PROXY_NETWORK,
      })
      runSandboxScript(INGRESS_PROXY_SCRIPT, ingressArgs)
      ingressProxyStarted = true
    }

    const now = new Date().toISOString()
    const lifecycle = resolveUpLifecycleMetadata(opts, internal)
    const state = {
      version: 1,
      id: sessionId,
      containerName,
      proxyName,
      ingressProxyName,
      brokerBridgeName,
      repo: profile.repo,
      slot,
      mode: 'local',
      worktreePath,
      branch: gitInfo.branch,
      servePort: opts.servePort ?? null,
      brokerPort: opts.brokerPort ?? null,
      ...lifecycle,
      allowDomains,
      materializedEnvFiles: envResult.written.length,
      devSecretsInjected: devSecretKeys.length,
      nodeModules:
        nodeModuleSpecs.length > 0
          ? nodeModuleSpecs.map((spec) => ({
              relativePath: spec.relativePath,
              volumeName: spec.volumeName,
              targetPath: spec.targetPath,
              hostPath: spec.hostPath,
              ownedBy: 'container',
            }))
          : null,
      dev: null,
      devIngressProxyName: null,
      ...sessionObservabilityFields({
        githubTokenInjected: Boolean(githubToken),
        githubTokenExpiresAt: githubToken
          ? new Date(githubToken.expiresAtMs).toISOString()
          : null,
        githubTokenRefreshedAt: githubToken
          ? new Date(githubToken.mintedAtMs).toISOString()
          : null,
      }),
      refresherPid: githubToken
        ? startTokenRefresher({
            sessionId,
            container: containerName,
            repo: profile.githubRepo,
            openbaoPath: githubAppPath,
          })
        : null,
      createdAt: now,
      updatedAt: now,
      lastActivityAt: now,
    }
    const savedState = saveSessionState(state, process.env)
    deleteStoppedSessionState(sessionId, process.env)
    deleteStoppedSessionStatesForWorktree(worktreePath, process.env)
    appendLifecycleLog('created', savedState, { env: process.env })

    const outputLines = [
      `Started org-sandbox session ${sessionId}`,
      `  container: ${containerName}`,
      `  repo: ${profile.repo} (slot ${slot}, mode local)`,
      `  worktree: ${worktreePath}`,
      `  materialized env files: ${envResult.written.length}`,
      `  dev secrets injected: ${devSecretKeys.length}`,
      `  GitHub App token: ${githubToken ? 'injected (1h, refresh hook active)' : 'disabled'}`,
    ]
    if (nodeModuleSpecs.length > 0) {
      outputLines.push(
        `  node_modules: ${nodeModuleSpecs.length} container-owned Linux volume(s)`
      )
    }
    if (opts.servePort && ingressProxyName) {
      outputLines.push(`  GUI ingress: http://127.0.0.1:${opts.servePort} (via ${ingressProxyName})`)
    }
    if (opts.brokerPort && brokerBridgeName) {
      outputLines.push(`  broker bridge: http://${brokerBridgeName}:${opts.brokerPort}`)
    }
    process.stdout.write(`${outputLines.join('\n')}\n`)
  } catch (error) {
    if (ingressProxyStarted && ingressProxyName) {
      stopIngressProxy(ingressProxyName, { quiet: true })
    }
    if (brokerBridgeStarted && brokerBridgeName) {
      stopIngressProxy(brokerBridgeName, { quiet: true })
    }
    if (containerStarted) dockerRemoveForce(containerName)
    if (proxyStarted) {
      try {
        runSandboxScript(EGRESS_PROXY_SCRIPT, ['down', '--name', proxyName])
      } catch {
        // Preserve the original failure.
      }
    }
    deleteSessionState(sessionId, process.env)
    throw error
  } finally {
    capacityLease?.release()
  }
}


async function ensureDevContainer({ repo, worktreePath, opts = {} }) {
  const gitInfo = inspectWorktree(worktreePath)
  const existing = findSessionByWorktree(gitInfo.worktreePath, process.env)
  const resolvedRepo = normalizeRepoName(repo || existing?.repo || gitInfo.repoName)
  if (
    existing &&
    existing.repo === resolvedRepo &&
    dockerContainerRunning(existing.containerName) &&
    Array.isArray(existing.nodeModules) &&
    existing.nodeModules.length > 0 &&
    containerDevRuntimeReady(existing.containerName, gitInfo)
  ) {
    const image = getSandboxImageName(process.env)
    const { uid, gid } = getImageUserIds(image)
    const volumes = existing.nodeModules
      .map((entry) => entry?.volumeName)
      .filter((volumeName) => Boolean(volumeName))
    if (volumes.length > 0) {
      dockerEnsureVolumeOwnership({ image, uid, gid, volumes })
    }
    await ensureDevEnvBridge(existing.containerName, { repo: resolvedRepo })
    const updated = saveSessionState(applyDevLifecycle(existing), process.env)
    return { state: updated, gitInfo, repo: resolvedRepo }
  }
  await cmdUp(
    {
      repo: resolvedRepo,
      worktree: gitInfo.worktreePath,
      allowDomains: opts.allowDomains || [],
      withDevSecrets: Boolean(opts.withDevSecrets),
    },
    { devVolumes: true, ensureBackingNetwork: true }
  )
  const state = findSessionByWorktree(gitInfo.worktreePath, process.env)
  if (!state) {
    throw new Error(`Failed to start org-sandbox session for ${gitInfo.worktreePath}`)
  }
  return { state, gitInfo, repo: resolvedRepo }
}

async function runDepsEnsure(state, { worktreePath, refresh = false } = {}) {
  if (!dockerContainerRunning(state.containerName)) {
    throw new Error(`Sandbox container ${state.containerName} is not running`)
  }
  if (!refresh) {
    const checkCommand = nodeModulesInstalledShellCheck({ worktreePath })
    const check = runDocker(
      ['exec', state.containerName, 'sh', '-lc', `cd /workspace && ${checkCommand}`],
      { allowFailure: true }
    )
    if (check.status === 0) {
      const latest = loadSessionState(state.id, process.env) || state
      if (latest.nodeModules && latest.nodeModules.length > 0) {
        process.stdout.write(
          `Linux node_modules are current in ${state.containerName} (${latest.nodeModules.length} container-owned volume(s))\n`
        )
      }
      touchSessionState(latest, process.env)
      return false
    }
  }
  const installCommand = containerDepsInstallCommand({ worktreePath })
  process.stdout.write(
    `Installing Linux node_modules inside ${state.containerName}: ${installCommand}\n`
  )
  const code = dockerExecInteractive(state.containerName, [
    'sh',
    '-lc',
    buildDepsInstallShellCommand({ worktreePath }),
  ])
  if (code !== 0) {
    throw new Error(`Container dependency install failed with exit code ${code}`)
  }
  const latest = loadSessionState(state.id, process.env) || state
  const now = new Date().toISOString()
  saveSessionState(
    {
      ...latest,
      nodeModulesInstalledAt: now,
      lastActivityAt: now,
    },
    process.env
  )
  return true
}

async function cmdDeps(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  const { state, repo } = await ensureDevContainer({
    repo: opts.repo,
    worktreePath: gitInfo.worktreePath,
  })
  await runDepsEnsure(state, {
    worktreePath: gitInfo.worktreePath,
    refresh: Boolean(opts.refresh),
  })
  const latest = loadSessionState(state.id, process.env) || state
  const count = Array.isArray(latest.nodeModules) ? latest.nodeModules.length : 0
  process.stdout.write(
    `Node modules are container-owned in ${state.containerName} (${count} Linux volume(s)); host worktree node_modules is not populated.\n`
  )
}

async function ensureDevIngressRelays({ state, ports }) {
  const ingressImage = getIngressProxyImageName(process.env)
  if (!dockerImageExists(ingressImage)) {
    throw new Error(
      `Ingress proxy image ${ingressImage} is missing; build it first with ./sandbox/ingress-proxy/ingress-proxy.sh build`
    )
  }
  const devProxyName = devIngressProxyNameForSession(state.id)
  if (state.devIngressProxyName) {
    stopIngressProxy(state.devIngressProxyName, { quiet: true })
  }
  stopIngressProxy(devProxyName, { quiet: true })
  if (!ports || ports.length === 0) return null
  for (const port of ports) {
    await assertLocalPortAvailable(port.port)
  }
  const args = buildMultiIngressProxyArgs({
    ingressProxyName: devProxyName,
    targetContainerName: state.containerName,
    forwards: ports.map((port) => ({
      listenPort: port.port,
      targetPort: port.targetPort,
    })),
    sessionId: state.id,
    image: ingressImage,
    internalNetwork: INTERNAL_SANDBOX_NETWORK,
    ingressNetwork: INGRESS_PROXY_NETWORK,
  })
  runSandboxScript(INGRESS_PROXY_SCRIPT, args)
  return devProxyName
}

function isDevProcessAlive(containerName) {
  if (!dockerContainerRunning(containerName)) return false
  const pid = shellQuoteSafe(buildDevPidPath())
  const result = runDocker(
    [
      'exec',
      containerName,
      'sh',
      '-eu',
      '-c',
      `p=$(cat ${pid} 2>/dev/null || true); test -n "$p" && kill -0 "$p" 2>/dev/null`,
    ],
    { allowFailure: true }
  )
  return result.status === 0
}

function shellQuoteSafe(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`
}

async function cmdDevUp(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  const repo = normalizeRepoName(opts.repo)
  const profileName = normalizeDevProfile(opts.profile || 'all')
  const profile = getSandboxProfile(repo)
  const commandInfo = resolveDevProfileCommand(repo, profileName, {
    commandOverride: opts.devCommandOverride,
  })
  const { state } = await ensureDevContainer({
    repo,
    worktreePath: gitInfo.worktreePath,
    opts: {
      allowDomains: opts.allowDomains,
      withDevSecrets: opts.withDevSecrets,
    },
  })
  await runDepsEnsure(state, {
    worktreePath: gitInfo.worktreePath,
    refresh: false,
  })
  await ensureDevEnvBridge(state.containerName, { repo })
  const slotEnv = computeSlotEnv(repo, state.slot)
  const ports = selectPublishedPorts(profile, slotEnv)
  await stopDevProcess(state.containerName)
  const devProxyName = await ensureDevIngressRelays({ state, ports })
  const logPath = buildDevLogPath()
  const pidPath = buildDevPidPath()
  const startedAt = new Date().toISOString()

  const persistDevState = (extra = {}) => {
    const latest = loadSessionState(state.id, process.env) || state
    return saveSessionState(
      {
        ...applyDevLifecycle(latest),
        devIngressProxyName: devProxyName,
        dev: {
          profile: profileName,
          command: commandInfo.command,
          description: commandInfo.description,
          running: true,
          detached: Boolean(opts.detach),
          logPath,
          pidPath,
          ports,
          urls: ports.map((port) => port.url),
          startedAt,
          ...extra,
        },
      },
      process.env
    )
  }

  if (opts.detach) {
    persistDevState()
    dockerExecDetached(state.containerName, [
      'sh',
      '-lc',
      buildDevStartShellCommand({
        command: commandInfo.command,
        logPath,
        pidPath,
      }),
    ])
    await sleep(500)
    if (!isDevProcessAlive(state.containerName)) {
      const logTail = getDevLogTail(state.containerName, 40)
      throw new Error(
        `Dev command exited immediately in ${state.containerName}: ${commandInfo.command}\n${logTail}`
      )
    }
    const latest = loadSessionState(state.id, process.env) || state
    saveSessionState(
      {
        ...applyDevLifecycle(latest),
        dev: { ...(latest.dev || {}), running: true },
      },
      process.env
    )
    process.stdout.write(
      [
        `Started dev stack (${profileName}) in ${state.containerName}`,
        `  repo: ${repo} (slot ${state.slot})`,
        `  worktree: ${gitInfo.worktreePath}`,
        `  command: ${commandInfo.command}`,
        `  logs: org-sandbox dev logs --worktree ${gitInfo.worktreePath}`,
        formatPublishedPorts(ports).trimEnd(),
      ].join('\n') + '\n'
    )
    return
  }

  persistDevState()
  process.stdout.write(
    [
      `Running dev stack (${profileName}) in ${state.containerName}`,
      `  command: ${commandInfo.command}`,
      formatPublishedPorts(ports).trimEnd(),
    ].join('\n') + '\n'
  )
  const script =
    'set -o pipefail; cd /workspace && eval "$1" 2>&1 | tee "$2"'
  try {
    dockerExecInteractive(state.containerName, [
      'bash',
      '-lc',
      script,
      'sh',
      commandInfo.command,
      logPath,
    ])
  } finally {
    await stopDevProcess(state.containerName)
    stopDevIngressRelays(state, { quiet: true })
    const latest = loadSessionState(state.id, process.env)
    if (latest) {
      saveSessionState(
        {
          ...applyDevLifecycle(latest),
          dev: null,
          devIngressProxyName: null,
        },
        process.env
      )
    }
  }
}

function getDevLogTail(containerName, lines = 200) {
  const logPath = shellQuoteSafe(buildDevLogPath())
  const result = runDocker(
    [
      'exec',
      containerName,
      'sh',
      '-lc',
      `if [ -f ${logPath} ]; then tail -n ${Number(lines) || 200} ${logPath}; else echo "No dev log at ${buildDevLogPath()}"; fi`,
    ],
    { allowFailure: true }
  )
  return String(result.stdout || result.stderr || '').trimEnd()
}

async function cmdDevLogs(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  const state = findSessionByWorktree(gitInfo.worktreePath, process.env)
  if (!state) {
    throw new Error(`No org-sandbox session found for ${gitInfo.worktreePath}`)
  }
  if (!dockerContainerRunning(state.containerName)) {
    throw new Error(`Sandbox container ${state.containerName} is not running`)
  }
  const lines = opts.lines || 200
  const output = getDevLogTail(state.containerName, lines)
  process.stdout.write(output ? `${output}\n` : '')
}

function devStatusText(state) {
  const dev = state.dev || null
  const containerRunning = dockerContainerRunning(state.containerName)
  const alive = containerRunning && isDevProcessAlive(state.containerName)
  const ports = Array.isArray(dev?.ports) ? dev.ports : []
  const lines = [
    `Dev stack for ${state.repo} (slot ${state.slot})`,
    `  container: ${state.containerName} (${dockerContainerStatus(state.containerName)})`,
    `  worktree: ${state.worktreePath}`,
    `  profile: ${dev?.profile || '-'}`,
    `  command: ${dev?.command || '-'}`,
    `  status: ${alive ? 'running' : containerRunning ? 'stopped' : 'container missing'}`,
    `  logs: ${dev?.logPath || buildDevLogPath()}`,
  ]
  if (dev?.startedAt) lines.push(`  started: ${dev.startedAt}`)
  if (ports.length > 0) {
    lines.push(formatPublishedPorts(ports).trimEnd())
  } else {
    lines.push('  published ports: none')
  }
  return `${lines.join('\n')}\n`
}

async function cmdDevStatus(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  const state = findSessionByWorktree(gitInfo.worktreePath, process.env)
  if (!state) {
    process.stdout.write(`No org-sandbox session found for ${gitInfo.worktreePath}\n`)
    return
  }
  process.stdout.write(devStatusText(state))
}

async function cmdDevPorts(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  const state = findSessionByWorktree(gitInfo.worktreePath, process.env)
  if (!state) {
    throw new Error(`No org-sandbox session found for ${gitInfo.worktreePath}`)
  }
  const ports = Array.isArray(state.dev?.ports) ? state.dev.ports : []
  process.stdout.write(formatPublishedPorts(ports, { json: opts.json }))
}

async function cmdDevDown(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  const state = findSessionByWorktree(gitInfo.worktreePath, process.env)
  if (!state) {
    process.stdout.write(`No org-sandbox session found for ${gitInfo.worktreePath}\n`)
    return
  }
  await stopDevProcess(state.containerName)
  stopDevIngressRelays(state, { quiet: true })
  const latest = loadSessionState(state.id, process.env) || state
  saveSessionState(
    {
      ...latest,
      dev: null,
      devIngressProxyName: null,
      lastActivityAt: new Date().toISOString(),
    },
    process.env
  )
  process.stdout.write(
    `Stopped dev stack for ${state.repo} (${state.containerName}); container remains running\n`
  )
}

async function cmdCleanupWorktree(opts) {
  let target = path.resolve(opts.worktree)
  try {
    target = fs.realpathSync(target)
  } catch {
    // Worktree may already be removed; the label stores its canonical path.
  }
  const volumes = dockerListVolumesByLabels({
    'org.podverse.sandbox.node_modules': '1',
    'org.podverse.sandbox.worktree': target,
  })
  let removed = 0
  for (const volume of volumes) {
    if (dockerRemoveVolume(volume)) {
      removed += 1
    } else {
      process.stderr.write(`org-sandbox: warning: could not remove volume ${volume}\n`)
    }
  }
  if (removed > 0) {
    process.stdout.write(`Removed ${removed} container node_modules volume(s)\n`)
  } else {
    process.stdout.write('No container node_modules volumes to remove\n')
  }
}
async function cmdExec(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  const state = findSessionByWorktree(gitInfo.worktreePath, process.env)
  if (!state) {
    throw new Error(
      `No org-sandbox session found for ${gitInfo.worktreePath}; run org-sandbox up first`
    )
  }
  if (!dockerContainerRunning(state.containerName)) {
    throw new Error(`Sandbox container ${state.containerName} is not running`)
  }
  touchSessionState(state, process.env)
  let heavyLease = null
  if (opts.heavy) {
    heavyLease = await acquireHeavyToken({
      env: process.env,
      label: `org-sandbox exec ${gitInfo.worktreePath}`,
      onWait(limit) {
        process.stderr.write(
          `[org-sandbox] Waiting for a heavy-work concurrency slot (limit: ${limit}; configure SANDBOX_MAX_HEAVY_JOBS or WORKTREE_MAX_CONCURRENT_E2E in ~/.config/podverse-org/workstation.env)...\n`
        )
      },
    })
  }
  try {
    const code = dockerExecInteractive(state.containerName, opts.commandArgs)
    if (code !== 0) process.exitCode = code
  } finally {
    heavyLease?.release()
  }
}

async function cmdRefreshEnv(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  const state = findSessionByWorktree(gitInfo.worktreePath, process.env)
  const repo = normalizeRepoName(opts.repo || state?.repo || gitInfo.repoName)
  const profile = getSandboxProfile(repo)
  let slotEnv
  if (state && Number.isInteger(state.slot)) {
    slotEnv = computeSlotEnv(repo, state.slot)
  } else {
    slotEnv = acquireWorktreeSlot({
      worktreePath: gitInfo.worktreePath,
      repo: profile.repo,
      env: process.env,
    }).env
  }
  const result = materializeWorktreeEnv({
    worktreePath: gitInfo.worktreePath,
    repo: profile.repo,
    profile,
    homeDir: hostHomeDir(),
    slotEnv,
    logger: (message) => process.stderr.write(`org-sandbox: ${message}\n`),
  })
  if (state) {
    if (dockerContainerRunning(state.containerName)) {
      await ensureDevEnvBridge(state.containerName, { repo: profile.repo })
    }
    const now = new Date().toISOString()
    saveSessionState(
      {
        ...state,
        materializedEnvFiles: result.written.length,
        refreshedEnvAt: now,
        lastActivityAt: now,
      },
      process.env
    )
  }
  if (result.missingSource) {
    process.stdout.write(
      `No host overrides directory found at ${result.overridesSourceDir}\n`
    )
    return
  }
  process.stdout.write(
    `Materialized ${result.written.length} .env file(s) into ${result.overridesTargetDir}\n`
  )
}
async function importOpenCodeAuthToContainer(containerName) {
  const auth = readOpenCodeAuthFile(process.env)
  if (!auth) return false
  await dockerWriteFile(containerName, '/run/secrets/opencode-auth.json', auth.content, '0600')
  try {
    runDocker([
      'exec',
      containerName,
      'opencode',
      'auth',
      'import',
      '/run/secrets/opencode-auth.json',
    ])
  } catch (error) {
    throw new Error(`OpenCode auth import failed: ${error.message}`)
  } finally {
    runDocker(['exec', containerName, 'sh', '-c', 'rm -f /run/secrets/opencode-auth.json'], {
      allowFailure: true,
    })
  }
  return true
}

async function cmdExportOpenCodeAuth(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  const state = findSessionByWorktree(gitInfo.worktreePath, process.env)
  if (!state) {
    throw new Error(`No org-sandbox session found for ${gitInfo.worktreePath}`)
  }
  if (!dockerContainerRunning(state.containerName)) {
    throw new Error(`Sandbox container ${state.containerName} is not running`)
  }
  const result = runDocker([
    'exec',
    state.containerName,
    'opencode',
    'auth',
    'export',
    'opencode',
  ])
  const file = writeOpenCodeAuthFile(result.stdout, process.env)
  process.stdout.write(`Exported OpenCode provider auth to ${file}\n`)
}

async function cmdRefreshToken(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  const state = findSessionByWorktree(gitInfo.worktreePath, process.env)
  if (!state) {
    throw new Error(
      `No org-sandbox session found for ${gitInfo.worktreePath}; run org-sandbox up first`
    )
  }
  if (!dockerContainerRunning(state.containerName)) {
    throw new Error(
      `Sandbox container ${state.containerName} is not running; run org-sandbox up first`
    )
  }
  const repo = opts.repo || state.repo || gitInfo.repoName
  const profile = getSandboxProfile(repo)
  const rawGithubAppPath = String(process.env.AGENT_GITHUB_APP_PATH || '').trim()
  const githubAppPath = validateAgentAppPath(rawGithubAppPath)
  let minted
  try {
    minted = mintGithubToken({
      repo: profile.githubRepo,
      openbaoPath: githubAppPath,
    })
  } catch (error) {
    saveSessionState(
      {
        ...applyRefreshFailure(state, error),
        lastActivityAt: new Date().toISOString(),
      },
      process.env
    )
    throw error
  }
  dockerWriteFile(state.containerName, '/run/secrets/gh-token', minted.token, '0600')
  saveSessionState(
    {
      ...applyRefreshSuccess(state, minted),
      lastActivityAt: new Date().toISOString(),
    },
    process.env
  )
  process.stdout.write(
    `Refreshed GitHub App token in ${state.containerName} (expires ${new Date(minted.expiresAtMs).toISOString()})\n`
  )
}

async function cmdDown(opts) {
  let worktreePath = path.resolve(opts.worktree)
  try {
    worktreePath = inspectWorktree(opts.worktree).worktreePath
  } catch {
    // A worktree can be removed while its container is still running.
  }
  const state = findSessionByWorktree(worktreePath, process.env)
  if (!state) {
    process.stdout.write(`No org-sandbox session found for ${worktreePath}\n`)
    return
  }
  await stopSession(state)
}

async function cmdStatus(opts) {
  const states = listSessionStates(process.env)
  const sessions = states.map((state) => ({
    id: state.id,
    containerName: state.containerName,
    proxyName: state.proxyName,
    ingressProxyName: state.ingressProxyName || null,
    ingressStatus: state.ingressProxyName ? dockerContainerStatus(state.ingressProxyName) : null,
    repo: state.repo,
    slot: state.slot,
    mode: state.mode || 'local',
    worktreePath: state.worktreePath,
    branch: state.branch || '',
    serveUrl: state.servePort ? `http://127.0.0.1:${state.servePort}` : null,
    status: dockerContainerStatus(state.containerName),
    devProfile: state.dev?.profile || null,
    devCommand: state.dev?.command || null,
    devRunning: Boolean(state.dev?.running),
    publishedPorts: (state.dev?.ports || []).map((port) => ({
      key: port.key,
      label: port.label,
      port: port.port,
      url: port.url,
    })),
    publishedUrls: (state.dev?.ports || []).map((port) => port.url),
    nodeModules: state.nodeModules
      ? {
          ownedBy: 'container',
          volumeCount: state.nodeModules.length,
          volumes: state.nodeModules,
        }
      : null,
    ...sessionObservabilityFields(state),
  }))
  if (opts.json) {
    process.stdout.write(`${JSON.stringify({ sessions }, null, 2)}\n`)
    return
  }
  if (sessions.length === 0) {
    process.stdout.write('No org-sandbox sessions.\n')
    return
  }
  const header = [
    'CONTAINER',
    'REPO',
    'SLOT',
    'MODE',
    'STATUS',
    'TOKEN EXPIRES',
    'REFRESH ERROR',
    'DEV',
    'URLS',
    'NODE_MODULES',
    'WORKTREE',
  ]
  const rows = sessions.map((session) => [
    session.containerName,
    session.repo,
    String(session.slot),
    session.mode,
    session.status,
    session.githubTokenExpiresAt || '-',
    session.lastRefreshError || '-',
    session.devProfile || '-',
    session.publishedUrls.length > 0 ? session.publishedUrls.join(',') : '-',
    session.nodeModules ? `container(${session.nodeModules.volumeCount})` : '-',
    session.worktreePath,
  ])
  const widths = header.map((col, index) =>
    Math.max(col.length, ...rows.map((row) => row[index].length))
  )
  const formatRow = (row) =>
    row
      .map((cell, index) =>
        index === row.length - 1 ? cell : cell.padEnd(widths[index])
      )
      .join('  ')
  process.stdout.write(`${formatRow(header)}\n`)
  for (const row of rows) process.stdout.write(`${formatRow(row)}\n`)
}

async function cmdServe(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  const state = findSessionByWorktree(gitInfo.worktreePath, process.env)
  if (!state) {
    throw new Error(
      `No org-sandbox session found for ${gitInfo.worktreePath}; run org-sandbox up --serve-port <port> first`
    )
  }
  if (!dockerContainerRunning(state.containerName)) {
    throw new Error(`Sandbox container ${state.containerName} is not running`)
  }
  await importOpenCodeAuthToContainer(state.containerName)
  const port = opts.port || state.servePort
  if (!port) {
    throw new Error(
      'No serve port configured for this sandbox; pass --port <port> or recreate with org-sandbox up --serve-port <port>'
    )
  }

  const ingressProxyName = state.ingressProxyName || ingressProxyNameForSession(state.id)
  const now = new Date().toISOString()
  const expectedBinding = `127.0.0.1:${port}`
  const ingressHealthy =
    dockerContainerRunning(ingressProxyName) &&
    Number(state.servePort) === Number(port) &&
    dockerContainerPort(ingressProxyName, port)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .includes(expectedBinding)

  if (!ingressHealthy) {
    if (state.ingressProxyName && state.ingressProxyName !== ingressProxyName) {
      stopIngressProxy(state.ingressProxyName, { quiet: true })
    }
    await ensureIngressProxy({
      sessionId: state.id,
      containerName: state.containerName,
      port,
      ingressProxyName,
    })
  }
  saveSessionState(
    {
      ...applyServeLifecycle(state, now),
      servePort: port,
      ingressProxyName,
    },
    process.env
  )

  let password = (dockerReadFile(state.containerName, OPENCODE_SERVE_PASSWORD_PATH) || '').trim()
  let alreadyReady = false
  if (password) {
    const existingProbe = await probeOpenCodeApi({ port, password })
    alreadyReady = existingProbe.ok
  }

  if (!alreadyReady) {
    // Stop any stale opencode serve bound to this port inside the sandbox container
    // before launching a clean instance with freshly generated credentials.
    runDocker(
      [
        'exec',
        state.containerName,
        'sh',
        '-c',
        `pkill -f "opencode serve .*--port ${port}( |$)" >/dev/null 2>&1 || true`,
      ],
      { allowFailure: true }
    )

    password = generateServePassword()
    dockerWriteFile(state.containerName, OPENCODE_SERVE_PASSWORD_PATH, `${password}\n`, '0600')

    const startScript =
      'OPENCODE_SERVER_PASSWORD="$(cat "$1")" exec opencode serve --hostname 0.0.0.0 --port "$2" >"$3" 2>&1'
    runDocker([
      'exec',
      '-d',
      state.containerName,
      'sh',
      '-eu',
      '-c',
      startScript,
      'sh',
      OPENCODE_SERVE_PASSWORD_PATH,
      String(port),
      OPENCODE_SERVE_LOG_PATH,
    ])

    await waitForOpenCodeServerReady({
      port,
      password,
      containerName: state.containerName,
      ingressProxyName,
      isContainerRunning: () => dockerContainerRunning(state.containerName),
      isIngressRunning: () => dockerContainerRunning(ingressProxyName),
      getFailureLogs: () => dockerReadFile(state.containerName, OPENCODE_SERVE_LOG_PATH) || '',
    })
  }

  const pairing = await requestPairingCode({ port, password })
  const serveUrl = `http://127.0.0.1:${port}`
  process.stdout.write(
    [
      `OpenCode server ready in ${state.containerName} at ${serveUrl} (via ${ingressProxyName})`,
      `One-time GUI pairing link (expires in ${pairing.expiresIn}s):`,
      `  ${pairing.pairUrl}`,
    ].join('\n') + '\n'
  )
  return {
    port,
    serveUrl,
    pairUrl: pairing.pairUrl,
    expiresIn: pairing.expiresIn,
    ingressProxyName,
    password,
  }
}

function defaultBaseRefForRepo(repo) {
  return repo === 'podverse' || repo === 'metaboost' || repo === 'partytime'
    ? 'origin/develop'
    : 'origin/main'
}

function resolvePrimaryRepoDir(repo) {
  const workspaceRoot = path.resolve(SANDBOX_DIR, '..', '..')
  const candidate = path.join(workspaceRoot, repo)
  if (fs.existsSync(path.join(candidate, '.git'))) return candidate
  const parentCandidate = path.resolve(SANDBOX_DIR, '..')
  if (repo === 'org-shared' && fs.existsSync(path.join(parentCandidate, '.git'))) {
    return parentCandidate
  }
  throw new Error(
    `Could not locate primary checkout for repo "${repo}" under ${workspaceRoot}; pass --worktree <path> explicitly`
  )
}

async function cmdSpawn(opts, { autoAllocateServePort = false } = {}) {
  const repo = normalizeRepoName(opts.repo)
  const profile = getSandboxProfile(repo)
  let worktreePath = opts.worktree ? path.resolve(opts.worktree) : null

  if (!worktreePath) {
    const primaryDir = resolvePrimaryRepoDir(repo)
    worktreePath = worktreePathForBranch(path.dirname(primaryDir), primaryDir, opts.branch)
    if (!fs.existsSync(worktreePath)) {
      const baseRef = opts.base || defaultBaseRefForRepo(repo)
      const rawGithubAppPath = String(process.env.AGENT_GITHUB_APP_PATH || '').trim()
      const githubAppPath = validateAgentAppPath(rawGithubAppPath)
      const minted = mintGithubToken({
        repo: profile.githubRepo,
        openbaoPath: githubAppPath,
      })
      const fetchResult = spawnSync(
        'git',
        [
          '-C',
          primaryDir,
          'fetch',
          `https://github.com/${profile.githubRepo}.git`,
          '+refs/heads/*:refs/remotes/origin/*',
          '+refs/tags/*:refs/tags/*',
        ],
        {
          encoding: 'utf8',
          timeout: 60000,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: buildGithubGitEnv(minted.token, process.env),
        }
      )
      if (fetchResult.error) {
        throw new Error(`git fetch origin failed: ${fetchResult.error.message}`)
      }
      if (fetchResult.status !== 0) {
        throw new Error(`git fetch origin failed: ${fetchResult.stderr || fetchResult.stdout}`)
      }
      fs.mkdirSync(path.dirname(worktreePath), { recursive: true })
      const addResult = spawnSync(
        'git',
        ['-C', primaryDir, 'worktree', 'add', '-b', opts.branch, worktreePath, baseRef],
        { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }
      )
      if (addResult.error) {
        throw new Error(`git worktree add failed: ${addResult.error.message}`)
      }
      if (addResult.status !== 0) {
        throw new Error(
          `git worktree add failed: ${addResult.stderr || addResult.stdout}`
        )
      }
      syncWorktreeSubmodules(worktreePath)
    }
  }

  let servePort = opts.servePort ?? null
  if (!servePort && autoAllocateServePort) {
    servePort = await allocateServePort({
      sessions: listSessionStates(process.env),
      isSessionActive: (s) =>
        dockerContainerRunning(s.containerName) ||
        Boolean(s.ingressProxyName && dockerContainerRunning(s.ingressProxyName)),
    })
  }

  await cmdUp(
    {
      repo,
      worktree: worktreePath,
      allowDomains: opts.allowDomains || [],
      withDevSecrets: Boolean(opts.withDevSecrets),
      servePort,
      brokerPort: null,
    },
    { origin: 'spawn' }
  )

  let serveResult = null
  if (servePort) {
    serveResult = await cmdServe({ worktree: worktreePath, port: servePort })
  }

  const state = findSessionByWorktree(worktreePath, process.env)
  let opencodeSessionId = null
  if (opts.prompt && state) {
    if (serveResult) {
      await archiveIdleOpenCodeSessions({
        port: serveResult.port,
        password: serveResult.password,
      }).catch(() => {})
      const created = await createOpenCodeSession({
        port: serveResult.port,
        password: serveResult.password,
        directory: '/workspace',
        title: `${repo}: ${opts.branch}`,
        model: { providerID: 'opencode-go', id: 'deepseek-v4.1-flash' },
      })
      opencodeSessionId = created.sessionId
      await sendOpenCodePrompt({
        port: serveResult.port,
        password: serveResult.password,
        sessionId: created.sessionId,
        text: opts.prompt,
      })
    } else {
      runDocker([
        'exec',
        '-d',
        state.containerName,
        'opencode',
        'run',
        '-p',
        opts.prompt,
      ])
    }
  }

  return {
    sessionId: state?.id || null,
    containerName: state?.containerName || null,
    ingressProxyName: state?.ingressProxyName || null,
    repo,
    branch: opts.branch,
    worktreePath,
    servePort,
    serveUrl: serveResult ? serveResult.serveUrl : servePort ? `http://127.0.0.1:${servePort}` : null,
    pairUrl: serveResult ? serveResult.pairUrl : null,
    pairExpiresIn: serveResult ? serveResult.expiresIn : null,
    opencodeSessionId,
  }
}

async function readSandboxRuntimeSummary(state, { includeMessages = false } = {}) {
  const status = dockerContainerStatus(state.containerName)
  if (status !== 'running' || !state.servePort) {
    return {
      status,
      reachable: false,
      busy: false,
      activeCount: 0,
      sessionCount: 0,
      latestSession: null,
      archivedCount: 0,
      latestArchivedSession: null,
    }
  }
  const password = (dockerReadFile(state.containerName, OPENCODE_SERVE_PASSWORD_PATH) || '').trim()
  const summary = await fetchSandboxSessionSummary({
    port: state.servePort,
    password,
    includeMessages,
  })
  return { status, ...summary }
}

function computeBrokerCapacity(
  states,
  env = process.env,
  isContainerRunning = dockerContainerRunning,
  availableRamGb
) {
  const slotStatus = listSlotStatus({ env })
  const maxSlots = slotStatus.maxSlots
  const repoNames = new Set(['podverse', 'metaboost', 'org-shared', ...Object.keys(slotStatus.repos || {})])
  const repos = {}
  for (const repo of [...repoNames].sort()) {
    const usedSlots = Object.keys((slotStatus.repos && slotStatus.repos[repo]) || {}).length
    repos[repo] = {
      usedSlots,
      maxSlots,
      availableSlots: Math.max(0, maxSlots - usedSlots),
    }
  }

  const totalGuiPorts = GUI_SERVE_PORT_RANGE_END - GUI_SERVE_PORT_RANGE_START + 1
  const usedGuiPorts = states.filter(
    (s) =>
      s.servePort >= GUI_SERVE_PORT_RANGE_START &&
      s.servePort <= GUI_SERVE_PORT_RANGE_END &&
      (isContainerRunning(s.containerName) ||
        Boolean(s.ingressProxyName && isContainerRunning(s.ingressProxyName)))
  ).length

  const localSandboxes = computeLocalSandboxCapacity({
    env,
    states,
    isContainerRunning,
    availableRamGb,
  })

  return {
    maxSlotsPerRepo: maxSlots,
    repos,
    guiPortRange: {
      start: GUI_SERVE_PORT_RANGE_START,
      end: GUI_SERVE_PORT_RANGE_END,
      usedCount: usedGuiPorts,
      availableCount: Math.max(0, totalGuiPorts - usedGuiPorts),
    },
    localSandboxes: {
      maxCount: localSandboxes.maxCount,
      usedCount: localSandboxes.usedCount,
      availableCount: localSandboxes.availableCount,
      freeRamGb: localSandboxes.freeRamGb,
      minFreeRamGb: localSandboxes.minFreeRamGb,
    },
  }
}

function findStoppedSessionInSlotRegistry(sessionId, env = process.env) {
  const slotStatus = listSlotStatus({ env })
  for (const [repo, slots] of Object.entries(slotStatus.repos || {})) {
    for (const [slotKey, entry] of Object.entries(slots || {})) {
      if (!entry || !entry.worktreePath) continue
      const slot = Number(slotKey)
      if (!Number.isInteger(slot) || slot <= 0) continue
      if (makeSessionId({ repo, slot, worktreePath: entry.worktreePath }) !== sessionId) {
        continue
      }
      return {
        id: sessionId,
        repo,
        slot,
        branch: entry.branch || '',
        worktreePath: entry.worktreePath,
        containerName: containerNameForSession(sessionId),
        brokerPort: null,
      }
    }
  }
  return null
}

function resolveCleanupTarget(sessionId, env = process.env) {
  const active = loadSessionState(sessionId, env)
  if (active) return active
  const stopped = loadStoppedSessionState(sessionId, env)
  if (stopped) return stopped
  return findStoppedSessionInSlotRegistry(sessionId, env)
}

function listStoppedWorktreeEntries({
  states = [],
  env = process.env,
  isContainerRunning = dockerContainerRunning,
} = {}) {
  const slotStatus = listSlotStatus({ env })
  const stoppedStates = listStoppedSessionStates(env)
  const activeIds = new Set(states.map((state) => state?.id).filter(Boolean))
  const activePaths = new Set(
    states
      .map((state) => state?.worktreePath)
      .filter(Boolean)
      .map((worktreePath) => path.resolve(worktreePath))
  )
  const stoppedById = new Map(
    stoppedStates
      .filter((state) => state && typeof state.id === 'string' && state.id)
      .map((state) => [state.id, state])
  )
  const stoppedByPath = new Map()
  for (const state of stoppedStates) {
    if (!state || !state.worktreePath) continue
    const key = path.resolve(state.worktreePath)
    if (!stoppedByPath.has(key)) stoppedByPath.set(key, state)
  }

  const entries = new Map()
  const addEntry = ({ repo, slot, worktreePath, state = null }) => {
    if (!repo || !worktreePath) return
    if (!Number.isInteger(slot) || slot <= 0) return
    const id = makeSessionId({ repo, slot, worktreePath })
    if (entries.has(id) || activeIds.has(id)) return
    const resolvedPath = path.resolve(worktreePath)
    if (activePaths.has(resolvedPath)) return
    const stopped = state || stoppedById.get(id) || stoppedByPath.get(resolvedPath) || null
    const derivedContainer = containerNameForSession(id)
    if (
      isContainerRunning(derivedContainer) ||
      (stopped?.containerName && isContainerRunning(stopped.containerName))
    ) {
      return
    }
    entries.set(id, {
      id,
      repo,
      slot,
      branch: stopped?.branch || '',
      worktreePath,
      stoppedAt: stopped?.stoppedAt || null,
      origin: stopped?.origin || 'unknown',
      purpose: stopped?.purpose || null,
      cleanupPolicy: stopped?.cleanupPolicy || 'ephemeral',
    })
  }

  for (const [repo, slots] of Object.entries(slotStatus.repos || {})) {
    for (const [slotKey, entry] of Object.entries(slots || {})) {
      if (!entry || !entry.worktreePath) continue
      const slot = Number(slotKey)
      if (!Number.isInteger(slot) || slot <= 0) continue
      addEntry({ repo, slot, worktreePath: entry.worktreePath })
    }
  }

  for (const state of stoppedStates) {
    if (!state) continue
    const slot = Number(state.slot)
    addEntry({
      repo: state.repo,
      slot,
      worktreePath: state.worktreePath,
      state,
    })
  }

  return [...entries.values()].sort(
    (a, b) =>
      a.repo.localeCompare(b.repo) ||
      a.slot - b.slot ||
      a.worktreePath.localeCompare(b.worktreePath)
  )
}

function reclaimMergedWorktreesForRepo({
  repo,
  env = process.env,
  states = listSessionStates(env),
  isContainerRunning = dockerContainerRunning,
  removeWorktree = removeSafeMergedWorktree,
}) {
  const candidates = new Map()
  const addCandidate = (worktreePath, { sessionIds = [], containerNames = [], skip = false }) => {
    if (!worktreePath) return
    const key = path.resolve(worktreePath)
    let candidate = candidates.get(key)
    if (!candidate) {
      candidate = {
        worktreePath,
        sessionIds: new Set(),
        containerNames: new Set(),
        skip: false,
      }
      candidates.set(key, candidate)
    }
    for (const id of sessionIds) {
      if (id) candidate.sessionIds.add(id)
    }
    for (const name of containerNames) {
      if (name) candidate.containerNames.add(name)
    }
    if (skip) candidate.skip = true
  }

  const slotStatus = listSlotStatus({ repoName: repo, env })
  const slots = (slotStatus.repos && slotStatus.repos[repo]) || {}
  for (const [slotKey, entry] of Object.entries(slots)) {
    if (!entry || !entry.worktreePath) continue
    const slot = Number(slotKey)
    if (!Number.isInteger(slot) || slot <= 0) continue
    const sessionId = makeSessionId({ repo, slot, worktreePath: entry.worktreePath })
    addCandidate(entry.worktreePath, {
      sessionIds: [sessionId],
      containerNames: [containerNameForSession(sessionId)],
    })
  }

  for (const state of states) {
    if (!state || !state.worktreePath) continue
    if (String(state.repo || '').toLowerCase() !== repo) continue
    addCandidate(state.worktreePath, {
      sessionIds: [state.id],
      containerNames: [state.containerName, state.ingressProxyName, state.brokerBridgeName].filter(Boolean),
      skip: Boolean(state.brokerPort),
    })
  }

  const removed = []
  for (const candidate of candidates.values()) {
    if (candidate.skip) continue
    if ([...candidate.containerNames].some((name) => isContainerRunning(name))) continue
    let res
    try {
      res = removeWorktree(candidate.worktreePath, {
        baseRef: defaultBaseRefForRepo(repo),
      })
    } catch {
      continue
    }
    if (!res || !res.removed) continue
    for (const id of candidate.sessionIds) {
      const state = loadSessionState(id, env) || loadStoppedSessionState(id, env)
      if (state) appendLifecycleLog('cleaned', state, { env, reason: 'auto-reclaim' })
      deleteSessionState(id, env)
      deleteStoppedSessionState(id, env)
    }
    deleteStoppedSessionStatesForWorktree(candidate.worktreePath, env)
    removed.push({
      worktreePath: res.worktreePath || candidate.worktreePath,
      branch: res.branch || '',
    })
  }
  return removed
}

export function createBrokerHandlers({
  env = process.env,
  spawnImpl = cmdSpawn,
  stopSessionImpl = stopSession,
  isContainerRunning = dockerContainerRunning,
  removeWorktree = removeSafeMergedWorktree,
  getAvailableRamGb = getAvailableHostMemoryGb,
} = {}) {
  return {
    listSandboxes: async () => {
      const states = listSessionStates(env)
      const sandboxes = await Promise.all(
        states.map(async (state) => {
          const runtime = await readSandboxRuntimeSummary(state, { includeMessages: false })
          return {
            id: state.id,
            containerName: state.containerName,
            ingressProxyName: state.ingressProxyName || null,
            repo: state.repo,
            slot: state.slot,
            branch: state.branch || '',
            worktreePath: state.worktreePath,
            servePort: state.servePort || null,
            serveUrl: state.servePort ? `http://127.0.0.1:${state.servePort}` : null,
            isOverseer: Boolean(state.brokerPort),
            ...resolveLifecycleMetadata(state),
            ...sessionObservabilityFields(state),
            status: runtime.status,
            busy: runtime.busy,
            activeCount: runtime.activeCount,
            sessionCount: runtime.sessionCount,
            latestSession: runtime.latestSession,
            archivedCount: runtime.archivedCount,
            latestArchivedSession: runtime.latestArchivedSession,
          }
        })
      )
      return {
        sandboxes,
        stoppedWorktrees: listStoppedWorktreeEntries({
          states,
          env,
          isContainerRunning,
        }),
        capacity: computeBrokerCapacity(
          states,
          env,
          isContainerRunning,
          getAvailableRamGb()
        ),
      }
    },
    getSandboxSummary: async (sessionId) => {
      const state = loadSessionState(sessionId, env)
      if (!state) {
        throw new BrokerHttpError(404, `Unknown org-sandbox session: ${sessionId}`)
      }
      const runtime = await readSandboxRuntimeSummary(state, { includeMessages: true })
      return {
        id: state.id,
        repo: state.repo,
        branch: state.branch || '',
        worktreePath: state.worktreePath,
        serveUrl: state.servePort ? `http://127.0.0.1:${state.servePort}` : null,
        ...resolveLifecycleMetadata(state),
        ...sessionObservabilityFields(state),
        ...runtime,
      }
    },
    spawnSandbox: async (req) => {
      const repo = normalizeRepoName(req.repo)
      const states = listSessionStates(env)
      const matchingStates = states.filter(
        (state) => state && state.repo === repo && (state.branch || '') === req.branch
      )
      const availableRamGb = getAvailableRamGb()
      const hasRunningMatch = matchingStates.some(
        (state) => state.containerName && isContainerRunning(state.containerName)
      )
      try {
        assertLocalSandboxCapacity({
          env,
          states,
          isContainerRunning,
          excludeSessionIds: matchingStates.map((state) => state.id).filter(Boolean),
          excludeContainerNames: matchingStates
            .map((state) => state.containerName)
            .filter(Boolean),
          availableRamGb,
          skipMemoryCheck: hasRunningMatch,
        })
      } catch (error) {
        if (
          error instanceof LocalSandboxCapacityError ||
          error instanceof LocalSandboxMemoryError
        ) {
          throw new BrokerHttpError(409, error.message)
        }
        throw error
      }
      const cap = computeBrokerCapacity(
        states,
        env,
        isContainerRunning,
        availableRamGb
      )
      const repoCap = cap.repos[repo]
      if (repoCap && repoCap.availableSlots === 0) {
        reclaimMergedWorktreesForRepo({
          repo,
          env,
          states,
          isContainerRunning,
          removeWorktree,
        })
      }
      try {
        return await spawnImpl(req, { autoAllocateServePort: true })
      } catch (error) {
        if (
          error instanceof LocalSandboxCapacityError ||
          error instanceof LocalSandboxMemoryError
        ) {
          throw new BrokerHttpError(409, error.message)
        }
        throw error
      }
    },
    pairSandbox: async (sessionId) => {
      const state = loadSessionState(sessionId, env)
      if (!state) {
        throw new BrokerHttpError(404, `Unknown org-sandbox session: ${sessionId}`)
      }
      if (!isContainerRunning(state.containerName)) {
        throw new BrokerHttpError(409, `Sandbox container ${state.containerName} is not running`)
      }
      const servePort =
        state.servePort ||
        (await allocateServePort({
          sessions: listSessionStates(env),
          isSessionActive: (s) =>
            isContainerRunning(s.containerName) ||
            Boolean(s.ingressProxyName && isContainerRunning(s.ingressProxyName)),
        }))
      const result = await cmdServe({ worktree: state.worktreePath, port: servePort })
      return {
        id: state.id,
        servePort: result.port,
        serveUrl: result.serveUrl,
        pairUrl: result.pairUrl,
        expiresIn: result.expiresIn,
      }
    },
    stopSandbox: async (sessionId) => {
      const state = loadSessionState(sessionId, env)
      if (!state) {
        throw new BrokerHttpError(404, `Unknown org-sandbox session: ${sessionId}`)
      }
      if (state.brokerPort) {
        throw new BrokerHttpError(
          403,
          'Refusing to stop the overseer sandbox via the broker; use org-sandbox down on the host'
        )
      }
      await stopSessionImpl(state, { env })
      return {
        stopped: true,
        id: state.id,
        repo: state.repo,
        branch: state.branch || '',
        worktreePath: state.worktreePath,
      }
    },
    cleanupSandbox: async (sessionId) => {
      const target = resolveCleanupTarget(sessionId, env)
      if (!target) {
        throw new BrokerHttpError(404, `Unknown org-sandbox session: ${sessionId}`)
      }
      if (target.brokerPort) {
        appendLifecycleLog('cleanup_refused', target, { env, reason: 'overseer' })
        throw new BrokerHttpError(403, 'Refusing to remove the overseer worktree via the broker')
      }
      const containerName = target.containerName || containerNameForSession(sessionId)
      if (isContainerRunning(containerName)) {
        appendLifecycleLog('cleanup_refused', target, {
          env,
          reason: 'container still running',
        })
        throw new BrokerHttpError(409, `Sandbox container ${containerName} is still running; stop it first`)
      }
      if (!target.worktreePath || !fs.existsSync(target.worktreePath)) {
        if (target.repo) pruneSlots({ repoName: target.repo, env })
        const targetId = target.id || sessionId
        appendLifecycleLog('cleaned', target, { env, reason: 'worktree missing on disk' })
        deleteSessionState(targetId, env)
        deleteStoppedSessionState(targetId, env)
        if (target.worktreePath) {
          deleteStoppedSessionStatesForWorktree(target.worktreePath, env)
        }
        return {
          cleaned: true,
          pruned: true,
          id: targetId,
          repo: target.repo,
          branch: target.branch || '',
          worktreePath: target.worktreePath || null,
        }
      }
      let res
      try {
        res = removeWorktree(target.worktreePath, {
          baseRef: defaultBaseRefForRepo(target.repo),
        })
      } catch (error) {
        appendLifecycleLog('cleanup_refused', target, {
          env,
          reason: error?.message || 'Worktree is not safe to remove',
        })
        throw new BrokerHttpError(
          409,
          error?.message || 'Worktree is not safe to remove'
        )
      }
      if (!res || !res.removed) {
        appendLifecycleLog('cleanup_refused', target, {
          env,
          reason: res?.reason || 'Worktree is not safe to remove',
        })
        throw new BrokerHttpError(409, res?.reason || 'Worktree is not safe to remove')
      }
      const targetId = target.id || sessionId
      appendLifecycleLog('cleaned', target, { env })
      deleteSessionState(targetId, env)
      deleteStoppedSessionState(targetId, env)
      deleteStoppedSessionStatesForWorktree(target.worktreePath, env)
      return {
        cleaned: true,
        id: targetId,
        repo: target.repo,
        branch: target.branch || '',
        worktreePath: target.worktreePath,
      }
    },
  }
}

async function cmdBroker(opts) {
  const port = opts.port || DEFAULT_BROKER_PORT
  const stateDir = getSandboxStateDir(process.env)
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 })
  const tokenPath = path.join(stateDir, 'broker.token')
  const token = loadOrCreateBrokerToken(tokenPath)

  const server = createBrokerServer({
    token,
    ...createBrokerHandlers(),
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      process.stdout.write(
        [
          `org-sandbox broker listening on http://127.0.0.1:${port}`,
          `  token file: ${tokenPath} (0600)`,
          `  local sandbox cap: ${loadLocalSandboxConfig(process.env).maxLocalSandboxes} (min free RAM: ${loadLocalSandboxConfig(process.env).minFreeRamGb} GB)`,
          `  GUI port pool: ${GUI_SERVE_PORT_RANGE_START}-${GUI_SERVE_PORT_RANGE_END}`,
          `  endpoints: GET /health, GET /sandboxes, GET /sandboxes/:id/summary, POST /sandboxes/spawn, POST /sandboxes/:id/pair, POST /sandboxes/:id/down, POST /sandboxes/:id/cleanup`,
        ].join('\n') + '\n'
      )
      resolve()
    })
  })

  await new Promise((resolve) => {
    const shutdown = () => {
      server.close(() => resolve())
    }
    process.once('SIGINT', shutdown)
    process.once('SIGTERM', shutdown)
  })
}

export async function runCli(argv) {
  try {
    const opts = parseCliArgs(argv)
    if (opts.command === 'help') {
      process.stdout.write(usage())
      return 0
    }
    if (opts.command === 'up') {
      await cmdUp(opts)
      return 0
    }
    if (opts.command === 'serve') {
      await cmdServe(opts)
      return 0
    }
    if (opts.command === 'spawn') {
      await cmdSpawn(opts)
      return 0
    }
    if (opts.command === 'broker') {
      await cmdBroker(opts)
      return 0
    }
    if (opts.command === 'dev') {
      if (opts.devCommand === 'up') await cmdDevUp(opts)
      else if (opts.devCommand === 'logs') await cmdDevLogs(opts)
      else if (opts.devCommand === 'status') await cmdDevStatus(opts)
      else if (opts.devCommand === 'ports') await cmdDevPorts(opts)
      else if (opts.devCommand === 'down') await cmdDevDown(opts)
      else throw new Error(`Unknown dev subcommand: ${opts.devCommand}`)
      return 0
    }
    if (opts.command === 'deps') {
      await cmdDeps(opts)
      return 0
    }
    if (opts.command === '__cleanup-worktree') {
      await cmdCleanupWorktree(opts)
      return 0
    }
    if (opts.command === 'exec') {
      await cmdExec(opts)
      return 0
    }
    if (opts.command === 'refresh-env') {
      await cmdRefreshEnv(opts)
      return 0
    }
    if (opts.command === 'refresh-token') {
      await cmdRefreshToken(opts)
      return 0
    }
    if (opts.command === 'export-opencode-auth') {
      await cmdExportOpenCodeAuth(opts)
      return 0
    }
    if (opts.command === 'down') {
      await cmdDown(opts)
      return 0
    }
    if (opts.command === 'status') {
      await cmdStatus(opts)
      return 0
    }
    if (opts.command === '__refresh-token') {
      await runTokenRefresherLoop(opts)
      return 0
    }
    throw new Error(`Unknown command: ${opts.command}`)
  } catch (error) {
    if (error instanceof SecretsError) {
      process.stderr.write(`org-sandbox: ${error.message}\n`)
      return 2
    }
    process.stderr.write(`org-sandbox: ${error.message}\n`)
    return 1
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli(process.argv.slice(2)).then((code) => {
    if (code !== 0) process.exitCode = code
  })
}
