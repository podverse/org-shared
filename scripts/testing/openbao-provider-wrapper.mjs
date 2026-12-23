#!/usr/bin/env node
// Generic OpenBao provider-credential wrapper.
// Uses OpenBao only when OPENBAO_ADDR/--addr is configured; otherwise runs the
// command with the existing environment (GitHub environment secret fallback).

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  OpenBaoSecretsError,
  loadSecretEnv,
  parseLoaderArgs,
  readProviderManifest,
  resolveConnectionConfig,
  resolveProviderMapping,
  spawnChildCommand,
} from './openbao-secrets.mjs';

export const WRAPPER_USAGE = `Usage:
  node scripts/testing/openbao-provider-wrapper.mjs --manifest <file> \\
    --provider <name> [options] -- <command> [args...]

The manifest maps a provider id to its OpenBao KV v2 path and credential/ENV names:
  {
    "providers": {
      "<provider>": {
        "secretPath": "secret/ci/podverse/providers/<provider>",
        "credentials": { "<logical-key>": "<ENV_VAR>" }
      }
    }
  }

When OPENBAO_ADDR (or --addr) is set, secrets are loaded and injected only into the
child command. When it is unset, the command runs with the existing environment.
A configured OpenBao failure fails closed and does not run the command.

Options:
  --manifest <file>      Provider credential mapping JSON
  --provider <name>      Provider entry in the manifest
  --addr <url>           OpenBao address (env: OPENBAO_ADDR; also selects OpenBao)
  --role <role>          GitHub Actions OIDC role (env: OPENBAO_ROLE)
  --audience <audience>  OIDC audience (env: OPENBAO_AUDIENCE, default: openbao)
  --auth <mode>          auto, oidc, or token (env: OPENBAO_AUTH)
  --auth-mount <mount>   JWT auth mount (env: OPENBAO_AUTH_MOUNT, default: jwt)
  --token-file <path>    Local token file outside the repository
  --timeout-ms <ms>      HTTP timeout in milliseconds (default: 15000)
  --quiet                Suppress status lines
  -h, --help             Show this help
`;

function hasOidcRequest(env) {
  return Boolean(env.ACTIONS_ID_TOKEN_REQUEST_URL || env.ACTIONS_ID_TOKEN_REQUEST_TOKEN);
}

function resolveWrapperAuth(args, env) {
  if (args.auth || env.OPENBAO_AUTH) return args.auth || env.OPENBAO_AUTH;
  const role = args.role || env.OPENBAO_ROLE || '';
  if (role || hasOidcRequest(env)) return 'oidc';
  return 'token';
}

export async function runWrapperCli(
  argv = process.argv.slice(2),
  {
    env = process.env,
    fetchImpl = fetch,
    spawnImpl,
    stdout = process.stdout,
    stderr = process.stderr,
    homeDir,
  } = {},
) {
  const args = parseLoaderArgs(argv);
  if (args.help) {
    stdout.write(WRAPPER_USAGE);
    return 0;
  }
  if (!args.manifest || !args.provider) {
    throw new OpenBaoSecretsError('--manifest and --provider are required');
  }
  if (args.path || args.maps.length > 0) {
    throw new OpenBaoSecretsError('Use --manifest/--provider instead of --path/--map');
  }
  if (args.command.length === 0) {
    throw new OpenBaoSecretsError('A command is required after --');
  }

  const addr = (args.addr || env.OPENBAO_ADDR || '').trim();
  const [command, ...commandArgs] = args.command;

  if (!addr) {
    if (!args.quiet) {
      stderr.write(
        'openbao-provider-wrapper: OpenBao not configured; running command with existing environment\n',
      );
    }
    return await spawnChildCommand(command, commandArgs, {}, { env, spawnImpl });
  }

  const manifest = readProviderManifest(args.manifest);
  const provider = resolveProviderMapping(manifest, args.provider);
  const connection = resolveConnectionConfig(
    { ...args, addr, auth: resolveWrapperAuth(args, env) },
    env,
  );
  const result = await loadSecretEnv(
    { ...connection, path: provider.secretPath, mapping: provider.mapping },
    { env, fetchImpl, homeDir },
  );
  if (!args.quiet) {
    stderr.write(
      `openbao-provider-wrapper: loaded ${result.envNames.length} credential(s) for provider ${args.provider} from ${result.path} via ${result.authMode} auth\n`,
    );
  }
  return await spawnChildCommand(command, commandArgs, result.secretEnv, { env, spawnImpl });
}

function safeErrorMessage(error) {
  if (error instanceof OpenBaoSecretsError) return error.message;
  return `unexpected ${error?.name || 'error'}`;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  runWrapperCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      process.stderr.write(`openbao-provider-wrapper: ${safeErrorMessage(error)}\n`);
      process.exitCode = 1;
    });
}
