import fs from 'node:fs'
import path from 'node:path'
import { spawnSync as nodeSpawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  getSandboxImageName,
  makeSessionId,
} from '../src/container-plan.mjs'
import { computeSlotEnv } from '../../worktree-env/src/ports.mjs'
import { loadWorkstationConfig, parseEnvFile } from '../../worktree-env/src/config.mjs'
import { loadSandboxConfig } from '../src/capacity-router.mjs'
import { loadDevSecrets, assertSafeDevSecretKeys } from '../src/secrets.mjs'
import { mintGithubToken } from '../src/github-token.mjs'
import { getSandboxProfile, normalizeRepoName } from '../src/profiles.mjs'
import { getHostGitIdentity } from '../src/git-worktree.mjs'
import { appendLifecycleLog, saveSessionState } from '../src/session-store.mjs'
import { startTokenRefresher } from '../src/token-refresher.mjs'
import { startIdleWatcher } from '../src/idle-watcher.mjs'
import { assertAdapterContract } from './contract.mjs'
import { GH_WRAPPER, GIT_CREDENTIAL_HELPER } from './local-docker.mjs'

const SANDBOX_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const GENERATE_ENV_SCRIPT = fs.readFileSync(
  path.join(SANDBOX_DIR, 'cloud', 'generate-local-env.mjs'),
  'utf8'
)
const CONTAINER_NAME = 'org-sandbox'
const RUNTIME_WRAPPER_PATH = '/tmp/org-sandbox-bin/org-sandbox-run'
const DEFAULT_CODER_TEMPLATE = 'agent-sandbox-aws-spot'
const DEFAULT_CLOUD_SANDBOX_IMAGE = 'ghcr.io/podverse/org-sandbox:latest'
const DEFAULT_CLOUD_EGRESS_PROXY_IMAGE = 'ghcr.io/podverse/org-sandbox-egress-proxy:latest'

const RUNTIME_WRAPPER = `#!/bin/sh
set -eu
if [ -r /run/secrets/org-sandbox-dev.env ]; then
  set -a
  . /run/secrets/org-sandbox-dev.env
  set +a
fi
exec "$@"
`

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function terminatePid(pid) {
  if (Number.isInteger(pid) && pid > 0) {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      // Process may already have exited.
    }
  }
}

function pickValue(env, fileValues, key) {
  if (env[key] !== undefined && String(env[key]).trim() !== '') return env[key]
  return fileValues[key]
}

export function loadCoderSettings(env = process.env) {
  const workstation = loadWorkstationConfig(env)
  const fileValues = parseEnvFile(workstation.workstationEnvPath)
  const sandbox = loadSandboxConfig(env)
  return {
    url: String(pickValue(env, fileValues, 'SANDBOX_CODER_URL') || env.CODER_URL || '').trim(),
    token: String(
      pickValue(env, fileValues, 'SANDBOX_CODER_TOKEN') || env.CODER_SESSION_TOKEN || ''
    ).trim(),
    template:
      String(pickValue(env, fileValues, 'SANDBOX_CODER_TEMPLATE') || DEFAULT_CODER_TEMPLATE).trim(),
    waitTimeoutMs: Number(pickValue(env, fileValues, 'SANDBOX_CODER_WAIT_TIMEOUT_MS')) || 10 * 60 * 1000,
    pollIntervalMs: Number(pickValue(env, fileValues, 'SANDBOX_CODER_POLL_INTERVAL_MS')) || 5000,
    idleTimeoutMinutes: sandbox.idleTimeoutMinutes,
    openbaoHost: String(pickValue(env, fileValues, 'SANDBOX_OPENBAO_HOST') || '').trim(),
  }
}

export function coderWorkspaceNameForSession(sessionId) {
  const clean = String(sessionId)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  if (clean.length <= 32) return clean
  return `${clean.slice(0, 21)}-${clean.slice(-10)}`
}

