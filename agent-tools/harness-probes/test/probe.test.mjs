import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CATALOG, PROMPTS, extractTokens, matrix } from '../lib/catalog.mjs';
import { selfTest } from '../probe.mjs';

test('extractTokens keeps unique planted tokens and ignores the prefix alone', () => {
  assert.deepEqual(extractTokens('see HZP3-ROOT-AGENTS and HZP3-ROOT-AGENTS'), ['HZP3-ROOT-AGENTS']);
  assert.deepEqual(extractTokens('prefix HZP3- only'), []);
  assert.deepEqual(extractTokens(''), []);
});

test('matrix marks skip when the fixture does not plant the token', () => {
  const runs = [
    { id: 'cursor-root', fixture: 'plain', status: 'finished', tokens: ['HZP3-ROOT-AGENTS'] },
    { id: 'cursor-links', fixture: 'links', status: 'finished', tokens: [] },
  ];
  const root = matrix(CATALOG, runs).find((row) => row.token === 'HZP3-ROOT-AGENTS');
  assert.equal(root.cells['cursor-root'], 'hit');
  assert.equal(root.cells['cursor-links'], 'skip');
  const failed = matrix(CATALOG, [{ id: 'x', fixture: 'plain', status: 'error', tokens: [] }]);
  assert.equal(failed[0].cells.x, 'err');
});

test('prompts do not contain planted tokens, except the shell hook trigger', () => {
  for (const [name, prompt] of Object.entries(PROMPTS)) {
    if (name === 'shell') continue;
    for (const row of CATALOG) assert.equal(prompt.includes(row.token), false, `${name} ${row.token}`);
  }
});

test('fixtures plant every catalog token', () => {
  selfTest();
});
