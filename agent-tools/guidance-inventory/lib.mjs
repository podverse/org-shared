// Inventory of agent guidance: rules, skills, prompts, hooks, commands, AGENTS.md.
// Approximate tokens are file bytes / 4, rounded to the nearest integer.

import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const TOKEN_DIVISOR = 4;
export const NEAR_DUPLICATE_JACCARD = 0.8;
export const NEAR_DUPLICATE_MIN_WORDS = 40;

const PRUNE = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'coverage',
  '.direnv',
  '.artifacts',
  'storybook-static',
  '.turbo',
  'Pods',
  'vendor',
  'tmp',
  'out',
  '.cache',
]);

const TEXT_EXT = new Set([
  '.md',
  '.mdc',
  '.txt',
  '.json',
  '.yml',
  '.yaml',
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.py',
  '.sh',
  '.css',
  '.scss',
]);

const PATH_ROOTS = new Set([
  'apps',
  'packages',
  'docs',
  '.cursor',
  'llm',
  'infra',
  'scripts',
  'agent-tools',
  'dev-env',
  '.github',
  'e2e',
  'release-notes',
  'makefiles',
  'tools',
  'modules',
  'host',
  'roles',
  'secrets',
  'org-shared',
]);

const LINT_FILES = new Set([
  'eslint.config.js',
  'eslint.config.mjs',
  'eslint.config.cjs',
  '.eslintrc',
  '.eslintrc.js',
  '.eslintrc.cjs',
  '.eslintrc.json',
  '.eslintrc.yml',
  '.eslintrc.yaml',
  'stylelint.config.js',
  'stylelint.config.mjs',
  'stylelint.config.cjs',
  '.stylelintrc',
  '.stylelintrc.js',
  '.stylelintrc.json',
  '.stylelintrc.yml',
  '.stylelintrc.yaml',
  '.prettierrc',
  '.prettierrc.js',
  '.prettierrc.cjs',
  '.prettierrc.json',
  '.prettierrc.yml',
  '.prettierrc.yaml',
  'prettier.config.js',
  'prettier.config.mjs',
  'prettier.config.cjs',
]);

const VAR_FALLBACK_RULES = new Set([
  'declaration-strict-value',
  'scale-unlimited/declaration-strict-value',
  'function-disallowed-list',
  'custom-property-pattern',
]);

