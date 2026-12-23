// Redact secret-looking values before report text reaches summaries or artifacts.
// Keep parameter names, header names, and enough context to diagnose a failure.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REDACTED = '[REDACTED]';

const SECRET_WORD =
  'SECRET|TOKEN|PASSWORD|PASSWD|PWD|API[_-]?KEY|APIKEY|ACCESS[_-]?KEY|PRIVATE[_-]?KEY|AUTHORIZATION|AUTH|CREDENTIAL|COOKIE|SESSION';
const SECRET_KEY_SOURCE = `[A-Za-z0-9_.-]*(?:${SECRET_WORD})[A-Za-z0-9_.-]*`;

const HEADER_PATTERNS = [
  [
    /\b((?:Proxy-)?Authorization\s*:\s*)[^\r\n]+/gi,
    `$1${REDACTED}`,
  ],
  [
    /\b((?:Set-)?Cookie\s*:\s*)[^\r\n]+/gi,
    `$1${REDACTED}`,
  ],
];

const QUERY_PATTERN =
  /([?&](?:password|passwd|pwd|token|access_token|refresh_token|id_token|api[_-]?key|apikey|secret|client_secret|auth|authorization|session|sessionid|cookie|key)=)([^&#\s"'<>]+)/gi;

const URL_CREDENTIALS_PATTERN = /\b([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+):([^/\s@]+)@/gi;

const BEARER_PATTERN = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi;

const ENV_ASSIGNMENT_PATTERN = new RegExp(
  `(^|[\\s;,{"'])(${SECRET_KEY_SOURCE})(\\s*=\\s*)(?:"([^"\\r\\n]*)"|'([^'\\r\\n]*)'|([^\\s"'&,;]+))`,
  'gi',
);

const JSON_ASSIGNMENT_PATTERN = new RegExp(
  `("(?:[^"\\\\]|\\\\.)*?(?:${SECRET_WORD})(?:[^"\\\\]|\\\\.)*?"\\s*:\\s*)"(?:[^"\\\\]|\\\\.)*"`,
  'gi',
);

const TOKEN_SHAPE_PATTERNS = [
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
];

function redactEnvAssignment(_match, leading, name, separator, doubleQuoted, singleQuoted, bare) {
  if (doubleQuoted !== undefined) return `${leading}${name}${separator}"${REDACTED}"`;
  if (singleQuoted !== undefined) return `${leading}${name}${separator}'${REDACTED}'`;
  if (bare !== undefined) return `${leading}${name}${separator}${REDACTED}`;
  return `${leading}${name}${separator}${REDACTED}`;
}

export function redactText(value) {
  let text = String(value ?? '');
  if (text === '') return text;

  for (const [pattern, replacement] of HEADER_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  text = text.replace(BEARER_PATTERN, `$1 ${REDACTED}`);
  text = text.replace(URL_CREDENTIALS_PATTERN, `$1${REDACTED}@`);
  text = text.replace(QUERY_PATTERN, `$1${REDACTED}`);
  text = text.replace(JSON_ASSIGNMENT_PATTERN, `$1"${REDACTED}"`);
  text = text.replace(ENV_ASSIGNMENT_PATTERN, redactEnvAssignment);
  for (const pattern of TOKEN_SHAPE_PATTERNS) {
    text = text.replace(pattern, REDACTED);
  }
  return text;
}

export function redactValue(value) {
  if (typeof value === 'string') return redactText(value);
  if (Array.isArray(value)) return value.map((item) => redactValue(item));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = redactValue(item);
    }
    return out;
  }
  return value;
}

function parseArgs(argv) {
  const opts = { input: null, output: null, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--input' || arg === '-i') opts.input = argv[++index];
    else if (arg === '--output' || arg === '-o') opts.output = argv[++index];
    else if (arg === '-') opts.input = '-';
    else if (!arg.startsWith('-') && opts.input === null) opts.input = arg;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(`Usage: node redact.mjs [--input <file|->] [--output <file>]

Reads stdin when --input is omitted or '-'. Writes to stdout unless --output is set.
Secrets are replaced with ${REDACTED}; parameter and header names stay.`);
    return;
  }
  const input =
    opts.input === null || opts.input === '-'
      ? readFileSync(0, 'utf8')
      : readFileSync(resolve(opts.input), 'utf8');
  const redacted = redactText(input);
  if (opts.output) writeFileSync(resolve(opts.output), redacted, 'utf8');
  else process.stdout.write(redacted);
}

const isMain =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    main();
  } catch (error) {
    console.error(`test-report redact: ${error.message}`);
    process.exitCode = 1;
  }
}
