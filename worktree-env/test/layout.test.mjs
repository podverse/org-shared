import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { worktreeName, worktreePath, worktreesRoot, workspacesRoot } from '../src/layout.mjs'

test('worktrees and workspaces live under the repos root', () => {
  const root = path.join(path.sep, 'Users', 'example', 'repos', 'pv')
  assert.equal(worktreesRoot(root), path.join(root, 'worktrees'))
  assert.equal(workspacesRoot(root), path.join(root, 'workspaces'))
})

test('worktree names match the repo plus underscore branch slug', () => {
  assert.equal(worktreeName('/pv/podverse', 'feature/add-chapters'), 'podverse_feature_add_chapters')
  assert.equal(worktreeName('/pv/metaboost', 'fix/invoice-tax'), 'metaboost_fix_invoice_tax')
  assert.equal(worktreeName('/pv/org-shared', 'llm/worktree-layout'), 'org-shared_llm_worktree_layout')
  assert.equal(
    worktreePath('/pv', '/pv/podverse', 'feature/add-chapters'),
    path.join('/pv', 'worktrees', 'podverse_feature_add_chapters')
  )
})
