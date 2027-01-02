import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  branchNameFor,
  buildPrBody,
  buildPrTitle,
  parseArgs,
  parseGitlink,
  repoFromRemoteUrl,
  validatePointerDiff,
} from './sync-submodule.mjs';

const SCRIPT = fileURLToPath(new URL('./sync-submodule.mjs', import.meta.url));
const OLD_SHA = '1111111111111111111111111111111111111111';
const NEW_SHA = '2222222222222222222222222222222222222222';

function cleanGitEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.GIT_DIR;
  delete env.GIT_COMMON_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;
  delete env.GIT_OBJECT_DIRECTORY;
  delete env.GIT_ALTERNATE_OBJECT_DIRECTORIES;
  delete env.GIT_PREFIX;
  return env;
}

function git(args, cwd) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: cleanGitEnv() });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

test('parseArgs reads defaults and options', () => {
  const args = parseArgs([
    '--base-branch',
    'develop',
    '--submodule',
    'org-shared',
    '--dry-run',
    '--github-output',
    '/tmp/out',
  ]);
  assert.equal(args.baseBranch, 'develop');
  assert.equal(args.submodulePath, 'org-shared');
  assert.equal(args.upstreamRepo, 'podverse/org-shared');
  assert.equal(args.upstreamBranch, 'main');
  assert.equal(args.dryRun, true);
  assert.equal(args.githubOutput, '/tmp/out');
});

test('parseGitlink accepts only a mode 160000 gitlink at the expected path', () => {
  assert.equal(parseGitlink(`160000 commit ${OLD_SHA}\torg-shared\n`, 'org-shared'), OLD_SHA);
  assert.throws(
    () => parseGitlink(`100644 blob ${OLD_SHA}\torg-shared\n`, 'org-shared'),
    /mode 160000 gitlink/
  );
  assert.throws(
    () => parseGitlink(`160000 commit ${OLD_SHA}\tother\n`, 'org-shared'),
    /Expected gitlink path/
  );
});

test('validatePointerDiff accepts only the expected gitlink update', () => {
  const valid = `:160000 160000 ${OLD_SHA} ${NEW_SHA} M\torg-shared\n`;
  assert.deepEqual(
    validatePointerDiff(valid, {
      submodulePath: 'org-shared',
      oldSha: OLD_SHA,
      newSha: NEW_SHA,
    }),
    { oldSha: OLD_SHA, newSha: NEW_SHA, submodulePath: 'org-shared' }
  );
  assert.throws(
    () =>
      validatePointerDiff(`${valid}:100644 100644 ${OLD_SHA} ${NEW_SHA} M\tREADME.md\n`, {
        submodulePath: 'org-shared',
        oldSha: OLD_SHA,
        newSha: NEW_SHA,
      }),
    /Expected one staged pointer change/
  );
  assert.throws(
    () =>
      validatePointerDiff(`:100644 100644 ${OLD_SHA} ${NEW_SHA} M\torg-shared\n`, {
        submodulePath: 'org-shared',
        oldSha: OLD_SHA,
        newSha: NEW_SHA,
      }),
    /non-gitlink/
  );
  assert.throws(
    () =>
      validatePointerDiff(`:160000 160000 ${OLD_SHA} ${OLD_SHA} M\torg-shared\n`, {
        submodulePath: 'org-shared',
        oldSha: OLD_SHA,
        newSha: NEW_SHA,
      }),
    /Unexpected pointer update/
  );
});

test('branch, title, and body identify the target pointer update', () => {
  assert.equal(branchNameFor('org-shared', NEW_SHA), 'chore/sync-org-shared-222222222222');
  assert.equal(
    buildPrTitle('org-shared', NEW_SHA),
    'Sync org-shared submodule pointer to 222222222222'
  );
  const body = buildPrBody({
    submodulePath: 'org-shared',
    oldSha: OLD_SHA,
    newSha: NEW_SHA,
    commits: ['- abc1234 Update guidance'],
  });
  assert.match(
    body,
    /from `1111111111111111111111111111111111111111` to `2222222222222222222222222222222222222222`/
  );
  assert.match(body, /- abc1234 Update guidance/);
  assert.match(body, /contains only the expected mode 160000 gitlink update/);
});

test('repoFromRemoteUrl parses SSH and HTTPS GitHub remotes', () => {
  assert.equal(repoFromRemoteUrl('git@github.com:podverse/podverse.git'), 'podverse/podverse');
  assert.equal(
    repoFromRemoteUrl('https://github.com/podverse/metaboost.git'),
    'podverse/metaboost'
  );
  assert.throws(() => repoFromRemoteUrl('https://example.com/a/b.git'), /Cannot parse GitHub/);
});

