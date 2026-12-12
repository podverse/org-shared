#!/usr/bin/env node
// Move guidance into the plan 03 layout.
//
// Skills that both harnesses discover live under .agents/skills.
// .cursor/skills links to the same bodies are removed so a skill is not listed twice.
// Cursor glob rules stay in .cursor/rules. alwaysApply is turned off on the files whose
// text moves into the root AGENTS.md. Nested AGENTS.md files that are not regenerated
// by Next.js become skills.
//
// Default is a dry run. Pass --apply to perform the moves.

import fs from 'node:fs';
import path from 'node:path';

const APPLY = process.argv.includes('--apply');

const ROOTS = [
  ['org-shared', '/Users/mitcheldowney/repos/pv/org-shared_llm_org_agent_efficiency'],
  ['podverse', '/Users/mitcheldowney/repos/pv/podverse_llm_org_agent_efficiency'],
  ['metaboost', '/Users/mitcheldowney/repos/pv/metaboost_llm_org_agent_efficiency'],
  ['partytime', '/Users/mitcheldowney/repos/pv/partytime_llm_org_agent_efficiency'],
  ['podverse-ansible', '/Users/mitcheldowney/repos/pv/podverse-ansible_llm_org_agent_efficiency'],
  ['pv-nixos-flake', '/Users/mitcheldowney/repos/pv/pv-nixos-flake_llm_org_agent_efficiency'],
  ['metaboost-registry', '/Users/mitcheldowney/repos/pv/metaboost-registry_llm_org_agent_efficiency'],
  ['k.podcastdj.com', '/Users/mitcheldowney/repos/pv/k.podcastdj.com_llm_org_agent_efficiency'],
  ['metaboost.cc', '/Users/mitcheldowney/repos/pv/metaboost.cc_llm_org_agent_efficiency'],
  ['renovate-config', '/Users/mitcheldowney/repos/pv/renovate-config_llm_org_agent_efficiency'],
];

const DELETE_REL = {
  'org-shared': [
    '.cursor/rules/operator-next.mdc',
    'agent-tools/plan-runner/.cursor/rules/fish-operator-commands.mdc',
    'agent-tools/plan-runner/.cursor/rules/operator-next.mdc',
    'agent-tools/plan-runner/.cursor/rules/public-repo-no-secrets.mdc',
    'dev-env/AGENTS.md',
    'agent-tools/plan-runner/AGENTS.md',
  ],
  podverse: ['.cursorrules'],
  metaboost: ['.cursorrules'],
};

const SKILL_FROM_AGENTS = [
  {
    from: 'dev-env/AGENTS.md',
    to: 'llm/skills/dev-env/SKILL.md',
    description: 'Read when changing org-shared dev-env, the local Podverse and MetaBoost stack.',
  },
  {
    from: 'agent-tools/plan-runner/AGENTS.md',
    to: 'llm/skills/plan-runner/SKILL.md',
    description: 'Read when changing agent-tools/plan-runner or a COPY-PASTA.md the runner executes.',
  },
];

function rel(root, file) {
  return path.relative(root, file);
}

function frontmatter(text) {
  if (!text.startsWith('---')) return null;
  const end = text.indexOf('\n---', 3);
  if (end === -1) return null;
  return text.slice(0, end + 4);
}

function setAlwaysApplyFalse(text) {
  if (!text.startsWith('---')) return text;
  const end = text.indexOf('\n---', 3);
  if (end === -1) return text;
  const fm = text.slice(0, end);
  const rest = text.slice(end);
  if (!fm.includes('alwaysApply:')) return text;
  return `${fm.replace(/alwaysApply:\s*true/, 'alwaysApply: false')}${rest}`;
}

function listAlwaysApply(root) {
  const hits = [];
  const rulesDir = path.join(root, '.cursor/rules');
  if (!fs.existsSync(rulesDir)) return hits;
  for (const name of fs.readdirSync(rulesDir)) {
    if (!name.endsWith('.mdc')) continue;
    const file = path.join(rulesDir, name);
    const text = fs.readFileSync(file, 'utf8');
    const fm = frontmatter(text);
    if (fm && /alwaysApply:\s*true/.test(fm)) {
      const link = fs.lstatSync(file).isSymbolicLink();
      hits.push({
        rel: rel(root, file),
        bytes: fs.statSync(file).size,
        link,
        target: link ? fs.readlinkSync(file) : '',
      });
    }
  }
  return hits;
}

