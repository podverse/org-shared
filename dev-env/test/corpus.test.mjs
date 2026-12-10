import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildManifest } from '../src/corpus/manifest.mjs';
import { audibleWav, ENCLOSURE_DURATION_SECONDS, ENCLOSURE_LENGTH_BYTES } from '../src/corpus/media.mjs';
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

test('content feed directory ids stay in generation order', () => {
  const manifest = buildManifest(BASE);
  const content = manifest.feeds.filter((feed) => feed.medium !== 'publisher');
  content.forEach((feed, index) => {
    assert.equal(feed.directoryId, DIRECTORY_ID_BASE + index + 1);
  });
  const publishers = manifest.feeds.filter((feed) => feed.medium === 'publisher');
  publishers.forEach((feed, index) => {
    assert.equal(feed.directoryId, DIRECTORY_ID_BASE + content.length + index + 1);
  });
});

test('artist feeds list their albums and albums name the artist back', () => {
  const manifest = buildManifest(BASE);
  const artists = manifest.feeds.filter((feed) => feed.medium === 'publisher');
  assert.ok(artists.length > 0);
  for (const artist of artists) {
    assert.ok(artist.remoteItems.length > 0);
    assert.ok(artist.remoteItems.length <= 2);
    assert.equal(artist.items.length, 0);
    assert.equal(artist.metaboost, null);
    assert.equal(typeof artist.updatedAt, 'string');
    const xml = buildFeedXml(artist);
    for (const remote of artist.remoteItems) {
      assert.ok(xml.includes(`feedGuid="${remote.feedGuid}"`));
      assert.ok(xml.includes('medium="music"'));
      const album = manifest.feeds.find((feed) => feed.podcastGuid === remote.feedGuid);
      assert.equal(album.medium, 'music');
      assert.equal(album.author, artist.title);
      assert.equal(album.publisher.feedGuid, artist.podcastGuid);
      const albumXml = buildFeedXml(album);
      assert.ok(albumXml.includes('<podcast:publisher>'));
      assert.ok(albumXml.includes(`feedGuid="${artist.podcastGuid}"`));
      assert.ok(albumXml.includes('medium="publisher"'));
    }
  }
});

test('podcast feeds credit a host and at least one item guest', () => {
  const manifest = buildManifest(BASE);
  const podcasts = manifest.feeds.filter((feed) => feed.medium === 'podcast');
  assert.ok(podcasts.length > 0);
  let itemCredits = 0;
  for (const feed of podcasts) {
    assert.ok(feed.people.some((person) => person.role === 'host' && person.name === feed.author));
    const xml = buildFeedXml(feed);
    assert.ok(xml.includes(`<podcast:person role="host"`));
    assert.ok(xml.includes(`>${feed.author}</podcast:person>`));
    itemCredits += feed.items.filter((item) => item.people.length > 0).length;
  }
  assert.ok(itemCredits > 0);
  const withGuest = podcasts.find((feed) => feed.items.some((item) => item.people.length > 0));
  assert.ok(buildFeedXml(withGuest).includes('<podcast:person role="guest"'));
});

test('bymedium publisher returns only artist feeds', () => {
  const manifest = buildManifest(BASE);
  const publishers = manifest.feeds.filter((feed) => feed.medium === 'publisher');
  const result = handleDirectoryRequest(
    manifest,
    'GET',
    '/podcasts/bymedium',
    new URLSearchParams({ medium: 'publisher', max: '1000' }),
    null
  );
  assert.equal(result.body.feeds.length, publishers.length);
  assert.ok(result.body.feeds.every((feed) => feed.medium === 'publisher'));
});

