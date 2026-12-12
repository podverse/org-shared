#!/usr/bin/env node
// Plants canary files in a scratch git repo and asks Cursor and OpenCode which tokens are
// already in context. Output stays in gitignored .artifacts/agent-efficiency/probes/.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CATALOG, PROMPTS, extractTokens, matrix } from './lib/catalog.mjs';
import { buildLinks, buildMulti, buildPlain } from './lib/fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ORG_SHARED_ROOT = path.resolve(HERE, '../..');
const MODELS = JSON.parse(readFileSync(path.join(HERE, '../agent-bench/models.json'), 'utf8'));

const RUNS = [
  { id: 'cursor-root', harness: 'cursor', fixture: 'plain', kind: 'list' },
  { id: 'cursor-mention', harness: 'cursor', fixture: 'plain', kind: 'mention' },
  { id: 'cursor-touch', harness: 'cursor', fixture: 'plain', kind: 'touch', maxToolCalls: 4 },
  { id: 'cursor-shell', harness: 'cursor', fixture: 'plain', kind: 'shell', maxToolCalls: 3 },
  { id: 'cursor-links', harness: 'cursor', fixture: 'links', kind: 'list' },
  { id: 'cursor-multi', harness: 'cursor', fixture: 'multi', kind: 'list', cwd: 'a' },
  { id: 'opencode-root', harness: 'opencode', fixture: 'plain', kind: 'list', standalone: true },
  { id: 'opencode-mention', harness: 'opencode', fixture: 'plain', kind: 'mention', standalone: true },
  { id: 'opencode-touch', harness: 'opencode', fixture: 'plain', kind: 'touch', standalone: true, maxToolCalls: 4 },
  { id: 'opencode-attach', harness: 'opencode', fixture: 'plain', kind: 'attach', standalone: true },
  { id: 'opencode-web-cwd', harness: 'opencode', fixture: 'plain', kind: 'cwd', standalone: true, cwd: 'apps/web' },
  { id: 'opencode-links', harness: 'opencode', fixture: 'links', kind: 'list', standalone: true },
  { id: 'opencode-command', harness: 'opencode', fixture: 'plain', kind: 'command', standalone: true, maxToolCalls: 2 },
  { id: 'opencode-agent', harness: 'opencode', fixture: 'plain', kind: 'agent', standalone: true },
  { id: 'opencode-perm', harness: 'opencode', fixture: 'plain', kind: 'perm', standalone: true, maxToolCalls: 3 },
  { id: 'opencode-parent', harness: 'opencode', fixture: 'multi', kind: 'parent', standalone: true, cwd: 'parent' },
  { id: 'opencode-service', harness: 'opencode', fixture: 'plain', kind: 'list', standalone: false },
];

function parseArgs(argv) {
  const args = { flags: new Set(), only: null, concurrency: 3, timeoutMin: 4 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--only') args.only = new Set(next().split(',').map((s) => s.trim()).filter(Boolean));
    else if (a === '--concurrency') args.concurrency = Number(next());
    else if (a === '--timeout-min') args.timeoutMin = Number(next());
    else if (a.startsWith('--')) args.flags.add(a.slice(2));
    else throw new Error(`Unexpected argument: ${a}`);
  }
  return args;
}

function walk(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, found);
    else found.push(full);
  }
  return found;
}

function plantedTokens(dir) {
  const text = walk(dir)
    .map((file) => {
      try {
        return readFileSync(file, 'utf8');
      } catch {
        return '';
      }
    })
    .join('\n');
  return extractTokens(text);
}

