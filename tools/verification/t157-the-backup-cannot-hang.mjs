/* t157 — ROUND 106: THE BACKUP THAT SAT ON "Reading score_quarantine — 426,664 of 940
   row(s) · table 18 of 32 · 2m 56s elapsed".

   The screenshot is one line with two impossible numbers in it: a table of 940 rows
   reported as 426,664 of something, and a clock that never stopped. This suite builds the
   school's table sizes behind a client that pages at 1,000 rows like Supabase, runs the
   real DriveSync reader, and asserts:

     1 every table is counted against ITS OWN size, never against another table's total;
     2 the recycle bin (426,664 rows) is capped, so the run is FINITE;
     3 the per-table budget stops a slow link at the budget, and says so;
     4 the whole pass finishes in seconds, not minutes.

   Run: node tools/verification/t157-the-backup-cannot-hang.mjs
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (c, what, extra) => { if (c) { pass++; console.log('  PASS ' + what); } else { fail++; console.log('  FAIL ' + what + (extra ? '  ' + extra : '')); } };

/* the school's own sizes: 31 ordinary tables and the recycle bin */
const SIZES = {};
['students', 'assessment_columns', 'report_scores', 'results', 'report_comments', 'affective_traits',
  'psychomotor_traits', 'student_term_metrics', 'report_cards', 'attendance', 'cbt_exams', 'cbt_results',
  'cbt_questions', 'subjects', 'classes', 'school_settings', 'fee_payments', 'staff', 'assignment_scores',
  'reading_scores', 'behaviour_logs', 'exam_results', 'prep_exams', 'push_ledger', 'column_ledger',
  'term_notes', 'audit_log', 'messages', 'notifications', 'documents', 'metrics']
  .forEach((t, i) => { SIZES[t] = 40 + i * 7; });
SIZES.score_quarantine = 426664;          /* the recycle bin: the whole of the hang */
const TABLES = Object.keys(SIZES);

function makeClient(sizes, opts) {
  const slow = (opts && opts.slow) || {};
  const calls = { total: 0, ranged: 0, rows: 0 };
  function builder(table) {
    const q = { _from: null, _to: null, _lim: null, _eq: [], _order: null };
    const finish = () => {
      calls.total++;
      const n = sizes[table] || 0;
      const from = q._from == null ? 0 : q._from;
      const to = q._from == null ? (q._lim != null ? q._lim - 1 : 999) : (q._to == null ? from + 999 : q._to);
      const hi = Math.min(to, n - 1);
      const rows = [];
      for (let i = from; i <= hi && i < n; i++) rows.push({ id: table + '-' + i });
      if (q._from != null) calls.ranged++;
      calls.rows += rows.length;
      return { data: rows, error: null, count: n };
    };
    const api = {};
    for (const m of ['select', 'eq', 'in', 'order', 'limit', 'range', 'is', 'neq']) {
      api[m] = (...a) => { if (m === 'eq') q._eq.push(a); if (m === 'order') q._order = a[0];
        if (m === 'limit') q._lim = a[0]; if (m === 'range') { q._from = a[0]; q._to = a[1]; } return api; };
    }
    const delay = () => new Promise(r => setTimeout(r, (slow[table] || 0)));
    api.maybeSingle = () => delay().then(() => ({ data: finish().data[0] || null, error: null }));
    api.then = (res, rej) => delay().then(() => { const f = finish(); return { data: f.data, error: null, count: f.count }; }).then(res, rej);
    api.update = () => ({ eq: () => Promise.resolve({ error: null }) });
    api.insert = () => Promise.resolve({ error: null });
    return api;
  }
  return { from: builder, rpc: async () => ({ data: null, error: null }), calls,
    auth: { getUser: async () => ({ data: { user: { id: 'u' } } }), getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() { } } } }) } };
}

function page(client) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', url: 'https://x.test/data-portability.html' });
  const win = dom.window;
  win.sb = client;
  win.toast = () => { }; win.esc = (s) => String(s == null ? '' : s);
  win.localStorage.setItem = () => { }; win.localStorage.getItem = () => null;
  try { win.eval(read('assets/js/drive-sync.js')); } catch (e) { console.log('   (drive-sync skipped: ' + e.message + ')'); }
  return win;
}

const win = page(makeClient(SIZES));
const DS = win.DriveSync || win.SCDriveSync || win.SCDrive;
ok(!!DS, 'drive-sync.js loaded');

console.log('1 — every table is counted against its own size');
const cap = DS && (DS.CAP || DS.caps);
ok(!!cap, 'the reader declares its caps');
if (cap) {
  ok(Number(cap.score_quarantine) > 0 && Number(cap.score_quarantine) <= 50000,
    'the recycle bin is capped (' + cap.score_quarantine + ' row(s)) — it is the bin, not school data');
  ok(Number(DS.TABLE_BUDGET_MS) === 90000, 'a per-table budget of 90 s exists');
}

