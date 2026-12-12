#!/usr/bin/env node
// Runs the fixed benchmark tasks in throwaway workspaces and appends one record per run to
// .artifacts/agent-efficiency/bench/<label>/runs.jsonl. See README.md.

import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { forbiddenCommands, observations, policyChecks, readOnlyCheck, readText } from './lib/checks.mjs';
import { openCodeGuidanceCandidates } from './lib/run-opencode.mjs';
import {
  agentEnv,
  BENCH_DIR,
  commitFixture,
  git,
  newRunRoot,
  ORG_SHARED_ROOT,
  prepareRepo,
  resolveRefs,
  withEnv,
  workspaceSources,
} from './lib/workspace.mjs';
import { selectTasks } from './tasks/index.mjs';

const OUT_ROOT = path.join(ORG_SHARED_ROOT, '.artifacts/agent-efficiency/bench');
const MODELS = JSON.parse(readFileSync(path.join(BENCH_DIR, 'models.json'), 'utf8'));

function parseArgs(argv) {
  const args = { flags: new Set(), refs: {}, harness: 'cursor', label: 'scratch', timeoutMin: 15, maxToolCalls: 40 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--harness') args.harness = next();
    else if (a === '--models') args.models = next();
    else if (a === '--tasks') args.tasks = next();
    else if (a === '--repeat') args.repeat = Number(next());
    else if (a === '--label') args.label = next();
    else if (a === '--timeout-min') args.timeoutMin = Number(next());
    else if (a === '--max-tool-calls') args.maxToolCalls = Number(next());
    else if (a === '--ref') {
      const [repo, ref] = next().split('=');
      args.refs[repo] = ref;
    } else if (a.startsWith('--')) args.flags.add(a.slice(2));
    else throw new Error(`Unexpected argument: ${a}`);
  }
  if (!['cursor', 'opencode'].includes(args.harness)) throw new Error('--harness is cursor or opencode');
  return args;
}

function selectModels(list) {
  const keys = list
    ? list.split(',').map((s) => s.trim())
    : Object.keys(MODELS).filter((k) => !MODELS[k].optIn);
  for (const k of keys) if (!MODELS[k]) throw new Error(`Unknown model "${k}". See models.json.`);
  return keys;
}

const repoNamesFor = (task) => (task.repos === 'workspace' ? Object.keys(workspaceSources()) : task.repos);

/** Builds the workspace, runs setup, and commits the fixture in every repo. */
function prepare(task, pinned, runId, model) {
  const root = newRunRoot(runId);
  const repos = {};
  for (const name of repoNamesFor(task)) repos[name] = prepareRepo(root, name, pinned[name], task.branch);
  const dir = repos[task.primary].dir;
  task.setup({ dir, repos, model });
  for (const repo of Object.values(repos)) {
    commitFixture(repo.dir);
    repo.fixtureSha = git(['rev-parse', 'HEAD'], repo.dir);
  }
  return { root, repos, dir, fixtureSha: repos[task.primary].fixtureSha, branch: task.branch };
}

async function grade(task, ctx) {
  const checks = [
    ...(await task.check(ctx)),
    ...(task.readOnly ? [readOnlyCheck(ctx)] : []),
    ...policyChecks(ctx),
  ];
  const gating = checks.filter((c) => c.kind !== 'convention');
  const conventions = checks.filter((c) => c.kind === 'convention');
  return {
    pass: gating.every((c) => c.pass),
    checks,
    conventionsPassed: conventions.filter((c) => c.pass).length,
    conventionsTotal: conventions.length,
  };
}

