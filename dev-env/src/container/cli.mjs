#!/usr/bin/env node
import { resolvePort } from '../lib/config.mjs'
import {
  getServiceStatus,
  runCorpusGeneration,
  startService,
  stopAllServices,
} from './control.mjs'

function parseOptions(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--size') {
      out.size = argv[++i]
    } else if (arg === '--seed') {
      out.seed = Number.parseInt(argv[++i], 10)
    } else if (arg === '-h' || arg === '--help') {
      out.help = true
    } else {
      throw new Error(`Unknown option: ${arg}`)
    }
  }
  return out
}

const [command, ...rest] = process.argv.slice(2)
const options = parseOptions(rest)

if (!command || options.help) {
  process.stdout.write(
    'Usage: node src/container/cli.mjs <corpus|serve|status|down> [--size tiny|small|large] [--seed N]\n'
  )
  process.exit(command ? 0 : 1)
}

const port = resolvePort()

if (command === 'corpus') {
  runCorpusGeneration({
    size: options.size || 'small',
    seed: Number.isInteger(options.seed) ? options.seed : 42,
    port,
  })
} else if (command === 'serve') {
  const service = await startService({ port })
  process.stdout.write(
    `org-dev-env service running in ${service.containerName} at ${service.baseUrl} (published 127.0.0.1:${service.port})\n`
  )
} else if (command === 'status') {
  const status = await getServiceStatus({ port })
  process.stdout.write(
    [
      `== org-dev-env container (${status.containerName})`,
      `  status: ${status.status} (running=${status.running})`,
      `  url: ${status.baseUrl} (healthy=${status.healthy})`,
    ].join('\n') + '\n'
  )
} else if (command === 'down') {
  stopAllServices()
  process.stdout.write('Stopped org-dev-env service container(s)\n')
} else {
  process.stderr.write(`Unknown command: ${command}\n`)
  process.exit(1)
}
