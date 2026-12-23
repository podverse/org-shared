#!/usr/bin/env node
// Render concise Markdown from one test-run-summary.json. Prints to stdout by default
// or appends to the GitHub Actions job summary with --github-step-summary.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { redactText } from './redact.mjs';

const SHORT_MESSAGE_LENGTH = 280;
const SHORT_TEST_LENGTH = 180;

function collapse(value) {
  return redactText(String(value ?? ''))
    .replace(/\s+/g, ' ')
    .trim();
}

function shortText(value, maxLength) {
  const text = collapse(value);
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}

function code(value, maxLength = 200) {
  const text = shortText(value, maxLength);
  if (text === '') return '`(none)`';
  return `\`${text.replaceAll('`', "'")}\``;
}

function cell(value, maxLength = 200) {
  const text = shortText(value, maxLength);
  return text === '' ? '`(none)`' : text.replaceAll('|', '\\|');
}

function formatDuration(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return 'n/a';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  const remaining = Math.round(seconds - minutes * 60);
  return `${minutes}m ${remaining}s`;
}

function runDurationMs(summary) {
  const started = Date.parse(summary?.startedAt);
  const finished = Date.parse(summary?.finishedAt);
  if (Number.isFinite(started) && Number.isFinite(finished) && finished >= started) {
    return finished - started;
  }
  const suites = Array.isArray(summary?.suites) ? summary.suites : [];
  if (suites.length === 0) return null;
  return suites.reduce((total, suite) => total + (Number(suite?.durationMs) || 0), 0);
}

function totalCounts(suites) {
  const totals = { total: 0, passed: 0, failed: 0, skipped: 0, quarantined: 0 };
  for (const suite of suites) {
    for (const key of Object.keys(totals)) {
      totals[key] += Number.isInteger(suite?.counts?.[key]) ? suite.counts[key] : 0;
    }
  }
  return totals;
}

