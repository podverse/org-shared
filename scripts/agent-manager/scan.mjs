#!/usr/bin/env node
/**
 * Compact read-only scanner for abcagentmanager.
 *
 * Queries the host org-sandbox broker (when available) and open GitHub PRs across
 * the active next-gen repositories, emitting only the fields needed for dispatch:
 * active sandboxes, slot capacity, PR metadata, failing/pending checks, blocked
 * banner, plan file paths, and the `## Handoff` section.
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

export const DEFAULT_REPOS = [
  'podverse/podverse',
  'podverse/metaboost',
  'podverse/org-shared',
  'podverse/partytime',
  'podverse/renovate-config',
  'podverse/pv-nixos-flake',
  'podverse/bots',
  'podverse/podverse-ansible',
  'v4v-io/metaboost-registry',
  'podverse/metaboost.cc',
  'podverse/k.podcastdj.com',
]

const FAILING_STATES = new Set([
  'FAILURE',
  'ERROR',
  'TIMED_OUT',
  'CANCELLED',
  'ACTION_REQUIRED',
  'STARTUP_FAILURE',
  'STALE',
])

const PENDING_STATES = new Set([
  'PENDING',
  'IN_PROGRESS',
  'QUEUED',
  'EXPECTED',
  'WAITING',
])

export function extractBlockedLine(body) {
  if (!body || typeof body !== 'string') return null
  const firstLine = body.replace(/^\uFEFF/, '').trimStart().split(/\r?\n/, 1)[0] || ''
  if (/^>\s*\*\*Blocked:\*\*/i.test(firstLine)) {
    return firstLine.replace(/^>\s*/, '').trim()
  }
  return null
}

