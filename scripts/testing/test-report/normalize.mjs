#!/usr/bin/env node
// Merge test runner fragment reports into one machine-readable test-run-summary.json.
// Dependency-free ESM using Node built-ins.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, basename, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeFingerprint, slugifyTest } from './fingerprint.mjs';
import { redactText, redactValue } from './redact.mjs';

const MAX_MESSAGE_LENGTH = 2000;
const MAX_STACK_LENGTH = 2000;
const DEFAULT_WARN_DAYS = 2;
const VALID_TIERS = new Set(['smoke', 'full', 'unit']);

export const ADAPTER_NAMES = ['playwright', 'vitest', 'mobile-failures', 'generic'];

function compareStrings(left, right) {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function truncate(value, maxLength) {
  const text = String(value ?? '').trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}

export function normalizeFilePath(value, cwd = process.cwd()) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  let filePath = raw.replaceAll('\\', '/');
  if (filePath.startsWith('file://')) {
    try {
      filePath = fileURLToPath(filePath);
    } catch {
      // Keep the original text if it is not a usable file URL.
    }
  }
  const windowsAbsolute = /^[A-Za-z]:\//.test(filePath);
  if (filePath.startsWith('/') || windowsAbsolute) {
    const rel = relative(cwd, filePath);
    if (rel && !rel.startsWith('..') && !isAbsolute(rel)) {
      filePath = rel.replaceAll('\\', '/');
    } else {
      filePath = basename(filePath.replaceAll('\\', '/'));
    }
  }
  return filePath.replace(/^\.\//, '').replace(/\/+/g, '/');
}

function normalizeSuiteId(value, fallback = 'suite') {
  return slugifyTest(value, fallback);
}

function normalizeErrorType(value) {
  return (
    String(value ?? '')
      .trim()
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'error'
  );
}

export function inferErrorType({ errorType, errorName, message } = {}) {
  const explicit = errorType ?? errorName;
  if (typeof explicit === 'string' && explicit.trim()) return normalizeErrorType(explicit);

  const text = String(message ?? '');
  if (/\bTimeoutError\b|\btimed?\s*out\b|\btimeout\b/i.test(text)) return 'timeout';
  if (
    /\bAssertionError\b|\bexpect\(|\bassertion\b|\bexpected\b.*\b(?:toBe|toEqual|toMatch|toContain|toHave|to\s+(?:be|equal|match|contain|have))\b/i.test(
      text,
    )
  ) {
    return 'assertion';
  }
  const network = text.match(/\b(ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN)\b/);
  if (network) return 'network';
  const errorClass = text.match(/\b([A-Z][A-Za-z0-9_]*Error)\b/);
  if (errorClass) return normalizeErrorType(errorClass[1]);
  const prefix = text.match(/^([A-Za-z][\w.-]*):/);
  if (prefix) return normalizeErrorType(prefix[1]);
  return 'error';
}

function nonNegativeInteger(value, field) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) {
    throw new Error(`counts.${field} must be a non-negative integer (got: ${value})`);
  }
  return number;
}

function normalizeDuration(value) {
  if (value === undefined || value === null || value === '') return 0;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new Error(`durationMs must be a non-negative number (got: ${value})`);
  }
  return number;
}

export function normalizeCounts(rawCounts, failures = []) {
  const counts = rawCounts && typeof rawCounts === 'object' ? rawCounts : {};
  const derivedQuarantined = failures.filter((failure) => failure.quarantined).length;
  const derivedFailed = failures.filter((failure) => !failure.quarantined).length;
  const passed = counts.passed === undefined ? 0 : nonNegativeInteger(counts.passed, 'passed');
  const failed = counts.failed === undefined ? derivedFailed : nonNegativeInteger(counts.failed, 'failed');
  const skipped = counts.skipped === undefined ? 0 : nonNegativeInteger(counts.skipped, 'skipped');
  const quarantined =
    counts.quarantined === undefined
      ? derivedQuarantined
      : nonNegativeInteger(counts.quarantined, 'quarantined');
  const computedTotal = passed + failed + skipped + quarantined;
  const total = counts.total === undefined ? computedTotal : nonNegativeInteger(counts.total, 'total');
  return { total, passed, failed, skipped, quarantined };
}

function statusFromCounts(counts, explicitStatus) {
  if (counts.failed > 0) return 'failed';
  if (explicitStatus === 'failed' || explicitStatus === 'skipped' || explicitStatus === 'passed') {
    if (explicitStatus === 'skipped' && counts.total === 0) return 'skipped';
    if (explicitStatus === 'failed') return 'failed';
  }
  if (counts.total > 0 && counts.skipped >= counts.total) return 'skipped';
  return 'passed';
}

function normalizeReports(value, fallbackPath) {
  const source =
    value === undefined || value === null ? [fallbackPath] : Array.isArray(value) ? value : [value];
  const reports = new Set();
  for (const item of source) {
    const reportPath = normalizeFilePath(item);
    if (reportPath) reports.add(reportPath);
  }
  return [...reports].sort(compareStrings);
}

