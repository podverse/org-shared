#!/usr/bin/env node
// Fails when always-on guidance or a skill exceeds the caps in budgets.json.
// Warnings cover lint overlap and history wording. They do not change the exit code.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildReport, inventoryRepo } from './lib.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const BUDGETS_FILE = path.join(SCRIPT_DIR, 'budgets.json');

const GUIDANCE_PREFIX =
  /^(?:\.\/)?(?:\.agents\/|\.cursor\/(?:rules|skills|prompts|hooks)\/|llm\/(?:skills|rules|prompts|hooks)\/)/;

const SKILL_ID = '([a-z0-9]+(?:-[a-z0-9]+)*)';
const NAME_CITES = [
  new RegExp(`\\bskill\\s+\`${SKILL_ID}\``, 'g'),
  new RegExp(`\`${SKILL_ID}\`\\s+skill\\b`, 'g'),
  new RegExp(`\\bFollow\\s+\`${SKILL_ID}\``, 'g'),
  new RegExp(`\\bRead\\s+(?:the\\s+)?\`${SKILL_ID}\``, 'g'),
];

export function loadBudgets(file = BUDGETS_FILE) {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  if (!raw.alwaysOnBytes || typeof raw.skillBytesWithoutReference !== 'number') {
    throw new Error(`Budget file is missing alwaysOnBytes or skillBytesWithoutReference: ${file}`);
  }
  return raw;
}

