import assert from 'node:assert/strict'
import test from 'node:test'
import {
  compactPr,
  extractBlockedLine,
  extractHandoffSection,
  formatCompactReport,
  parseArgs,
  summarizeChecks,
} from './scan.mjs'

test('extractBlockedLine reads top Blocked blockquote only', () => {
  assert.equal(
    extractBlockedLine('> **Blocked:** Waiting on PR #12.\n\n## Summary\nhello'),
    '**Blocked:** Waiting on PR #12.'
  )
  assert.equal(extractBlockedLine('## Summary\n> **Blocked:** not at top'), null)
  assert.equal(extractBlockedLine(''), null)
})

test('extractHandoffSection extracts only the Handoff section and truncates long text', () => {
  const body = [
    '## Summary',
    'Long summary text that should be omitted.',
    '',
    '## Handoff',
    '- **Done:** step 1',
    '- **Next agent work:** step 2',
    '',
    '## Verification',
    'Unit tests passed.',
  ].join('\n')

  assert.equal(
    extractHandoffSection(body),
    '- **Done:** step 1\n- **Next agent work:** step 2'
  )

  const truncated = extractHandoffSection(body, 20)
  assert.match(truncated, /\[truncated\]$/)
  assert.equal(extractHandoffSection('## Summary\nNo handoff here'), null)
})

test('summarizeChecks classifies failing and pending checks', () => {
  const { failing, pending } = summarizeChecks([
    { name: 'lint', conclusion: 'SUCCESS' },
    { name: 'unit', conclusion: 'FAILURE' },
    { context: 'renovate/artifacts', state: 'ERROR' },
    { name: 'validate', conclusion: null, status: 'IN_PROGRESS' },
    { name: 'e2e', state: 'QUEUED' },
  ])
  assert.deepEqual(failing, ['unit', 'renovate/artifacts'])
  assert.deepEqual(pending, ['validate', 'e2e'])
})

test('compactPr keeps handoff for drafts and omits body noise for non-drafts', () => {
  const draft = compactPr({
    number: 10,
    title: 'Draft plan',
    isDraft: true,
    author: { login: 'mitchdowney' },
    headRefName: 'llm/demo',
    baseRefName: 'main',
    isCrossRepository: false,
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'BEHIND',
    labels: [{ name: 'blocked' }],
    files: [{ path: '.llm/plans/active/demo/00-INDEX.md' }, { path: 'README.md' }],
    body: '> **Blocked:** Pending operator step.\n\n## Handoff\n- **Done:** drafted\n',
    url: 'https://github.com/podverse/org-shared/pull/10',
  })
  assert.equal(draft.blockedLine, '**Blocked:** Pending operator step.')
  assert.equal(draft.handoff, '- **Done:** drafted')
  assert.deepEqual(draft.planFiles, ['.llm/plans/active/demo/00-INDEX.md'])
  assert.equal(draft.fileCount, 2)

  const nonDraft = compactPr({
    number: 11,
    title: 'Ready PR',
    isDraft: false,
    author: { login: 'renovate[bot]' },
    headRefName: 'renovate/foo',
    baseRefName: 'main',
    body: '## Handoff\nshould not be included for non-drafts',
  })
  assert.equal(nonDraft.handoff, null)
})

test('parseArgs handles flags and formatCompactReport renders compact output', () => {
  const opts = parseArgs(['--repo', 'podverse/org-shared', '--no-broker', '--json'])
  assert.deepEqual(opts, {
    repos: ['podverse/org-shared'],
    json: true,
    broker: false,
    help: false,
  })

  const out = formatCompactReport({
    broker: {
      sandboxes: [
        {
          id: 'org-shared-s0-abc',
          repo: 'org-shared',
          branch: 'main',
          status: 'running',
          busy: true,
          isOverseer: true,
          serveUrl: 'http://127.0.0.1:4096',
          origin: 'overseer',
          purpose: 'coordinate work',
          cleanupPolicy: 'never',
          devRunning: false,
          createdAt: '2026-12-30T00:00:00.000Z',
          lastActivityAt: '2026-12-30T01:00:00.000Z',
          sessionCount: 1,
          archivedCount: 0,
          latestSession: { id: 'ses_1', title: 'overseer' },
          summary: null,
        },
      ],
      capacity: { repos: { 'org-shared': { availableSlots: 2, maxSlots: 4 } } },
    },
    repos: [
      {
        repo: 'podverse/org-shared',
        error: null,
        prs: [
          compactPr({
            number: 10,
            title: 'Draft plan',
            isDraft: true,
            author: { login: 'mitchdowney' },
            headRefName: 'llm/demo',
            baseRefName: 'main',
            mergeable: 'MERGEABLE',
            mergeStateStatus: 'BEHIND',
            url: 'https://github.com/podverse/org-shared/pull/10',
            body: '## Handoff\n- **Done:** yes',
          }),
        ],
      },
    ],
  })
  assert.match(out, /=== SANDBOXES ===/)
  assert.match(out, /origin=overseer cleanup=never devRunning=false purpose=coordinate work/)
  assert.match(out, /created=2026-12-30T00:00:00\.000Z lastActivity=2026-12-30T01:00:00\.000Z/)
  assert.match(out, /sessions=1 archived=0/)
  assert.match(out, /capacity \(available\/max\): org-shared:2\/4/)
  assert.match(out, /#10 \[DRAFT\] Draft plan/)
  assert.match(out, /total open PRs: 1/)
})

test('formatCompactReport includes stoppedWorktrees when present', () => {
  const out = formatCompactReport({
    broker: {
      sandboxes: [],
      stoppedWorktrees: [
        {
          id: 'org-shared-s2-abc123',
          repo: 'org-shared',
          slot: 2,
          branch: 'feat/stopped-demo',
          worktreePath: '/host/worktrees/org-shared_feat_stopped_demo',
          stoppedAt: '2026-12-30T02:00:00.000Z',
          origin: 'up',
          purpose: 'cleanup test',
          cleanupPolicy: 'ephemeral',
        },
        {
          id: 'podverse-s1-def456',
          repo: 'podverse',
          slot: 1,
          branch: '',
          worktreePath: '/host/worktrees/podverse_slot_only',
          stoppedAt: null,
          origin: 'unknown',
          purpose: null,
          cleanupPolicy: 'manual',
        },
      ],
      capacity: { repos: { 'org-shared': { availableSlots: 2, maxSlots: 4 } } },
    },
    repos: [],
  })
  assert.match(out, /=== STOPPED WORKTREES ===/)
  assert.match(out, /org-shared-s2-abc123 \| org-shared \| slot=2 \| feat\/stopped-demo/)
  assert.match(out, /origin=up cleanup=ephemeral purpose=cleanup test/)
  assert.match(out, /podverse-s1-def456 \| podverse \| slot=1 \| - \| stopped=-/)
  assert.match(out, /origin=unknown cleanup=manual/)
  assert.match(out, /\/host\/worktrees\/podverse_slot_only/)
})