test('dry run updates nothing and reports the fast-forward pointer change', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'sync-submodule-test-'));
  try {
    const upstream = path.join(root, 'upstream');
    const consumer = path.join(root, 'consumer');
    const out = path.join(root, 'github-output.txt');
    git(['init', '-q', '-b', 'main', upstream], root);
    writeFileSync(path.join(upstream, 'file.txt'), 'one\n');
    git(['add', 'file.txt'], upstream);
    git(
      ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'old'],
      upstream
    );
    const oldSha = git(['rev-parse', 'HEAD'], upstream);
    writeFileSync(path.join(upstream, 'file.txt'), 'two\n');
    git(['add', 'file.txt'], upstream);
    git(
      ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'new'],
      upstream
    );
    const newSha = git(['rev-parse', 'HEAD'], upstream);

    git(['init', '-q', '-b', 'develop', consumer], root);
    git(['update-index', '--add', '--cacheinfo', `160000,${oldSha},org-shared`], consumer);
    git(
      ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'init'],
      consumer
    );
    mkdirSync(path.join(consumer, 'org-shared'));

    const result = spawnSync(
      process.execPath,
      [
        SCRIPT,
        '--base-branch',
        'develop',
        '--upstream-url',
        upstream,
        '--upstream-branch',
        'main',
        '--repo',
        'owner/repo',
        '--github-output',
        out,
        '--dry-run',
      ],
      { cwd: consumer, encoding: 'utf8', env: cleanGitEnv() }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, new RegExp(`would update org-shared ${oldSha} -> ${newSha}`));
    assert.match(result.stdout, /chore\/sync-org-shared-/);
    assert.match(readFileSync(out, 'utf8'), /action=dry-run/);
    assert.equal(git(['status', '--porcelain'], consumer), '');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('non-dry sync validates a real staged gitlink diff and opens the pointer PR', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'sync-submodule-test-'));
  try {
    const upstream = path.join(root, 'upstream');
    const origin = path.join(root, 'origin.git');
    const consumer = path.join(root, 'consumer');
    const bin = path.join(root, 'bin');
    git(['init', '-q', '-b', 'main', upstream], root);
    writeFileSync(path.join(upstream, 'file.txt'), 'one\n');
    git(['add', 'file.txt'], upstream);
    git(
      ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'old'],
      upstream
    );
    const oldSha = git(['rev-parse', 'HEAD'], upstream);
    writeFileSync(path.join(upstream, 'file.txt'), 'two\n');
    git(['add', 'file.txt'], upstream);
    git(
      ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'new'],
      upstream
    );
    const newSha = git(['rev-parse', 'HEAD'], upstream);

    git(['init', '-q', '--bare', origin], root);
    git(['init', '-q', '-b', 'develop', consumer], root);
    git(['remote', 'add', 'origin', origin], consumer);
    git(['update-index', '--add', '--cacheinfo', `160000,${oldSha},org-shared`], consumer);
    git(
      ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'init'],
      consumer
    );
    git(['push', '-q', '-u', 'origin', 'develop'], consumer);
    mkdirSync(path.join(consumer, 'org-shared'));
    mkdirSync(bin);
    const gh = path.join(bin, 'gh');
    writeFileSync(
      gh,
      [
        '#!/usr/bin/env bash',
        'set -euo pipefail',
        'if [[ "$1" == "pr" && "$2" == "list" ]]; then',
        '  printf "%s\\n" "[]"',
        'elif [[ "$1" == "pr" && "$2" == "create" ]]; then',
        '  printf "%s\\n" "https://github.com/owner/repo/pull/42"',
        'else',
        '  printf "unexpected gh args: %s\\n" "$*" >&2',
        '  exit 1',
        'fi',
        '',
      ].join('\n')
    );
    chmodSync(gh, 0o755);

    const result = spawnSync(
      process.execPath,
      [
        SCRIPT,
        '--base-branch',
        'develop',
        '--upstream-url',
        upstream,
        '--upstream-branch',
        'main',
        '--repo',
        'owner/repo',
      ],
      {
        cwd: consumer,
        encoding: 'utf8',
        env: cleanGitEnv({ PATH: `${bin}:${process.env.PATH}` }),
      }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /opened pointer-only PR #42/);
    const branch = `chore/sync-org-shared-${newSha.slice(0, 12)}`;
    assert.equal(
      git(['ls-tree', `refs/heads/${branch}`, '--', 'org-shared'], consumer),
      `160000 commit ${newSha}\torg-shared`
    );
    assert.equal(
      git(['diff-tree', '--no-commit-id', '--name-only', '-r', `${branch}^`, branch], consumer),
      'org-shared'
    );
    git(['show-ref', '--verify', `refs/heads/${branch}`], origin);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
