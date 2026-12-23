#!/usr/bin/env node
// Dependency-free selector for narrow, on-demand E2E runs.
// Resolves changed paths or explicit selectors against the Podverse manifest. It returns
// suite/platform/selector IDs only; it never allocates devices or calls a provider.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SELECT_SCHEMA_VERSION = 1;

const SUITES = ['web', 'management-web'];
const SELECTOR_SUITES = [...SUITES, 'mobile'];
const FLOW_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SAFE_PATH_PATTERN = /^[A-Za-z0-9._/-]+$/;
const CACHE_LIMIT = 500;
const globCache = new Map();

export class ManifestError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ManifestError';
  }
}

export class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
  }
}

function escapeRegexChar(char) {
  return /[\\^$.*+?()[\]{}|]/.test(char) ? `\\${char}` : char;
}

export function globToRegExp(pattern) {
  const normalized = String(pattern).replaceAll('\\', '/');
  const cached = globCache.get(normalized);
  if (cached) return cached;

  let source = '^';
  for (let i = 0; i < normalized.length; i += 1) {
    const char = normalized[i];
    if (char === '*') {
      if (normalized[i + 1] === '*') {
        i += 1;
        if (normalized[i + 1] === '/') {
          i += 1;
          source += '(?:.*/)?';
        } else {
          source += '.*';
        }
      } else {
        source += '[^/]*';
      }
    } else if (char === '?') {
      source += '[^/]';
    } else {
      source += escapeRegexChar(char);
    }
  }
  source += '$';
  const regex = new RegExp(source);
  if (globCache.size >= CACHE_LIMIT) globCache.clear();
  globCache.set(normalized, regex);
  return regex;
}

export function matchGlob(pattern, repoPath) {
  return globToRegExp(pattern).test(normalizeRepoPath(repoPath));
}