export function parseCoderWorkspaceStatus(raw) {
  let data
  try {
    data = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return 'unknown'
  }
  if (!data || typeof data !== 'object') return 'unknown'
  const build = data.latest_build || data.latestBuild || {}
  const job = build.job || {}
  const rawStatus = String(build.status || data.status || '').toLowerCase()
  const jobStatus = String(job.status || '').toLowerCase()
  if (['running', 'started', 'ready', 'active'].includes(rawStatus)) {
    if (jobStatus && !['succeeded', 'succeeded_with_warnings'].includes(jobStatus)) {
      return 'starting'
    }
    return 'running'
  }
  if (['stopped', 'stop', 'inactive'].includes(rawStatus)) return 'stopped'
  if (['pending', 'starting', 'building', 'created', 'canceling', 'cancelling'].includes(rawStatus)) {
    return 'starting'
  }
  if (['failed', 'error', 'canceled', 'cancelled'].includes(rawStatus)) return 'failed'
  if (['deleting', 'deleted'].includes(rawStatus)) return 'missing'
  return rawStatus || 'unknown'
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`
}

function shellArg(value) {
  const text = String(value)
  if (/^[A-Za-z0-9_./:@%+=,-]+$/.test(text)) return text
  return shellQuote(text)
}

export function formatDevEnvFile(secrets) {
  return (
    Object.keys(secrets)
      .sort()
      .map((key) => `${key}=${shellQuote(secrets[key])}`)
      .join('\n') + '\n'
  )
}

export function createCoderAdapter({
  env = process.env,
  logger = (message) => process.stderr.write(`org-sandbox: ${message}\n`),
  spawnSyncImpl = nodeSpawnSync,
  sleepImpl = sleep,
  startTokenRefresherImpl = startTokenRefresher,
  startIdleWatcherImpl = startIdleWatcher,
} = {}) {
  function coderEnv(extra = {}) {
    const settings = loadCoderSettings(env)
    const merged = { ...env, ...extra }
    if (settings.url) merged.CODER_URL = settings.url
    if (settings.token) merged.CODER_SESSION_TOKEN = settings.token
    return merged
  }

  function runCoder(args, options = {}) {
    const bin = env.SANDBOX_CODER_BIN || env.CODER_BIN || 'coder'
    const result = spawnSyncImpl(bin, args, {
      encoding: 'utf8',
      input: options.input,
      stdio: options.inherit ? 'inherit' : ['pipe', 'pipe', 'pipe'],
      env: coderEnv(options.extraEnv),
      timeout: options.timeout,
    })
    if (result.error) {
      if (result.error.code === 'ENOENT') {
        throw new Error(
          'Coder CLI (coder) is not available on the host; install coder and run coder login against the Coder OSS control plane'
        )
      }
      throw new Error(`Could not run coder: ${result.error.message}`)
    }
    if (result.status !== 0 && !options.allowFailure) {
      const detail = String(result.stderr || result.stdout || '').trim()
      throw new Error(detail ? `coder ${args[0]} failed: ${detail}` : `coder ${args[0]} failed`)
    }
    return result
  }

  async function showStatus(workspaceName) {
    const result = runCoder(['list', '--all', '--output', 'json'], { allowFailure: true })
    if (result.status !== 0) return 'missing'
    let parsed
    try {
      parsed = JSON.parse(result.stdout || '[]')
    } catch {
      return 'unknown'
    }
    const workspaces = Array.isArray(parsed) ? parsed : parsed?.workspaces || []
    const match = workspaces.find(
      (workspace) =>
        workspace?.name === workspaceName ||
        workspace?.latest_build?.workspace_name === workspaceName
    )
    if (!match) return 'missing'
    return parseCoderWorkspaceStatus(match)
  }

  async function waitForRunning(workspaceName, settings) {
    const deadline = Date.now() + settings.waitTimeoutMs
    while (Date.now() <= deadline) {
      const status = await showStatus(workspaceName)
      if (status === 'running') return
      if (status === 'failed') {
        throw new Error(`Coder workspace ${workspaceName} failed to start`)
      }
      await sleepImpl(settings.pollIntervalMs)
    }
    throw new Error(
      `Timed out after ${settings.waitTimeoutMs}ms waiting for Coder workspace ${workspaceName} to start`
    )
  }

  async function remoteExec(
    state,
    commandArgs,
    { inherit = false, input, timeout, useWrapper = true } = {}
  ) {
    const allocateTty = Boolean(inherit && process.stdin.isTTY && process.stdout.isTTY)
    const args = [
      'ssh',
      ...(allocateTty ? ['-t'] : []),
      state.workspaceName,
      '--',
      'docker',
      'exec',
      ...(allocateTty ? ['-it'] : ['-i']),
      state.containerName || CONTAINER_NAME,
      ...(useWrapper ? [RUNTIME_WRAPPER_PATH] : []),
      ...commandArgs.map(shellArg),
    ]
    return runCoder(args, { inherit, input, timeout })
  }

  const adapter = {
    name: 'coder',
    mode: 'cloud',

    async provision(context) {
      const {
        repo: rawRepo,
        worktreePath,
        gitInfo,
        allowDomains = [],
        withDevSecrets = false,
        githubAppPath = '',
        lifecycle = {},
      } = context
      const repo = normalizeRepoName(rawRepo)
      const profile = context.profile || getSandboxProfile(repo)
      const settings = loadCoderSettings(env)
      const image =
        context.image ||
        String(env.SANDBOX_CLOUD_IMAGE || '').trim() ||
        (env.ORG_SANDBOX_IMAGE && !String(env.ORG_SANDBOX_IMAGE).endsWith(':local')
          ? String(env.ORG_SANDBOX_IMAGE).trim()
          : DEFAULT_CLOUD_SANDBOX_IMAGE)
      const proxyImage =
        context.proxyImage ||
        String(env.SANDBOX_CLOUD_EGRESS_PROXY_IMAGE || '').trim() ||
        (env.EGRESS_PROXY_IMAGE && !String(env.EGRESS_PROXY_IMAGE).endsWith(':local')
          ? String(env.EGRESS_PROXY_IMAGE).trim()
          : DEFAULT_CLOUD_EGRESS_PROXY_IMAGE)
      const gitIdentity = context.gitIdentity || getHostGitIdentity(worktreePath)

      let devSecrets = {}
      let devSecretKeys = []
      if (withDevSecrets) {
        devSecrets = loadDevSecrets({ repo: profile.repo, profile, env })
        devSecretKeys = Object.keys(devSecrets).sort()
        assertSafeDevSecretKeys(devSecretKeys)
      }
      const githubToken = githubAppPath
        ? mintGithubToken({ repo: profile.githubRepo, openbaoPath: githubAppPath, env })
        : null
      if (!githubAppPath) {
        process.stderr.write(
          'org-sandbox: AGENT_GITHUB_APP_PATH is not set; cloud GitHub App token injection disabled\n'
        )
      }

      const slot = 0
      const slotEnv = computeSlotEnv(profile.repo, slot)
      const sessionId = makeSessionId({ repo: profile.repo, slot, worktreePath })
      const workspaceName = coderWorkspaceNameForSession(sessionId)
      const nowMs = Date.now()
      const now = new Date(nowMs).toISOString()
      const state = {
        version: 1,
        id: sessionId,
        adapter: adapter.name,
        containerName: CONTAINER_NAME,
        proxyName: null,
        cloudWorkspaceName: workspaceName,
        workspaceName,
        repo: profile.repo,
        githubRepo: profile.githubRepo,
        slot,
        mode: 'cloud',
        worktreePath,
        branch: gitInfo.branch,
        origin: lifecycle.origin || 'up',
        purpose: lifecycle.purpose ?? null,
        cleanupPolicy: lifecycle.cleanupPolicy || 'ephemeral',
        allowDomains,
        materializedEnvFiles: 0,
        devSecretsInjected: devSecretKeys.length,
        githubTokenInjected: Boolean(githubToken),
        githubTokenExpiresAt: githubToken
          ? new Date(githubToken.expiresAtMs).toISOString()
          : null,
        githubTokenRefreshedAt: githubToken
          ? new Date(githubToken.mintedAtMs).toISOString()
          : null,
        lastRefreshError: null,
        lastRefreshErrorAt: null,
        refresherPid: null,
        idleWatcherPid: null,
        createdAt: now,
        updatedAt: now,
        lastActivityAt: now,
      }

      const params = {
        repo: profile.repo,
        github_repo: profile.githubRepo,
        branch: gitInfo.branch || '',
        sandbox_image: image,
        egress_proxy_image: proxyImage,
        git_author_name: gitIdentity.name,
        git_author_email: gitIdentity.email,
        idle_timeout_minutes: String(settings.idleTimeoutMinutes),
        extra_allowed_domains: allowDomains.join(','),
        openbao_host: settings.openbaoHost,
      }
      const createArgs = [
        'create',
        workspaceName,
        '--template',
        settings.template,
        '--yes',
      ]
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null) {
          createArgs.push('--parameter', `${key}=${value}`)
        }
      }

      let created = false
      try {
        logger(`Provisioning Coder OSS workspace ${workspaceName} (template ${settings.template})`)
        runCoder(createArgs)
        created = true
        await waitForRunning(workspaceName, settings)

        await adapter.writeFile(state, '/tmp/org-sandbox-bin/gh', GH_WRAPPER, '0700')
        await adapter.writeFile(
          state,
          '/tmp/org-sandbox-bin/git-credential-helper',
          GIT_CREDENTIAL_HELPER,
          '0700'
        )
        await adapter.writeFile(
          state,
          '/tmp/org-sandbox-bin/generate-local-env.mjs',
          GENERATE_ENV_SCRIPT,
          '0700'
        )
        await adapter.writeFile(state, RUNTIME_WRAPPER_PATH, RUNTIME_WRAPPER, '0700')
        if (githubToken) {
          await adapter.writeFile(state, '/run/secrets/gh-token', githubToken.token, '0600')
        }
        if (devSecretKeys.length > 0) {
          await adapter.writeFile(
            state,
            '/run/secrets/org-sandbox-dev.env',
            formatDevEnvFile(devSecrets),
            '0600'
          )
        }

        const repoUrl = `https://github.com/${profile.githubRepo}.git`
        const bootstrap = `
set -eu
if [ ! -d /workspace/.git ]; then
  if [ -n "$2" ]; then
    git -c credential.helper=/tmp/org-sandbox-bin/git-credential-helper clone --branch "$2" "$1" /workspace
  else
    git -c credential.helper=/tmp/org-sandbox-bin/git-credential-helper clone "$1" /workspace
  fi
fi
node /tmp/org-sandbox-bin/generate-local-env.mjs /workspace "$3"
`
        const bootstrapResult = await remoteExec(
          state,
          ['sh', '-eu', '-c', bootstrap, 'sh', repoUrl, gitInfo.branch || '', profile.repo],
          { inherit: false }
        )
        if (bootstrapResult.status !== 0) {
          const detail = String(bootstrapResult.stderr || bootstrapResult.stdout || '').trim()
          throw new Error(
            detail
              ? `Cloud workspace bootstrap failed: ${detail}`
              : 'Cloud workspace bootstrap failed'
          )
        }

        saveSessionState(state, env)
        const refresherPid = githubToken
          ? startTokenRefresherImpl({
              sessionId,
              repo: profile.githubRepo,
              openbaoPath: githubAppPath,
              env,
            })
          : null
        const idleWatcherPid = startIdleWatcherImpl({ sessionId, env })
        const nextState = { ...state, refresherPid, idleWatcherPid }
        const savedState = saveSessionState(nextState, env)
        appendLifecycleLog('created', savedState, { env })

        return {
          state: savedState,
          summary: [
            `Started org-sandbox session ${sessionId}`,
            `  workspace: ${workspaceName} (adapter coder, mode cloud)`,
            `  repo: ${profile.repo} (cloud slot ${slot})`,
            `  worktree: ${worktreePath}`,
            `  dev secrets injected: ${devSecretKeys.length}`,
            `  GitHub App token: ${githubToken ? 'injected (1h, refresh hook active)' : 'disabled'}`,
            `  guardrails: auto-stop after ${settings.idleTimeoutMinutes}m idle, teardown after 7d idle or merged PR`,
          ],
        }
      } catch (error) {
        if (created) {
          try {
            runCoder(['delete', workspaceName, '--yes'], { allowFailure: true })
          } catch {
            // Preserve the original failure.
          }
        }
        throw error
      }
    },

    async exec(state, commandArgs) {
      if (!state?.workspaceName) throw new Error('Coder workspace name is missing from session state')
      const result = await remoteExec(state, commandArgs, { inherit: true })
      if (result.error) throw new Error(`Could not run coder ssh: ${result.error.message}`)
      if (result.signal) return 1
      return typeof result.status === 'number' ? result.status : 1
    },

    async status(state) {
      if (!state?.workspaceName) return 'missing'
      return showStatus(state.workspaceName)
    },

    async stop(state, { quiet = false } = {}) {
      if (!state?.workspaceName) return
      terminatePid(state.refresherPid)
      const current = await showStatus(state.workspaceName)
      if (current === 'missing' || current === 'stopped') return
      const result = runCoder(['stop', state.workspaceName], { allowFailure: true })
      if (result.status !== 0 && !quiet) {
        const detail = String(result.stderr || result.stdout || '').trim()
        throw new Error(detail ? `coder stop failed: ${detail}` : 'coder stop failed')
      }
    },

    async destroy(state, options = {}) {
      if (!state?.workspaceName) return
      terminatePid(state.refresherPid)
      const current = await showStatus(state.workspaceName)
      if (current === 'missing') return
      const result = runCoder(['delete', state.workspaceName, '--yes'], {
        allowFailure: Boolean(options.quiet),
      })
      if (result.status !== 0 && !options.quiet) {
        const detail = String(result.stderr || result.stdout || '').trim()
        throw new Error(detail ? `coder delete failed: ${detail}` : 'coder delete failed')
      }
    },

    async writeFile(state, filePath, content, mode = '0600') {
      if (!/^[0-7]{3,4}$/.test(mode)) {
        throw new Error(`Invalid file mode: ${mode}`)
      }
      if (!state?.workspaceName) throw new Error('Coder workspace name is missing from session state')
      const parent = filePath.replace(/\/[^/]*$/, '') || '/'
      const script =
        'umask 077; mkdir -p "$1"; tmp="$2.$$.tmp"; cat > "$tmp"; chmod "$3" "$tmp"; mv -f "$tmp" "$2"'
      const result = await remoteExec(
        state,
        ['sh', '-eu', '-c', script, 'sh', parent, filePath, mode],
        { input: String(content), useWrapper: false }
      )
      if (result.status !== 0) {
        const detail = String(result.stderr || result.stdout || '').trim()
        throw new Error(detail ? `cloud writeFile failed: ${detail}` : 'cloud writeFile failed')
      }
    },
  }
  return assertAdapterContract(adapter, adapter.name)
}

export const coderAdapter = createCoderAdapter()