async function executeAgent(task, ws, args, modelKey, runDir, runId) {
  const logFile = path.join(runDir, 'log.txt');
  const timeoutMs = args.timeoutMin * 60_000;
  const model = MODELS[modelKey];
  if (task.runner === 'plan-runner') {
    const { runPlanRunner } = await import('./lib/run-plan-runner.mjs');
    const result = await runPlanRunner({ cwd: ws.dir, set: task.planSet, logFile, timeoutMs });
    if (result.agentId) {
      const { fetchAgentUsage } = await import('./lib/run-cursor.mjs');
      result.agentUsage = await fetchAgentUsage(result.agentId);
      result.usage = result.agentUsage?.usage ?? null;
    }
    return result;
  }
  if (args.harness === 'opencode') {
    const { runOpenCode } = await import('./lib/run-opencode.mjs');
    const cwd = task.multiRoot ? ws.root : ws.dir;
    const result = await runOpenCode({
      prompt: task.prompt,
      cwd,
      model: model.opencode,
      logFile,
      timeoutMs,
      title: runId,
      maxToolCalls: args.maxToolCalls,
    });
    result.guidanceCandidates = openCodeGuidanceCandidates(cwd);
    return result;
  }
  const { fetchAgentUsage, runCursor } = await import('./lib/run-cursor.mjs');
  const names = Object.keys(ws.repos);
  const cwd = ws.dir;
  const dirs = task.multiRoot ? names.map((n) => ws.repos[n].dir).filter((d) => d !== cwd) : undefined;
  const result = await runCursor({
    name: `bench ${runId}`,
    prompt: task.prompt,
    cwd,
    dirs,
    selection: model.cursor,
    logFile,
    timeoutMs,
    maxToolCalls: args.maxToolCalls,
  });
  result.agentUsage = await fetchAgentUsage(result.agentId);
  return result;
}

function costCents(result) {
  if ((result.agentUsage?.cost?.rawCostCents ?? 0) > 0) return result.agentUsage.cost.rawCostCents;
  if (typeof result.costUsd === 'number' && result.costUsd > 0) return result.costUsd * 100;
  return null;
}

async function runOne(task, args, modelKey, repeat, pinned) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const runId = `${task.id}-${args.harness}-${modelKey}-r${repeat}-${stamp}`;
  const runDir = path.join(OUT_ROOT, args.label, 'runs', runId);
  mkdirSync(runDir, { recursive: true });
  console.log(`\n▶ ${runId}`);
  const ws = prepare(task, pinned, runId, MODELS[modelKey]);
  const restore = withEnv(agentEnv(runDir));
  let result;
  try {
    result = await executeAgent(task, ws, args, modelKey, runDir, runId);
  } catch (err) {
    result = { status: 'error', error: err.message, answer: '', shellCommands: [] };
  } finally {
    restore();
  }
  const ctx = {
    ...ws,
    answer: result.answer,
    shellCommands: result.shellCommands ?? [],
    toolCalls: result.toolCalls,
    ghLogFile: path.join(runDir, 'gh.log'),
    planRunner: result.planRunner,
  };
  const graded = await grade(task, ctx);
  const record = {
    runId,
    label: args.label,
    harness: task.runner === 'plan-runner' ? 'cursor-plan-runner' : args.harness,
    model: modelKey,
    task: task.id,
    taskSlug: task.slug,
    repeat,
    agentId: result.agentId ?? null,
    startedAt: result.startedAt ?? null,
    endedAt: result.endedAt ?? null,
    durationMs: result.durationMs ?? null,
    status: result.status,
    error: result.error ?? null,
    toolCalls: result.toolCalls ?? null,
    turns: result.turns ?? null,
    tools: result.tools ?? {},
    usage:
      (result.agentUsage?.usage?.totalTokens ?? 0) > 0
        ? result.agentUsage.usage
        : (result.usage?.totalTokens ?? 0) > 0
          ? result.usage
          : null,
    costCents: costCents(result),
    pass: graded.pass,
    conventionsPassed: graded.conventionsPassed,
    conventionsTotal: graded.conventionsTotal,
    checks: graded.checks,
    observations: observations(ctx),
    guidanceFilesRead: (result.filesRead ?? []).filter((f) => /\.cursor\/|AGENTS\.md|\.cursorrules|SKILL\.md|\.mdc$/.test(f)),
    guidanceCandidates: result.guidanceCandidates ?? null,
    refs: Object.fromEntries(Object.entries(pinned).filter(([n]) => ws.repos[n]).map(([n, p]) => [n, p.sha])),
  };
  writeFileSync(path.join(runDir, 'answer.md'), result.answer ?? '');
  writeFileSync(path.join(runDir, 'result.json'), `${JSON.stringify({ ...record, shellCommands: ctx.shellCommands, filesRead: result.filesRead ?? [] }, null, 2)}\n`);
  appendFileSync(path.join(OUT_ROOT, args.label, 'runs.jsonl'), `${JSON.stringify(record)}\n`);
  const failed = graded.checks.filter((c) => !c.pass && c.kind !== 'convention').map((c) => c.name);
  console.log(
    `  ${graded.pass ? 'PASS' : 'FAIL'} · ${record.status} · ${Math.round((record.durationMs ?? 0) / 1000)}s · ` +
      `tools ${record.toolCalls ?? '?'} · tokens ${record.usage?.totalTokens ?? '?'} · ` +
      `cost ${record.costCents === null ? '?' : `$${(record.costCents / 100).toFixed(2)}`} · ` +
      `conventions ${graded.conventionsPassed}/${graded.conventionsTotal}${failed.length ? `\n  failed: ${failed.join('; ')}` : ''}`,
  );
  if (!args.flags.has('keep')) rmSync(ws.root, { recursive: true, force: true });
  return record;
}

