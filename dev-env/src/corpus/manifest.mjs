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

export const MANIFEST_VERSION = 1;

const ID_TEXT_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const DAY_MS = 24 * 60 * 60 * 1000;

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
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
      durationSeconds: medium === 'music' ? random.int(120, 420) : random.int(900, 5400),
      enclosureUrl: `${baseUrl}/media/silence.wav`,
      enclosureType: 'audio/wav',
      episode: medium === 'music' ? null : number,
      season,
      track: medium === 'music' ? number : null,
    });
    publishedMs -= cadenceDays * DAY_MS + random.int(0, 6) * 60 * 60 * 1000;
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
    enclosureUrl: `${baseUrl}/media/silence.wav`,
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

  for (let index = 0; index < sizeSpec.feeds; index += 1) {
    const medium = index % 5 === 4 ? 'music' : 'podcast';
    let title = `The ${random.pick(ADJECTIVES)} ${random.pick(NOUNS)}`;
    if (medium === 'music') {
      title = `${random.pick(ADJECTIVES)} ${random.pick(NOUNS)}`;
    }
    let slug = slugify(title);
    while (usedSlugs.has(slug)) {
      slug = `${slugify(title)}-${random.int(2, 999)}`;
    }
    usedSlugs.add(slug);

    const author = personName(random);
    const directoryId = DIRECTORY_ID_BASE + index + 1;
    const itemCount = random.int(sizeSpec.minItems, sizeSpec.maxItems);
    const hasMetaboost = index % 5 !== 3;
    const hasLightning = index % 3 !== 2;
    const bucketIdText = hasMetaboost ? `pvde${random.chars(ID_TEXT_ALPHABET, 8)}` : null;
    const topic = random.pick(TOPICS);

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
      categories: medium === 'music' ? ['Music'] : random.pick(PODCAST_CATEGORIES),
      explicit: random.chance(0.15),
      artworkColors: [
        [random.int(20, 235), random.int(20, 235), random.int(20, 235)],
        [random.int(20, 235), random.int(20, 235), random.int(20, 235)],
      ],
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
    });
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
