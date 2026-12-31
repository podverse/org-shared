import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  SANDBOX_ABC_SKILLS_TMPFS_SIZE,
  SANDBOX_CONTAINER_PLAN_REVISION,
  SANDBOX_GIT_COMMON_OVERLAY,
  SANDBOX_NPM_CACHE_TMPFS_SIZE,
  SANDBOX_ORG_SHARED_SKILLS_TARGET,
  assertSafeMountSource,
  buildContainerRunPlan,
  containerNameForSession,
  getOrgSharedLlmSkillsPath,
  makeSessionId,
  opencodeDataVolumeName,
  proxyNameForSession,
} from '../src/container-plan.mjs'
import { getSandboxProfile } from '../src/profiles.mjs'
import { parseCliArgs } from '../bin/org-sandbox.mjs'

const HOME = '/Users/testuser'
const WORKTREE = path.join(HOME, 'repos/worktrees/podverse_feat_demo')
const GIT_DIR = path.join(HOME, 'repos/podverse/.git/worktrees/podverse_feat_demo')
const GIT_COMMON_DIR = path.join(HOME, 'repos/podverse/.git')

function orgSharedSkillsMount() {
  return {
    type: 'bind',
    source: getOrgSharedLlmSkillsPath(),
    target: SANDBOX_ORG_SHARED_SKILLS_TARGET,
    readonly: true,
  }
}

function baseParams(overrides = {}) {
  return {
    containerName: 'org-sandbox-podverse-s1-abc123',
    image: 'org-sandbox:local',
    worktreePath: WORKTREE,
    gitInfo: {
      worktreePath: WORKTREE,
      gitDir: GIT_DIR,
      gitCommonDir: GIT_COMMON_DIR,
      isPrimary: false,
    },
    profile: getSandboxProfile('podverse'),
    slot: 1,
    slotEnv: {
      WORKTREE_REPO: 'podverse',
      WORKTREE_SLOT: '1',
      DB_APP_NAME: 'podverse_app_s1',
      KEYVALDB_DB: '2',
    },
    gitIdentity: { name: 'Operator Name', email: 'operator@example.com' },
    containerUid: 501,
    containerGid: 1000,
    proxyName: 'org-sandbox-egress-podverse-s1-abc123',
    devSecretKeys: ['PODCAST_INDEX_AUTH_KEY'],
    homeDir: HOME,
    ...overrides,
  }
}

test('plan mounts the worktree, narrow linked-worktree git metadata, and read-only global skills', () => {
  const plan = buildContainerRunPlan(baseParams())
  const mountArgs = []
  for (let i = 0; i < plan.args.length; i += 1) {
    if (plan.args[i] === '--mount') mountArgs.push(plan.args[i + 1])
  }
  assert.equal(mountArgs.length, 5)
  assert.equal(
    mountArgs[0],
    'type=volume,source=org-sandbox-opencode-data-podverse-s1,target=/home/agent/.local/share/opencode'
  )
  assert.equal(mountArgs[1], `type=bind,source=${WORKTREE},target=/workspace`)
  assert.equal(mountArgs[2], `type=bind,source=${GIT_COMMON_DIR},target=/run/git/common`)
  assert.equal(
    mountArgs[3],
    `type=bind,source=${GIT_DIR},target=/run/git/common/worktrees/podverse_feat_demo`
  )
  assert.equal(
    mountArgs[4],
    `type=bind,source=${getOrgSharedLlmSkillsPath()},target=${SANDBOX_ORG_SHARED_SKILLS_TARGET},readonly`
  )
  for (const mountArg of mountArgs) {
    assert.doesNotMatch(mountArg, /\.config|\/\.ssh|\/\.aws|\/var\/run\/docker\.sock|\.gitconfig/)
    assert.doesNotMatch(mountArg, new RegExp(`source=${HOME}(,|$)`))
  }
})