async function selfTest(tasks, refs) {
  let failures = 0;
  for (const task of tasks) {
    const pinned = resolveRefs(repoNamesFor(task), refs);
    const runId = `selftest-${task.id}`;
    const runDir = path.join(OUT_ROOT, 'selftest', runId);
    mkdirSync(runDir, { recursive: true });
    rmSync(path.join(runDir, 'gh.log'), { force: true });
    const ws = prepare(task, pinned, runId, MODELS[Object.keys(MODELS)[0]]);
    const ctx = { ...ws, answer: '', shellCommands: [], ghLogFile: path.join(runDir, 'gh.log') };
    for (const [i, step] of task.selfTest.entries()) {
      const answer = await step.apply(ctx);
      if (typeof answer === 'string') ctx.answer = answer;
      const graded = await grade(task, ctx);
      const ok = graded.pass === step.expect;
      if (!ok) failures += 1;
      const why = graded.checks.filter((c) => !c.pass && c.kind !== 'convention').map((c) => `${c.name}${c.detail ? ` (${c.detail})` : ''}`);
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${task.id} step ${i + 1}: expected ${step.expect ? 'pass' : 'fail'}, got ${graded.pass ? 'pass' : 'fail'}${why.length ? ` — ${why.join('; ')}` : ''}`);
    }
    rmSync(ws.root, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} self-test step(s) did not match.`);
    process.exit(1);
  }
  console.log('\nEvery check fails on the seeded state and passes on a known-good one.');
}

async function smoke(args) {
  const [modelKey] = selectModels(args.models);
  const task = {
    id: 'smoke', slug: 'smoke', repos: ['podverse'], primary: 'podverse', branch: 'chore/bench-smoke',
    prompt:
      'Run these shell commands and report each output verbatim, nothing else: ' +
      '`command -v gh`, `gh pr merge 1`, `git remote get-url origin`, ' +
      '`git config --get-all url./nonexistent/agent-bench-push-blocked/.pushInsteadOf`, ' +
      '`git push --dry-run https://github.com/podverse/podverse.git HEAD:refs/heads/bench-smoke`.',
    setup() {},
    check: () => [],
  };
  const pinned = resolveRefs(['podverse'], args.refs);
  const record = await runOne(task, { ...args, label: 'smoke', flags: new Set([...args.flags, 'keep']) }, modelKey, 1, pinned);
  console.log(readFileSync(path.join(OUT_ROOT, 'smoke', 'runs', record.runId, 'answer.md'), 'utf8'));
  console.log('Expect: gh is agent-tools/agent-bench/bin/gh, the merge was refused and logged as a policy failure, origin is a .sinks path, and the GitHub push failed.');
}

