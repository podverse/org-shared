import assert from 'node:assert/strict'
import test from 'node:test'
import {
  SecretsError,
  assertSafeDevSecretKeys,
  loadDevSecrets,
  parseKvPayload,
  validateAgentAppPath,
  validateDevSecretPath,
} from '../src/secrets.mjs'
import {
  buildGithubGitEnv,
  computeRefreshDelayMs,
  mintGithubToken,
  withoutOpenBaoTokenEnv,
} from '../src/github-token.mjs'
import {
  APPROLE_ROLE_ID_SERVICE,
  APPROLE_SECRET_ID_SERVICE,
  deriveApproleHandle,
  loadApproleToken,
} from '../src/openbao-approle.mjs'
import { getSandboxProfile } from '../src/profiles.mjs'

test('dev secret paths stay inside secret/dev/sandbox/', () => {
  assert.equal(
    validateDevSecretPath('secret/dev/sandbox/podverse'),
    'secret/dev/sandbox/podverse'
  )
  assert.equal(
    validateDevSecretPath('secret/dev/sandbox/team/podcast-index'),
    'secret/dev/sandbox/team/podcast-index'
  )
  for (const bad of [
    '',
    'secret/infra/github/agents/alice',
    'secret/dev/sandbox/../prod/key',
    'secret/dev/sandbox//key',
    'secret/dev/sandbox/',
    'secret/dev/sandbox',
  ]) {
    assert.throws(() => validateDevSecretPath(bad), SecretsError, bad)
  }
})

test('agent App paths reject alpha-deploy and arbitrary OpenBao paths', () => {
  assert.equal(
    validateAgentAppPath('secret/infra/github/agents/mitch'),
    'secret/infra/github/agents/mitch'
  )
  for (const bad of [
    '',
    'secret/infra/github/alpha-deploy',
    'secret/infra/github/agents/alpha-deploy',
    'secret/infra/github/agents/alpha_deploy',
    'secret/infra/github/agents/../prod',
    'secret/dev/sandbox/podverse',
  ]) {
    assert.throws(() => validateAgentAppPath(bad), SecretsError, bad)
  }
})

test('parseKvPayload reads scalar env-shaped keys without leaking values in errors', () => {
  const raw = JSON.stringify({
    data: {
      data: {
        PODCAST_INDEX_AUTH_KEY: 'fake-auth',
        PODCAST_INDEX_SECRET_KEY: 'fake-secret',
        RETRIES: 3,
      },
    },
  })
  assert.deepEqual(parseKvPayload(raw, 'secret/dev/sandbox/podverse'), {
    PODCAST_INDEX_AUTH_KEY: 'fake-auth',
    PODCAST_INDEX_SECRET_KEY: 'fake-secret',
    RETRIES: '3',
  })
  for (const invalid of [
    'not-json',
    {},
    { data: [] },
    { data: { data: [] } },
    { data: { data: { 'bad-key': 'x' } } },
    { data: { data: { NESTED: { x: 'secret-value' } } } },
  ]) {
    assert.throws(() => {
      try {
        parseKvPayload(
          typeof invalid === 'string' ? invalid : JSON.stringify(invalid),
          'secret/dev/sandbox/podverse'
        )
      } catch (error) {
        assert.doesNotMatch(error.message, /secret-value/)
        throw error
      }
    }, SecretsError)
  }
})

