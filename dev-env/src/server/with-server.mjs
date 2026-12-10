#!/usr/bin/env node
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveBaseUrl } from '../lib/config.mjs';

const serveScript = path.join(path.dirname(fileURLToPath(import.meta.url)), 'serve.mjs');
const HEALTH_WAIT_MS = 15_000;

function commandAfterSeparator(argv) {
  const index = argv.indexOf('--');
  if (index === -1) {
    return [];
  }
  return argv.slice(index + 1);
}

async function isHealthy(baseUrl) {
  try {
    const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(1000) });
    return response.ok;
  } catch {
    return false;
  }
}

async function waitUntilHealthy(baseUrl, child) {
  const deadline = Date.now() + HEALTH_WAIT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      return false;
    }
    if (await isHealthy(baseUrl)) {
      return true;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
  }
  return false;
}

function runCommand(command) {
  return new Promise((resolve) => {
    const child = spawn(command[0], command.slice(1), { stdio: 'inherit' });
    child.on('error', () => resolve(1));
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null) {
      resolve();
      return;
    }
    const kill = setTimeout(() => {
      child.kill('SIGKILL');
    }, 2000);
    child.on('exit', () => {
      clearTimeout(kill);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

const command = commandAfterSeparator(process.argv.slice(2));
if (command.length === 0) {
  process.stderr.write('usage: node src/server/with-server.mjs -- <command> [args]\n');
  process.exit(1);
}

const baseUrl = resolveBaseUrl();
const alreadyServing = await isHealthy(baseUrl);
let server = null;
if (!alreadyServing) {
  server = spawn(process.execPath, [serveScript], { stdio: 'inherit' });
  const ready = await waitUntilHealthy(baseUrl, server);
  if (!ready) {
    await stopServer(server);
    process.stderr.write(`org-dev-env did not become healthy at ${baseUrl}.\n`);
    process.exit(1);
  }
}

let code = 1;
try {
  code = await runCommand(command);
} finally {
  if (server !== null) {
    await stopServer(server);
  }
}
process.exit(code);
