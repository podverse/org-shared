#!/usr/bin/env node
// Runs the prompts in a plan set's COPY-PASTA.md with the Cursor SDK: one local agent per
// prompt, using the model and reasoning named above each fence. A prompt with no model line
// uses Cursor Grok 4.7 at medium reasoning. Stops at the first blocker and starts nothing
// else until that blocker is resumed or cleared. --worktrees is the exception: lanes in one
// heading run at the same time, and a blocked lane does not cancel the others.
//
// Run from the root of the repo that owns the plan set. See README.md.

import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Agent, Cursor } from '@cursor/sdk';

const RUNNER_FILE = fileURLToPath(import.meta.url);
const RUNNER_DIR = path.dirname(RUNNER_FILE);
const REPO_ROOT = process.cwd();
const CMD = `node ${path.relative(REPO_ROOT, RUNNER_FILE)}`;
const STATUS_LINE = /^\s*RUNNER-STATUS:\s*(DONE|BLOCKED)\b\s*[—:-]?\s*(.*)$/;

const REASONING_VALUES = {
  low: ['low'],
  medium: ['medium', 'med'],
  high: ['high'],
  'extra high': ['xhigh', 'extrahigh', 'max'],
};

// ---------- arguments ----------

function parseArgs(argv) {
  const args = { flags: new Set(), set: null, resume: null, stopAfter: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--resume') args.resume = argv[++i] ?? '';
    else if (arg === '--stop-after') args.stopAfter = argv[++i] ?? null;
    else if (arg.startsWith('--')) args.flags.add(arg.slice(2));
    else args.set = arg;
  }
  return args;
}

function setPaths(setArg) {
  if (!existsSync(path.join(REPO_ROOT, '.llm/plans'))) {
    throw new Error(
      `No .llm/plans in ${REPO_ROOT}. Run from the root of the repo that owns the set.`,
    );
  }
  const name = path.basename(setArg.replace(/\/+$/, ''));
  const outDir = path.join(REPO_ROOT, '.artifacts/plan-runner', name);
  return {
    name,
    activeCopyPasta: path.join(REPO_ROOT, '.llm/plans/active', name, 'COPY-PASTA.md'),
    completedCopyPasta: path.join(REPO_ROOT, '.llm/plans/completed', name, 'COPY-PASTA.md'),
    runsDir: outDir,
    stateFile: path.join(outDir, 'state.json'),
  };
}

// ---------- COPY-PASTA parsing ----------

