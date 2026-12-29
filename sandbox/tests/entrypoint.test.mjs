import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../..')
const entrypoint = path.join(root, 'sandbox/image/entrypoint.sh')

test('entrypoint links bundled OpenCode plugins into the writable config dir', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-entrypoint-'))
  try {
    const bundled = path.join(temp, 'bundled')
    const pluginDir = path.join(bundled, 'org-archive-tab-close')
    const configHome = path.join(temp, 'config')
    fs.mkdirSync(pluginDir, { recursive: true })
    fs.writeFileSync(path.join(pluginDir, 'tui.ts'), 'export default {}\n')

    const env = {
      ...process.env,
      HOME: temp,
      XDG_CACHE_HOME: path.join(temp, 'cache'),
      XDG_CONFIG_HOME: configHome,
      XDG_DATA_HOME: path.join(temp, 'data'),
      npm_config_cache: path.join(temp, 'npm'),
      ORG_SANDBOX_BUNDLED_PLUGINS: bundled,
    }
    const result = spawnSync('bash', [entrypoint, 'true'], { env, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)

    const linked = path.join(configHome, 'opencode/plugins/org-archive-tab-close')
    assert.ok(fs.lstatSync(linked).isSymbolicLink())
    assert.equal(fs.realpathSync(linked), fs.realpathSync(pluginDir))
    assert.ok(fs.existsSync(path.join(linked, 'tui.ts')))
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})

test('build-global-core-rules assembles core rules and entrypoint links global AGENTS.md', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-core-rules-'))
  try {
    const coreOut = path.join(temp, 'core-AGENTS.md')
    const buildScript = path.join(root, 'llm/build-global-core-rules.sh')
    const buildRes = spawnSync('bash', [buildScript, '--out', coreOut], { encoding: 'utf8' })
    assert.equal(buildRes.status, 0, buildRes.stderr)
    const content = fs.readFileSync(coreOut, 'utf8')
    assert.match(content, /github-app-command\.py/)
    assert.match(content, /Operator commands are fish/)
    assert.doesNotMatch(content, /^---$/m)

    const configHome = path.join(temp, 'config')
    const env = {
      ...process.env,
      HOME: temp,
      XDG_CACHE_HOME: path.join(temp, 'cache'),
      XDG_CONFIG_HOME: configHome,
      XDG_DATA_HOME: path.join(temp, 'data'),
      npm_config_cache: path.join(temp, 'npm'),
      ORG_SANDBOX_BUNDLED_PLUGINS: path.join(temp, 'no-plugins'),
      ORG_SANDBOX_CORE_RULES: coreOut,
    }
    const result = spawnSync('bash', [entrypoint, 'true'], { env, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)

    const linked = path.join(configHome, 'opencode/AGENTS.md')
    assert.ok(fs.lstatSync(linked).isSymbolicLink())
    assert.equal(fs.realpathSync(linked), fs.realpathSync(coreOut))
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})