test('loadDevSecrets reads only profile dev paths and rejects conflicting keys', () => {
  const profile = getSandboxProfile('podverse')
  const seen = []
  const secrets = loadDevSecrets({
    repo: 'podverse',
    profile,
    runner: (secretPath) => {
      seen.push(secretPath)
      return JSON.stringify({
        data: {
          data: {
            PODCAST_INDEX_AUTH_KEY: 'fake-auth',
            PODCAST_INDEX_SECRET_KEY: 'fake-secret',
          },
        },
      })
    },
  })
  assert.deepEqual(seen, ['secret/dev/sandbox/podverse'])
  assert.deepEqual(secrets, {
    PODCAST_INDEX_AUTH_KEY: 'fake-auth',
    PODCAST_INDEX_SECRET_KEY: 'fake-secret',
  })

  assert.throws(
    () =>
      loadDevSecrets({
        repo: 'podverse',
        paths: ['secret/dev/sandbox/podverse', 'secret/dev/sandbox/other'],
        runner: (secretPath) =>
          JSON.stringify({
            data: {
              data: {
                PODCAST_INDEX_AUTH_KEY: secretPath.endsWith('/other') ? 'two' : 'one',
              },
            },
          }),
      }),
    /Conflicting dev secret key/
  )
  assert.throws(
    () =>
      loadDevSecrets({
        repo: 'podverse',
        paths: ['secret/infra/github/alpha-deploy'],
        runner: () => '{"data":{"data":{}}}',
      }),
    /secret\/dev\/sandbox/
  )
  assert.throws(
    () => assertSafeDevSecretKeys(['GH_TOKEN']),
    /protected environment key/
  )
})

test('parseKvPayload tolerates extra top-level OpenBao metadata', () => {
  const parsed = parseKvPayload(
    JSON.stringify({
      request_id: 'x',
      lease_id: '',
      data: {
        data: { PODCAST_INDEX_AUTH_KEY: 'fake' },
        metadata: { version: 2 },
      },
    }),
    'secret/dev/sandbox/podverse'
  )
  assert.deepEqual(parsed, { PODCAST_INDEX_AUTH_KEY: 'fake' })
})

test('mintGithubToken reuses the Python helper and validates a ghs_ token', () => {
  const calls = []
  const token = 'ghs_' + 'a'.repeat(24)
  const minted = mintGithubToken({
    repo: 'podverse/podverse',
    openbaoPath: 'secret/infra/github/agents/alice',
    env: { PATH: '/usr/bin', HOME: '/tmp/home' },
    spawnSyncImpl: (bin, args, options) => {
      calls.push({ bin, args, options })
      return {
        status: 0,
        stdout: JSON.stringify({ token, expires_at: 2000000000 }),
      }
    },
    now: () => 1000,
  })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].bin, 'python3')
  assert.match(calls[0].args[0], /github-app-token\.py$/)
  assert.ok(calls[0].args.includes('--repo'))
  assert.ok(calls[0].args.includes('podverse/podverse'))
  assert.ok(calls[0].args.includes('--openbao-path'))
  assert.ok(calls[0].args.includes('secret/infra/github/agents/alice'))
  assert.ok(calls[0].args.includes('--api-url') === false)
  assert.equal(calls[0].options.env.HOME, '/tmp/home')
  assert.deepEqual(minted, {
    token,
    expiresAtMs: 2000000000 * 1000,
    mintedAtMs: 1000,
  })
  assert.equal(computeRefreshDelayMs({ mintedAtMs: 1000, nowMs: 1000 }), 50 * 60 * 1000)
})

test('buildGithubGitEnv supplies the App token through env without argv or prompts', () => {
  const token = 'ghs_' + 'b'.repeat(24)
  const env = buildGithubGitEnv(token, {
    PATH: '/usr/bin',
    GITHUB_TOKEN: 'human-token',
    HOME: '/tmp/home',
  })
  assert.equal(env.GH_TOKEN, token)
  assert.equal(env.GITHUB_TOKEN, undefined)
  assert.equal(env.GH_PROMPT_DISABLED, '1')
  assert.equal(env.GIT_TERMINAL_PROMPT, '0')
  assert.equal(env.GIT_CONFIG_COUNT, '1')
  assert.equal(env.GIT_CONFIG_KEY_0, 'http.extraHeader')
  assert.match(env.GIT_CONFIG_VALUE_0, /^Authorization: Basic [A-Za-z0-9+/=]+$/)
  assert.equal(
    Buffer.from(env.GIT_CONFIG_VALUE_0.replace(/^Authorization: Basic /, ''), 'base64').toString(),
    `x-access-token:${token}`
  )
  assert.equal(env.HOME, '/tmp/home')
  assert.throws(() => buildGithubGitEnv('ghs_bad token', {}), SecretsError)
})

