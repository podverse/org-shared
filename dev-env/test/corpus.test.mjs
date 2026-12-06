import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildManifest } from '../src/corpus/manifest.mjs';
import { buildFeedXml } from '../src/corpus/rss.mjs';
import { DIRECTORY_ID_BASE } from '../src/lib/config.mjs';
import { handleDirectoryRequest } from '../src/server/directory.mjs';

const BASE = {
  seed: 42,
  size: 'small',
  baseUrl: 'http://localhost:4300',
  metaboostApiBaseUrl: 'http://localhost:4000/v1',
  anchorDate: '2026-12-01T00:00:00.000Z',
};

test('same seed and size produce identical manifests', () => {
  assert.deepEqual(buildManifest(BASE), buildManifest(BASE));
});

test('ids, GUIDs, and bucket ids do not depend on the anchor date', () => {
  const a = buildManifest(BASE);
  const b = buildManifest({ ...BASE, anchorDate: '2027-03-15T00:00:00.000Z' });
  const ids = (manifest) =>
    manifest.feeds.map((feed) => [
      feed.directoryId,
      feed.podcastGuid,
      feed.metaboost?.bucketIdText ?? null,
      feed.items.map((item) => item.guid),
    ]);
  assert.deepEqual(ids(a), ids(b));
});

test('every feed has unique identifiers in the reserved directory range', () => {
  const manifest = buildManifest(BASE);
  const directoryIds = new Set(manifest.feeds.map((feed) => feed.directoryId));
  const guids = new Set(manifest.feeds.map((feed) => feed.podcastGuid));
  const urls = new Set(manifest.feeds.map((feed) => feed.feedUrl));
  assert.equal(directoryIds.size, manifest.feeds.length);
  assert.equal(guids.size, manifest.feeds.length);
  assert.equal(urls.size, manifest.feeds.length);
  for (const id of directoryIds) {
    assert.ok(id > DIRECTORY_ID_BASE && id < 2147483629);
  }
});

test('MetaBoost bucket ids fit the nano id length and the boost URL names them', () => {
  const manifest = buildManifest(BASE);
  const withMetaboost = manifest.feeds.filter((feed) => feed.metaboost !== null);
  assert.ok(withMetaboost.length > 0);
  assert.ok(withMetaboost.length < manifest.feeds.length);
  for (const feed of withMetaboost) {
    const { bucketIdText, boostUrl } = feed.metaboost;
    assert.match(bucketIdText, /^[A-Za-z0-9]{9,15}$/);
    assert.equal(boostUrl, `http://localhost:4000/v1/standard/mbrss-v1/boost/${bucketIdText}/`);
  }
});

test('the corpus mixes media, value tags, and live items', () => {
  const manifest = buildManifest(BASE);
  assert.ok(manifest.feeds.some((feed) => feed.medium === 'music'));
  assert.ok(manifest.feeds.some((feed) => feed.lightning !== null));
  assert.ok(manifest.feeds.some((feed) => feed.lightning === null));
  assert.ok(manifest.feeds.some((feed) => feed.liveItems.length > 0));
  for (const feed of manifest.feeds) {
    if (feed.lightning !== null) {
      const total = feed.lightning.recipients.reduce((sum, recipient) => sum + recipient.split, 0);
      assert.equal(total, 100);
    }
  }
});

test('feed XML carries the GUID, the MetaBoost tag, and every item GUID', () => {
  const manifest = buildManifest(BASE);
  const feed = manifest.feeds.find((candidate) => candidate.metaboost !== null);
  const xml = buildFeedXml(feed);
  assert.ok(xml.includes(`<podcast:guid>${feed.podcastGuid}</podcast:guid>`));
  assert.ok(
    xml.includes(`<podcast:metaBoost standard="mbrss-v1">${feed.metaboost.boostUrl}</podcast:metaBoost>`)
  );
  for (const item of feed.items) {
    assert.ok(xml.includes(`<guid isPermaLink="false">${item.guid}</guid>`));
  }
});

test('feeds without a bucket have no MetaBoost tag', () => {
  const manifest = buildManifest(BASE);
  const feed = manifest.feeds.find((candidate) => candidate.metaboost === null);
  assert.ok(!buildFeedXml(feed).includes('podcast:metaBoost'));
});

test('directory resolves a feed by id, GUID, and URL', () => {
  const manifest = buildManifest(BASE);
  const feed = manifest.feeds[3];
  const get = (pathname, params) =>
    handleDirectoryRequest(manifest, 'GET', pathname, new URLSearchParams(params), null);

  const byId = get('/podcasts/byfeedid', { id: String(feed.directoryId) });
  assert.equal(byId.status, 200);
  assert.equal(byId.body.feed.url, feed.feedUrl);

  const byGuid = get('/podcasts/byguid', { guid: feed.podcastGuid });
  assert.equal(byGuid.body.feed.id, feed.directoryId);

  const byUrl = get('/podcasts/byfeedurl', { url: feed.feedUrl.replace('http://', 'https://') });
  assert.equal(byUrl.body.feed.id, feed.directoryId);

  assert.equal(get('/podcasts/byfeedid', { id: '1' }).status, 404);
  assert.equal(get('/podcasts/byfeedurl', { url: 'http://example.com/x.xml' }).status, 400);
});

test('trending returns every feed when max covers the corpus', () => {
  const manifest = buildManifest(BASE);
  const result = handleDirectoryRequest(
    manifest,
    'GET',
    '/podcasts/trending',
    new URLSearchParams({ max: '1000' }),
    null
  );
  assert.equal(result.body.feeds.length, manifest.feeds.length);
});

test('newest episodes and batch lookups use manifest ids', () => {
  const manifest = buildManifest(BASE);
  const [first, second] = manifest.feeds;
  const newest = handleDirectoryRequest(
    manifest,
    'GET',
    '/episodes/byfeedid',
    new URLSearchParams(`id=${first.directoryId},${second.directoryId}&newest&max=2`),
    null
  );
  assert.deepEqual(
    newest.body.items.map((item) => [item.feedId, item.guid]),
    [
      [first.directoryId, first.items[0].guid],
      [second.directoryId, second.items[0].guid],
    ]
  );

  const batch = handleDirectoryRequest(manifest, 'POST', '/podcasts/batch/byguid', new URLSearchParams(), [
    first.podcastGuid,
    'missing-guid',
  ]);
  assert.equal(batch.body.found, 1);
  assert.equal(batch.body.allFound, false);
});

test('search matches title text and filters music', () => {
  const manifest = buildManifest(BASE);
  const music = manifest.feeds.find((feed) => feed.medium === 'music');
  const term = music.title.split(' ')[1];
  const result = handleDirectoryRequest(
    manifest,
    'GET',
    '/search/music/byterm',
    new URLSearchParams({ q: term }),
    null
  );
  assert.ok(result.body.feeds.length > 0);
  assert.ok(result.body.feeds.every((feed) => feed.medium === 'music'));
});
