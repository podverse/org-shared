#!/usr/bin/env node
// Move legacy root-level worktrees under <repos-root>/worktrees/ and root
// workspace files under <repos-root>/workspaces/. Safe to run more than once.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getOrgConfigDir } from '../../worktree-env/src/config.mjs'
import { worktreesRoot, workspacesRoot } from '../../worktree-env/src/layout.mjs'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const ORG_SHARED_ROOT = path.resolve(SCRIPT_DIR, '..', '..')

function fail(message) {
  throw new Error(message)
}

function runGit(repo, args, { allowFail = false } = {}) {
  const prefix = repo.gitDir
    ? ['--git-dir', repo.gitDir, '--work-tree', repo.gitDir]
    : ['-C', repo.path]
  const label = repo.gitDir
    ? `--git-dir ${repo.gitDir} --work-tree ${repo.gitDir}`
    : `-C ${repo.path}`
  const result = spawnSync('git', [...prefix, ...args], { encoding: 'utf8' })
  if (result.error) fail(`Could not run git: ${result.error.message}`)
  if (result.status !== 0 && !allowFail) {
    fail(`git ${label} ${args.join(' ')} failed: ${(result.stderr || result.stdout || '').trim()}`)
  }
  return result.status === 0 ? String(result.stdout || '').trim() : null
}

function git(cwd, args, options) {
  return runGit({ path: cwd }, args, options)
}

function primaryCheckoutRoot(repo) {
  const common = git(repo, ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    allowFail: true,
  })
  if (common) {
    const commonPath = path.resolve(common)
    if (path.basename(commonPath) === '.git') return path.dirname(commonPath)
  }
  const superproject = git(repo, ['rev-parse', '--show-superproject-working-tree'], {
    allowFail: true,
  })
  if (superproject) return primaryCheckoutRoot(superproject)
  return fs.realpathSync(repo)
}

function defaultReposRoot() {
  return path.dirname(primaryCheckoutRoot(ORG_SHARED_ROOT))
}

function parseArgs(argv) {
  const args = { root: null, dryRun: false, help: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--dry-run') args.dryRun = true
    else if (arg === '--help' || arg === '-h') args.help = true
    else if (arg === '--root') args.root = argv[++i]
    else fail(`Unknown argument: ${arg}`)
  }
  return args
}

function usage() {
  return `Usage: node scripts/migrate/migrate-worktree-layout.mjs [--root <repos-root>] [--dry-run]

Move linked worktrees directly under <repos-root> into <repos-root>/worktrees/, move
top-level *.code-workspace files into <repos-root>/workspaces/, and update worktree-env
slot registry and sandbox session state paths. Stop active org-sandbox containers first.
Default <repos-root> is the parent of the primary org-shared checkout.
`
}

function isPrimaryRepo(dir) {
  if (!fs.existsSync(path.join(dir, '.git'))) return false
  try {
    const top = path.resolve(git(dir, ['rev-parse', '--show-toplevel'], { allowFail: false }))
    if (top !== fs.realpathSync(dir)) return false
    const gitDir = fs.realpathSync(path.resolve(dir, '.git'))
    const commonRaw = git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      allowFail: false,
    })
    const common = fs.realpathSync(path.resolve(commonRaw))
    return gitDir === common
  } catch {
    return false
  }
}

function primaryRepos(root) {
  const repos = []
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    if (entry.name === 'worktrees' || entry.name === 'workspaces' || entry.name.startsWith('.')) {
      continue
    }
    const dir = path.join(root, entry.name)
    if (isPrimaryRepo(dir)) repos.push(dir)
  }
  return repos.sort()
}

