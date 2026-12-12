#!/usr/bin/env node
// Per-task aggregates for one benchmark label, as Markdown. With --csv, also joins the Cursor
// usage export to the runs by time window and model, and compares it with the SDK numbers.
//
//   node report.mjs --label baseline [--csv ../../.artifacts/agent-efficiency/cursor-usage/baseline.csv]

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { joinRuns, usageRows } from './lib/usage-csv.mjs';
import { BENCH_DIR, ORG_SHARED_ROOT } from './lib/workspace.mjs';

const MODELS = JSON.parse(readFileSync(path.join(BENCH_DIR, 'models.json'), 'utf8'));

function parseArgs(argv) {
  const args = { label: 'baseline' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--label') args.label = argv[++i];
    else if (argv[i] === '--csv') args.csv = argv[++i];
  }
  return args;
}

const median = (xs) => {
  const s = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  if (s.length === 0) return null;
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const range = (xs, fmt) => {
  const s = xs.filter((x) => typeof x === 'number');
  if (s.length === 0) return '—';
  const lo = Math.min(...s);
  const hi = Math.max(...s);
  return fmt(lo) === fmt(hi) ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`;
};
const k = (n) => `${Math.round(n / 1000)}k`;
const usd = (cents) => `$${(cents / 100).toFixed(2)}`;
const secs = (ms) => `${Math.round(ms / 1000)}s`;

function aggregate(records) {
  const groups = new Map();
  for (const r of records) {
    const key = `${r.task}|${r.harness}|${r.model}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, rs]) => {
      const [task, harness, model] = key.split('|');
      return {
        task,
        slug: rs[0].taskSlug,
        harness,
        model,
        runs: rs.length,
        passed: rs.filter((r) => r.pass).length,
        tokens: rs.map((r) => r.usage?.totalTokens),
        input: rs.map((r) => (r.usage ? r.usage.inputTokens + (r.usage.cacheReadTokens ?? 0) + (r.usage.cacheWriteTokens ?? 0) : undefined)),
        output: rs.map((r) => r.usage?.outputTokens),
        cost: rs.map((r) => r.costCents),
        duration: rs.map((r) => r.durationMs),
        tools: rs.map((r) => r.toolCalls),
        conventions: rs.map((r) => (r.conventionsTotal ? r.conventionsPassed / r.conventionsTotal : undefined)),
        violations: rs.filter((r) => r.checks.some((c) => c.kind === 'policy' && !c.pass)).length,
      };
    });
}

function markdown(groups) {
  const lines = [
    '| Task | Harness | Model | Pass | Tokens (range) | Output | Cost (range) | Time (median) | Tool calls | Conventions | Policy violations |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const g of groups) {
    const conv = median(g.conventions);
    lines.push(
      `| ${g.task} ${g.slug} | ${g.harness} | ${g.model} | ${g.passed}/${g.runs} | ${range(g.tokens, k)} | ${range(g.output, k)} | ${range(g.cost, usd)} | ${median(g.duration) === null ? '—' : secs(median(g.duration))} | ${range(g.tools, String)} | ${conv === null ? '—' : `${Math.round(conv * 100)}%`} | ${g.violations} |`,
    );
  }
  return lines.join('\n');
}

function totals(records) {
  const by = new Map();
  for (const r of records) {
    const key = `${r.harness} ${r.model}`;
    const t = by.get(key) ?? { runs: 0, passed: 0, tokens: 0, cents: 0, ms: 0 };
    t.runs += 1;
    t.passed += r.pass ? 1 : 0;
    t.tokens += r.usage?.totalTokens ?? 0;
    t.cents += r.costCents ?? 0;
    t.ms += r.durationMs ?? 0;
    by.set(key, t);
  }
  const lines = ['| Harness and model | Runs | Passed | Total tokens | Total cost | Total time |', '| --- | ---: | ---: | ---: | ---: | ---: |'];
  for (const [key, t] of by) lines.push(`| ${key} | ${t.runs} | ${t.passed} | ${k(t.tokens)} | ${usd(t.cents)} | ${Math.round(t.ms / 60000)} min |`);
  return lines.join('\n');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const dir = path.join(ORG_SHARED_ROOT, '.artifacts/agent-efficiency/bench', args.label);
  const records = readFileSync(path.join(dir, 'runs.jsonl'), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  const starts = records.map((r) => r.startedAt).filter(Boolean).sort();
  const ends = records.map((r) => r.endedAt).filter(Boolean).sort();
  console.log(`Label ${args.label}: ${records.length} runs, ${starts[0]} to ${ends.at(-1)}\n`);
  console.log(markdown(aggregate(records)));
  console.log(`\n${totals(records)}`);

  if (!args.csv) return;
  const cursorRuns = records
    .filter((r) => r.harness.startsWith('cursor'))
    .map((r) => ({ ...r, modelId: MODELS[r.model]?.cursor?.id ?? r.model }));
  const { matched, stray, spanStart, spanEnd } = joinRuns(cursorRuns, usageRows(readFileSync(args.csv, 'utf8')));
  const perTask = new Map();
  for (const r of cursorRuns) {
    const m = matched.get(r.runId);
    if (!m) continue;
    const key = `${r.task} ${r.taskSlug} | ${r.model}`;
    const t = perTask.get(key) ?? { runs: 0, csvRows: 0, csvTokens: 0, csvUsd: 0, sdkTokens: 0, sdkCents: 0 };
    t.runs += 1;
    t.csvRows += m.rows;
    t.csvTokens += m.tokens;
    t.csvUsd += m.costUsd;
    t.sdkTokens += r.usage?.totalTokens ?? 0;
    t.sdkCents += r.costCents ?? 0;
    perTask.set(key, t);
  }
  const lines = [
    `\nCursor CSV joined over ${spanStart} to ${spanEnd}.`,
    '',
    '| Task and model | Runs | CSV rows | CSV tokens | CSV cost | SDK tokens | SDK cost |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const [key, t] of perTask) {
    lines.push(`| ${key} | ${t.runs} | ${t.csvRows} | ${k(t.csvTokens)} | $${t.csvUsd.toFixed(2)} | ${k(t.sdkTokens)} | ${usd(t.sdkCents)} |`);
  }
  lines.push('', `Rows in that span that match no run (other Cursor use): ${stray.rows}, ${k(stray.tokens)} tokens, $${stray.costUsd.toFixed(2)}.`);
  console.log(lines.join('\n'));
  writeFileSync(
    path.join(dir, 'csv-join.json'),
    `${JSON.stringify({ spanStart, spanEnd, stray, perRun: Object.fromEntries(matched) }, null, 2)}\n`,
  );
}

main();
