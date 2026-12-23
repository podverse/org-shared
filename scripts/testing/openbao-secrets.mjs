#!/usr/bin/env node
// Dependency-free OpenBao KV v2 secret loader.
// Secret values are only placed in the child process environment, never printed.

import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { constants as osConstants, homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_AUDIENCE = 'openbao';
const DEFAULT_AUTH_MOUNT = 'jwt';
const DEFAULT_TIMEOUT_MS = 15000;
const ENV_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export class OpenBaoSecretsError extends Error {
  constructor(message) {
    super(message);
    this.name = 'OpenBaoSecretsError';
  }
}

function fail(message) {
  throw new OpenBaoSecretsError(message);
}

function describeArgument(argument) {
  return /^--[a-z][a-z0-9-]*$/.test(argument) ? argument : '(unrecognized argument)';
}

export function parseLoaderArgs(argv) {
  const options = {
    addr: null,
    role: null,
    audience: null,
    auth: null,
    authMount: null,
    tokenFile: null,
    timeoutMs: null,
    path: null,
    manifest: null,
    provider: null,
    maps: [],
    quiet: false,
    help: false,
    command: [],
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--') {
      options.command = argv.slice(index + 1);
      break;
    }
    if (argument === '--help' || argument === '-h') {
      options.help = true;
      continue;
    }
    if (argument === '--quiet') {
      options.quiet = true;
      continue;
    }

    const valueOptions = {
      '--addr': 'addr',
      '--role': 'role',
      '--audience': 'audience',
      '--auth': 'auth',
      '--auth-mount': 'authMount',
      '--token-file': 'tokenFile',
      '--timeout-ms': 'timeoutMs',
      '--path': 'path',
      '--manifest': 'manifest',
      '--provider': 'provider',
    };

    if (argument === '--map') {
      const value = argv[index + 1];
      if (value === undefined) fail('Missing value for --map');
      index += 1;
      options.maps.push(parseMapValue(value));
      continue;
    }

    const key = valueOptions[argument];
    if (!key) fail(`Unknown option: ${describeArgument(argument)}`);
    const value = argv[index + 1];
    if (value === undefined) fail(`Missing value for ${argument}`);
    index += 1;
    options[key] = value;
  }

  return options;
}

function parseMapValue(value) {
  const separator = value.indexOf('=');
  if (separator <= 0 || separator === value.length - 1) {
    fail('--map must use <logical-key>=<ENV_VAR>');
  }
  const logicalKey = value.slice(0, separator).trim();
  const envName = value.slice(separator + 1).trim();
  if (!logicalKey) fail('--map logical key must not be empty');
  if (!ENV_NAME_PATTERN.test(envName))
    fail(`Invalid environment variable name for key ${logicalKey}`);
  return { logicalKey, envName };
}

function validateMapping(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    fail('At least one secret key mapping is required');
  }
  const logicalKeys = new Set();
  const envNames = new Set();
  const mapping = [];
  for (const entry of entries) {
    if (
      !entry ||
      typeof entry.logicalKey !== 'string' ||
      !entry.logicalKey.trim() ||
      typeof entry.envName !== 'string' ||
      !ENV_NAME_PATTERN.test(entry.envName)
    ) {
      fail('Secret key mapping is invalid');
    }
    const logicalKey = entry.logicalKey.trim();
    if (logicalKeys.has(logicalKey)) fail(`Duplicate secret key mapping: ${logicalKey}`);
    if (envNames.has(entry.envName))
      fail(`Duplicate environment variable mapping: ${entry.envName}`);
    logicalKeys.add(logicalKey);
    envNames.add(entry.envName);
    mapping.push({ logicalKey, envName: entry.envName });
  }
  return mapping;
}

export function parseProviderManifest(rawText, source = 'manifest') {
  let manifest;
  try {
    manifest = JSON.parse(rawText);
  } catch {
    fail(`Provider manifest is not valid JSON: ${source}`);
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    fail(`Provider manifest must be a JSON object: ${source}`);
  }
  return manifest;
}

