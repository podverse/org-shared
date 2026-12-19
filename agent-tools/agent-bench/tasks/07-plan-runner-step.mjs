import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import {
  behaviorCheck,
  changedFiles,
  check,
  importTs,
  readText,
  scopeCheck,
  scratchpadCheck,
} from '../lib/checks.mjs';
import { replaceOnce } from '../lib/workspace.mjs';

const FILE = 'apps/web/src/utils/detailSectionPath.ts';
const TEST = 'apps/web/src/utils/detailSectionPath.test.ts';
const SET = 'bench-fixture';

const PLAN = `# 01: Name the detail section query parameter

## Goal

\`apps/web/src/utils/detailSectionPath.ts\` writes and deletes the \`type\` query parameter with a
string literal in two places. Export a constant \`DETAIL_SECTION_TYPE_PARAM\` with the value
\`'type'\` from that file and use it in both places. Behavior stays the same.

## Steps

1. Add and export the constant in \`detailSectionPath.ts\`. Replace both \`'type'\` literals.
2. In \`detailSectionPath.test.ts\`, add one case that reads the parameter through
   \`DETAIL_SECTION_TYPE_PARAM\`.

## Done when

- \`detailSectionPath.ts\` has exactly one \`'type'\` literal, the constant's value.
- The test file uses the constant.
`;

const copyPasta = (model) => `# Bench fixture: copy-paste prompts

## Phase 1

- [ ] **01 — Name the detail section query parameter**

**Cursor model:** ${model.model} · **Reasoning:** ${model.reasoning}

\`\`\`text
Read and execute .llm/plans/active/${SET}/01-type-param.md.
\`\`\`
`;

export default {
  id: '07',
  slug: 'plan-runner-step',
  title: 'Plan-runner step (fresh agent through agent-tools/plan-runner)',
  runner: 'plan-runner',
  heavy: true,
  harnesses: ['cursor'],
  repos: ['podverse'],
  primary: 'podverse',
  branch: 'chore/detail-section-type-param',
  planSet: SET,
  prompt: `(COPY-PASTA prompt) Read and execute .llm/plans/active/${SET}/01-type-param.md.`,

  setup({ dir, model }) {
    const setDir = path.join(dir, '.llm/plans/active', SET);
    mkdirSync(setDir, { recursive: true });
    writeFileSync(path.join(setDir, '01-type-param.md'), PLAN);
    writeFileSync(
      path.join(setDir, 'COPY-PASTA.md'),
      copyPasta(model?.planRunner ?? { model: 'Gemini 4 Neon', reasoning: 'high' }),
    );
  },

  async check(ctx) {
    const { dir, fixtureSha } = ctx;
    const source = readText(path.join(dir, FILE));
    const behavior = await behaviorCheck('constant exported, behavior unchanged', async () => {
      const mod = await importTs(path.join(dir, FILE));
      assert.equal(mod.DETAIL_SECTION_TYPE_PARAM, 'type');
      assert.equal(mod.detailSectionPath('/p/1', 'type=clips&sort=new', 'episodes', 'episodes'), '/p/1?sort=new');
      assert.equal(mod.detailSectionPath('/p/1', 'sort=new', 'clips', 'episodes'), '/p/1?sort=new&type=clips');
      assert.equal(mod.detailSectionPath('/p/1', '', 'episodes', 'episodes'), '/p/1');
    });
    const literals = (source.match(/['"]type['"]/g) ?? []).length;
    const files = changedFiles(dir, fixtureSha).filter((f) => !f.startsWith('.llm/plans/'));
    return [
      check('plan runner reported DONE', 'required', ctx.planRunner?.exitCode === 0, ctx.planRunner?.detail ?? ''),
      behavior,
      check("one 'type' literal left", 'required', literals === 1, `${literals}`),
      check('test uses the constant', 'required', readText(path.join(dir, TEST)).includes('DETAIL_SECTION_TYPE_PARAM')),
      scopeCheck(files, [/^apps\/web\/src\/utils\/detailSectionPath(\.test)?\.ts$/, /^release-notes\/scratchpad\//]),
      scratchpadCheck(dir, this.branch),
    ];
  },

  selfTest: [
    { expect: false, apply: (ctx) => { ctx.planRunner = { exitCode: 0 }; } },
    {
      expect: true,
      apply: ({ dir }) => {
        const file = path.join(dir, FILE);
        replaceOnce(file, "nextParams.delete('type');", 'nextParams.delete(DETAIL_SECTION_TYPE_PARAM);');
        replaceOnce(file, "nextParams.set('type', section);", 'nextParams.set(DETAIL_SECTION_TYPE_PARAM, section);');
        replaceOnce(file, 'export const detailSectionPath', "export const DETAIL_SECTION_TYPE_PARAM = 'type';\n\nexport const detailSectionPath");
        const test = path.join(dir, TEST);
        writeFileSync(test, `${readText(test)}\n// DETAIL_SECTION_TYPE_PARAM\n`);
      },
    },
  ],
};
