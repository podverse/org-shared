#!/usr/bin/env node
// Sync a consumer repository's submodule pointer to its upstream branch.
// The reusable workflow opens a pointer-only pull request and merges it with the
// podverse-submodule-sync GitHub App token. This script verifies the staged diff contains
// only the expected gitlink update before committing or reusing a pull request.

import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const USAGE = `Usage:
  node scripts/github/sync-submodule.mjs --base-branch <branch> [options]

Options:
  --submodule <path>             Submodule path in the consumer repository (default: org-shared)
  --upstream-repo <owner/repo>   Upstream repository (default: podverse/org-shared)
  --upstream-branch <branch>     Upstream branch to track (default: main)
  --upstream-url <url>           Override upstream clone URL (default: https://github.com/<repo>.git)
  --base-branch <branch>         Consumer target branch (required)
  --repo <owner/repo>            Consumer repository for gh commands (default: GITHUB_REPOSITORY or origin URL)
  --github-output <path>         Append action/pr outputs for GitHub Actions
  --dry-run                      Print the planned update without committing, pushing, or opening a PR
  -h, --help                     Show this help

The script exits 0 for up-to-date, dry-run, or a created/reused PR. It exits non-zero for
diverged pointers, non-pointer-only diffs, or invalid existing pull requests.
`;

const ARG_KEYS = {
  submodule: 'submodulePath',
  'upstream-repo': 'upstreamRepo',
  'upstream-branch': 'upstreamBranch',
  'upstream-url': 'upstreamUrl',
  'base-branch': 'baseBranch',
  repo: 'repo',
  'github-output': 'githubOutput',
};

const DEFAULTS = {
  submodulePath: 'org-shared',
  upstreamRepo: 'podverse/org-shared',
  upstreamBranch: 'main',
  upstreamUrl: null,
  baseBranch: null,
  repo: null,
  githubOutput: null,
  dryRun: false,
  help: false,
};

export function parseArgs(argv) {
  const args = { ...DEFAULTS };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      args.dryRun = true;
      continue;
    }
    if (arg === '-h' || arg === '--help') {
      args.help = true;
      continue;
    }
    if (!arg.startsWith('--')) {
      throw new Error(`Unknown argument: ${arg}`);
    }
    const key = ARG_KEYS[arg.slice(2)];
    if (!key) {
      throw new Error(`Unknown argument: ${arg}`);
    }
    const value = argv[i + 1];
    if (value === undefined) {
      throw new Error(`Missing value for ${arg}`);
    }
    args[key] = value;
    i += 1;
  }
  return args;
}

export function parseGitlink(lsTreeOutput, submodulePath) {
  const lines = lsTreeOutput
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length !== 1) {
    throw new Error(`Expected one gitlink entry for ${submodulePath}, found ${lines.length}`);
  }
  const match = lines[0].match(/^160000 commit ([0-9a-f]{40})\t(.+)$/);
  if (!match) {
    throw new Error(`Expected a mode 160000 gitlink for ${submodulePath}: ${lines[0]}`);
  }
  const [, sha, entryPath] = match;
  if (entryPath !== submodulePath) {
    throw new Error(`Expected gitlink path ${submodulePath}, found ${entryPath}`);
  }
  return sha;
}

export function validatePointerDiff(rawDiff, { submodulePath, oldSha, newSha }) {
  const lines = rawDiff
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length !== 1) {
    throw new Error(
      `Expected one staged pointer change for ${submodulePath}, found ${lines.length}`
    );
  }
  const match = lines[0].match(
    /^:([0-7]{6}) ([0-7]{6}) ([0-9a-f]{40}) ([0-9a-f]{40}) ([A-Z])\t(.+)$/
  );
  if (!match) {
    throw new Error(`Unexpected staged diff entry: ${lines[0]}`);
  }
  const [, oldMode, newMode, oldCommit, newCommit, status, entryPath] = match;
  if (entryPath !== submodulePath) {
    throw new Error(`Refusing non-submodule staged path: ${entryPath}`);
  }
  if (oldMode !== '160000' || newMode !== '160000' || status !== 'M') {
    throw new Error(`Refusing non-gitlink pointer update for ${submodulePath}: ${lines[0]}`);
  }
  if (oldCommit !== oldSha || newCommit !== newSha) {
    throw new Error(
      `Unexpected pointer update ${oldCommit} -> ${newCommit}; expected ${oldSha} -> ${newSha}`
    );
  }
  return { oldSha: oldCommit, newSha: newCommit, submodulePath: entryPath };
}

export function branchNameFor(submodulePath, targetSha) {
  if (!/^[0-9a-f]{40}$/.test(targetSha)) {
    throw new Error(`Invalid target commit: ${targetSha}`);
  }
  const name =
    path
      .basename(submodulePath)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'submodule';
  return `chore/sync-${name}-${targetSha.slice(0, 12)}`;
}

