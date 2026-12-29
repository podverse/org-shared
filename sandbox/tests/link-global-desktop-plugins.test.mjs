import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const sourceScript = path.resolve(import.meta.dirname, '../link-global-desktop-plugins.sh')

test('links org-shared desktop plugins into the OpenCode config directory', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-desktop-plugins-'))
  try {
    const store = path.join(temp, 'store')
    const plugin = path.join(store, 'desktop-plugins/org-pair-link')
    const notAPlugin = path.join(store, 'desktop-plugins/notes')
    const fakeHome = path.join(temp, 'home')
    fs.mkdirSync(plugin, { recursive: true })
    fs.mkdirSync(notAPlugin, { recursive: true })
    fs.mkdirSync(fakeHome, { recursive: true })
    fs.writeFileSync(path.join(plugin, 'plugin.toml'), 'id = "org-pair-link"\n')
    const script = path.join(store, 'link-global-desktop-plugins.sh')
    fs.copyFileSync(sourceScript, script)
    fs.chmodSync(script, 0o755)

    const env = { ...process.env, HOME: fakeHome }
    delete env.XDG_CONFIG_HOME

    let result = spawnSync('bash', [script], { env, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)

    const pluginsDir = path.join(fakeHome, '.config/opencode/plugins')
    const link = path.join(pluginsDir, 'org-pair-link')
    assert.ok(fs.lstatSync(link).isSymbolicLink())
    assert.equal(fs.realpathSync(link), fs.realpathSync(plugin))
    assert.equal(fs.existsSync(path.join(pluginsDir, 'notes')), false)

    const stale = path.join(pluginsDir, 'org-old')
    fs.symlinkSync(path.join(store, 'desktop-plugins/org-old'), stale)
    result = spawnSync('bash', [script], { env, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    assert.equal(fs.existsSync(stale), false)
    assert.ok(fs.lstatSync(link).isSymbolicLink())

    fs.unlinkSync(link)
    fs.mkdirSync(link)
    result = spawnSync('bash', [script], { env, encoding: 'utf8' })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /conflict:/)
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})