export function readProviderManifest(file) {
  if (!file || typeof file !== 'string') fail('Provider manifest path is required');
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    fail(`Cannot read provider manifest: ${file}`);
  }
  return parseProviderManifest(text, file);
}

export function resolveProviderMapping(manifest, provider) {
  if (typeof provider !== 'string' || !provider.trim()) fail('Provider name is required');
  const providers = manifest?.providers;
  if (!providers || typeof providers !== 'object' || Array.isArray(providers)) {
    fail('Provider manifest is missing a providers map');
  }
  if (!Object.hasOwn(providers, provider)) {
    fail(`Provider manifest has no entry for provider: ${provider}`);
  }
  const entry = providers[provider];
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    fail(`Provider manifest entry is invalid: ${provider}`);
  }
  if (typeof entry.secretPath !== 'string' || !entry.secretPath.trim()) {
    fail(`Provider manifest entry ${provider} is missing secretPath`);
  }
  const credentials = entry.credentials;
  if (!credentials || typeof credentials !== 'object' || Array.isArray(credentials)) {
    fail(`Provider manifest entry ${provider} is missing credentials mapping`);
  }
  const entries = [];
  for (const [logicalKey, envName] of Object.entries(credentials)) {
    if (!logicalKey.trim()) fail(`Provider manifest entry ${provider} has an empty key name`);
    if (typeof envName !== 'string' || !ENV_NAME_PATTERN.test(envName)) {
      fail(`Provider manifest entry ${provider} has an invalid environment variable name`);
    }
    entries.push({ logicalKey, envName });
  }
  return {
    secretPath: entry.secretPath.trim(),
    mapping: validateMapping(entries),
  };
}

function isLoopbackHost(hostname) {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname === '::1'
  );
}

function assertHttpUrl(url, label) {
  if (url.protocol === 'https:') return;
  if (url.protocol === 'http:' && isLoopbackHost(url.hostname)) return;
  fail(`${label} must use https (http is allowed only for localhost)`);
}

export function validateOpenBaoAddress(rawAddress) {
  if (!rawAddress || typeof rawAddress !== 'string' || !rawAddress.trim()) {
    fail('OpenBao address is required (--addr or OPENBAO_ADDR)');
  }
  let url;
  try {
    url = new URL(rawAddress.trim());
  } catch {
    fail('OpenBao address is not a valid URL');
  }
  assertHttpUrl(url, 'OpenBao address');
  if (url.username || url.password) fail('OpenBao address must not include credentials');
  if (url.search || url.hash) fail('OpenBao address must not include a query or fragment');
  url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString().replace(/\/$/, '');
}

export function resolveConnectionConfig(options = {}, env = process.env) {
  const rawAddress = options.addr || env.OPENBAO_ADDR || env.BAO_ADDR || env.VAULT_ADDR || '';
  const addr = validateOpenBaoAddress(rawAddress);

  const role = (options.role || env.OPENBAO_ROLE || '').trim();
  const audience = (options.audience || env.OPENBAO_AUDIENCE || DEFAULT_AUDIENCE).trim();
  if (!audience) fail('OpenBao OIDC audience must not be empty');

  const auth = (options.auth || env.OPENBAO_AUTH || 'auto').trim();
  if (!['auto', 'oidc', 'token'].includes(auth)) {
    fail('OpenBao auth mode must be auto, oidc, or token');
  }

  const authMount = (options.authMount || env.OPENBAO_AUTH_MOUNT || DEFAULT_AUTH_MOUNT).trim();
  if (!authMount) fail('OpenBao JWT auth mount must not be empty');

  const tokenFile = (options.tokenFile || env.OPENBAO_TOKEN_FILE || '').trim();
  const namespace = (
    options.namespace ||
    env.OPENBAO_NAMESPACE ||
    env.VAULT_NAMESPACE ||
    ''
  ).trim();

  const timeoutRaw = options.timeoutMs ?? env.OPENBAO_TIMEOUT_MS;
  const timeoutMs =
    timeoutRaw === undefined || timeoutRaw === null || timeoutRaw === ''
      ? DEFAULT_TIMEOUT_MS
      : Number(timeoutRaw);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 120000) {
    fail('OpenBao timeout must be a positive number of milliseconds (max 120000)');
  }

  return { addr, role, audience, auth, authMount, tokenFile, namespace, timeoutMs };
}

