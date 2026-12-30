import fs from 'node:fs'
import path from 'node:path'
import { getSandboxStateDir } from './session-store.mjs'

export const OPENCODE_AUTH_FILENAME = 'opencode-auth.json'

export function getOpenCodeAuthPath(env = process.env) {
  return path.join(getSandboxStateDir(env), OPENCODE_AUTH_FILENAME)
}

export function normalizeOpenCodeAuthExport(raw) {
  let parsed
  try {
    parsed = JSON.parse(String(raw || ''))
  } catch {
    throw new Error('OpenCode auth export is not valid JSON')
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('OpenCode auth export must contain at least one integration credential')
  }
  for (const entry of parsed) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      typeof entry.integrationID !== 'string' ||
      !entry.integrationID.trim() ||
      !entry.value ||
      typeof entry.value !== 'object'
    ) {
      throw new Error('OpenCode auth export contains an invalid credential entry')
    }
  }
  return `${JSON.stringify(parsed)}\n`
}

export function writeOpenCodeAuthFile(raw, env = process.env) {
  const content = normalizeOpenCodeAuthExport(raw)
  const file = getOpenCodeAuthPath(env)
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  fs.writeFileSync(file, content, { mode: 0o600 })
  fs.chmodSync(file, 0o600)
  return file
}

export function readOpenCodeAuthFile(env = process.env) {
  const file = getOpenCodeAuthPath(env)
  if (!fs.existsSync(file)) return null
  const content = normalizeOpenCodeAuthExport(fs.readFileSync(file, 'utf8'))
  return { file, content }
}
