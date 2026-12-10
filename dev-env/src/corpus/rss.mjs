import { ENCLOSURE_LENGTH_BYTES } from './media.mjs';

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function rfc822(iso) {
  return new Date(iso).toUTCString();
}

function durationHms(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
}

function categoryXml(categories) {
  const [parent, sub] = categories;
  if (sub === undefined) {
    return `    <itunes:category text="${escapeXml(parent)}"/>`;
  }
  return [
    `    <itunes:category text="${escapeXml(parent)}">`,
    `      <itunes:category text="${escapeXml(sub)}"/>`,
    '    </itunes:category>',
  ].join('\n');
}

function valueXml(lightning, indent) {
  if (lightning === null) {
    return [];
  }
  const lines = [`${indent}<podcast:value type="lightning" method="keysend" suggested="0.00000005000">`];
  for (const recipient of lightning.recipients) {
    lines.push(
      `${indent}  <podcast:valueRecipient name="${escapeXml(recipient.name)}" type="${recipient.type}" address="${recipient.address}" split="${recipient.split}"/>`
    );
  }
  lines.push(`${indent}</podcast:value>`);
  return lines;
}

function personXml(person, indent) {
  return (
    `${indent}<podcast:person role="${escapeXml(person.role)}" group="${escapeXml(person.group)}" ` +
    `img="${escapeXml(person.img)}" href="${escapeXml(person.href)}">${escapeXml(person.name)}</podcast:person>`
  );
}

function remoteItemXml(remoteItem, indent) {
  const title =
    remoteItem.title === undefined ? '' : ` title="${escapeXml(remoteItem.title)}"`;
  return (
    `${indent}<podcast:remoteItem feedGuid="${escapeXml(remoteItem.feedGuid)}" ` +
    `feedUrl="${escapeXml(remoteItem.feedUrl)}" medium="${escapeXml(remoteItem.medium)}"${title}/>`
  );
}

function itemXml(feed, item) {
  const lines = [
    '    <item>',
    `      <title>${escapeXml(item.title)}</title>`,
    `      <guid isPermaLink="false">${escapeXml(item.guid)}</guid>`,
    `      <pubDate>${rfc822(item.pubDate)}</pubDate>`,
    `      <description>${escapeXml(item.description)}</description>`,
    `      <enclosure url="${escapeXml(item.enclosureUrl)}" length="${ENCLOSURE_LENGTH_BYTES}" type="${item.enclosureType}"/>`,
    `      <itunes:duration>${durationHms(item.durationSeconds)}</itunes:duration>`,
    `      <itunes:explicit>${feed.explicit ? 'true' : 'false'}</itunes:explicit>`,
  ];
  if (item.season !== null) {
    lines.push(`      <podcast:season>${item.season}</podcast:season>`);
  }
  if (item.episode !== null) {
    lines.push(`      <podcast:episode>${item.episode}</podcast:episode>`);
  }
  if (item.track !== null) {
    lines.push(`      <podcast:episode>${item.track}</podcast:episode>`);
  }
  for (const person of item.people ?? []) {
    lines.push(personXml(person, '      '));
  }
  lines.push('    </item>');
  return lines.join('\n');
}

function liveItemXml(liveItem) {
  return [
    `    <podcast:liveItem status="${liveItem.status}" start="${liveItem.start}" end="${liveItem.end}">`,
    `      <title>${escapeXml(liveItem.title)}</title>`,
    `      <guid isPermaLink="false">${escapeXml(liveItem.guid)}</guid>`,
    `      <enclosure url="${escapeXml(liveItem.enclosureUrl)}" length="${ENCLOSURE_LENGTH_BYTES}" type="${liveItem.enclosureType}"/>`,
    '    </podcast:liveItem>',
  ].join('\n');
}

/** RSS 2.0 with the iTunes and Podcasting 2.0 namespaces for one manifest feed. */
export function buildFeedXml(feed) {
  const channel = [
    `    <title>${escapeXml(feed.title)}</title>`,
    `    <link>${escapeXml(feed.siteUrl)}</link>`,
    `    <description>${escapeXml(feed.description)}</description>`,
    `    <language>${feed.language}</language>`,
    `    <itunes:author>${escapeXml(feed.author)}</itunes:author>`,
    `    <itunes:image href="${escapeXml(feed.imageUrl)}"/>`,
    `    <itunes:explicit>${feed.explicit ? 'true' : 'false'}</itunes:explicit>`,
    categoryXml(feed.categories),
    '    <image>',
    `      <url>${escapeXml(feed.imageUrl)}</url>`,
    `      <title>${escapeXml(feed.title)}</title>`,
    `      <link>${escapeXml(feed.siteUrl)}</link>`,
    '    </image>',
    `    <podcast:guid>${feed.podcastGuid}</podcast:guid>`,
    `    <podcast:medium>${feed.medium}</podcast:medium>`,
    '    <podcast:locked>no</podcast:locked>',
  ];
  for (const person of feed.people ?? []) {
    channel.push(personXml(person, '    '));
  }
  if (feed.publisher !== null && feed.publisher !== undefined) {
    channel.push(
      '    <podcast:publisher>',
      remoteItemXml(feed.publisher, '      '),
      '    </podcast:publisher>'
    );
  }
  for (const remoteItem of feed.remoteItems ?? []) {
    channel.push(remoteItemXml(remoteItem, '    '));
  }
  if ((feed.podroll ?? []).length > 0) {
    channel.push('    <podcast:podroll>');
    for (const remoteItem of feed.podroll) {
      channel.push(remoteItemXml(remoteItem, '      '));
    }
    channel.push('    </podcast:podroll>');
  }
  if (feed.metaboost !== null) {
    channel.push(
      `    <podcast:metaBoost standard="mbrss-v1">${escapeXml(feed.metaboost.boostUrl)}</podcast:metaBoost>`
    );
  }
  channel.push(...valueXml(feed.lightning, '    '));
  for (const liveItem of feed.liveItems) {
    channel.push(liveItemXml(liveItem));
  }
  for (const item of feed.items) {
    channel.push(itemXml(feed, item));
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:podcast="https://podcastindex.org/namespace/1.0">',
    '  <channel>',
    ...channel,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}