test('artist feeds sort ahead of the albums they list', () => {
  const manifest = buildManifest(BASE);
  const result = handleDirectoryRequest(
    manifest,
    'GET',
    '/podcasts/trending',
    new URLSearchParams({ max: '1000' }),
    null
  );
  const order = result.body.feeds.map((feed) => feed.podcastGuid);
  for (const artist of manifest.feeds.filter((feed) => feed.medium === 'publisher')) {
    const artistAt = order.indexOf(artist.podcastGuid);
    for (const remote of artist.remoteItems) {
      assert.ok(artistAt < order.indexOf(remote.feedGuid));
    }
  }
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

test('podcast categories repeat and each kind podrolls the next feeds of that kind', () => {
  const manifest = buildManifest(BASE);
  const counts = new Map();
  for (const feed of manifest.feeds.filter((candidate) => candidate.medium === 'podcast')) {
    const key = feed.categories.join('/');
    counts.set(key, (counts.get(key) ?? 0) + 1);
    assert.ok(feed.podroll.length > 0);
    const xml = buildFeedXml(feed);
    assert.ok(xml.includes('<podcast:podroll>'));
    for (const remote of feed.podroll) {
      const peer = manifest.feeds.find((candidate) => candidate.podcastGuid === remote.feedGuid);
      assert.equal(peer.medium, 'podcast');
      assert.notEqual(peer.podcastGuid, feed.podcastGuid);
    }
  }
  for (const count of counts.values()) {
    assert.ok(count >= 2);
  }

  const albums = manifest.feeds.filter((feed) => feed.medium === 'music');
  const artists = manifest.feeds.filter((feed) => feed.medium === 'publisher');
  assert.ok(albums.length > 1);
  assert.ok(artists.length > 1);
  const shared = artists[0].people.find((person) => person.role === 'guest');
  assert.ok(shared !== undefined);
  for (const album of albums) {
    assert.ok(album.people.some((person) => person.role === 'host' && person.name === album.author));
    assert.ok(album.podroll.length > 0);
    const xml = buildFeedXml(album);
    assert.ok(xml.includes('<podcast:podroll>'));
    assert.ok(xml.includes('<podcast:publisher>'));
    for (const remote of album.podroll) {
      const peer = manifest.feeds.find((candidate) => candidate.podcastGuid === remote.feedGuid);
      assert.equal(peer.medium, 'music');
    }
  }
  for (const artist of artists) {
    assert.ok(artist.people.some((person) => person.name === shared.name));
    const xml = buildFeedXml(artist);
    const podrollAt = xml.indexOf('<podcast:podroll>');
    assert.ok(podrollAt > 0);
    assert.ok(xml.slice(0, podrollAt).includes('medium="music"'));
    for (const remote of artist.podroll) {
      const peer = manifest.feeds.find((candidate) => candidate.podcastGuid === remote.feedGuid);
      assert.equal(peer.medium, 'publisher');
    }
  }
});

test('one album and one artist omit podroll', () => {
  const manifest = buildManifest({ ...BASE, size: 'tiny' });
  const albums = manifest.feeds.filter((feed) => feed.medium === 'music');
  const artists = manifest.feeds.filter((feed) => feed.medium === 'publisher');
  assert.equal(albums.length, 1);
  assert.equal(artists.length, 1);
  assert.equal(albums[0].podroll.length, 0);
  assert.equal(artists[0].podroll.length, 0);
  assert.ok(albums[0].people.length > 0);
  assert.ok(artists[0].people.length > 0);
});

test('every item uses the shared audible enclosure and its real duration', () => {
  const wav = audibleWav();
  assert.equal(wav.length, ENCLOSURE_LENGTH_BYTES);
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(34), 16);
  let peak = 0;
  for (let offset = 44; offset < wav.length; offset += 2) {
    peak = Math.max(peak, Math.abs(wav.readInt16LE(offset)));
  }
  assert.ok(peak > 1000);
  const manifest = buildManifest(BASE);
  for (const feed of manifest.feeds) {
    for (const item of feed.items) {
      assert.equal(item.durationSeconds, ENCLOSURE_DURATION_SECONDS);
      assert.match(item.enclosureUrl, /\/media\/tone\.wav$/);
    }
    for (const liveItem of feed.liveItems) {
      assert.match(liveItem.enclosureUrl, /\/media\/tone\.wav$/);
    }
  }
  const xml = buildFeedXml(manifest.feeds[0]);
  assert.match(xml, new RegExp(`length="${ENCLOSURE_LENGTH_BYTES}"`));
});