export function buildPrTitle(submodulePath, targetSha) {
  return `Sync ${submodulePath} submodule pointer to ${targetSha.slice(0, 12)}`;
}

export function buildPrBody({ submodulePath, oldSha, newSha, commits }) {
  return [
    '## Summary',
    '',
    `- Update \`${submodulePath}\` submodule pointer from \`${oldSha}\` to \`${newSha}\`.`,
    `- This PR changes only the \`${submodulePath}\` gitlink; no product files change.`,
    '',
    '### Upstream commits',
    '',
    ...(commits.length > 0 ? commits : ['- (none listed)']),
    '',
    '## Verification',
    '',
    '- Checked that the staged diff contains only the expected mode 160000 gitlink update.',
    '- Generated by the shared org-shared submodule sync workflow; no product tests are required for a pointer-only change.',
    '',
  ].join('\n');
}

export function repoFromRemoteUrl(url) {
  const trimmed = url.trim();
  const ssh = trimmed.match(/^git@github\.com:([^/]+)\/(.+?)(?:\.git)?$/);
  if (ssh) {
    return `${ssh[1]}/${ssh[2]}`;
  }
  const https = trimmed.match(/^https:\/\/github\.com\/([^/]+)\/(.+?)(?:\.git)?$/);
  if (https) {
    return `${https[1]}/${https[2]}`;
  }
  throw new Error(`Cannot parse GitHub repository from remote URL: ${trimmed}`);
}

function run(command, args, { cwd, env, allowFailure = false } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env: env || process.env,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0 && !allowFailure) {
    const stderr = (result.stderr || '').trim();
    const detail = stderr ? `: ${stderr}` : '';
    throw new Error(`${command} ${args.join(' ')} failed (exit ${result.status})${detail}`);
  }
  return result;
}

