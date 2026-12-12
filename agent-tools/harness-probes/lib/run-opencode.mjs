// `opencode run` for one probe. Standalone is a private server; leaving it off uses the
// shared background service, which is also what the terminal UI connects to.

import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';

import { foldOpenCodeEvents } from '../../agent-bench/lib/run-opencode.mjs';

export function runOpenCode({
  prompt,
  cwd,
  model,
  logFile,
  timeoutMs,
  title,
  maxToolCalls = Infinity,
  extraArgs = [],
  env = {},
  logs = false,
}) {
  const bin = process.env.BENCH_OPENCODE_BIN || 'opencode';
  const args = [
    'run',
    ...(logs ? ['--print-logs', '--log-level', 'info'] : []),
    '--format',
    'json',
    '-m',
    model,
    '--title',
    title,
    ...extraArgs,
    prompt,
  ];
  const startedAt = new Date();
  appendFileSync(logFile, `===== ${startedAt.toISOString()} opencode ${model} =====\n`);
  return new Promise((resolve) => {
    const child = spawn(bin, args, {
      cwd,
      env: { ...process.env, ...env, PWD: cwd },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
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
        stderr: stderr.slice(-2000),
        bootDir: stderr.match(/location services booted" directory=(\S+)/)?.[1] ?? null,
      });
    });
  });
}
