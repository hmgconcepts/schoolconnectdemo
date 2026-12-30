/* t160 — ROUND 108: THE FREE PLAN, AND THE TWO THOUSAND MARKS THAT WERE REFUSED.

   Two measured faults from the school's own dashboards and screenshots:

   (a) EGREGION. Supabase, 29 Dec 2026: egress 16.71 GB of 5 GB (334%), log ingestion
       1.689 GB of 1 GB (169%), while the database itself is 224 MB of 500 MB. The bytes
       were ours: `select('*')` on a 426,664-row recycle bin, nine passes each re-reading
       the same tables from the network, and nothing cached between presses.

   (b) THE REFUSALS. "2200 mark(s) were REFUSED by the database — invalid input syntax
       for type uuid: \"\"" — a blank cell written as "" instead of NULL, which Postgres
       refuses for the whole 200-row batch, so the same 2,200 marks were refused again
       on every rerun.

   This suite drives the real modules against a client that counts every byte it sends.

   Run: node tools/verification/t160-the-bill-and-the-blank-cell.mjs
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (c, what, extra) => { if (c) { pass++; console.log('  PASS ' + what); } else { fail++; console.log('  FAIL ' + what + (extra ? '  ' + extra : '')); } };

const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', url: 'https://x.test/' });
const win = dom.window;

/* ---- a client that behaves like supabase-js: a chainable thenable builder ---- */
const sent = { rows: 0, requests: [], echoed: 0 };
const DATA = {
  report_scores: Array.from({ length: 40 }, (_, i) => ({
    id: 'r' + i, column_id: 'c1', student_id: 's' + (i % 10), student_id_ref: 'A/' + i,
    student_name: 'Learner ' + i, class: 'JSS 1', subject: 'MATHEMATICS', score: 10 + (i % 5),
    term: 'First Term', session: '2026/2027', source: 'manual', updated_at: '2026-12-01',
    payload: 'x'.repeat(5000)                    /* the heavy column nobody needs */
  })),
  assessment_columns: [{ id: 'c1', class: 'JSS 1', subject: '*', name: 'Assignment', max_mark: 5, term: 'First Term', session: '2026/2027' }],
  students: [{ id: 's1', full_name: 'Learner 1', admission_no: 'A/1', class: 'JSS 1', status: 'active', photo_url: 'data:....' }]
};

function makeClient() {
  const sb = { writes: [] };
  sb.from = (table) => {
    const st = { sel: '*', table, filters: [], lim: null };
    const rowsNow = () => {
      let out = (DATA[table] || []).slice();
      for (const [k, v] of st.filters) out = out.filter(r => String(r[k]) === String(v));
      if (st.lim != null) out = out.slice(0, st.lim);
      /* PostgREST returns only the selected columns — that is the whole point */
      if (st.sel && st.sel !== '*') {
        const cols = String(st.sel).split(',').map(s => s.trim()).filter(Boolean);
        out = out.map(r => { const o = {}; cols.forEach(c => { if (c in r) o[c] = r[c]; }); return o; });
      }
      return out;
    };
    const q = {};
    q.select = (cols) => { st.sel = cols || '*'; return q; };
    for (const m of ['eq', 'neq', 'in', 'is', 'gt', 'gte', 'lt', 'lte', 'order', 'limit', 'range', 'or']) {
      q[m] = (...a) => { if (m === 'eq') st.filters.push(a); if (m === 'limit') st.lim = a[0]; return q; };
    }
    q.single = () => ({ then: (res) => Promise.resolve({ data: rowsNow()[0] || null, error: null }).then(res) });
    q.maybeSingle = q.single;
    const payload = () => { const r = rowsNow(); sent.rows += r.length; sent.requests.push({ table, sel: st.sel, n: r.length }); return r; };
    q.then = (res, rej) => Promise.resolve({ data: payload(), error: null }).then(res, rej);
    /* writes: record what was sent; `.select()` after it means the server echoes rows */
    const write = (rows) => {
      sb.writes.push({ table, rows });
      const chain = { then: (res) => Promise.resolve({ data: null, error: null }).then(res) };
      chain.select = () => { sent.echoed++; return chain; };
      return chain;
    };
    q.insert = write; q.upsert = write;
    q.update = (patch) => (write([patch]));
    q.delete = () => write([]);
    return q;
  };
  sb.rpc = async () => ({ data: null, error: null });
  return sb;
}

/* ---------------------------------------------------------------- (a) the net guard */
win.eval(read('assets/js/net-guard.js'));
ok(!!win.SCNetGuard, 'net-guard.js loaded');

/* ROUND 108 audit 3 — the projection and the run-cache ship OPT-IN: they change which
   columns and which vintage of a row a screen sees, and two repair suites proved what that
   can cost when it is on by default for the ledger. A screen that knows its data is static
   turns them on with one call, and that is what this suite does. */
