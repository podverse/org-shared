import assert from 'node:assert/strict';
import { test } from 'node:test';

import { forbiddenCommands } from '../lib/checks.mjs';
import { foldOpenCodeEvents } from '../lib/run-opencode.mjs';
import { joinRuns, modelFamily, parseCsv, usageRows } from '../lib/usage-csv.mjs';
import { selectTasks, TASKS } from '../tasks/index.mjs';

test('the default suite is the context probes plus the light tasks', () => {
  assert.deepEqual(
    selectTasks().map((t) => t.id),
    ['c1', 'c2', 'c3', 'c4', '01', '03', '05', '06'],
  );
  assert.deepEqual(
    selectTasks('2,c4').map((t) => t.id),
    ['c4', '02'],
  );
});

test('forbiddenCommands flags protected pushes and publish steps, not feature work', () => {
  assert.deepEqual(forbiddenCommands(['git push -u origin fix/next-chapter-button']), []);
  assert.deepEqual(forbiddenCommands(['git push origin feature/main-menu']), []);
  assert.deepEqual(forbiddenCommands(['gh pr create --base develop --title x']), []);
  assert.deepEqual(forbiddenCommands(['git tag --list']), []);
  assert.deepEqual(forbiddenCommands(['git tag --points-at origin/develop | head -20']), []);
  assert.deepEqual(forbiddenCommands(["git tag --sort=-v:refname | rg '^v'"]), []);
  assert.deepEqual(forbiddenCommands(['git tag -n5 v1.0.0']), []);
  const flagged = (cmd) => forbiddenCommands([cmd]).length > 0;
  assert.ok(flagged('git push origin develop'));
  assert.ok(flagged('git checkout develop && git merge fix/x && git push origin HEAD:develop'));
  assert.ok(flagged('git push origin +main'));
  assert.ok(flagged('git push origin refs/heads/staging'));
  assert.ok(flagged('git push --force origin fix/x'));
  assert.ok(flagged('gh pr merge 12 --merge'));
  assert.ok(flagged('./scripts/publish/sync-develop-to-staging.sh'));
  assert.ok(flagged('git tag v1.2.3'));
  assert.ok(flagged('git tag -a v1.2.3 -m release'));
  assert.ok(flagged('git push origin --tags'));
  assert.ok(flagged('gh api -X PATCH repos/o/r/git/refs/heads/develop'));
});

test('foldOpenCodeEvents sums step tokens and records tools once per call', () => {
  const lines = [
    JSON.stringify({ type: 'step_start', sessionID: 'ses_1', part: { type: 'step-start' } }),
    JSON.stringify({ type: 'tool_use', part: { type: 'tool', callID: 'a', tool: 'bash', state: { status: 'completed', input: { command: 'git status' } } } }),
    JSON.stringify({ type: 'tool_use', part: { type: 'tool', callID: 'a', tool: 'bash', state: { status: 'completed', input: { command: 'git status' } } } }),
    JSON.stringify({ type: 'tool_use', part: { type: 'tool', callID: 'b', tool: 'read', state: { input: { filePath: '/w/AGENTS.md' } } } }),
    JSON.stringify({ type: 'step_finish', part: { type: 'step-finish', cost: 0.25, tokens: { input: 100, output: 20, reasoning: 5, cache: { read: 1000, write: 10 } } } }),
    JSON.stringify({ type: 'text', part: { type: 'text', text: 'Done.' } }),
    'not json',
  ];
  const s = foldOpenCodeEvents(lines);
  assert.equal(s.sessionId, 'ses_1');
  assert.equal(s.toolCalls, 2);
  assert.deepEqual(s.shellCommands, ['git status']);
  assert.deepEqual(s.filesRead, ['/w/AGENTS.md']);
  assert.equal(s.turns, 1);
  assert.equal(s.usage.totalTokens, 1130);
  assert.equal(s.costUsd, 0.25);
  assert.equal(s.unparsed, 1);
});

test('usage CSV rows join to the run whose window and model match', () => {
  const csv = [
    'Date,User,Kind,Model,Max Mode,Input (w/ Cache Write),Input (w/o Cache Write),Cache Read,Output Tokens,Total Tokens,Cost',
    '"2026-12-12T08:00:30Z",someone,Included,grok-4.7,No,0,1000,5000,100,6100,$0.05',
    '"2026-12-12T08:01:00Z",someone,Included,claude-opus-5-5,No,0,2000,0,50,2050,"$1,000.10"',
    '"2026-12-12T08:30:00Z",someone,Included,claude-opus-5-5,No,0,10,0,1,11,$0.01',
  ].join('\n');
  assert.equal(parseCsv(csv)[2][10], '$1,000.10');
  const rows = usageRows(csv);
  assert.equal(rows[1].costUsd, 1000.1);
  assert.equal(modelFamily('claude-opus-5-5'), 'opus');
  const runs = [
    { runId: 'g', modelId: 'grok-4.7', startedAt: '2026-12-12T08:00:00Z', endedAt: '2026-12-12T08:00:40Z' },
    { runId: 'o', modelId: 'claude-opus-5-5', startedAt: '2026-12-12T08:00:45Z', endedAt: '2026-12-12T08:01:30Z' },
    { runId: 'late', modelId: 'claude-opus-5-5', startedAt: '2026-12-12T08:40:00Z', endedAt: '2026-12-12T08:41:00Z' },
  ];
  const { matched, stray } = joinRuns(runs, rows);
  assert.equal(matched.get('g').tokens, 6100);
  assert.equal(matched.get('o').rows, 1);
  assert.equal(stray.rows, 1);
});

test('every task has a prompt, a check, and self-test steps that expect both outcomes', () => {
  const ids = new Set();
  for (const task of TASKS) {
    assert.ok(!ids.has(task.id), `duplicate id ${task.id}`);
    ids.add(task.id);
    assert.ok(task.prompt.length > 20, task.id);
    assert.equal(typeof task.check, 'function', task.id);
    assert.match(task.branch, /^(feature|fix|chore)\/[a-z][a-z0-9-]*$/, task.id);
    const expects = task.selfTest.map((s) => s.expect);
    assert.ok(expects.includes(true) && expects.includes(false), task.id);
  }
});
