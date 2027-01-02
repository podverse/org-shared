import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(
  new URL('../cloud/generate-local-env.mjs', import.meta.url)
)

test('cloud env generator creates local-dev .env files from templates and rewrites service hosts', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-cloud-env-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const target = path.join(root, 'dev/env-overrides/local')
  fs.mkdirSync(target, { recursive: true })
  fs.writeFileSync(
    path.join(target, 'api.env.example'),
    [
      'DB_HOST=localhost',
      'DB_PORT=5432',
      'KEYVALDB_HOST=127.0.0.1',
      'MESSAGE_QUEUE_PORT=5684',
      'API_PUBLIC_BASE_URL=http://localhost:3000',
    ].join('\n')
  )
  fs.writeFileSync(path.join(target, 'keep.env'), 'EXISTING=1\n')
  fs.writeFileSync(path.join(target, 'keep.env.example'), 'EXISTING=2\n')

  const result = spawnSync(process.execPath, [SCRIPT, root, 'podverse'], {
    encoding: 'utf8',
  })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Generated 1 local-dev/)
  const generated = fs.readFileSync(path.join(target, 'api.env'), 'utf8')
  assert.match(generated, /^DB_HOST=podverse_local_db$/m)
  assert.match(generated, /^KEYVALDB_HOST=podverse_local_keyvaldb$/m)
  assert.match(generated, /^MESSAGE_QUEUE_PORT=5672$/m)
  assert.match(generated, /^API_PUBLIC_BASE_URL=http:\/\/localhost:3000$/m)
  assert.equal(fs.readFileSync(path.join(target, 'keep.env'), 'utf8'), 'EXISTING=1\n')
})
