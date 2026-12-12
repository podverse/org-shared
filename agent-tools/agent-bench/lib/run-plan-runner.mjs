// Runs a one-prompt plan set through agent-tools/plan-runner, the way the operator would.

import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { ORG_SHARED_ROOT } from './workspace.mjs';

const RUNNER = path.join(ORG_SHARED_ROOT, 'agent-tools/plan-runner/run-plan-set.mjs');

export function runPlanRunner({ cwd, set, logFile, timeoutMs }) {
  if (!existsSync(path.join(ORG_SHARED_ROOT, 'agent-tools/plan-runner/node_modules/@cursor/sdk'))) {
    throw new Error('plan-runner is not installed. Run: npm --prefix agent-tools/plan-runner install');
  }
  const startedAt = new Date();
  appendFileSync(logFile, `===== ${startedAt.toISOString()} plan-runner ${set} =====\n`);
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [RUNNER, set], { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGINT');
    }, timeoutMs);
    child.stdout.on('data', (chunk) => appendFileSync(logFile, chunk));
    child.stderr.on('data', (chunk) => appendFileSync(logFile, chunk));
    child.on('close', (code) => {
      clearTimeout(timer);
      const endedAt = new Date();
      const runDir = path.join(cwd, '.artifacts/plan-runner', set);
      const stepLog = path.join(runDir, '01.log');
      const stepMessage = path.join(runDir, '01.md');
      const logText = existsSync(stepLog) ? readFileSync(stepLog, 'utf8') : '';
      const agentId = logText.match(/=====\s+\S+\s+agent\s+(\S+)\s+=====/)?.[1] ?? null;
      const tools = {};
      const shellCommands = [];
      for (const m of logText.matchAll(/^\[01\] tool: (.+)$/gm)) tools[m[1]] = (tools[m[1]] ?? 0) + 1;
      resolve({
        agentId,
        startedAt: startedAt.toISOString(),
        endedAt: endedAt.toISOString(),
        durationMs: endedAt - startedAt,
        status: timedOut ? 'timeout' : code === 0 ? 'finished' : 'blocked',
        error: code === 0 ? null : `plan-runner exit ${code}`,
        answer: existsSync(stepMessage) ? readFileSync(stepMessage, 'utf8') : '',
        usage: null,
        toolCalls: Object.values(tools).reduce((a, b) => a + b, 0),
        turns: null,
        tools,
        // The runner logs tool names only, so attempted commands are not visible here.
        shellCommands,
        filesRead: [],
        planRunner: { exitCode: code, detail: code === 0 ? '' : `exit ${code}` },
      });
    });
  });
}
