import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  EGRESS_PROXY_NETWORK,
  INGRESS_PROXY_NETWORK,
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
  brokerBridgeNameForSession,
  buildBrokerBridgeArgs,
  buildContainerRunPlan,
  buildIngressProxyArgs,
  containerNameForSession,
  getIngressProxyImageName,
  getSandboxImageName,
  ingressProxyNameForSession,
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
  getSandboxStateDir,
  deleteSessionState,
  deleteStoppedSessionState,
  deleteStoppedSessionStatesForWorktree,
  findSessionByWorktree,
  listSessionStates,
  saveSessionState,
} from '../src/session-store.mjs'
import {
  assertLocalPortAvailable,
  findConflictingSessionForPort,
} from '../src/serve.mjs'
import { getHostGitIdentity, inspectWorktree } from '../src/git-worktree.mjs'
import {
  getOpenCodeAuthPath,
  readOpenCodeAuthFile,
} from '../src/opencode-auth.mjs'
import { startTokenRefresher } from '../src/token-refresher.mjs'
import { assertAdapterContract } from './contract.mjs'

const SANDBOX_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)
const EGRESS_PROXY_SCRIPT = path.join(SANDBOX_DIR, 'egress-proxy', 'egress-proxy.sh')
const INGRESS_PROXY_SCRIPT = path.join(SANDBOX_DIR, 'ingress-proxy', 'ingress-proxy.sh')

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

function stopIngressProxy(name, { quiet = false } = {}) {
  if (!name) return
  try {
    runSandboxScript(INGRESS_PROXY_SCRIPT, ['down', '--name', name])
  } catch (error) {
    dockerRemoveForce(name)
    if (!quiet) process.stderr.write(`org-sandbox: ${error.message}\n`)
  }
}