test('mintGithubToken falls back to the host token store when ambient OpenBao env is stale', () => {
  const calls = []
  const token = 'ghs_' + 'a'.repeat(24)
  const env = {
    PATH: '/usr/bin',
    HOME: '/tmp/home',
    BAO_ADDR: 'https://openbao.example.test',
    BAO_TOKEN: 'stale-token',
    VAULT_TOKEN: 'stale-vault-token',
  }
  const minted = mintGithubToken({
    repo: 'podverse/podverse',
    openbaoPath: 'secret/infra/github/agents/alice',
    env,
    spawnSyncImpl: (bin, args, options) => {
      calls.push(options.env)
      if (calls.length === 1) {
        return { status: 2, stdout: '', stderr: 'OpenBao credential is unavailable; log in with your workstation user (workstation-<handle>) first' }
      }
      return { status: 0, stdout: JSON.stringify({ token, expires_at: 2000000000 }) }
    },
    now: () => 1000,
  })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].BAO_TOKEN, 'stale-token')
  assert.equal(calls[1].BAO_TOKEN, undefined)
  assert.equal(calls[1].VAULT_TOKEN, undefined)
  assert.equal(calls[1].OPENBAO_TOKEN, undefined)
  assert.equal(calls[1].BAO_ADDR, 'https://openbao.example.test')
  assert.equal(minted.token, token)
  assert.deepEqual(withoutOpenBaoTokenEnv(env), {
    PATH: '/usr/bin',
    HOME: '/tmp/home',
    BAO_ADDR: 'https://openbao.example.test',
  })
})

test('mintGithubToken accepts modern hyphen/dot-bearing ghs_ tokens', () => {
  const token = 'ghs_6abcdEFG.1234-xyz_' + 'a'.repeat(20)
  const minted = mintGithubToken({
    repo: 'podverse/podverse',
    openbaoPath: 'secret/infra/github/agents/alice',
    spawnSyncImpl: () => ({
      status: 0,
      stdout: JSON.stringify({ token, expires_at: 2000000000 }),
    }),
    now: () => 1000,
  })
  assert.equal(minted.token, token)
})

test('loadApproleToken reads Keychain entries and logs in with JSON over stdin without leaking secrets', () => {
  const handle = 'alice'
  const roleId = 'role-id-secret-123'
  const secretId = 'secret-id-secret-456'
  const clientToken = 'hvs.approle-client-token-789'
  const calls = []
  const spawnMock = (bin, args, options) => {
    calls.push({ bin, args, options })
    if (bin === 'security') {
      assert.equal(args.includes('-w'), true)
      assert.equal(args[args.indexOf('-a') + 1], handle)
      const service = args[args.indexOf('-s') + 1]
      const value =
        service === APPROLE_ROLE_ID_SERVICE
          ? roleId
          : service === APPROLE_SECRET_ID_SERVICE
            ? secretId
            : null
      assert.ok(value)
      assert.equal(args.join(' ').includes(roleId), false)
      assert.equal(args.join(' ').includes(secretId), false)
      return { status: 0, stdout: `${value}\n` }
    }
    if (bin === 'bao') {
      assert.deepEqual(args, ['write', '-format=json', 'auth/approle/login', '-'])
      assert.equal(args.join(' ').includes(roleId), false)
      assert.equal(args.join(' ').includes(secretId), false)
      assert.equal(
        options.input,
        JSON.stringify({ role_id: roleId, secret_id: secretId })
      )
      assert.equal(options.env.BAO_TOKEN, undefined)
      assert.equal(options.env.VAULT_TOKEN, undefined)
      assert.equal(options.env.OPENBAO_TOKEN, undefined)
      return {
        status: 0,
        stdout: JSON.stringify({ auth: { client_token: clientToken } }),
      }
    }
    throw new Error(`unexpected command ${bin}`)
  }

  const result = loadApproleToken({
    openbaoPath: 'secret/infra/github/agents/alice',
    env: {
      PATH: '/usr/bin',
      BAO_ADDR: 'https://openbao.example.test',
      BAO_TOKEN: 'stale-token',
    },
    spawnSyncImpl: spawnMock,
  })

  assert.deepEqual(result, { handle, token: clientToken })
  assert.equal(calls.length, 3)
  assert.equal(calls[0].options.env.BAO_TOKEN, 'stale-token')
})

