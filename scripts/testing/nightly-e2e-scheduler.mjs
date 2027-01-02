#!/usr/bin/env node
// Dispatch the Podverse and MetaBoost nightly E2E workflows from the host scheduler.
// The workflows are workflow_dispatch-only; scheduling and change gating happen here.
// Credentials come from the environment loaded from OpenBao and are never printed.

import { createSign } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_TIMEZONE = 'America/Chicago';
export const SCHEDULED_HOUR = 4;
export const DEFAULT_API_BASE_URL = 'https://api.github.com';
export const DEFAULT_WORKFLOW_FILE = 'nightly-e2e.yml';
export const DOCS_ONLY_PATTERNS = [
  'docs/**',
  '**/*.md',
  '.llm/**',
  '.agents/**',
  '.cursor/**',
  'release-notes/**',
  'LICENSE',
];
const NON_MOBILE_APP_PATTERNS = [
  'apps/web/**',
  'apps/management-web/**',
  'apps/management-api/**',
  'apps/workers/**',
  'apps/mcp/**',
];
const COMPARE_FILE_LIMIT = 300;

export const REPO_CONFIGS = [
  {
    name: 'podverse/podverse',
    branch: 'develop',
    hasMobile: true,
    suiteJobNames: [
      'web-api',
      'unit-tests',
      'api-integration',
      'web-variants-and-mgmt-e2e',
      'report',
    ],
    suiteJobPatterns: [/^web-e2e-shard-\d+$/],
    mobileJobNames: ['mobile-ios', 'mobile-android'],
    mobileJobPatterns: [/^mobile-cloud-/, /^mobile \(/, /^mobile-cloud \(/],
    buildInputs(decision) {
      return {
        ref: decision.ref,
        mode: 'full',
        source: 'scheduler',
        mobile: decision.runMobile ? 'run' : 'skip',
      };
    },
  },
  {
    name: 'podverse/metaboost',
    branch: 'develop',
    hasMobile: false,
    suiteJobNames: [
      'web-api',
      'unit-tests',
      'api-integration',
      'web-e2e',
      'management-web-e2e',
      'report',
    ],
    suiteJobPatterns: [],
    mobileJobNames: [],
    mobileJobPatterns: [],
    buildInputs(decision) {
      return {
        ref: decision.ref,
        source: 'scheduler',
      };
    },
  },
];

export function normalizePath(filePath) {
  return String(filePath ?? '')
    .trim()
    .replaceAll('\\', '/')
    .replace(/^\.\//, '');
}

function globToRegExp(pattern) {
  const normalized = normalizePath(pattern);
  let regex = '^';
  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index];
    if (char === '*') {
      if (normalized[index + 1] === '*') {
        if (normalized[index + 2] === '/') {
          regex += '(?:.*/)?';
          index += 2;
        } else {
          regex += '.*';
          index += 1;
        }
      } else {
        regex += '[^/]*';
      }
      continue;
    }
    if (char === '?') {
      regex += '[^/]';
      continue;
    }
    regex += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  regex += '$';
  return new RegExp(regex);
}

export function matchesPathPattern(filePath, pattern) {
  const normalized = normalizePath(filePath);
  if (normalized === '') return false;
  return globToRegExp(pattern).test(normalized);
}

export function isDocsOnlyPath(filePath) {
  const normalized = normalizePath(filePath);
  if (normalized === '') return false;
  return DOCS_ONLY_PATTERNS.some((pattern) => matchesPathPattern(normalized, pattern));
}

export function isMobileRelevantPath(filePath) {
  const normalized = normalizePath(filePath);
  if (normalized === '') return false;
  if (isDocsOnlyPath(normalized)) return false;
  if (NON_MOBILE_APP_PATTERNS.some((pattern) => matchesPathPattern(normalized, pattern))) {
    return false;
  }
  return true;
}

export function localHour(now, timeZone = DEFAULT_TIMEZONE) {
  const date = now instanceof Date ? now : new Date(now);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const hourPart = parts.find((part) => part.type === 'hour');
  return Number(hourPart?.value);
}

export function isScheduledHour(now = new Date(), timeZone = DEFAULT_TIMEZONE) {
  return localHour(now, timeZone) === SCHEDULED_HOUR;
}

function normalizedSha(value) {
  const sha = String(value ?? '').trim();
  return sha === '' ? null : sha;
}

function asPathList(value) {
  if (!Array.isArray(value)) return null;
  return value.map(normalizePath).filter((path) => path !== '');
}

export function evaluateChangeGate({
  repo,
  headSha,
  timeZone = DEFAULT_TIMEZONE,
  now = new Date(),
  lastTestedSha = null,
  lastMobileSha = null,
  changedSinceLastTest = null,
  changedSinceLastMobile = null,
}) {
  const sha = String(headSha ?? '').trim();
  const base = {
    ref: repo.branch,
    sha,
    lastTestedSha: normalizedSha(lastTestedSha),
    lastMobileSha: normalizedSha(lastMobileSha),
  };

  if (!isScheduledHour(now, timeZone)) {
    return {
      ...base,
      runSuite: false,
      runMobile: false,
      skipReason: 'outside-window',
      mobileSkipReason: 'outside-window',
    };
  }

  const suitePaths = asPathList(changedSinceLastTest);
  if (!base.lastTestedSha) {
    return {
      ...base,
      runSuite: true,
      runMobile: repo.hasMobile,
      skipReason: null,
      mobileSkipReason: repo.hasMobile ? null : 'not-configured',
    };
  }

  if (base.lastTestedSha === sha) {
    return {
      ...base,
      runSuite: false,
      runMobile: false,
      skipReason: 'no-changes',
      mobileSkipReason: 'no-changes',
    };
  }

  if (suitePaths === null) {
    // Missing baseline commit, rewritten history, or a failed diff: fail closed and run.
    return {
      ...base,
      runSuite: true,
      runMobile: repo.hasMobile,
      skipReason: null,
      mobileSkipReason: repo.hasMobile ? null : 'not-configured',
    };
  }

  if (suitePaths.length > 0 && suitePaths.every((path) => isDocsOnlyPath(path))) {
    return {
      ...base,
      runSuite: false,
      runMobile: false,
      skipReason: 'docs-only',
      mobileSkipReason: 'docs-only',
    };
  }

  if (!repo.hasMobile) {
    return {
      ...base,
      runSuite: true,
      runMobile: false,
      skipReason: null,
      mobileSkipReason: 'not-configured',
    };
  }

  const mobilePaths = asPathList(changedSinceLastMobile) ?? suitePaths;
  if (!base.lastMobileSha) {
    return {
      ...base,
      runSuite: true,
      runMobile: true,
      skipReason: null,
      mobileSkipReason: null,
    };
  }
  if (base.lastMobileSha === sha) {
    return {
      ...base,
      runSuite: true,
      runMobile: false,
      skipReason: null,
      mobileSkipReason: 'mobile-no-changes',
    };
  }
  if (mobilePaths === null || mobilePaths.some((path) => isMobileRelevantPath(path))) {
    return {
      ...base,
      runSuite: true,
      runMobile: true,
      skipReason: null,
      mobileSkipReason: null,
    };
  }
  return {
    ...base,
    runSuite: true,
    runMobile: false,
    skipReason: null,
    mobileSkipReason: mobilePaths.length === 0 ? 'mobile-no-changes' : 'mobile-not-relevant',
  };
}

const SKIPPED_JOB_CONCLUSIONS = new Set(['skipped', 'cancelled']);

function jobName(job) {
  return String(job?.name ?? job?.jobName ?? '').trim();
}

function jobRan(job) {
  const conclusion = String(job?.conclusion ?? job?.status ?? '').toLowerCase();
  if (SKIPPED_JOB_CONCLUSIONS.has(conclusion)) return false;
  return conclusion !== '';
}

function matchesJob(job, names, patterns) {
  const name = jobName(job);
  return names.includes(name) || patterns.some((pattern) => pattern.test(name));
}

export function classifyWorkflowRun(run, repo) {
  const jobs = Array.isArray(run?.jobs) ? run.jobs : [];
  const suiteRan =
    typeof run?.suiteRan === 'boolean'
      ? run.suiteRan
      : jobs.some(
          (job) => matchesJob(job, repo.suiteJobNames, repo.suiteJobPatterns) && jobRan(job)
        );
  let mobileRan = false;
  if (repo.hasMobile) {
    mobileRan =
      typeof run?.mobileRan === 'boolean'
        ? run.mobileRan
        : jobs.some(
            (job) => matchesJob(job, repo.mobileJobNames, repo.mobileJobPatterns) && jobRan(job)
          );
  }
  return {
    headSha: normalizedSha(run?.headSha ?? run?.head_sha),
    headBranch: String(run?.headBranch ?? run?.head_branch ?? '').trim(),
    conclusion: String(run?.conclusion ?? '').toLowerCase(),
    suiteRan,
    mobileRan,
    createdAt: run?.createdAt ?? run?.created_at ?? null,
    databaseId: run?.databaseId ?? run?.id ?? null,
  };
}

export function selectBaselinesFromRuns(runs, branch, repo) {
  const expectedBranch = String(branch ?? '').trim();
  const classified = (Array.isArray(runs) ? runs : [])
    .map((run) => classifyWorkflowRun(run, repo))
    .filter((run) => run.conclusion !== 'cancelled')
    .filter((run) => expectedBranch === '' || run.headBranch === expectedBranch)
    .sort((left, right) => {
      const leftTime = Date.parse(left.createdAt ?? '') || 0;
      const rightTime = Date.parse(right.createdAt ?? '') || 0;
      if (leftTime !== rightTime) return rightTime - leftTime;
      return Number(right.databaseId ?? 0) - Number(left.databaseId ?? 0);
    });
  const lastTested = classified.find((run) => run.suiteRan && run.headSha) ?? null;
  const lastMobile = repo.hasMobile
    ? (classified.find((run) => run.mobileRan && run.headSha) ?? null)
    : null;
  return {
    lastTestedSha: lastTested?.headSha ?? null,
    lastMobileSha: lastMobile?.headSha ?? null,
  };
}

function base64UrlJson(value) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

export function createAppJwt(appId, privateKeyPem, nowSeconds = Math.floor(Date.now() / 1000)) {
  const normalizedAppId = String(appId ?? '').trim();
  if (!/^\d+$/.test(normalizedAppId)) {
    throw new Error('Nightly scheduler GitHub App id is missing or invalid');
  }
  if (typeof privateKeyPem !== 'string' || !privateKeyPem.includes('PRIVATE KEY')) {
    throw new Error('Nightly scheduler GitHub App private key is missing or invalid');
  }
  const header = base64UrlJson({ alg: 'RS256', typ: 'JWT' });
  const payload = base64UrlJson({
    iat: Math.trunc(nowSeconds) - 60,
    exp: Math.trunc(nowSeconds) + 540,
    iss: normalizedAppId,
  });
  const signingInput = `${header}.${payload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privateKeyPem).toString('base64url');
  return `${signingInput}.${signature}`;
}

async function githubRequest({ fetchImpl, apiBaseUrl, method = 'GET', path, token, body }) {
  const url = `${String(apiBaseUrl).replace(/\/+$/, '')}${path}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'org-shared-nightly-e2e-scheduler',
    Authorization: `Bearer ${token}`,
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetchImpl(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(`GitHub API ${method} ${path} returned invalid JSON`);
    }
  }
  if (!response.ok) {
    throw new Error(`GitHub API ${method} ${path} failed with HTTP ${response.status}`);
  }
  return payload;
}

export async function mintInstallationToken({
  appId,
  privateKeyPem,
  repo,
  apiBaseUrl,
  fetchImpl,
  nowSeconds,
}) {
  const jwt = createAppJwt(appId, privateKeyPem, nowSeconds);
  const installation = await githubRequest({
    fetchImpl,
    apiBaseUrl,
    method: 'GET',
    path: `/repos/${repo}/installation`,
    token: jwt,
  });
  const installationId = installation?.id;
  if (!Number.isInteger(installationId) || installationId <= 0) {
    throw new Error(`GitHub App is not installed on ${repo}`);
  }
  const tokenResponse = await githubRequest({
    fetchImpl,
    apiBaseUrl,
    method: 'POST',
    path: `/app/installations/${installationId}/access_tokens`,
    token: jwt,
    body: {},
  });
  const token = tokenResponse?.token;
  if (typeof token !== 'string' || !token.startsWith('ghs_') || token.length < 12) {
    throw new Error('GitHub App token response was not an installation token');
  }
  return token;
}

async function fetchBranchHeadSha({ repo, branch, token, apiBaseUrl, fetchImpl }) {
  const response = await githubRequest({
    fetchImpl,
    apiBaseUrl,
    path: `/repos/${repo}/branches/${encodeURIComponent(branch)}`,
    token,
  });
  const sha = normalizedSha(response?.commit?.sha);
  if (!sha) {
    throw new Error(`GitHub branch lookup returned no SHA for ${repo}@${branch}`);
  }
  return sha;
}

export async function fetchWorkflowRunsFromGitHub({
  repo,
  workflow = DEFAULT_WORKFLOW_FILE,
  branch,
  repoConfig,
  token,
  apiBaseUrl,
  fetchImpl,
  limit = 50,
}) {
  const encodedBranch = encodeURIComponent(branch);
  const encodedWorkflow = encodeURIComponent(workflow);
  const runsResponse = await githubRequest({
    fetchImpl,
    apiBaseUrl,
    path: `/repos/${repo}/actions/workflows/${encodedWorkflow}/runs?branch=${encodedBranch}&status=completed&per_page=${limit}`,
    token,
  });
  const runs = Array.isArray(runsResponse?.workflow_runs) ? runsResponse.workflow_runs : [];
  const enriched = [];
  for (const run of runs.slice(0, limit)) {
    if (String(run?.conclusion ?? '').toLowerCase() === 'cancelled') continue;
    const runId = run.id ?? run.database_id;
    if (!runId) continue;
    const jobsResponse = await githubRequest({
      fetchImpl,
      apiBaseUrl,
      path: `/repos/${repo}/actions/runs/${runId}/jobs?per_page=100`,
      token,
    });
    const jobs = Array.isArray(jobsResponse?.jobs) ? jobsResponse.jobs : [];
    enriched.push({
      databaseId: runId,
      headSha: run.head_sha,
      headBranch: run.head_branch,
      conclusion: run.conclusion,
      createdAt: run.created_at,
      jobs,
    });
    const baselines = selectBaselinesFromRuns(enriched, branch, repoConfig);
    if (baselines.lastTestedSha && (!repoConfig.hasMobile || baselines.lastMobileSha)) break;
  }
  return enriched;
}

export async function compareChangedPaths({
  repo,
  baseSha,
  headSha,
  token,
  apiBaseUrl,
  fetchImpl,
}) {
  const response = await githubRequest({
    fetchImpl,
    apiBaseUrl,
    path: `/repos/${repo}/compare/${baseSha}...${headSha}`,
    token,
  });
  const status = String(response?.status ?? '').toLowerCase();
  if (status !== 'ahead' && status !== 'identical') return null;
  const files = Array.isArray(response?.files) ? response.files : null;
  if (!files) return null;
  // The compare API truncates the file list; fail closed so docs-only never hides code.
  if (files.length >= COMPARE_FILE_LIMIT) return null;
  const paths = new Set();
  for (const file of files) {
    const filename = normalizePath(file?.filename);
    const previous = normalizePath(file?.previous_filename);
    if (filename) paths.add(filename);
    if (previous) paths.add(previous);
  }
  return [...paths];
}

async function dispatchWorkflow({ repo, branch, inputs, token, apiBaseUrl, fetchImpl }) {
  await githubRequest({
    fetchImpl,
    apiBaseUrl,
    method: 'POST',
    path: `/repos/${repo}/actions/workflows/${DEFAULT_WORKFLOW_FILE}/dispatches`,
    token,
    body: { ref: branch, inputs },
  });
}

export function validateAppCredentials(appId, privateKeyPem) {
  const normalizedAppId = String(appId ?? '').trim();
  if (!/^\d+$/.test(normalizedAppId)) {
    throw new Error('NIGHTLY_SCHEDULER_APP_ID must be a numeric GitHub App id');
  }
  if (typeof privateKeyPem !== 'string' || !privateKeyPem.includes('PRIVATE KEY')) {
    throw new Error('NIGHTLY_SCHEDULER_APP_PRIVATE_KEY must contain a private key PEM');
  }
  return { appId: normalizedAppId, privateKeyPem };
}

export async function runScheduler({
  appId,
  privateKeyPem,
  now = new Date(),
  timeZone = DEFAULT_TIMEZONE,
  dryRun = false,
  repos = REPO_CONFIGS,
  fetchImpl = fetch,
  apiBaseUrl = process.env.GITHUB_API_URL || DEFAULT_API_BASE_URL,
  logger = console,
} = {}) {
  const credentials = validateAppCredentials(appId, privateKeyPem);
  const nowDate = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(nowDate.getTime())) {
    throw new Error(`Invalid scheduler time: ${now}`);
  }
  if (!isScheduledHour(nowDate, timeZone)) {
    return repos.map((repo) => ({
      repo: repo.name,
      ref: repo.branch,
      sha: null,
      lastTestedSha: null,
      lastMobileSha: null,
      runSuite: false,
      runMobile: false,
      skipReason: 'outside-window',
      mobileSkipReason: 'outside-window',
      action: 'skip',
      dispatched: false,
    }));
  }

  // --now controls only the schedule gate; App JWTs must use the real clock.
  const nowSeconds = Math.floor(Date.now() / 1000);
  const results = [];
  for (const repo of repos) {
    try {
      const token = await mintInstallationToken({
        appId: credentials.appId,
        privateKeyPem: credentials.privateKeyPem,
        repo: repo.name,
        apiBaseUrl,
        fetchImpl,
        nowSeconds,
      });
      const headSha = await fetchBranchHeadSha({
        repo: repo.name,
        branch: repo.branch,
        token,
        apiBaseUrl,
        fetchImpl,
      });
      let runs = [];
      try {
        runs = await fetchWorkflowRunsFromGitHub({
          repo: repo.name,
          workflow: DEFAULT_WORKFLOW_FILE,
          branch: repo.branch,
          repoConfig: repo,
          token,
          apiBaseUrl,
          fetchImpl,
        });
      } catch (error) {
        logger.warn?.(
          `nightly-e2e-scheduler: ${repo.name} run history read failed: ${error.message}`
        );
      }
      const baselines = selectBaselinesFromRuns(runs, repo.branch, repo);

      let changedSinceLastTest = null;
      if (baselines.lastTestedSha && baselines.lastTestedSha !== headSha) {
        try {
          changedSinceLastTest = await compareChangedPaths({
            repo: repo.name,
            baseSha: baselines.lastTestedSha,
            headSha,
            token,
            apiBaseUrl,
            fetchImpl,
          });
        } catch (error) {
          logger.warn?.(`nightly-e2e-scheduler: ${repo.name} compare failed: ${error.message}`);
          changedSinceLastTest = null;
        }
      }

      let changedSinceLastMobile = null;
      if (
        repo.hasMobile &&
        baselines.lastMobileSha &&
        baselines.lastMobileSha !== baselines.lastTestedSha &&
        baselines.lastMobileSha !== headSha
      ) {
        try {
          changedSinceLastMobile = await compareChangedPaths({
            repo: repo.name,
            baseSha: baselines.lastMobileSha,
            headSha,
            token,
            apiBaseUrl,
            fetchImpl,
          });
        } catch (error) {
          logger.warn?.(
            `nightly-e2e-scheduler: ${repo.name} mobile compare failed: ${error.message}`
          );
          changedSinceLastMobile = null;
        }
      } else if (
        repo.hasMobile &&
        baselines.lastMobileSha &&
        baselines.lastMobileSha === baselines.lastTestedSha &&
        baselines.lastTestedSha !== headSha
      ) {
        changedSinceLastMobile = changedSinceLastTest;
      }

      const decision = evaluateChangeGate({
        repo,
        headSha,
        timeZone,
        now: nowDate,
        lastTestedSha: baselines.lastTestedSha,
        lastMobileSha: baselines.lastMobileSha,
        changedSinceLastTest,
        changedSinceLastMobile,
      });
      let action = decision.runSuite ? 'dispatch' : 'skip';
      let dispatched = false;
      if (decision.runSuite) {
        const inputs = repo.buildInputs(decision);
        if (dryRun) {
          action = 'would-dispatch';
        } else {
          await dispatchWorkflow({
            repo: repo.name,
            branch: repo.branch,
            inputs,
            token,
            apiBaseUrl,
            fetchImpl,
          });
          dispatched = true;
        }
      }
      results.push({
        repo: repo.name,
        ...decision,
        action,
        dispatched,
      });
    } catch (error) {
      results.push({
        repo: repo.name,
        ref: repo.branch,
        action: 'error',
        dispatched: false,
        error: error.message,
      });
    }
  }
  return results;
}

