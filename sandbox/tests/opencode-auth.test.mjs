import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { parseCliArgs } from '../bin/org-sandbox.mjs'
import {
  getOpenCodeAuthPath,
  normalizeOpenCodeAuthExport,
  readOpenCodeAuthFile,
  writeOpenCodeAuthFile,
} from '../src/opencode-auth.mjs'

const validExport = JSON.stringify([
  {
    active: true,
    id: 'cred_test',
    integrationID: 'opencode',
    label: 'OpenCode',
    value: { key: 'secret-value', type: 'key' },
  },
])

test('normalizeOpenCodeAuthExport validates exported integration credentials', () => {
  assert.deepEqual(JSON.parse(normalizeOpenCodeAuthExport(validExport)), JSON.parse(validExport))
  assert.throws(() => normalizeOpenCodeAuthExport('not json'), /not valid JSON/)
  assert.throws(() => normalizeOpenCodeAuthExport('[]'), /at least one/)
  assert.throws(() => normalizeOpenCodeAuthExport('[{"value":{}}]'), /invalid credential/)
})

test('writeOpenCodeAuthFile writes a private host auth file and readOpenCodeAuthFile loads it', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-opencode-auth-'))
  try {
    const env = { ...process.env, ORG_SANDBOX_STATE_DIR: temp }
    const file = writeOpenCodeAuthFile(validExport, env)
    assert.equal(file, getOpenCodeAuthPath(env))
    assert.equal(fs.statSync(file).mode & 0o777, 0o600)
    const loaded = readOpenCodeAuthFile(env)
    assert.equal(loaded.file, file)
    assert.deepEqual(JSON.parse(loaded.content), JSON.parse(validExport))
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})

test('parseCliArgs parses export-opencode-auth with --worktree', () => {
  assert.deepEqual(parseCliArgs(['export-opencode-auth', '--worktree', '/tmp/wt']), {
    command: 'export-opencode-auth',
    allowDomains: [],
    withDevSecrets: false,
    json: false,
    worktree: '/tmp/wt',
  })
})