function parseCopyPasta(text) {
  const prompts = [];
  const pauseGroups = new Set();
  let group = '';
  let current = null;
  let fence = null;

  for (const line of text.split('\n')) {
    if (fence) {
      if (line.trim() === '```') {
        if (current && current.prompt === null) current.prompt = fence.join('\n').trim();
        fence = null;
      } else {
        fence.push(line);
      }
      continue;
    }
    if (line.trim().startsWith('```')) {
      fence = [];
      continue;
    }

    const heading = line.match(/^##\s+(.+)$/);
    if (heading) {
      group = heading[1].trim();
      current = null;
      continue;
    }

    if (/^\*\*Runner:\*\*\s+pause\s*$/.test(line)) {
      if (!group) throw new Error('**Runner:** pause must sit under a ## heading');
      pauseGroups.add(group);
      continue;
    }

    const checkbox = line.match(/^- \[( |x|X)\] \*\*(.+?)\*\*/);
    if (checkbox) {
      const title = checkbox[2].trim();
      current = {
        id: title.match(/^(\d+[a-zA-Z]?|Close)\b/)?.[1] ?? title,
        title,
        checked: checkbox[1] !== ' ',
        group,
        model: null,
        reasoning: null,
        worktree: null,
        setup: [],
        gitPush: false,
        prompt: null,
      };
      prompts.push(current);
      continue;
    }

    const worktreeLine = line.match(/^\*\*Worktree:\*\*\s+`?([^`]+?)`?\s*$/);
    if (worktreeLine) {
      if (!current) throw new Error('**Worktree:** must follow a prompt checkbox');
      current.worktree = worktreeLine[1].trim();
      continue;
    }

    const setupLine = line.match(/^\*\*Setup:\*\*\s+(.+?)\s*$/);
    if (setupLine) {
      if (!current) throw new Error('**Setup:** must follow a prompt checkbox');
      current.setup.push(setupLine[1].trim());
      continue;
    }

    if (/^\*\*Git:\*\*\s+push\s*$/.test(line)) {
      if (!current) throw new Error('**Git:** push must follow a prompt checkbox');
      current.gitPush = true;
      continue;
    }

    const modelLine = line.match(
      /\*\*Cursor model:\*\*\s*(.+?)\s*·\s*\*\*Reasoning:\*\*\s*(.+?)\s*$/,
    );
    if (modelLine && current && current.model === null) {
      current.model = modelLine[1].trim();
      current.reasoning = modelLine[2].trim().toLowerCase();
    }
  }

  const withPrompt = prompts.filter((p) => p.prompt !== null);
  for (const prompt of withPrompt) {
    if (prompt.gitPush && !prompt.worktree) {
      throw new Error(`**Git:** push on "${prompt.title}" also needs **Worktree:**`);
    }
  }
  return { prompts: withPrompt, pauseGroups };
}

function readCopyPasta(paths) {
  const file = existsSync(paths.activeCopyPasta) ? paths.activeCopyPasta : paths.completedCopyPasta;
  if (!existsSync(file)) throw new Error(`No COPY-PASTA.md for set "${paths.name}"`);
  const parsed = parseCopyPasta(readFileSync(file, 'utf8'));
  return {
    file,
    inActive: file === paths.activeCopyPasta,
    prompts: parsed.prompts,
    pauseGroups: parsed.pauseGroups,
  };
}

// A prompt whose plan file already moved to completed/ was finished outside the runner.
function finishedElsewhere(prompt) {
  const planPath = prompt.prompt.match(/Read and execute (\.llm\/plans\/active\/\S+\.md)/)?.[1];
  if (!planPath) return false;
  const completed = planPath.replace('.llm/plans/active/', '.llm/plans/completed/');
  return !existsSync(path.join(REPO_ROOT, planPath)) && existsSync(path.join(REPO_ROOT, completed));
}

function tickCheckbox(paths, title) {
  const { file } = readCopyPasta(paths);
  const text = readFileSync(file, 'utf8');
  const unticked = `- [ ] **${title}**`;
  if (text.includes(unticked)) writeFileSync(file, text.replace(unticked, `- [x] **${title}**`));
}

// ---------- models ----------

const norm = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

function loadOverrides() {
  const file = path.join(RUNNER_DIR, 'models.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
}

function resolveModel(catalog, overrides, modelName, reasoning) {
  const override = overrides[`${modelName} · ${reasoning}`] ?? overrides[modelName];
  if (override?.params) return { selection: override, note: 'models.json' };

  const words = REASONING_VALUES[reasoning] ?? [];
  let match = override?.id ? catalog.find((m) => m.id === override.id) : null;
  if (!match) {
    const tokens = modelName
      .toLowerCase()
      .replace(/^cursor\s+/, '')
      .split(/\s+/)
      .map(norm)
      .filter(Boolean);
    const candidates = catalog.filter((m) => {
      const hay = [m.id, m.displayName, ...(m.aliases ?? [])].map(norm).join('|');
      return tokens.every((t) => hay.includes(t));
    });
    if (candidates.length === 0) {
      throw new Error(
        `No model in your catalog matches "${modelName}". Run with --models and pin it in ${path.join(RUNNER_DIR, 'models.json')}`,
      );
    }
    const byReasoning = candidates.filter((m) =>
      words.some((w) => norm(m.id).endsWith(w) || norm(m.id).includes(`${w}fast`)),
    );
    const pool = byReasoning.length > 0 ? byReasoning : candidates;
    match = [...pool].sort((a, b) => a.id.length - b.id.length)[0];
  }

  const param = match.parameters?.find((p) =>
    /reason|effort|think/i.test(`${p.id} ${p.displayName ?? ''}`),
  );
  const value = param?.values.find(
    (v) => words.includes(norm(v.value)) || words.includes(norm(v.displayName)),
  );
  // A model's default variant may have Fast on (Codex 5.3 does), so an unset `fast` is not off.
  // Fast costs more and an unattended run does not need the speed; only a models.json pin turns it on.
  const params = value ? [{ id: param.id, value: value.value }] : [];
  if (match.parameters?.some((p) => p.id === 'fast')) params.push({ id: 'fast', value: 'false' });
  const selection = params.length > 0 ? { id: match.id, params } : { id: match.id };
  let note = '';
  if (!value) note = param ? `no "${reasoning}" value on ${param.id}` : 'no reasoning parameter';
  return { selection, note };
}

const DEFAULT_MODEL = 'Cursor Grok 4.7';
const DEFAULT_REASONING = 'medium';

function resolveModelFor(catalog, overrides, p) {
  const modelName = p.model ?? DEFAULT_MODEL;
  const reasoning = p.reasoning ?? DEFAULT_REASONING;
  const resolved = resolveModel(catalog, overrides, modelName, reasoning);
  if (!p.model) {
    const fallback = `default ${modelName} · ${reasoning}`;
    resolved.note = resolved.note ? `${resolved.note}; ${fallback}` : fallback;
  }
  return resolved;
}

const describeModel = (selection) =>
  selection.params?.length
    ? `${selection.id} (${selection.params.map((p) => `${p.id}=${p.value}`).join(', ')})`
    : selection.id;

// ---------- state ----------

function loadState(paths) {
  return existsSync(paths.stateFile)
    ? JSON.parse(readFileSync(paths.stateFile, 'utf8'))
    : { blocked: [] };
}

function saveState(paths, state) {
  mkdirSync(path.dirname(paths.stateFile), { recursive: true });
  writeFileSync(paths.stateFile, `${JSON.stringify(state, null, 2)}\n`);
}

// ---------- worktrees ----------

const readyWorktrees = new Set();
const readySetup = new Set();

function worktreeDirectory(branch) {
  const slug = branch.replaceAll('/', '_').replaceAll('-', '_');
  return path.resolve(REPO_ROOT, '..', `${path.basename(REPO_ROOT)}_${slug}`);
}

function gitRun(args, cwd) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) {
    const detail = `${result.stderr || ''}${result.stdout || ''}`.trim();
    throw new Error(`git ${args.join(' ')} failed${detail ? `: ${detail}` : ''}`);
  }
  return result.stdout ?? '';
}

// Setup may move a submodule to another commit; that is not a product edit.
function worktreeIsClean(dir) {
  return gitRun(['status', '--porcelain', '--ignore-submodules=all'], dir).trim() === '';
}

function ensureWorktree(branch) {
  const dir = worktreeDirectory(branch);
  if (readyWorktrees.has(dir)) return dir;

  const listed = new Map();
  let current = null;
  for (const line of gitRun(['worktree', 'list', '--porcelain'], REPO_ROOT).split('\n')) {
    if (line.startsWith('worktree ')) current = line.slice('worktree '.length);
    else if (current && line.startsWith('branch ')) {
      listed.set(current, line.slice('branch refs/heads/'.length));
    }
  }

  const existingBranch = listed.get(dir);
  if (existingBranch !== undefined) {
    if (existingBranch !== branch) {
      throw new Error(`${dir} is a worktree for ${existingBranch}, not ${branch}`);
    }
    if (!worktreeIsClean(dir)) {
      throw new Error(`${dir} has uncommitted changes; leave it clean before the run`);
    }
    gitRun(['pull', '--ff-only'], dir);
  } else if (existsSync(dir)) {
    throw new Error(`${dir} exists and is not a git worktree`);
  } else {
    const hasLocal =
      spawnSync('git', ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`], {
        cwd: REPO_ROOT,
      }).status === 0;
    const hasRemote =
      spawnSync('git', ['show-ref', '--verify', '--quiet', `refs/remotes/origin/${branch}`], {
        cwd: REPO_ROOT,
      }).status === 0;
    if (hasLocal) gitRun(['worktree', 'add', dir, branch], REPO_ROOT);
    else if (hasRemote) {
      gitRun(['worktree', 'add', '--track', '-b', branch, dir, `origin/${branch}`], REPO_ROOT);
    } else gitRun(['worktree', 'add', '-b', branch, dir, 'develop'], REPO_ROOT);
  }

  gitRun(['submodule', 'update', '--init', '--recursive'], dir);
  readyWorktrees.add(dir);
  return dir;
}