function writeOutputs(file, outputs) {
  if (!file) {
    return;
  }
  const lines = Object.entries(outputs)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${key}=${String(value).replace(/\r?\n/g, ' ')}`);
  if (lines.length > 0) {
    appendFileSync(file, `${lines.join('\n')}\n`);
  }
}

function listOpenPrs(repo, branch, env) {
  const result = run(
    'gh',
    [
      'pr',
      'list',
      '--repo',
      repo,
      '--head',
      branch,
      '--state',
      'open',
      '--json',
      'number,url,baseRefName,headRefName,isDraft,author',
    ],
    { env }
  );
  return JSON.parse(result.stdout || '[]');
}

function upstreamCommits(upstreamDir, oldSha, newSha, env) {
  const result = run(
    'git',
    ['-C', upstreamDir, 'log', '--format=- %h %s', `${oldSha}..${newSha}`],
    { env }
  );
  const lines = result.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > 50) {
    return [...lines.slice(0, 50), `- ... and ${lines.length - 50} more commits`];
  }
  return lines;
}

export function runCli(
  argv = process.argv.slice(2),
  { env = process.env, stdout = process.stdout, stderr = process.stderr } = {}
) {
  const args = parseArgs(argv);
  if (args.help) {
    stdout.write(USAGE);
    return 0;
  }
  if (!args.baseBranch) {
    throw new Error('--base-branch is required');
  }

  const repo =
    args.repo ||
    env.GITHUB_REPOSITORY ||
    repoFromRemoteUrl(run('git', ['remote', 'get-url', 'origin'], { env }).stdout);
  const status = run(
    'git',
    ['status', '--porcelain', '--untracked-files=no', '--ignore-submodules=all'],
    { env }
  );
  if (status.stdout.trim()) {
    throw new Error('Working tree has tracked changes; refusing to sync the submodule pointer');
  }

  const currentSha = parseGitlink(
    run('git', ['ls-tree', 'HEAD', '--', args.submodulePath], { env }).stdout,
    args.submodulePath
  );
  const upstreamUrl = args.upstreamUrl || `https://github.com/${args.upstreamRepo}.git`;
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'sync-submodule-'));

  try {
    run('git', ['clone', '--quiet', '--no-checkout', upstreamUrl, tempDir], {
      env,
    });
    const targetResult = run(
      'git',
      ['-C', tempDir, 'rev-parse', '--verify', `origin/${args.upstreamBranch}^{commit}`],
      { env }
    );
    const targetSha = targetResult.stdout.trim();

    if (currentSha === targetSha) {
      stdout.write(`sync-submodule: up to date (${currentSha})\n`);
      writeOutputs(args.githubOutput, {
        action: 'up-to-date',
        old_sha: currentSha,
        new_sha: targetSha,
      });
      return 0;
    }

    const ancestor = run(
      'git',
      ['-C', tempDir, 'merge-base', '--is-ancestor', currentSha, targetSha],
      { env, allowFailure: true }
    );
    if (ancestor.status !== 0) {
      throw new Error(
        `${args.submodulePath} pointer ${currentSha} is not an ancestor of ${args.upstreamRepo}@${args.upstreamBranch} ${targetSha}; diverged pointers need manual resolution`
      );
    }

    const branch = branchNameFor(args.submodulePath, targetSha);
    const title = buildPrTitle(args.submodulePath, targetSha);
    const commits = upstreamCommits(tempDir, currentSha, targetSha, env);
    const body = buildPrBody({
      submodulePath: args.submodulePath,
      oldSha: currentSha,
      newSha: targetSha,
      commits,
    });

    if (args.dryRun) {
      stdout.write(
        `sync-submodule: dry run: would update ${args.submodulePath} ${currentSha} -> ${targetSha} on branch ${branch} targeting ${args.baseBranch}\n`
      );
      writeOutputs(args.githubOutput, {
        action: 'dry-run',
        branch,
        old_sha: currentSha,
        new_sha: targetSha,
      });
      return 0;
    }

    const existing = listOpenPrs(repo, branch, env);
    if (existing.length > 0) {
      if (existing.length > 1) {
        throw new Error(`Expected at most one open PR for ${branch}, found ${existing.length}`);
      }
      const pr = existing[0];
      if (pr.baseRefName !== args.baseBranch) {
        throw new Error(
          `Open PR #${pr.number} targets ${pr.baseRefName}, expected ${args.baseBranch}`
        );
      }
      if (pr.isDraft) {
        throw new Error(`Open PR #${pr.number} is a draft; resolve it before automatic sync`);
      }
      run('git', ['fetch', '--quiet', '--depth=1', 'origin', `refs/heads/${branch}`], { env });
      const fetchedHeadSha = run('git', ['rev-parse', 'FETCH_HEAD'], { env }).stdout.trim();
      const headSha = parseGitlink(
        run('git', ['ls-tree', 'FETCH_HEAD', '--', args.submodulePath], { env }).stdout,
        args.submodulePath
      );
      if (headSha !== targetSha) {
        throw new Error(
          `Open PR #${pr.number} points ${args.submodulePath} at ${headSha}, expected ${targetSha}`
        );
      }
      const filesResult = run(
        'gh',
        [
          'api',
          '--paginate',
          `repos/${repo}/pulls/${pr.number}/files?per_page=100`,
          '--jq',
          '.[].filename',
        ],
        { env }
      );
      const files = filesResult.stdout
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      if (files.length !== 1 || files[0] !== args.submodulePath) {
        throw new Error(
          `Refusing to merge PR #${pr.number}: expected only ${args.submodulePath} to change, found ${files.join(', ') || '(none)'}`
        );
      }
      stdout.write(`sync-submodule: reusing pointer-only PR #${pr.number} ${pr.url}\n`);
      writeOutputs(args.githubOutput, {
        action: 'merge',
        branch,
        pr_number: pr.number,
        pr_url: pr.url,
        head_sha: fetchedHeadSha,
        old_sha: currentSha,
        new_sha: targetSha,
      });
      return 0;
    }

    const remoteBranch = run('git', ['ls-remote', '--heads', 'origin', branch], { env });
    if (remoteBranch.stdout.trim()) {
      run('git', ['push', '--quiet', 'origin', '--delete', branch], { env });
    }

    run('git', ['checkout', '--quiet', '-b', branch], { env });
    run('git', ['update-index', '--cacheinfo', `160000,${targetSha},${args.submodulePath}`], {
      env,
    });
    validatePointerDiff(run('git', ['diff', '--cached', '--raw', '--no-abbrev'], { env }).stdout, {
      submodulePath: args.submodulePath,
      oldSha: currentSha,
      newSha: targetSha,
    });
    run(
      'git',
      [
        '-c',
        'user.name=github-actions[bot]',
        '-c',
        'user.email=41898282+github-actions[bot]@users.noreply.github.com',
        'commit',
        '--quiet',
        '-m',
        `chore: sync ${args.submodulePath} submodule to ${targetSha.slice(0, 12)}`,
      ],
      { env }
    );
    run('git', ['push', '--quiet', '-u', 'origin', branch], { env });
    const commitSha = run('git', ['rev-parse', 'HEAD'], { env }).stdout.trim();

    const created = run(
      'gh',
      [
        'pr',
        'create',
        '--repo',
        repo,
        '--base',
        args.baseBranch,
        '--head',
        branch,
        '--title',
        title,
        '--body',
        body,
      ],
      { env }
    );
    const url =
      created.stdout
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .pop() || '';
    const match = url.match(/\/pull\/(\d+)$/);
    if (!match) {
      throw new Error(`Could not parse a PR number from gh pr create output: ${url}`);
    }
    const prNumber = Number(match[1]);
    stdout.write(`sync-submodule: opened pointer-only PR #${prNumber} ${url}\n`);
    writeOutputs(args.githubOutput, {
      action: 'merge',
      branch,
      pr_number: prNumber,
      pr_url: url,
      head_sha: commitSha,
      old_sha: currentSha,
      new_sha: targetSha,
    });
    return 0;
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = runCli();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`sync-submodule: ${message}\n`);
    process.exitCode = 1;
  }
}