function submoduleGitDirs(gitDir) {
  const dirs = []
  const modulesDir = path.join(gitDir, 'modules')
  if (fs.existsSync(modulesDir)) {
    for (const entry of fs.readdirSync(modulesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const moduleGitDir = path.join(modulesDir, entry.name)
      if (
        !fs.existsSync(path.join(moduleGitDir, 'HEAD')) ||
        !fs.existsSync(path.join(moduleGitDir, 'config'))
      ) {
        continue
      }
      dirs.push(moduleGitDir)
      dirs.push(...submoduleGitDirs(moduleGitDir))
    }
  }
  const worktreesDir = path.join(gitDir, 'worktrees')
  if (fs.existsSync(worktreesDir)) {
    for (const entry of fs.readdirSync(worktreesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      dirs.push(...submoduleGitDirs(path.join(worktreesDir, entry.name)))
    }
  }
  return dirs.sort()
}

function worktreeOwners(root) {
  const owners = []
  for (const primary of primaryRepos(root)) {
    owners.push({ path: primary })
    const commonRaw = git(primary, ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      allowFail: true,
    })
    if (!commonRaw) continue
    for (const gitDir of submoduleGitDirs(path.resolve(commonRaw))) {
      owners.push({ gitDir })
    }
  }
  return owners
}

function listWorktrees(owner) {
  const output = runGit(owner, ['worktree', 'list', '--porcelain'], { allowFail: false }) || ''
  const records = []
  let current = null
  for (const line of output.split('\n')) {
    if (line.startsWith('worktree ')) {
      if (current) records.push(current)
      current = { path: line.slice('worktree '.length), locked: false, branch: null }
    } else if (current && line.startsWith('branch ')) {
      current.branch = line.slice('branch refs/heads/'.length)
    } else if (current && line === 'locked') {
      current.locked = true
    }
  }
  if (current) records.push(current)
  return records
}

function submoduleRecords(worktreePath) {
  const output = git(
    worktreePath,
    ['submodule', 'foreach', '--recursive', '--quiet', 'printf "%s\\n" "$displaypath"'],
    { allowFail: true }
  )
  if (!output) return []
  const records = []
  for (const raw of output.split('\n')) {
    const rel = raw.trim()
    if (!rel) continue
    const oldSubDir = path.join(worktreePath, rel)
    const gitFile = path.join(oldSubDir, '.git')
    if (!fs.existsSync(gitFile) || !fs.statSync(gitFile).isFile()) continue
    const content = fs.readFileSync(gitFile, 'utf8')
    const match = content.match(/^gitdir:\s*(.+?)\s*$/m)
    if (!match) continue
    const absGitDir = path.resolve(oldSubDir, match[1])
    records.push({ rel, absGitDir })
  }
  return records
}

function toPosix(value) {
  return value.split(path.sep).join('/')
}

function moveWorktree(owner, oldPath, target, { dryRun }) {
  if (dryRun) return
  const submodules = submoduleRecords(oldPath)
  fs.renameSync(oldPath, target)
  runGit(owner, ['worktree', 'repair', target], { allowFail: false })
  for (const sub of submodules) {
    const newSubDir = path.join(target, sub.rel)
    const newGitFile = path.join(newSubDir, '.git')
    if (fs.existsSync(newGitFile) && fs.statSync(newGitFile).isFile()) {
      fs.writeFileSync(newGitFile, `gitdir: ${toPosix(path.relative(newSubDir, sub.absGitDir))}\n`)
    }
    const configPath = path.join(sub.absGitDir, 'config')
    if (fs.existsSync(configPath)) {
      const relWorktree = toPosix(path.relative(sub.absGitDir, newSubDir))
      const result = spawnSync(
        'git',
        ['config', '--file', configPath, 'core.worktree', relWorktree],
        { encoding: 'utf8' }
      )
      if (result.status !== 0) {
        fail(`Could not update core.worktree in ${configPath}: ${(result.stderr || '').trim()}`)
      }
    }
  }
}

function migrateWorkspaces(root, workspacesDir, { dryRun }) {
  const moved = []
  const entries = fs.readdirSync(root, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.code-workspace')) continue
    const source = path.join(root, entry.name)
    const target = path.join(workspacesDir, entry.name)
    if (fs.existsSync(target)) fail(`Workspace target already exists: ${target}`)
    const content = fs.readFileSync(source, 'utf8')
    let parsed
    try {
      parsed = JSON.parse(content)
    } catch {
      fail(`Cannot parse workspace file as JSON: ${source}`)
    }
    if (Array.isArray(parsed.folders)) {
      for (const folder of parsed.folders) {
        if (!folder || typeof folder.path !== 'string' || path.isAbsolute(folder.path)) continue
        const absolute = path.resolve(root, folder.path)
        const relative = toPosix(path.relative(workspacesDir, absolute))
        folder.path = relative === '' ? '.' : relative
      }
    }
    if (!dryRun) {
      const indentMatch = content.match(/\n([ \t]+)"/)
      const indent = indentMatch ? indentMatch[1] : '  '
      fs.mkdirSync(workspacesDir, { recursive: true })
      fs.writeFileSync(target, `${JSON.stringify(parsed, null, indent)}\n`)
      fs.unlinkSync(source)
    }
    moved.push({ source, target })
  }
  return moved
}

function updateJsonPaths(dir, map, { dryRun }) {
  if (!fs.existsSync(dir)) return []
  const updates = []
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith('.json')) continue
    const file = path.join(dir, name)
    let data
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {
      continue
    }
    let changed = false
    const visit = (value) => {
      if (!value || typeof value !== 'object') return
      if (typeof value.worktreePath === 'string') {
        const next = map.get(path.resolve(value.worktreePath))
        if (next) {
          value.worktreePath = next
          changed = true
        }
      }
      if (value.slots && typeof value.slots === 'object') {
        for (const entry of Object.values(value.slots)) visit(entry)
      }
    }
    visit(data)
    if (changed) {
      if (!dryRun) fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
      updates.push(file)
    }
  }
  return updates
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    process.stdout.write(usage())
    return
  }
  const root = fs.realpathSync(args.root ? path.resolve(args.root) : defaultReposRoot())
  const worktreesDir = worktreesRoot(root)
  const workspacesDir = workspacesRoot(root)
  if (!args.dryRun) {
    fs.mkdirSync(worktreesDir, { recursive: true })
    fs.mkdirSync(workspacesDir, { recursive: true })
  }
  const pathMap = new Map()
  const movedWorktrees = []
  const skipped = []
  for (const owner of worktreeOwners(root)) {
    const records = listWorktrees(owner)
    for (const record of records.slice(1)) {
      const oldPath = path.resolve(record.path)
      if (fs.existsSync(oldPath)) {
        const realOld = fs.realpathSync(oldPath)
        if (realOld === worktreesDir || realOld.startsWith(`${worktreesDir}${path.sep}`)) continue
        if (path.dirname(realOld) !== root) {
          skipped.push(`${realOld} (not under ${root})`)
          continue
        }
      }
      if (path.dirname(oldPath) !== root) {
        skipped.push(`${oldPath} (not under ${root})`)
        continue
      }
      const target = path.join(worktreesDir, path.basename(oldPath))
      if (fs.existsSync(target)) fail(`Worktree target already exists: ${target}`)
      if (!fs.existsSync(oldPath)) {
        skipped.push(`${oldPath} (missing)`)
        continue
      }
      moveWorktree(owner, oldPath, target, { dryRun: args.dryRun })
      pathMap.set(oldPath, target)
      movedWorktrees.push({ source: oldPath, target })
    }
  }
  const movedWorkspaces = migrateWorkspaces(root, workspacesDir, { dryRun: args.dryRun })
  const configDir = getOrgConfigDir(process.env)
  const slotUpdates = updateJsonPaths(path.join(configDir, 'slots'), pathMap, {
    dryRun: args.dryRun,
  })
  const stateUpdates = updateJsonPaths(path.join(configDir, 'sandbox'), pathMap, {
    dryRun: args.dryRun,
  })

  const prefix = args.dryRun ? 'Would move' : 'Moved'
  for (const item of movedWorktrees) process.stdout.write(`${prefix} worktree ${item.source} -> ${item.target}\n`)
  for (const item of movedWorkspaces) process.stdout.write(`${prefix} workspace ${item.source} -> ${item.target}\n`)
  for (const file of slotUpdates) process.stdout.write(`Updated slot registry ${file}\n`)
  for (const file of stateUpdates) process.stdout.write(`Updated sandbox state ${file}\n`)
  for (const item of skipped) process.stdout.write(`Skipped ${item}\n`)
  process.stdout.write(
    `${args.dryRun ? 'Dry run' : 'Migration'}: ${movedWorktrees.length} worktree(s), ${movedWorkspaces.length} workspace file(s), ` +
      `${slotUpdates.length} slot registry file(s), ${stateUpdates.length} sandbox state file(s).\n`
  )
}

try {
  main()
} catch (error) {
  process.stderr.write(`migrate-worktree-layout: ${error.message}\n`)
  process.exit(1)
}