const CATALOG = [
  { id: 'eqeqeq', tool: 'eslint', patterns: [/\beqeqeq\b/i, /strict equality/i] },
  {
    id: '@typescript-eslint/no-explicit-any',
    tool: 'eslint',
    patterns: [/no-explicit-any/i, /no [`']any[`']/i, /no any types/i],
  },
  {
    id: '@typescript-eslint/consistent-type-imports',
    tool: 'eslint',
    patterns: [/consistent-type-imports/i, /\bimport type\b/i, /type-only imports/i],
  },
  {
    id: '@typescript-eslint/consistent-type-assertions',
    tool: 'eslint',
    patterns: [/consistent-type-assertions/i, /type assertions?/i],
  },
  {
    id: 'simple-import-sort/imports',
    tool: 'eslint',
    patterns: [/simple-import-sort/i],
  },
  {
    id: 'import/no-default-export',
    tool: 'eslint',
    patterns: [/no-default-export/i, /named exports/i],
  },
  {
    id: '@typescript-eslint/no-non-null-assertion',
    tool: 'eslint',
    patterns: [/no-non-null-assertion/i, /non-null assertion/i],
  },
  { id: 'prettier', tool: 'prettier', patterns: [/\bprettier\b/i] },
  {
    id: 'css-var-fallback',
    tool: 'stylelint',
    patterns: [/var\(\) fallback/i, /css var\(\)/i, /no-var-fallbacks/i, /fallback to a CSS var/i],
  },
];

const SEVERITY_RANK = { off: 0, warn: 1, error: 2 };

export function approxTokens(bytes) {
  return Math.round(bytes / TOKEN_DIVISOR);
}

export function parseFrontmatter(text) {
  if (!text.startsWith('---')) return { data: {}, body: text };
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { data: {}, body: text };
  return { data: parseYamlish(match[1]), body: text.slice(match[0].length) };
}

function parseYamlish(raw) {
  const data = {};
  const lines = raw.split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const header = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!header) {
      i += 1;
      continue;
    }
    const key = header[1];
    const value = header[2];
    if (value === '>-' || value === '>' || value === '|') {
      const block = [];
      const fold = value !== '|';
      i += 1;
      while (i < lines.length) {
        const next = lines[i];
        if (next.startsWith('  ') || next.startsWith('\t')) {
          block.push(next.replace(/^ {2}/, '').replace(/^\t/, ''));
          i += 1;
          continue;
        }
        if (
          next.trim() === '' &&
          i + 1 < lines.length &&
          (lines[i + 1].startsWith('  ') || lines[i + 1].startsWith('\t'))
        ) {
          block.push('');
          i += 1;
          continue;
        }
        break;
      }
      data[key] = block.join(fold ? ' ' : '\n').replace(/\s+/g, fold ? ' ' : '$&').trim();
      continue;
    }
    if (value === '') {
      const items = [];
      let j = i + 1;
      while (j < lines.length && /^\s+-\s+/.test(lines[j])) {
        items.push(unquote(lines[j].replace(/^\s+-\s+/, '').trim()));
        j += 1;
      }
      if (items.length > 0) {
        data[key] = items;
        i = j;
        continue;
      }
      const nested = {};
      let j2 = i + 1;
      while (j2 < lines.length) {
        const pair = lines[j2].match(/^(?: {2}|\t)([A-Za-z0-9_/-]+):\s*(.*)$/);
        if (!pair) break;
        nested[pair[1]] = coerceScalar(pair[2].trim());
        j2 += 1;
      }
      if (Object.keys(nested).length > 0) {
        data[key] = nested;
        i = j2;
        continue;
      }
    }
    if (value.startsWith('[')) {
      try {
        const parsed = JSON.parse(value.replace(/'/g, '"'));
        data[key] = Array.isArray(parsed) ? parsed.map((item) => String(item)) : unquote(value);
      } catch {
        data[key] = unquote(value);
      }
      i += 1;
      continue;
    }
    const continued = [value];
    i += 1;
    while (i < lines.length && /^(?: {2}|\t)\S/.test(lines[i]) && !/^\s+-\s+/.test(lines[i])) {
      continued.push(lines[i].trim());
      i += 1;
    }
    data[key] = coerceScalar(continued.join(' ').replace(/\s+/g, ' ').trim());
  }
  return data;
}

function unquote(value) {
  return value.replace(/^['"]|['"]$/g, '');
}

function coerceScalar(value) {
  const trimmed = value.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null' || trimmed === '~') return null;
  return unquote(trimmed);
}

function relPosix(root, file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function classifyRel(rel) {
  const base = path.posix.basename(rel);
  if (LINT_FILES.has(base)) return 'lint-config';
  if (base === 'AGENTS.md') return 'AGENTS.md';
  if (base === '.cursorrules') return '.cursorrules';
  if (
    (rel.startsWith('.cursor/rules/') || rel.startsWith('llm/rules/')) &&
    (base.endsWith('.mdc') || base.endsWith('.md'))
  ) {
    return 'rule';
  }
  if (
    rel.startsWith('.cursor/skills/') ||
    rel.startsWith('.agents/skills/') ||
    rel.startsWith('llm/skills/')
  ) {
    if (base === 'SKILL.md') return 'skill';
    if (TEXT_EXT.has(path.posix.extname(base))) return 'skill-reference';
    return null;
  }
  if (
    (rel.startsWith('.cursor/prompts/') || rel.startsWith('llm/prompts/')) &&
    (base.endsWith('.md') || base.endsWith('.mdc') || base.endsWith('.txt'))
  ) {
    return 'prompt';
  }
  if (rel === '.cursor/hooks.json' || rel === 'llm/hooks.json') return 'hook';
  if (
    (rel.startsWith('.cursor/hooks/') || rel.startsWith('llm/hooks/')) &&
    TEXT_EXT.has(path.posix.extname(base))
  ) {
    return 'hook';
  }
  if (
    (rel.startsWith('.cursor/commands/') || rel.startsWith('llm/commands/')) &&
    TEXT_EXT.has(path.posix.extname(base))
  ) {
    return 'command';
  }
  return null;
}

function pathRank(rel) {
  if (
    rel.startsWith('.cursor/') ||
    rel.startsWith('.agents/') ||
    rel === 'AGENTS.md' ||
    rel === '.cursorrules'
  ) {
    return 0;
  }
  if (!rel.includes('/')) return 1;
  if (rel.startsWith('llm/')) return 2;
  return 1;
}

function descriptionSaysWhen(description) {
  if (!description) return false;
  return /\bwhen\b|\buse this\b|\buse if\b/i.test(description);
}

function hiddenFromModel(data) {
  const metadata = data.metadata;
  if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
    const autoinvoke = metadata['opencode/autoinvoke'];
    if (typeof autoinvoke === 'boolean') return autoinvoke === false;
  }
  return data['disable-model-invocation'] === true;
}

function listValue(value) {
  if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean);
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  return [];
}

function readText(file) {
  const buf = readFileSync(file);
  const sample = buf.subarray(0, 8000);
  if (sample.includes(0)) return null;
  return buf.toString('utf8');
}

function safeReadlink(file) {
  try {
    return readlinkSync(file);
  } catch {
    return null;
  }
}

function walkRepo(root, onFile) {
  function rec(dir, stack) {
    let real;
    try {
      real = realpathSync(dir);
    } catch {
      return;
    }
    if (stack.has(real)) return;
    stack.add(real);
    try {
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
      if (PRUNE.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.name === 'org-shared' && path.resolve(full) !== path.resolve(root)) continue;
      let st;
      try {
        st = statSync(full);
      } catch {
        onFile({ full, broken: true, link: entry.isSymbolicLink() ? safeReadlink(full) : null });
        continue;
      }
      if (st.isDirectory()) rec(full, stack);
      else if (st.isFile()) {
        onFile({
          full,
          broken: false,
          link: entry.isSymbolicLink() ? safeReadlink(full) : null,
        });
      }
      }
    } finally {
      stack.delete(real);
    }
  }
  if (existsSync(root)) rec(root, new Set());
}

function loadModeOf(record) {
  if (record.kind === 'skill' || record.kind === 'skill-reference') return 'skill';
  if (record.kind === 'AGENTS.md') return record.path === 'AGENTS.md' ? 'always' : 'manual';
  if (record.kind === '.cursorrules') return record.path === '.cursorrules' ? 'always' : 'manual';
  if (record.kind === 'hook' || record.kind === 'command' || record.kind === 'prompt') return 'manual';
  if (record.alwaysApply) return 'always';
  if (record.hasGlobs) return 'globs';
  if (record.hasDescription) return 'description';
  return 'manual';
}

function referencedFiles(body) {
  const refs = new Set();
  for (const match of body.matchAll(/`([^`\n]+)`/g)) {
    if (match[1].includes('/') || path.posix.extname(match[1])) refs.add(match[1]);
  }
  for (const match of body.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    if (!match[1].startsWith('http')) refs.add(match[1]);
  }
  return [...refs];
}

function buildRecord(repo, row) {
  const rel = relPosix(repo.root, row.full);
  const kind = classifyRel(rel);
  let text = '';
  let broken = row.broken;
  if (!broken) {
    try {
      const read = readText(row.full);
      if (read === null) return null;
      text = read;
    } catch {
      broken = true;
    }
  }
  const { data, body } = parseFrontmatter(text);
  const description = typeof data.description === 'string' ? data.description.trim() : '';
  const globs = listValue(data.globs);
  const alwaysApply = data.alwaysApply === true;
  const bytes = Buffer.byteLength(text);
  const normalized = body.toLowerCase().replace(/\s+/g, ' ').trim();
  const words = normalized ? normalized.split(' ').filter(Boolean) : [];
  let realpath = null;
  if (!broken) {
    try {
      realpath = realpathSync(row.full);
    } catch {
      realpath = row.full;
    }
  }
  const record = {
    repo: repo.name,
    repoRoot: repo.root,
    path: rel,
    kind,
    symlinkTarget: row.link,
    realpath,
    broken,
    bytes,
    tokens: approxTokens(bytes),
    alwaysApply,
    hasGlobs: globs.length > 0,
    globs,
    hasDescription: description.length > 0,
    description,
    descriptionChars: description.length,
    descriptionSaysWhen: descriptionSaysWhen(description),
    modelHidden: kind === 'skill' && hiddenFromModel(data),
    bodyBytes: Buffer.byteLength(body),
    referenced: kind === 'skill' ? referencedFiles(body) : [],
    declaredName: typeof data.name === 'string' ? data.name : '',
    skillName:
      kind === 'skill'
        ? typeof data.name === 'string' && data.name
          ? data.name
          : path.posix.basename(path.posix.dirname(rel))
        : null,
    text,
    body,
    normalized,
    normalizedHash: normalized.length >= 20 ? createHash('sha256').update(normalized).digest('hex') : null,
    wordCount: words.length,
    alsoPaths: [],
  };
  record.loadMode = loadModeOf(record);
  record.mayNeverLoad = kind === 'rule' && !alwaysApply && globs.length === 0 && !description;
  record.harnessLoaded = !rel.startsWith('llm/');
  record.alwaysOn = record.harnessLoaded && record.loadMode === 'always' && !broken;
  return record;
}

export function discoverRepos(workspaceFile) {
  const raw = readFileSync(workspaceFile, 'utf8');
  const workspace = JSON.parse(raw);
  const base = path.dirname(path.resolve(workspaceFile));
  return (workspace.folders ?? []).map((folder) => {
    const root = path.resolve(base, folder.path);
    return { name: folder.name, root, exists: existsSync(root) };
  });
}

export function inventoryRepo(repo) {
  const found = [];
  const lintPaths = [];
  walkRepo(repo.root, (row) => {
    const rel = relPosix(repo.root, row.full);
    const kind = classifyRel(rel);
    if (kind === 'lint-config') lintPaths.push(row.full);
    else if (kind) found.push(row);
  });
  const byReal = new Map();
  const broken = [];
  for (const row of found) {
    if (row.broken) {
      broken.push(row);
      continue;
    }
    let real;
    try {
      real = realpathSync(row.full);
    } catch {
      broken.push(row);
      continue;
    }
    const rel = relPosix(repo.root, row.full);
    const current = byReal.get(real);
    if (!current || pathRank(rel) < pathRank(current.rel)) {
      if (current) row.also = [current.rel, ...(current.row.also ?? [])];
      else row.also = [];
      byReal.set(real, { rel, row });
    } else {
      current.row.also = [...(current.row.also ?? []), rel];
    }
  }
  const files = [];
  for (const { row } of byReal.values()) {
    const record = buildRecord(repo, row);
    if (!record) continue;
    record.alsoPaths = row.also ?? [];
    files.push(record);
  }
  for (const row of broken) {
    const record = buildRecord(repo, row);
    if (record) files.push(record);
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, lint: readLintProfile(repo, lintPaths) };
}

function readLintProfile(repo, lintPaths) {
  const rules = new Map();
  const evidence = new Map();
  const files = [];
  let prettier = false;
  let stylelint = false;
  for (const file of lintPaths) {
    const base = path.basename(file);
    const rel = relPosix(repo.root, file);
    files.push(rel);
    if (base.includes('prettier')) prettier = true;
    if (base.includes('stylelint')) stylelint = true;
    let text = '';
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const re =
      /(?:(['"])([^'"\n]+)\1|([@a-z0-9/-]+))\s*:\s*(?:\[\s*)?(['"])(off|warn|error)\4/gi;
    for (const match of text.matchAll(re)) {
      const id = match[2] || match[3];
      const severity = match[5];
      if (!isRuleKey(id)) continue;
      const prev = rules.get(id);
      if (prev === undefined || SEVERITY_RANK[severity] >= SEVERITY_RANK[prev]) {
        rules.set(id, severity);
        evidence.set(id, `${rel} sets ${id} to ${severity}`);
      }
    }
  }
  return { rules, evidence, files, prettier, stylelint };
}

const NOT_RULE_KEYS = new Set([
  'allow',
  'ignore',
  'files',
  'plugins',
  'rules',
  'parser',
  'env',
  'globals',
  'settings',
  'overrides',
  'extends',
  'ignores',
  'name',
  'version',
  'type',
  'description',
]);

function isRuleKey(key) {
  if (key.length < 3 || key.includes('*') || key.includes(' ') || key.includes('.')) return false;
  if (NOT_RULE_KEYS.has(key.toLowerCase())) return false;
  return /^@?[a-z0-9-]+(?:\/[a-z0-9-]+)?$/.test(key);
}

function lintStatus(id, profile) {
  if (id === 'prettier') {
    return profile.prettier
      ? { status: 'enforced', evidence: 'Prettier config is present' }
      : { status: 'lintable, not enforced', evidence: 'no Prettier config' };
  }
  if (id === 'css-var-fallback') {
    const enabled = [...VAR_FALLBACK_RULES].find((ruleId) => {
      const severity = profile.rules.get(ruleId);
      return severity === 'error' || severity === 'warn';
    });
    return enabled
      ? { status: 'enforced', evidence: profile.evidence.get(enabled) }
      : { status: 'lintable, not enforced', evidence: 'no stylelint rule enables a var() fallback check' };
  }
  const severity = profile.rules.get(id);
  if (severity === 'error' || severity === 'warn') {
    return { status: 'enforced', evidence: profile.evidence.get(id) };
  }
  if (severity === 'off') {
    return { status: 'lintable, not enforced', evidence: profile.evidence.get(id) };
  }
  return { status: 'lintable, not enforced', evidence: `no config enables ${id}` };
}

function knownRuleIds(profiles) {
  const ids = new Set(CATALOG.map((entry) => entry.id));
  for (const profile of profiles.values()) {
    for (const id of profile.rules.keys()) ids.add(id);
  }
  return ids;
}

function mentionsFor(file, known) {
  const found = new Map();
  if (!file.text || file.kind === 'skill-reference' || file.kind === 'hook' || file.kind === 'command') {
    return found;
  }
  for (const entry of CATALOG) {
    if (entry.patterns.some((pattern) => pattern.test(file.text))) found.set(entry.id, 'phrase');
  }
  const named = /@[a-z0-9-]*eslint[a-z0-9-]*\/[a-z0-9-]+|[a-z0-9-]+\/[a-z0-9-]+/g;
  for (const match of file.text.matchAll(named)) {
    const id = match[0];
    if (id.includes('.')) continue;
    if (known.has(id) || /^@[a-z0-9-]*eslint[a-z0-9-]*\/[a-z0-9-]+$/.test(id)) found.set(id, 'named');
  }
  for (const id of known) {
    if (id.includes('/') || id.length < 4 || id === 'prettier' || id === 'css-var-fallback') continue;
    if (new RegExp(`\\b${id}\\b`).test(file.text)) found.set(id, 'named');
  }
  return found;
}

function lintOverlap(files, profiles) {
  const known = knownRuleIds(profiles);
  const rows = [];
  for (const file of files) {
    const profile = profiles.get(file.repo) ?? { rules: new Map(), evidence: new Map(), prettier: false };
    for (const [id, how] of mentionsFor(file, known)) {
      const result = lintStatus(id, profile);
      rows.push({
        repo: file.repo,
        path: file.path,
        ruleId: id,
        how,
        status: result.status,
        evidence: result.evidence,
      });
    }
  }
  return rows;
}

function pathCandidate(raw) {
  if (!raw || /[\s*?]/.test(raw) || raw.includes('://') || raw.startsWith('http')) return null;
  if (/^\/(Users|tmp|opt|etc|private)\b/.test(raw) || raw.startsWith('~/')) return null;
  const rel = raw.startsWith('/') ? raw.slice(1) : raw.replace(/^\.\//, '');
  if (!rel.includes('/')) return null;
  const first = rel.split('/')[0];
  if (!PATH_ROOTS.has(first)) return null;
  return rel;
}

function stalenessFor(files, repos) {
  const rows = [];
  for (const file of files) {
    if (file.broken) {
      rows.push({
        repo: file.repo,
        path: file.path,
        kind: 'broken-symlink',
        detail: file.symlinkTarget ?? '',
      });
      continue;
    }
    if (!file.text) continue;
    for (const match of file.text.matchAll(/^.*\b(used to|was removed|no longer|previously)\b.*$/gim)) {
      rows.push({
        repo: file.repo,
        path: file.path,
        kind: 'history-phrase',
        detail: match[0].trim().slice(0, 160),
      });
    }
    for (const match of file.text.matchAll(
      /^.*(?:\b(?:as of|updated|since)\s+[A-Z][a-z]+\s+20\d\d\b|\b20\d\d-\d\d-\d\d\b).*$/gim,
    )) {
      rows.push({
        repo: file.repo,
        path: file.path,
        kind: 'dated-note',
        detail: match[0].trim().slice(0, 160),
      });
    }
    const seenPaths = new Set();
    for (const match of file.text.matchAll(/`([^`\n]+)`|\[[^\]]*\]\(([^)\s]+)\)/g)) {
      const rel = pathCandidate(match[1] || match[2]);
      if (
        !rel ||
        seenPaths.has(rel) ||
        /[<>{}]|\[|\]|\.\.\.|\u2026|X\.Y\.Z|\bNNN\b|(^|\/)(FOO|BAR|BAZ)(\.|\/|$)/i.test(rel)
      ) {
        continue;
      }
      seenPaths.add(rel);
      const clean = rel.split('#')[0].replace(/\/$/, '');
      const exists = repos.some((repo) => repo.exists && existsSync(path.join(repo.root, clean)));
      if (!exists) {
        rows.push({
          repo: file.repo,
          path: file.path,
          kind: clean.startsWith('.llm/plans/') ? 'missing-plan' : 'missing-path',
          detail: clean,
        });
      }
    }
  }
  return rows;
}