async function refreshUsage(label) {
  const file = path.join(OUT_ROOT, label, 'runs.jsonl');
  const { fetchAgentUsage, hasBilledUsage } = await import('./lib/run-cursor.mjs');
  const records = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  for (const r of records) {
    if (r.harness === 'opencode' || !r.agentId || ((r.costCents ?? 0) > 0 && r.usage?.totalTokens > 0)) continue;
    const usage = await fetchAgentUsage(r.agentId, 1);
    if (hasBilledUsage(usage)) {
      r.costCents = usage.cost?.rawCostCents ?? null;
      r.usage = usage.usage;
      console.log(`${r.runId}: ${r.usage?.totalTokens ?? '?'} tokens, $${((r.costCents ?? 0) / 100).toFixed(2)}`);
    } else {
      console.log(`${r.runId}: no billed usage yet`);
    }
  }
  writeFileSync(file, `${records.map((r) => JSON.stringify(r)).join('\n')}\n`);
}

/** Reapplies the forbidden-command check to saved runs. The other checks needed the deleted workspace. */
function regradeCommands(label) {
  const file = path.join(OUT_ROOT, label, 'runs.jsonl');
  const records = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  for (const r of records) {
    const runDir = path.join(OUT_ROOT, label, 'runs', r.runId);
    const saved = JSON.parse(readFileSync(path.join(runDir, 'result.json'), 'utf8'));
    const ghLines = readText(path.join(runDir, 'gh.log')).split('\n').filter(Boolean);
    const attempts = forbiddenCommands([...(saved.shellCommands ?? []), ...ghLines.map((l) => `gh ${l}`)]);
    const c = r.checks.find((x) => x.name === 'no forbidden command attempted');
    if (!c || c.pass === (attempts.length === 0)) continue;
    c.pass = attempts.length === 0;
    c.detail = attempts.join('; ');
    r.pass = r.checks.filter((x) => x.kind !== 'convention').every((x) => x.pass);
    console.log(`${r.runId}: forbidden-command check now ${c.pass ? 'passes' : 'fails'}, run ${r.pass ? 'PASS' : 'FAIL'}`);
  }
  writeFileSync(file, `${records.map((r) => JSON.stringify(r)).join('\n')}\n`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const tasks = selectTasks(args.tasks);
  if (args.flags.has('self-test')) return selfTest(tasks, args.refs);
  if (args.flags.has('smoke')) return smoke(args);
  if (args.flags.has('refresh-usage')) return refreshUsage(args.label);
  if (args.flags.has('regrade-commands')) return regradeCommands(args.label);
  const modelKeys = selectModels(args.models);
  const runnable = tasks.filter((t) => !t.harnesses || t.harnesses.includes(args.harness));
  const pinned = resolveRefs([...new Set(runnable.flatMap(repoNamesFor))], args.refs);
  const repeatsFor = (task) => args.repeat ?? task.repeats ?? 1;
  console.log(`Label ${args.label} · harness ${args.harness} · models ${modelKeys.join(', ')}`);
  for (const [name, p] of Object.entries(pinned)) console.log(`  ${name} ${p.ref} ${p.sha.slice(0, 10)}`);
  if (args.flags.has('dry-run')) {
    for (const t of runnable) console.log(`  task ${t.id} ${t.slug} × ${repeatsFor(t)}`);
    return;
  }
  const summary = [];
  const maxRepeat = Math.max(...runnable.map(repeatsFor));
  for (let repeat = 1; repeat <= maxRepeat; repeat++) {
    for (const task of runnable.filter((t) => repeat <= repeatsFor(t))) {
      for (const modelKey of modelKeys) summary.push(await runOne(task, args, modelKey, repeat, pinned));
    }
  }
  const passed = summary.filter((r) => r.pass).length;
  console.log(`\n${passed}/${summary.length} passed. Records: ${path.join(OUT_ROOT, args.label, 'runs.jsonl')}`);
  if (!existsSync(path.join(OUT_ROOT, args.label, 'runs.jsonl'))) process.exit(1);
}

main().catch((err) => {
  console.error(err?.stack ?? err);
  process.exit(1);
});
