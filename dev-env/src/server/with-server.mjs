#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { resolvePort } from '../lib/config.mjs'
import { runWithTemporaryServer } from '../container/control.mjs'

function commandAfterSeparator(argv) {
  const index = argv.indexOf('--')
  if (index === -1) {
    return []
  }
  return argv.slice(index + 1)
}

function runCommand(command) {
  return new Promise((resolve) => {
    const child = spawn(command[0], command.slice(1), { stdio: 'inherit' })
    child.on('error', () => resolve(1))
    child.on('exit', (code) => resolve(code ?? 1))
  })
}

const command = commandAfterSeparator(process.argv.slice(2))
if (command.length === 0) {
  process.stderr.write('usage: node src/server/with-server.mjs -- <command> [args]\n')
  process.exit(1)
}

try {
  const code = await runWithTemporaryServer({
    port: resolvePort(),
    command: () => runCommand(command),
  })
  process.exit(code)
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(1)
}
