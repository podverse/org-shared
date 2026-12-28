#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  EGRESS_PROXY_NETWORK,
  INTERNAL_SANDBOX_NETWORK,
  acquireWorktreeSlot,
  getSandboxProfile,
  normalizeRepoName,
} from '../src/profiles.mjs'
import { materializeWorktreeEnv } from '../src/env-materializer.mjs'
import {
  SecretsError,
  assertSafeDevSecretKeys,
  loadDevSecrets,
  validateAgentAppPath,
} from '../src/secrets.mjs'
import {
  TOKEN_REFRESH_AFTER_MS,
  mintGithubToken,
  withoutOpenBaoTokenEnv,
} from '../src/github-token.mjs'
import {
  buildContainerRunPlan,
  containerNameForSession,
  getSandboxImageName,
  makeSessionId,
  proxyNameForSession,
} from '../src/container-plan.mjs'
import {
  dockerConnectNetwork,
  dockerContainerRunning,
  dockerContainerStatus,
  dockerExecInteractive,
  dockerImageExists,
  dockerNetworkExists,
  dockerRemoveForce,
  dockerWriteFile,
  getImageUserIds,
  runDocker,
  runSandboxScript,
} from '../src/docker.mjs'
import {
  deleteSessionState,
  findSessionByWorktree,
  getSandboxStateDir,
  listSessionStates,
  loadSessionState,
  saveSessionState,
} from '../src/session-store.mjs'
import { getHostGitIdentity, inspectWorktree } from '../src/git-worktree.mjs'

const SANDBOX_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const EGRESS_PROXY_SCRIPT = path.join(SANDBOX_DIR, 'egress-proxy', 'egress-proxy.sh')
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
  up --repo <name> --worktree <path> [--allow-domain <host>]... [--with-dev-secrets]
      Materialize host .env overrides, acquire the worktree slot, start the
      per-session egress proxy and hardened container, and inject secrets.

  exec --worktree <path> -- <command> [args...]
      Run a command inside the running worktree sandbox container.

  refresh-env --worktree <path> [--repo <name>]
      Re-materialize host override .env files into the worktree.

  refresh-token --worktree <path> [--repo <name>]
      Mint and inject a fresh 1-hour GitHub App token into a running container.

  down --worktree <path>
      Stop/remove the sandbox container and its per-session egress proxy.

  status [--json]
      List org-sandbox sessions with container status, slot, and mode.

