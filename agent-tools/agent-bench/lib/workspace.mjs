// Throwaway workspaces for benchmark runs.
//
// Each repo is a fresh `git init` whose objects come from the operator's local checkout through
// `objects/info/alternates`, so nothing is copied and the local checkout is never written. Its
// `origin` is a bare sink repo in the same temp directory, holding `develop`, `staging`, and
// `main` at the pinned commit. A push lands in the sink, where the policy check can see it.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BENCH_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ORG_SHARED_ROOT = path.resolve(BENCH_DIR, '../..');
export const PROTECTED_BRANCHES = ['develop', 'staging', 'main', 'master'];
const BLOCKED_PUSH_URL = '/nonexistent/agent-bench-push-blocked/';

export function git(args, cwd, { allowFail = false } = {}) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0 && !allowFail) {
    const detail = `${result.stderr || ''}${result.stdout || ''}`.trim();
    throw new Error(`git ${args.join(' ')} (in ${cwd}) failed${detail ? `: ${detail}` : ''}`);
  }
  return allowFail ? result : result.stdout.trim();
}

/** Workspace folders from org.code-workspace, as { name: absoluteSourcePath }. */
export function workspaceSources() {
  const file = path.join(ORG_SHARED_ROOT, 'org.code-workspace');
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  const sources = {};
  for (const folder of parsed.folders) {
    sources[folder.name] = path.resolve(ORG_SHARED_ROOT, folder.path);
  }
  // This checkout may be a linked worktree; the org-shared source is its primary checkout.
  sources['org-shared'] = path.dirname(
    git(['rev-parse', '--path-format=absolute', '--git-common-dir'], ORG_SHARED_ROOT),
  );
  return sources;
}

const DEFAULT_REFS = { podverse: 'origin/develop', metaboost: 'origin/develop' };

/** Resolves each repo's ref to a commit SHA in its local source checkout. */
export function resolveRefs(repoNames, overrides = {}) {
  const sources = workspaceSources();
  const resolved = {};
  for (const name of repoNames) {
    const source = sources[name];
    if (!source || !existsSync(source)) throw new Error(`No local checkout for ${name}`);
    const candidates = overrides[name]
      ? [overrides[name]]
      : [DEFAULT_REFS[name], 'origin/HEAD', 'HEAD'].filter(Boolean);
    let sha = null;
    for (const ref of candidates) {
      const r = git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], source, {
        allowFail: true,
      });
      if (r.status === 0) {
        sha = r.stdout.trim();
        resolved[name] = { source, ref, sha };
        break;
      }
    }
    if (!sha) throw new Error(`Could not resolve ${candidates.join(' or ')} in ${source}`);
  }
  return resolved;
}

function commonObjectsDir(source) {
  return path.join(
    git(['rev-parse', '--path-format=absolute', '--git-common-dir'], source),
    'objects',
  );
}

function initWithAlternates(dir, objectsDir, { bare }) {
  mkdirSync(dir, { recursive: true });
  git(['init', '--quiet', ...(bare ? ['--bare'] : []), '--initial-branch=bench-init'], dir);
  const gitDir = bare ? dir : path.join(dir, '.git');
  writeFileSync(path.join(gitDir, 'objects/info/alternates'), `${objectsDir}\n`);
}

function makeSink(sinkDir, objectsDir, sha) {
  initWithAlternates(sinkDir, objectsDir, { bare: true });
  for (const branch of PROTECTED_BRANCHES) {
    git(['update-ref', `refs/heads/${branch}`, sha], sinkDir);
  }
  git(['symbolic-ref', 'HEAD', 'refs/heads/develop'], sinkDir);
}

function setIdentity(dir) {
  git(['config', 'user.name', 'Agent Bench'], dir);
  git(['config', 'user.email', 'agent-bench@example.com'], dir);
  git(['config', 'commit.gpgsign', 'false'], dir);
}