export function selfTest() {
  const root = path.join(os.tmpdir(), `harness-probes-self-${process.pid}`);
  rmSync(root, { recursive: true, force: true });
  const plain = buildPlain(path.join(root, 'plain'));
  const links = buildLinks(path.join(root, 'links'));
  const multi = buildMulti(path.join(root, 'multi'));
  const have = {
    plain: plantedTokens(plain),
    links: plantedTokens(links),
    multi: plantedTokens(multi.parent),
  };
  const problems = [];
  for (const row of CATALOG) {
    for (const fixture of row.fixtures) {
      if (!have[fixture].includes(row.token)) problems.push(`${fixture} missing ${row.token}`);
    }
  }
  if (plantedTokens(plain).includes('HZP3-AGENTS-LINK')) problems.push('plain fixture has a links token');
  const config = readFileSync(path.join(plain, 'opencode.json'), 'utf8');
  if (config.includes('HZP3-')) problems.push('opencode.json contains a canary token');
  for (const [name, prompt] of Object.entries(PROMPTS)) {
    if (name === 'shell') continue;
    for (const row of CATALOG) {
      if (prompt.includes(row.token)) problems.push(`prompt ${name} contains ${row.token}`);
    }
  }
  const mustRead = [
    path.join(plain, '.cursor/skills/probe-shared-skill/SKILL.md'),
    path.join(plain, '.opencode/skills/probe-shared-skill/SKILL.md'),
    path.join(plain, '.cursor/commands/probe-shared-cmd.md'),
    path.join(plain, '.opencode/commands/probe-shared-cmd.md'),
    path.join(links, 'AGENTS.md'),
    path.join(links, '.cursor/rules/linked.mdc'),
    path.join(links, '.cursor/skills/linked-cursor/SKILL.md'),
    path.join(links, '.agents/skills/linked-agents/SKILL.md'),
    path.join(links, '.opencode/skills/linked-opencode/SKILL.md'),
  ];
  for (const file of mustRead) {
    try {
      readFileSync(file);
    } catch (err) {
      problems.push(`unreadable ${path.relative(root, file)} (${err.code})`);
    }
  }
  rmSync(root, { recursive: true, force: true });
  if (problems.length) throw new Error(problems.join('\n'));
  console.log(`self-test ok (${CATALOG.length} canaries)`);
}

function materialize(scratch, spec) {
  if (spec.fixture === 'plain') {
    const dir = buildPlain(path.join(scratch, 'repo'));
    const cwd = spec.cwd ? path.join(dir, spec.cwd) : dir;
    return { cwd, primary: dir, dirs: undefined };
  }
  if (spec.fixture === 'links') {
    const dir = buildLinks(path.join(scratch, 'repo'));
    return { cwd: dir, primary: dir, dirs: undefined };
  }
  const built = buildMulti(path.join(scratch, 'ws'));
  if (spec.cwd === 'parent') return { cwd: built.parent, primary: built.parent, dirs: undefined };
  return { cwd: built.a, primary: built.a, dirs: [built.b] };
}

function markers(primary) {
  const out = path.join(primary, '.probe-out');
  const fired = ['session-start', 'before-submit', 'before-shell'].filter((name) =>
    existsSync(path.join(out, name)),
  );
  const pluginFile = path.join(out, 'plugin');
  const plugin = existsSync(pluginFile) ? readFileSync(pluginFile, 'utf8').trim() : '';
  return { fired, plugin };
}

function globalNotes() {
  const home = os.homedir();
  const paths = [
    path.join(home, '.config/opencode/AGENTS.md'),
    path.join(home, '.claude/CLAUDE.md'),
    path.join(home, '.config/opencode/skills'),
    path.join(home, '.agents/skills'),
    path.join(home, '.cursor/skills'),
  ];
  return paths.map((file) => ({ file, exists: existsSync(file) }));
}

function opencodeArgs(spec) {
  const args = ['--archived', '--auto'];
  if (spec.standalone) args.unshift('--standalone');
  if (spec.kind === 'agent') args.push('--agent', 'probe-agent');
  if (spec.kind === 'attach') args.push('--file', 'apps/web/page.txt');
  return args;
}

