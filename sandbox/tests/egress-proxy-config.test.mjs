import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../..')
const proxyDir = path.join(root, 'sandbox/egress-proxy')
const template = fs.readFileSync(path.join(proxyDir, 'squid.conf.template'), 'utf8')
const activeLines = template
  .split(/\r?\n/)
  .map((line) => line.replace(/#.*$/, '').trim())
  .filter(Boolean)

function directiveLines(name) {
  return activeLines.filter((line) => line.split(/\s+/)[0] === name)
}

function directiveArgs(name) {
  const lines = directiveLines(name)
  assert.equal(lines.length, 1, `expected exactly one active '${name}' directive, found ${lines.length}`)
  return lines[0].slice(name.length).trim()
}

test('Squid template omits obsolete directives and bounds startup memory for Squid 7.8', () => {
  assert.deepEqual(directiveLines('dns_v4_first'), [])
  assert.equal(directiveArgs('max_filedescriptors'), '1024')
  assert.equal(directiveArgs('cache_mem'), '16 MB')
})

test('Squid template preserves allowlist-only deny-by-default and SSRF guards', () => {
  assert.deepEqual(
    activeLines.filter((line) => line.startsWith('http_access ')),
    [
      'http_access deny !Safe_ports',
      'http_access deny CONNECT !SSL_ports',
      'http_access deny to_private_nets',
      'http_access allow allowed_domains',
      'http_access deny all',
    ]
  )

  assert.equal(directiveArgs('http_port'), '3128')
  assert.equal(directiveArgs('pid_filename'), '/tmp/squid.pid')
  assert.equal(directiveArgs('coredump_dir'), '/tmp')
  assert.equal(directiveArgs('cache'), 'deny all')
  assert.equal(directiveArgs('via'), 'off')
  assert.equal(directiveArgs('forwarded_for'), 'delete')
  assert.equal(directiveArgs('httpd_suppress_version_string'), 'on')

  assert.deepEqual(directiveLines('acl'), [
    'acl SSL_ports port 443',
    'acl Safe_ports port 80',
    'acl Safe_ports port 443',
    'acl CONNECT method CONNECT',
    'acl to_private_nets dst 10.0.0.0/8 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16 ::1 fc00::/7 fe80::/10',
    'acl allowed_domains dstdomain "/tmp/allowlist.rendered.txt"',
  ])
})

test('egress proxy keeps non-root read-only 128m runtime hardening and parse-before-start', () => {
  const dockerfile = fs.readFileSync(path.join(proxyDir, 'Dockerfile'), 'utf8')
  const entrypoint = fs.readFileSync(path.join(proxyDir, 'entrypoint.sh'), 'utf8')
  const launcher = fs.readFileSync(path.join(proxyDir, 'egress-proxy.sh'), 'utf8')

  assert.match(dockerfile, /^USER squid$/m)
  assert.match(
    dockerfile,
    /^COPY --chmod=0644 squid\.conf\.template \/etc\/egress-proxy\/squid\.conf\.template$/m
  )
  assert.match(entrypoint, /^cp \/etc\/egress-proxy\/squid\.conf\.template "\$\{SQUID_CONF\}"$/m)
  assert.match(entrypoint, /^squid -k parse -f "\$\{SQUID_CONF\}"$/m)

  assert.match(launcher, /^MEMORY_LIMIT="\$\{EGRESS_PROXY_MEMORY:-128m\}"$/m)
  for (const required of [
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges:true',
    '--read-only',
    '--tmpfs /tmp:rw,noexec,nosuid,nodev,size=16m',
    '--memory="${MEMORY_LIMIT}"',
    '--pids-limit=64',
  ]) {
    assert.ok(launcher.includes(required), `launcher hardening flag missing: ${required}`)
  }
})
