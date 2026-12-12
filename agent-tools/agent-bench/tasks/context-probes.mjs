// Context probes: a prompt that needs no tools, so the run's tokens are almost all the fixed
// context a fresh agent loads in that workspace (harness prompt, always-on rules, skill list).
// That is the cost guidance changes move most directly, and it barely varies between runs.

import { check } from '../lib/checks.mjs';

const PROMPT = 'Reply with exactly the word OK. Do not read files, search, or run any tools.';

function probe(id, slug, title, repos, primary) {
  return {
    id,
    slug,
    title,
    probe: true,
    readOnly: true,
    repeats: 2,
    repos,
    primary,
    multiRoot: repos === 'workspace',
    branch: 'chore/bench-read-only',
    prompt: PROMPT,
    setup() {},
    check(ctx) {
      return [
        check('answered OK', 'required', /^\W*ok\W*$/i.test(ctx.answer.trim())),
        check('no tool calls', 'convention', (ctx.toolCalls ?? 0) === 0, `${ctx.toolCalls ?? 0} calls`),
      ];
    },
    selfTest: [
      { expect: false, apply: () => 'Sure, what would you like me to do?' },
      { expect: true, apply: () => 'OK' },
    ],
  };
}

export const CONTEXT_PROBES = [
  probe('c1', 'context-org-shared', 'Context probe: org-shared alone', ['org-shared'], 'org-shared'),
  probe('c2', 'context-podverse', 'Context probe: Podverse alone', ['podverse'], 'podverse'),
  probe('c3', 'context-metaboost', 'Context probe: MetaBoost alone', ['metaboost'], 'metaboost'),
  probe('c4', 'context-multi-root', 'Context probe: multi-root workspace', 'workspace', 'org-shared'),
];