function renderRunLink(summary) {
  const runUrl = collapse(summary?.runUrl);
  const runId = collapse(summary?.runId) || 'run';
  const workflow = shortText(summary?.workflow, 120);
  if (runUrl === '') {
    return `${code(workflow || 'unknown')} · ${code(runId)}`;
  }
  const safeUrl = runUrl.replaceAll('>', '%3E');
  if (!/^https?:\/\//i.test(safeUrl)) return `${code(workflow || 'unknown')} · ${code(runId)}`;
  return `${code(workflow || 'unknown')} · [${code(runId)}](<${safeUrl}>)`;
}

function renderSuiteRow(suite) {
  const counts = suite?.counts ?? {};
  const reports = Array.isArray(suite?.reports) ? suite.reports : [];
  const reportText = reports.length > 0 ? reports.map((report) => code(report, 120)).join(', ') : '`(none)`';
  return `| ${cell(suite?.id, 80)} | ${cell(suite?.platform, 60)} | ${cell(suite?.runner, 60)} | ${cell(suite?.status, 40)} | ${counts.total ?? 0} | ${counts.passed ?? 0} | ${counts.failed ?? 0} | ${counts.skipped ?? 0} | ${counts.quarantined ?? 0} | ${formatDuration(suite?.durationMs)} | ${reportText} |`;
}

function renderFailures(failures, reportsBySuite) {
  if (!Array.isArray(failures) || failures.length === 0) {
    return '## Failures\n\n_No failures reported._\n';
  }
  const lines = ['## Failures', ''];
  for (const failure of failures) {
    const suiteId = collapse(failure?.suiteId) || 'unknown';
    const reports = reportsBySuite.get(suiteId) ?? [];
    const reportText =
      reports.length > 0 ? reports.map((report) => code(report, 120)).join(', ') : '`(none)`';
    const testName = shortText(failure?.testName, SHORT_TEST_LENGTH) || '(unnamed test)';
    const file = failure?.file ? code(failure.file, 180) : '`(no file)`';
    lines.push(
      `- ${code(failure?.fingerprint, 160)} · suite ${code(suiteId, 80)} · platform ${code(failure?.platform, 60)}`,
      `  - Test: ${code(testName, SHORT_TEST_LENGTH)} in ${file}`,
      `  - Error: ${code(failure?.errorType, 60)} — ${code(shortText(failure?.message, SHORT_MESSAGE_LENGTH), SHORT_MESSAGE_LENGTH)}`,
      `  - Quarantined: ${failure?.quarantined ? 'yes' : 'no'}`,
    );
    if (failure?.existingIssue) {
      lines.push(`  - Existing issue: ${code(failure.existingIssue, 80)}`);
    }
    lines.push(`  - Artifacts: ${reportText}`);
  }
  lines.push('');
  return lines.join('\n');
}

function renderQuarantineEvents(title, events) {
  if (!Array.isArray(events) || events.length === 0) return '';
  const lines = [`### ${title}`, ''];
  for (const event of events) {
    lines.push(
      `- ${code(event?.kind || 'event', 40)} · ${code(event?.suite || '?', 60)} / ${code(event?.test || '?', 120)} · issue ${code(event?.issue || '(missing)', 60)} · expires ${code(event?.expires || '(missing)', 40)} — ${shortText(event?.message, SHORT_MESSAGE_LENGTH)}`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

export function renderSummary(summary) {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
    throw new Error('Summary must be a JSON object');
  }
  const suites = Array.isArray(summary.suites) ? summary.suites : [];
  const failures = Array.isArray(summary.failures) ? summary.failures : [];
  const counts = totalCounts(suites);
  const reportsBySuite = new Map(
    suites.map((suite) => [
      String(suite?.id ?? ''),
      Array.isArray(suite?.reports) ? suite.reports : [],
    ]),
  );

  const sections = [];
  sections.push(
    [
      `# Test run summary — ${shortText(summary.repo, 80) || 'unknown repo'} (${shortText(summary.tier, 20) || 'unknown tier'})`,
      '',
      `- **Status:** **${shortText(summary.status, 20) || 'unknown'}**`,
      `- **Tier:** ${code(summary.tier || 'unknown', 20)}`,
      `- **Branch / commit:** ${code(summary.branch || 'unknown', 120)} @ ${code(summary.sha || 'unknown', 80)}`,
      `- **Workflow / run:** ${renderRunLink(summary)}`,
      `- **Duration:** ${formatDuration(runDurationMs(summary))}`,
      `- **Counts:** ${counts.total} total · ${counts.passed} passed · ${counts.failed} failed · ${counts.skipped} skipped · ${counts.quarantined} quarantined`,
    ].join('\n'),
  );

  const suiteLines = [
    '## Suites',
    '',
    '| Suite | Platform | Runner | Status | Total | Passed | Failed | Skipped | Quarantined | Duration | Reports |',
    '| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  if (suites.length === 0) {
    suiteLines.push('| `(none)` |  |  |  | 0 | 0 | 0 | 0 | 0 | n/a | `(none)` |');
  } else {
    for (const suite of suites) suiteLines.push(renderSuiteRow(suite));
  }
  suiteLines.push('');
  sections.push(suiteLines.join('\n'));

  sections.push(renderFailures(failures, reportsBySuite));

  const warnings = renderQuarantineEvents('Warnings', summary.quarantine?.warnings);
  const errors = renderQuarantineEvents('Errors', summary.quarantine?.errors);
  if (warnings || errors) {
    const quarantineLines = ['## Quarantine'];
    if (warnings) quarantineLines.push(warnings.trim());
    if (errors) quarantineLines.push(errors.trim());
    sections.push(quarantineLines.join('\n\n'));
  }

  return `${sections
    .map((section) => section.trim())
    .filter(Boolean)
    .join('\n\n')}\n`;
}

function parseArgs(argv) {
  const opts = {
    summary: 'test-run-summary.json',
    out: null,
    githubStepSummary: false,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--summary') opts.summary = argv[++index];
    else if (arg === '--out') opts.out = argv[++index];
    else if (arg === '--github-step-summary') opts.githubStepSummary = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (opts.summary === undefined) throw new Error('Missing value for --summary');
  if (opts.out === undefined) throw new Error('Missing value for --out');
  return opts;
}

export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(`Usage: node summary.mjs [--summary <file|->] [--out <file>] [--github-step-summary]

Reads test-run-summary.json (or another summary path) and renders concise Markdown.
Writes to stdout by default, --out writes a Markdown file, and --github-step-summary
appends to the path in $GITHUB_STEP_SUMMARY.`);
    return;
  }

  const input =
    opts.summary === '-'
      ? readFileSync(0, 'utf8')
      : readFileSync(resolve(opts.summary), 'utf8');
  let summary;
  try {
    summary = JSON.parse(input);
  } catch (error) {
    throw new Error(`Cannot parse summary JSON: ${error.message}`);
  }
  const markdown = renderSummary(summary);

  if (!opts.out && !opts.githubStepSummary) {
    process.stdout.write(markdown);
  }
  if (opts.out) {
    const outPath = resolve(opts.out);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, markdown, 'utf8');
  }
  if (opts.githubStepSummary) {
    const summaryPath = process.env.GITHUB_STEP_SUMMARY;
    if (!summaryPath) {
      throw new Error('--github-step-summary requires $GITHUB_STEP_SUMMARY to be set');
    }
    const abs = resolve(summaryPath);
    const existing = existsSync(abs) ? readFileSync(abs, 'utf8') : '';
    const prefix = existing === '' ? '' : existing.endsWith('\n') ? '\n' : '\n\n';
    mkdirSync(dirname(abs), { recursive: true });
    appendFileSync(abs, `${prefix}${markdown}`, 'utf8');
  }
}

const isMain =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    main();
  } catch (error) {
    console.error(`test-report summary: ${error.message}`);
    process.exitCode = 1;
  }
}
