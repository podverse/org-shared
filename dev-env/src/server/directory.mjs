import { ENCLOSURE_LENGTH_BYTES } from '../corpus/media.mjs';

/**
 * Podcast Index API responses built from the manifest. Covers the endpoints Podverse calls
 * through `PODCAST_INDEX_BASE_URL`; another directory can replace this module behind the same
 * routes without either product changing.
 */

const DESCRIPTION = 'org-dev-env stand-in directory';

function unixSeconds(iso) {
  return Math.floor(Date.parse(iso) / 1000);
}

function newestPublish(feed) {
  const first = feed.items[0];
  if (first !== undefined) {
    return unixSeconds(first.pubDate);
  }
  if (typeof feed.updatedAt === 'string') {
    return unixSeconds(feed.updatedAt);
  }
  return Math.floor(Date.now() / 1000);
}

function categoriesObject(categories) {
  const out = {};
  categories.forEach((name, index) => {
    out[String(index + 1)] = name;
  });
  return out;
}

export function feedResource(feed) {
  const updated = newestPublish(feed);
  return {
    id: feed.directoryId,
    podcastGuid: feed.podcastGuid,
    title: feed.title,
    url: feed.feedUrl,
    originalUrl: feed.feedUrl,
    link: feed.siteUrl,
    description: feed.description,
    author: feed.author,
    ownerName: feed.author,
    image: feed.imageUrl,
    artwork: feed.imageUrl,
    lastUpdateTime: updated,
    lastCrawlTime: updated,
    lastParseTime: updated,
    lastGoodHttpStatusTime: updated,
    lastHttpStatus: 200,
    contentType: 'application/rss+xml',
    itunesId: null,
    itunesType: 'episodic',
    generator: 'org-dev-env',
    language: feed.language,
    explicit: feed.explicit,
    type: 0,
    medium: feed.medium,
    dead: 0,
    chash: '',
    episodeCount: feed.items.length,
    crawlErrors: 0,
    parseErrors: 0,
    categories: categoriesObject(feed.categories),
    locked: 0,
    imageUrlHash: 0,
    newestItemPubdate: updated,
    value:
      feed.lightning === null
        ? undefined
        : {
            model: { type: 'lightning', method: 'keysend', suggested: '0.00000005000' },
            destinations: feed.lightning.recipients,
          },
  };
}

export function episodeResource(feed, item) {
  return {
    id: Number.parseInt(item.guid.replace(/[^0-9]/g, '').slice(-9) || '1', 10),
    title: item.title,
    link: feed.siteUrl,
    description: item.description,
    guid: item.guid,
    datePublished: unixSeconds(item.pubDate),
    datePublishedPretty: new Date(item.pubDate).toUTCString(),
    dateCrawled: unixSeconds(item.pubDate),
    enclosureUrl: item.enclosureUrl,
    enclosureType: item.enclosureType,
    enclosureLength: ENCLOSURE_LENGTH_BYTES,
    duration: item.durationSeconds,
    explicit: feed.explicit ? 1 : 0,
    episode: item.episode,
    season: item.season,
    image: feed.imageUrl,
    feedItunesId: null,
    feedImage: feed.imageUrl,
    feedId: feed.directoryId,
    feedUrl: feed.feedUrl,
    feedTitle: feed.title,
    feedLanguage: feed.language,
    podcastGuid: feed.podcastGuid,
  };
}

function normalizeUrl(value) {
  return value.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

function clampMax(raw, fallback, ceiling) {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return fallback;
  }
  return Math.min(parsed, ceiling);
}

function feedsResponse(feeds, extra = {}) {
  return {
    status: 'true',
    feeds: feeds.map(feedResource),
    count: feeds.length,
    description: DESCRIPTION,
    ...extra,
  };
}

function notFound(message) {
  return { status: 404, body: { status: 'false', description: message } };
}

function ok(body) {
  return { status: 200, body };
}

function matchesTerm(feed, term) {
  const needle = term.toLowerCase();
  return [feed.title, feed.author, feed.description].some((field) =>
    field.toLowerCase().includes(needle)
  );
}

function trending(manifest, query) {
  const lang = query.get('lang');
  const cat = query.get('cat');
  let feeds = [...manifest.feeds].sort((a, b) => newestPublish(b) - newestPublish(a));
  if (lang !== null && lang !== '') {
    const langs = lang.split(',').map((value) => value.trim().toLowerCase());
    feeds = feeds.filter((feed) => langs.includes(feed.language));
  }
  if (cat !== null && cat !== '') {
    const cats = cat.split(',').map((value) => value.trim().toLowerCase());
    feeds = feeds.filter((feed) => feed.categories.some((name) => cats.includes(name.toLowerCase())));
  }
  const max = clampMax(query.get('max'), 10, 1000);
  return ok(feedsResponse(feeds.slice(0, max), { max, since: null }));
}

function recentData(manifest, query) {
  const since = Number.parseInt(query.get('since') ?? '0', 10);
  const max = clampMax(query.get('max'), 5000, 5000);
  const feeds = manifest.feeds
    .filter((feed) => newestPublish(feed) > (Number.isInteger(since) ? since : 0))
    .sort((a, b) => newestPublish(a) - newestPublish(b))
    .slice(0, max);
  const last = feeds.at(-1);
  return ok({
    status: 'true',
    data: {
      position: feeds.length,
      feeds: feeds.map((feed) => ({
        feedId: feed.directoryId,
        feedUrl: feed.feedUrl,
        feedTitle: feed.title,
        lastUpdateTime: newestPublish(feed),
      })),
    },
    nextSince: last === undefined ? null : newestPublish(last),
    description: DESCRIPTION,
  });
}