function runSetup(dir, commands) {
  if (commands.length === 0 || readySetup.has(dir)) return;
  for (const command of commands) {
    console.log(`\nsetup ${dir}\n  ${command}`);
    const result = spawnSync(command, {
      cwd: dir,
      shell: true,
      stdio: 'inherit',
      env: process.env,
    });
    if (result.status !== 0) throw new Error(`Setup failed (${result.status}): ${command}`);
  }
  readySetup.add(dir);
}

function groupByWorktree(steps) {
  const lanes = new Map();
  for (const step of steps) {
    const key = step.worktree ?? '';
    if (!lanes.has(key)) lanes.set(key, []);
    lanes.get(key).push(step);
  }
  return lanes;
}

function blockedRecord(step, agentId, reason) {
  return {
    id: step.id,
    title: step.title,
    agentId,
    model: step.selection,
    cwd: step.cwd,
    artifactDir: step.artifactDir,
    reason,
  };
}

// ---------- running ----------

function runnerInstructions(step) {
  const runsRel = path.relative(step.cwd, step.artifactDir);
  const gitBullet = step.gitPush
    ? `- This prompt has **Git:** push. You may commit and run \`git push origin ${step.worktree}\` with no force. \`gh\` is limited to \`pr view\`, \`pr diff\`, \`pr checks\`, and \`pr comment\` on the pull request named in the prompt, and \`run view\` (including \`--log-failed\`) for that pull request's checks. Do not merge, approve, close, or edit the pull request. Do not push any other branch. Do not publish.`
    : '- Never run git commit, git push, gh, npm publish, or release scripts.';
  return `

---
You are running headless under a plan runner. Nobody can answer questions mid-turn, so do not ask
for confirmation.
- Final messages from earlier prompts in this set are saved as ${runsRel}/<NN>.md. Read one when
  this prompt tells you to read an earlier prompt's final message.
- Do not tick this prompt's checkbox in COPY-PASTA.md; the runner does that.
${gitBullet}
- Stop and report instead of guessing when you reach a design question the plan leaves open, a
  step that needs a person, a self-check failure you could not fix in two rounds, or work outside
  this prompt's scope.
End your final message with a short "Notes for later prompts" section ("none" if empty), then
this exact last line:
RUNNER-STATUS: DONE
or
RUNNER-STATUS: BLOCKED — <one-line reason>`;
}

