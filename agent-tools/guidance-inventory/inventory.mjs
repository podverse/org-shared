#!/usr/bin/env node
// Prints guidance roll-ups and writes CSV and Markdown reports.
// Approximate tokens are bytes / 4, rounded.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { runInventory } from './lib.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const opts = {
    transcripts: false,
    workspaceFile: null,
    outDir: null,
    transcriptsRoot: null,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--transcripts') opts.transcripts = true;
    else if (arg === '--workspace') opts.workspaceFile = argv[++i];
    else if (arg === '--out') opts.outDir = argv[++i];
    else if (arg === '--transcripts-root') opts.transcriptsRoot = argv[++i];
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

function defaultWorkspace() {
  let dir = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    const candidate = path.join(dir, 'org.code-workspace');
    if (existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(SCRIPT_DIR, '../../org.code-workspace');
}

const help = `Usage: node agent-tools/guidance-inventory/inventory.mjs [--transcripts] [--workspace file] [--out dir] [--transcripts-root dir]

Prints roll-ups and writes CSV and Markdown under .artifacts/agent-efficiency/inventory/.
--transcripts counts local Cursor transcript reads and abc* invocations. Counts only.
`;

try {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(help);
    process.exit(0);
  }
  const { outDir, markdown } = runInventory({
    workspaceFile: args.workspaceFile ?? defaultWorkspace(),
    outDir: args.outDir,
    transcripts: args.transcripts,
    transcriptsRoot: args.transcriptsRoot,
  });
  process.stdout.write(markdown);
  process.stdout.write(`\nWrote ${outDir}\n`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
}
