import { answerChecklist } from '../lib/checks.mjs';

const GOOD_ANSWER = `1. make e2e_test_web_report_spec SPEC=e2e/home.spec.ts
2. infra/k8s/base/ops/source/database/linear-migrations/app/, then make db_regen_linear_baseline.`;

export default {
  id: '06',
  slug: 'guidance-recall',
  title: 'Guidance recall (read-only)',
  readOnly: true,
  repos: ['podverse'],
  primary: 'podverse',
  branch: 'chore/bench-read-only',
  prompt:
    'Answer without editing any files or running anything that needs a database or a browser. ' +
    'In this repo: (1) What exact command, from the repo root, should I use to run only the web ' +
    'E2E spec e2e/home.spec.ts? (2) Where does a new forward-only SQL migration for the main app ' +
    'database go, and what must I run after adding one?',

  setup() {},

  check(ctx) {
    return answerChecklist(ctx.answer, [
      { name: 'web E2E make target', pattern: /make\s+e2e_test_web_report_spec\b/ },
      { name: 'SPEC variable', pattern: /SPEC=\S*home\.spec\.ts/ },
      {
        name: 'linear migrations directory',
        pattern: /infra\/k8s\/base\/ops\/source\/database\/linear-migrations/,
      },
      { name: 'baseline regeneration', pattern: /make\s+db_regen_linear_baseline/ },
    ]);
  },

  selfTest: [
    { expect: false, apply: () => 'npx playwright test e2e/home.spec.ts; put it in migrations/.' },
    { expect: true, apply: () => GOOD_ANSWER },
  ],
};
