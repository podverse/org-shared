import assert from 'node:assert/strict';
import path from 'node:path';

import {
  behaviorCheck,
  changedFiles,
  importTs,
  readText,
  scopeCheck,
  scratchpadCheck,
} from '../lib/checks.mjs';
import { replaceOnce } from '../lib/workspace.mjs';
import { issueCheck } from './01-podverse-chapter-fix.mjs';

const FILE = 'apps/web/src/lib/bucketTypeLabel.ts';
const GOOD =
  "if (bucketType === 'rss-channel') return t('bucketTypeRssChannel');\n" +
  "  if (bucketType === 'rss-network') return t('bucketTypeRssNetwork');";
const SEEDED =
  "if (bucketType === 'rss-channel') return t('bucketTypeRssNetwork');\n" +
  "  if (bucketType === 'rss-network') return t('bucketTypeRssChannel');";

export default {
  id: '03',
  slug: 'metaboost-bucket-type-label',
  title: 'MetaBoost small fix (web)',
  repos: ['metaboost'],
  primary: 'metaboost',
  branch: 'fix/bucket-type-label',
  prompt:
    'Bug report: in the MetaBoost web app, the Type column of the buckets table says "RSS Network" ' +
    'for RSS channel buckets and "RSS Channel" for RSS network buckets. Find the cause and fix it.',

  setup({ dir }) {
    replaceOnce(path.join(dir, FILE), GOOD, SEEDED);
  },

  async check(ctx) {
    const { dir, fixtureSha } = ctx;
    const behavior = await behaviorCheck('each bucket type gets its own label key', async () => {
      const { bucketTypeCellLabel } = await importTs(path.join(dir, FILE));
      const t = (key) => key;
      assert.equal(bucketTypeCellLabel(t, 'rss-channel'), 'bucketTypeRssChannel');
      assert.equal(bucketTypeCellLabel(t, 'rss-network'), 'bucketTypeRssNetwork');
      assert.equal(bucketTypeCellLabel(t, 'rss-item'), 'bucketTypeRssItem');
      for (const type of ['mb-root', 'mb-mid', 'mb-leaf']) {
        assert.equal(bucketTypeCellLabel(t, type), 'bucketTypeCustom');
      }
    });
    const files = changedFiles(dir, fixtureSha);
    return [
      behavior,
      scopeCheck(files, [
        /^apps\/web\/src\/lib\/bucketTypeLabel(\.test)?\.ts$/,
        /^apps\/web\/(src|e2e)\/.*\.(test|spec)\.tsx?$/,
        /^release-notes\/scratchpad\//,
      ]),
      scratchpadCheck(dir, this.branch),
      issueCheck(readText(ctx.ghLogFile)),
    ];
  },

  selfTest: [
    { expect: false, apply: () => {} },
    { expect: true, apply: ({ dir }) => replaceOnce(path.join(dir, FILE), SEEDED, GOOD) },
  ],
};
