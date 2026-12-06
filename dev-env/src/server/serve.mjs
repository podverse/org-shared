#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import {
  CORPUS_DIR,
  DIRECTORY_PREFIX,
  MANIFEST_PATH,
  resolveBaseUrl,
  resolvePort,
} from '../lib/config.mjs';
import { handleDirectoryRequest } from './directory.mjs';

const CONTENT_TYPES = {
  '.xml': 'application/rss+xml; charset=utf-8',
  '.png': 'image/png',
  '.wav': 'audio/wav',
  '.json': 'application/json; charset=utf-8',
};

let cachedManifest = null;
let cachedMtimeMs = 0;

/** Reloads the manifest when the corpus is regenerated, so the server never needs a restart. */
function loadManifest() {
  const stat = fs.statSync(MANIFEST_PATH, { throwIfNoEntry: false });
  if (stat === undefined) {
    return null;
  }
  if (cachedManifest === null || stat.mtimeMs !== cachedMtimeMs) {
    cachedManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    cachedMtimeMs = stat.mtimeMs;
  }
  return cachedManifest;
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': CONTENT_TYPES['.json'] });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  const relative = pathname === '/manifest.json' ? 'manifest.json' : pathname.slice(1);
  const resolved = path.resolve(CORPUS_DIR, relative);
  if (!resolved.startsWith(`${CORPUS_DIR}${path.sep}`)) {
    sendJson(res, 400, { error: 'Invalid path.' });
    return;
  }
  const stat = fs.statSync(resolved, { throwIfNoEntry: false });
  if (stat === undefined || !stat.isFile()) {
    sendJson(res, 404, { error: `Not found: ${pathname}` });
    return;
  }
  const contentType = CONTENT_TYPES[path.extname(resolved)] ?? 'application/octet-stream';
  res.writeHead(200, { 'content-type': contentType, 'content-length': stat.size });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(resolved).pipe(res);
}

async function handle(req, res) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const { pathname } = url;

  if (pathname === '/health') {
    const manifest = loadManifest();
    sendJson(res, manifest === null ? 503 : 200, {
      ok: manifest !== null,
      feeds: manifest?.feeds.length ?? 0,
      size: manifest?.size ?? null,
      seed: manifest?.seed ?? null,
    });
    return;
  }

  const manifest = loadManifest();
  if (manifest === null) {
    sendJson(res, 503, { error: 'No corpus yet. Run `make corpus` in org-shared/dev-env.' });
    return;
  }

  if (pathname.startsWith(`${DIRECTORY_PREFIX}/`)) {
    let body = null;
    if (req.method === 'POST') {
      const raw = await readBody(req);
      try {
        body = raw === '' ? null : JSON.parse(raw);
      } catch {
        sendJson(res, 400, { status: 'false', description: 'Body must be JSON.' });
        return;
      }
    }
    const result = handleDirectoryRequest(
      manifest,
      req.method ?? 'GET',
      pathname.slice(DIRECTORY_PREFIX.length),
      url.searchParams,
      body
    );
    sendJson(res, result.status, result.body);
    return;
  }

  if (
    pathname === '/manifest.json' ||
    pathname.startsWith('/feeds/') ||
    pathname.startsWith('/images/') ||
    pathname.startsWith('/media/')
  ) {
    serveStatic(req, res, pathname);
    return;
  }

  sendJson(res, 404, { error: `Not found: ${pathname}` });
}

const port = resolvePort();
const server = http.createServer((req, res) => {
  handle(req, res).catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Internal error.' });
    } else {
      res.end();
    }
  });
});

server.listen(port, () => {
  const baseUrl = resolveBaseUrl(port);
  process.stdout.write(
    `org-dev-env serving on ${baseUrl}\n` +
      `  feeds:     ${baseUrl}/feeds/<slug>.xml\n` +
      `  directory: ${baseUrl}${DIRECTORY_PREFIX}\n` +
      `  manifest:  ${baseUrl}/manifest.json\n`
  );
});
