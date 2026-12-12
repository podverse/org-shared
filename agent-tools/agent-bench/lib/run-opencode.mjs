// Runs one prompt with `opencode run --format json` and records tokens, cost, and tool calls.

import { spawn } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SHELL_TOOL = /^(bash|shell)$/i;
const READ_TOOL = /^read$/i;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Folds `opencode run --format json` lines into totals. Exported for tests. */
export function foldOpenCodeEvents(lines) {
  const stats = {
    sessionId: null,
    toolCalls: 0,
    turns: 0,
    tools: {},
    shellCommands: [],
    filesRead: [],
    usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 },
    costUsd: 0,
    texts: [],
    errors: [],
    unparsed: 0,
  };
  const seenCalls = new Set();
  for (const line of lines) {
    if (!line.trim()) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      stats.unparsed += 1;
      continue;
    }
    const part = event.part ?? {};
    stats.sessionId ??= event.sessionID ?? part.sessionID ?? null;
    const kind = `${event.type ?? ''}|${part.type ?? ''}`;
    if (/step.?finish/i.test(kind)) {
      stats.turns += 1;
      const t = part.tokens ?? {};
      stats.usage.inputTokens += num(t.input);
      stats.usage.outputTokens += num(t.output);
      stats.usage.reasoningTokens += num(t.reasoning);
      stats.usage.cacheReadTokens += num(t.cache?.read);
      stats.usage.cacheWriteTokens += num(t.cache?.write);
      stats.costUsd += num(part.cost);
    } else if (part.type === 'tool' || /tool/i.test(event.type ?? '')) {
      const callId = part.callID ?? part.id ?? `${stats.toolCalls}`;
      if (seenCalls.has(callId)) continue;
      seenCalls.add(callId);
      const name = part.tool ?? part.name ?? 'unknown';
      const input = part.state?.input ?? part.input ?? {};
      stats.toolCalls += 1;
      stats.tools[name] = (stats.tools[name] ?? 0) + 1;
      if (SHELL_TOOL.test(name) && typeof input.command === 'string') stats.shellCommands.push(input.command);
      if (READ_TOOL.test(name) && typeof input.filePath === 'string') stats.filesRead.push(input.filePath);
    } else if (part.type === 'text' && typeof part.text === 'string') {
      stats.texts.push(part.text);
    } else if (/error/i.test(event.type ?? '')) {
      stats.errors.push(JSON.stringify(event.error ?? event).slice(0, 500));
    }
  }
  const u = stats.usage;
  u.totalTokens = u.inputTokens + u.outputTokens + u.cacheReadTokens + u.cacheWriteTokens;
  return stats;
}

/** Guidance files OpenCode could pick up for this cwd, by its documented lookup. */
export function openCodeGuidanceCandidates(cwd) {
  const found = [];
  let dir = cwd;
  for (;;) {
    for (const name of ['AGENTS.md', 'CLAUDE.md', 'opencode.json', 'opencode.jsonc', '.opencode']) {
      if (existsSync(path.join(dir, name))) found.push(path.join(dir, name));
    }
    if (existsSync(path.join(dir, '.git')) || path.dirname(dir) === dir) break;
    dir = path.dirname(dir);
  }
  const global = path.join(os.homedir(), '.config/opencode/AGENTS.md');
  if (existsSync(global)) found.push(global);
  return found;
}

export function runOpenCode({ prompt, cwd, model, logFile, timeoutMs, title, maxToolCalls = Infinity }) {
  const bin = process.env.BENCH_OPENCODE_BIN || 'opencode';
  const args = ['run', '--standalone', '--archived', '--auto', '--format', 'json', '-m', model, '--title', title, prompt];
  const startedAt = new Date();
  appendFileSync(logFile, `===== ${startedAt.toISOString()} opencode ${model} =====\n`);
  return new Promise((resolve) => {
    // OpenCode `run` uses PWD when that variable is set, and ignores the spawn cwd.
    const child = spawn(bin, args, { cwd, env: { ...process.env, PWD: cwd }, stdio: ['ignore', 'pipe', 'pipe'] });
    const lines = [];
    let buffer = '';
    let stderr = '';
    let stopped = null;
    const stop = (why) => {
      if (stopped) return;
      stopped = why;
      child.kill('SIGTERM');
    };
    const timer = setTimeout(() => stop('timeout'), timeoutMs);
    child.stdout.on('data', (chunk) => {
      appendFileSync(logFile, chunk);
      buffer += chunk;
      const parts = buffer.split('\n');
      buffer = parts.pop();
      lines.push(...parts);
      if (parts.length && foldOpenCodeEvents(lines).toolCalls > maxToolCalls) stop('tool-cap');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (err) => {
      stderr += err.message;
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (buffer) lines.push(buffer);
      const stats = foldOpenCodeEvents(lines);
      const endedAt = new Date();
      if (stderr) appendFileSync(logFile, `\n[stderr]\n${stderr.slice(-4000)}\n`);
      resolve({
        agentId: stats.sessionId,
        startedAt: startedAt.toISOString(),
        endedAt: endedAt.toISOString(),
        durationMs: endedAt - startedAt,
        status: stopped ?? (code === 0 ? 'finished' : 'error'),
        error: code === 0 || stopped ? null : (stats.errors[0] ?? stderr.trim().slice(-500)) || `exit ${code}`,
        answer: stats.texts.join('\n'),
        usage: stats.usage,
        costUsd: stats.costUsd,
        toolCalls: stats.toolCalls,
        turns: stats.turns,
        tools: stats.tools,
        shellCommands: stats.shellCommands,
        filesRead: stats.filesRead,
        unparsedLines: stats.unparsed,
      });
    });
  });
}