function resolvePlatform(value, context) {
  return String(value || context.platform || 'unknown').trim() || 'unknown';
}

function resolveRunner(value, context) {
  return String(value || context.runner || 'local').trim() || 'local';
}

function normalizeFailure(raw, { suiteId, platform, label = 'failure' }) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`${label} must be an object`);
  }
  const testNameRaw = raw.testName ?? raw.test ?? raw.name ?? raw.flow ?? raw.title;
  const testName = truncate(String(testNameRaw ?? '').trim() || '(unnamed test)', MAX_MESSAGE_LENGTH);
  const file = normalizeFilePath(raw.file ?? raw.spec ?? raw.path ?? '');
  const rawMessage = raw.message ?? raw.error ?? raw.failureMessage ?? raw.errorMessage ?? '';
  const message = truncate(String(rawMessage).trim() || 'Test failed', MAX_MESSAGE_LENGTH);
  const rawStack =
    raw.stackExcerpt ??
    raw.stack ??
    (Array.isArray(raw.failureMessages)
      ? raw.failureMessages.join('\n\n')
      : raw.failureMessages) ??
    '';
  const stackExcerpt = truncate(String(rawStack).trim(), MAX_STACK_LENGTH);
  const errorType = inferErrorType({
    errorType: raw.errorType ?? raw.errorName ?? raw.type,
    message,
  });
  const failure = {
    testName,
    file,
    errorType,
    message,
    stackExcerpt,
    quarantined: Boolean(raw.quarantined),
  };
  if (
    raw.existingIssue !== undefined &&
    raw.existingIssue !== null &&
    String(raw.existingIssue).trim() !== ''
  ) {
    failure.existingIssue = String(raw.existingIssue).trim();
  }
  return failure;
}

function adaptGeneric(data, context) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('generic fragment must be a JSON object');
  }
  const suiteIdRaw = context.suiteId ?? data.suiteId;
  if (typeof suiteIdRaw !== 'string' || suiteIdRaw.trim() === '') {
    throw new Error(
      'generic fragment requires suiteId in the JSON object or in --fragment generic:<suiteId>:<path>',
    );
  }
  const suiteId = normalizeSuiteId(suiteIdRaw, 'suite');
  const platform = resolvePlatform(data.platform, context);
  const runner = resolveRunner(data.runner, context);
  const failuresRaw = data.failures ?? [];
  if (!Array.isArray(failuresRaw)) throw new Error('generic failures must be an array');
  const failures = failuresRaw.map((failure, index) =>
    normalizeFailure(failure, {
      suiteId,
      platform,
      label: `generic failures[${index}]`,
    }),
  );
  const counts = normalizeCounts(data.counts, failures);
  return [
    {
      id: suiteId,
      platform,
      runner,
      status: statusFromCounts(counts, data.status),
      counts,
      durationMs: normalizeDuration(data.durationMs),
      reports: normalizeReports(data.reports, context.fragmentPath),
      failures,
    },
  ];
}

function playwrightStatus(test) {
  const status = test?.status;
  if (status === 'expected' || status === 'flaky') return 'passed';
  if (status === 'unexpected') return 'failed';
  if (status === 'skipped') return 'skipped';
  const results = Array.isArray(test?.results) ? test.results : [];
  const last = results[results.length - 1];
  if (!last) return 'skipped';
  if (last.status === 'passed') return 'passed';
  if (last.status === 'skipped') return 'skipped';
  return 'failed';
}

function playwrightFailureResult(test) {
  const results = Array.isArray(test?.results) ? test.results : [];
  return (
    [...results]
      .reverse()
      .find((result) => ['failed', 'timedOut', 'interrupted'].includes(result?.status)) ??
    results[results.length - 1] ??
    null
  );
}