function tokenIndex(files) {
  const tokens = new Map();
  function add(token, file) {
    if (!token || token.length < 6) return;
    if (!tokens.has(token)) tokens.set(token, []);
    tokens.get(token).push(file);
  }
  for (const file of files) {
    if (file.kind === 'skill') {
      add(file.skillName, file);
      add(path.posix.basename(path.posix.dirname(file.path)), file);
    }
    if (file.kind === 'rule') add(path.posix.basename(file.path, path.posix.extname(file.path)), file);
  }
  return tokens;
}

function crossReferences(files) {
  const tokens = tokenIndex(files);
  const names = [...tokens.keys()].sort((a, b) => b.length - a.length);
  if (names.length === 0) return [];
  const re = new RegExp(`(?:\\*\\*|\`)(${names.map(escapeRegExp).join('|')})(?:\\*\\*|\`)`, 'g');
  const rows = [];
  for (const file of files) {
    if (!file.body) continue;
    const seen = new Set();
    for (const match of file.body.matchAll(re)) {
      const token = match[1];
      const owners = (tokens.get(token) ?? []).filter(
        (owner) => !(owner.realpath && owner.realpath === file.realpath),
      );
      const sameRepo = owners.filter((owner) => owner.repo === file.repo);
      const shared = owners.filter((owner) => owner.repo === 'org-shared');
      const targets = sameRepo.length > 0 ? sameRepo : shared.length > 0 ? shared : owners;
      for (const owner of targets) {
        const key = `${owner.repo}:${owner.path}:${token}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push({
          repo: file.repo,
          path: file.path,
          token,
          targetRepo: owner.repo,
          targetPath: owner.path,
        });
      }
    }
  }
  return rows;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function shingles(normalized) {
  const words = normalized.split(' ').filter(Boolean);
  const set = new Set();
  if (words.length < 5) {
    if (words.length) set.add(words.join(' '));
    return set;
  }
  for (let i = 0; i <= words.length - 5; i += 1) set.add(words.slice(i, i + 5).join(' '));
  return set;
}

function jaccard(a, b) {
  let inter = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const item of small) if (large.has(item)) inter += 1;
  const union = a.size + b.size - inter;
  return union === 0 ? 1 : inter / union;
}

function duplicateReport(files) {
  const groups = new Map();
  for (const file of files) {
    if (!file.normalizedHash) continue;
    if (!groups.has(file.normalizedHash)) groups.set(file.normalizedHash, []);
    groups.get(file.normalizedHash).push(file);
  }
  const identical = [];
  for (const [hash, group] of groups) {
    if (group.length < 2) continue;
    const pathRepos = new Map();
    for (const file of group) {
      if (!pathRepos.has(file.path)) pathRepos.set(file.path, new Set());
      pathRepos.get(file.path).add(file.repo);
    }
    const sharedPaths = [...pathRepos.entries()].filter(([, repos]) => repos.size > 1).map(([rel]) => rel);
    identical.push({
      hash: hash.slice(0, 12),
      sharedPaths,
      files: group.map((file) => ({
        repo: file.repo,
        path: file.path,
        kind: file.kind,
        bytes: file.bytes,
      })),
    });
  }
  identical.sort((a, b) => b.files.length - a.files.length || a.hash.localeCompare(b.hash));

  const near = [];
  const byKind = new Map();
  for (const file of files) {
    if ((file.kind !== 'rule' && file.kind !== 'skill') || file.wordCount < NEAR_DUPLICATE_MIN_WORDS) continue;
    if (!byKind.has(file.kind)) byKind.set(file.kind, []);
    byKind.get(file.kind).push({ file, shingles: shingles(file.normalized) });
  }
  for (const list of byKind.values()) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        if (list[i].file.normalizedHash === list[j].file.normalizedHash) continue;
        const shorter = Math.min(list[i].file.wordCount, list[j].file.wordCount);
        const longer = Math.max(list[i].file.wordCount, list[j].file.wordCount);
        if (shorter / longer < 0.7) continue;
        const score = jaccard(list[i].shingles, list[j].shingles);
        if (score < NEAR_DUPLICATE_JACCARD) continue;
        near.push({
          score: Math.round(score * 1000) / 1000,
          a: { repo: list[i].file.repo, path: list[i].file.path },
          b: { repo: list[j].file.repo, path: list[j].file.path },
        });
      }
    }
  }
  near.sort((a, b) => b.score - a.score);
  return { identical, near };
}

function isAlwaysOn(file) {
  return file.alwaysOn === true;
}

function rollup(files, repos) {
  const perRepo = repos.map((repo) => {
    const own = files.filter((file) => file.repo === repo.name);
    const always = own.filter(isAlwaysOn);
    const skills = own.filter((file) => file.kind === 'skill' && file.harnessLoaded);
    const bytes = always.reduce((sum, file) => sum + file.bytes, 0);
    return {
      name: repo.name,
      exists: repo.exists,
      alwaysOnFiles: always.length,
      alwaysOnBytes: bytes,
      alwaysOnTokens: approxTokens(bytes),
      skillCatalog: skills.length,
      rules: own.filter((file) => file.kind === 'rule' && file.harnessLoaded).length,
      mayNeverLoad: own.filter((file) => file.mayNeverLoad && file.harnessLoaded).length,
      unlinked: own.filter((file) => !file.harnessLoaded).length,
    };
  });
  const always = files.filter(isAlwaysOn);
  const multiBytes = perRepo.reduce((sum, repo) => sum + repo.alwaysOnBytes, 0);
  const seenHash = new Set();
  let distinctBytes = 0;
  let distinctFiles = 0;
  for (const file of always) {
    const key = file.normalizedHash ?? `${file.repo}:${file.path}`;
    if (seenHash.has(key)) continue;
    seenHash.add(key);
    distinctBytes += file.bytes;
    distinctFiles += 1;
  }
  const byPath = new Map();
  for (const file of always) {
    if (!byPath.has(file.path)) byPath.set(file.path, []);
    byPath.get(file.path).push(file);
  }
  const top = [...byPath.entries()]
    .map(([rel, group]) => {
      const copies = group.map((file) => file.bytes);
      const same = copies.every((size) => size === copies[0]);
      return {
        path: rel,
        kind: group[0].kind,
        copyBytes: same ? copies[0] : Math.max(...copies),
        varied: !same,
        repos: group.map((file) => file.repo),
        totalBytes: copies.reduce((sum, size) => sum + size, 0),
      };
    })
    .sort((a, b) => b.totalBytes - a.totalBytes || a.path.localeCompare(b.path))
    .slice(0, 20);
  const skillNames = new Set(
    files.filter((file) => file.kind === 'skill' && file.harnessLoaded).map((file) => file.skillName),
  );
  return {
    perRepo,
    multiRoot: {
      bytes: multiBytes,
      tokens: approxTokens(multiBytes),
      files: perRepo.reduce((sum, repo) => sum + repo.alwaysOnFiles, 0),
      skillCatalog: perRepo.reduce((sum, repo) => sum + repo.skillCatalog, 0),
    },
    distinct: {
      bytes: distinctBytes,
      tokens: approxTokens(distinctBytes),
      files: distinctFiles,
      skillNames: skillNames.size,
    },
    top,
  };
}

function slimFile(file) {
  return {
    repo: file.repo,
    path: file.path,
    kind: file.kind,
    symlinkTarget: file.symlinkTarget,
    bytes: file.bytes,
    tokens: file.tokens,
    loadMode: file.loadMode,
    alwaysApply: file.alwaysApply,
    hasGlobs: file.hasGlobs,
    hasDescription: file.hasDescription,
    mayNeverLoad: file.mayNeverLoad,
    harnessLoaded: file.harnessLoaded,
    alwaysOn: file.alwaysOn,
    descriptionChars: file.descriptionChars,
    descriptionSaysWhen: file.descriptionSaysWhen,
    bodyBytes: file.bodyBytes,
    referenced: file.referenced,
    skillName: file.skillName,
    alsoPaths: file.alsoPaths,
    broken: file.broken,
  };
}

export function buildReport(repos, scanned) {
  const files = scanned.flatMap((item) => item.files);
  const profiles = new Map(scanned.map((item) => [item.repo.name, item.lint]));
  const duplicates = duplicateReport(files);
  const lint = lintOverlap(files, profiles);
  const stale = stalenessFor(files, repos);
  const refs = crossReferences(files);
  return {
    tokenMethod: `bytes / ${TOKEN_DIVISOR}, rounded`,
    repos,
    files,
    rollup: rollup(files, repos),
    duplicates,
    lint,
    staleness: stale,
    crossReferences: refs,
    skills: files.filter((file) => file.kind === 'skill').map(slimFile),
    mayNeverLoad: files.filter((file) => file.mayNeverLoad).map(slimFile),
  };
}

function csvField(value) {
  const text = value == null ? '' : Array.isArray(value) ? value.join('; ') : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function writeCsv(file, headers, rows) {
  const lines = [headers.join(',')];
  for (const row of rows) lines.push(headers.map((header) => csvField(row[header])).join(','));
  writeFileSync(file, `${lines.join('\n')}\n`);
}

function cell(value) {
  return String(value ?? '').replace(/\|/g, '\\|');
}

export function renderMarkdown(report) {
  const lines = [];
  lines.push('# Guidance inventory');
  lines.push('');
  lines.push(`Approximate tokens are ${report.tokenMethod}.`);
  lines.push(
    'Always-on bytes for a repo opened alone are harness-loaded rules with `alwaysApply`, the repo-root `AGENTS.md`, and the repo-root `.cursorrules`.',
  );
  lines.push(
    'The multi-root total adds those bytes, so a file that each root loads is counted once per root. Distinct texts count a normalized body once.',
  );
  lines.push(
    'A rule with neither globs nor a description is `manual` and flagged because it may never load. Skill load mode is `skill`.',
  );
  lines.push(
    'Lint overlap reads explicit ESLint, stylelint, and Prettier settings. A preset spread such as `eslint.configs.recommended` is not expanded, so a rule that is only on through a preset is reported as lintable, not enforced.',
  );
  lines.push('');
  lines.push('## Always-on');
  lines.push('');
  lines.push('| Repo | Files | Bytes | Tokens | Skills | May never load |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: |');
  for (const repo of report.rollup.perRepo) {
    if (!repo.exists) {
      lines.push(`| ${cell(repo.name)} | missing |  |  |  |  |`);
      continue;
    }
    lines.push(
      `| ${cell(repo.name)} | ${repo.alwaysOnFiles} | ${repo.alwaysOnBytes} | ${repo.alwaysOnTokens} | ${repo.skillCatalog} | ${repo.mayNeverLoad} |`,
    );
  }
  lines.push(
    `| Multi-root (once per root) | ${report.rollup.multiRoot.files} | ${report.rollup.multiRoot.bytes} | ${report.rollup.multiRoot.tokens} | ${report.rollup.multiRoot.skillCatalog} |  |`,
  );
  lines.push(
    `| Distinct texts | ${report.rollup.distinct.files} | ${report.rollup.distinct.bytes} | ${report.rollup.distinct.tokens} | ${report.rollup.distinct.skillNames} |  |`,
  );
  lines.push('');
  lines.push('## Top 20 always-on items');
  lines.push('');
  lines.push('Sorted by bytes added across roots. `copy` is the size of one copy.');
  lines.push('');
  lines.push('| Path | Kind | Copy bytes | Roots | Total bytes |');
  lines.push('| --- | --- | ---: | ---: | ---: |');
  for (const item of report.rollup.top) {
    lines.push(
      `| ${cell(item.path)} | ${cell(item.kind)} | ${item.copyBytes}${item.varied ? ' (varies)' : ''} | ${item.repos.length} | ${item.totalBytes} |`,
    );
  }
  lines.push('');
  lines.push('## Rules that may never load');
  lines.push('');
  const never = report.mayNeverLoad.filter((file) => file.harnessLoaded);
  lines.push(`${never.length} harness-loaded rules have neither globs nor a description.`);
  lines.push('');
  for (const file of never.slice(0, 30)) lines.push(`- \`${file.repo}\` \`${file.path}\``);
  if (never.length > 30) lines.push(`- … ${never.length - 30} more in \`files.csv\``);
  lines.push('');
  lines.push('## Duplicates');
  lines.push('');
  lines.push(`${report.duplicates.identical.length} identical normalized bodies.`);
  const multi = report.duplicates.identical.filter((group) => group.sharedPaths.length > 0);
  lines.push(`${multi.length} of those are the same relative path in more than one root.`);
  lines.push(
    `${report.duplicates.near.length} near-duplicate pairs (5-word shingles, Jaccard ≥ ${NEAR_DUPLICATE_JACCARD}, rules and skills of at least ${NEAR_DUPLICATE_MIN_WORDS} words).`,
  );
  lines.push('');
  for (const group of multi.slice(0, 15)) {
    const repos = [...new Set(group.files.map((file) => file.repo))].join(', ');
    lines.push(`- \`${group.sharedPaths[0]}\` in ${repos}`);
  }
  if (report.duplicates.near.length > 0) {
    lines.push('');
    lines.push('Nearest pairs:');
    lines.push('');
    for (const pair of report.duplicates.near.slice(0, 8)) {
      lines.push(
        `- ${pair.score} \`${pair.a.repo}:${pair.a.path}\` and \`${pair.b.repo}:${pair.b.path}\``,
      );
    }
  }
  lines.push('');
  lines.push('## Lint overlap');
  lines.push('');
  const lintCounts = new Map();
  for (const row of report.lint) {
    const key = `${row.ruleId} ${row.status}`;
    lintCounts.set(key, (lintCounts.get(key) ?? 0) + 1);
  }
  lines.push('| Rule | Status | Files |');
  lines.push('| --- | --- | ---: |');
  for (const [key, count] of [...lintCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    const id = key.slice(0, key.indexOf(' '));
    const status = key.slice(id.length + 1);
    lines.push(`| ${cell(id)} | ${cell(status)} | ${count} |`);
  }
  lines.push('');
  lines.push('## Staleness hints');
  lines.push('');
  const staleCounts = new Map();
  for (const row of report.staleness) staleCounts.set(row.kind, (staleCounts.get(row.kind) ?? 0) + 1);
  if (staleCounts.size === 0) lines.push('None.');
  for (const [kind, count] of staleCounts) lines.push(`- ${kind}: ${count}`);
  lines.push('');
  lines.push(`${report.crossReferences.length} cross-references. ${report.skills.filter((skill) => skill.harnessLoaded && !skill.descriptionSaysWhen).length} harness skills have a description that does not say when to use them.`);
  lines.push('');
  if (report.transcripts) lines.push(...renderTranscripts(report));
  return `${lines.join('\n')}\n`;
}

function renderTranscripts(report) {
  const data = report.transcripts;
  const lines = ['## Transcript usage', ''];
  if (!data.reliable) {
    lines.push(
      `Transcript format was not reliable (${data.failedLines} of ${data.lines} lines failed to parse, ${data.toolUses} tool calls). Counts were skipped.`,
    );
    lines.push('');
    return lines;
  }
  lines.push(
    `${data.files} transcript files, ${data.lines} lines, ${data.failedLines} unparsed lines. Counts only.`,
  );
  lines.push('');
  lines.push('Invocations are user queries whose text starts with the command. Mentions are other queries that name it.');
  lines.push('');
  lines.push('| abc command | Invocations | Later mentions |');
  lines.push('| --- | ---: | ---: |');
  const names = new Set([...Object.keys(data.commands), ...Object.keys(data.mentions ?? {})]);
  const commands = [...names].sort(
    (a, b) =>
      (data.commands[b] ?? 0) - (data.commands[a] ?? 0) ||
      (data.mentions?.[b] ?? 0) - (data.mentions?.[a] ?? 0) ||
      a.localeCompare(b),
  );
  if (commands.length === 0) lines.push('|  | 0 | 0 |');
  for (const name of commands) {
    lines.push(`| ${cell(name)} | ${data.commands[name] ?? 0} | ${data.mentions?.[name] ?? 0} |`);
  }
  lines.push('');
  const unread = data.skillsWithNoReads ?? [];
  lines.push(`${unread.length} skill names had no reads in these transcripts.`);
  for (const name of unread) lines.push(`- \`${name}\``);
  lines.push('');
  lines.push('| Skill or rule | Reads |');
  lines.push('| --- | ---: |');
  for (const row of data.topReads.slice(0, 20)) lines.push(`| ${cell(row.name)} | ${row.reads} |`);
  lines.push('');
  return lines;
}

export function countTranscripts(root, files) {
  const result = {
    root,
    files: 0,
    lines: 0,
    failedLines: 0,
    toolUses: 0,
    reliable: false,
    commands: {},
    mentions: {},
    reads: {},
    topReads: [],
    skillsWithNoReads: 0,
  };
  if (!root || !existsSync(root)) {
    result.note = 'transcript directory is missing';
    return result;
  }
  const jsonl = [];
  collectJsonl(root, jsonl);
  result.files = jsonl.length;
  const index = indexReads(files);
  const byName = new Map();
  for (const file of jsonl) {
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      result.lines += 1;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        result.failedLines += 1;
        continue;
      }
      if (!entry || typeof entry !== 'object') continue;
      if (entry.role === 'user') countCommands(userQuery(messageText(entry)), result);
      if (entry.role !== 'assistant') continue;
      const content = entry.message?.content;
      if (!Array.isArray(content)) continue;
      for (const item of content) {
        if (!item || item.type !== 'tool_use') continue;
        result.toolUses += 1;
        if (item.name !== 'Read' && item.name !== 'ReadFile') continue;
        const readPath = item.input?.path || item.input?.target_file || '';
        const matches = matchRead(readPath, index);
        if (matches.length > 0) {
          for (const match of matches) {
            const key = `${match.repo}:${match.path}`;
            result.reads[key] = (result.reads[key] ?? 0) + 1;
            const name = match.skillName || path.posix.basename(match.path);
            byName.set(name, (byName.get(name) ?? 0) + 1);
          }
          continue;
        }
        // Skills moved from .cursor/skills to .agents/skills. Older transcripts
        // still name the old path, and that file is gone, so the realpath misses.
        const named = skillNameFromRead(readPath);
        if (named) byName.set(named, (byName.get(named) ?? 0) + 1);
      }
    }
  }
  const failureRate = result.lines === 0 ? 1 : result.failedLines / result.lines;
  result.reliable = result.toolUses > 0 && failureRate <= 0.2;
  if (!result.reliable) {
    result.commands = {};
    result.mentions = {};
    result.reads = {};
    return result;
  }
  const skillNames = new Set(
    files.filter((file) => file.kind === 'skill').map((file) => file.skillName).filter(Boolean),
  );
  result.skillsWithNoReads = [...skillNames].filter((name) => !byName.has(name)).sort();
  result.topReads = [...byName.entries()]
    .map(([name, reads]) => ({ name, reads }))
    .sort((a, b) => b.reads - a.reads || a.name.localeCompare(b.name));
  return result;
}

function collectJsonl(dir, out) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectJsonl(full, out);
    else if (entry.isFile() && entry.name.endsWith('.jsonl')) out.push(full);
  }
}

