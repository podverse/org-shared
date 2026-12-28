#!/usr/bin/env node
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  getSandboxProfile,
  normalizeRepoName,
} from '../src/profiles.mjs'
import { materializeWorktreeEnv } from '../src/env-materializer.mjs'
import {
  SecretsError,
  validateAgentAppPath,
} from '../src/secrets.mjs'
import {
  TARGETS,
  loadSandboxConfig,
  resolveExecutionTarget,
} from '../src/capacity-router.mjs'
import {
  deleteSessionState,
  findSessionByWorktree,
  listSessionStates,
  loadSessionState,
  saveSessionState,
} from '../src/session-store.mjs'
import { inspectWorktree } from '../src/git-worktree.mjs'
import { getAdapter } from '../adapters/index.mjs'
import { runTokenRefresherLoop } from '../src/token-refresher.mjs'
import {
  reapIdleSessions,
  runIdleWatcherLoop,
} from '../src/idle-watcher.mjs'

const SANDBOX_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const VALIDATE_DOMAIN_SCRIPT = path.join(
  SANDBOX_DIR,
  'egress-proxy',
  'validate-domain.sh'
)

function terminatePid(pid) {
  if (Number.isInteger(pid) && pid > 0) {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      // Process may already have exited.
    }
  }
}

export function usage() {
  return `Usage: org-sandbox <command> [options]

Commands:
  up --repo <name> --worktree <path> [--target auto|local|cloud]
      [--allow-domain <host>]... [--with-dev-secrets]
      Route local-first ($0/mo), materialize host .env overrides for local
      sessions, start the hardened container or cloud workspace, and inject
      secrets.

  exec --worktree <path> -- <command> [args...]
      Run a command inside the running worktree sandbox container/workspace.

  refresh-env --worktree <path> [--repo <name>]
      Re-materialize host override .env files into a local worktree.

  down --worktree <path>
      Destroy the sandbox container/cloud workspace and remove session state.

  status [--json]
      List org-sandbox sessions with container/cloud status, slot, and mode.

Environment:
  AGENT_GITHUB_APP_PATH      Host OpenBao path secret/infra/github/agents/<handle>
                             for 1-hour GitHub App token injection.
  ORG_SANDBOX_IMAGE          Sandbox image tag (default: org-sandbox:local).
  ORG_SANDBOX_STATE_DIR      Session state directory (default:
                             ~/.config/podverse-org/sandbox).
  WORKTREE_STATE_DIR         worktree-env state/config directory.
  SANDBOX_CLOUD_BURST        Set to 1 in env or workstation.env to allow auto
                             mode to route to cloud when local capacity is full.
  SANDBOX_MIN_FREE_RAM_GB    Auto-mode free RAM threshold (default: 4).
  SANDBOX_MAX_CLOUD_WORKSPACES
                             Concurrent cloud workspace cap (default: 3).
  SANDBOX_CLOUD_ADAPTER      Cloud adapter name (default: coder).
  SANDBOX_CODER_TEMPLATE     Coder template name (default:
                             agent-sandbox-aws-spot).
  SANDBOX_IDLE_TIMEOUT_MINUTES
                             Cloud idle auto-stop threshold (default: 20).
  SANDBOX_IDLE_TEARDOWN_DAYS Cloud idle/instance teardown threshold (default: 7).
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
    target: 'auto',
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
      } else if (arg === '--target') {
        opts.target = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--allow-domain') {
        opts.allowDomains.push(takeValue(rest, i, arg))
        i += 1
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
    if (!TARGETS.includes(opts.target)) {
      throw new Error(
        `Invalid --target value: ${opts.target} (expected auto, local, or cloud)`
      )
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

  if (command === 'refresh-env' || command === 'down') {
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i]
      if (arg === '--worktree') {
        opts.worktree = takeValue(rest, i, arg)
        i += 1
      } else if (arg === '--repo' && command === 'refresh-env') {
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
    if (!opts.repo || !opts.openbaoPath || !opts.sessionId) {
      throw new Error('__refresh-token requires --repo, --openbao-path, and --session-id')
    }
    return opts
  }

  if (command === '__idle-watch') {
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i]
      if (arg === '--session-id') {
        opts.sessionId = takeValue(rest, i, arg)
        i += 1
      } else {
        throw new Error(`Unknown option for __idle-watch: ${arg}`)
      }
    }
    if (!opts.sessionId) throw new Error('__idle-watch requires --session-id')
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

function logger(message) {
  process.stderr.write(`org-sandbox: ${message}\n`)
}

function adapterForState(state) {
  return getAdapter(
    state.adapter || (state.mode === 'cloud' ? 'coder' : 'local-docker')
  )
}

async function destroySession(state, { quiet = false } = {}) {
  if (!state) return
  terminatePid(state.idleWatcherPid)
  terminatePid(state.refresherPid)
  const adapter = adapterForState(state)
  await adapter.destroy(state, { quiet })
  deleteSessionState(state.id, process.env)
  if (!quiet) {
    process.stdout.write(`Stopped org-sandbox session ${state.id} (${state.worktreePath})\n`)
  }
}

async function cmdUp(opts) {
  const repo = normalizeRepoName(opts.repo)
  const profile = getSandboxProfile(repo)
  const gitInfo = inspectWorktree(opts.worktree)
  const worktreePath = gitInfo.worktreePath
  const allowDomains = validateAllowedDomains(opts.allowDomains)

  const rawGithubAppPath = String(process.env.AGENT_GITHUB_APP_PATH || '').trim()
  const githubAppPath = rawGithubAppPath ? validateAgentAppPath(rawGithubAppPath) : ''

  await reapIdleSessions({ env: process.env, logger })
  const existing = findSessionByWorktree(worktreePath, process.env)
  const config = loadSandboxConfig(process.env)
  const activeCloudWorkspaces = listSessionStates(process.env).filter(
    (state) =>
      state.mode === 'cloud' &&
      !state.destroyedAt &&
      !state.stoppedAt &&
      state.id !== existing?.id
  ).length
  const route = resolveExecutionTarget({
    target: opts.target || 'auto',
    repo: profile.repo,
    worktreePath,
    isPrimary: gitInfo.isPrimary,
    env: process.env,
    config,
    freeMemBytes: os.freemem(),
    activeCloudWorkspaces,
  })

  if (existing) await destroySession(existing, { quiet: true })

  const adapter = getAdapter(route.adapter)
  const result = await adapter.provision({
    repo: profile.repo,
    profile,
    worktreePath,
    gitInfo,
    allowDomains,
    withDevSecrets: opts.withDevSecrets,
    githubAppPath,
    route,
    homeDir: hostHomeDir(),
  })
  process.stderr.write(
    `org-sandbox: routed to ${route.mode} via ${route.adapter} (${route.reason})\n`
  )
  process.stdout.write(`${result.summary.join('\n')}\n`)
  if (result.state.idleWatcherPid) {
    process.stdout.write(
      `  idle auto-stop watchdog: pid ${result.state.idleWatcherPid}\n`
    )
  }
}

async function cmdExec(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  await reapIdleSessions({ env: process.env, logger })
  let state = findSessionByWorktree(gitInfo.worktreePath, process.env)
  if (!state) {
    throw new Error(
      `No org-sandbox session found for ${gitInfo.worktreePath}; run org-sandbox up first`
    )
  }
  const adapter = adapterForState(state)
  const status = await adapter.status(state)
  if (status !== 'running') {
    throw new Error(
      `Sandbox ${state.workspaceName || state.containerName} is not running (status: ${status})`
    )
  }
  state = saveSessionState(
    {
      ...state,
      activeExecPid: process.pid,
      lastActivityAt: new Date().toISOString(),
    },
    process.env
  )
  let code = 1
  try {
    code = await adapter.exec(state, opts.commandArgs)
  } finally {
    const latest = loadSessionState(state.id, process.env)
    if (latest) {
      saveSessionState(
        {
          ...latest,
          activeExecPid: null,
          lastActivityAt: new Date().toISOString(),
        },
        process.env
      )
    }
  }
  if (code !== 0) process.exitCode = code
}

async function cmdRefreshEnv(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  const state = findSessionByWorktree(gitInfo.worktreePath, process.env)
  if (state?.mode === 'cloud') {
    throw new Error(
      'refresh-env applies to local sessions only; cloud workspaces generate local-dev .env files from repo templates on boot'
    )
  }
  const repo = opts.repo || state?.repo || gitInfo.repoName
  const profile = getSandboxProfile(repo)
  const result = materializeWorktreeEnv({
    worktreePath: gitInfo.worktreePath,
    repo: profile.repo,
    profile,
    homeDir: hostHomeDir(),
    logger,
  })
  if (state) {
    saveSessionState(
      {
        ...state,
        materializedEnvFiles: result.written.length,
        refreshedEnvAt: new Date().toISOString(),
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
  await destroySession(state)
}

async function cmdStatus(opts) {
  await reapIdleSessions({ env: process.env, logger })
  const states = listSessionStates(process.env)
  const sessions = await Promise.all(
    states.map(async (state) => {
      const adapter = adapterForState(state)
      let status = 'unknown'
      try {
        status = await adapter.status(state)
      } catch (error) {
        status = `error: ${error.message}`
      }
      return {
        id: state.id,
        adapter: state.adapter || (state.mode === 'cloud' ? 'coder' : 'local-docker'),
        containerName: state.containerName,
        cloudWorkspaceName: state.workspaceName || null,
        proxyName: state.proxyName,
        repo: state.repo,
        slot: state.slot,
        mode: state.mode || 'local',
        worktreePath: state.worktreePath,
        status,
        githubTokenInjected: Boolean(state.githubTokenInjected),
        lastActivityAt: state.lastActivityAt || null,
      }
    })
  )
  if (opts.json) {
    process.stdout.write(`${JSON.stringify({ sessions }, null, 2)}\n`)
    return
  }
  if (sessions.length === 0) {
    process.stdout.write('No org-sandbox sessions.\n')
    return
  }
  const header = ['CONTAINER', 'REPO', 'SLOT', 'MODE', 'STATUS', 'WORKTREE']
  const rows = sessions.map((session) => [
    session.containerName || session.cloudWorkspaceName || '',
    session.repo,
    String(session.slot),
    session.mode,
    session.status,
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
    if (opts.command === 'exec') {
      await cmdExec(opts)
      return 0
    }
    if (opts.command === 'refresh-env') {
      await cmdRefreshEnv(opts)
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
      await runTokenRefresherLoop({
        sessionId: opts.sessionId,
        repo: opts.repo,
        openbaoPath: opts.openbaoPath,
        apiUrl: opts.apiUrl,
        env: process.env,
      })
      return 0
    }
    if (opts.command === '__idle-watch') {
      await runIdleWatcherLoop({
        sessionId: opts.sessionId,
        env: process.env,
        logger,
      })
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