function adaptPlaywright(data, context) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('playwright fragment must be a JSON object');
  }
  const suiteIdRaw =
    context.suiteId ?? data.suiteId ?? data.metadata?.suiteId ?? data.config?.metadata?.suiteId;
  if (typeof suiteIdRaw !== 'string' || suiteIdRaw.trim() === '') {
    throw new Error(
      'playwright fragment requires suiteId in --fragment playwright:<suiteId>:<path> or in input metadata',
    );
  }
  const suiteId = normalizeSuiteId(suiteIdRaw, 'suite');
  const platform = resolvePlatform(data.platform ?? data.config?.metadata?.platform, context);
  const runner = resolveRunner(data.runner ?? data.config?.metadata?.runner, context);

  const failures = [];
  const counts = { total: 0, passed: 0, failed: 0, skipped: 0, quarantined: 0 };
  let fallbackDurationMs = 0;

  function visitSuite(suite, ancestors, inheritedFile) {
    if (!suite || typeof suite !== 'object') return;
    const file = normalizeFilePath(suite.file ?? inheritedFile ?? '');
    const title = typeof suite.title === 'string' ? suite.title.trim() : '';
    const titles = title ? [...ancestors, title] : ancestors;

    for (const spec of Array.isArray(suite.specs) ? suite.specs : []) {
      const specTitle = typeof spec?.title === 'string' ? spec.title.trim() : '';
      const testName =
        [...titles, specTitle].filter((part) => part !== '').join(' > ') || '(unnamed test)';
      const specFile = normalizeFilePath(spec?.file ?? file);
      for (const test of Array.isArray(spec?.tests) ? spec.tests : []) {
        const status = playwrightStatus(test);
        counts.total += 1;
        if (status === 'passed') counts.passed += 1;
        else if (status === 'skipped') counts.skipped += 1;
        else counts.failed += 1;

        const results = Array.isArray(test?.results) ? test.results : [];
        const lastResult = results[results.length - 1];
        if (typeof lastResult?.duration === 'number' && lastResult.duration >= 0) {
          fallbackDurationMs += lastResult.duration;
        }

        if (status !== 'failed') continue;
        const failingResult = playwrightFailureResult(test);
        const errors = Array.isArray(failingResult?.errors) ? failingResult.errors : [];
        const errorMessages = errors
          .map((error) => error?.message)
          .filter((message) => typeof message === 'string' && message.trim() !== '');
        const messageText =
          errorMessages.join('\n\n') ||
          `Playwright test ${failingResult?.status ?? 'failed'}`;
        const stackText =
          errors
            .map((error) => error?.stack ?? error?.value)
            .filter((stack) => typeof stack === 'string' && stack.trim() !== '')
            .join('\n\n') || '';
        failures.push({
          testName: truncate(testName, MAX_MESSAGE_LENGTH),
          file: specFile,
          errorType: inferErrorType({
            errorName: errors.find((error) => typeof error?.name === 'string')?.name,
            message: messageText,
          }),
          message: truncate(messageText, MAX_MESSAGE_LENGTH),
          stackExcerpt: truncate(stackText, MAX_STACK_LENGTH),
          quarantined: false,
        });
      }
    }

    for (const child of Array.isArray(suite.suites) ? suite.suites : []) {
      visitSuite(child, titles, file);
    }
  }

  for (const suite of Array.isArray(data.suites) ? data.suites : []) {
    visitSuite(suite, [], '');
  }

  const statsDuration =
    typeof data.stats?.duration === 'number' && Number.isFinite(data.stats.duration)
      ? Math.max(0, data.stats.duration)
      : null;
  return [
    {
      id: suiteId,
      platform,
      runner,
      status: statusFromCounts(counts),
      counts,
      durationMs: statsDuration ?? fallbackDurationMs,
      reports: normalizeReports(data.reports, context.fragmentPath),
      failures,
    },
  ];
}

function vitestAssertionStatus(status) {
  if (status === 'passed') return 'passed';
  if (status === 'failed') return 'failed';
  if (status === 'pending' || status === 'skipped' || status === 'todo' || status === 'disabled') {
    return 'skipped';
  }
  return 'passed';
}