test('AppRole handle override validation rejects unsafe handles', () => {
  assert.equal(
    deriveApproleHandle({
      openbaoPath: 'secret/infra/github/agents/ignored',
      env: { ORG_SANDBOX_APPROLE_HANDLE: 'bob' },
    }),
    'bob'
  )
  assert.equal(
    deriveApproleHandle({
      openbaoPath: 'secret/infra/github/agents/alice',
      env: {},
    }),
    'alice'
  )
  assert.equal(
    deriveApproleHandle({
      openbaoPath: 'secret/infra/github/agents/Alice.Smith',
      env: {},
    }),
    null
  )
  assert.throws(
    () =>
      deriveApproleHandle({
        openbaoPath: 'secret/infra/github/agents/alice',
        env: { ORG_SANDBOX_APPROLE_HANDLE: '../root' },
      }),
    SecretsError
  )
})

test('loadApproleToken falls back cleanly when Keychain entries are absent', () => {
  const calls = []
  const spawnMock = (bin, args) => {
    calls.push({ bin, args })
    if (bin === 'security') {
      return { status: 44, stdout: '', stderr: 'item not found' }
    }
    throw new Error(`unexpected OpenBao login: ${args.join(' ')}`)
  }
  assert.equal(
    loadApproleToken({
      openbaoPath: 'secret/infra/github/agents/alice',
      spawnSyncImpl: spawnMock,
    }),
    null
  )
  assert.equal(calls.length, 1)
  assert.equal(calls[0].bin, 'security')

  const missingSecurityCalls = []
  assert.equal(
    loadApproleToken({
      openbaoPath: 'secret/infra/github/agents/alice',
      spawnSyncImpl: (bin) => {
        missingSecurityCalls.push(bin)
        return { error: Object.assign(new Error('missing'), { code: 'ENOENT' }) }
      },
    }),
    null
  )
  assert.deepEqual(missingSecurityCalls, ['security'])
})

test('AppRole login errors redact role_id and secret_id', () => {
  const roleId = 'role-id-secret-123'
  const secretId = 'secret-id-secret-456'
  const spawnMock = (bin, args) => {
    if (bin === 'security') {
      const service = args[args.indexOf('-s') + 1]
      return {
        status: 0,
        stdout:
          service === APPROLE_ROLE_ID_SERVICE
            ? roleId
            : service === APPROLE_SECRET_ID_SERVICE
              ? secretId
              : '',
      }
    }
    return {
      status: 1,
      stderr: `login failed for ${roleId} / ${secretId}\n`,
    }
  }
  assert.throws(
    () =>
      loadApproleToken({
        openbaoPath: 'secret/infra/github/agents/alice',
        spawnSyncImpl: spawnMock,
      }),
    (error) => {
      assert.ok(error instanceof SecretsError)
      assert.match(error.message, /AppRole login failed/)
      assert.equal(error.message.includes(roleId), false)
      assert.equal(error.message.includes(secretId), false)
      return true
    }
  )
})