export function normalizeRepoPath(repoPath) {
  return String(repoPath)
    .trim()
    .replaceAll('\\', '/')
    .replace(/^\.\/+/, '');
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function validatePositiveCap(caps, key) {
  if (!Number.isInteger(caps?.[key]) || caps[key] < 1) {
    throw new ManifestError(`caps.${key} must be a positive integer`);
  }
}

export function validateManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new ManifestError('Manifest must be a JSON object.');
  }
  if (manifest.schemaVersion !== SELECT_SCHEMA_VERSION) {
    throw new ManifestError(`Manifest schemaVersion must be ${SELECT_SCHEMA_VERSION}.`);
  }
  if (!isNonEmptyString(manifest.deviceCloudManifest)) {
    throw new ManifestError('deviceCloudManifest must be a non-empty path.');
  }

  const caps = manifest.caps;
  if (!caps || typeof caps !== 'object' || Array.isArray(caps)) {
    throw new ManifestError('caps must be an object.');
  }
  for (const key of [
    'webSpecs',
    'managementWebSpecs',
    'mobileFlowsPerPlatform',
    'totalSelectors',
  ]) {
    validatePositiveCap(caps, key);
  }

  const suites = manifest.suites;
  if (!suites || typeof suites !== 'object' || Array.isArray(suites)) {
    throw new ManifestError('suites must be an object.');
  }
  for (const suite of SUITES) {
    if (
      !isNonEmptyString(suites[suite]?.specRoot) ||
      !isNonEmptyString(suites[suite]?.specSuffix)
    ) {
      throw new ManifestError(`suites.${suite} needs specRoot and specSuffix.`);
    }
  }
  const mobile = suites.mobile;
  if (!mobile || typeof mobile !== 'object' || !isNonEmptyString(mobile.flowRoot)) {
    throw new ManifestError('suites.mobile needs flowRoot.');
  }
  if (
    !mobile.platforms ||
    typeof mobile.platforms !== 'object' ||
    Array.isArray(mobile.platforms) ||
    Object.keys(mobile.platforms).length === 0
  ) {
    throw new ManifestError('suites.mobile.platforms must be a non-empty object.');
  }
  for (const [platform, entry] of Object.entries(mobile.platforms)) {
    if (!isNonEmptyString(entry?.deviceRef)) {
      throw new ManifestError(`suites.mobile.platforms.${platform}.deviceRef must be a string.`);
    }
  }
  if (mobile.optInFlows !== undefined && !isStringArray(mobile.optInFlows)) {
    throw new ManifestError('suites.mobile.optInFlows must be an array of strings.');
  }

  const smoke = manifest.smoke;
  if (!smoke || typeof smoke !== 'object') {
    throw new ManifestError('smoke must be an object.');
  }
  if (
    !isStringArray(smoke.web) ||
    !isStringArray(smoke.managementWeb) ||
    !isStringArray(smoke.mobileFlows)
  ) {
    throw new ManifestError(
      'smoke.web, smoke.managementWeb, and smoke.mobileFlows must be string arrays.'
    );
  }
  if (!isStringArray(manifest.docsOnlyPaths)) {
    throw new ManifestError('docsOnlyPaths must be an array of strings.');
  }
  if (!Array.isArray(manifest.areas) || manifest.areas.length === 0) {
    throw new ManifestError('areas must be a non-empty array.');
  }

  const areaIds = new Set();
  const knownPlatforms = new Set(Object.keys(mobile.platforms));
  for (const area of manifest.areas) {
    if (!area || typeof area !== 'object' || Array.isArray(area)) {
      throw new ManifestError('Each area must be an object.');
    }
    if (!isNonEmptyString(area.id)) throw new ManifestError('Each area needs a non-empty id.');
    if (areaIds.has(area.id)) throw new ManifestError(`Duplicate area id: ${area.id}`);
    areaIds.add(area.id);
    if (!isStringArray(area.paths) || area.paths.length === 0) {
      throw new ManifestError(`Area ${area.id} needs a non-empty paths array.`);
    }
    for (const key of ['tags', 'web', 'managementWeb', 'mobileFlows', 'mobilePlatforms']) {
      if (area[key] !== undefined && !isStringArray(area[key])) {
        throw new ManifestError(`Area ${area.id}.${key} must be an array of strings.`);
      }
    }
    if (area.requiresExplicit !== undefined && typeof area.requiresExplicit !== 'boolean') {
      throw new ManifestError(`Area ${area.id}.requiresExplicit must be a boolean.`);
    }
    for (const platform of area.mobilePlatforms ?? []) {
      if (!knownPlatforms.has(platform)) {
        throw new ManifestError(`Area ${area.id} references unknown mobile platform: ${platform}`);
      }
    }
    const selectorCount =
      (area.web?.length ?? 0) + (area.managementWeb?.length ?? 0) + (area.mobileFlows?.length ?? 0);
    if (selectorCount === 0) {
      throw new ManifestError(`Area ${area.id} must map at least one selector.`);
    }
  }

  return manifest;
}