function messageText(entry) {
  const content = entry.message?.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((item) => (typeof item === 'string' ? item : item?.text || '')).join('');
}

function userQuery(text) {
  const match = text.match(/<user_query>([\s\S]*?)<\/user_query>/);
  return match ? match[1] : '';
}

function countCommands(query, result) {
  const text = query.trim();
  if (!text) return;
  const lead = text.match(/^\/?(abc[a-z]{3,})\b/);
  if (lead) result.commands[lead[1]] = (result.commands[lead[1]] ?? 0) + 1;
  const seen = new Set();
  for (const match of text.matchAll(/\b(abc[a-z]{3,})\b/g)) seen.add(match[1]);
  for (const name of seen) {
    if (lead && lead[1] === name) continue;
    result.mentions[name] = (result.mentions[name] ?? 0) + 1;
  }
}

function indexReads(files) {
  const byReal = new Map();
  for (const file of files) {
    if (!file.realpath) continue;
    if (!byReal.has(file.realpath)) byReal.set(file.realpath, []);
    byReal.get(file.realpath).push(file);
  }
  return { byReal, files };
}

function skillNameFromRead(readPath) {
  const norm = String(readPath).replaceAll('\\', '/');
  const match = norm.match(/\/skills\/([^/]+)\/SKILL\.md$/);
  return match ? match[1] : null;
}