export function extractHandoffSection(body, maxChars = 1200) {
  if (!body || typeof body !== 'string') return null
  const lines = body.split(/\r?\n/)
  const startIndex = lines.findIndex((line) => /^##\s+Handoff\s*$/i.test(line.trim()))
  if (startIndex === -1) return null
  const sectionLines = []
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    if (/^##\s+/.test(lines[i])) break
    sectionLines.push(lines[i])
  }
  const text = sectionLines.join('\n').trim()
  if (!text) return null
  if (text.length <= maxChars) return text
  return `${text.slice(0, maxChars).trimEnd()}... [truncated]`
}

export function summarizeChecks(rollup) {
  const failing = []
  const pending = []
  if (!Array.isArray(rollup)) return { failing, pending }
  for (const check of rollup) {
    if (!check || typeof check !== 'object') continue
    const state = check.conclusion ?? check.state ?? null
    const name = check.name || check.context || 'unnamed-check'
    if (state === null || PENDING_STATES.has(state)) {
      pending.push(name)
    } else if (FAILING_STATES.has(state)) {
      failing.push(name)
    }
  }
  return { failing, pending }
}

export function compactPr(pr, { handoffMaxChars = 1200 } = {}) {
  const { failing, pending } = summarizeChecks(pr.statusCheckRollup)
  const labels = Array.isArray(pr.labels)
    ? pr.labels.map((l) => (typeof l === 'string' ? l : l?.name)).filter(Boolean)
    : []
  const files = Array.isArray(pr.files)
    ? pr.files.map((f) => (typeof f === 'string' ? f : f?.path)).filter(Boolean)
    : []
  const planFiles = files.filter((p) => p.startsWith('.llm/plans/'))
  const body = typeof pr.body === 'string' ? pr.body : ''

  return {
    number: pr.number,
    title: pr.title,
    isDraft: Boolean(pr.isDraft),
    author: typeof pr.author === 'string' ? pr.author : pr.author?.login || '',
    head: pr.headRefName || pr.head || '',
    base: pr.baseRefName || pr.base || '',
    cross: Boolean(pr.isCrossRepository ?? pr.cross),
    mergeable: pr.mergeable || null,
    mergeStateStatus: pr.mergeStateStatus || null,
    reviewDecision: pr.reviewDecision || null,
    updatedAt: pr.updatedAt || null,
    url: pr.url || '',
    labels,
    failing,
    pending,
    blockedLine: extractBlockedLine(body),
    handoff: pr.isDraft ? extractHandoffSection(body, handoffMaxChars) : null,
    planFiles,
    fileCount: files.length,
  }
}

export function parseArgs(argv) {
  const opts = { repos: [], json: false, broker: true, help: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') opts.help = true
    else if (arg === '--json') opts.json = true
    else if (arg === '--no-broker') opts.broker = false
    else if (arg === '--repo') {
      const value = argv[++i]
      if (!value) throw new Error('--repo requires an owner/repo value')
      opts.repos.push(value)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }
  return opts
}

function usage() {
  return `Usage: node scripts/agent-manager/scan.mjs [--repo <owner/repo>]... [--no-broker] [--json]

Compact read-only scan of active org-sandbox sessions and open pull requests in scope.
Prints only the fields needed by abcagentmanager (no full PR bodies or raw check dumps).
`
}

async function fetchBrokerSnapshot() {
  const baseUrl = String(process.env.ORG_SANDBOX_BROKER_URL || '').trim().replace(/\/+$/, '')
  const tokenPath = '/run/secrets/broker-token'
  if (!baseUrl || !fs.existsSync(tokenPath)) return null
  const token = fs.readFileSync(tokenPath, 'utf8').trim()
  if (!token) return null

  const headers = { Authorization: `Bearer ${token}` }
  const res = await fetch(`${baseUrl}/sandboxes`, {
    headers,
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) {
    return { error: `GET /sandboxes failed (${res.status})` }
  }
  const data = await res.json()
  const sandboxes = Array.isArray(data.sandboxes) ? data.sandboxes : []
  const summaries = {}
  for (const sb of sandboxes) {
    if (sb.isOverseer) continue
    try {
      const sRes = await fetch(`${baseUrl}/sandboxes/${encodeURIComponent(sb.id)}/summary`, {
        headers,
        signal: AbortSignal.timeout(10000),
      })
      if (sRes.ok) {
        const sData = await sRes.json()
        summaries[sb.id] = {
          lastUserText: sData?.latestSession?.lastUserText || null,
          lastAssistantText: sData?.latestSession?.lastAssistantText || null,
        }
      }
    } catch {
      summaries[sb.id] = { error: 'summary unreachable' }
    }
  }
  const snapshot = {
    sandboxes: sandboxes.map((sb) => ({
      id: sb.id,
      repo: sb.repo,
      branch: sb.branch,
      status: sb.status,
      busy: Boolean(sb.busy),
      activeCount: sb.activeCount ?? 0,
      sessionCount: sb.sessionCount ?? 0,
      archivedCount: sb.archivedCount ?? 0,
      isOverseer: Boolean(sb.isOverseer),
      servePort: sb.servePort ?? null,
      serveUrl: sb.serveUrl || null,
      origin: sb.origin || null,
      purpose: sb.purpose || null,
      cleanupPolicy: sb.cleanupPolicy || null,
      devRunning: Boolean(sb.devRunning),
      createdAt: sb.createdAt || null,
      lastActivityAt: sb.lastActivityAt || null,
      updatedAt: sb.updatedAt || null,
      latestArchivedSession: sb.latestArchivedSession
        ? {
            id: sb.latestArchivedSession.id,
            title: sb.latestArchivedSession.title,
            updatedAt: sb.latestArchivedSession.updatedAt,
            archivedAt: sb.latestArchivedSession.archivedAt || null,
          }
        : null,
      latestSession: sb.latestSession
        ? {
            id: sb.latestSession.id,
            title: sb.latestSession.title,
            updatedAt: sb.latestSession.updatedAt,
            busy: Boolean(sb.latestSession.busy),
          }
        : null,
      summary: summaries[sb.id] || null,
    })),
    capacity: data.capacity || null,
  }
  if (Array.isArray(data.stoppedWorktrees)) {
    snapshot.stoppedWorktrees = data.stoppedWorktrees.map((wt) => ({
      id: wt.id,
      repo: wt.repo,
      slot: wt.slot,
      branch: wt.branch || '',
      worktreePath: wt.worktreePath || null,
      stoppedAt: wt.stoppedAt || null,
      origin: wt.origin || 'unknown',
      purpose: wt.purpose || null,
      cleanupPolicy: wt.cleanupPolicy || 'ephemeral',
    }))
  }
  return snapshot
}

function fetchRepoPrs(repo) {
  const fields = [
    'number',
    'title',
    'isDraft',
    'author',
    'headRefName',
    'baseRefName',
    'isCrossRepository',
    'mergeable',
    'mergeStateStatus',
    'reviewDecision',
    'statusCheckRollup',
    'labels',
    'updatedAt',
    'url',
    'body',
    'files',
  ].join(',')

  const result = spawnSync(
    'gh',
    ['pr', 'list', '-R', repo, '--state', 'open', '--limit', '100', '--json', fields],
    { encoding: 'utf8', timeout: 30000, maxBuffer: 16 * 1024 * 1024 }
  )
  if (result.error) {
    return { repo, error: result.error.message, prs: [] }
  }
  if (result.status !== 0) {
    return { repo, error: (result.stderr || result.stdout || '').trim(), prs: [] }
  }
  try {
    const raw = JSON.parse(result.stdout || '[]')
    return { repo, error: null, prs: raw.map((pr) => compactPr(pr)) }
  } catch (err) {
    return { repo, error: `JSON parse failed: ${err.message}`, prs: [] }
  }
}

export function formatCompactReport(report) {
  const lines = []
  if (report.broker) {
    lines.push('=== SANDBOXES ===')
    if (report.broker.error) {
      lines.push(`broker error: ${report.broker.error}`)
    } else {
      for (const sb of report.broker.sandboxes) {
        const state = sb.busy ? 'busy' : 'idle'
        const role = sb.isOverseer ? ' [overseer]' : ''
        const sess = sb.latestSession ? `${sb.latestSession.id} (${sb.latestSession.title})` : 'none'
        const lifecycle = [
          sb.origin ? `origin=${sb.origin}` : null,
          sb.cleanupPolicy ? `cleanup=${sb.cleanupPolicy}` : null,
          `devRunning=${Boolean(sb.devRunning)}`,
          sb.purpose ? `purpose=${sb.purpose}` : null,
          sb.createdAt ? `created=${sb.createdAt}` : null,
          sb.lastActivityAt ? `lastActivity=${sb.lastActivityAt}` : null,
        ]
          .filter(Boolean)
          .join(' ')
        lines.push(
          `${sb.id} | ${sb.repo} | ${sb.branch} | ${sb.status}/${state}${role} | ${lifecycle} | sessions=${sb.sessionCount ?? 0} archived=${sb.archivedCount ?? 0} | ${sb.serveUrl || '-'} | ${sess}`
        )
        if (sb.summary?.lastAssistantText) {
          const tail = sb.summary.lastAssistantText.replace(/\s+/g, ' ').slice(0, 300)
          lines.push(`  assistant: ${tail}`)
        }
      }
      if (report.broker.capacity?.repos) {
        const caps = Object.entries(report.broker.capacity.repos)
          .map(([r, c]) => `${r}:${c.availableSlots}/${c.maxSlots}`)
          .join(', ')
        lines.push(`capacity (available/max): ${caps}`)
      }
    }
    lines.push('')
  }

  if (
    Array.isArray(report.broker?.stoppedWorktrees) &&
    report.broker.stoppedWorktrees.length > 0
  ) {
    lines.push('=== STOPPED WORKTREES ===')
    for (const wt of report.broker.stoppedWorktrees) {
      const lifecycle = [
        `origin=${wt.origin || 'unknown'}`,
        `cleanup=${wt.cleanupPolicy || 'ephemeral'}`,
        wt.purpose ? `purpose=${wt.purpose}` : null,
      ]
        .filter(Boolean)
        .join(' ')
      lines.push(
        `${wt.id} | ${wt.repo} | slot=${wt.slot} | ${wt.branch || '-'} | ` +
          `stopped=${wt.stoppedAt || '-'} | ${lifecycle} | ${wt.worktreePath || '-'}`
      )
    }
    lines.push('')
  }

  lines.push('=== OPEN PRS ===')
  let total = 0
  for (const entry of report.repos) {
    if (entry.error) {
      lines.push(`${entry.repo}: ERROR ${entry.error}`)
      continue
    }
    if (entry.prs.length === 0) continue
    lines.push(`## ${entry.repo} (${entry.prs.length})`)
    total += entry.prs.length
    for (const pr of entry.prs) {
      const kind = pr.isDraft ? 'DRAFT' : 'OPEN'
      const checks = []
      if (pr.failing.length) checks.push(`failing=[${pr.failing.join(',')}]`)
      if (pr.pending.length) checks.push(`pending=[${pr.pending.join(',')}]`)
      const labels = pr.labels.length ? ` labels=[${pr.labels.join(',')}]` : ''
      const checkStr = checks.length ? ` ${checks.join(' ')}` : ''
      lines.push(
        `- #${pr.number} [${kind}] ${pr.title} | by ${pr.author} | ${pr.head} -> ${pr.base} | ${pr.mergeable}/${pr.mergeStateStatus}${labels}${checkStr} | ${pr.url}`
      )
      if (pr.blockedLine) lines.push(`  blocked: ${pr.blockedLine}`)
      if (pr.planFiles.length) lines.push(`  plans: ${pr.planFiles.join(', ')}`)
      if (pr.handoff) {
        const compactHandoff = pr.handoff
          .split(/\r?\n/)
          .map((l) => `  | ${l}`)
          .join('\n')
        lines.push(compactHandoff)
      }
    }
  }
  lines.push(`total open PRs: ${total}`)
  return `${lines.join('\n')}\n`
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    process.stdout.write(usage())
    return
  }
  const repos = opts.repos.length > 0 ? opts.repos : DEFAULT_REPOS
  const broker = opts.broker ? await fetchBrokerSnapshot() : null
  const repoResults = repos.map((repo) => fetchRepoPrs(repo))
  const report = { broker, repos: repoResults }
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  } else {
    process.stdout.write(formatCompactReport(report))
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  main().catch((err) => {
    process.stderr.write(`scan.mjs: ${err.message}\n`)
    process.exit(1)
  })
}