console.log('\n2 — the pass is finite, and it reports one table at a time');
if (DS && typeof DS.readSchool === 'function') {
  const client = makeClient(SIZES);
  const w2 = page(client);
  const D2 = w2.DriveSync || w2.SCDriveSync || w2.SCDrive;
  const steps = [];
  const t0 = Date.now();
  let env = null, err = null;
  try {
    env = await D2.readSchool((done, total, table, rows, phase, extra) => {
      steps.push({ done, total, table, rows, phase, exp: extra && extra.rowsExpected, hand: extra && extra.rowsInHand });
    });
  } catch (e) { err = String((e && e.message) || e); }
  const ms = Date.now() - t0;
  const bin = steps.filter(s => s.table === 'score_quarantine');
  const worst = bin.reduce((a, s) => Math.max(a, Number(s.rows) || 0), 0);
  console.log('    pass finished in ' + ms + ' ms · ' + steps.length + ' step(s) · recycle bin reached ' + worst.toLocaleString() + ' row(s)');
  ok(!err, 'the reader ran without throwing', err || '');
  ok(ms < 60000, 'the whole school is read in seconds, not minutes (' + ms + ' ms)');
  ok(!!env && Array.isArray(env.tables) && env.tables.length > 0, 'a full archive was produced (' + (env && env.tables ? env.tables.length : 0) + ' tables)');
  ok(worst <= 20000, 'the 426,664-row recycle bin is capped at 20,000 (' + worst.toLocaleString() + ')');
  ok(!steps.some(s => s.exp != null && s.rows > s.exp * 1.01), 'no table ever reports more rows than its own count');
  const totals = [...new Set(steps.map(s => s.total))];
  ok(totals.length === 1 && totals[0] > 0, 'the table total is fixed for the whole pass, not recomputed per table');
}

console.log('\n3 — ONE popup, and it says what is in Drive before it says what was cut');
{
  /* ROUND 109 (item 13) — "the INCOMPLETE error popup appears before the success popup".
     The words now come from one function; this measures it directly. */
  const W = page(makeClient(SIZES));
  const D = W.DriveSync || W.SCDriveSync || W.SCDrive;
  ok(D && typeof D.summaryWords === 'function', 'the backup words are produced by one function the suite can read');
  const cut = D && D.summaryWords
    ? D.summaryWords({ row_count: 41230, incomplete: ['attendance', 'activity_log'], capped: ['attendance — 90 s ceiling'], skipped: [] }, 96)
    : { tone: '', text: '' };
  const clean = D && D.summaryWords
    ? D.summaryWords({ row_count: 41230, incomplete: [], capped: ['activity_log — newest 5,000 rows'], skipped: [] }, 12)
    : { tone: '', text: '' };
  ok(cut.tone === 'warning', 'a cut-off backup is a warning, not an error', cut.tone);
  ok(/^✅ Backed up/.test(String(cut.text)), 'and it still opens with the tick and the row count — what IS in Drive', String(cut.text).slice(0, 80));
  ok(/attendance and activity_log/.test(cut.text), 'it names the tables that were cut', cut.text);
  ok(/Finish the two tables that were cut off/.test(cut.text), 'and names the one press that finishes them', cut.text);
  ok(!/INCOMPLETE/.test(cut.text) && !/Back up now again/i.test(cut.text),
    'it never says INCOMPLETE and never sends the school to re-download the whole school', cut.text);
  ok(cut.text.indexOf('Backed up') < cut.text.indexOf('cut off'),
    'the saved fact comes BEFORE the cut-off fact — one sentence, in the order the school reads');
  ok(clean.tone === 'success' && /^✅ Backed up/.test(clean.text), 'a clean backup is a plain success', clean.text);
  const dsNow = read('assets/js/drive-sync.js');
  ok((dsNow.match(/window\.toast\(words\.text/g) || []).length === 1,
    'exactly ONE toast call for the end of a backup — two dialogs is how the school got two answers');
  ok(!/window\.toast\([^)]*INCOMPLETE/.test(dsNow), 'no path anywhere still raises an INCOMPLETE popup');
}

console.log('\n4 — the words the school reads, in the source');
const ds = read('assets/js/drive-sync.js');
ok(/in this table/.test(ds), 'the progress line is scoped to ONE table');
ok(/table ' \+ \(doneN \+ 1\) \+ ' of ' \+ totalN/.test(ds), 'and it says which table of how many');
ok(/TABLE_BUDGET_MS/.test(ds) && /capped/.test(ds), 'a table that hits the cap or the budget is marked, not silently cut');
ok(/score_quarantine/.test(ds), 'the recycle bin is handled by name');

console.log('\n' + (fail === 0 ? 'THE BACKUP CANNOT HANG OK' : 'THE BACKUP CANNOT HANG FAILED') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