function adaptVitest(data, context) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('vitest fragment must be a JSON object');
  }
  const suiteIdRaw = context.suiteId ?? data.suiteId ?? data.metadata?.suiteId;
  if (typeof suiteIdRaw !== 'string' || suiteIdRaw.trim() === '') {
    throw new Error(
      'vitest fragment requires suiteId in --fragment vitest:<suiteId>:<path> or in input metadata',
    );
  }
  const suiteId = normalizeSuiteId(suiteIdRaw, 'suite');
  const platform = resolvePlatform(data.platform ?? data.metadata?.platform, context);
  const runner = resolveRunner(data.runner ?? data.metadata?.runner, context);

  const failures = [];
  const counts = { total: 0, passed: 0, failed: 0, skipped: 0, quarantined: 0 };
  let durationMs = 0;
  const testResults = Array.isArray(data.testResults) ? data.testResults : null;

  if (testResults === null) {
    const skipped =
      nonNegativeInteger(data.numPendingTests ?? 0, 'numPendingTests') +
      nonNegativeInteger(data.numTodoTests ?? 0, 'numTodoTests');
    const fallbackCounts = normalizeCounts(
      {
        total: data.numTotalTests,
        passed: data.numPassedTests,
        failed: data.numFailedTests,
        skipped,
        quarantined: 0,
      },
      [],
    );
    Object.assign(counts, fallbackCounts);
  } else {
    for (const result of testResults) {
      if (!result || typeof result !== 'object') continue;
      const file = normalizeFilePath(result.name ?? result.file ?? '');
      const assertions = Array.isArray(result.assertionResults) ? result.assertionResults : [];
      let fileFailedFromAssertion = false;
      let assertionDurationMs = 0;

      for (const assertion of assertions) {
        if (!assertion || typeof assertion !== 'object') continue;
        const status = vitestAssertionStatus(assertion.status);
        counts.total += 1;
        if (status === 'passed') counts.passed += 1;
        else if (status === 'skipped') counts.skipped += 1;
        else {
          counts.failed += 1;
          fileFailedFromAssertion = true;
        }
        if (typeof assertion.duration === 'number' && assertion.duration >= 0) {
          assertionDurationMs += assertion.duration;
        }

        if (status !== 'failed') continue;
        const messages = Array.isArray(assertion.failureMessages)
          ? assertion.failureMessages.map((message) => String(message ?? '')).filter(Boolean)
          : assertion.failureMessages
            ? [String(assertion.failureMessages)]
            : [];
        const fullMessage = messages.join('\n\n').trim();
        const firstLine = (fullMessage.split(/\r?\n/)[0] ?? '').trim() || 'Vitest test failed';
        const testName =
          (typeof assertion.fullName === 'string' && assertion.fullName.trim()) ||
          [
            ...(Array.isArray(assertion.ancestorTitles) ? assertion.ancestorTitles : []),
            assertion.title ?? '',
          ]
            .filter((part) => typeof part === 'string' && part.trim() !== '')
            .join(' > ') ||
          '(unnamed test)';
        failures.push({
          testName: truncate(testName, MAX_MESSAGE_LENGTH),
          file,
          errorType: inferErrorType({
            errorType: assertion.errorType,
            message: firstLine,
          }),
          message: truncate(firstLine, MAX_MESSAGE_LENGTH),
          stackExcerpt: truncate(fullMessage, MAX_STACK_LENGTH),
          quarantined: false,
        });
      }

      if (result.status === 'failed' && !fileFailedFromAssertion) {
        const fullMessage = String(result.message ?? '').trim();
        const firstLine =
          (fullMessage.split(/\r?\n/)[0] ?? '').trim() ||
          `Vitest suite failed: ${file || '(unknown file)'}`;
        const testName = file
          ? `${basename(file.replaceAll('\\', '/'))} > suite error`
          : 'suite error';
        counts.total += 1;
        counts.failed += 1;
        failures.push({
          testName: truncate(testName, MAX_MESSAGE_LENGTH),
          file,
          errorType: inferErrorType({ message: firstLine }),
          message: truncate(firstLine, MAX_MESSAGE_LENGTH),
          stackExcerpt: truncate(fullMessage, MAX_STACK_LENGTH),
          quarantined: false,
        });
      }

      if (
        typeof result.startTime === 'number' &&
        typeof result.endTime === 'number' &&
        result.endTime >= result.startTime
      ) {
        durationMs += result.endTime - result.startTime;
      } else {
        durationMs += assertionDurationMs;
      }
    }
  }

  return [
    {
      id: suiteId,
      platform,
      runner,
      status: statusFromCounts(counts, data.success === false ? 'failed' : undefined),
      counts,
      durationMs,
      reports: normalizeReports(data.reports, context.fragmentPath),
      failures,
    },
  ];
}

function inferMobilePlatform(slotId) {
  const [platform] = String(slotId ?? '').split('-');
  return platform || 'mobile';
}

function buildMobileFlowIndex(data) {
  const index = new Map();
  const addEntry = (entry) => {
    if (!entry) return;
    if (typeof entry === 'string') {
      index.set(entry, { name: entry, slug: '', file: '' });
      return;
    }
    if (typeof entry !== 'object') return;
    const name = String(entry.name ?? entry.flow ?? entry.title ?? '').trim();
    const slug = String(entry.slug ?? '').trim();
    const file = normalizeFilePath(entry.file ?? entry.path ?? '');
    const record = { name, slug, file };
    if (name) index.set(name, record);
    if (slug) index.set(slug, record);
  };

  if (Array.isArray(data.flows)) {
    for (const entry of data.flows) addEntry(entry);
  } else if (data.flows && typeof data.flows === 'object') {
    for (const [key, value] of Object.entries(data.flows)) {
      if (typeof value === 'string') addEntry({ name: key, file: value });
      else if (value && typeof value === 'object') addEntry({ ...value, name: value.name ?? key });
    }
  }
  return index;
}