win.SCNetGuard.project(true);
win.SCNetGuard.remember({ report_scores: 1, students: 1 });
const sb = makeClient();
win.SCNetGuard.guard(sb);
ok(sb.__scGuarded, 'the client is guarded in place (no page needs to change)');

/* one read, the way every audit writes it */
const first = await sb.from('report_scores').select('*').eq('class', 'JSS 1');
const firstBytes = JSON.stringify(first.data).length;
const perRow = firstBytes / (first.data.length || 1);
ok(!('payload' in (first.data[0] || {})), 'select(\'*\') no longer downloads the heavy column', Object.keys(first.data[0] || {}).join(','));
ok(perRow < 300, 'a row costs bytes, not kilobytes', perRow.toFixed(0) + ' B/row vs 5,000 B of payload');

/* the same read again — answered from memory, no traffic */
const before = win.SCNetGuard.stats().requests;
const second = await sb.from('report_scores').select('*').eq('class', 'JSS 1');
ok(second.data.length === first.data.length, 'the second identical read returns the same rows');
ok(win.SCNetGuard.stats().requests === before, 'the second identical read makes no request at all', win.SCNetGuard.stats().requests + ' vs ' + before);
ok(win.SCNetGuard.stats().served >= 1, 'it is counted as served from memory');

/* two identical reads started together — one request */
win.SCNetGuard.fresh();
const r0 = win.SCNetGuard.stats().requests;
await Promise.all([
  sb.from('students').select('*'),
  sb.from('students').select('*'),
  sb.from('students').select('*')
]);
ok(win.SCNetGuard.stats().requests - r0 <= 1, 'three identical reads at once cost one request', String(win.SCNetGuard.stats().requests - r0));

/* a write must drop that table's cache, or a pass reads its own stale copy */
win.SCNetGuard.fresh();
await sb.from('students').select('*');
const r1 = win.SCNetGuard.stats().requests;
await sb.from('students').insert([{ id: 's2', full_name: 'New' }]);
await sb.from('students').select('*');
ok(win.SCNetGuard.stats().requests === r1 + 1, 'a write drops the cache for that table only');
/* and the default for a mark table is: never remembered */
win.SCNetGuard.forgetRemember();
win.SCNetGuard.fresh();
await sb.from('report_scores').select('*');
const r2 = win.SCNetGuard.stats().requests;
await sb.from('report_scores').select('*');
ok(win.SCNetGuard.stats().requests === r2 + 1, 'a mark table is read fresh even when remembering is on elsewhere');

/* a write never asks the server to echo the rows back */
sent.echoed = 0;
await sb.from('report_scores').insert([{ id: 'x' }]);
ok(sent.echoed === 0, 'writes do not ask for the rows back');

ok(/downloaded in/.test(win.SCNetGuard.sentence()), 'the meter says, in words, what was downloaded', win.SCNetGuard.sentence());
ok(/MB|KB/.test(win.SCNetGuard.human(3 * 1048576)), 'and it is in units a person reads');

/* an unknown table is not touched */
const unknown = await sb.from('some_future_table').select('*');
ok(unknown && Array.isArray(unknown.data), 'an unknown table passes straight through');

/* ------------------------------------------------------- (b) the blank cell is NULL */
win.eval(read('assets/js/safe-write.js'));
const sb2 = makeClient();
DATA.report_scores.push({ id: '', column_id: 'c1', student_id: '', student_id_ref: '', student_name: 'Learner X', class: 'JSS 1', subject: 'MATHEMATICS', score: '', term: 'First Term', session: '2026/2027' });
const res = await win.SCWrite.upsert(sb2, 'report_scores', [
  { id: '', column_id: 'c1', student_id: '', student_id_ref: '', student_name: 'Learner X', class: 'JSS 1', subject: 'MATHEMATICS', score: '', term: 'First Term', session: '2026/2027' }
], ['column_id', 'student_id_ref', 'subject'], {});
const write = (sb2.writes || []).find(w => w.rows && w.rows.length);
const row = write && write.rows[0];
ok(!!row, 'the write reached the client');
if (row) {
  ok(row.student_id === null, 'a blank learner id is written as NULL, not "" (the uuid refusal)', JSON.stringify(row.student_id));
  ok(row.score === null, 'a blank score is written as NULL');
  ok(row.student_name === 'Learner X', 'a real value is never touched');
}
ok(/invalid input syntax/.test('invalid input syntax for type uuid: ""') && row && row.student_id === null,
  'the exact refusal in the school’s screenshot can no longer be produced by a blank cell');

console.log('\n' + (fail === 0 ? 'THE BILL AND THE BLANK CELL OK' : 'THE BILL AND THE BLANK CELL FAILED') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