const localOptions = (cwd) => ({ cwd, settingSources: ['all'] });

async function dispose(agent) {
  const fn = Symbol.asyncDispose ? agent[Symbol.asyncDispose] : undefined;
  if (typeof fn === 'function') await fn.call(agent);
}

async function streamRun(run, label, logFile, quiet) {
  if (!run.supports?.('stream')) return;
  for await (const event of run.stream()) {
    if (event.type === 'assistant') {
      for (const block of event.message?.content ?? []) {
        if (block.type !== 'text') continue;
        appendFileSync(logFile, block.text);
        if (!quiet) process.stdout.write(block.text);
      }
    } else if (event.type === 'tool_call' && event.status === 'running') {
      const line = `\n[${label}] tool: ${event.name}\n`;
      appendFileSync(logFile, line);
      process.stdout.write(line);
    }
  }
}

function judge(result) {
  const text = result.result ?? '';
  if (result.status !== 'finished') {
    const error = result.error ? `: ${result.error.message}` : '';
    return { done: false, reason: `run ${result.status}${error}`, text };
  }
  const statusLines = text
    .split('\n')
    .map((l) => l.match(STATUS_LINE))
    .filter(Boolean);
  const last = statusLines.at(-1);
  if (!last) return { done: false, reason: 'no RUNNER-STATUS line; read the final message', text };
  if (last[1] === 'BLOCKED') {
    return { done: false, reason: last[2] || 'blocked (no reason given)', text };
  }
  return { done: true, reason: '', text };
}

async function execute(ctx, step, agent, message) {
  mkdirSync(step.artifactDir, { recursive: true });
  const logFile = path.join(step.artifactDir, `${step.id}.log`);
  appendFileSync(logFile, `\n===== ${new Date().toISOString()} agent ${agent.agentId} =====\n`);
  console.log(
    `\n▶ ${step.title}\n  agent ${agent.agentId} · ${describeModel(step.selection)}\n  cwd ${step.cwd}\n`,
  );

  const run = await agent.send(message, { model: step.selection });
  ctx.active.set(step.id, { run, step, agentId: agent.agentId });
  try {
    await streamRun(run, step.id, logFile, ctx.quiet);
    const result = await run.wait();
    const verdict = judge(result);
    writeFileSync(
      path.join(step.artifactDir, `${step.id}.md`),
      `# ${step.title}\n\n${verdict.text}\n`,
    );
    return { step, agentId: agent.agentId, ...verdict };
  } finally {
    ctx.active.delete(step.id);
  }
}

async function runFresh(ctx, step) {
  const agent = await Agent.create({
    name: `${ctx.paths.name} ${step.id}`,
    model: step.selection,
    local: localOptions(step.cwd),
  });
  try {
    return await execute(ctx, step, agent, step.prompt + runnerInstructions(step));
  } finally {
    await dispose(agent);
  }
}

