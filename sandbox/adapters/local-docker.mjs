import path from 'node:path'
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
  assertSafeDevSecretKeys,
  loadDevSecrets,
} from '../src/secrets.mjs'
import { mintGithubToken } from '../src/github-token.mjs'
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
import { saveSessionState } from '../src/session-store.mjs'
import { getHostGitIdentity, inspectWorktree } from '../src/git-worktree.mjs'
import { startTokenRefresher } from '../src/token-refresher.mjs'
import { assertAdapterContract } from './contract.mjs'

const SANDBOX_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)
const EGRESS_PROXY_SCRIPT = path.join(SANDBOX_DIR, 'egress-proxy', 'egress-proxy.sh')

export const GH_WRAPPER = `#!/bin/sh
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

export const GIT_CREDENTIAL_HELPER = `#!/bin/sh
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

function waitForContainerRunning(container, timeoutMs = 5000) {
  const started = Date.now()
  while (Date.now() - started <= timeoutMs) {
    if (dockerContainerRunning(container)) return
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
  }
  throw new Error(`Sandbox container ${container} did not start`)
}

export function terminatePid(pid) {
  if (Number.isInteger(pid) && pid > 0) {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      // Process may already have exited.
    }
  }
}

async function initializeLocalContainer({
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

export function createLocalDockerAdapter({
  env = process.env,
  homeDir = env.HOME,
  logger = (message) => process.stderr.write(`org-sandbox: ${message}\n`),
} = {}) {
  const adapter = {
    name: 'local-docker',
    mode: 'local',

    async provision(context) {
      const {
        repo: rawRepo,
        worktreePath,
        gitInfo,
        allowDomains = [],
        withDevSecrets = false,
        githubAppPath = '',
      } = context
      const repo = normalizeRepoName(rawRepo)
      const profile = context.profile || getSandboxProfile(repo)
      const image = context.image || getSandboxImageName(env)
      const proxyImage = context.proxyImage || env.EGRESS_PROXY_IMAGE || 'org-sandbox-egress-proxy:local'

      if (!dockerImageExists(image)) {
        throw new Error(
          `Sandbox image ${image} is missing; build it first with ./sandbox/image/build.sh`
        )
      }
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

      const gitIdentity = context.gitIdentity || getHostGitIdentity(worktreePath)
      const effectiveHomeDir = context.homeDir || homeDir
      const envResult = materializeWorktreeEnv({
        worktreePath,
        repo: profile.repo,
        profile,
        homeDir: effectiveHomeDir,
        logger,
      })
      const { uid, gid } = getImageUserIds(image)
      const acquired = acquireWorktreeSlot({ worktreePath, repo: profile.repo, env })
      const slot = acquired.slot
      const slotEnv = acquired.env

      let devSecrets = {}
      let devSecretKeys = []
      if (withDevSecrets) {
        devSecrets = loadDevSecrets({ repo: profile.repo, profile, env })
        devSecretKeys = Object.keys(devSecrets).sort()
        assertSafeDevSecretKeys(devSecretKeys)
      }

      const githubToken = githubAppPath
        ? mintGithubToken({
            repo: profile.githubRepo,
            openbaoPath: githubAppPath,
            env,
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
          homeDir: effectiveHomeDir,
        })

        runDocker(plan.args, { extraEnv: devSecrets })
        containerStarted = true
        waitForContainerRunning(containerName)

        if (profile.backingNetwork) {
          dockerConnectNetwork(containerName, profile.backingNetwork)
        }

        await initializeLocalContainer({
          containerName,
          gitInfo,
          slot,
          repo: profile.repo,
          githubToken,
        })

        const nowMs = Date.now()
        const now = new Date(nowMs).toISOString()
        const state = {
          version: 1,
          id: sessionId,
          adapter: adapter.name,
          containerName,
          proxyName,
          repo: profile.repo,
          githubRepo: profile.githubRepo,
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
                repo: profile.githubRepo,
                openbaoPath: githubAppPath,
                env,
              })
            : null,
          createdAt: now,
          updatedAt: now,
          lastActivityAt: now,
        }
        saveSessionState(state, env)
        return {
          state,
          summary: [
            `Started org-sandbox session ${sessionId}`,
            `  container: ${containerName}`,
            `  repo: ${profile.repo} (slot ${slot}, mode local)`,
            `  worktree: ${worktreePath}`,
            `  materialized env files: ${envResult.written.length}`,
            `  dev secrets injected: ${devSecretKeys.length}`,
            `  GitHub App token: ${githubToken ? 'injected (1h, refresh hook active)' : 'disabled'}`,
          ],
        }
      } catch (error) {
        if (containerStarted) dockerRemoveForce(containerName)
        if (proxyStarted) {
          try {
            runSandboxScript(EGRESS_PROXY_SCRIPT, ['down', '--name', proxyName])
          } catch {
            // Preserve the original failure.
          }
        }
        throw error
      }
    },

    async exec(state, commandArgs) {
      if (!dockerContainerRunning(state.containerName)) {
        throw new Error(`Sandbox container ${state.containerName} is not running`)
      }
      return dockerExecInteractive(state.containerName, commandArgs)
    },

    async status(state) {
      if (!state?.containerName) return 'missing'
      return dockerContainerStatus(state.containerName)
    },

    async stop(state, { quiet = false } = {}) {
      if (!state) return
      terminatePid(state.refresherPid)
      if (state.containerName) dockerRemoveForce(state.containerName)
      if (state.proxyName) {
        try {
          runSandboxScript(EGRESS_PROXY_SCRIPT, ['down', '--name', state.proxyName])
        } catch (error) {
          if (!quiet) process.stderr.write(`org-sandbox: ${error.message}\n`)
        }
      }
    },

    async destroy(state, options = {}) {
      await adapter.stop(state, options)
    },

    async writeFile(state, filePath, content, mode = '0600') {
      dockerWriteFile(state.containerName, filePath, content, mode)
    },
  }
  return assertAdapterContract(adapter, adapter.name)
}

export const localDockerAdapter = createLocalDockerAdapter()
export { inspectWorktree }