function matchRead(readPath, index) {
  if (!readPath) return [];
  try {
    const real = realpathSync(readPath);
    if (index.byReal.has(real)) return index.byReal.get(real);
  } catch {
    // The file is gone. Fall through to a path-suffix match.
  }
  const norm = readPath.replaceAll('\\', '/');
  return index.files.filter((file) => {
    const rootBase = path.basename(file.repoRoot);
    return norm.endsWith(`/${file.path}`) && norm.includes(`/${rootBase}/`);
  });
}

export function writeReports(outDir, report) {
  mkdirSync(outDir, { recursive: true });
  writeCsv(path.join(outDir, 'files.csv'), [
    'repo',
    'path',
    'kind',
    'symlinkTarget',
    'bytes',
    'tokens',
    'loadMode',
    'alwaysApply',
    'hasGlobs',
    'hasDescription',
    'mayNeverLoad',
    'harnessLoaded',
    'alwaysOn',
    'descriptionChars',
    'descriptionSaysWhen',
    'bodyBytes',
    'referenced',
    'alsoPaths',
    'broken',
  ], report.files.map(slimFile));
  writeCsv(
    path.join(outDir, 'skills.csv'),
    ['repo', 'path', 'skillName', 'descriptionChars', 'descriptionSaysWhen', 'bodyBytes', 'referenced', 'harnessLoaded'],
    report.skills,
  );
  const dupRows = [];
  for (const group of report.duplicates.identical) {
    for (const file of group.files) {
      dupRows.push({
        relation: group.sharedPaths.includes(file.path) ? 'identical-multi-root' : 'identical',
        score: 1,
        hash: group.hash,
        repo: file.repo,
        path: file.path,
        other: group.files
          .filter((other) => other !== file)
          .map((other) => `${other.repo}:${other.path}`)
          .join('; '),
      });
    }
  }
  for (const pair of report.duplicates.near) {
    dupRows.push({
      relation: 'near',
      score: pair.score,
      hash: '',
      repo: pair.a.repo,
      path: pair.a.path,
      other: `${pair.b.repo}:${pair.b.path}`,
    });
  }
  writeCsv(path.join(outDir, 'duplicates.csv'), ['relation', 'score', 'hash', 'repo', 'path', 'other'], dupRows);
  writeCsv(
    path.join(outDir, 'lint-overlap.csv'),
    ['repo', 'path', 'ruleId', 'how', 'status', 'evidence'],
    report.lint,
  );
  writeCsv(path.join(outDir, 'staleness.csv'), ['repo', 'path', 'kind', 'detail'], report.staleness);
  writeCsv(
    path.join(outDir, 'cross-references.csv'),
    ['repo', 'path', 'token', 'targetRepo', 'targetPath'],
    report.crossReferences,
  );
  const summary = {
    tokenMethod: report.tokenMethod,
    rollup: report.rollup,
    mayNeverLoad: report.mayNeverLoad.map((file) => ({
      repo: file.repo,
      path: file.path,
      harnessLoaded: file.harnessLoaded,
    })),
    duplicates: {
      identical: report.duplicates.identical,
      near: report.duplicates.near,
    },
    lint: report.lint,
    staleness: report.staleness,
    crossReferences: report.crossReferences,
    skills: report.skills.map((skill) => ({
      repo: skill.repo,
      path: skill.path,
      skillName: skill.skillName,
      descriptionChars: skill.descriptionChars,
      descriptionSaysWhen: skill.descriptionSaysWhen,
      harnessLoaded: skill.harnessLoaded,
    })),
    transcripts: report.transcripts
      ? {
          reliable: report.transcripts.reliable,
          files: report.transcripts.files,
          lines: report.transcripts.lines,
          failedLines: report.transcripts.failedLines,
          toolUses: report.transcripts.toolUses,
          commands: report.transcripts.commands,
          mentions: report.transcripts.mentions,
          skillsWithNoReads: report.transcripts.skillsWithNoReads,
          topReads: report.transcripts.topReads.slice(0, 20),
        }
      : null,
  };
  writeFileSync(path.join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  writeFileSync(path.join(outDir, 'rollup.md'), renderMarkdown(report));
  if (report.transcripts) {
    writeCsv(
      path.join(outDir, 'transcript-reads.csv'),
      ['repo', 'path', 'reads'],
      Object.entries(report.transcripts.reads).map(([key, reads]) => {
        const split = key.indexOf(':');
        return { repo: key.slice(0, split), path: key.slice(split + 1), reads };
      }),
    );
    const commandNames = new Set([
      ...Object.keys(report.transcripts.commands),
      ...Object.keys(report.transcripts.mentions ?? {}),
    ]);
    writeCsv(
      path.join(outDir, 'transcript-commands.csv'),
      ['command', 'invocations', 'mentions'],
      [...commandNames].map((command) => ({
        command,
        invocations: report.transcripts.commands[command] ?? 0,
        mentions: report.transcripts.mentions?.[command] ?? 0,
      })),
    );
  }
}

export function runInventory(options) {
  const workspaceFile = path.resolve(options.workspaceFile);
  if (!existsSync(workspaceFile)) {
    throw new Error(`Workspace file not found: ${workspaceFile}`);
  }
  const repos = discoverRepos(workspaceFile);
  const scanned = [];
  for (const repo of repos) {
    if (!repo.exists) continue;
    const result = inventoryRepo(repo);
    scanned.push({ repo, ...result });
  }
  const report = buildReport(repos, scanned);
  if (options.transcripts) {
    const root = options.transcriptsRoot
      ? path.resolve(options.transcriptsRoot)
      : path.join(os.homedir(), '.cursor', 'projects');
    report.transcripts = countTranscripts(root, report.files);
  }
  const outDir = options.outDir
    ? path.resolve(options.outDir)
    : path.join(
        repos.find((repo) => repo.name === 'org-shared' && repo.exists)?.root ?? path.dirname(workspaceFile),
        '.artifacts',
        'agent-efficiency',
        'inventory',
      );
  writeReports(outDir, report);
  return { outDir, markdown: renderMarkdown(report), report };
}