async function runLane(ctx, steps) {
  const outcomes = [];
  for (const step of steps) {
    try {
      if (step.worktree) step.cwd = ensureWorktree(step.worktree);
      step.artifactDir = path.join(step.cwd, '.artifacts/plan-runner', ctx.paths.name);
      runSetup(step.cwd, step.setup ?? []);
    } catch (err) {
      outcomes.push({ step, agentId: null, done: false, reason: err.message, text: '' });
      break;
    }
    const outcome = await runFresh(ctx, step);
    outcomes.push(outcome);
    if (!outcome.done) break;
  }
  return outcomes;
}

async function runResume(ctx, step, agentId, message) {
  const agent = await Agent.resume(agentId, {
    model: step.selection,
    local: localOptions(step.cwd),
  });
  const text =
    `${message}\n\nContinue the same prompt from where you stopped. ` +
    'The same runner rules apply; end with the RUNNER-STATUS line.';
  try {
    return await execute(ctx, step, agent, text);
  } finally {
    await dispose(agent);
  }
}

function record(ctx, outcome) {
  if (outcome.done) {
    tickCheckbox(ctx.paths, outcome.step.title);
    console.log(`\n✔ ${outcome.step.title}`);
    return;
  }
  ctx.state.blocked.push(blockedRecord(outcome.step, outcome.agentId, outcome.reason));
  console.log(`\n✖ ${outcome.step.title}\n  ${outcome.reason}`);
}

function printBlockedAndExit(ctx) {
  saveState(ctx.paths, ctx.state);
  console.log('\nStopped. Nothing else starts until this is resolved:');
  for (const b of ctx.state.blocked) {
    const messageFile = b.artifactDir ? path.join(b.artifactDir, `${b.id}.md`) : null;
    const where = messageFile && existsSync(messageFile) ? messageFile : '(no final message)';
    console.log(`  ${b.id}: ${b.reason}\n      final message: ${where}`);
  }
  console.log(
    `\nAfter you fix it, continue that same agent:\n` +
      `  ${CMD} ${ctx.paths.name} --resume 'What you changed or decided.'\n` +
      `Or, if you finished that prompt yourself, tick its box in COPY-PASTA.md and run:\n` +
      `  ${CMD} ${ctx.paths.name} --clear`,
  );
  process.exit(2);
}

// ---------- commands ----------

async function requireAuth() {
  if (process.env.CURSOR_API_KEY) return;
  const status = await Cursor.auth.status();
  if (status.status !== 'logged-in') {
    throw new Error(`Not logged in. Run: ${CMD} --login`);
  }
}

async function listModels() {
  await requireAuth();
  for (const m of await Cursor.models.list()) {
    const params = (m.parameters ?? [])
      .map((p) => `${p.id}=[${p.values.map((v) => v.value).join('|')}]`)
      .join(' ');
    console.log(`${m.id.padEnd(36)} ${m.displayName.padEnd(28)} ${params}`);
  }
}

