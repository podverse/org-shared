import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../..')
const dockerfile = fs.readFileSync(path.join(root, 'sandbox/image/Dockerfile'), 'utf8')
const buildScript = fs.readFileSync(path.join(root, 'sandbox/image/build.sh'), 'utf8')
const smokeTest = fs.readFileSync(path.join(root, 'sandbox/tests/smoke-test.sh'), 'utf8')

function patternMatch(text, pattern, label) {
  const match = text.match(pattern)
  assert.ok(match, `missing ${label}`)
  return match[1]
}

test('sandbox image installs pinned Playwright Chromium outside writable cache tmpfs', () => {
  const dockerVersion = patternMatch(
    dockerfile,
    /^ARG PLAYWRIGHT_VERSION=([^\s]+)$/m,
    'PLAYWRIGHT_VERSION build arg',
  )
  const buildVersion = patternMatch(
    buildScript,
    /^PLAYWRIGHT_VERSION="\$\{PLAYWRIGHT_VERSION:-([^}]+)\}"$/m,
    'build.sh PLAYWRIGHT_VERSION default',
  )
  assert.equal(dockerVersion, buildVersion)
  assert.match(dockerVersion, /^\d+\.\d+\.\d+$/)
  assert.match(dockerfile, /ENV PLAYWRIGHT_BROWSERS_PATH=\/opt\/ms-playwright/)
  assert.match(dockerfile, /npm install -g "playwright@\$\{PLAYWRIGHT_VERSION\}"/)
  assert.match(dockerfile, /playwright install chromium/)
  assert.match(dockerfile, /\[ "\$\(playwright --version\)" = "Version \$\{PLAYWRIGHT_VERSION\}" \]/)
  assert.match(buildScript, /--build-arg "PLAYWRIGHT_VERSION=\$\{PLAYWRIGHT_VERSION\}"/)
  assert.doesNotMatch(dockerfile, /PLAYWRIGHT_BROWSERS_PATH=\/home\/agent\/\.cache/)
})

test('sandbox smoke test verifies Playwright version and a headless Chromium screenshot', () => {
  const dockerVersion = patternMatch(
    dockerfile,
    /^ARG PLAYWRIGHT_VERSION=([^\s]+)$/m,
    'PLAYWRIGHT_VERSION build arg',
  )
  const smokeVersion = patternMatch(
    smokeTest,
    /^PLAYWRIGHT_VERSION="\$\{PLAYWRIGHT_VERSION:-([^}]+)\}"$/m,
    'smoke test PLAYWRIGHT_VERSION default',
  )
  assert.equal(smokeVersion, dockerVersion)
  assert.match(
    smokeTest,
    /\[ "\$\(playwright --version\)" = "Version \$\{EXPECTED_PLAYWRIGHT_VERSION\}" \]/,
  )
  assert.match(smokeTest, /playwright screenshot --browser chromium/)
  assert.match(smokeTest, /\[ ! -e \/var\/run\/docker\.sock \]/)
})
