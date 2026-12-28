#!/usr/bin/env node
// Generates fresh local-dev .env files from repo templates inside an ephemeral
// cloud sandbox. No host ~/.config/* overrides are required.
import fs from 'node:fs'
import path from 'node:path'

const PROFILE_MAPS = {
  podverse: {
    portKeys: new Set([
      'DB_PORT',
      'TEST_DB_PORT',
      'KEYVALDB_PORT',
      'TEST_KEYVALDB_PORT',
      'MESSAGE_QUEUE_PORT',
      'TEST_MQ_PORT',
      'DIRECTORY_FILTER_PORT',
      'MAILER_PORT',
      'MAILPIT_HTTP_PORT',
    ]),
    hosts: {
      DB_HOST: 'podverse_local_db',
      TEST_DB_HOST: 'podverse_local_db',
      KEYVALDB_HOST: 'podverse_local_keyvaldb',
      TEST_KEYVALDB_HOST: 'podverse_local_keyvaldb',
      MESSAGE_QUEUE_HOST: 'podverse_local_mq',
      TEST_MQ_HOST: 'podverse_local_mq',
      MAILER_HOST: 'podverse_e2e_mailpit',
      DIRECTORY_FILTER_HOST: 'podverse_local_directory_filter',
    },
    ports: {
      5432: 'podverse_local_db:5432',
      6379: 'podverse_local_keyvaldb:6379',
      5672: 'podverse_local_mq:5672',
      5684: 'podverse_local_mq:5672',
      7700: 'podverse_local_directory_filter:7700',
      1025: 'podverse_e2e_mailpit:1025',
      8025: 'podverse_e2e_mailpit:8025',
    },
  },
  metaboost: {
    portKeys: new Set([
      'DB_PORT',
      'TEST_DB_PORT',
      'KEYVALDB_PORT',
      'TEST_KEYVALDB_PORT',
      'MAILER_PORT',
      'MAILPIT_HTTP_PORT',
    ]),
    hosts: {
      DB_HOST: 'metaboost_local_postgres',
      TEST_DB_HOST: 'metaboost_local_postgres',
      KEYVALDB_HOST: 'metaboost_local_valkey',
      TEST_KEYVALDB_HOST: 'metaboost_local_valkey',
      MAILER_HOST: 'metaboost_e2e_mailpit',
    },
    ports: {
      5432: 'metaboost_local_postgres:5432',
      5532: 'metaboost_local_postgres:5432',
      6379: 'metaboost_local_valkey:6379',
      6479: 'metaboost_local_valkey:6379',
      1025: 'metaboost_e2e_mailpit:1025',
      1026: 'metaboost_e2e_mailpit:1025',
      8025: 'metaboost_e2e_mailpit:8025',
      8026: 'metaboost_e2e_mailpit:8025',
    },
  },
}

const LOCAL_HOST = '(?:localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|\\[::1\\]|::1)'

function mappedPort(value, profile) {
  const target = profile.ports?.[value]
  if (!target) return value
  const index = target.lastIndexOf(':')
  return index === -1 ? target : target.slice(index + 1)
}

function rewrite(content, profileName) {
  const profile = PROFILE_MAPS[profileName] || { hosts: {}, ports: {}, portKeys: new Set() }
  const hostMap = profile.hosts
  const portMap = profile.ports
  return content
    .split('\n')
    .map((line) => {
      const match = line.match(/^(\s*(?:export\s+)?)([A-Za-z_][A-Za-z0-9_]*)(\s*=\s*)(.*)$/)
      if (!match) return line
      const [, prefix, key, eq, raw] = match
      let value = raw
      const hostPort = new RegExp(`(?<![A-Za-z0-9._-])${LOCAL_HOST}:(\\d{2,5})(?!\\d)`, 'g')
      value = value.replace(hostPort, (whole, port) => portMap[port] ?? whole)
      if (hostMap[key]) {
        const localHostOnly = new RegExp(
          `(?<![A-Za-z0-9._-])${LOCAL_HOST}(?![A-Za-z0-9._-])`,
          'g'
        )
        value = value.replace(localHostOnly, hostMap[key])
      }
      if (profile.portKeys?.has(key)) {
        const portMatch = value.match(/^(\s*["']?)(\d{2,5})(["']?\s*(?:#.*)?)$/)
        if (portMatch) {
          const nextPort = mappedPort(portMatch[2], profile)
          if (nextPort !== portMatch[2]) {
            value = `${portMatch[1]}${nextPort}${portMatch[3]}`
          }
        }
      }
      return value === raw ? line : `${prefix}${key}${eq}${value}`
    })
    .join('\n')
}

function main() {
  const workspace = process.argv[2] || '/workspace'
  const repo = process.argv[3] || 'org-shared'
  const targetDir = path.join(workspace, 'dev', 'env-overrides', 'local')
  if (!fs.existsSync(targetDir)) return
  const templates = fs
    .readdirSync(targetDir)
    .filter((name) =>
      /\.(?:env\.example|example\.env|example|env\.template|template)$/.test(name)
    )
    .sort()
  let written = 0
  for (const name of templates) {
    const destName = name
      .replace(/\.env\.example$/, '.env')
      .replace(/\.example\.env$/, '.env')
      .replace(/\.env\.template$/, '.env')
      .replace(/\.example$/, '')
      .replace(/\.template$/, '')
    if (!destName || destName === name || !destName.endsWith('.env')) continue
    const destPath = path.join(targetDir, destName)
    if (fs.existsSync(destPath)) continue
    const template = fs.readFileSync(path.join(targetDir, name), 'utf8')
    fs.writeFileSync(destPath, rewrite(template, repo), { mode: 0o600 })
    written += 1
  }
  process.stdout.write(`Generated ${written} local-dev .env file(s) from templates\n`)
}

main()