function episodesByFeedId(manifest, query) {
  const ids = (query.get('id') ?? '')
    .split(',')
    .map((value) => Number.parseInt(value, 10))
    .filter(Number.isInteger);
  const newestOnly = query.has('newest');
  const max = clampMax(query.get('max'), 100, 1000);
  const items = [];
  for (const id of ids) {
    const feed = manifest.feeds.find((candidate) => candidate.directoryId === id);
    if (feed === undefined) {
      continue;
    }
    const selected = newestOnly ? feed.items.slice(0, 1) : feed.items;
    items.push(...selected.map((item) => episodeResource(feed, item)));
  }
  return ok({ status: 'true', items: items.slice(0, max), count: Math.min(items.length, max), description: DESCRIPTION });
}

function episodeByGuid(manifest, query) {
  const guid = query.get('guid') ?? '';
  const feedId = Number.parseInt(query.get('feedid') ?? '', 10);
  const podcastGuid = query.get('podcastguid');
  const feedUrl = query.get('feedurl');
  for (const feed of manifest.feeds) {
    if (Number.isInteger(feedId) && feed.directoryId !== feedId) continue;
    if (podcastGuid !== null && feed.podcastGuid !== podcastGuid) continue;
    if (feedUrl !== null && normalizeUrl(feed.feedUrl) !== normalizeUrl(feedUrl)) continue;
    const item = feed.items.find((candidate) => candidate.guid === guid);
    if (item !== undefined) {
      return ok({ status: 'true', query: { guid }, episode: episodeResource(feed, item), description: DESCRIPTION });
    }
  }
  return ok({ status: 'true', query: { guid }, description: 'Episode not found.' });
}

/**
 * Resolves one directory request. `pathname` is relative to the API base (for example
 * `/podcasts/byfeedid`). Returns the HTTP status and JSON body.
 */
export function handleDirectoryRequest(manifest, method, pathname, query, body) {
  const feeds = manifest.feeds;

  if (method === 'POST' && pathname === '/podcasts/batch/byguid') {
    const guids = Array.isArray(body) ? body.filter((value) => typeof value === 'string') : [];
    const found = feeds.filter((feed) => guids.includes(feed.podcastGuid));
    return ok({
      status: 'true',
      allFound: found.length === guids.length,
      found: found.length,
      feeds: found.map(feedResource),
      description: DESCRIPTION,
    });
  }

  if (method !== 'GET') {
    return { status: 405, body: { status: 'false', description: 'Method not allowed.' } };
  }

  switch (pathname) {
    case '/podcasts/byfeedid': {
      const id = Number.parseInt(query.get('id') ?? '', 10);
      const feed = feeds.find((candidate) => candidate.directoryId === id);
      if (feed === undefined) return notFound('Feed not found.');
      return ok({ status: 'true', query: { id: String(id) }, feed: feedResource(feed), description: DESCRIPTION });
    }
    case '/podcasts/byguid': {
      const guid = query.get('guid') ?? '';
      const feed = feeds.find((candidate) => candidate.podcastGuid === guid);
      if (feed === undefined) return notFound('Feed not found.');
      return ok({ status: 'true', query: { guid }, feed: feedResource(feed), description: DESCRIPTION });
    }
    case '/podcasts/byfeedurl': {
      const url = query.get('url') ?? '';
      const feed = feeds.find((candidate) => normalizeUrl(candidate.feedUrl) === normalizeUrl(url));
      if (feed === undefined) {
        return { status: 400, body: { status: 'false', description: 'Feed url not found.' } };
      }
      return ok({ status: 'true', query: { url }, feed: feedResource(feed), description: DESCRIPTION });
    }
    case '/podcasts/bymedium': {
      const medium = query.get('medium') ?? '';
      const max = clampMax(query.get('max'), 100, 1000);
      return ok(feedsResponse(feeds.filter((feed) => feed.medium === medium).slice(0, max)));
    }
    case '/podcasts/trending':
      return trending(manifest, query);
    case '/recent/data':
      return recentData(manifest, query);
    case '/episodes/byfeedid':
      return episodesByFeedId(manifest, query);
    case '/episodes/byguid':
      return episodeByGuid(manifest, query);
    case '/search/byterm':
    case '/search/music/byterm': {
      const term = query.get('q') ?? '';
      const max = clampMax(query.get('max'), 40, 1000);
      const music = pathname === '/search/music/byterm';
      const lightningOnly = query.get('val') === 'lightning';
      const matches = feeds
        .filter((feed) => (music ? feed.medium === 'music' : true))
        .filter((feed) => (lightningOnly ? feed.lightning !== null : true))
        .filter((feed) => term === '' || matchesTerm(feed, term))
        .slice(0, max);
      return ok(feedsResponse(matches, { query: term }));
    }
    default:
      return notFound(`org-dev-env does not serve ${pathname}.`);
  }
}
