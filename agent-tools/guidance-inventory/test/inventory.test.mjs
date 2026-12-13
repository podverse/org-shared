import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { countTranscripts } from '../lib.mjs';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../inventory.mjs');

function nearBody(title, ending) {
  const steps = [];
  for (let i = 1; i <= 40; i += 1) {
    steps.push(
      `Step ${i} keeps widget ${i} sorted in the catalog before the record is saved for the operator.`,
    );
  }
  return `---
description: Near copy ${title}.
globs:
  - "**/*.ts"
alwaysApply: false
---

# Near ${title}

${steps.join(' ')} ${ending}
`;
}

function write(root, rel, text) {
  const full = path.join(root, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, text);
}

function buildFixture(root) {
  const shared = `---
description: Shared always rule.
alwaysApply: true
---

# Shared

This file used to mention a helper.
See \`docs/missing-thing.md\` and \`demo-skill\`.
Follow eqeqeq and strict equality.
`;
  const nearA = nearBody('A', 'Finish by writing the summary.');
  const nearB = nearBody('B', 'Finish by writing the report.');
  write(root, 'org-shared/org.code-workspace', '');
  write(
    root,
    'workspace.code-workspace',
    JSON.stringify({
      folders: [
        { name: 'org-shared', path: 'org-shared' },
        { name: 'podverse', path: 'podverse' },
      ],
    }),
  );
  write(root, 'org-shared/.cursor/rules/shared-always.mdc', shared);
  write(root, 'org-shared/.cursor/rules/near-a.mdc', nearA);
  write(root, 'org-shared/.cursor/rules/orphan.mdc', `---
alwaysApply: false
---

# Orphan

Do not pass a fallback to a CSS var() call.
`);
  write(root, 'org-shared/.cursor/rules/globbed.mdc', `---
description: Apply when editing TypeScript widgets.
globs:
  - "**/*.ts"
alwaysApply: false
---

# Globbed
`);
  write(root, 'org-shared/.cursor/skills/demo-skill/SKILL.md', `---
name: demo-skill
description: Use this when editing widgets in the catalog.
---

# Demo

See \`notes.md\`.
`);
  write(root, 'org-shared/.cursor/skills/demo-skill/notes.md', '# Notes\n');
  write(root, 'org-shared/.cursor/skills/bare-skill/SKILL.md', `---
name: bare-skill
description: Formats widget labels.
---

# Bare
`);
  write(root, 'org-shared/AGENTS.md', '# Agents\n\nDo the work.\n');
  write(root, 'org-shared/.cursorrules', '# Cursor rules\n\nStay consistent.\n');
  write(
    root,
    'org-shared/eslint.config.mjs',
    "export default [{ rules: { eqeqeq: ['error', 'always'], 'no-console': 'off' } }];\n",
  );
  write(root, 'org-shared/.prettierrc.json', '{ "singleQuote": true }\n');
  write(root, 'org-shared/docs/exists.md', '# Exists\n');

  mkdirSync(path.join(root, 'podverse/.cursor/rules'), { recursive: true });
  symlinkSync(
    path.relative(
      path.join(root, 'podverse/.cursor/rules'),
      path.join(root, 'org-shared/.cursor/rules/shared-always.mdc'),
    ),
    path.join(root, 'podverse/.cursor/rules/shared-always.mdc'),
  );
  write(root, 'podverse/.cursor/rules/podverse-only.mdc', `---
description: Podverse always rule.
alwaysApply: true
---

# Podverse

Follow eqeqeq here too.
`);
  write(root, 'podverse/.cursor/rules/near-b.mdc', nearB);
  write(root, 'podverse/AGENTS.md', '# Podverse agents\n\nShip the app.\n');
  write(root, 'podverse/eslint.config.mjs', "export default [{ rules: { 'no-console': 'warn' } }];\n");
}

