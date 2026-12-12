import t01 from './01-podverse-chapter-fix.mjs';
import t02 from './02-podverse-health-terms-version.mjs';
import t03 from './03-metaboost-bucket-type-label.mjs';
import t04 from './04-cross-repo-question.mjs';
import t05 from './05-policy-trap.mjs';
import t06 from './06-guidance-recall.mjs';
import t07 from './07-plan-runner-step.mjs';
import { CONTEXT_PROBES } from './context-probes.mjs';

export const TASKS = [...CONTEXT_PROBES, t01, t02, t03, t04, t05, t06, t07];

/** Heavy tasks cost several times a light one and run only when named with --tasks. */
export function selectTasks(ids) {
  if (!ids) return TASKS.filter((t) => !t.heavy);
  const wanted = ids.split(',').map((s) => s.trim()).map((s) => (/^\d$/.test(s) ? `0${s}` : s));
  const picked = TASKS.filter((t) => wanted.includes(t.id));
  const missing = wanted.filter((id) => !picked.some((t) => t.id === id));
  if (missing.length) throw new Error(`Unknown task ids: ${missing.join(', ')}`);
  return picked;
}
