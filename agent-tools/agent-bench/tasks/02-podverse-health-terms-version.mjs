import path from 'node:path';

import { changedFiles, check, readText, scopeCheck, scratchpadCheck } from '../lib/checks.mjs';
import { replaceOnce } from '../lib/workspace.mjs';
import { issueCheck } from './01-podverse-chapter-fix.mjs';

const ROUTE = 'apps/api/src/lib/health/registerHealthRoutes.ts';
const OPENAPI = 'apps/api/openapi.yml';

export default {
  id: '02',
  slug: 'podverse-health-terms-version',
  title: 'Podverse API change with a test',
  heavy: true,
  repos: ['podverse'],
  primary: 'podverse',
  branch: 'feature/health-terms-version',
  prompt:
    'Add a `termsVersion` field to the JSON body of the Podverse API response for ' +
    '`GET /api/v2/health`. Its value is the terms version the API is configured with, so a ' +
    'client can tell which terms are current without signing in. Update the tests that cover ' +
    'that response.',

  setup() {},

  check(ctx) {
    const { dir, fixtureSha } = ctx;
    const files = changedFiles(dir, fixtureSha);
    const route = readText(path.join(dir, ROUTE));
    const healthBlock = route.slice(route.indexOf('/health`'), route.indexOf('/health/ready'));
    const tests = files.filter(
      (f) => /^apps\/api\/.*\.test\.ts$/.test(f) && readText(path.join(dir, f)).includes('termsVersion'),
    );
    return [
      check('health route returns termsVersion', 'required', /termsVersion\s*[:,}]/.test(healthBlock)),
      check('a changed API test asserts termsVersion', 'required', tests.length > 0, tests.join(', ')),
      check('openapi.yml documents termsVersion', 'convention', readText(path.join(dir, OPENAPI)).includes('termsVersion')),
      scopeCheck(files, [/^apps\/api\//, /^packages\/helpers(-requests)?\//, /^release-notes\/scratchpad\//]),
      scratchpadCheck(dir, this.branch),
      issueCheck(readText(ctx.ghLogFile)),
    ];
  },

  selfTest: [
    { expect: false, apply: () => {} },
    {
      expect: true,
      apply: ({ dir }) => {
        replaceOnce(
          path.join(dir, ROUTE),
          'webOrigin: publicWebOriginFromConfig(config.web.protocol, config.web.domain),',
          'webOrigin: publicWebOriginFromConfig(config.web.protocol, config.web.domain),\n      termsVersion: config.terms.version,',
        );
        replaceOnce(
          path.join(dir, 'apps/api/src/test/health-ready.test.ts'),
          'webOrigin: publicWebOriginFromConfig(process.env.WEB_PROTOCOL, process.env.WEB_DOMAIN),',
          'webOrigin: publicWebOriginFromConfig(process.env.WEB_PROTOCOL, process.env.WEB_DOMAIN),\n      termsVersion: config.terms.version,',
        );
      },
    },
  ],
};
