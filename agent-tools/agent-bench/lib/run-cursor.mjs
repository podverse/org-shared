// Runs one prompt in a fresh local Cursor agent and records what the SDK reports.

import { appendFileSync } from 'node:fs';

import { Agent } from '@cursor/sdk';

const SHELL_TOOL = /shell|terminal|command|bash/i;
const READ_TOOL = /^read|read_file|readfile/i;

function argString(args, keys) {
  if (!args || typeof args !== 'object') return null;
  for (const key of keys) if (typeof args[key] === 'string') return args[key];
  return null;
}

export function summarizeToolCall(event, stats) {
  stats.toolCalls += 1;
  stats.tools[event.name] = (stats.tools[event.name] ?? 0) + 1;
  if (SHELL_TOOL.test(event.name)) {
    stats.shellCommands.push(argString(event.args, ['command', 'cmd']) ?? JSON.stringify(event.args));
  } else if (READ_TOOL.test(event.name)) {
    const file = argString(event.args, ['path', 'target_file', 'file_path', 'filePath']);
    if (file) stats.filesRead.push(file);
  }
}

async function dispose(agent) {
  const fn = Symbol.asyncDispose ? agent[Symbol.asyncDispose] : undefined;
  if (typeof fn === 'function') await fn.call(agent);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const hasBilledUsage = (u) => (u?.cost?.rawCostCents ?? 0) > 0 || (u?.usage?.totalTokens ?? 0) > 0;

/** Billed usage lags the run and reads as zeros until it lands. `--refresh-usage` fills in the rest. */
export async function fetchAgentUsage(agentId, attempts = 4) {
  for (let i = 0; i < attempts; i++) {
    try {
      const usage = await Agent.getUsage(agentId);
      if (hasBilledUsage(usage) || i === attempts - 1) return usage;
    } catch (err) {
      if (i === attempts - 1) return { error: err.message };
    }
    await sleep(5000);
  }
  return null;
}

export async function runCursor({
  name,
  prompt,
  cwd,
  dirs,
  selection,
  logFile,
  timeoutMs,
  maxToolCalls = Infinity,
  settingSources = ['all'],
}) {
  const agent = await Agent.create({
    name,
    model: selection,
    local: { cwd, dirs, settingSources },
  });
  const stats = { toolCalls: 0, turns: 0, tools: {}, shellCommands: [], filesRead: [] };
  const startedAt = new Date();
  appendFileSync(logFile, `===== ${startedAt.toISOString()} agent ${agent.agentId} =====\n`);
  let stopped = null;
  try {
    const run = await agent.send(prompt, { model: selection });
    const stop = (why) => {
      if (stopped) return;
      stopped = why;
      run.cancel?.().catch(() => {});
    };
    const timer = setTimeout(() => stop('timeout'), timeoutMs);
    try {
      if (run.supports?.('stream')) {
        for await (const event of run.stream()) {
          if (event.type === 'assistant') {
            for (const block of event.message?.content ?? []) {
              if (block.type === 'text') appendFileSync(logFile, block.text);
            }
          } else if (event.type === 'tool_call' && event.status === 'running') {
            summarizeToolCall(event, stats);
            appendFileSync(logFile, `\n[tool] ${event.name} ${JSON.stringify(event.args ?? {}).slice(0, 400)}\n`);
            if (stats.toolCalls > maxToolCalls) stop('tool-cap');
          } else if (event.type === 'usage') {
            stats.turns += 1;
          }
        }
      }
      const result = await run.wait();
      const endedAt = new Date();
      return {
        agentId: agent.agentId,
        startedAt: startedAt.toISOString(),
        endedAt: endedAt.toISOString(),
        durationMs: endedAt - startedAt,
        status: stopped ?? result.status,
        error: result.error?.message ?? null,
        answer: result.result ?? '',
        usage: result.usage ?? null,
        ...stats,
      };
    } finally {
      clearTimeout(timer);
    }
  } finally {
    await dispose(agent);
  }
}