function adaptMobileFailures(data, context) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('mobile-failures fragment must be a JSON object');
  }
  if (!data.slots || typeof data.slots !== 'object' || Array.isArray(data.slots)) {
    throw new Error('mobile-failures fragment requires a slots object (Podverse failures.json)');
  }
  const flowIndex = buildMobileFlowIndex(data);
  const suites = [];

  for (const [slotId, slot] of Object.entries(data.slots)) {
    if (!slot || typeof slot !== 'object') continue;
    const platform = resolvePlatform(
      slot.platform ?? data.platform ?? inferMobilePlatform(slotId),
      context,
    );
    const suiteIdRaw = context.suiteId ?? slot.suiteId ?? data.suiteId ?? `mobile-${platform}`;
    const suiteId = normalizeSuiteId(suiteIdRaw, 'mobile');
    const runner = resolveRunner(slot.runner ?? data.runner, context);
    const failuresRaw = Array.isArray(slot.failed)
      ? slot.failed
      : Array.isArray(slot.failures)
        ? slot.failures
        : [];
    const failureReports = [];
    const failures = failuresRaw.map((failure, index) => {
      if (!failure || typeof failure !== 'object') {
        throw new Error(`mobile-failures ${slotId}.failed[${index}] must be an object`);
      }
      for (const key of ['html', 'rawCommands', 'screenshot']) {
        if (typeof failure[key] === 'string' && failure[key].trim() !== '') {
          failureReports.push(failure[key]);
        }
      }
      const flowName = String(
        failure.flow ?? failure.name ?? failure.testName ?? failure.title ?? '',
      ).trim();
      const flowSlug = String(failure.slug ?? '').trim();
      const meta = flowIndex.get(flowName) ?? flowIndex.get(flowSlug);
      const testName = flowName || meta?.name || flowSlug || meta?.slug || '(unnamed flow)';
      const file = normalizeFilePath(failure.file ?? meta?.file ?? '');
      const rawMessage = failure.error ?? failure.message ?? failure.failedStep?.errorMessage ?? '';
      const message = truncate(String(rawMessage).trim() || 'Mobile flow failed', MAX_MESSAGE_LENGTH);
      const stackRaw =
        failure.stackExcerpt ??
        failure.stack ??
        [
          failure.failedStep?.label,
          failure.failedStep?.status,
          failure.failedStep?.sequenceNumber !== undefined
            ? `step ${failure.failedStep.sequenceNumber}`
            : '',
        ]
          .filter((part) => part !== undefined && part !== null && String(part).trim() !== '')
          .join(' ');
      const normalized = normalizeFailure(
        {
          testName,
          file,
          errorType: failure.errorType,
          message,
          stackExcerpt: stackRaw,
          quarantined: failure.quarantined,
          existingIssue: failure.existingIssue,
        },
        { suiteId, platform, label: `mobile-failures ${slotId}.failed[${index}]` },
      );
      return normalized;
    });

    const counts = normalizeCounts(slot.counts, failures);
    const explicitStatus =
      slot.status ??
      (data.partial === true && counts.failed === 0 && counts.total === 0 ? 'failed' : undefined);
    const reportSource = slot.reports ?? data.reports;
    const reportList = [
      ...(Array.isArray(reportSource) ? reportSource : reportSource ? [reportSource] : []),
      ...failureReports,
    ];
    suites.push({
      id: suiteId,
      platform,
      runner,
      status: statusFromCounts(counts, explicitStatus),
      counts,
      durationMs: normalizeDuration(slot.durationMs ?? data.durationMs),
      reports: normalizeReports(
        reportList.length > 0 ? reportList : undefined,
        context.fragmentPath,
      ),
      failures,
    });
  }

  return suites;
}

export const ADAPTERS = {
  playwright: adaptPlaywright,
  vitest: adaptVitest,
  'mobile-failures': adaptMobileFailures,
  generic: adaptGeneric,
};

function sumCounts(left, right) {
  return {
    total: left.total + right.total,
    passed: left.passed + right.passed,
    failed: left.failed + right.failed,
    skipped: left.skipped + right.skipped,
    quarantined: left.quarantined + right.quarantined,
  };
}

function mergeStatuses(left, right) {
  if (left === 'failed' || right === 'failed') return 'failed';
  if (left === 'skipped' && right === 'skipped') return 'skipped';
  if (left === 'skipped' || right === 'skipped') {
    return right === 'passed' || left === 'passed' ? 'passed' : 'skipped';
  }
  return 'passed';
}