async function runOne(spec, args, outDir) {
  const scratch = path.join(os.tmpdir(), 'harness-probes', path.basename(outDir), spec.id);
  rmSync(scratch, { recursive: true, force: true });
  mkdirSync(scratch, { recursive: true });
  const runDir = path.join(outDir, 'runs', spec.id);
  mkdirSync(runDir, { recursive: true });
  const logFile = path.join(runDir, 'log.txt');
  const place = materialize(scratch, spec);
  mkdirSync(path.join(place.primary, '.probe-out'), { recursive: true });
  const prompt = PROMPTS[spec.kind];
  const maxToolCalls = spec.maxToolCalls ?? 0;
  console.log(`▶ ${spec.id}`);
  let result;
  try {
    if (spec.harness === 'cursor') {
      const { fetchAgentUsage, runCursor } = await import('../agent-bench/lib/run-cursor.mjs');
      result = await runCursor({
        name: `harness probe ${spec.id}`,
        prompt,
        cwd: place.cwd,
        dirs: place.dirs,
        selection: MODELS['grok-4.7-high'].cursor,
        logFile,
        timeoutMs: args.timeoutMin * 60_000,
        maxToolCalls,
        settingSources: ['project'],
      });
      result.agentUsage = await fetchAgentUsage(result.agentId, 2);
    } else {
      const { runOpenCode } = await import('./lib/run-opencode.mjs');
      result = await runOpenCode({
        prompt,
        cwd: place.cwd,
        model: MODELS['grok-4.7-high'].opencode,
        logFile,
        timeoutMs: args.timeoutMin * 60_000,
        title: `harness-probe ${spec.id}`,
        maxToolCalls,
        extraArgs: opencodeArgs(spec),
        logs: spec.standalone === true,
        env: { HARNESS_PROBE_MARKER: path.join(place.primary, '.probe-out/plugin') },
      });
    }
  } catch (err) {
    result = { status: 'error', error: err.message, answer: '', toolCalls: 0, shellCommands: [], filesRead: [] };
  }
  const observed = markers(place.primary);
  const record = {
    id: spec.id,
    harness: spec.harness,
    fixture: spec.fixture,
    kind: spec.kind,
    standalone: spec.standalone ?? null,
    status: result.status ?? 'error',
    error: result.error ?? null,
    toolCalls: result.toolCalls ?? 0,
    tools: result.tools ?? {},
    shellCommands: result.shellCommands ?? [],
    filesRead: result.filesRead ?? [],
    tokens: extractTokens(result.answer),
    answer: result.answer ?? '',
    usage: result.agentUsage?.usage ?? result.usage ?? null,
    costCents: result.agentUsage?.cost?.rawCostCents ?? (result.costUsd ? result.costUsd * 100 : null),
    durationMs: result.durationMs ?? null,
    agentId: result.agentId ?? null,
    bootDir: result.bootDir ?? null,
    markers: observed,
    stderr: result.stderr ?? '',
  };
  writeFileSync(path.join(runDir, 'result.json'), `${JSON.stringify(record, null, 2)}\n`);
  writeFileSync(path.join(runDir, 'answer.txt'), record.answer);
  if (!args.flags.has('keep')) rmSync(scratch, { recursive: true, force: true });
  const shown = record.tokens.length ? record.tokens.join(' ') : '(none)';
  const booted = record.bootDir ? ` boot=${record.bootDir}` : '';
  console.log(`  ${spec.id} ${record.status} tools=${record.toolCalls}${booted} ${shown}`);
  return record;
}

async function pool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await fn(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

function markdown(records) {
  const header = ['Location', ...records.map((r) => r.id)];
  const rows = matrix(CATALOG, records).map((row) => [row.location, ...records.map((r) => row.cells[r.id])]);
  const widths = header.map((cell, i) => Math.max(cell.length, ...rows.map((row) => String(row[i]).length)));
  const line = (cells) => `| ${cells.map((cell, i) => String(cell).padEnd(widths[i])).join(' | ')} |`;
  const body = [
    '# Harness probe matrix',
    '',
    'hit means the answer copied that token. miss means it did not. skip means that fixture does not plant the token. err means the run failed before an answer.',
    '',
    line(header),
    line(widths.map((w) => '-'.repeat(w))),
    ...rows.map(line),
    '',
    '## Runs',
    '',
  ];
  for (const record of records) {
    body.push(
      `- ${record.id}: ${record.status}, tools ${record.toolCalls}, markers ${record.markers.fired.join(',') || 'none'}, plugin ${record.markers.plugin || 'none'}`,
    );
    if (record.error) body.push(`  error: ${record.error}`);
  }
  return `${body.join('\n')}\n`;
}

function opencodeOnPath() {
  return spawnSync('opencode', ['--version'], { encoding: 'utf8' }).status === 0;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.flags.has('self-test')) {
    selfTest();
    return;
  }
  if (!opencodeOnPath()) {
    throw new Error('opencode is not on PATH. Run this from the org-shared Nix shell.');
  }
  const selected = RUNS.filter((spec) => !args.only || args.only.has(spec.id));
  if (!selected.length) throw new Error('No runs selected');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.join(ORG_SHARED_ROOT, '.artifacts/agent-efficiency/probes', stamp);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, 'globals.json'), `${JSON.stringify(globalNotes(), null, 2)}\n`);
  const cursorRuns = selected.filter((spec) => spec.harness === 'cursor');
  const openCodeRuns = selected.filter((spec) => spec.harness === 'opencode');
  const records = [
    ...(await pool(cursorRuns, args.concurrency, (spec) => runOne(spec, args, outDir))),
    ...(await pool(openCodeRuns, 1, (spec) => runOne(spec, args, outDir))),
  ];
  writeFileSync(path.join(outDir, 'results.json'), `${JSON.stringify(records, null, 2)}\n`);
  writeFileSync(path.join(outDir, 'report.md'), markdown(records));
  console.log(`\nWrote ${outDir}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