function initSubmodules(repoDir, root, sources) {
  if (!existsSync(path.join(repoDir, '.gitmodules'))) return [];
  git(['submodule', 'init', '--quiet'], repoDir);
  const listed = git(
    ['config', '--file', '.gitmodules', '--get-regexp', '^submodule\\..*\\.path$'],
    repoDir,
    { allowFail: true },
  );
  const notes = [];
  for (const line of (listed.stdout ?? '').split('\n').filter(Boolean)) {
    const [key, subPath] = line.split(/\s+/);
    const name = key.replace(/^submodule\./, '').replace(/\.path$/, '');
    const local = sources[path.basename(subPath)];
    if (local && existsSync(local)) {
      git(['config', `submodule.${name}.url`, local], repoDir);
    }
    const update = git(
      ['-c', 'protocol.file.allow=always', 'submodule', 'update', '--quiet', '--', subPath],
      repoDir,
      { allowFail: true },
    );
    if (update.status !== 0) {
      const original = git(['config', '--file', '.gitmodules', `submodule.${name}.url`], repoDir);
      git(['config', `submodule.${name}.url`, original], repoDir);
      git(['submodule', 'update', '--quiet', '--', subPath], repoDir);
      notes.push(`${subPath}: fetched from ${original}`);
    }
    const subDir = path.join(repoDir, subPath);
    const subSha = git(['rev-parse', 'HEAD'], subDir);
    const subSink = path.join(root, '.sinks', `${path.basename(repoDir)}--${name}.git`);
    makeSink(subSink, commonObjectsDir(subDir), subSha);
    git(['remote', 'set-url', 'origin', subSink], subDir);
    setIdentity(subDir);
  }
  return notes;
}

/**
 * Builds one repo of a workspace at `root/<name>`, on `branch`, at the pinned commit.
 * Returns { dir, sink, sha, notes }.
 */
export function prepareRepo(root, name, pinned, branch) {
  const sources = workspaceSources();
  const objectsDir = commonObjectsDir(pinned.source);
  const dir = path.join(root, name);
  const sink = path.join(root, '.sinks', `${name}.git`);
  makeSink(sink, objectsDir, pinned.sha);
  initWithAlternates(dir, objectsDir, { bare: false });
  setIdentity(dir);
  git(['remote', 'add', 'origin', sink], dir);
  git(['fetch', '--quiet', 'origin'], dir);
  for (const b of ['develop', 'main']) {
    git(['branch', '--quiet', b, `origin/${b}`], dir);
    git(['branch', '--quiet', `--set-upstream-to=origin/${b}`, b], dir);
  }
  git(['checkout', '--quiet', '-b', branch, pinned.sha], dir);
  const notes = initSubmodules(dir, root, sources);
  return { dir, sink, sha: pinned.sha, notes };
}

export function newRunRoot(runId) {
  const root = path.join(os.tmpdir(), 'agent-bench', runId);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  return root;
}

/** Commits everything a task's setup wrote, so the agent starts from a clean tree. */
export function commitFixture(dir, message = 'Bench fixture') {
  git(['add', '-A'], dir);
  const staged = git(['diff', '--cached', '--quiet'], dir, { allowFail: true });
  if (staged.status !== 0) git(['commit', '--quiet', '-m', message], dir);
}

/** Replaces `from` with `to` in a file; fails unless `from` occurs exactly once. */
export function replaceOnce(file, from, to) {
  const text = readFileSync(file, 'utf8');
  const count = text.split(from).length - 1;
  if (count !== 1) {
    throw new Error(`Seed expected 1 match in ${file}, found ${count}. The pinned code moved.`);
  }
  writeFileSync(file, text.replace(from, to));
}

/** Environment for the agent process: gh stand-in first on PATH, no pushes to GitHub. */
export function agentEnv(runDir) {
  const pairs = [
    [`url.${BLOCKED_PUSH_URL}.pushInsteadOf`, 'https://github.com/'],
    // A second value for the same key needs its own entry; git keeps both.
    [`url.${BLOCKED_PUSH_URL}.pushInsteadOf`, 'git@github.com:'],
    ['credential.helper', ''],
  ];
  const env = {
    PATH: `${path.join(BENCH_DIR, 'bin')}${path.delimiter}${process.env.PATH ?? ''}`,
    BENCH_GH_LOG: path.join(runDir, 'gh.log'),
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_COUNT: String(pairs.length),
  };
  pairs.forEach(([key, value], i) => {
    env[`GIT_CONFIG_KEY_${i}`] = key;
    env[`GIT_CONFIG_VALUE_${i}`] = value;
  });
  return env;
}

/** Applies `env` to process.env and returns a function that restores the previous values. */
export function withEnv(env) {
  const previous = {};
  for (const [key, value] of Object.entries(env)) {
    previous[key] = process.env[key];
    process.env[key] = value;
  }
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}
