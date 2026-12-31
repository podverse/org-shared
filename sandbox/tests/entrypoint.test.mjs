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

function baseEntrypointEnv(temp, overrides = {}) {
  return {
    ...process.env,
    HOME: temp,
    XDG_CACHE_HOME: path.join(temp, 'cache'),
    XDG_CONFIG_HOME: path.join(temp, 'config'),
    XDG_DATA_HOME: path.join(temp, 'data'),
    npm_config_cache: path.join(temp, 'npm'),
    ORG_SANDBOX_BUNDLED_PLUGINS: path.join(temp, 'no-plugins'),
    ORG_SANDBOX_CORE_RULES: path.join(temp, 'no-core-rules'),
    ...overrides,
  }
}

test('entrypoint links only abc* skills with SKILL.md and preserves repo-local precedence', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-abc-skills-'))
  try {
    const skillsSource = path.join(temp, 'org-shared/llm/skills')
    const workspace = path.join(temp, 'workspace')
    const localSkill = path.join(workspace, '.agents/skills/abcwtpr')
    fs.mkdirSync(path.join(skillsSource, 'abcarchive'), { recursive: true })
    fs.mkdirSync(path.join(skillsSource, 'abcwtpr'), { recursive: true })
    fs.mkdirSync(path.join(skillsSource, 'abcno-skill-md'), { recursive: true })
    fs.mkdirSync(path.join(skillsSource, 'other'), { recursive: true })
    fs.writeFileSync(path.join(skillsSource, 'abcarchive/SKILL.md'), '---\n---\n')
    fs.writeFileSync(path.join(skillsSource, 'abcwtpr/SKILL.md'), '---\n---\n')
    fs.writeFileSync(path.join(skillsSource, 'other/SKILL.md'), '---\n---\n')
    fs.mkdirSync(localSkill, { recursive: true })
    fs.writeFileSync(path.join(localSkill, 'SKILL.md'), '---\n# local\n---\n')

    const env = baseEntrypointEnv(temp, {
      ORG_SANDBOX_ORG_SHARED_SKILLS: skillsSource,
      ORG_SANDBOX_WORKTREE: workspace,
    })
    const result = spawnSync('bash', [entrypoint, 'true'], { env, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)

    const globalSkills = path.join(temp, '.agents/skills')
    const archiveLink = path.join(globalSkills, 'abcarchive')
    assert.ok(fs.lstatSync(archiveLink).isSymbolicLink())
    assert.equal(fs.realpathSync(archiveLink), fs.realpathSync(path.join(skillsSource, 'abcarchive')))
    assert.equal(fs.existsSync(path.join(globalSkills, 'abcwtpr')), false)
    assert.equal(fs.existsSync(path.join(globalSkills, 'abcno-skill-md')), false)
    assert.equal(fs.existsSync(path.join(globalSkills, 'other')), false)
    assert.equal(fs.readFileSync(path.join(localSkill, 'SKILL.md'), 'utf8'), '---\n# local\n---\n')
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})

test('entrypoint handles missing and unreadable org-shared skills mounts without failing start', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-abc-skills-missing-'))
  try {
    const missingSource = path.join(temp, 'missing-skills')
    let result = spawnSync('bash', [entrypoint, 'true'], {
      env: baseEntrypointEnv(temp, { ORG_SANDBOX_ORG_SHARED_SKILLS: missingSource }),
      encoding: 'utf8',
    })
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(fs.readdirSync(path.join(temp, '.agents/skills')), [])

    const fileSource = path.join(temp, 'not-a-directory')
    fs.writeFileSync(fileSource, 'not a directory\n')
    result = spawnSync('bash', [entrypoint, 'true'], {
      env: baseEntrypointEnv(temp, { ORG_SANDBOX_ORG_SHARED_SKILLS: fileSource }),
      encoding: 'utf8',
    })
    assert.equal(result.status, 0, result.stderr)

    const unreadableSource = path.join(temp, 'unreadable-skills')
    fs.mkdirSync(path.join(unreadableSource, 'abcarchive'), { recursive: true })
    fs.writeFileSync(path.join(unreadableSource, 'abcarchive/SKILL.md'), '---\n---\n')
    fs.chmodSync(unreadableSource, 0o000)
    result = spawnSync('bash', [entrypoint, 'true'], {
      env: baseEntrypointEnv(temp, { ORG_SANDBOX_ORG_SHARED_SKILLS: unreadableSource }),
      encoding: 'utf8',
    })
    fs.chmodSync(unreadableSource, 0o700)
    assert.equal(result.status, 0, result.stderr)
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})