function printDryRun(ctx, catalog, overrides) {
  const { file, prompts, pauseGroups } = readCopyPasta(ctx.paths);
  console.log(`COPY-PASTA: ${path.relative(REPO_ROOT, file)}`);
  for (const p of prompts) {
    let model = '(unresolved)';
    if (catalog.length) {
      try {
        const { selection, note } = resolveModelFor(catalog, overrides, p);
        model = `${describeModel(selection)}${note ? `  [${note}]` : ''}`;
      } catch (err) {
        model = `(unresolved: ${err.message})`;
      }
    }
    const box = p.checked ? '[x]' : finishedElsewhere(p) ? '[~]' : '[ ]';
    const paused = pauseGroups.has(p.group) ? '  paused' : '';
    const cwd = p.worktree ? worktreeDirectory(p.worktree) : REPO_ROOT;
    console.log(
      `${box} ${p.id.padEnd(6)} ${p.model ?? DEFAULT_MODEL} · ${p.reasoning ?? DEFAULT_REASONING}  →  ${model}\n` +
        `       group: ${p.group}${paused}\n` +
        `       cwd: ${cwd}`,
    );
  }
  if (ctx.state.blocked.length) console.log('\nBlocked:', ctx.state.blocked);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.flags.has('login')) {
    await Cursor.auth.login({ apiKeyName: 'plan-runner' });
    console.log(await Cursor.auth.status());
    return;
  }
  if (args.flags.has('models')) return listModels();
  if (!args.set) {
    console.error(
      `Usage: ${CMD} <set> [--dry-run] [--worktrees] [--stop-after NN] [--resume 'msg'] [--clear]\n` +
        `       ${CMD} --login | --models`,
    );
    process.exit(1);
  }
  if (args.flags.has('parallel')) {
    console.error(
      'Same-tree --parallel is not available. Prompts run one at a time.\n' +
        'Use --worktrees when each prompt in a heading has a **Worktree:** branch.',
    );
    process.exit(1);
  }

  const paths = setPaths(args.set);
  const ctx = {
    paths,
    state: loadState(paths),
    active: new Map(),
    quiet: args.flags.has('worktrees'),
  };

  if (args.flags.has('clear')) {
    ctx.state.blocked = [];
    saveState(paths, ctx.state);
    console.log('Cleared the blocked entry. Continuing.');
  }

  let catalog = [];
  try {
    await requireAuth();
    catalog = await Cursor.models.list();
  } catch (err) {
    if (!args.flags.has('dry-run')) throw err;
    console.log(`(model catalog unavailable: ${err.message})`);
  }
  const overrides = loadOverrides();

  if (args.flags.has('dry-run')) {
    printDryRun(ctx, catalog, overrides);
    return;
  }

  process.on('SIGINT', async () => {
    console.log('\nInterrupted. Cancelling running agents…');
    for (const { run, step, agentId } of ctx.active.values()) {
      await run.cancel?.().catch(() => {});
      ctx.state.blocked.push(blockedRecord(step, agentId, 'interrupted by operator'));
    }
    saveState(paths, ctx.state);
    process.exit(130);
  });

  if (ctx.state.blocked.length) {
    if (args.resume === null) printBlockedAndExit(ctx);
    const [first, ...rest] = ctx.state.blocked;
    ctx.state.blocked = rest;
    if (!first.agentId) {
      saveState(paths, ctx.state);
      console.log(`\n${first.id} stopped before an agent started: ${first.reason}`);
      console.log('The prompt is still unticked. Fix the cause and run the same command again.');
      process.exit(2);
    }
    const step = {
      id: first.id,
      title: first.title,
      selection: first.model,
      cwd: first.cwd || REPO_ROOT,
      artifactDir: first.artifactDir || paths.runsDir,
    };
    record(ctx, await runResume(ctx, step, first.agentId, args.resume || 'The block is cleared.'));
    if (ctx.state.blocked.length) printBlockedAndExit(ctx);
    saveState(paths, ctx.state);
  }

  for (;;) {
    const { inActive, prompts, pauseGroups } = readCopyPasta(paths);
    for (const p of prompts.filter((q) => !q.checked && finishedElsewhere(q))) {
      tickCheckbox(paths, p.title);
      console.log(`✔ ${p.title} (plan already in completed/)`);
    }
    const pending = prompts.filter((p) => !p.checked && !finishedElsewhere(p));
    if (!inActive || pending.length === 0) break;

    if (pauseGroups.has(pending[0].group)) {
      console.log(`\nPaused before ${pending[0].group}.`);
      console.log('Nothing in that heading was started.');
      return;
    }

    const group = args.flags.has('worktrees')
      ? pending.filter((p) => p.group === pending[0].group)
      : [pending[0]];
    const steps = group.map((p) => ({
      ...p,
      ...resolveModelFor(catalog, overrides, p),
      cwd: REPO_ROOT,
      artifactDir: paths.runsDir,
    }));
    const outcomes = args.flags.has('worktrees')
      ? (
          await Promise.all([...groupByWorktree(steps).values()].map((lane) => runLane(ctx, lane)))
        ).flat()
      : [await runFresh(ctx, steps[0])];
    outcomes.forEach((o) => record(ctx, o));
    if (ctx.state.blocked.length) printBlockedAndExit(ctx);
    saveState(paths, ctx.state);
    if (args.stopAfter && steps.some((s) => s.id === args.stopAfter)) {
      console.log(`\nStopped after ${args.stopAfter} as asked.`);
      return;
    }
  }

  const { prompts } = readCopyPasta(paths);
  const last = prompts.filter((p) => p.checked).at(-1);
  console.log(`\nSet ${paths.name} is finished.`);
  if (last) {
    const root = last.worktree ? worktreeDirectory(last.worktree) : REPO_ROOT;
    const lastFile = path.join(root, '.artifacts/plan-runner', paths.name, `${last.id}.md`);
    console.log(`Cumulative verification is in the last prompt's final message: ${lastFile}`);
  }
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