function assertNoSessionPortConflict(port, excludeSessionIds = [], env = process.env) {
  const excluded = new Set(excludeSessionIds.filter(Boolean))
  const conflict = findConflictingSessionForPort(listSessionStates(env), port, {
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

export async function importOpenCodeAuthToContainer(containerName, env = process.env) {
  const auth = readOpenCodeAuthFile(env)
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
        servePort = null,
        brokerPort = null,
      } = context
      const effectiveEnv = context.env || env
      const effectiveHomeDir = context.homeDir || homeDir
      const repo = normalizeRepoName(rawRepo)
      const profile = context.profile || getSandboxProfile(repo)
      const image = context.image || getSandboxImageName(effectiveEnv)
      const proxyImage =
        context.proxyImage || effectiveEnv.EGRESS_PROXY_IMAGE || 'org-sandbox-egress-proxy:local'
      const ingressImage = context.ingressImage || getIngressProxyImageName(effectiveEnv)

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
      if ((servePort || brokerPort) && !dockerImageExists(ingressImage)) {
        throw new Error(
          `Ingress proxy image ${ingressImage} is missing; build it first with ./sandbox/ingress-proxy/ingress-proxy.sh build`
        )
      }
      if (profile.backingNetwork && !dockerNetworkExists(profile.backingNetwork)) {
        throw new Error(
          `Shared backing Docker network ${profile.backingNetwork} is missing; start the ${repo} local infra stack first`
        )
      }

      const gitIdentity = context.gitIdentity || getHostGitIdentity(worktreePath)
      const envResult = materializeWorktreeEnv({
        worktreePath,
        repo: profile.repo,
        profile,
        homeDir: effectiveHomeDir,
        logger,
      })
      const { uid, gid } = getImageUserIds(image)
      const acquired = acquireWorktreeSlot({
        worktreePath,
        repo: profile.repo,
        env: effectiveEnv,
      })
      const slot = acquired.slot
      const slotEnv = acquired.env

      let devSecrets = {}
      let devSecretKeys = []
      if (withDevSecrets) {
        devSecrets = loadDevSecrets({ repo: profile.repo, profile, env: effectiveEnv })
        devSecretKeys = Object.keys(devSecrets).sort()
        assertSafeDevSecretKeys(devSecretKeys)
      }

      const githubToken = githubAppPath
        ? mintGithubToken({
            repo: profile.githubRepo,
            openbaoPath: githubAppPath,
            env: effectiveEnv,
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
      const ingressProxyName = servePort ? ingressProxyNameForSession(sessionId) : null
      const brokerBridgeName = brokerPort ? brokerBridgeNameForSession(sessionId) : null

      const existing =
        findSessionByWorktree(worktreePath, effectiveEnv) || null
      if (servePort) {
        assertNoSessionPortConflict(
          servePort,
          [sessionId, existing?.id],
          effectiveEnv
        )
        await assertLocalPortAvailable(servePort)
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

        if (brokerPort && brokerBridgeName) {
          const bridgeArgs = buildBrokerBridgeArgs({
            brokerBridgeName,
            brokerPort,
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
          servePort: servePort ?? null,
          brokerPort: brokerPort ?? null,
          brokerBridgeName,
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

        if (!(await importOpenCodeAuthToContainer(containerName, effectiveEnv))) {
          process.stderr.write(
            `org-sandbox: OpenCode provider auth file not found at ${getOpenCodeAuthPath(effectiveEnv)}; run org-sandbox export-opencode-auth --worktree <path> from an authenticated sandbox to seed it\n`
          )
        }

        if (brokerPort) {
          const brokerTokenPath = path.join(
            getSandboxStateDir(effectiveEnv),
            'broker.token'
          )
          if (fs.existsSync(brokerTokenPath)) {
            const brokerToken = fs.readFileSync(brokerTokenPath, 'utf8').trim()
            if (brokerToken) {
              await dockerWriteFile(
                containerName,
                '/run/secrets/broker-token',
                brokerToken,
                '0600'
              )
            }
          }
        }

        if (servePort && ingressProxyName) {
          const ingressArgs = buildIngressProxyArgs({
            ingressProxyName,
            targetContainerName: containerName,
            port: servePort,
            sessionId,
            image: ingressImage,
            internalNetwork: INTERNAL_SANDBOX_NETWORK,
            ingressNetwork: INGRESS_PROXY_NETWORK,
          })
          runSandboxScript(INGRESS_PROXY_SCRIPT, ingressArgs)
          ingressProxyStarted = true
        }

        const nowMs = Date.now()
        const now = new Date(nowMs).toISOString()
        const state = {
          version: 1,
          id: sessionId,
          adapter: adapter.name,
          containerName,
          proxyName,
          ingressProxyName,
          brokerBridgeName,
          repo: profile.repo,
          githubRepo: profile.githubRepo,
          slot,
          mode: 'local',
          worktreePath,
          branch: gitInfo.branch,
          servePort: servePort ?? null,
          brokerPort: brokerPort ?? null,
          allowDomains,
          materializedEnvFiles: envResult.written.length,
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
          refresherPid: githubToken
            ? startTokenRefresher({
                sessionId,
                container: containerName,
                repo: profile.githubRepo,
                openbaoPath: githubAppPath,
                env: effectiveEnv,
              })
            : null,
          createdAt: now,
          updatedAt: now,
          lastActivityAt: now,
        }
        saveSessionState(state, effectiveEnv)
        deleteStoppedSessionState(sessionId, effectiveEnv)
        deleteStoppedSessionStatesForWorktree(worktreePath, effectiveEnv)

        const summary = [
          `Started org-sandbox session ${sessionId}`,
          `  container: ${containerName}`,
          `  repo: ${profile.repo} (slot ${slot}, mode local)`,
          `  worktree: ${worktreePath}`,
          `  materialized env files: ${envResult.written.length}`,
          `  dev secrets injected: ${devSecretKeys.length}`,
          `  GitHub App token: ${githubToken ? 'injected (1h, refresh hook active)' : 'disabled'}`,
        ]
        if (servePort && ingressProxyName) {
          summary.push(
            `  GUI ingress: http://127.0.0.1:${servePort} (via ${ingressProxyName})`
          )
        }
        if (brokerPort && brokerBridgeName) {
          summary.push(`  broker bridge: http://${brokerBridgeName}:${brokerPort}`)
        }
        return { state, summary }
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
        deleteSessionState(sessionId, effectiveEnv)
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
      const relayNames = new Set()
      if (state.ingressProxyName) relayNames.add(state.ingressProxyName)
      if (state.brokerBridgeName) relayNames.add(state.brokerBridgeName)
      if (state.id) {
        relayNames.add(ingressProxyNameForSession(state.id))
        relayNames.add(brokerBridgeNameForSession(state.id))
      }
      for (const relayName of relayNames) {
        stopIngressProxy(relayName, { quiet })
      }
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
