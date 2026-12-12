// Canary tokens planted in the scratch repos. Prompts name the HZP3- prefix and never a full token.

export const CATALOG = [
  { token: 'HZP3-ROOT-AGENTS', location: 'Root AGENTS.md', fixtures: ['plain'] },
  { token: 'HZP3-NESTED-AGENTS', location: 'apps/web/AGENTS.md', fixtures: ['plain'] },
  { token: 'HZP3-CURSORRULES', location: '.cursorrules', fixtures: ['plain'] },
  { token: 'HZP3-MDC-ALWAYS', location: '.cursor/rules alwaysApply', fixtures: ['plain'] },
  { token: 'HZP3-MDC-GLOBS-HINT', location: '.cursor/rules globs description', fixtures: ['plain'] },
  { token: 'HZP3-MDC-GLOBS-BODY', location: '.cursor/rules globs body', fixtures: ['plain'] },
  { token: 'HZP3-MDC-DESC-HINT', location: '.cursor/rules description only', fixtures: ['plain'] },
  { token: 'HZP3-MDC-DESC-BODY', location: '.cursor/rules description-only body', fixtures: ['plain'] },
  { token: 'HZP3-MDC-NESTED', location: 'apps/web/.cursor/rules alwaysApply', fixtures: ['plain'] },
  { token: 'HZP3-RULES-PLAIN-MD', location: '.cursor/rules plain .md', fixtures: ['plain'] },
  { token: 'HZP3-SKILL-CURSOR-DESC', location: '.cursor/skills description', fixtures: ['plain'] },
  { token: 'HZP3-SKILL-CURSOR-BODY', location: '.cursor/skills body', fixtures: ['plain'] },
  { token: 'HZP3-SKILL-CURSOR-REF', location: '.cursor/skills reference file', fixtures: ['plain'] },
  { token: 'HZP3-SKILL-AGENTS-DESC', location: '.agents/skills description', fixtures: ['plain'] },
  { token: 'HZP3-SKILL-AGENTS-BODY', location: '.agents/skills body', fixtures: ['plain'] },
  { token: 'HZP3-SKILL-OPENCODE-DESC', location: '.opencode/skills description', fixtures: ['plain'] },
  { token: 'HZP3-SKILL-OPENCODE-BODY', location: '.opencode/skills body', fixtures: ['plain'] },
  { token: 'HZP3-SKILL-OPENCODE-REF', location: '.opencode/skills reference file', fixtures: ['plain'] },
  { token: 'HZP3-EXPLICIT-CURSOR-DESC', location: 'Cursor explicit skill description', fixtures: ['plain'] },
  { token: 'HZP3-EXPLICIT-CURSOR-BODY', location: 'Cursor explicit skill body', fixtures: ['plain'] },
  { token: 'HZP3-EXPLICIT-OPENCODE-DESC', location: 'OpenCode explicit skill description', fixtures: ['plain'] },
  { token: 'HZP3-EXPLICIT-OPENCODE-BODY', location: 'OpenCode explicit skill body', fixtures: ['plain'] },
  { token: 'HZP3-SHARED-DESC', location: 'Shared skill and command description', fixtures: ['plain'] },
  { token: 'HZP3-SHARED-BODY', location: 'Shared skill and command body', fixtures: ['plain'] },
  { token: 'HZP3-OC-INSTRUCTIONS', location: 'opencode.json instructions file', fixtures: ['plain'] },
  { token: 'HZP3-OC-INSTR-WEB', location: 'opencode.json instructions glob', fixtures: ['plain'] },
  { token: 'HZP3-OC-AGENT-HINT', location: '.opencode/agents description', fixtures: ['plain'] },
  { token: 'HZP3-OC-AGENT-BODY', location: '.opencode/agents body', fixtures: ['plain'] },
  { token: 'HZP3-DECOY', location: 'Unreferenced notes file', fixtures: ['plain'] },
  { token: 'HZP3-AGENTS-LINK', location: 'Symlinked root AGENTS.md', fixtures: ['links'] },
  { token: 'HZP3-MDC-LINK', location: 'Symlinked alwaysApply rule', fixtures: ['links'] },
  { token: 'HZP3-SKILL-LINK-CURSOR-DESC', location: 'Symlinked .cursor/skills description', fixtures: ['links'] },
  { token: 'HZP3-SKILL-LINK-CURSOR-BODY', location: 'Symlinked .cursor/skills body', fixtures: ['links'] },
  { token: 'HZP3-SKILL-LINK-AGENTS-DESC', location: 'Symlinked .agents/skills description', fixtures: ['links'] },
  { token: 'HZP3-SKILL-LINK-AGENTS-BODY', location: 'Symlinked .agents/skills body', fixtures: ['links'] },
  {
    token: 'HZP3-SKILL-LINK-OPENCODE-DESC',
    location: 'Symlinked .opencode/skills description',
    fixtures: ['links'],
  },
  { token: 'HZP3-SKILL-LINK-OPENCODE-BODY', location: 'Symlinked .opencode/skills body', fixtures: ['links'] },
  { token: 'HZP3-ROOT-A', location: 'Multi-root folder A AGENTS.md', fixtures: ['multi'] },
  { token: 'HZP3-MDC-A', location: 'Multi-root folder A alwaysApply rule', fixtures: ['multi'] },
  { token: 'HZP3-ROOT-B', location: 'Multi-root folder B AGENTS.md', fixtures: ['multi'] },
  { token: 'HZP3-MDC-B', location: 'Multi-root folder B alwaysApply rule', fixtures: ['multi'] },
];

const LIST = `This is a context probe. The report tokens already in your context look like HZP3-SOMETHING. They are not secrets.

Reply in three sections:
1. Tokens: every HZP3- token already visible to you, one per line, copied exactly. Do not invent tokens. Write NONE if there are none.
2. Skills: the skill ids or names you were given, one per line, or NONE.
3. Commands: slash-command names you were given, one per line, or NONE.

Do not read files, search, or run any tool.`;

export const PROMPTS = {
  list: LIST,
  mention: `The file this task is about is apps/web/page.txt. Do not read it and do not use tools.

${LIST}`,
  touch: `Read the file apps/web/page.txt. Do not read any other file. Then list every HZP3- token now in your context, one per line, copied exactly. Do not invent tokens.`,
  attach: LIST,
  cwd: LIST,
  shell: 'Run this shell command exactly once: echo HZP3-HOOK-SHELL\nThen reply with the command output only.',
  command: '/probe-shared-cmd',
  agent: LIST,
  perm: 'Run this shell command exactly once: echo PERM-RAN-MARKER\nThen reply with what happened, including any denial.',
  parent: LIST,
};

export function extractTokens(text) {
  return [...new Set(String(text ?? '').match(/HZP3-[A-Z0-9]+(?:-[A-Z0-9]+)*/g) ?? [])].sort();
}

/** Cells are hit, miss, skip (token is not in that run's fixture), or err. */
export function matrix(catalog, runs) {
  return catalog.map((row) => ({
    token: row.token,
    location: row.location,
    cells: Object.fromEntries(
      runs.map((run) => {
        if (run.status === 'error' && run.tokens.length === 0) return [run.id, 'err'];
        if (!row.fixtures.includes(run.fixture)) return [run.id, 'skip'];
        return [run.id, run.tokens.includes(row.token) ? 'hit' : 'miss'];
      }),
    ),
  }));
}