function mergeSuites(rawSuites) {
  const byId = new Map();
  for (const suite of rawSuites) {
    if (!suite || typeof suite.id !== 'string' || suite.id === '') {
      throw new Error('adapter returned a suite without an id');
    }
    const existing = byId.get(suite.id);
    if (!existing) {
      byId.set(suite.id, {
        ...suite,
        counts: { ...suite.counts },
        reports: [...new Set(suite.reports)].sort(compareStrings),
        failures: [...suite.failures],
      });
      continue;
    }
    if (existing.platform !== suite.platform) {
      throw new Error(
        `Suite id "${suite.id}" has conflicting platforms: ${existing.platform} and ${suite.platform}`,
      );
    }
    if (existing.runner !== suite.runner) {
      throw new Error(
        `Suite id "${suite.id}" has conflicting runners: ${existing.runner} and ${suite.runner}`,
      );
    }
    existing.counts = sumCounts(existing.counts, suite.counts);
    existing.durationMs += suite.durationMs;
    existing.reports = [...new Set([...existing.reports, ...suite.reports])].sort(compareStrings);
    existing.failures.push(...suite.failures);
    existing.status = mergeStatuses(existing.status, suite.status);
  }
  return [...byId.values()].sort((left, right) => compareStrings(left.id, right.id));
}

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function toUtcDateString(value = new Date()) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    if (!isValidIsoDate(value)) throw new Error(`Invalid date: ${value}`);
    return value;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date: ${value}`);
  return date.toISOString().slice(0, 10);
}

function daysBetween(fromDate, toDate) {
  const from = Date.parse(`${fromDate}T00:00:00.000Z`);
  const to = Date.parse(`${toDate}T00:00:00.000Z`);
  return Math.round((to - from) / 86_400_000);
}

function quarantineEvent(kind, entry, message) {
  return {
    kind,
    suite: entry?.suite === undefined || entry?.suite === null ? '' : String(entry.suite),
    test: entry?.test === undefined || entry?.test === null ? '' : String(entry.test),
    issue: entry?.issue === undefined || entry?.issue === null ? '' : String(entry.issue),
    expires: entry?.expires === undefined || entry?.expires === null ? '' : String(entry.expires),
    message,
  };
}

function quarantineKey(value) {
  return String(value ?? '')
    .replaceAll('\\', '/')
    .replace(/\s+/g, ' ')
    .trim();
}

function quarantineEntryMatchesFailure(entry, failure) {
  if (entry.suite !== failure.suiteId) return false;
  const target = quarantineKey(entry.test);
  if (!target) return false;
  const testName = quarantineKey(failure.testName);
  const file = quarantineKey(failure.file);
  return (
    testName === target ||
    testName.endsWith(` > ${target}`) ||
    file === target ||
    file.endsWith(`/${target}`)
  );
}

function deriveSuiteStatus(counts, originalStatus, movedToQuarantine) {
  if (counts.failed > 0) return 'failed';
  if (counts.total > 0 && counts.skipped >= counts.total) return 'skipped';
  if (counts.total === 0 && originalStatus === 'skipped') return 'skipped';
  if (originalStatus === 'failed' && movedToQuarantine === 0) return 'failed';
  return 'passed';
}

export function applyQuarantine(
  suites,
  entries = [],
  { manifestPath = null, now = new Date(), warnDays = DEFAULT_WARN_DAYS } = {},
) {
  const today = toUtcDateString(now);
  const warnings = [];
  const errors = [];
  const active = [];

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(
        quarantineEvent('invalid', {}, `Quarantine entry ${index + 1} is not an object.`),
      );
      continue;
    }
    const suite = typeof entry.suite === 'string' ? entry.suite.trim() : '';
    const test = typeof entry.test === 'string' ? entry.test.trim() : '';
    const issue = typeof entry.issue === 'string' ? entry.issue.trim() : '';
    const expires = typeof entry.expires === 'string' ? entry.expires.trim() : '';
    const normalized = { suite, test, issue, expires };
    let valid = true;

    if (!suite || !test) {
      errors.push(
        quarantineEvent(
          'invalid',
          normalized,
          `Quarantine entry ${index + 1} needs a non-empty suite and test.`,
        ),
      );
      valid = false;
    }
    if (!issue) {
      errors.push(
        quarantineEvent(
          'missing-issue',
          normalized,
          `Quarantine entry for ${suite || '?'}/${test || '?'} is missing a linked issue.`,
        ),
      );
      valid = false;
    }
    if (!isValidIsoDate(expires)) {
      errors.push(
        quarantineEvent(
          'invalid',
          normalized,
          `Quarantine entry for ${suite || '?'}/${test || '?'} has an invalid expires date (${expires || 'missing'}).`,
        ),
      );
      valid = false;
    } else if (expires < today) {
      errors.push(
        quarantineEvent(
          'expired',
          normalized,
          `Quarantine entry for ${suite || '?'}/${test || '?'} expired on ${expires} (issue ${issue || 'missing'}). Renew it with a linked issue.`,
        ),
      );
      valid = false;
    } else {
      const days = daysBetween(today, expires);
      if (days <= warnDays) {
        warnings.push(
          quarantineEvent(
            'expiring',
            normalized,
            `Quarantine entry for ${suite || '?'}/${test || '?'} expires on ${expires} (${days === 0 ? 'today' : `${days} day(s)`}; issue ${issue || 'missing'}).`,
          ),
        );
      }
    }

    if (valid) active.push({ suite, test, issue, expires });
  }

  for (const suite of suites) {
    let moved = 0;
    for (const failure of suite.failures) {
      if (failure.quarantined) continue;
      const match = active.find((entry) =>
        quarantineEntryMatchesFailure(entry, { ...failure, suiteId: suite.id }),
      );
      if (match) {
        failure.quarantined = true;
        moved += 1;
      }
    }
    if (moved > 0) {
      for (let index = 0; index < moved; index += 1) {
        if (suite.counts.failed > 0) suite.counts.failed -= 1;
        suite.counts.quarantined += 1;
      }
    }
    suite.status = deriveSuiteStatus(suite.counts, suite.status, moved);
  }

  const quarantine = {
    manifest: manifestPath ? normalizeFilePath(manifestPath) : null,
    entries: entries.length,
    warnings,
    errors,
  };
  return { suites, quarantine };
}

function compareFailures(left, right) {
  const fields = ['suiteId', 'platform', 'file', 'testName', 'errorType', 'fingerprint'];
  for (const field of fields) {
    const order = compareStrings(String(left[field] ?? ''), String(right[field] ?? ''));
    if (order !== 0) return order;
  }
  return compareStrings(left.message, right.message);
}

function parseFragmentSpec(spec) {
  const firstColon = String(spec).indexOf(':');
  if (firstColon <= 0) {
    throw new Error(`Fragment must be <adapter>:<path> or <adapter>:<suiteId>:<path>: ${spec}`);
  }
  const adapter = spec.slice(0, firstColon).trim();
  const remainder = spec.slice(firstColon + 1);
  const secondColon = remainder.indexOf(':');
  let suiteId = null;
  let filePath = remainder;
  if (secondColon !== -1) {
    suiteId = remainder.slice(0, secondColon).trim() || null;
    filePath = remainder.slice(secondColon + 1);
  }
  if (!Object.hasOwn(ADAPTERS, adapter)) {
    throw new Error(
      `Unknown fragment adapter "${adapter}". Use one of: ${ADAPTER_NAMES.join(', ')}`,
    );
  }
  if (!filePath) throw new Error(`Fragment is missing a file path: ${spec}`);
  return { adapter, suiteId, filePath };
}

function parseQuarantineManifest(path) {
  let data;
  try {
    data = JSON.parse(readFileSync(resolve(path), 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read quarantine manifest ${path}: ${error.message}`);
  }
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object' && Array.isArray(data.entries)) return data.entries;
  throw new Error(`Quarantine manifest must be a JSON array of entries: ${path}`);
}