function parseArgs(argv) {
  const opts = {
    now: null,
    timeZone: DEFAULT_TIMEZONE,
    dryRun: false,
    json: false,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--dry-run') {
      opts.dryRun = true;
      continue;
    }
    if (arg === '--json') {
      opts.json = true;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
      continue;
    }
    if (arg === '--now' || arg === '--timezone') {
      const value = argv[index + 1];
      if (value === undefined) throw new Error(`Missing value for ${arg}`);
      if (arg === '--now') opts.now = value;
      else opts.timeZone = value;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

const HELP_TEXT = `Usage: node scripts/testing/nightly-e2e-scheduler.mjs [options]

Dispatches the daily Podverse and MetaBoost nightly E2E workflows when the 04:00
America/Chicago change gate finds relevant changes. Manual workflow_dispatch remains the
explicit full-suite override.

Options:
  --dry-run        Evaluate and print decisions without dispatching workflows
  --now <iso>      Override the current time (tests/verification)
  --timezone <tz>  IANA timezone (default: ${DEFAULT_TIMEZONE})
  --json           Print decisions as JSON
  -h, --help       Show this help

Environment:
  NIGHTLY_SCHEDULER_APP_ID             GitHub App id (from OpenBao)
  NIGHTLY_SCHEDULER_APP_PRIVATE_KEY    GitHub App private key PEM (from OpenBao)
  GITHUB_API_URL                       Optional GitHub API base URL
`;

function formatResult(result) {
  if (result.action === 'error') {
    return `repo=${result.repo} action=error error=${result.error}`;
  }
  return [
    `repo=${result.repo}`,
    `action=${result.action}`,
    `sha=${result.sha ?? 'none'}`,
    `lastTestedSha=${result.lastTestedSha ?? 'none'}`,
    `lastMobileSha=${result.lastMobileSha ?? 'none'}`,
    `runSuite=${result.runSuite ? 'true' : 'false'}`,
    `runMobile=${result.runMobile ? 'true' : 'false'}`,
    `skipReason=${result.skipReason ?? 'none'}`,
    `mobileSkipReason=${result.mobileSkipReason ?? 'none'}`,
  ].join(' ');
}

async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(HELP_TEXT);
    return 0;
  }
  const results = await runScheduler({
    appId: process.env.NIGHTLY_SCHEDULER_APP_ID,
    privateKeyPem: process.env.NIGHTLY_SCHEDULER_APP_PRIVATE_KEY,
    now: opts.now ? new Date(opts.now) : new Date(),
    timeZone: opts.timeZone,
    dryRun: opts.dryRun,
    apiBaseUrl: process.env.GITHUB_API_URL || DEFAULT_API_BASE_URL,
  });
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
  } else {
    for (const result of results) {
      process.stdout.write(`${formatResult(result)}\n`);
    }
  }
  return results.some((result) => result.action === 'error') ? 1 : 0;
}

const isMain =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  main().then(
    (code) => {
      if (code !== 0) process.exitCode = code;
    },
    (error) => {
      process.stderr.write(`nightly-e2e-scheduler: ${error.message}\n`);
      process.exitCode = 1;
    }
  );
}