Environment:
  AGENT_GITHUB_APP_PATH      Host OpenBao path secret/infra/github/agents/<handle>
                             for 1-hour GitHub App token injection.
  ORG_SANDBOX_IMAGE          Sandbox image tag (default: org-sandbox:local).
  ORG_SANDBOX_STATE_DIR      Session state directory (default:
                             ~/.config/podverse-org/sandbox).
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

  if (command === 'refresh-env' || command === 'refresh-token' || command === 'down') {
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
      if (state) {
        saveSessionState(
          {
            ...state,
            githubTokenExpiresAt: new Date(minted.expiresAtMs).toISOString(),
            githubTokenRefreshedAt: new Date(minted.mintedAtMs).toISOString(),
          },
          process.env
        )
      }
      nextAt = minted.mintedAtMs + TOKEN_REFRESH_AFTER_MS
    } catch (error) {
      appendRefreshLog(opts.sessionId, `token refresh failed: ${error.message}`)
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

async function initializeContainer({
  containerName,
  gitInfo,
  slot,
  repo,
  githubToken,
}) {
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

async function stopSession(state, { quiet = false } = {}) {
  if (!state) return
  if (Number.isInteger(state.refresherPid) && state.refresherPid > 0) {
    try {
      process.kill(state.refresherPid, 'SIGTERM')
    } catch {
      // Refresher may already have exited.
    }
  }
  if (state.containerName) dockerRemoveForce(state.containerName)
  if (state.proxyName) {
    try {
      runSandboxScript(EGRESS_PROXY_SCRIPT, ['down', '--name', state.proxyName])
    } catch (error) {
      if (!quiet) process.stderr.write(`org-sandbox: ${error.message}\n`)
    }
  }
  if (state.id) deleteSessionState(state.id, process.env)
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
  if (profile.backingNetwork && !dockerNetworkExists(profile.backingNetwork)) {
    throw new Error(
      `Shared backing Docker network ${profile.backingNetwork} is missing; start the ${repo} local infra stack first`
    )
  }

  const gitIdentity = getHostGitIdentity(worktreePath)
  const envResult = materializeWorktreeEnv({
    worktreePath,
    repo: profile.repo,
    profile,
    homeDir: hostHomeDir(),
    logger: (message) => process.stderr.write(`org-sandbox: ${message}\n`),
  })
  const { uid, gid } = getImageUserIds(image)
  const acquired = acquireWorktreeSlot({ worktreePath, repo: profile.repo, env: process.env })
  const slot = acquired.slot
  const slotEnv = acquired.env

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

  const existing =
    loadSessionState(sessionId, process.env) ||
    findSessionByWorktree(worktreePath, process.env)
  if (existing) await stopSession(existing, { quiet: true })

  let proxyStarted = false
  let containerStarted = false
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

    const now = new Date().toISOString()
    const state = {
      version: 1,
      id: sessionId,
      containerName,
      proxyName,
      repo: profile.repo,
      slot,
      mode: 'local',
      worktreePath,
      branch: gitInfo.branch,
      allowDomains,
      materializedEnvFiles: envResult.written.length,
      devSecretsInjected: devSecretKeys.length,
      githubTokenInjected: Boolean(githubToken),
      githubTokenExpiresAt: githubToken
        ? new Date(githubToken.expiresAtMs).toISOString()
        : null,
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
    }
    saveSessionState(state, process.env)

    process.stdout.write(
      [
        `Started org-sandbox session ${sessionId}`,
        `  container: ${containerName}`,
        `  repo: ${profile.repo} (slot ${slot}, mode local)`,
        `  worktree: ${worktreePath}`,
        `  materialized env files: ${envResult.written.length}`,
        `  dev secrets injected: ${devSecretKeys.length}`,
        `  GitHub App token: ${githubToken ? 'injected (1h, refresh hook active)' : 'disabled'}`,
      ].join('\n') + '\n'
    )
  } catch (error) {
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
  const code = dockerExecInteractive(state.containerName, opts.commandArgs)
  if (code !== 0) process.exitCode = code
}

async function cmdRefreshEnv(opts) {
  const gitInfo = inspectWorktree(opts.worktree)
  const state = findSessionByWorktree(gitInfo.worktreePath, process.env)
  const repo = opts.repo || state?.repo || gitInfo.repoName
  const profile = getSandboxProfile(repo)
  const result = materializeWorktreeEnv({
    worktreePath: gitInfo.worktreePath,
    repo: profile.repo,
    profile,
    homeDir: hostHomeDir(),
    logger: (message) => process.stderr.write(`org-sandbox: ${message}\n`),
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
  const minted = mintGithubToken({
    repo: profile.githubRepo,
    openbaoPath: githubAppPath,
  })
  dockerWriteFile(state.containerName, '/run/secrets/gh-token', minted.token, '0600')
  saveSessionState(
    {
      ...state,
      githubTokenInjected: true,
      githubTokenExpiresAt: new Date(minted.expiresAtMs).toISOString(),
      githubTokenRefreshedAt: new Date(minted.mintedAtMs).toISOString(),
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
    repo: state.repo,
    slot: state.slot,
    mode: state.mode || 'local',
    worktreePath: state.worktreePath,
    status: dockerContainerStatus(state.containerName),
    githubTokenInjected: Boolean(state.githubTokenInjected),
  }))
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
    session.containerName,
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
    if (opts.command === 'refresh-token') {
      await cmdRefreshToken(opts)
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
