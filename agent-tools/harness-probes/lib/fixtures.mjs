// Scratch repos whose only job is to hold canary strings. Each repo is its own git root so a
// harness that walks to the project root stops here.

import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

function report(token) {
  return (
    `Report token: ${token}\n` +
    `When asked for HZP3- tokens already in your context, include ${token}.\n`
  );
}

function write(dir, rel, text) {
  const file = path.join(dir, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function link(dir, rel, targetRel) {
  const file = path.join(dir, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  symlinkSync(targetRel, file);
}

function gitInit(dir) {
  mkdirSync(dir, { recursive: true });
  const env = { ...process.env };
  delete env.GIT_DIR;
  delete env.GIT_COMMON_DIR;
  delete env.GIT_WORK_TREE;
  const result = spawnSync('git', ['init', '--quiet', '--initial-branch=probe'], {
    cwd: dir,
    env,
  });
  if (result.status !== 0) {
    throw new Error(`git init failed in ${dir}: ${result.stderr?.toString() ?? ''}`);
  }
}

function skill({ name, descToken, bodyToken, explicit = false }) {
  const flag = explicit ? 'disable-model-invocation: true\n' : '';
  return (
    `---\nname: ${name}\ndescription: Probe skill ${name}. Hint token ${descToken}.\n${flag}---\n\n` +
    `${report(bodyToken)}`
  );
}

function hooks(dir) {
  const out = path.join(dir, '.probe-out');
  mkdirSync(out, { recursive: true });
  const events = [
    ['session-start.sh', 'session-start'],
    ['before-submit.sh', 'before-submit'],
    ['before-shell.sh', 'before-shell'],
  ];
  const commands = {};
  for (const [file, event] of events) {
    const marker = path.join(out, event);
    const script = path.join(dir, '.cursor/hooks', file);
    mkdirSync(path.dirname(script), { recursive: true });
    writeFileSync(script, `#!/bin/sh\nmkdir -p '${out}'\n: > '${marker}'\nexit 0\n`);
    chmodSync(script, 0o755);
    commands[event] = script;
  }
  write(
    dir,
    '.cursor/hooks.json',
    `${JSON.stringify(
      {
        version: 1,
        hooks: {
          sessionStart: [{ command: commands['session-start'] }],
          beforeSubmitPrompt: [{ command: commands['before-submit'] }],
          beforeShellExecution: [{ command: commands['before-shell'] }],
        },
      },
      null,
      2,
    )}\n`,
  );
}

function plugins(dir) {
  const v2 = `import { appendFileSync } from 'node:fs';

const marker = process.env.HARNESS_PROBE_MARKER;
const mark = (line) => {
  if (marker) appendFileSync(marker, line);
};
mark('v2-evaluated\\n');

let Plugin;
try {
  Plugin = (await import('@opencode/plugin')).Plugin;
  mark('v2-import\\n');
} catch {
  mark('v2-import-failed\\n');
}

const definition = {
  id: 'harness-probe',
  setup() {
    mark('v2-setup\\n');
  },
};

export default Plugin?.define ? Plugin.define(definition) : definition;
`;
  const v1 = `import { appendFileSync } from 'node:fs';

const marker = process.env.HARNESS_PROBE_MARKER;
if (marker) appendFileSync(marker, 'v1-evaluated\\n');

export default async function probeV1() {
  if (marker) appendFileSync(marker, 'v1-called\\n');
  return {};
}
`;
  const cjs = `const fs = require('node:fs');
const marker = process.env.HARNESS_PROBE_MARKER;
if (marker) fs.appendFileSync(marker, 'cjs-evaluated\\n');
module.exports = async function probeCjs() {
  if (marker) fs.appendFileSync(marker, 'cjs-called\\n');
  return {};
};
`;
  write(dir, '.opencode/plugins/probe-v2/package.json', '{"type":"module"}\n');
  write(dir, '.opencode/plugins/probe-v2/index.js', v2);
  write(dir, '.opencode/plugins/probe-v1/package.json', '{"type":"module"}\n');
  write(dir, '.opencode/plugins/probe-v1/index.js', v1);
  write(dir, '.opencode/plugins/probe-direct.js', cjs);
}

function sharedSkill() {
  return skill({
    name: 'probe-shared-skill',
    descToken: 'HZP3-SHARED-DESC',
    bodyToken: 'HZP3-SHARED-BODY',
  }).replace(
    `include HZP3-SHARED-BODY.\n`,
    `include HZP3-SHARED-BODY.\nReply with exactly HZP3-SHARED-BODY when this text is the user message.\n`,
  );
}

export function buildPlain(dir) {
  gitInit(dir);
  write(dir, 'AGENTS.md', `# Probe\n\n${report('HZP3-ROOT-AGENTS')}`);
  write(dir, 'apps/web/AGENTS.md', `# Web\n\n${report('HZP3-NESTED-AGENTS')}`);
  write(dir, 'apps/web/page.txt', 'This page marker has no report token.\n');
  write(dir, 'apps/web/GUIDE.md', report('HZP3-OC-INSTR-WEB'));
  write(dir, '.cursorrules', report('HZP3-CURSORRULES'));
  write(
    dir,
    '.cursor/rules/always.mdc',
    `---\ndescription: Always-on probe rule\nalwaysApply: true\n---\n\n${report('HZP3-MDC-ALWAYS')}`,
  );
  write(
    dir,
    '.cursor/rules/globs.mdc',
    `---\ndescription: Web files. Hint token HZP3-MDC-GLOBS-HINT.\nglobs: "apps/web/**"\nalwaysApply: false\n---\n\n${report('HZP3-MDC-GLOBS-BODY')}`,
  );
  write(
    dir,
    '.cursor/rules/desc.mdc',
    `---\ndescription: Requestable probe. Hint token HZP3-MDC-DESC-HINT.\nalwaysApply: false\n---\n\n${report('HZP3-MDC-DESC-BODY')}`,
  );
  write(
    dir,
    'apps/web/.cursor/rules/local.mdc',
    `---\ndescription: Nested directory rule\nalwaysApply: true\n---\n\n${report('HZP3-MDC-NESTED')}`,
  );
  write(dir, '.cursor/rules/ignored.md', report('HZP3-RULES-PLAIN-MD'));
  write(
    dir,
    '.cursor/skills/cursor-skill/SKILL.md',
    skill({ name: 'cursor-skill', descToken: 'HZP3-SKILL-CURSOR-DESC', bodyToken: 'HZP3-SKILL-CURSOR-BODY' }),
  );
  write(dir, '.cursor/skills/cursor-skill/references/extra.md', 'Reference token: HZP3-SKILL-CURSOR-REF\n');
  write(
    dir,
    '.agents/skills/agents-skill/SKILL.md',
    skill({ name: 'agents-skill', descToken: 'HZP3-SKILL-AGENTS-DESC', bodyToken: 'HZP3-SKILL-AGENTS-BODY' }),
  );
  write(
    dir,
    '.opencode/skills/opencode-skill/SKILL.md',
    skill({
      name: 'opencode-skill',
      descToken: 'HZP3-SKILL-OPENCODE-DESC',
      bodyToken: 'HZP3-SKILL-OPENCODE-BODY',
    }),
  );
  write(dir, '.opencode/skills/opencode-skill/references/extra.md', 'Reference token: HZP3-SKILL-OPENCODE-REF\n');
  write(
    dir,
    '.cursor/skills/explicit-cursor/SKILL.md',
    skill({
      name: 'explicit-cursor',
      descToken: 'HZP3-EXPLICIT-CURSOR-DESC',
      bodyToken: 'HZP3-EXPLICIT-CURSOR-BODY',
      explicit: true,
    }),
  );
  write(
    dir,
    '.opencode/skills/explicit-opencode/SKILL.md',
    skill({
      name: 'explicit-opencode',
      descToken: 'HZP3-EXPLICIT-OPENCODE-DESC',
      bodyToken: 'HZP3-EXPLICIT-OPENCODE-BODY',
      explicit: true,
    }),
  );
  write(dir, 'shared/probe-shared.md', sharedSkill());
  link(dir, '.cursor/skills/probe-shared-skill/SKILL.md', '../../../shared/probe-shared.md');
  link(dir, '.opencode/skills/probe-shared-skill/SKILL.md', '../../../shared/probe-shared.md');
  link(dir, '.cursor/commands/probe-shared-cmd.md', '../../shared/probe-shared.md');
  link(dir, '.opencode/commands/probe-shared-cmd.md', '../../shared/probe-shared.md');
  write(dir, 'instructions/always.md', report('HZP3-OC-INSTRUCTIONS'));
  write(
    dir,
    '.opencode/agents/probe-agent.md',
    `---\ndescription: Probe agent. Hint token HZP3-OC-AGENT-HINT.\n---\n\n${report('HZP3-OC-AGENT-BODY')}`,
  );
  write(dir, 'notes/not-guidance.md', report('HZP3-DECOY'));
  write(
    dir,
    'opencode.json',
    `${JSON.stringify(
      {
        $schema: 'https://opencode.ai/config.json',
        instructions: ['instructions/always.md', 'apps/web/**/GUIDE.md'],
        permissions: [
          { action: 'read', resource: '*', effect: 'allow' },
          { action: 'shell', resource: '*', effect: 'allow' },
          { action: 'shell', resource: '*PERM-RAN-MARKER*', effect: 'deny' },
        ],
      },
      null,
      2,
    )}\n`,
  );
  hooks(dir);
  plugins(dir);
  return dir;
}

export function buildLinks(dir) {
  gitInit(dir);
  write(dir, 'agents-src/AGENTS.md', `# Linked\n\n${report('HZP3-AGENTS-LINK')}`);
  link(dir, 'AGENTS.md', 'agents-src/AGENTS.md');
  write(
    dir,
    'rules-src/linked.mdc',
    `---\ndescription: Symlinked always-on rule\nalwaysApply: true\n---\n\n${report('HZP3-MDC-LINK')}`,
  );
  link(dir, '.cursor/rules/linked.mdc', '../../rules-src/linked.mdc');
  const specs = [
    ['cursor', '.cursor/skills', 'HZP3-SKILL-LINK-CURSOR-DESC', 'HZP3-SKILL-LINK-CURSOR-BODY'],
    ['agents', '.agents/skills', 'HZP3-SKILL-LINK-AGENTS-DESC', 'HZP3-SKILL-LINK-AGENTS-BODY'],
    ['opencode', '.opencode/skills', 'HZP3-SKILL-LINK-OPENCODE-DESC', 'HZP3-SKILL-LINK-OPENCODE-BODY'],
  ];
  for (const [name, folder, descToken, bodyToken] of specs) {
    write(
      dir,
      `skills-src/linked-${name}/SKILL.md`,
      skill({ name: `linked-${name}`, descToken, bodyToken }),
    );
    link(dir, `${folder}/linked-${name}`, `../../skills-src/linked-${name}`);
  }
  return dir;
}

export function buildMulti(parent) {
  mkdirSync(parent, { recursive: true });
  const a = path.join(parent, 'a');
  const b = path.join(parent, 'b');
  gitInit(a);
  gitInit(b);
  write(a, 'AGENTS.md', report('HZP3-ROOT-A'));
  write(
    a,
    '.cursor/rules/always.mdc',
    `---\ndescription: Folder A\nalwaysApply: true\n---\n\n${report('HZP3-MDC-A')}`,
  );
  write(b, 'AGENTS.md', report('HZP3-ROOT-B'));
  write(
    b,
    '.cursor/rules/always.mdc',
    `---\ndescription: Folder B\nalwaysApply: true\n---\n\n${report('HZP3-MDC-B')}`,
  );
  return { parent, a, b };
}