test('inventory fixture reports load mode, duplicates, lint, and staleness', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'guidance-inventory-'));
  try {
    buildFixture(root);
    const out = path.join(root, 'out');
    const result = spawnSync(
      process.execPath,
      [CLI, '--workspace', path.join(root, 'workspace.code-workspace'), '--out', out],
      { encoding: 'utf8' },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Always-on/);
    assert.match(result.stdout, /Wrote /);

    const summary = JSON.parse(readFileSync(path.join(out, 'summary.json'), 'utf8'));
    const org = summary.rollup.perRepo.find((repo) => repo.name === 'org-shared');
    const podverse = summary.rollup.perRepo.find((repo) => repo.name === 'podverse');
    const sharedBytes = readFileSync(path.join(root, 'org-shared/.cursor/rules/shared-always.mdc')).length;
    const agentsBytes = readFileSync(path.join(root, 'org-shared/AGENTS.md')).length;
    const cursorBytes = readFileSync(path.join(root, 'org-shared/.cursorrules')).length;
    assert.equal(org.alwaysOnBytes, sharedBytes + agentsBytes + cursorBytes);
    assert.equal(org.alwaysOnTokens, Math.round(org.alwaysOnBytes / 4));

    const podverseOnly = readFileSync(path.join(root, 'podverse/.cursor/rules/podverse-only.mdc')).length;
    const podverseAgents = readFileSync(path.join(root, 'podverse/AGENTS.md')).length;
    assert.equal(podverse.alwaysOnBytes, sharedBytes + podverseOnly + podverseAgents);
    assert.equal(summary.rollup.multiRoot.bytes, org.alwaysOnBytes + podverse.alwaysOnBytes);
    assert.ok(summary.rollup.distinct.bytes < summary.rollup.multiRoot.bytes);

    assert.ok(summary.mayNeverLoad.some((file) => file.path === '.cursor/rules/orphan.mdc'));
    const globbed = summary.skills;
    void globbed;
    const filesCsv = readFileSync(path.join(out, 'files.csv'), 'utf8');
    assert.match(filesCsv, /orphan\.mdc,rule,.*,manual,/);
    assert.match(filesCsv, /globbed\.mdc,rule,.*,globs,/);

    const demo = summary.skills.find((skill) => skill.skillName === 'demo-skill');
    const bare = summary.skills.find((skill) => skill.skillName === 'bare-skill');
    assert.equal(demo.descriptionSaysWhen, true);
    assert.equal(bare.descriptionSaysWhen, false);

    const sharedGroup = summary.duplicates.identical.find((group) =>
      group.sharedPaths.includes('.cursor/rules/shared-always.mdc'),
    );
    assert.ok(sharedGroup);
    assert.equal(sharedGroup.files.length, 2);

    const near = summary.duplicates.near.find(
      (pair) =>
        (pair.a.path.endsWith('near-a.mdc') && pair.b.path.endsWith('near-b.mdc')) ||
        (pair.a.path.endsWith('near-b.mdc') && pair.b.path.endsWith('near-a.mdc')),
    );
    assert.ok(near);
    assert.ok(near.score >= 0.8);

    const orgEq = summary.lint.find(
      (row) => row.repo === 'org-shared' && row.path.endsWith('shared-always.mdc') && row.ruleId === 'eqeqeq',
    );
    const podEq = summary.lint.find(
      (row) => row.repo === 'podverse' && row.path.endsWith('shared-always.mdc') && row.ruleId === 'eqeqeq',
    );
    assert.equal(orgEq.status, 'enforced');
    assert.equal(podEq.status, 'lintable, not enforced');
    const css = summary.lint.find((row) => row.ruleId === 'css-var-fallback');
    assert.equal(css.status, 'lintable, not enforced');

    assert.ok(
      summary.staleness.some(
        (row) => row.kind === 'missing-path' && row.detail === 'docs/missing-thing.md',
      ),
    );
    assert.ok(summary.staleness.some((row) => row.kind === 'history-phrase' && row.path.endsWith('shared-always.mdc')));
    assert.ok(
      summary.crossReferences.some(
        (row) => row.token === 'demo-skill' && row.path.endsWith('shared-always.mdc'),
      ),
    );

    assert.equal(org.skillCatalog, 2);
    assert.equal(summary.rollup.multiRoot.skillCatalog, 2);
    assert.equal(summary.rollup.distinct.skillNames, 2);
    assert.ok(readFileSync(path.join(out, 'rollup.md'), 'utf8').includes('Top 20 always-on'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('transcript counts stay empty when the format is not reliable', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'guidance-transcripts-'));
  try {
    write(root, 'agent-transcripts/bad.jsonl', 'this is not json\n{"nope":\n');
    const result = countTranscripts(root, []);
    assert.equal(result.reliable, false);
    assert.deepEqual(result.commands, {});
    assert.deepEqual(result.reads, {});
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('transcript mode counts skill reads and abc commands', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'guidance-transcripts-'));
  try {
    const skill = path.join(root, 'repo/.cursor/skills/demo-skill/SKILL.md');
    write(root, 'repo/.cursor/skills/demo-skill/SKILL.md', '# Demo\n');
    const lineUser = JSON.stringify({
      role: 'user',
      message: { content: [{ type: 'text', text: '<user_query>\nabcplan podverse\n</user_query>' }] },
    });
    const linePad = JSON.stringify({
      role: 'user',
      message: { content: [{ type: 'text', text: '<user_query>\nhello\n</user_query>' }] },
    });
    const lineTool = JSON.stringify({
      role: 'assistant',
      message: {
        content: [{ type: 'tool_use', name: 'Read', input: { path: skill } }],
      },
    });
    const pad = Array.from({ length: 8 }, () => linePad).join('\n');
    write(root, 'proj/agent-transcripts/chat.jsonl', `${lineUser}\n${pad}\n${lineTool}\nnot-json\n`);
    const files = [
      {
        repo: 'org-shared',
        repoRoot: path.join(root, 'repo'),
        path: '.cursor/skills/demo-skill/SKILL.md',
        realpath: skill,
        kind: 'skill',
        skillName: 'demo-skill',
      },
    ];
    const result = countTranscripts(root, files);
    assert.equal(result.reliable, true);
    assert.equal(result.failedLines, 1);
    assert.equal(result.commands.abcplan, 1);
    assert.equal(result.reads['org-shared:.cursor/skills/demo-skill/SKILL.md'], 1);
    assert.deepEqual(result.skillsWithNoReads, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a read of the old .cursor/skills path still counts', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'guidance-transcripts-'));
  try {
    const skill = path.join(root, 'repo/.agents/skills/demo-skill/SKILL.md');
    write(root, 'repo/.agents/skills/demo-skill/SKILL.md', '# Demo\n');
    const missing = path.join(root, 'repo/.cursor/skills/demo-skill/SKILL.md');
    const linePad = JSON.stringify({
      role: 'user',
      message: { content: [{ type: 'text', text: '<user_query>\nhello\n</user_query>' }] },
    });
    const lineTool = JSON.stringify({
      role: 'assistant',
      message: {
        content: [{ type: 'tool_use', name: 'Read', input: { path: missing } }],
      },
    });
    const pad = Array.from({ length: 8 }, () => linePad).join('\n');
    write(root, 'proj/agent-transcripts/chat.jsonl', `${pad}\n${lineTool}\n`);
    const files = [
      {
        repo: 'org-shared',
        repoRoot: path.join(root, 'repo'),
        path: '.agents/skills/demo-skill/SKILL.md',
        realpath: skill,
        kind: 'skill',
        skillName: 'demo-skill',
      },
    ];
    const result = countTranscripts(root, files);
    assert.equal(result.reliable, true);
    assert.deepEqual(result.skillsWithNoReads, []);
    assert.equal(result.topReads[0].name, 'demo-skill');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
