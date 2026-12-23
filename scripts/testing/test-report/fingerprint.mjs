// Stable failure identity for the shared test report contract.
// Fingerprints are the triage bot's idempotency key: the same failure across runs
// must produce the same fingerprint.

import { createHash } from 'node:crypto';

const TMP_PATTERNS = [
  /(?:[A-Za-z]:\\Users\\[^\\\s]+\\AppData\\Local\\Temp\\[^\s)'"\]]+)/g,
  /(?:\/private)?\/var\/folders\/[^/\s]+\/[^/\s]+\/T\/[^\s)'"\]]+/g,
  /\/tmp\/[^\s)'"\]]+/g,
];

const TIMESTAMP_PATTERNS = [
  /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?\b/g,
  /\b\d{4}-\d{2}-\d{2}\b/g,
  /\b\d{2}:\d{2}:\d{2}(?:\.\d+)?\b/g,
];

const PORT_PATTERNS = [
  [/\b(https?:\/\/[^\s/:]+):\d+\b/gi, '$1:<port>'],
  [/\b((?:localhost|127\.0\.0\.1|0\.0\.0\.0|host\.docker\.internal)):\d+\b/gi, '$1:<port>'],
  [/\[::1\]:\d+\b/gi, '[::1]:<port>'],
  [/\b(port)\s*[:=]?\s*\d{2,5}\b/gi, '$1 <port>'],
  [/(:{2,3})\d{2,5}\b/g, '$1<port>'],
];

export function slugifyTest(value, fallback = 'test') {
  const slug = String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return slug || fallback;
}

export function normalizeMessage(value) {
  let text = String(value ?? '')
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/\r\n?/g, '\n');

  for (const pattern of TMP_PATTERNS) {
    text = text.replace(pattern, '<tmp>');
  }
  for (const [pattern, replacement] of PORT_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  for (const pattern of TIMESTAMP_PATTERNS) {
    text = text.replace(pattern, '<timestamp>');
  }

  return text.replace(/\s+/g, ' ').trim();
}

export function normalizeKeyPart(value) {
  return String(value ?? '')
    .replaceAll('\\', '/')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeFingerprint(failure) {
  const suiteId = normalizeKeyPart(failure?.suiteId);
  const platform = normalizeKeyPart(failure?.platform);
  const file = normalizeKeyPart(failure?.file);
  const testName = normalizeKeyPart(failure?.testName);
  const errorType = normalizeKeyPart(failure?.errorType).toLowerCase();
  const message = normalizeMessage(failure?.message);

  const key = [suiteId, platform, file, testName, errorType, message].join('\u0000');
  const hash = createHash('sha256').update(key).digest('hex').slice(0, 12);
  const suiteSlug = slugifyTest(suiteId, 'suite');
  const testSlug = slugifyTest(testName, 'test');
  return `test-failure/${suiteSlug}/${testSlug}/${hash}`;
}