export function loadManifest(manifestPath) {
  let raw;
  try {
    raw = fs.readFileSync(manifestPath, 'utf8');
  } catch (error) {
    throw new ManifestError(`Cannot read manifest ${manifestPath}: ${error.message}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new ManifestError(`Manifest ${manifestPath} is not valid JSON: ${error.message}`);
  }
  return validateManifest(parsed);
}

function createAccumulator() {
  return {
    suites: {
      web: new Set(),
      'management-web': new Set(),
    },
    mobile: {},
    areas: new Set(),
    tags: new Set(),
  };
}

function ensureMobilePlatform(accumulator, platform) {
  if (!accumulator.mobile[platform]) accumulator.mobile[platform] = new Set();
  return accumulator.mobile[platform];
}

function addAreaToAccumulator(accumulator, area, manifest) {
  for (const spec of area.web ?? []) accumulator.suites.web.add(spec);
  for (const spec of area.managementWeb ?? []) accumulator.suites['management-web'].add(spec);
  const platforms = area.mobilePlatforms ?? Object.keys(manifest.suites.mobile.platforms);
  for (const platform of platforms) {
    for (const flow of area.mobileFlows ?? []) {
      ensureMobilePlatform(accumulator, platform).add(flow);
    }
  }
  accumulator.areas.add(area.id);
  for (const tag of area.tags ?? []) accumulator.tags.add(tag);
}

function addSmokeToAccumulator(accumulator, manifest) {
  for (const spec of manifest.smoke.web) accumulator.suites.web.add(spec);
  for (const spec of manifest.smoke.managementWeb) accumulator.suites['management-web'].add(spec);
  for (const platform of Object.keys(manifest.suites.mobile.platforms)) {
    for (const flow of manifest.smoke.mobileFlows) {
      ensureMobilePlatform(accumulator, platform).add(flow);
    }
  }
}

function mergeAccumulators(...accumulators) {
  const merged = createAccumulator();
  for (const accumulator of accumulators) {
    for (const suite of SUITES) {
      for (const spec of accumulator.suites[suite]) merged.suites[suite].add(spec);
    }
    for (const [platform, flows] of Object.entries(accumulator.mobile)) {
      for (const flow of flows) ensureMobilePlatform(merged, platform).add(flow);
    }
    for (const area of accumulator.areas) merged.areas.add(area);
    for (const tag of accumulator.tags) merged.tags.add(tag);
  }
  return merged;
}

function sortedSet(set) {
  return [...set].sort();
}

function buildSuites(accumulator, manifest) {
  const suites = [];
  for (const suite of SUITES) {
    const selectors = sortedSet(accumulator.suites[suite]);
    if (selectors.length > 0) suites.push({ suite, platform: null, selectors });
  }
  const platforms = Object.keys(manifest.suites.mobile.platforms).sort();
  for (const platform of platforms) {
    const selectors = sortedSet(accumulator.mobile[platform] ?? new Set());
    if (selectors.length > 0) suites.push({ suite: 'mobile', platform, selectors });
  }
  return suites;
}

function countSelectors(accumulator) {
  let total = 0;
  let webSpecs = 0;
  let managementWebSpecs = 0;
  let mobileFlowsPerPlatform = 0;
  for (const suite of SUITES) {
    const count = accumulator.suites[suite].size;
    total += count;
    if (suite === 'web') webSpecs = count;
    else managementWebSpecs = count;
  }
  for (const flows of Object.values(accumulator.mobile)) {
    total += flows.size;
    mobileFlowsPerPlatform = Math.max(mobileFlowsPerPlatform, flows.size);
  }
  return { total, webSpecs, managementWebSpecs, mobileFlowsPerPlatform };
}

function findCapViolation(manifest, accumulator) {
  const counts = countSelectors(accumulator);
  const limits = manifest.caps;
  const violations = [];
  if (counts.webSpecs > limits.webSpecs) violations.push('webSpecs');
  if (counts.managementWebSpecs > limits.managementWebSpecs) violations.push('managementWebSpecs');
  if (counts.mobileFlowsPerPlatform > limits.mobileFlowsPerPlatform) {
    violations.push('mobileFlowsPerPlatform');
  }
  if (counts.total > limits.totalSelectors) violations.push('totalSelectors');
  if (violations.length === 0) return null;
  return { violations, counts, limits };
}

function baseResult(command) {
  return { schemaVersion: SELECT_SCHEMA_VERSION, command };
}

function noTestsResult(command, reason) {
  return { ...baseResult(command), status: 'no-tests', reason, suites: [] };
}

function normalizeChangedFiles(changedFiles) {
  if (!Array.isArray(changedFiles)) {
    throw new UsageError('changedFiles must be an array of repository-relative paths.');
  }
  return [...new Set(changedFiles.map(normalizeRepoPath).filter(Boolean))].sort();
}

export function selectAuto({ manifest, changedFiles, command = 'auto' }) {
  validateManifest(manifest);
  if (command !== 'auto' && command !== 'plan') {
    throw new UsageError(`selectAuto command must be "auto" or "plan"; got ${command}`);
  }
  const files = normalizeChangedFiles(changedFiles);
  if (files.length === 0) return noTestsResult(command, 'no-changes');

  const docsOnly = files.filter((file) =>
    manifest.docsOnlyPaths.some((pattern) => matchGlob(pattern, file))
  );
  const codeFiles = files.filter((file) => !docsOnly.includes(file));
  if (codeFiles.length === 0) return noTestsResult(command, 'docs-only');

  const selection = createAccumulator();
  const ambiguous = createAccumulator();
  const unknownPaths = [];
  const ambiguousAreas = [];

  for (const file of codeFiles) {
    const areas = manifest.areas.filter((area) =>
      area.paths.some((pattern) => matchGlob(pattern, file))
    );
    if (areas.length === 0) {
      unknownPaths.push(file);
      continue;
    }
    for (const area of areas) {
      if (area.requiresExplicit) {
        addAreaToAccumulator(ambiguous, area, manifest);
        ambiguousAreas.push(area.id);
      } else {
        addAreaToAccumulator(selection, area, manifest);
      }
    }
  }

  if (unknownPaths.length > 0 || ambiguousAreas.length > 0) {
    const candidateAccumulator = mergeAccumulators(selection, ambiguous);
    addSmokeToAccumulator(candidateAccumulator, manifest);
    const result = {
      ...baseResult(command),
      status: 'needs-explicit',
      reason: unknownPaths.length > 0 ? 'unmapped-path' : 'ambiguous-path',
      suites: [],
      candidates: buildSuites(candidateAccumulator, manifest),
      matchedAreas: sortedSet(selection.areas),
      tags: sortedSet(mergeAccumulators(selection, ambiguous).tags),
    };
    if (unknownPaths.length > 0) result.unknownPaths = unknownPaths.sort();
    if (ambiguousAreas.length > 0) result.ambiguousAreas = [...new Set(ambiguousAreas)].sort();
    return result;
  }

  const capViolation = findCapViolation(manifest, selection);
  if (capViolation) {
    return {
      ...baseResult(command),
      status: 'needs-explicit',
      reason: 'exceeds-caps',
      suites: [],
      candidates: buildSuites(selection, manifest),
      matchedAreas: sortedSet(selection.areas),
      tags: sortedSet(selection.tags),
      capViolation,
    };
  }

  const suites = buildSuites(selection, manifest);
  if (suites.length === 0) return noTestsResult(command, 'no-mapped-tests');
  return {
    ...baseResult(command),
    status: 'selected',
    suites,
    matchedAreas: sortedSet(selection.areas),
    tags: sortedSet(selection.tags),
  };
}

function rejectedResult(command, reason, message, extra = {}) {
  return {
    ...baseResult(command),
    status: 'rejected',
    reason,
    message,
    suites: [],
    ...extra,
  };
}

function validateSelectorPath({ manifest, suite, selector, root }) {
  const specRoot = manifest.suites[suite].specRoot;
  const specSuffix = manifest.suites[suite].specSuffix;
  const normalized = normalizeRepoPath(selector);
  if (normalized !== selector) {
    return 'Selector must be a normalized repository-relative path.';
  }
  if (!SAFE_PATH_PATTERN.test(selector) || selector.includes('//')) {
    return `Selector has unsafe characters: ${selector}`;
  }
  if (selector.split('/').includes('..') || path.posix.isAbsolute(selector)) {
    return `Selector must stay inside ${specRoot}: ${selector}`;
  }
  if (!selector.startsWith(`${specRoot}/`) || !selector.endsWith(specSuffix)) {
    return `Selector must be a ${specSuffix} path under ${specRoot}: ${selector}`;
  }
  const rootAbs = path.resolve(root);
  const specRootAbs = path.resolve(rootAbs, specRoot);
  const fullPath = path.resolve(rootAbs, selector);
  if (!fullPath.startsWith(`${specRootAbs}${path.sep}`)) {
    return `Selector escapes ${specRoot}: ${selector}`;
  }
  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
    return `Spec does not exist: ${selector}`;
  }
  return null;
}

function validateFlowId({ manifest, flow, root }) {
  if (!FLOW_ID_PATTERN.test(flow)) {
    return `Invalid mobile flow id: ${flow}`;
  }
  if ((manifest.suites.mobile.optInFlows ?? []).includes(flow)) {
    return `Flow is opt-in and not selectable on demand: ${flow}`;
  }
  const flowPath = path.resolve(root, manifest.suites.mobile.flowRoot, `${flow}.yaml`);
  const flowRootAbs = path.resolve(root, manifest.suites.mobile.flowRoot);
  if (!flowPath.startsWith(`${flowRootAbs}${path.sep}`)) {
    return `Flow escapes ${manifest.suites.mobile.flowRoot}: ${flow}`;
  }
  if (!fs.existsSync(flowPath) || !fs.statSync(flowPath).isFile()) {
    return `Flow does not exist: ${flow}`;
  }
  return null;
}

export function selectExplicit({ manifest, tokens, root = process.cwd() }) {
  validateManifest(manifest);
  if (!Array.isArray(tokens) || tokens.length === 0) {
    return rejectedResult(
      'explicit',
      'missing-selector',
      'Explicit selection needs at least one selector.'
    );
  }
  if (!tokens.every(isNonEmptyString)) {
    return rejectedResult(
      'explicit',
      'invalid-token',
      'Explicit selector tokens must be non-empty strings.'
    );
  }

  const [suite, ...rest] = tokens;
  if (!SELECTOR_SUITES.includes(suite)) {
    return rejectedResult(
      'explicit',
      'unsupported-suite',
      `Unsupported suite "${suite}". Use web, management-web, or mobile.`
    );
  }

  const selection = createAccumulator();

  if (suite === 'mobile') {
    const [platform, ...flows] = rest;
    if (!platform || !manifest.suites.mobile.platforms[platform]) {
      return rejectedResult(
        'explicit',
        'invalid-platform',
        `Mobile selection needs a platform (${Object.keys(manifest.suites.mobile.platforms).join(', ')}).`
      );
    }
    if (flows.length === 0) {
      return rejectedResult(
        'explicit',
        'missing-selector',
        'Mobile selection needs at least one flow id.'
      );
    }
    for (const flow of new Set(flows)) {
      const error = validateFlowId({ manifest, flow, root });
      if (error) return rejectedResult('explicit', 'invalid-selector', error);
      ensureMobilePlatform(selection, platform).add(flow);
    }
  } else {
    if (rest.length === 0) {
      return rejectedResult(
        'explicit',
        'missing-selector',
        `Suite ${suite} needs at least one spec path.`
      );
    }
    for (const selector of new Set(rest)) {
      const error = validateSelectorPath({ manifest, suite, selector, root });
      if (error) return rejectedResult('explicit', 'invalid-selector', error);
      selection.suites[suite].add(selector);
    }
  }

  const capViolation = findCapViolation(manifest, selection);
  if (capViolation) {
    return rejectedResult(
      'explicit',
      'exceeds-caps',
      `Explicit selection exceeds manifest caps (${capViolation.violations.join(', ')}).`,
      { capViolation }
    );
  }

  return {
    ...baseResult('explicit'),
    status: 'selected',
    suites: buildSuites(selection, manifest),
    matchedAreas: [],
    tags: [],
  };
}

export function formatSelection(result) {
  const lines = [];
  lines.push(
    `E2E ${result.command ?? 'selection'}: ${result.status}${result.reason ? ` (${result.reason})` : ''}`
  );
  if (result.message) lines.push(result.message);
  if (result.unknownPaths?.length) lines.push(`Unmapped paths: ${result.unknownPaths.join(', ')}`);
  if (result.ambiguousAreas?.length) {
    lines.push(`Requires explicit selector: ${result.ambiguousAreas.join(', ')}`);
  }
  if (result.matchedAreas?.length) lines.push(`Matched areas: ${result.matchedAreas.join(', ')}`);
  for (const entry of result.suites ?? []) {
    const label = entry.platform ? `${entry.suite}/${entry.platform}` : entry.suite;
    lines.push(`- ${label}: ${entry.selectors.join(', ')}`);
  }
  if (result.candidates?.length) {
    lines.push('Candidates (not executed):');
    for (const entry of result.candidates) {
      const label = entry.platform ? `${entry.suite}/${entry.platform}` : entry.suite;
      lines.push(`- ${label}: ${entry.selectors.join(', ')}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

export function usage() {
  return [
    'Usage: node e2e-select.mjs --manifest <path> <plan|auto|explicit> [options]',
    '',
    'Commands:',
    '  plan       Resolve the selection without running anything (same inputs as auto).',
    '  auto       Select from changed files since the PR base.',
    '  explicit   Validate explicit selectors after the command:',
    '             web|management-web <repo-relative spec> [spec...]',
    '             mobile <ios|android> <flow-id> [flow-id...]',
    '',
    'Options:',
    '  --manifest <path>        Selector manifest JSON (required).',
    '  --changed-file <path>    Repository-relative changed path (repeatable).',
    '  --changed-files <file>   Newline-separated changed paths; "-" reads stdin.',
    '  --root <dir>             Repository root for explicit selector checks (default cwd).',
    '  --format <json|text>     Output format (default json).',
    '  --help                   Show this help.',
    '',
    'The selector returns suite/platform/selector IDs only. It never allocates devices,',
    'starts an environment, or calls a provider.',
  ].join('\n');
}

function readChangedFilesFile(filePath) {
  let text;
  try {
    text = filePath === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    throw new UsageError(`Cannot read changed files from ${filePath}: ${error.message}`);
  }
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseArgs(argv) {
  const options = {
    manifest: null,
    mode: null,
    changedFiles: [],
    root: process.cwd(),
    format: 'json',
    help: false,
    explicitTokens: [],
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--manifest') {
      options.manifest = argv[++i] ?? null;
    } else if (arg.startsWith('--manifest=')) {
      options.manifest = arg.slice('--manifest='.length);
    } else if (arg === '--changed-file') {
      const value = argv[++i];
      if (!value) throw new UsageError('--changed-file needs a path.');
      options.changedFiles.push(value);
    } else if (arg.startsWith('--changed-file=')) {
      options.changedFiles.push(arg.slice('--changed-file='.length));
    } else if (arg === '--changed-files') {
      const value = argv[++i];
      if (!value) throw new UsageError('--changed-files needs a path.');
      options.changedFiles.push(...readChangedFilesFile(value));
    } else if (arg.startsWith('--changed-files=')) {
      options.changedFiles.push(...readChangedFilesFile(arg.slice('--changed-files='.length)));
    } else if (arg === '--root') {
      options.root = argv[++i] ?? '';
    } else if (arg.startsWith('--root=')) {
      options.root = arg.slice('--root='.length);
    } else if (arg === '--format') {
      options.format = argv[++i] ?? '';
    } else if (arg.startsWith('--format=')) {
      options.format = arg.slice('--format='.length);
    } else if (arg.startsWith('--')) {
      throw new UsageError(`Unknown argument: ${arg}`);
    } else if (!options.mode) {
      options.mode = arg;
    } else if (options.mode === 'explicit') {
      options.explicitTokens.push(arg);
    } else {
      throw new UsageError(`Unexpected argument: ${arg}`);
    }
  }
  return options;
}

export function runCli(argv, { cwd = process.cwd() } = {}) {
  const options = parseArgs(argv);
  if (options.help) return { exitCode: 0, output: `${usage()}\n` };
  if (!options.mode) throw new UsageError(`Missing command.\n\n${usage()}`);
  if (!['plan', 'auto', 'explicit'].includes(options.mode)) {
    throw new UsageError(`Unknown command: ${options.mode}`);
  }
  if (!options.manifest) throw new UsageError('Missing --manifest <path>.');
  if (!['json', 'text'].includes(options.format)) {
    throw new UsageError(`Unknown format: ${options.format}`);
  }
  const manifest = loadManifest(options.manifest);
  let result;
  if (options.mode === 'explicit') {
    result = selectExplicit({
      manifest,
      tokens: options.explicitTokens,
      root: options.root || cwd,
    });
  } else {
    result = selectAuto({
      manifest,
      changedFiles: options.changedFiles,
      command: options.mode,
    });
  }
  const output =
    options.format === 'text' ? formatSelection(result) : `${JSON.stringify(result, null, 2)}\n`;
  return { exitCode: result.status === 'rejected' ? 1 : 0, output };
}

function isMainModule() {
  if (!process.argv[1]) return false;
  return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
}

if (isMainModule()) {
  try {
    const { exitCode, output } = runCli(process.argv.slice(2));
    process.stdout.write(output);
    process.exitCode = exitCode;
  } catch (error) {
    if (error instanceof UsageError) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 2;
    } else if (error instanceof ManifestError) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 2;
    } else {
      throw error;
    }
  }
}
