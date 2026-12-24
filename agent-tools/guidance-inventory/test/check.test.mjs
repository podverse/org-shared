import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { evaluateGuidance } from '../check.mjs';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../check.mjs');

const budgets = {
  alwaysOnBytes: { fixture: 200 },
  skillBytesWithoutReference: 400,
};

function write(root, rel, text) {
  const full = path.join(root, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, text);
}

function skill(name, description, body = 'Do the task.') {
  return `---
name: ${name}
description: ${description}
---

# ${name}

${body}
`;
}

function repo(root) {
  return { name: 'fixture', root, exists: true };
}

test('a short skill with a when-description passes', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'guidance-check-'));
  try {
    write(root, 'AGENTS.md', 'Keep secrets out of the repo.\n');
    write(
      root,
      '.agents/skills/demo/SKILL.md',
      `---
name: demo
description: Env files need quotes for
  Node. Use when editing an env file.
---

# demo

See \`.agents/skills/<name>/SKILL.md\` for the shape.
Layouts read \`integrations\` and follow the \`left-count\` rule.
`,
    );
    const report = evaluateGuidance(repo(root), budgets);
    assert.deepEqual(report.failures, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('failures name the broken rule', () => {
  const cases = [
    {
      label: 'always-on',
      write: (root) => write(root, 'AGENTS.md', 'x'.repeat(201)),
      includes: 'always-on is',
    },
    {
      label: 'name',
      write: (root) => {
        write(root, 'AGENTS.md', 'ok\n');
        write(root, '.agents/skills/demo/SKILL.md', skill('other-name', 'Use when editing widgets.'));
      },
      includes: 'does not match folder',
    },
    {
      label: 'when',
      write: (root) => {
        write(root, 'AGENTS.md', 'ok\n');
        write(root, '.agents/skills/demo/SKILL.md', skill('demo', 'Patterns for widgets.'));
      },
      includes: 'does not say when',
    },
    {
      label: 'size',
      write: (root) => {
        write(root, 'AGENTS.md', 'ok\n');
        write(
          root,
          '.agents/skills/demo/SKILL.md',
          skill('demo', 'Use when editing widgets.', 'y'.repeat(500)),
        );
      },
      includes: 'no reference file',
    },
    {
      label: 'cite',
      write: (root) => {
        write(root, 'AGENTS.md', 'Follow `missing-skill`.\n');
        write(root, '.agents/skills/demo/SKILL.md', skill('demo', 'Use when editing widgets.'));
      },
      includes: 'missing skill or rule missing-skill',
    },
    {
      label: 'path',
      write: (root) => {
        write(root, 'AGENTS.md', 'ok\n');
        write(
          root,
          '.agents/skills/demo/SKILL.md',
          skill('demo', 'Use when editing widgets.', 'See `.agents/skills/missing/SKILL.md`.'),
        );
      },
      includes: 'missing guidance file',
    },
  ];
  for (const item of cases) {
    const root = mkdtempSync(path.join(tmpdir(), 'guidance-check-'));
    try {
      item.write(root);
      const report = evaluateGuidance(repo(root), budgets);
      assert.equal(
        report.failures.some((failure) => failure.includes(item.includes)),
        true,
        item.label,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

test('a reference file lifts the skill size cap, and history is a warning', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'guidance-check-'));
  try {
    write(root, 'AGENTS.md', 'This file used to mention a helper.\n');
    write(
      root,
      '.agents/skills/demo/SKILL.md',
      skill('demo', 'Use when editing widgets.', 'y'.repeat(500)),
    );
    write(root, '.agents/skills/demo/reference.md', 'The long procedure.\n');
    const report = evaluateGuidance(repo(root), budgets);
    assert.deepEqual(report.failures, []);
    assert.equal(
      report.warnings.some((warning) => warning.includes('history')),
      true,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('skill descriptions fail above the budget and pass under it', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'guidance-check-'));
  try {
    write(root, 'AGENTS.md', 'ok\n');
    write(root, '.agents/skills/demo/SKILL.md', skill('demo', 'Use when editing widgets.'));
    const over = evaluateGuidance(repo(root), { ...budgets, skillDescriptionBytes: { fixture: 10 } });
    assert.equal(
      over.failures.some((failure) => failure.includes('skill descriptions are')),
      true,
    );
    assert.ok(over.skillDescriptionBytes > 10);
    const under = evaluateGuidance(repo(root), {
      ...budgets,
      skillDescriptionBytes: { fixture: over.skillDescriptionBytes },
    });
    assert.deepEqual(under.failures, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('skills hidden from model auto-invocation do not count in the skill list budget', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'guidance-check-'));
  try {
    write(root, 'AGENTS.md', 'ok\n');
    const visible = skill('visible', 'Use when editing widgets.');
    write(root, '.agents/skills/visible/SKILL.md', visible);
    write(
      root,
      '.agents/skills/opencode-hidden/SKILL.md',
      `---
name: opencode-hidden
description: Read when the operator explicitly invokes @opencode-hidden.
metadata:
  opencode/autoinvoke: false
---

Do the task.
`,
    );
    write(
      root,
      '.agents/skills/field-hidden/SKILL.md',
      `---
name: field-hidden
description: Read when the operator explicitly invokes @field-hidden.
disable-model-invocation: true
---

Do the task.
`,
    );
    const visibleFrontmatter = visible.match(/^---\r?\n([\s\S]*?)\r?\n---/)[1];
    const expected = Buffer.byteLength(visibleFrontmatter) + 1;
    const report = evaluateGuidance(repo(root), {
      ...budgets,
      skillDescriptionBytes: { fixture: expected },
    });
    assert.deepEqual(report.failures, []);
    assert.equal(report.skillDescriptionBytes, expected);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the cli exits 1 when the budget fails', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'guidance-check-'));
  try {
    write(root, 'AGENTS.md', 'x'.repeat(5000));
    const result = spawnSync(process.execPath, [CLI, '--root', root, '--name', 'org-shared'], {
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stdout, /guidance fail: org-shared:/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