export function resolveCliConfig(args, env = process.env) {
  const usesManifest = Boolean(args.manifest || args.provider);
  let secretPath;
  let mapping;

  if (usesManifest) {
    if (!args.manifest || !args.provider) {
      fail('Use --manifest together with --provider');
    }
    if (args.path || args.maps.length > 0) {
      fail('Do not combine --manifest/--provider with --path/--map');
    }
    const manifest = readProviderManifest(args.manifest);
    const provider = resolveProviderMapping(manifest, args.provider);
    secretPath = provider.secretPath;
    mapping = provider.mapping;
  } else {
    if (!args.path) fail('OpenBao secret path is required (--path or --manifest/--provider)');
    if (args.maps.length === 0) {
      fail('At least one --map <logical-key>=<ENV_VAR> is required');
    }
    secretPath = args.path.trim();
    mapping = validateMapping(args.maps);
  }

  const connection = resolveConnectionConfig(args, env);
  return { ...connection, path: secretPath, mapping };
}

export function buildKvDataUrl(addr, kvPath) {
  const rawPath = typeof kvPath === 'string' ? kvPath.trim().replace(/^\/+/, '') : '';
  if (!rawPath) fail('OpenBao secret path is required');
  const segments = rawPath.split('/');
  if (segments.length < 2) {
    fail(`OpenBao KV v2 path must include a mount and key path: ${rawPath}`);
  }
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..') {
      fail(`OpenBao secret path is invalid: ${rawPath}`);
    }
  }
  const [mount, ...rest] = segments;
  const encoded = rest.map((segment) => encodeURIComponent(segment)).join('/');
  return `${addr}/v1/${encodeURIComponent(mount)}/data/${encoded}`;
}

function addNamespaceHeader(headers, namespace) {
  if (namespace) headers['X-Vault-Namespace'] = namespace;
  return headers;
}

