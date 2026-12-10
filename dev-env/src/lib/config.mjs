import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DATA_DIR = path.join(REPO_ROOT, '.data');
/**
 * Tests point `DEV_ENV_CORPUS_DIR` at a temporary corpus. Unset, the server uses `.data/corpus`.
 */
export const CORPUS_DIR =
  process.env.DEV_ENV_CORPUS_DIR !== undefined && process.env.DEV_ENV_CORPUS_DIR.trim() !== ''
    ? path.resolve(process.env.DEV_ENV_CORPUS_DIR)
    : path.join(DATA_DIR, 'corpus');
export const MANIFEST_PATH = path.join(CORPUS_DIR, 'manifest.json');

export const DEFAULT_PORT = 4300;
export const DIRECTORY_PREFIX = '/api/1.0';
export const DEFAULT_METABOOST_API_BASE_URL = 'http://localhost:4000/v1';

/**
 * Directory ids start here. Real Podcast Index ids are far below this, and Podverse treats ids at
 * or above 2147483640 as its own built-in test feeds, so this range collides with neither.
 */
export const DIRECTORY_ID_BASE = 2_000_000_000;

export const CORPUS_SIZES = {
  tiny: { feeds: 6, minItems: 3, maxItems: 6 },
  small: { feeds: 30, minItems: 5, maxItems: 20 },
  large: { feeds: 200, minItems: 10, maxItems: 60 },
};

export function resolvePort() {
  const raw = process.env.DEV_ENV_PORT;
  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_PORT;
  }
  const port = Number.parseInt(raw, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`DEV_ENV_PORT must be a port number, got "${raw}".`);
  }
  return port;
}

export function resolveBaseUrl(port = resolvePort()) {
  return `http://localhost:${port}`;
}

export function resolveMetaboostApiBaseUrl() {
  const raw = process.env.DEV_ENV_METABOOST_API_BASE_URL;
  const value = raw === undefined || raw.trim() === '' ? DEFAULT_METABOOST_API_BASE_URL : raw;
  return value.replace(/\/+$/, '');
}