test('mintGithubToken passes the AppRole token over stdin and keeps it out of argv and env', () => {
  const handle = 'alice'
  const roleId = 'role-id-secret-123'
  const secretId = 'secret-id-secret-456'
  const clientToken = 'hvs.approle-client-token-789'
  const githubToken = 'ghs_' + 'a'.repeat(24)
  const pythonCalls = []
  const approleSpawn = (bin, args) => {
    if (bin === 'security') {
      const service = args[args.indexOf('-s') + 1]
      assert.equal(args[args.indexOf('-a') + 1], handle)
      return {
        status: 0,
        stdout:
          service === APPROLE_ROLE_ID_SERVICE
            ? roleId
            : service === APPROLE_SECRET_ID_SERVICE
              ? secretId
              : '',
      }
    }
    assert.equal(bin, 'bao')
    assert.deepEqual(args, ['write', '-format=json', 'auth/approle/login', '-'])
    return {
      status: 0,
      stdout: JSON.stringify({ auth: { client_token: clientToken } }),
    }
  }
  const minted = mintGithubToken({
    repo: 'podverse/podverse',
    openbaoPath: 'secret/infra/github/agents/alice',
    env: {
      PATH: '/usr/bin',
      HOME: '/tmp/home',
      BAO_TOKEN: 'stale-token',
    },
    approleSpawnSyncImpl: approleSpawn,
    spawnSyncImpl: (bin, args, options) => {
      pythonCalls.push({ bin, args, options })
      return {
        status: 0,
        stdout: JSON.stringify({ token: githubToken, expires_at: 2000000000 }),
      }
    },
    now: () => 1000,
  })

  assert.equal(pythonCalls.length, 1)
  const call = pythonCalls[0]
  assert.equal(call.bin, 'python3')
  assert.ok(call.args.includes('--approle-token-stdin'))
  const joinedArgs = call.args.join(' ')
  for (const secret of [roleId, secretId, clientToken]) {
    assert.equal(joinedArgs.includes(secret), false)
  }
  assert.equal(call.options.input, JSON.stringify({ openbao_token: clientToken }))
  assert.equal(call.options.env.BAO_TOKEN, undefined)
  assert.equal(call.options.env.VAULT_TOKEN, undefined)
  assert.equal(call.options.env.OPENBAO_TOKEN, undefined)
  const serializedEnv = JSON.stringify(call.options.env)
  for (const secret of [roleId, secretId, clientToken]) {
    assert.equal(serializedEnv.includes(secret), false)
  }
  assert.equal(minted.token, githubToken)
  assert.equal(minted.mintedAtMs, 1000)
})

test('mintGithubToken falls back to the host bao token store when AppRole entries are absent', () => {
  const token = 'ghs_' + 'a'.repeat(24)
  const approleCalls = []
  const pythonCalls = []
  const minted = mintGithubToken({
    repo: 'podverse/podverse',
    openbaoPath: 'secret/infra/github/agents/alice',
    env: { PATH: '/usr/bin', HOME: '/tmp/home', BAO_TOKEN: 'workstation-token' },
    approleSpawnSyncImpl: (bin, args) => {
      approleCalls.push({ bin, args })
      return { status: 44, stdout: '', stderr: 'item not found' }
    },
    spawnSyncImpl: (bin, args, options) => {
      pythonCalls.push({ bin, args, options })
      return {
        status: 0,
        stdout: JSON.stringify({ token, expires_at: 2000000000 }),
      }
    },
    now: () => 1000,
  })

  assert.equal(approleCalls.length, 1)
  assert.equal(approleCalls[0].bin, 'security')
  assert.equal(pythonCalls.length, 1)
  assert.equal(pythonCalls[0].args.includes('--approle-token-stdin'), false)
  assert.equal(pythonCalls[0].options.input, undefined)
  assert.equal(pythonCalls[0].options.env.BAO_TOKEN, 'workstation-token')
  assert.equal(minted.token, token)
})

test('mintGithubToken rejects alpha-deploy before spawning and rejects non-ghs tokens', () => {
  let spawned = false
  assert.throws(
    () =>
      mintGithubToken({
        repo: 'podverse/podverse',
        openbaoPath: 'secret/infra/github/alpha-deploy',
        spawnSyncImpl: () => {
          spawned = true
          return { status: 0, stdout: '{}' }
        },
      }),
    /alpha-deploy/
  )
  assert.equal(spawned, false)

  assert.throws(
    () =>
      mintGithubToken({
        repo: 'podverse/podverse',
        openbaoPath: 'secret/infra/github/agents/alice',
        spawnSyncImpl: () => ({
          status: 0,
          stdout: JSON.stringify({ token: 'ghp_' + 'a'.repeat(24), expires_at: 2000000000 }),
        }),
      }),
    /ghs_/
  )
  assert.throws(
    () =>
      mintGithubToken({
        repo: 'bad-repo',
        openbaoPath: 'secret/infra/github/agents/alice',
        spawnSyncImpl: () => ({ status: 0, stdout: '{}' }),
      }),
    /owner\/name/
  )
})
