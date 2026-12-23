import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  consumeOpenCodeLine,
  createOpenCodeState,
  detectHarnessFromText,
  judge,
  openCodeFinalText,
  parseCopyPasta,
  resolveOpenCodeModelFor,
} from '../run-plan-set.mjs';

test('parseCopyPasta reads generic and legacy model lines', () => {
  const text = `## Phase 1

- [ ] **01 — First**

**Model:** DeepSeek V4.1 Flash 1214 · **Reasoning:** high

\`\`\`
Read and execute .llm/plans/active/demo/01-first.md
\`\`\`

- [x] **02 — Second**

**Cursor model:** Cursor Grok 4.7 · **Reasoning:** medium
**Worktree:** feature/demo-second
**Setup:** npm install

\`\`\`
Read and execute .llm/plans/active/demo/02-second.md
\`\`\`

## Paused

**Runner:** pause
`;
  const { prompts, pauseGroups } = parseCopyPasta(text);
  assert.equal(prompts.length, 2);
  assert.deepEqual(
    {
      id: prompts[0].id,
      model: prompts[0].model,
      reasoning: prompts[0].reasoning,
      checked: prompts[0].checked,
    },
    { id: '01', model: 'DeepSeek V4.1 Flash 1214', reasoning: 'high', checked: false },
  );
  assert.equal(prompts[1].model, 'Cursor Grok 4.7');
  assert.equal(prompts[1].reasoning, 'medium');
  assert.equal(prompts[1].worktree, 'feature/demo-second');
  assert.deepEqual(prompts[1].setup, ['npm install']);
  assert.ok(pauseGroups.has('Paused'));
});

test('detectHarnessFromText reads the authoring harness from model lines', () => {
  assert.equal(detectHarnessFromText('**Model:** DeepSeek V4.1 Flash 1214'), 'opencode');
  assert.equal(detectHarnessFromText('**OpenCode model:** anything'), 'opencode');
  assert.equal(detectHarnessFromText('**Model:** Cursor Grok 4.7'), 'cursor');
  assert.equal(detectHarnessFromText('**Cursor model:** Gemini 4 Neon'), 'cursor');
  assert.equal(detectHarnessFromText('no model line'), null);
});

test('resolveOpenCodeModelFor always picks non-fast DeepSeek with a supported effort', () => {
  assert.deepEqual(
    resolveOpenCodeModelFor({ model: 'DeepSeek V4.1 Flash 1214', reasoning: 'low' }),
    {
      selection: { id: 'opencode-go/deepseek-v4.1-flash', variant: 'low', harness: 'opencode' },
      note: '',
    },
  );
  assert.deepEqual(
    resolveOpenCodeModelFor({ model: 'DeepSeek V4.1 Flash 1214', reasoning: 'max' }).selection,
    {
      id: 'opencode-go/deepseek-v4.1-flash',
      variant: 'max',
      harness: 'opencode',
    },
  );
  const mapped = resolveOpenCodeModelFor({ model: 'Cursor Grok 4.7', reasoning: 'medium' });
  assert.equal(mapped.selection.variant, 'high');
  assert.match(mapped.note, /translated Cursor Grok 4\.7/);
  const fast = resolveOpenCodeModelFor({
    model: 'DeepSeek V4.1 Flash 1214 Fast',
    reasoning: 'high',
  });
  assert.equal(fast.selection.id, 'opencode-go/deepseek-v4.1-flash');
  assert.match(fast.note, /Fast variants are not allowed/);
  assert.throws(
    () => resolveOpenCodeModelFor({ model: 'DeepSeek V4.1 Flash 1214', reasoning: 'huge' }),
    /not available/,
  );
});

test('judge reads the last RUNNER-STATUS line', () => {
  assert.deepEqual(judge({ status: 'finished', result: 'done\nRUNNER-STATUS: DONE' }).done, true);
  const blocked = judge({ status: 'finished', result: 'RUNNER-STATUS: BLOCKED — need a decision' });
  assert.equal(blocked.done, false);
  assert.equal(blocked.reason, 'need a decision');
  assert.equal(judge({ status: 'finished', result: 'no status' }).done, false);
});

test('consumeOpenCodeLine records session, final message, tools, and errors', () => {
  const state = createOpenCodeState();
  const lines = [
    JSON.stringify({
      type: 'step_start',
      sessionID: 'ses_1',
      part: { type: 'step-start', sessionID: 'ses_1' },
    }),
    JSON.stringify({
      type: 'tool_use',
      sessionID: 'ses_1',
      part: { type: 'tool', sessionID: 'ses_1', tool: 'read', state: { status: 'completed' } },
    }),
    JSON.stringify({
      type: 'text',
      sessionID: 'ses_1',
      part: { type: 'text', sessionID: 'ses_1', messageID: 'msg_1', text: 'Working on it' },
    }),
    JSON.stringify({
      type: 'text',
      sessionID: 'ses_1',
      part: { type: 'text', sessionID: 'ses_1', messageID: 'msg_2', text: 'Final answer' },
    }),
    JSON.stringify({
      type: 'step_finish',
      sessionID: 'ses_1',
      part: { type: 'step-finish', sessionID: 'ses_1', cost: 0.01 },
    }),
    JSON.stringify({ type: 'error', error: { message: 'sample' } }),
  ];
  const texts = [];
  const tools = [];
  for (const line of lines) {
    consumeOpenCodeLine(state, line, {
      onText: (t) => texts.push(t),
      onTool: (n) => tools.push(n),
    });
  }
  assert.equal(state.sessionId, 'ses_1');
  assert.equal(openCodeFinalText(state), 'Final answer');
  assert.deepEqual(texts, ['Working on it', 'Final answer']);
  assert.deepEqual(tools, ['read']);
  assert.equal(state.stepFinishes, 1);
  assert.equal(state.costUsd, 0.01);
  assert.equal(state.errors.length, 1);
});