test('plan mounts only org-shared llm/skills read-only for global abc skills', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-skills-mount-'))
  try {
    const skills = path.join(tmp, 'org-shared/llm/skills')
    fs.mkdirSync(skills, { recursive: true })
    const plan = buildContainerRunPlan(
      baseParams({ homeDir: tmp, orgSharedSkillsPath: skills })
    )
    const skillMounts = plan.mounts.filter(
      (mount) => mount.target === SANDBOX_ORG_SHARED_SKILLS_TARGET
    )
    assert.equal(skillMounts.length, 1)
    assert.deepEqual(skillMounts[0], {
      type: 'bind',
      source: skills,
      target: SANDBOX_ORG_SHARED_SKILLS_TARGET,
      readonly: true,
    })
    assert.ok(
      plan.args.includes(
        `type=bind,source=${skills},target=${SANDBOX_ORG_SHARED_SKILLS_TARGET},readonly`
      )
    )
    assert.equal(plan.mounts.some((mount) => mount.source === path.dirname(skills)), false)
    assert.throws(
      () =>
        buildContainerRunPlan(
          baseParams({
            homeDir: tmp,
            orgSharedSkillsPath: path.join(tmp, '.config/org-shared/llm/skills'),
          })
        ),
      /Refusing to mount sensitive host path/
    )
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('linked worktree with submodules mirrors host relative paths for submodule git metadata', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-submodule-'))
  try {
    const primary = path.join(tmp, 'podverse')
    const commonDir = path.join(primary, '.git')
    const worktree = path.join(tmp, 'worktrees', 'podverse_feat_alias')
    const gitDir = path.join(commonDir, 'worktrees', 'podverse_feat_alias')
    fs.mkdirSync(gitDir, { recursive: true })
    fs.mkdirSync(worktree, { recursive: true })
    fs.writeFileSync(path.join(worktree, '.gitmodules'), '[submodule "org-shared"]\n')
    const plan = buildContainerRunPlan(
      baseParams({
        worktreePath: worktree,
        gitInfo: {
          worktreePath: worktree,
          primaryRoot: primary,
          gitDir,
          gitCommonDir: commonDir,
          isPrimary: false,
        },
      })
    )
    const mounts = plan.mounts
    assert.equal(mounts.length, 6)
    assert.deepEqual(
      mounts.slice(3, 5).map((mount) => `${mount.source}=>${mount.target}`),
      [`${commonDir}=>/podverse/.git`, `${worktree}=>/podverse_feat_alias`]
    )
    assert.deepEqual(mounts[5], orgSharedSkillsMount())
    assert.equal(plan.env.GIT_CONFIG_COUNT, '8')
    assert.equal(plan.env.GIT_CONFIG_VALUE_6, '/podverse')
    assert.equal(plan.env.GIT_CONFIG_VALUE_7, '/podverse_feat_alias')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('primary worktree mounts only that worktree', () => {
  const plan = buildContainerRunPlan(
    baseParams({
      gitInfo: {
        worktreePath: WORKTREE,
        gitDir: path.join(WORKTREE, '.git'),
        gitCommonDir: path.join(WORKTREE, '.git'),
        isPrimary: true,
      },
      slot: 0,
      slotEnv: { WORKTREE_REPO: 'podverse', WORKTREE_SLOT: '0' },
    })
  )
  const mounts = plan.mounts
  assert.equal(mounts.length, 2)
  assert.equal(mounts[0].source, WORKTREE)
  assert.deepEqual(mounts[1], orgSharedSkillsMount())
  assert.equal(plan.env.GIT_DIR, undefined)
  assert.equal(plan.env.GIT_WORK_TREE, undefined)
  assert.equal(plan.env.GIT_COMMON_DIR, SANDBOX_GIT_COMMON_OVERLAY)
  assert.equal(plan.env.ORG_SANDBOX_GIT_COMMON_SOURCE, '/workspace/.git')
  assert.equal(plan.env.ORG_SANDBOX_GIT_COMMON_OVERLAY, SANDBOX_GIT_COMMON_OVERLAY)
})

test('primary worktree overlays .git/config read-only to protect host git config', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-primary-config-'))
  try {
    const worktree = path.join(tmp, 'podverse')
    const gitDir = path.join(worktree, '.git')
    const configPath = path.join(gitDir, 'config')
    fs.mkdirSync(gitDir, { recursive: true })
    fs.writeFileSync(configPath, '[core]\n\trepositoryformatversion = 0\n')
    const plan = buildContainerRunPlan(
      baseParams({
        worktreePath: worktree,
        homeDir: tmp,
        gitInfo: {
          worktreePath: worktree,
          gitDir,
          gitCommonDir: gitDir,
          isPrimary: true,
        },
        slot: 0,
        slotEnv: { WORKTREE_REPO: 'podverse', WORKTREE_SLOT: '0' },
      })
    )
    assert.deepEqual(plan.mounts, [
      { type: 'bind', source: worktree, target: '/workspace', readonly: false },
      { type: 'bind', source: configPath, target: '/workspace/.git/config', readonly: true },
      orgSharedSkillsMount(),
    ])
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('primary worktree mounts config.worktree read-only when present', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-primary-worktree-config-'))
  try {
    const worktree = path.join(tmp, 'podverse')
    const gitDir = path.join(worktree, '.git')
    const configPath = path.join(gitDir, 'config')
    const worktreeConfigPath = path.join(gitDir, 'config.worktree')
    fs.mkdirSync(gitDir, { recursive: true })
    fs.writeFileSync(configPath, '[core]\n\trepositoryformatversion = 0\n')
    fs.writeFileSync(worktreeConfigPath, '[core]\n\tworktree = /host/only\n')
    const plan = buildContainerRunPlan(
      baseParams({
        worktreePath: worktree,
        homeDir: tmp,
        gitInfo: {
          worktreePath: worktree,
          gitDir,
          gitCommonDir: gitDir,
          isPrimary: true,
        },
        slot: 0,
        slotEnv: { WORKTREE_REPO: 'podverse', WORKTREE_SLOT: '0' },
      })
    )
    assert.deepEqual(plan.mounts, [
      { type: 'bind', source: worktree, target: '/workspace', readonly: false },
      { type: 'bind', source: configPath, target: '/workspace/.git/config', readonly: true },
      {
        type: 'bind',
        source: worktreeConfigPath,
        target: '/workspace/.git/config.worktree',
        readonly: true,
      },
      orgSharedSkillsMount(),
    ])
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('linked worktree mounts config.worktree read-only when present', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-linked-worktree-config-'))
  try {
    const primary = path.join(tmp, 'podverse')
    const commonDir = path.join(primary, '.git')
    const worktree = path.join(tmp, 'podverse_feat_demo')
    const gitDir = path.join(commonDir, 'worktrees', 'podverse_feat_demo')
    const configPath = path.join(commonDir, 'config')
    const worktreeConfigPath = path.join(gitDir, 'config.worktree')
    fs.mkdirSync(gitDir, { recursive: true })
    fs.mkdirSync(worktree, { recursive: true })
    fs.writeFileSync(configPath, '[core]\n\trepositoryformatversion = 0\n')
    fs.writeFileSync(worktreeConfigPath, '[core]\n\tworktree = /host/only\n')
    const plan = buildContainerRunPlan(
      baseParams({
        worktreePath: worktree,
        homeDir: tmp,
        gitInfo: {
          worktreePath: worktree,
          primaryRoot: primary,
          gitDir,
          gitCommonDir: commonDir,
          isPrimary: false,
        },
      })
    )
    assert.deepEqual(plan.mounts, [
      { type: 'bind', source: worktree, target: '/workspace', readonly: false },
      { type: 'bind', source: commonDir, target: '/run/git/common', readonly: false },
      {
        type: 'bind',
        source: gitDir,
        target: '/run/git/common/worktrees/podverse_feat_demo',
        readonly: false,
      },
      { type: 'bind', source: configPath, target: '/run/git/common/config', readonly: true },
      {
        type: 'bind',
        source: worktreeConfigPath,
        target: '/run/git/common/worktrees/podverse_feat_demo/config.worktree',
        readonly: true,
      },
      orgSharedSkillsMount(),
    ])
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('linked worktree mounts the shared git config read-only', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-linked-config-'))
  try {
    const primary = path.join(tmp, 'podverse')
    const commonDir = path.join(primary, '.git')
    const worktree = path.join(tmp, 'podverse_feat_demo')
    const gitDir = path.join(commonDir, 'worktrees', 'podverse_feat_demo')
    const configPath = path.join(commonDir, 'config')
    fs.mkdirSync(gitDir, { recursive: true })
    fs.mkdirSync(worktree, { recursive: true })
    fs.writeFileSync(configPath, '[core]\n\trepositoryformatversion = 0\n')
    const plan = buildContainerRunPlan(
      baseParams({
        worktreePath: worktree,
        homeDir: tmp,
        gitInfo: {
          worktreePath: worktree,
          primaryRoot: primary,
          gitDir,
          gitCommonDir: commonDir,
          isPrimary: false,
        },
      })
    )
    assert.deepEqual(plan.mounts, [
      { type: 'bind', source: worktree, target: '/workspace', readonly: false },
      { type: 'bind', source: commonDir, target: '/run/git/common', readonly: false },
      {
        type: 'bind',
        source: gitDir,
        target: '/run/git/common/worktrees/podverse_feat_demo',
        readonly: false,
      },
      { type: 'bind', source: configPath, target: '/run/git/common/config', readonly: true },
      orgSharedSkillsMount(),
    ])
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('linked worktree mounts its .git gitfile read-only to protect the host pointer', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-linked-gitfile-'))
  try {
    const primary = path.join(tmp, 'podverse')
    const commonDir = path.join(primary, '.git')
    const worktree = path.join(tmp, 'podverse_feat_demo')
    const gitDir = path.join(commonDir, 'worktrees', 'podverse_feat_demo')
    const gitFile = path.join(worktree, '.git')
    fs.mkdirSync(gitDir, { recursive: true })
    fs.mkdirSync(worktree, { recursive: true })
    fs.writeFileSync(gitFile, `gitdir: ${gitDir}\n`)
    const plan = buildContainerRunPlan(
      baseParams({
        worktreePath: worktree,
        homeDir: tmp,
        gitInfo: {
          worktreePath: worktree,
          primaryRoot: primary,
          gitDir,
          gitCommonDir: commonDir,
          isPrimary: false,
        },
      })
    )
    assert.deepEqual(plan.mounts, [
      { type: 'bind', source: worktree, target: '/workspace', readonly: false },
      { type: 'bind', source: commonDir, target: '/run/git/common', readonly: false },
      {
        type: 'bind',
        source: gitDir,
        target: '/run/git/common/worktrees/podverse_feat_demo',
        readonly: false,
      },
      { type: 'bind', source: gitFile, target: '/workspace/.git', readonly: true },
      orgSharedSkillsMount(),
    ])
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('linked worktree with submodules mounts .git gitfile read-only at both alias paths', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-submodule-gitfile-'))
  try {
    const primary = path.join(tmp, 'podverse')
    const commonDir = path.join(primary, '.git')
    const worktree = path.join(tmp, 'worktrees', 'podverse_feat_alias')
    const gitDir = path.join(commonDir, 'worktrees', 'podverse_feat_alias')
    const gitFile = path.join(worktree, '.git')
    fs.mkdirSync(gitDir, { recursive: true })
    fs.mkdirSync(worktree, { recursive: true })
    fs.writeFileSync(path.join(worktree, '.gitmodules'), '[submodule "org-shared"]\n')
    fs.writeFileSync(gitFile, `gitdir: ${gitDir}\n`)
    const plan = buildContainerRunPlan(
      baseParams({
        worktreePath: worktree,
        homeDir: tmp,
        gitInfo: {
          worktreePath: worktree,
          primaryRoot: primary,
          gitDir,
          gitCommonDir: commonDir,
          isPrimary: false,
        },
      })
    )
    assert.deepEqual(
      plan.mounts
        .filter((mount) => mount.source === gitFile)
        .map((mount) => ({ target: mount.target, readonly: mount.readonly })),
      [
        { target: '/workspace/.git', readonly: true },
        { target: '/podverse_feat_alias/.git', readonly: true },
      ]
    )
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('linked worktree with submodules mounts both shared config alias paths read-only', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-submodule-config-'))
  try {
    const primary = path.join(tmp, 'podverse')
    const commonDir = path.join(primary, '.git')
    const worktree = path.join(tmp, 'worktrees', 'podverse_feat_alias')
    const gitDir = path.join(commonDir, 'worktrees', 'podverse_feat_alias')
    const configPath = path.join(commonDir, 'config')
    fs.mkdirSync(gitDir, { recursive: true })
    fs.mkdirSync(worktree, { recursive: true })
    fs.writeFileSync(configPath, '[core]\n\trepositoryformatversion = 0\n')
    fs.writeFileSync(path.join(worktree, '.gitmodules'), '[submodule "org-shared"]\n')
    const plan = buildContainerRunPlan(
      baseParams({
        worktreePath: worktree,
        homeDir: tmp,
        gitInfo: {
          worktreePath: worktree,
          primaryRoot: primary,
          gitDir,
          gitCommonDir: commonDir,
          isPrimary: false,
        },
      })
    )
    assert.deepEqual(
      plan.mounts.slice(4, 7).map((mount) => ({
        source: mount.source,
        target: mount.target,
        readonly: mount.readonly,
      })),
      [
        { source: commonDir, target: '/podverse/.git', readonly: false },
        { source: worktree, target: '/podverse_feat_alias', readonly: false },
        { source: configPath, target: '/podverse/.git/config', readonly: true },
      ]
    )
    assert.deepEqual(plan.mounts[7], orgSharedSkillsMount())
    assert.deepEqual(
      plan.mounts
        .filter((mount) => mount.source === configPath)
        .map((mount) => `${mount.target}:${mount.readonly}`),
      ['/run/git/common/config:true', '/podverse/.git/config:true']
    )
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('linked worktree with submodules mounts submodule gitfiles and admin configs read-only', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-submodule-metadata-'))
  try {
    const primary = path.join(tmp, 'podverse')
    const commonDir = path.join(primary, '.git')
    const worktree = path.join(tmp, 'worktrees', 'podverse_feat_submodules')
    const gitDir = path.join(commonDir, 'worktrees', 'podverse_feat_submodules')
    const submoduleGitFile = path.join(worktree, 'org-shared', '.git')
    fs.mkdirSync(gitDir, { recursive: true })
    fs.mkdirSync(path.dirname(submoduleGitFile), { recursive: true })
    fs.writeFileSync(
      path.join(worktree, '.gitmodules'),
      [
        '[submodule "org-shared"]',
        '\tpath = org-shared',
        '\turl = https://github.com/podverse/org-shared.git',
        '[submodule "missing"]',
        '\tpath = missing-submodule',
        '',
      ].join('\n')
    )
    fs.writeFileSync(submoduleGitFile, 'gitdir: ../../podverse/.git/modules/org-shared\n')
    const linkedConfig = path.join(gitDir, 'modules', 'org-shared', 'config')
    const linkedWorktreeConfig = path.join(gitDir, 'modules', 'org-shared', 'config.worktree')
    const commonConfig = path.join(commonDir, 'modules', 'org-shared', 'config')
    const commonWorktreeConfig = path.join(commonDir, 'modules', 'org-shared', 'config.worktree')
    for (const file of [linkedConfig, linkedWorktreeConfig, commonConfig, commonWorktreeConfig]) {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, '[core]\n\tworktree = /workspace\n')
    }
    const plan = buildContainerRunPlan(
      baseParams({
        worktreePath: worktree,
        homeDir: tmp,
        gitInfo: {
          worktreePath: worktree,
          primaryRoot: primary,
          gitDir,
          gitCommonDir: commonDir,
          isPrimary: false,
        },
      })
    )
    const targetsFor = (source) =>
      plan.mounts
        .filter((mount) => mount.source === source)
        .map((mount) => ({ target: mount.target, readonly: mount.readonly }))
    assert.deepEqual(targetsFor(submoduleGitFile), [
      { target: '/workspace/org-shared/.git', readonly: true },
      { target: '/podverse_feat_submodules/org-shared/.git', readonly: true },
    ])
    assert.deepEqual(targetsFor(linkedConfig), [
      {
        target:
          '/run/git/common/worktrees/podverse_feat_submodules/modules/org-shared/config',
        readonly: true,
      },
      {
        target:
          '/podverse/.git/worktrees/podverse_feat_submodules/modules/org-shared/config',
        readonly: true,
      },
    ])
    assert.deepEqual(targetsFor(linkedWorktreeConfig), [
      {
        target:
          '/run/git/common/worktrees/podverse_feat_submodules/modules/org-shared/config.worktree',
        readonly: true,
      },
      {
        target:
          '/podverse/.git/worktrees/podverse_feat_submodules/modules/org-shared/config.worktree',
        readonly: true,
      },
    ])
    assert.deepEqual(targetsFor(commonConfig), [
      { target: '/run/git/common/modules/org-shared/config', readonly: true },
      { target: '/podverse/.git/modules/org-shared/config', readonly: true },
    ])
    assert.deepEqual(targetsFor(commonWorktreeConfig), [
      { target: '/run/git/common/modules/org-shared/config.worktree', readonly: true },
      { target: '/podverse/.git/modules/org-shared/config.worktree', readonly: true },
    ])
    assert.equal(
      plan.mounts.some((mount) => mount.target.includes('missing-submodule')),
      false
    )
    for (const mount of plan.mounts) {
      if (mount.target.endsWith('/config') || mount.target.endsWith('/config.worktree')) {
        assert.equal(mount.readonly, true)
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('submodule discovery handles quoted paths and falls back to the path basename', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-submodule-fallback-'))
  try {
    const primary = path.join(tmp, 'podverse')
    const commonDir = path.join(primary, '.git')
    const worktree = path.join(tmp, 'worktrees', 'podverse_feat_fallback')
    const gitDir = path.join(commonDir, 'worktrees', 'podverse_feat_fallback')
    const submoduleGitFile = path.join(worktree, 'vendor', 'foo', '.git')
    fs.mkdirSync(gitDir, { recursive: true })
    fs.mkdirSync(path.dirname(submoduleGitFile), { recursive: true })
    fs.writeFileSync(
      path.join(worktree, '.gitmodules'),
      [
        '[submodule "renamed-submodule"]',
        '\tpath = "vendor/foo"',
        '[submodule "absent"]',
        '\tpath = absent/submodule',
        '',
      ].join('\n')
    )
    fs.writeFileSync(submoduleGitFile, 'gitdir: ../../../podverse/.git/modules/foo\n')
    const linkedConfig = path.join(gitDir, 'modules', 'foo', 'config')
    const commonWorktreeConfig = path.join(commonDir, 'modules', 'foo', 'config.worktree')
    for (const file of [linkedConfig, commonWorktreeConfig]) {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, '[core]\n\tworktree = /workspace\n')
    }
    const plan = buildContainerRunPlan(
      baseParams({
        worktreePath: worktree,
        homeDir: tmp,
        gitInfo: {
          worktreePath: worktree,
          primaryRoot: primary,
          gitDir,
          gitCommonDir: commonDir,
          isPrimary: false,
        },
      })
    )
    const targetsFor = (source) =>
      plan.mounts
        .filter((mount) => mount.source === source)
        .map((mount) => `${mount.target}:${mount.readonly}`)
    assert.deepEqual(targetsFor(submoduleGitFile), [
      '/workspace/vendor/foo/.git:true',
      '/podverse_feat_fallback/vendor/foo/.git:true',
    ])
    assert.deepEqual(targetsFor(linkedConfig), [
      '/run/git/common/worktrees/podverse_feat_fallback/modules/foo/config:true',
      '/podverse/.git/worktrees/podverse_feat_fallback/modules/foo/config:true',
    ])
    assert.deepEqual(targetsFor(commonWorktreeConfig), [
      '/run/git/common/modules/foo/config.worktree:true',
      '/podverse/.git/modules/foo/config.worktree:true',
    ])
    assert.equal(
      plan.mounts.some((mount) => mount.target.includes('renamed-submodule')),
      false
    )
    assert.equal(
      plan.mounts.some((mount) => mount.target.includes('absent/submodule')),
      false
    )
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('primary worktree mounts submodule gitfiles read-only', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-sandbox-primary-submodule-gitfile-'))
  try {
    const worktree = path.join(tmp, 'podverse')
    const gitDir = path.join(worktree, '.git')
    const submoduleGitFile = path.join(worktree, 'org-shared', '.git')
    fs.mkdirSync(gitDir, { recursive: true })
    fs.mkdirSync(path.dirname(submoduleGitFile), { recursive: true })
    fs.writeFileSync(
      path.join(worktree, '.gitmodules'),
      '[submodule "org-shared"]\n\tpath = org-shared\n'
    )
    fs.writeFileSync(submoduleGitFile, 'gitdir: ../../.git/modules/org-shared\n')
    const plan = buildContainerRunPlan(
      baseParams({
        worktreePath: worktree,
        homeDir: tmp,
        gitInfo: {
          worktreePath: worktree,
          gitDir,
          gitCommonDir: gitDir,
          isPrimary: true,
        },
        slot: 0,
        slotEnv: { WORKTREE_REPO: 'podverse', WORKTREE_SLOT: '0' },
      })
    )
    assert.deepEqual(
      plan.mounts
        .filter((mount) => mount.source === submoduleGitFile)
        .map((mount) => ({ target: mount.target, readonly: mount.readonly })),
      [{ target: '/workspace/org-shared/.git', readonly: true }]
    )
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('container hardening flags, proxy/network env, git identity, and slot env are set', () => {
  const plan = buildContainerRunPlan(baseParams())
  for (const expected of [
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges:true',
    '--read-only',
    'podverse_sandbox_internal',
    'org-sandbox:local',
  ]) {
    assert.ok(plan.args.includes(expected) || plan.args.some((a) => a.includes(expected)), expected)
  }
  assert.equal(plan.env.GIT_AUTHOR_NAME, 'Operator Name')
  assert.equal(plan.env.GIT_AUTHOR_EMAIL, 'operator@example.com')
  assert.equal(plan.env.GIT_COMMITTER_NAME, 'Operator Name')
  assert.equal(plan.env.GIT_COMMITTER_EMAIL, 'operator@example.com')
  assert.equal(plan.env.HTTP_PROXY, 'http://org-sandbox-egress-podverse-s1-abc123:3128')
  assert.equal(plan.env.HTTPS_PROXY, plan.env.HTTP_PROXY)
  assert.match(plan.env.NO_PROXY, /podverse_local_db/)
  assert.match(plan.env.NO_PROXY, /podverse_local_directory_filter/)
  assert.equal(plan.env.WORKTREE_SLOT, '1')
  assert.equal(plan.env.WORKTREE_DB_SUFFIX, undefined)
  assert.equal(plan.env.DB_APP_NAME, 'podverse_app_s1')
  assert.equal(plan.env.PLAYWRIGHT_BROWSERS_PATH, '/opt/ms-playwright')
  assert.equal(plan.env.WORKTREE_STATE_DIR, '/run/secrets/worktree-env')
  assert.equal(plan.env.GIT_DIR, '/run/git/common/worktrees/podverse_feat_demo')
  assert.equal(plan.env.GIT_COMMON_DIR, SANDBOX_GIT_COMMON_OVERLAY)
  assert.equal(plan.env.GIT_WORK_TREE, '/workspace')
  assert.equal(plan.env.ORG_SANDBOX_GIT_COMMON_SOURCE, '/run/git/common')
  assert.equal(plan.env.ORG_SANDBOX_GIT_COMMON_OVERLAY, SANDBOX_GIT_COMMON_OVERLAY)
  assert.equal(plan.env.GIT_CONFIG_VALUE_2, '/run/git/common/worktrees/podverse_feat_demo')
  assert.equal(plan.env.GIT_CONFIG_VALUE_3, '!/tmp/org-sandbox-bin/git-credential-helper')
  assert.equal(plan.env.GIT_CONFIG_VALUE_4, 'git@github.com:')
  assert.equal(plan.env.GIT_CONFIG_VALUE_5, 'ssh://git@github.com/')
  assert.equal(plan.env.BAO_TOKEN, undefined)
  assert.equal(plan.env.VAULT_TOKEN, undefined)
  assert.equal(plan.env.GH_TOKEN, undefined)
  assert.equal(plan.env.ORG_SANDBOX_PLAN_REVISION, SANDBOX_CONTAINER_PLAN_REVISION)
  assert.equal(plan.env.ORG_SANDBOX_ORG_SHARED_SKILLS, SANDBOX_ORG_SHARED_SKILLS_TARGET)
  assert.ok(
    plan.args.includes(
      `/home/agent/.npm:rw,nosuid,nodev,exec,size=${SANDBOX_NPM_CACHE_TMPFS_SIZE},uid=501,gid=1000`
    )
  )
  assert.ok(
    plan.args.includes(
      `/home/agent/.agents:rw,nosuid,nodev,exec,size=${SANDBOX_ABC_SKILLS_TMPFS_SIZE},uid=501,gid=1000`
    )
  )
  assert.equal(SANDBOX_NPM_CACHE_TMPFS_SIZE, '4g')
  assert.equal(SANDBOX_ABC_SKILLS_TMPFS_SIZE, '4m')
})

test('dev secrets are injected by env name only, never by value in argv', () => {
  const plan = buildContainerRunPlan(
    baseParams({ devSecretKeys: ['PODCAST_INDEX_AUTH_KEY', 'PODCAST_INDEX_SECRET_KEY'] })
  )
  assert.ok(plan.args.includes('PODCAST_INDEX_AUTH_KEY'))
  assert.ok(plan.args.includes('PODCAST_INDEX_SECRET_KEY'))
  assert.equal(plan.secretEnvKeys.join(','), 'PODCAST_INDEX_AUTH_KEY,PODCAST_INDEX_SECRET_KEY')
  assert.equal(plan.env.PODCAST_INDEX_AUTH_KEY, undefined)
  assert.equal(
    plan.args.some((arg) => arg.startsWith('PODCAST_INDEX_AUTH_KEY=')),
    false
  )
  assert.throws(
    () => buildContainerRunPlan(baseParams({ devSecretKeys: ['PATH'] })),
    /protected environment key/
  )
  assert.throws(
    () => buildContainerRunPlan(baseParams({ devSecretKeys: ['GIT_AUTHOR_NAME'] })),
    /protected environment key/
  )
})

test('mount source safety rejects home and sensitive host locations', () => {
  assert.doesNotThrow(() => assertSafeMountSource(WORKTREE, { homeDir: HOME }))
  assert.doesNotThrow(() =>
    assertSafeMountSource(getOrgSharedLlmSkillsPath(), { homeDir: HOME })
  )
  for (const bad of [
    HOME,
    path.join(HOME, '.config'),
    path.join(HOME, '.config/podverse'),
    path.join(HOME, '.ssh'),
    path.join(HOME, '.aws'),
    '/var/run/docker.sock',
    '/',
  ]) {
    assert.throws(() => assertSafeMountSource(bad, { homeDir: HOME }), /Refusing to mount/)
  }
})

test('CLI parser handles up, exec, refresh-env, and down command forms', () => {
  assert.deepEqual(
    parseCliArgs([
      'up',
      '--repo',
      'podverse',
      '--worktree',
      '/tmp/wt',
      '--allow-domain',
      'feeds.example.org',
      '--allow-domain',
      'api.example.org',
      '--with-dev-secrets',
    ]),
    {
      command: 'up',
      allowDomains: ['feeds.example.org', 'api.example.org'],
      withDevSecrets: true,
      json: false,
      target: 'auto',
      repo: 'podverse',
      worktree: '/tmp/wt',
    }
  )
  assert.deepEqual(
    parseCliArgs(['exec', '--worktree', '/tmp/wt', '--', 'npm', 'test', '--watch=false']),
    {
      command: 'exec',
      allowDomains: [],
      withDevSecrets: false,
      json: false,
      target: 'auto',
      worktree: '/tmp/wt',
      commandArgs: ['npm', 'test', '--watch=false'],
    }
  )
  assert.equal(parseCliArgs(['refresh-env', '--worktree', '/tmp/wt']).command, 'refresh-env')
  assert.equal(parseCliArgs(['refresh-token', '--worktree', '/tmp/wt']).command, 'refresh-token')
  assert.equal(
    parseCliArgs(['refresh-token', '--worktree', '/tmp/wt', '--repo', 'org-shared']).repo,
    'org-shared'
  )
  assert.equal(parseCliArgs(['down', '--worktree', '/tmp/wt']).command, 'down')
  assert.throws(() => parseCliArgs(['up', '--repo', 'podverse']), /--worktree/)
  assert.throws(
    () => parseCliArgs(['exec', '--worktree', '/tmp/wt']),
    /command after --/
  )
})

test('v4v-io repositories map to the v4v-io GitHub organization', () => {
  assert.equal(getSandboxProfile('metaboost.cc').githubRepo, 'podverse/metaboost.cc')
  assert.equal(getSandboxProfile('metaboost-registry').githubRepo, 'v4v-io/metaboost-registry')
  assert.equal(getSandboxProfile('org-shared').githubRepo, 'podverse/org-shared')
})

test('session ids are deterministic and container/proxy names are scoped', () => {
  const id = makeSessionId({ repo: 'podverse', slot: 2, worktreePath: '/tmp/a' })
  assert.match(id, /^podverse-s2-[a-f0-9]{10}$/)
  assert.equal(id, makeSessionId({ repo: 'podverse', slot: 2, worktreePath: '/tmp/a' }))
  assert.equal(containerNameForSession(id), `org-sandbox-${id}`)
  assert.equal(proxyNameForSession(id), `org-sandbox-egress-${id}`)
})

test('opencodeDataVolumeName isolates worktree slots while preserving slot 0 compatibility', () => {
  assert.equal(opencodeDataVolumeName('podverse', 0), 'org-sandbox-opencode-data-podverse')
  assert.equal(opencodeDataVolumeName('podverse', 1), 'org-sandbox-opencode-data-podverse-s1')
  assert.notEqual(
    opencodeDataVolumeName('org-shared', 1),
    opencodeDataVolumeName('org-shared', 2)
  )
  assert.notEqual(
    opencodeDataVolumeName('org-shared', 0),
    opencodeDataVolumeName('org-shared', 1)
  )
  assert.throws(() => opencodeDataVolumeName('podverse', -1), /Invalid sandbox slot/)
})

test('dev node_modules volume mounts extend plan mounts and args after bind mounts', () => {
  const nodeModulesMounts = [
    {
      type: 'volume',
      source: 'org-sandbox-node-modules-podverse-hash-root-deadbeef',
      target: '/workspace/node_modules',
      readonly: false,
    },
    {
      type: 'volume',
      source: 'org-sandbox-node-modules-podverse-hash-apps-mobile-deadbeef',
      target: '/workspace/apps/mobile/node_modules',
      readonly: false,
    },
  ]
  const plan = buildContainerRunPlan(baseParams({ nodeModulesMounts, devEnvPort: 4310 }))
  assert.equal(plan.mounts.length, 6)
  assert.deepEqual(plan.mounts[3], orgSharedSkillsMount())
  assert.deepEqual(plan.mounts.slice(4), nodeModulesMounts)
  assert.ok(
    plan.args.includes(
      'type=volume,source=org-sandbox-node-modules-podverse-hash-root-deadbeef,target=/workspace/node_modules'
    )
  )
  assert.equal(plan.env.DEV_ENV_PORT, '4310')
  assert.equal(plan.nodeModulesMounts.length, 2)
  assert.throws(
    () =>
      buildContainerRunPlan(
        baseParams({
          nodeModulesMounts: [
            { type: 'volume', source: 'vol', target: '/etc/node_modules', readonly: false },
          ],
        })
      ),
    /outside \/workspace/
  )
})

test('container env translates backing hosts/ports and preserves host-browser cookie/origin env', () => {
  const plan = buildContainerRunPlan(
    baseParams({
      slotEnv: {
        WORKTREE_REPO: 'podverse',
        WORKTREE_SLOT: '1',
        DB_APP_NAME: 'podverse_app_s1',
        DB_PORT: '5432',
        KEYVALDB_PORT: '6379',
        MESSAGE_QUEUE_PORT: '5684',
        TEST_MQ_PORT: '5684',
        DIRECTORY_FILTER_PORT: '7700',
        MAILER_PORT: '1025',
        MAILPIT_HTTP_PORT: '8025',
        API_PORT: '13100',
        WEB_PORT: '13102',
      },
    })
  )
  assert.equal(plan.env.DB_HOST, 'podverse_local_db')
  assert.equal(plan.env.KEYVALDB_HOST, 'podverse_local_keyvaldb')
  assert.equal(plan.env.MESSAGE_QUEUE_HOST, 'podverse_local_mq')
  assert.equal(plan.env.MESSAGE_QUEUE_PORT, '5672')
  assert.equal(plan.env.TEST_MQ_PORT, '5672')
  assert.equal(plan.env.MAILER_HOST, 'podverse_e2e_mailpit')
  assert.equal(plan.env.API_PORT, '13100')
  assert.equal(plan.env.COOKIE_DOMAIN, 'localhost')
  assert.equal(plan.env.API_COOKIE_DOMAIN, 'localhost')
  assert.equal(plan.env.HOST, '0.0.0.0')
  assert.equal(plan.env.ORG_SANDBOX_CONTAINER, '1')

  const mbPlan = buildContainerRunPlan(
    baseParams({
      profile: getSandboxProfile('metaboost'),
      slotEnv: {
        WORKTREE_REPO: 'metaboost',
        WORKTREE_SLOT: '2',
        DB_PORT: '5532',
        KEYVALDB_PORT: '6479',
        MAILER_PORT: '1026',
        MAILPIT_HTTP_PORT: '8026',
        STORYBOOK_PORT: '14280',
      },
    })
  )
  assert.equal(mbPlan.env.DB_HOST, 'metaboost_local_postgres')
  assert.equal(mbPlan.env.DB_PORT, '5432')
  assert.equal(mbPlan.env.KEYVALDB_HOST, 'metaboost_local_valkey')
  assert.equal(mbPlan.env.KEYVALDB_PORT, '6379')
  assert.equal(mbPlan.env.MAILER_HOST, 'metaboost_e2e_mailpit')
  assert.equal(mbPlan.env.MAILER_PORT, '1025')
  assert.equal(mbPlan.env.MAILPIT_HTTP_PORT, '8025')
  assert.equal(mbPlan.env.STORYBOOK_PORT, '14280')
})

test('CLI parser handles dev and deps command forms', () => {
  assert.deepEqual(
    parseCliArgs([
      'dev',
      'up',
      '--repo',
      'podverse',
      '--worktree',
      '/tmp/wt',
      '--profile',
      'storybook',
      '--detach',
    ]),
    {
      command: 'dev',
      devCommand: 'up',
      allowDomains: [],
      withDevSecrets: false,
      json: false,
      profile: 'storybook',
      detach: true,
      repo: 'podverse',
      worktree: '/tmp/wt',
    }
  )
  assert.deepEqual(parseCliArgs(['dev', 'ports', '--worktree', '/tmp/wt']), {
    command: 'dev',
    devCommand: 'ports',
    allowDomains: [],
    withDevSecrets: false,
    json: false,
    worktree: '/tmp/wt',
  })
  assert.equal(parseCliArgs(['dev', 'logs', '--worktree', '/tmp/wt']).lines, 200)
  assert.equal(parseCliArgs(['dev', 'logs', '--worktree', '/tmp/wt', '--lines', '25']).lines, 25)
  assert.equal(parseCliArgs(['dev', 'down', '--worktree', '/tmp/wt']).devCommand, 'down')
  assert.equal(parseCliArgs(['deps', '--worktree', '/tmp/wt']).command, 'deps')
  assert.equal(parseCliArgs(['deps', '--worktree', '/tmp/wt', '--refresh']).refresh, true)
  assert.throws(() => parseCliArgs(['dev', 'up', '--worktree', '/tmp/wt']), /requires --repo/)
  assert.throws(() => parseCliArgs(['dev', 'nope']), /Unknown dev subcommand/)
  assert.throws(() => parseCliArgs(['deps']), /requires --worktree/)
})

test('dev ingress proxy name and multi-port args are scoped and validated', async () => {
  const { buildMultiIngressProxyArgs, devIngressProxyNameForSession } = await import(
    '../src/container-plan.mjs'
  )
  assert.equal(
    devIngressProxyNameForSession('podverse-s1-abc'),
    'org-sandbox-dev-ingress-podverse-s1-abc'
  )
  const args = buildMultiIngressProxyArgs({
    ingressProxyName: 'org-sandbox-dev-ingress-podverse-s1-abc',
    targetContainerName: 'org-sandbox-podverse-s1-abc',
    forwards: [
      { listenPort: 13100, targetPort: 13100 },
      { listenPort: 13102, targetPort: 13102 },
    ],
    sessionId: 'podverse-s1-abc',
  })
  assert.deepEqual(args, [
    'up',
    '--name',
    'org-sandbox-dev-ingress-podverse-s1-abc',
    '--target-host',
    'org-sandbox-podverse-s1-abc',
    '--internal-network',
    'podverse_sandbox_internal',
    '--ingress-network',
    'podverse_sandbox_ingress',
    '--image',
    'org-sandbox-ingress-proxy:local',
    '--forward',
    '13100:13100',
    '--forward',
    '13102:13102',
    '--session-id',
    'podverse-s1-abc',
  ])
  assert.throws(
    () =>
      buildMultiIngressProxyArgs({
        ingressProxyName: 'proxy',
        targetContainerName: 'target',
        forwards: [],
      }),
    /forwards are required/
  )
})