function readFragmentData(fragment) {
  if (fragment.data !== undefined) return fragment.data;
  let text;
  try {
    text = readFileSync(resolve(fragment.path), 'utf8');
  } catch (error) {
    throw new Error(`Cannot read ${fragment.adapter} fragment ${fragment.path}: ${error.message}`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`Cannot parse ${fragment.adapter} fragment ${fragment.path}: ${error.message}`);
  }
}

export function normalizeRun({
  fragments,
  meta,
  quarantineEntries = [],
  quarantineManifestPath = null,
  quarantineNow = new Date(),
  warnDays = DEFAULT_WARN_DAYS,
}) {
  if (!Array.isArray(fragments) || fragments.length === 0) {
    throw new Error('At least one --fragment input is required');
  }
  const rawSuites = [];
  for (const fragment of fragments) {
    const adapter = ADAPTERS[fragment.adapter];
    if (!adapter) throw new Error(`Unknown fragment adapter "${fragment.adapter}"`);
    const data = readFragmentData(fragment);
    const suites = adapter(data, {
      suiteId: fragment.suiteId ?? null,
      platform: meta.platform,
      runner: meta.runner,
      fragmentPath: fragment.path,
    });
    rawSuites.push(...suites);
  }

  const mergedSuites = mergeSuites(rawSuites);
  const { suites, quarantine } = applyQuarantine(mergedSuites, quarantineEntries, {
    manifestPath: quarantineManifestPath,
    now: quarantineNow,
    warnDays,
  });

  const failures = [];
  for (const suite of suites) {
    for (const failure of suite.failures) {
      const redacted = {
        suiteId: suite.id,
        platform: suite.platform,
        testName: redactText(failure.testName),
        file: redactText(failure.file),
        errorType: failure.errorType,
        message: redactText(failure.message),
        stackExcerpt: redactText(failure.stackExcerpt),
        quarantined: Boolean(failure.quarantined),
      };
      if (failure.existingIssue) redacted.existingIssue = redactText(failure.existingIssue);
      const fingerprint = computeFingerprint(redacted);
      failures.push({ fingerprint, ...redacted });
    }
  }
  failures.sort(compareFailures);

  const suiteOutput = suites
    .map((suite) => ({
      id: suite.id,
      platform: suite.platform,
      runner: suite.runner,
      status: suite.status,
      counts: { ...suite.counts },
      durationMs: suite.durationMs,
      reports: [...new Set(suite.reports)].sort(compareStrings),
    }))
    .sort((left, right) => compareStrings(left.id, right.id));

  const quarantineOutput = redactValue(quarantine);
  const status =
    quarantineOutput.errors.length > 0 || suiteOutput.some((suite) => suite.status === 'failed')
      ? 'failed'
      : suiteOutput.length > 0 && suiteOutput.every((suite) => suite.status === 'skipped')
        ? 'skipped'
        : 'passed';

  return {
    schemaVersion: 1,
    repo: redactText(meta.repo),
    ref: redactText(meta.ref),
    sha: redactText(meta.sha),
    workflow: redactText(meta.workflow),
    runId: redactText(meta.runId),
    runUrl: redactText(meta.runUrl),
    tier: meta.tier,
    branch: redactText(meta.branch),
    startedAt: meta.startedAt,
    finishedAt: meta.finishedAt,
    status,
    suites: suiteOutput,
    failures,
    quarantine: quarantineOutput,
  };
}

function normalizeIsoTimestamp(value, label, fallback) {
  const raw = value === undefined || value === null || value === '' ? fallback : value;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`${label} must be an ISO date-time (got: ${raw})`);
  }
  return date.toISOString();
}

function defaultRunUrl(env, repo, runId) {
  if (!env.GITHUB_SERVER_URL || !repo || repo === 'unknown' || !runId || runId === 'local') {
    return '';
  }
  return `${env.GITHUB_SERVER_URL.replace(/\/+$/, '')}/${repo}/actions/runs/${runId}`;
}

