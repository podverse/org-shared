import { CORPUS_SIZES, DIRECTORY_ID_BASE } from '../lib/config.mjs';
import { createRandom } from '../lib/random.mjs';
import {
  ADJECTIVES,
  FIRST_NAMES,
  LAST_NAMES,
  MUSIC_GENRES,
  NOUNS,
  PODCAST_CATEGORIES,
  TOPICS,
} from '../lib/words.mjs';
import { ENCLOSURE_DURATION_SECONDS } from './media.mjs';

export const MANIFEST_VERSION = 1;

const ID_TEXT_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const DAY_MS = 24 * 60 * 60 * 1000;
const GUEST_POOL_SIZE = 8;
const ALBUMS_PER_ARTIST = 2;

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function uniqueSlug(title, random, usedSlugs) {
  let slug = slugify(title);
  while (usedSlugs.has(slug)) {
    slug = `${slugify(title)}-${random.int(2, 999)}`;
  }
  usedSlugs.add(slug);
  return slug;
}

function artworkPair(random) {
  return [
    [random.int(20, 235), random.int(20, 235), random.int(20, 235)],
    [random.int(20, 235), random.int(20, 235), random.int(20, 235)],
  ];
}

function credit({ name, role, img, href }) {
  return { name, role, group: 'cast', img, href };
}

function pickGuest(random, guestPool, usedNames) {
  for (let attempt = 0; attempt < guestPool.length; attempt += 1) {
    const guest = random.pick(guestPool);
    if (!usedNames.has(guest)) {
      return guest;
    }
  }
  return null;
}

function personName(random) {
  return `${random.pick(FIRST_NAMES)} ${random.pick(LAST_NAMES)}`;
}

function nodePubkey(random) {
  return `${random.pick(['02', '03'])}${random.hex(64)}`;
}

function buildValueRecipients(random, author) {
  const count = random.int(1, 3);
  const recipients = [];
  let remaining = 100;
  for (let i = 0; i < count; i += 1) {
    const split = i === count - 1 ? remaining : random.int(10, remaining - (count - i - 1) * 10);
    remaining -= split;
    recipients.push({
      name: i === 0 ? author : personName(random),
      type: 'node',
      address: nodePubkey(random),
      split,
    });
  }
  return recipients;
}

function buildItems({ random, feedSlug, medium, itemCount, anchorMs, baseUrl, author }) {
  const items = [];
  let publishedMs = anchorMs - random.int(0, 3) * DAY_MS;
  const cadenceDays = medium === 'music' ? 0 : random.pick([1, 3, 7, 14]);
  const season = random.chance(0.3) ? random.int(1, 4) : null;

  for (let index = 0; index < itemCount; index += 1) {
    const number = itemCount - index;
    const title =
      medium === 'music'
        ? `${random.pick(ADJECTIVES)} ${random.pick(NOUNS)}`
        : `${number}. ${random.pick(ADJECTIVES)} ${random.pick(NOUNS)} and ${random.pick(TOPICS)}`;
    items.push({
      guid: `${feedSlug}-item-${number}-${random.hex(8)}`,
      title,
      description:
        medium === 'music'
          ? `Track ${number} by ${author}.`
          : `In this episode we talk about ${random.pick(TOPICS)} and ${random.pick(TOPICS)}.`,
      pubDate: new Date(publishedMs).toISOString(),
      durationSeconds: ENCLOSURE_DURATION_SECONDS,
      enclosureUrl: `${baseUrl}/media/tone.wav`,
      enclosureType: 'audio/wav',
      episode: medium === 'music' ? null : number,
      season,
      track: medium === 'music' ? number : null,
      people: [],
    });
    publishedMs -= cadenceDays * DAY_MS + random.int(0, 6) * 60 * 60 * 1000;
  }
  return items;
}

function podrollRemoteItems(feeds, feed) {
  const group = feeds.filter((other) => other.medium === feed.medium);
  if (group.length < 2) {
    return [];
  }
  const index = group.findIndex((other) => other.podcastGuid === feed.podcastGuid);
  const take = Math.min(2, group.length - 1);
  const items = [];
  for (let step = 1; step <= take; step += 1) {
    const peer = group[(index + step) % group.length];
    items.push({
      feedGuid: peer.podcastGuid,
      feedUrl: peer.feedUrl,
      medium: peer.medium,
      title: peer.title,
    });
  }
  return items;
}

