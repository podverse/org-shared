#!/usr/bin/env node
import { computeSlotEnv } from '../src/ports.mjs'
import { execWithE2eSemaphore, execWithHeavySemaphore } from '../src/semaphore.mjs'
import { acquireSlot, listSlotStatus, pruneSlots, releaseSlot } from '../src/slots.mjs'

function usage() {
  process.stdout.write(`Usage: worktree-slot <command> [options]

Commands:
  acquire [--cwd <dir>] [--repo <name>] [--json]
      Acquire (or reuse) the sticky slot for a checkout. Primary checkout = slot 0.

  env [--cwd <dir>] [--repo <name>] [--base-port <port>] [--format shell|dotenv|json]
      Acquire (or reuse) slot and print all derived env vars (ports, DB names, Valkey DB).

  release [--path <dir>] [--repo <name>] [--slot <N>]
      Release a slot by worktree path or repo+slot number.

  status [--repo <name>] [--json]
      Show active worktree slots and workstation limits.

  prune [--repo <name>]
      Remove stale slots whose worktree directories no longer exist.

  exec-heavy [--label <text>] -- <command> [args...]
      Run a heavy command (Playwright/Chromium E2E, full build/type-check/lint,
      dev stack, API integration) under the shared machine-wide heavy-work
      semaphore (default 2; SANDBOX_MAX_HEAVY_JOBS / WORKTREE_MAX_CONCURRENT_E2E).

  exec-e2e [--label <text>] -- <command> [args...]
      Run a command under the same shared E2E/heavy-work concurrency semaphore.
`)
}

function parseFlags(argv) {
  const flags = {}
  const positional = []
  let afterDoubleDash = false
  const rest = []

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (afterDoubleDash) {
      rest.push(arg)
      continue
    }
    if (arg === '--') {
      afterDoubleDash = true
      continue
    }
    if (arg.startsWith('--')) {
      const key = arg.slice(2)
      const next = argv[i + 1]
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next
        i += 1
      } else {
        flags[key] = true
      }
    } else {
      positional.push(arg)
    }
  }
  return { flags, positional, rest }
}

function formatShellExports(envMap) {
  return Object.entries(envMap)
    .map(([k, v]) => `export ${k}='${String(v).replace(/'/g, "'\\''")}'`)
    .join('\n')
}

function formatDotenv(envMap) {
  return Object.entries(envMap)
    .map(([k, v]) => `${k}="${String(v).replace(/"/g, '\\"')}"`)
    .join('\n')
}

async function main() {
  const [cmd, ...rawArgs] = process.argv.slice(2)
  if (!cmd || cmd === '-h' || cmd === '--help') {
    usage()
    process.exit(0)
  }

  const { flags, rest } = parseFlags(rawArgs)

  if (cmd === 'acquire') {
    const result = acquireSlot({
      cwd: flags.cwd || process.cwd(),
      repoName: typeof flags.repo === 'string' ? flags.repo : undefined,
    })
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    } else {
      process.stdout.write(`${result.slot}\n`)
    }
    return
  }

  if (cmd === 'env') {
    const result = acquireSlot({
      cwd: flags.cwd || process.cwd(),
      repoName: typeof flags.repo === 'string' ? flags.repo : undefined,
    })
    const basePort = flags['base-port'] ? Number.parseInt(flags['base-port'], 10) : undefined
    const envMap = computeSlotEnv(result.repoName, result.slot, { basePort })
    const format = typeof flags.format === 'string' ? flags.format : 'shell'

    if (format === 'json') {
      process.stdout.write(`${JSON.stringify({ ...result, env: envMap }, null, 2)}\n`)
    } else if (format === 'dotenv') {
      process.stdout.write(`${formatDotenv(envMap)}\n`)
    } else if (format === 'shell') {
      process.stdout.write(`${formatShellExports(envMap)}\n`)
    } else {
      throw new Error(`Unknown --format: ${format} (expected shell, dotenv, or json)`)
    }
    return
  }

  if (cmd === 'release') {
    const released = releaseSlot({
      repoName: typeof flags.repo === 'string' ? flags.repo : undefined,
      worktreePath: typeof flags.path === 'string' ? flags.path : undefined,
      slot: flags.slot !== undefined ? Number.parseInt(flags.slot, 10) : undefined,
    })
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(released, null, 2)}\n`)
    } else if (released.length === 0) {
      process.stdout.write('No matching slot found.\n')
    } else {
      for (const item of released) {
        process.stdout.write(
          `Released ${item.repoName} slot ${item.slot} (${item.worktreePath})\n`
        )
      }
    }
    return
  }

  if (cmd === 'prune') {
    const removed = pruneSlots({
      repoName: typeof flags.repo === 'string' ? flags.repo : undefined,
    })
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(removed, null, 2)}\n`)
    } else {
      process.stdout.write(`Pruned ${removed.length} stale slot(s).\n`)
    }
    return
  }

  if (cmd === 'status') {
    const status = listSlotStatus({
      repoName: typeof flags.repo === 'string' ? flags.repo : undefined,
    })
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(status, null, 2)}\n`)
      return
    }
    process.stdout.write(
      `Workstation limits: maxSlots=${status.maxSlots} per repo, maxConcurrentE2e=${status.maxConcurrentE2e}, maxHeavyJobs=${status.maxHeavyJobs}\n` +
        `Config file: ${status.workstationEnvPath}\n`
    )
    const repoNames = Object.keys(status.repos).sort()
    if (repoNames.length === 0) {
      process.stdout.write('No active linked worktree slots.\n')
      return
    }
    for (const repo of repoNames) {
      process.stdout.write(`\n[${repo}]\n`)
      const entries = Object.entries(status.repos[repo]).sort(
        ([a], [b]) => Number(a) - Number(b)
      )
      if (entries.length === 0) {
        process.stdout.write('  (none)\n')
        continue
      }
      for (const [slotKey, entry] of entries) {
        process.stdout.write(
          `  slot ${slotKey}: ${entry.worktreePath} (branch: ${entry.branch || 'unknown'})\n`
        )
      }
    }
    return
  }

  if (cmd === 'exec-e2e' || cmd === 'exec-heavy') {
    if (rest.length === 0) {
      throw new Error(
        `${cmd} requires a command after -- (e.g. worktree-slot ${cmd} -- npm test)`
      )
    }
    const [command, ...cmdArgs] = rest
    const runner = cmd === 'exec-heavy' ? execWithHeavySemaphore : execWithE2eSemaphore
    const exitCode = await runner(command, cmdArgs, {
      label: typeof flags.label === 'string' ? flags.label : '',
    })
    process.exit(exitCode)
  }

  throw new Error(`Unknown command: ${cmd}`)
}

main().catch((err) => {
  process.stderr.write(`${err.message}\n`)
  process.exit(1)
})