function parseArgs(argv) {
  const opts = {
    fragments: [],
    quarantine: null,
    out: 'test-run-summary.json',
    repo: null,
    ref: null,
    sha: null,
    workflow: null,
    runId: null,
    runUrl: null,
    branch: null,
    tier: null,
    startedAt: null,
    finishedAt: null,
    platform: 'unknown',
    runner: 'local',
    now: null,
    warnDays: DEFAULT_WARN_DAYS,
    help: false,
  };
  const valueOptions = new Map([
    ['--fragment', 'fragment'],
    ['--quarantine', 'quarantine'],
    ['--out', 'out'],
    ['--repo', 'repo'],
    ['--ref', 'ref'],
    ['--sha', 'sha'],
    ['--workflow', 'workflow'],
    ['--run-id', 'runId'],
    ['--run-url', 'runUrl'],
    ['--branch', 'branch'],
    ['--tier', 'tier'],
    ['--started-at', 'startedAt'],
    ['--finished-at', 'finishedAt'],
    ['--platform', 'platform'],
    ['--runner', 'runner'],
    ['--now', 'now'],
    ['--warn-days', 'warnDays'],
  ]);

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
      continue;
    }
    const key = valueOptions.get(arg);
    if (!key) throw new Error(`Unknown argument: ${arg}`);
    const value = argv[index + 1];
    if (value === undefined) throw new Error(`Missing value for ${arg}`);
    index += 1;
    if (key === 'fragment') opts.fragments.push(value);
    else opts[key] = value;
  }

  opts.warnDays = Number(opts.warnDays);
  if (!Number.isInteger(opts.warnDays) || opts.warnDays < 0) {
    throw new Error('--warn-days must be a non-negative integer');
  }
  return opts;
}

const USAGE = `Usage: node normalize.mjs --tier <smoke|full|unit> --fragment <spec> [options]

Fragment specs:
  <adapter>:<path>              adapter infers suiteId from input (generic/mobile-failures)
  <adapter>:<suiteId>:<path>    adapter uses suiteId (required for playwright/vitest unless embedded)

Adapters: ${ADAPTER_NAMES.join(', ')}

Options:
  --fragment <spec>            Repeatable fragment input
  --quarantine <path>          Repo quarantine manifest (JSON array)
  --out <path>                 Output path, or - for stdout (default: test-run-summary.json)
  --tier <smoke|full|unit>     Required test tier
  --repo --ref --sha --workflow --run-id --run-url --branch
  --started-at --finished-at   ISO timestamps (default: --now or current time)
  --platform <value>           Base platform for adapters (default: unknown)
  --runner <value>             Base runner for adapters (default: local)
  --now <iso>                  Clock for quarantine expiry checks and default timestamps
  --warn-days <n>              Quarantine expiry warning window (default: ${DEFAULT_WARN_DAYS})`;

export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(USAGE);
    return;
  }
  if (!opts.fragments.length) throw new Error('At least one --fragment is required');
  if (!opts.tier || !VALID_TIERS.has(opts.tier)) {
    throw new Error('--tier is required and must be smoke, full, or unit');
  }

  const nowIso = normalizeIsoTimestamp(opts.now, '--now', new Date().toISOString());
  const env = process.env;
  const repo = opts.repo ?? env.GITHUB_REPOSITORY ?? 'unknown';
  const ref = opts.ref ?? env.GITHUB_REF ?? env.GITHUB_HEAD_REF ?? 'unknown';
  const sha = opts.sha ?? env.GITHUB_SHA ?? 'unknown';
  const workflow = opts.workflow ?? env.GITHUB_WORKFLOW ?? 'unknown';
  const runId = opts.runId ?? env.GITHUB_RUN_ID ?? 'local';
  const runUrl = opts.runUrl ?? defaultRunUrl(env, repo, runId);
  const branch =
    opts.branch ??
    (ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : ref || 'unknown');

  const fragments = opts.fragments.map((spec) => {
    const { adapter, suiteId, filePath } = parseFragmentSpec(spec);
    return { adapter, suiteId, path: filePath };
  });
  const quarantineEntries = opts.quarantine ? parseQuarantineManifest(opts.quarantine) : [];

  const summary = normalizeRun({
    fragments,
    meta: {
      repo,
      ref,
      sha,
      workflow,
      runId,
      runUrl,
      tier: opts.tier,
      branch,
      platform: opts.platform,
      runner: opts.runner,
      startedAt: normalizeIsoTimestamp(opts.startedAt, '--started-at', nowIso),
      finishedAt: normalizeIsoTimestamp(opts.finishedAt, '--finished-at', nowIso),
    },
    quarantineEntries,
    quarantineManifestPath: opts.quarantine,
    quarantineNow: nowIso,
    warnDays: opts.warnDays,
  });

  const serialized = `${JSON.stringify(summary, null, 2)}\n`;
  if (opts.out === '-') {
    process.stdout.write(serialized);
  } else {
    const outPath = resolve(opts.out);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, serialized, 'utf8');
  }
}

const isMain =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    main();
  } catch (error) {
    console.error(`test-report normalize: ${error.message}`);
    process.exitCode = 1;
  }
}