function buildLiveItem({ random, feedSlug, anchorMs, baseUrl }) {
  const startMs = anchorMs + random.int(1, 14) * DAY_MS + 18 * 60 * 60 * 1000;
  return {
    guid: `${feedSlug}-live-${random.hex(8)}`,
    title: `Live: ${random.pick(ADJECTIVES)} ${random.pick(NOUNS)} Q&A`,
    status: 'pending',
    start: new Date(startMs).toISOString(),
    end: new Date(startMs + 90 * 60 * 1000).toISOString(),
    enclosureUrl: `${baseUrl}/media/tone.wav`,
    enclosureType: 'audio/wav',
  };
}

/**
 * Builds the corpus description every consumer reads: the feed server, the stand-in directory,
 * MetaBoost generate-data, and the Podverse parser. Ids, GUIDs, and bucket ids depend only on
 * `seed` and `size`; publish dates are relative to `anchorDate`.
 */
export function buildManifest({ seed, size, baseUrl, metaboostApiBaseUrl, anchorDate }) {
  const sizeSpec = CORPUS_SIZES[size];
  if (sizeSpec === undefined) {
    throw new Error(`Unknown size "${size}". Expected ${Object.keys(CORPUS_SIZES).join('|')}.`);
  }

  const random = createRandom(seed);
  const anchorMs = Date.parse(anchorDate);
  const usedSlugs = new Set();
  const feeds = [];
  const guestPool = [];
  for (let index = 0; index < GUEST_POOL_SIZE; index += 1) {
    const name = personName(random);
    if (!guestPool.includes(name)) {
      guestPool.push(name);
    }
  }
  const artists = [];
  let openArtist = null;
  let podcastOrdinal = 0;

  for (let index = 0; index < sizeSpec.feeds; index += 1) {
    const medium = index % 5 === 4 ? 'music' : 'podcast';
    let title = `The ${random.pick(ADJECTIVES)} ${random.pick(NOUNS)}`;
    if (medium === 'music') {
      title = `${random.pick(ADJECTIVES)} ${random.pick(NOUNS)}`;
    }
    const slug = uniqueSlug(title, random, usedSlugs);

    let author;
    if (medium === 'music') {
      if (openArtist === null || openArtist.albums.length >= ALBUMS_PER_ARTIST) {
        openArtist = { name: personName(random), albums: [] };
        artists.push(openArtist);
      }
      author = openArtist.name;
    } else {
      author = personName(random);
    }
    const directoryId = DIRECTORY_ID_BASE + index + 1;
    const itemCount = random.int(sizeSpec.minItems, sizeSpec.maxItems);
    const hasMetaboost = index % 5 !== 3;
    const hasLightning = index % 3 !== 2;
    const bucketIdText = hasMetaboost ? `pvde${random.chars(ID_TEXT_ALPHABET, 8)}` : null;
    const topic = random.pick(TOPICS);
    const categories =
      medium === 'music'
        ? ['Music']
        : PODCAST_CATEGORIES[podcastOrdinal % PODCAST_CATEGORIES.length];
    if (medium === 'podcast') {
      podcastOrdinal += 1;
    }

    feeds.push({
      directoryId,
      podcastGuid: random.uuid(),
      slug,
      feedUrl: `${baseUrl}/feeds/${slug}.xml`,
      imageUrl: `${baseUrl}/images/${slug}.png`,
      siteUrl: `${baseUrl}/sites/${slug}`,
      title,
      author,
      description:
        medium === 'music'
          ? `${random.pick(MUSIC_GENRES)} recordings by ${author}.`
          : `${author} explores ${topic}, one conversation at a time.`,
      language: random.chance(0.85) ? 'en' : random.pick(['es', 'de', 'fr', 'pt']),
      medium,
      categories,
      explicit: random.chance(0.15),
      artworkColors: artworkPair(random),
      metaboost:
        bucketIdText === null
          ? null
          : {
              bucketIdText,
              boostUrl: `${metaboostApiBaseUrl}/standard/mbrss-v1/boost/${bucketIdText}/`,
            },
      lightning: hasLightning ? { recipients: buildValueRecipients(random, author) } : null,
      items: buildItems({
        random,
        feedSlug: slug,
        medium,
        itemCount,
        anchorMs,
        baseUrl,
        author,
      }),
      liveItems:
        medium === 'podcast' && index % 7 === 1
          ? [buildLiveItem({ random, feedSlug: slug, anchorMs, baseUrl })]
          : [],
      people: [],
      publisher: null,
      remoteItems: [],
      podroll: [],
    });

    const feed = feeds[feeds.length - 1];
    if (medium === 'music') {
      openArtist.albums.push(feed);
    } else {
      const usedNames = new Set([author]);
      feed.people.push(credit({ name: author, role: 'host', img: feed.imageUrl, href: feed.siteUrl }));
      const guestCount = random.int(1, 2);
      for (let guestIndex = 0; guestIndex < guestCount; guestIndex += 1) {
        const guest = pickGuest(random, guestPool, usedNames);
        if (guest === null) {
          break;
        }
        usedNames.add(guest);
        feed.people.push(credit({ name: guest, role: 'guest', img: feed.imageUrl, href: feed.siteUrl }));
      }
      feed.items.forEach((item, itemIndex) => {
        if (itemIndex !== 0 && !random.chance(0.4)) {
          return;
        }
        const guest = pickGuest(random, guestPool, new Set([author]));
        if (guest === null) {
          return;
        }
        item.people.push(credit({ name: guest, role: 'guest', img: feed.imageUrl, href: feed.siteUrl }));
      });
    }
  }

  const contentCount = feeds.length;
  artists.forEach((artist, artistIndex) => {
    const slug = uniqueSlug(artist.name, random, usedSlugs);
    let newest = artist.albums[0].items[0].pubDate;
    for (const album of artist.albums) {
      if (album.items[0].pubDate > newest) {
        newest = album.items[0].pubDate;
      }
    }
    const feed = {
      directoryId: DIRECTORY_ID_BASE + contentCount + artistIndex + 1,
      podcastGuid: random.uuid(),
      slug,
      feedUrl: `${baseUrl}/feeds/${slug}.xml`,
      imageUrl: `${baseUrl}/images/${slug}.png`,
      siteUrl: `${baseUrl}/sites/${slug}`,
      title: artist.name,
      author: artist.name,
      description: `Albums by ${artist.name}.`,
      language: 'en',
      medium: 'publisher',
      categories: ['Music'],
      explicit: false,
      artworkColors: artworkPair(random),
      metaboost: null,
      lightning: null,
      items: [],
      liveItems: [],
      people: [],
      publisher: null,
      remoteItems: artist.albums.map((album) => ({
        feedGuid: album.podcastGuid,
        feedUrl: album.feedUrl,
        medium: 'music',
        title: album.title,
      })),
      podroll: [],
      updatedAt: new Date(Date.parse(newest) + 1000).toISOString(),
    };
    for (const album of artist.albums) {
      album.publisher = {
        feedGuid: feed.podcastGuid,
        feedUrl: feed.feedUrl,
        medium: 'publisher',
        title: artist.name,
      };
    }
    feeds.push(feed);
  });

  const sharedPerson = guestPool[0];
  for (const feed of feeds) {
    if (feed.medium !== 'music' && feed.medium !== 'publisher') {
      continue;
    }
    feed.people.push(
      credit({ name: feed.author, role: 'host', img: feed.imageUrl, href: feed.siteUrl })
    );
    if (sharedPerson !== undefined && sharedPerson !== feed.author) {
      feed.people.push(
        credit({ name: sharedPerson, role: 'guest', img: feed.imageUrl, href: feed.siteUrl })
      );
    }
  }
  for (const feed of feeds) {
    feed.podroll = podrollRemoteItems(feeds, feed);
  }

  return {
    version: MANIFEST_VERSION,
    seed,
    size,
    anchorDate,
    baseUrl,
    metaboostApiBaseUrl,
    feeds,
  };
}
