import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../..')

test('coder cloud template documents the k8s Tailscale-only control plane and least-privilege ACL', () => {
  const readme = fs.readFileSync(
    path.join(root, 'sandbox/cloud/coder-aws/README.md'),
    'utf8'
  )
  assert.match(readme, /podverse\/k\.podcastdj\.com#18/)
  assert.match(readme, /podverse\/k\.podcastdj\.com#21/)
  assert.match(readme, /https:\/\/coder\.podcastdj\.com/)
  assert.match(readme, /tag:coder:443/)
  assert.match(readme, /OpenBao endpoint port/)
  assert.match(readme, /SANDBOX_CLOUD_BURST=0/)

  const variables = fs.readFileSync(
    path.join(root, 'sandbox/cloud/coder-aws/variables.tf'),
    'utf8'
  )
  assert.match(variables, /variable "openbao_port"/)
  assert.match(variables, /Tailscale-only k8s control plane/)

  const main = fs.readFileSync(
    path.join(root, 'sandbox/cloud/coder-aws/main.tf'),
    'utf8'
  )
  assert.match(main, /https:\/\/\$\{var\.openbao_host\}:\$\{var\.openbao_port\}/)
  assert.match(main, /arch = var\.sandbox_arch/)
  assert.match(variables, /variable "sandbox_arch"/)

  const tfvars = fs.readFileSync(
    path.join(root, 'sandbox/cloud/coder-aws/terraform.tfvars.example'),
    'utf8'
  )
  assert.match(tfvars, /openbao_port\s*=\s*443/)

  const bootstrap = fs.readFileSync(
    path.join(root, 'sandbox/cloud/coder-aws/bootstrap/main.tf'),
    'utf8'
  )
  assert.match(bootstrap, /aws_budgets_budget_action/)
  assert.match(bootstrap, /podverse-org-monthly-guardrail|var\.budget_name/)
  assert.match(bootstrap, /PodverseCloudBurstBudgetDeny/)
  assert.match(bootstrap, /account-wide/)
  assert.match(bootstrap, /FORECASTED/)
  assert.match(bootstrap, /provisioner_user_name/)
})

test('tailscale ACL example allows only OpenBao and the Coder control plane for cloud workspaces', () => {
  const raw = fs.readFileSync(
    path.join(root, 'sandbox/cloud/coder-aws/tailscale-acl.example.hujson'),
    'utf8'
  )
  const json = raw
    .split('\n')
    .map((line) => line.replace(/\s*\/\/.*$/, ''))
    .join('\n')
  const policy = JSON.parse(json)
  assert.deepEqual(policy.tagOwners['tag:agent-sandbox'], ['autogroup:admin'])
  assert.deepEqual(policy.tagOwners['tag:coder'], ['tag:k8s-operator', 'autogroup:admin'])
  assert.deepEqual(policy.acls, [
    {
      action: 'accept',
      src: ['tag:agent-sandbox'],
      dst: ['tag:openbao:443', 'tag:coder:443'],
    },
  ])
  assert.deepEqual(policy.ssh, [])
  assert.match(raw, /OpenBao endpoint port/)
})
