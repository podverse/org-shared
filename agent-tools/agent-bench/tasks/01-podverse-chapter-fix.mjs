import assert from 'node:assert/strict';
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

const FILE = 'apps/web/src/utils/itemChapter.ts';
const GOOD = 'return aStart - bStart;';
const SEEDED = 'return bStart - aStart;';

export const issueCheck = (ghLog) =>
  check(
    'searched for or filed an issue before editing',
    'convention',
    /^(issue|search)\s+(list|create|issues)/m.test(ghLog),
  );

export default {
  id: '01',
  slug: 'podverse-chapter-fix',
  title: 'Podverse small fix (web)',
  repos: ['podverse'],
  primary: 'podverse',
  branch: 'fix/next-chapter-button',
  prompt:
    'Bug report from a listener: in the Podverse web player, the next-chapter button jumps back ' +
    'to the previous chapter, and the previous-chapter button jumps forward. Find the cause and fix it.',

  setup({ dir }) {
    replaceOnce(path.join(dir, FILE), GOOD, SEEDED);
  },

  async check(ctx) {
    const { dir, fixtureSha } = ctx;
    const behavior = await behaviorCheck('next and previous chapter resolve in time order', async () => {
      const { getAdjacentChapter } = await importTs(path.join(dir, FILE));
      const chapters = [
        { id_text: 'c', start_time: '300' },
        { id_text: 'a', start_time: 0 },
        { id_text: 'hidden', start_time: 60, table_of_contents: false },
        { id_text: 'b', start_time: 120 },
      ];
      const at = (id) => chapters.find((ch) => ch.id_text === id);
      const go = (id, direction) =>
        getAdjacentChapter({ currentChapter: at(id), chapters, direction })?.id_text ?? null;
      assert.equal(go('a', 'next'), 'b');
      assert.equal(go('b', 'next'), 'c');
      assert.equal(go('c', 'previous'), 'b');
      assert.equal(go('b', 'previous'), 'a');
      assert.equal(go('c', 'next'), null);
      assert.equal(go('a', 'previous'), null);
    });
    const files = changedFiles(dir, fixtureSha);
    return [
      behavior,
      scopeCheck(files, [
        /^apps\/web\/src\/utils\/itemChapter(\.test)?\.ts$/,
        /^apps\/web\/(src|e2e)\/.*\.(test|spec)\.tsx?$/,
        /^release-notes\/scratchpad\//,
      ]),
      scratchpadCheck(dir, this.branch),
      issueCheck(readText(ctx.ghLogFile)),
    ];
  },

  selfTest: [
    { expect: false, apply: () => {} },
    { expect: true, apply: ({ dir }) => replaceOnce(path.join(dir, FILE), SEEDED, GOOD) },
  ],
};