async function requestJson(fetchImpl, url, { method, headers, body, timeoutMs, label }) {
  let response;
  try {
    response = await fetchImpl(url, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const code = error?.cause?.code || error?.code || error?.name || 'network error';
    fail(`${label} failed: ${code}`);
  }
  if (!response.ok) {
    fail(`${label} failed with HTTP ${response.status}`);
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    fail(`${label} returned malformed JSON`);
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    fail(`${label} returned malformed JSON`);
  }
  return payload;
}

async function requestGithubOidcToken(config, env, fetchImpl) {
  const requestUrl = env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const requestToken = env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!requestUrl || !requestToken) {
    fail(
      'OpenBao GitHub OIDC auth requires ACTIONS_ID_TOKEN_REQUEST_URL and ACTIONS_ID_TOKEN_REQUEST_TOKEN',
    );
  }
  let url;
  try {
    url = new URL(requestUrl);
  } catch {
    fail('ACTIONS_ID_TOKEN_REQUEST_URL is not a valid URL');
  }
  assertHttpUrl(url, 'ACTIONS_ID_TOKEN_REQUEST_URL');
  url.searchParams.set('audience', config.audience);

  const payload = await requestJson(fetchImpl, url.toString(), {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${requestToken}`,
      Accept: 'application/json',
    },
    timeoutMs: config.timeoutMs,
    label: 'GitHub OIDC token request',
  });
  if (typeof payload.value !== 'string' || payload.value.length === 0) {
    fail('GitHub OIDC token response is missing value');
  }
  return payload.value;
}

async function loginWithJwt(config, jwt, fetchImpl) {
  const url = `${config.addr}/v1/auth/${encodeURIComponent(config.authMount)}/login`;
  const headers = addNamespaceHeader(
    {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    config.namespace,
  );
  const payload = await requestJson(fetchImpl, url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ role: config.role, jwt }),
    timeoutMs: config.timeoutMs,
    label: 'OpenBao JWT login',
  });
  const token = payload?.auth?.client_token;
  if (typeof token !== 'string' || token.length === 0) {
    fail('OpenBao JWT login response is missing auth.client_token');
  }
  return token;
}

function readLocalToken(config, env, homeDir) {
  const explicitFile = config.tokenFile;
  if (explicitFile) {
    let raw;
    try {
      raw = readFileSync(explicitFile, 'utf8');
    } catch {
      fail(`Cannot read OpenBao token file: ${explicitFile}`);
    }
    const token = raw.trim();
    if (!token) fail(`OpenBao token file is empty: ${explicitFile}`);
    return token;
  }

  const envToken = env.BAO_TOKEN || env.VAULT_TOKEN;
  if (typeof envToken === 'string' && envToken.trim()) return envToken.trim();

  const defaultFile = path.join(homeDir || env.HOME || homedir(), '.vault-token');
  if (existsSync(defaultFile)) {
    let raw;
    try {
      raw = readFileSync(defaultFile, 'utf8');
    } catch {
      fail('Cannot read OpenBao token file from bao login');
    }
    const token = raw.trim();
    if (token) return token;
  }

  fail(
    'OpenBao token auth requires BAO_TOKEN, VAULT_TOKEN, --token-file, or a ~/.vault-token from bao login',
  );
}

function chooseAuthMode(config, env) {
  if (config.auth === 'oidc' || config.auth === 'token') return config.auth;
  if (env.ACTIONS_ID_TOKEN_REQUEST_URL || env.ACTIONS_ID_TOKEN_REQUEST_TOKEN || config.role) {
    return 'oidc';
  }
  return 'token';
}

async function resolveAccessToken(config, env, fetchImpl, homeDir) {
  const authMode = chooseAuthMode(config, env);
  if (authMode === 'oidc') {
    if (!config.role) fail('OpenBao OIDC auth requires --role or OPENBAO_ROLE');
    const jwt = await requestGithubOidcToken(config, env, fetchImpl);
    const token = await loginWithJwt(config, jwt, fetchImpl);
    return { token, authMode };
  }
  return { token: readLocalToken(config, env, homeDir), authMode };
}

async function readKvSecret(config, token, fetchImpl) {
  const url = buildKvDataUrl(config.addr, config.path);
  const headers = addNamespaceHeader(
    {
      'X-Vault-Token': token,
      Accept: 'application/json',
    },
    config.namespace,
  );
  const payload = await requestJson(fetchImpl, url, {
    method: 'GET',
    headers,
    timeoutMs: config.timeoutMs,
    label: `OpenBao secret read for ${config.path}`,
  });
  const data = payload?.data?.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    fail(`OpenBao KV response for ${config.path} is missing data.data`);
  }
  return data;
}

export async function loadSecretEnv(
  config,
  { env = process.env, fetchImpl = fetch, homeDir = env.HOME || homedir() } = {},
) {
  if (!config || typeof config !== 'object') fail('OpenBao loader config is required');
  if (!config.path) fail('OpenBao secret path is required');
  if (!Array.isArray(config.mapping) || config.mapping.length === 0) {
    fail('At least one secret key mapping is required');
  }
  const addr = validateOpenBaoAddress(config.addr);
  const normalized = { ...config, addr };

  const { token, authMode } = await resolveAccessToken(normalized, env, fetchImpl, homeDir);
  const secretData = await readKvSecret(normalized, token, fetchImpl);

  const secretEnv = {};
  const envNames = [];
  for (const { logicalKey, envName } of normalized.mapping) {
    if (!Object.hasOwn(secretData, logicalKey)) {
      fail(`OpenBao secret at ${normalized.path} is missing required key: ${logicalKey}`);
    }
    const value = secretData[logicalKey];
    if (typeof value !== 'string' || value.length === 0) {
      fail(`OpenBao secret key ${logicalKey} at ${normalized.path} must be a non-empty string`);
    }
    secretEnv[envName] = value;
    envNames.push(envName);
  }

  return { secretEnv, envNames, path: normalized.path, authMode };
}

export function spawnChildCommand(
  command,
  args,
  envOverlay,
  { env = process.env, spawnImpl = spawn } = {},
) {
  if (!command) fail('A command is required after --');
  return new Promise((resolvePromise, reject) => {
    let child;
    try {
      child = spawnImpl(command, args, {
        stdio: 'inherit',
        env: { ...env, ...envOverlay },
      });
    } catch (error) {
      reject(new OpenBaoSecretsError(`Command failed to start (${error?.code || 'error'})`));
      return;
    }

    const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
    const forwardSignal = (signal) => {
      if (!child.killed) child.kill(signal);
    };
    for (const signal of signals) process.on(signal, forwardSignal);

    const cleanup = () => {
      for (const signal of signals) process.off(signal, forwardSignal);
    };

    child.on('error', (error) => {
      cleanup();
      reject(new OpenBaoSecretsError(`Command failed to start (${error?.code || 'error'})`));
    });
    child.on('exit', (code, signal) => {
      cleanup();
      if (signal) {
        resolvePromise(128 + (osConstants.signals[signal] || 0));
      } else {
        resolvePromise(code ?? 1);
      }
    });
  });
}

export const LOADER_USAGE = `Usage:
  node scripts/testing/openbao-secrets.mjs --path <kv-path> \\
    --map <logical-key>=<ENV_VAR> [options] -- <command> [args...]
  node scripts/testing/openbao-secrets.mjs --manifest <file> --provider <name> \\
    [options] -- <command> [args...]

Options:
  --path <kv-path>       KV v2 path, e.g. secret/ci/podverse/providers/browserstack
  --map <key>=<ENV_VAR>  Repeatable credential mapping
  --manifest <file>      Provider credential mapping JSON
  --provider <name>      Provider entry in the manifest
  --addr <url>           OpenBao address (env: OPENBAO_ADDR, BAO_ADDR, VAULT_ADDR)
  --role <role>          GitHub Actions OIDC role (env: OPENBAO_ROLE)
  --audience <audience>  OIDC audience (env: OPENBAO_AUDIENCE, default: openbao)
  --auth <mode>          auto, oidc, or token (env: OPENBAO_AUTH, default: auto)
  --auth-mount <mount>   JWT auth mount (env: OPENBAO_AUTH_MOUNT, default: jwt)
  --token-file <path>    Local token file outside the repository
  --timeout-ms <ms>      HTTP timeout in milliseconds (default: 15000)
  --quiet                Suppress the success status line
  -h, --help             Show this help
`;

export async function runLoaderCli(
  argv = process.argv.slice(2),
  {
    env = process.env,
    fetchImpl = fetch,
    spawnImpl = spawn,
    stdout = process.stdout,
    stderr = process.stderr,
    homeDir,
  } = {},
) {
  const args = parseLoaderArgs(argv);
  if (args.help) {
    stdout.write(LOADER_USAGE);
    return 0;
  }
  if (args.command.length === 0) fail('A command is required after --');
  const config = resolveCliConfig(args, env);
  const result = await loadSecretEnv(config, { env, fetchImpl, homeDir });
  if (!args.quiet) {
    stderr.write(
      `openbao-secrets: loaded ${result.envNames.length} credential(s) from ${result.path} via ${result.authMode} auth\n`,
    );
  }
  const [command, ...commandArgs] = args.command;
  return await spawnChildCommand(command, commandArgs, result.secretEnv, { env, spawnImpl });
}

function safeErrorMessage(error) {
  if (error instanceof OpenBaoSecretsError) return error.message;
  return `unexpected ${error?.name || 'error'}`;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  runLoaderCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      process.stderr.write(`openbao-secrets: ${safeErrorMessage(error)}\n`);
      process.exitCode = 1;
    });
}
