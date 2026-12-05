#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import {
  CORPUS_DIR,
  CORPUS_SIZES,
  MANIFEST_PATH,
  resolveBaseUrl,
  resolveMetaboostApiBaseUrl,
} from '../lib/config.mjs';
import { buildManifest } from './manifest.mjs';
import { artworkPng, silentWav } from './media.mjs';
import { buildFeedXml } from './rss.mjs';

const { values } = parseArgs({
  options: {
    size: { type: 'string', default: 'small' },
    seed: { type: 'string', default: '42' },
    'anchor-date': { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});

if (values.help) {
  process.stdout.write(
    'Usage: node src/corpus/generate.mjs [--size tiny|small|large] [--seed N] [--anchor-date YYYY-MM-DD]\n' +
      'Writes feeds, artwork, media, and manifest.json under .data/corpus/.\n'
  );
  process.exit(0);
}

if (CORPUS_SIZES[values.size] === undefined) {
  process.stderr.write(`--size must be one of ${Object.keys(CORPUS_SIZES).join('|')}\n`);
  process.exit(1);
}
const seed = Number.parseInt(values.seed, 10);
if (!Number.isInteger(seed)) {
  process.stderr.write('--seed must be an integer\n');
  process.exit(1);
}

const anchorDate = values['anchor-date'] ?? new Date().toISOString().slice(0, 10);
if (Number.isNaN(Date.parse(anchorDate))) {
  process.stderr.write('--anchor-date must be a date such as 2026-12-01\n');
  process.exit(1);
}

const manifest = buildManifest({
  seed,
  size: values.size,
  baseUrl: resolveBaseUrl(),
  metaboostApiBaseUrl: resolveMetaboostApiBaseUrl(),
  anchorDate: new Date(anchorDate).toISOString(),
});

fs.rmSync(CORPUS_DIR, { recursive: true, force: true });
for (const dir of ['feeds', 'images', 'media']) {
  fs.mkdirSync(path.join(CORPUS_DIR, dir), { recursive: true });
}

fs.writeFileSync(path.join(CORPUS_DIR, 'media', 'silence.wav'), silentWav());
for (const feed of manifest.feeds) {
  fs.writeFileSync(path.join(CORPUS_DIR, 'feeds', `${feed.slug}.xml`), buildFeedXml(feed));
  const [first, second] = feed.artworkColors;
  fs.writeFileSync(path.join(CORPUS_DIR, 'images', `${feed.slug}.png`), artworkPng(600, first, second));
}
fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);

const itemCount = manifest.feeds.reduce((sum, feed) => sum + feed.items.length, 0);
const metaboostCount = manifest.feeds.filter((feed) => feed.metaboost !== null).length;
process.stdout.write(
  `Corpus (${manifest.size}, seed ${manifest.seed}): ${manifest.feeds.length} feeds, ${itemCount} items, ` +
    `${metaboostCount} with MetaBoost buckets.\nManifest: ${MANIFEST_PATH}\n`
);