function skillEntries(root) {
  const dir = path.join(root, '.cursor/skills');
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (name === '.gitkeep' || name.startsWith('.')) continue;
    const file = path.join(dir, name);
    const lst = fs.lstatSync(file);
    if (lst.isSymbolicLink()) {
      out.push({ name, kind: 'link', target: fs.readlinkSync(file) });
    } else if (lst.isDirectory()) {
      out.push({ name, kind: 'dir' });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function pathExists(file) {
  try {
    fs.lstatSync(file);
    return true;
  } catch (error) {
    if (error && error.code === 'ENOENT') return false;
    throw error;
  }
}

function applySkill(root, entry) {
  const from = path.join(root, '.cursor/skills', entry.name);
  const destDir = path.join(root, '.agents/skills');
  const dest = path.join(destDir, entry.name);
  ensureDir(destDir);
  if (pathExists(dest)) return;
  if (entry.kind === 'link') {
    fs.symlinkSync(entry.target, dest);
    fs.unlinkSync(from);
    return;
  }
  fs.renameSync(from, dest);
}

function skillBody(root, spec) {
  const source = fs.readFileSync(path.join(root, spec.from), 'utf8');
  const title = path.basename(path.dirname(spec.to));
  let body = source.replace(/^# AGENTS\.md\s*\n+/, '');
  if (!body.startsWith('# ')) body = `# ${title}\n\n${body}`;
  return `---
name: ${title}
description: ${spec.description}
---

${body}`;
}

function main() {
  const lines = [];
  const line = (s = '') => lines.push(s);
  line(APPLY ? 'APPLY' : 'DRY RUN');
  line('');

  for (const [name, root] of ROOTS) {
    if (!fs.existsSync(root)) {
      line(`## ${name}`);
      line('missing checkout');
      line('');
      continue;
    }
    line(`## ${name}`);
    const skills = skillEntries(root);
    const links = skills.filter((s) => s.kind === 'link');
    const dirs = skills.filter((s) => s.kind === 'dir');
    if (skills.length === 0) line('skills: none');
    for (const entry of links) {
      line(`link  .agents/skills/${entry.name} -> ${entry.target}`);
      line(`remove .cursor/skills/${entry.name}`);
    }
    for (const entry of dirs) {
      line(`move  .cursor/skills/${entry.name} -> .agents/skills/${entry.name}`);
    }
    if (name === 'org-shared') {
      for (const spec of SKILL_FROM_AGENTS) {
        line(`create ${spec.to} from ${spec.from}`);
      }
    }
    for (const relPath of DELETE_REL[name] ?? []) {
      const file = path.join(root, relPath);
      if (fs.existsSync(file)) line(`delete ${relPath}`);
      else line(`delete ${relPath} (already absent)`);
    }
    const always = listAlwaysApply(root);
    const shared = always.filter((h) => h.link);
    const local = always.filter((h) => !h.link);
    if (shared.length) {
      line(`alwaysApply false via org-shared source (${shared.length} symlinks): ${shared.map((h) => path.basename(h.rel)).join(', ')}`);
    }
    for (const hit of local) {
      line(`alwaysApply false ${hit.rel} (${hit.bytes} bytes)`);
    }
    line('');
  }

  const text = `${lines.join('\n')}\n`;
  process.stdout.write(text);
  if (!APPLY) return;

  const org = ROOTS[0][1];
  for (const spec of SKILL_FROM_AGENTS) {
    const dest = path.join(org, spec.to);
    ensureDir(path.dirname(dest));
    if (!fs.existsSync(dest)) fs.writeFileSync(dest, skillBody(org, spec));
  }

  for (const [name, root] of ROOTS) {
    if (!fs.existsSync(root)) continue;
    for (const entry of skillEntries(root)) {
      const dest = path.join(root, '.agents/skills', entry.name);
      if (fs.existsSync(dest)) continue;
      applySkill(root, entry);
    }
    for (const relPath of DELETE_REL[name] ?? []) {
      const file = path.join(root, relPath);
      if (fs.existsSync(file)) fs.rmSync(file, { recursive: true, force: true });
    }
    if (name === 'org-shared') continue;
    for (const hit of listAlwaysApply(root)) {
      if (hit.link) continue;
      const file = path.join(root, hit.rel);
      const next = setAlwaysApplyFalse(fs.readFileSync(file, 'utf8'));
      fs.writeFileSync(file, next);
    }
  }

  const rulesDir = path.join(org, 'llm/rules');
  for (const name of fs.readdirSync(rulesDir)) {
    if (!name.endsWith('.mdc')) continue;
    const file = path.join(rulesDir, name);
    const text = fs.readFileSync(file, 'utf8');
    const fm = frontmatter(text);
    if (!fm || !/alwaysApply:\s*true/.test(fm)) continue;
    fs.writeFileSync(file, setAlwaysApplyFalse(text));
  }
}

main();
