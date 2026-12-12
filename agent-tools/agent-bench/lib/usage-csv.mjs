// Parses a Cursor usage CSV export and matches its rows to benchmark runs by time and model.

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

const COLUMNS = {
  date: [/^date$/i, /timestamp/i, /^time$/i, /date/i],
  model: [/^model$/i, /model/i],
  inputWithCacheWrite: [/input.*w\/\s*cache write/i],
  inputWithoutCacheWrite: [/input.*w\/o/i],
  cacheRead: [/cache read/i],
  output: [/output/i],
  total: [/total tokens/i, /^tokens$/i],
  cost: [/^cost$/i, /cost/i, /charged/i],
};

function findColumns(header) {
  const found = {};
  for (const [key, patterns] of Object.entries(COLUMNS)) {
    for (const pattern of patterns) {
      const index = header.findIndex((h, i) => pattern.test(h.trim()) && !Object.values(found).includes(i));
      if (index !== -1) {
        found[key] = index;
        break;
      }
    }
  }
  if (found.date === undefined || found.model === undefined) {
    throw new Error(`CSV header needs a date and a model column. Header: ${header.join(', ')}`);
  }
  return found;
}

const toNumber = (s) => {
  const n = Number(String(s ?? '').replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/** Rows as { time, model, tokens, costUsd }. Other columns, including any user column, are dropped. */
export function usageRows(text) {
  const [header, ...body] = parseCsv(text);
  const col = findColumns(header);
  return body
    .map((r) => {
      const input = toNumber(r[col.inputWithCacheWrite]) + toNumber(r[col.inputWithoutCacheWrite]);
      const parts = input + toNumber(r[col.cacheRead]) + toNumber(r[col.output]);
      return {
        time: Date.parse(r[col.date]),
        model: r[col.model] ?? '',
        tokens: col.total !== undefined ? toNumber(r[col.total]) : parts,
        costUsd: col.cost !== undefined ? toNumber(r[col.cost]) : 0,
      };
    })
    .filter((r) => Number.isFinite(r.time));
}

/** grok-4.7 -> grok, claude-opus-5-5 -> opus: enough to tell the two benchmark models apart. */
export const modelFamily = (id) => (/grok/i.test(id) ? 'grok' : /opus/i.test(id) ? 'opus' : String(id).toLowerCase());

/**
 * Assigns each CSV row to the run whose [start - before, end + after] window holds it and whose
 * model family matches. Rows inside the benchmark span that match no run are returned as stray.
 */
export function joinRuns(runs, rows, { beforeMs = 30_000, afterMs = 120_000 } = {}) {
  const timed = runs.filter((r) => r.startedAt && r.endedAt);
  const spanStart = Math.min(...timed.map((r) => Date.parse(r.startedAt))) - beforeMs;
  const spanEnd = Math.max(...timed.map((r) => Date.parse(r.endedAt))) + afterMs;
  const matched = new Map(timed.map((r) => [r.runId, { rows: 0, tokens: 0, costUsd: 0 }]));
  const stray = { rows: 0, tokens: 0, costUsd: 0 };
  for (const row of rows) {
    if (row.time < spanStart || row.time > spanEnd) continue;
    const run = timed.find(
      (r) =>
        row.time >= Date.parse(r.startedAt) - beforeMs &&
        row.time <= Date.parse(r.endedAt) + afterMs &&
        modelFamily(r.modelId ?? r.model) === modelFamily(row.model),
    );
    const bucket = run ? matched.get(run.runId) : stray;
    bucket.rows += 1;
    bucket.tokens += row.tokens;
    bucket.costUsd += row.costUsd;
  }
  return { matched, stray, spanStart: new Date(spanStart).toISOString(), spanEnd: new Date(spanEnd).toISOString() };
}