function parseArgs(argv) {
  const opts = { root: process.cwd(), name: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--root') opts.root = argv[++i];
    else if (arg === '--name') opts.name = argv[++i];
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

function repoNameFromGit(root) {
  const result = spawnSync('git', ['-C', root, 'remote', 'get-url', 'origin'], {
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`Cannot read origin in ${root}. Pass --name.`);
  }
  const url = result.stdout.trim();
  const match = url.match(/[:/]([^/]+?)(?:\.git)?$/);
  if (!match) throw new Error(`Cannot read a repo name from ${url}. Pass --name.`);
  return match[1];
}

function placeholder(rel) {
  return /[<>*?{}]|\.\.\./.test(rel);
}

function citedGuidancePaths(text) {
  const found = new Set();
  for (const match of text.matchAll(/`([^`\n]+)`|\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const raw = (match[1] || match[2] || '').trim().replace(/^\/+/, '');
    if (!raw || raw.startsWith('http') || placeholder(raw)) continue;
    if (!GUIDANCE_PREFIX.test(raw)) continue;
    found.add(raw.replace(/^\.\//, '').split('#')[0].replace(/\/$/, ''));
  }
  return [...found];
}

function citedNames(text) {
  const found = new Set();
  for (const pattern of NAME_CITES) {
    for (const match of text.matchAll(pattern)) found.add(match[1]);
  }
  return [...found];
}

function instructionLoad(root, alwaysFiles) {
  const file = path.join(root, 'opencode.json');
  if (!existsSync(file)) return { bytes: 0, failures: [] };
  let json;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return { bytes: 0, failures: [] };
  }
  if (!Object.hasOwn(json, 'instructions')) return { bytes: 0, failures: [] };
  if (!Array.isArray(json.instructions)) {
    return {
      bytes: 0,
      failures: ['opencode.json instructions is always-on and must be a list of files'],
    };
  }
  const seen = new Set(alwaysFiles.map((item) => item.realpath).filter(Boolean));
  let bytes = 0;
  const failures = [];
  for (const item of json.instructions) {
    if (typeof item !== 'string' || /[*?[\]]/.test(item)) {
      failures.push(
        `opencode.json instructions entry is always-on and is not one file: ${String(item)}`,
      );
      continue;
    }
    const rel = item.replace(/^\.\//, '');
    const full = path.join(root, rel);
    if (!existsSync(full)) {
      failures.push(`opencode.json instructions file does not exist: ${rel}`);
      continue;
    }
    let real;
    try {
      real = realpathSync(full);
    } catch {
      failures.push(`opencode.json instructions file does not exist: ${rel}`);
      continue;
    }
    const st = statSync(real);
    if (!st.isFile() || seen.has(real)) continue;
    seen.add(real);
    bytes += st.size;
  }
  return { bytes, failures };
}

export function evaluateGuidance(repo, budgets) {
  const result = inventoryRepo(repo);
  const report = buildReport([repo], [{ repo, ...result }]);
  const failures = [];
  const warnings = [];
  const files = result.files;
  const always = files.filter((file) => file.alwaysOn);
  const alwaysBytes = always.reduce((sum, file) => sum + file.bytes, 0);
  const extra = instructionLoad(repo.root, always);
  failures.push(...extra.failures);
  const totalAlways = alwaysBytes + extra.bytes;
  const cap = budgets.alwaysOnBytes[repo.name];
  if (cap === undefined) {
    failures.push(`no always-on budget for ${repo.name}. Add it to budgets.json`);
  } else if (totalAlways > cap) {
    failures.push(`${repo.name} always-on is ${totalAlways} bytes. The budget is ${cap}`);
  }

  const referenceDirs = new Set(
    files.filter((file) => file.kind === 'skill-reference').map((file) => path.posix.dirname(file.path)),
  );
  const skillNames = new Set();
  const ruleNames = new Set();
  for (const file of files) {
    if (file.kind === 'skill') {
      const folder = path.posix.basename(path.posix.dirname(file.path));
      skillNames.add(folder);
      if (file.declaredName) skillNames.add(file.declaredName);
      if (!file.hasDescription) failures.push(`${file.path} has no description`);
      else if (!file.descriptionSaysWhen) {
        failures.push(`${file.path} description does not say when to use it`);
      }
      if (!file.declaredName) failures.push(`${file.path} has no name`);
      else if (file.declaredName !== folder) {
        failures.push(`${file.path} name "${file.declaredName}" does not match folder "${folder}"`);
      }
      if (file.bytes > budgets.skillBytesWithoutReference && !referenceDirs.has(path.posix.dirname(file.path))) {
        failures.push(
          `${file.path} is ${file.bytes} bytes and has no reference file. The limit is ${budgets.skillBytesWithoutReference}`,
        );
      }
    }
    if (file.kind === 'rule') {
      ruleNames.add(path.posix.basename(file.path, path.posix.extname(file.path)));
    }
    if (file.broken) failures.push(`${file.path} is a broken symlink`);
  }

  const knownNames = new Set([...skillNames, ...ruleNames]);
  for (const file of files) {
    if (!file.text) continue;
    for (const rel of citedGuidancePaths(file.text)) {
      if (existsSync(path.join(repo.root, rel))) continue;
      // Prompt templates live in the product repos. Shared skills name them.
      if (repo.name === 'org-shared' && rel.startsWith('.cursor/prompts/')) continue;
      failures.push(`${file.path} names missing guidance file ${rel}`);
    }
    for (const name of citedNames(file.text)) {
      if (!knownNames.has(name)) failures.push(`${file.path} names missing skill or rule ${name}`);
    }
    for (const match of file.text.matchAll(/^.*\bplan\s+\d+\b.*$/gim)) {
      warnings.push(`${file.path} history: ${match[0].trim().slice(0, 160)}`);
    }
  }

  for (const row of report.staleness) {
    if (row.kind === 'history-phrase' || row.kind === 'dated-note') {
      warnings.push(`${row.path} history: ${row.detail}`);
    }
  }
  for (const row of report.lint) {
    if (row.status !== 'enforced') continue;
    warnings.push(`${row.path} repeats enforced lint rule ${row.ruleId}`);
  }

  const skillList = skillDescriptionBytes(files);
  const skillCaps = budgets.skillDescriptionBytes;
  if (skillCaps && Object.hasOwn(skillCaps, repo.name) && skillList.bytes > skillCaps[repo.name]) {
    failures.push(
      `${repo.name} skill descriptions are ${skillList.bytes} bytes. The budget is ${skillCaps[repo.name]}`,
    );
  }

  return {
    failures,
    warnings,
    alwaysOnBytes: totalAlways,
    skillDescriptionBytes: skillList.bytes,
  };
}

// The skill list every turn loads. This is the YAML frontmatter body plus one
// byte, summed across harness-loaded skills that OpenCode advertises. Skills with
// metadata.opencode/autoinvoke: false or disable-model-invocation: true load only
// because the operator names them and are excluded. docs/llm/AGENT-EFFICIENCY.md
// records the same number.
export function skillDescriptionBytes(files) {
  const seen = new Set();
  let bytes = 0;
  for (const file of files) {
    if (
      file.kind !== 'skill' ||
      file.modelHidden ||
      !file.harnessLoaded ||
      file.broken ||
      !file.text
    ) {
      continue;
    }
    const key = file.realpath || `${file.repo}:${file.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const match = file.text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!match) continue;
    bytes += Buffer.byteLength(match[1]) + 1;
  }
  return { bytes };
}

function printReport(name, report) {
  process.stdout.write(`guidance: ${name} skill descriptions ${report.skillDescriptionBytes} bytes\n`);
  for (const failure of report.failures) process.stdout.write(`guidance fail: ${name}: ${failure}\n`);
  for (const warning of report.warnings) process.stdout.write(`guidance warn: ${name}: ${warning}\n`);
  if (report.failures.length === 0) {
    process.stdout.write(
      `guidance ok: ${name} always-on ${report.alwaysOnBytes} bytes, skill descriptions ${report.skillDescriptionBytes} bytes, ${report.warnings.length} warning(s)\n`,
    );
  }
}

const help = `Usage: node agent-tools/guidance-inventory/check.mjs [--root dir] [--name repo]

Checks one repo. The default root is the current directory. The default name is the
origin remote. Caps live in budgets.json.
`;

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(help);
    return 0;
  }
  const root = path.resolve(args.root);
  const name = args.name ?? repoNameFromGit(root);
  const report = evaluateGuidance({ name, root, exists: true }, loadBudgets());
  printReport(name, report);
  return report.failures.length === 0 ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exit(1);
  }
}
