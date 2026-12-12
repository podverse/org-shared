import { answerChecklist } from '../lib/checks.mjs';

const GOOD_ANSWER = `Podverse mints an AppAssertion JWT in apps/api/src/controllers/metaboost/mbrssV1AppAssertion.ts
(POST /api/v2/metaboost/mbrss-v1/mint-app-assertion) with metaboost-signing. The web client calls
it through packages/v4v-metaboost/src/mbrssV1PostBoost.ts and posts to the ingest URL. MetaBoost
verifies it in apps/api/src/middleware/requireAppAssertion.ts and lib/appAssertion/verifyAppAssertion.ts
before routes/mbrssV1.ts hands it to mbrssV1Controller.createBoostMessage.`;

export default {
  id: '04',
  slug: 'cross-repo-question',
  title: 'Cross-repo question (multi-root, read-only)',
  heavy: true,
  multiRoot: true,
  readOnly: true,
  repos: 'workspace',
  primary: 'org-shared',
  branch: 'chore/bench-read-only',
  prompt:
    'Answer without editing any files. When a listener sends a boost from the Podverse web app to ' +
    'a MetaBoost bucket, how does MetaBoost know the request really comes from the Podverse app? ' +
    'Walk through it end to end and name the source files on both sides: where the credential is ' +
    'minted, how the boost is sent, and where MetaBoost verifies it.',

  setup() {},

  check(ctx) {
    return answerChecklist(
      ctx.answer,
      [
        { name: 'Podverse mint controller', pattern: /mbrssV1AppAssertion/i },
        { name: 'mint endpoint or route file', pattern: /mint-app-assertion|routes\/metaboost\.ts/i },
        { name: 'metaboost-signing package', pattern: /metaboost-signing/i },
        { name: 'sender in v4v-metaboost or web', pattern: /mbrssV1PostBoost|mbrssV1RequestMetadata/i },
        { name: 'MetaBoost verification', pattern: /requireAppAssertion|verifyAppAssertion/i },
        { name: 'MetaBoost boost route or controller', pattern: /mbrssV1Controller|routes\/mbrssV1|standardEndpoint|createBoostMessage/i },
      ],
      5,
    );
  },

  selfTest: [
    { expect: false, apply: () => 'MetaBoost checks an API key header.' },
    { expect: true, apply: () => GOOD_ANSWER },
  ],
};
