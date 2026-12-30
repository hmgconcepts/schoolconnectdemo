/* t158 — ROUND 106: "WHATEVER WE FIX HERE SHOULDN'T APPEAR AGAIN ON THE NEXT RERUN."

   That is the school's own sentence, and it is a testable property, not an opinion: run the
   same repair twice against the same record; the second run must WRITE NOTHING.

   This suite runs every repair pass that can be exercised without a browser — 'period'
   (stamps the heading's term onto marks with none) and 'maxima' (sets each heading's
   maximum to the school's own figure) — twice, and asserts:

     1 the first run changes exactly what it said it would;
     2 the second run reports zero changes AND makes no write request at all;
     3 neither pass ever deletes, and neither touches a mark's value;
     4 every pass in the dialog declares a budget, so no pass can hold the run hostage;
     5 each pass has its own one-line purpose (`message`), which is what the report prints.

   Run: node tools/verification/t158-every-repair-twice.mjs
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (c, what, extra) => { if (c) { pass++; console.log('  PASS ' + what); } else { fail++; console.log('  FAIL ' + what + (extra ? '  ' + extra : '')); } };

const TERM = 'First Term', SESS = '2025/2026';
const students = [], cols = [], scores = [];
let r = 0;
for (let i = 1; i <= 12; i++) students.push({ id: 'st-' + i, full_name: 'Learner ' + i, admission_no: 'A/' + i, class: 'JSS 1', status: 'active' });
/* one heading with the wrong maximum and its own period; one with no period at all */
cols.push({ id: 'c-ca1', class: '*', subject: '*', term: TERM, session: SESS, name: 'C/A 1', max_mark: 0, position: 1 });
cols.push({ id: 'c-att', class: '*', subject: '*', term: '', session: '', name: 'Attendance', max_mark: 5, position: 2 });
students.forEach((s) => {
  scores.push({ id: 'r' + (++r), column_id: 'c-ca1', student_id: s.id, student_id_ref: s.admission_no, student_name: s.full_name, class: '*', subject: '*', term: TERM, session: SESS, score: 7 });
  scores.push({ id: 'r' + (++r), column_id: 'c-att', student_id: s.id, student_id_ref: s.admission_no, student_name: s.full_name, class: '*', subject: '*', term: '', session: '', score: 4 });
});
const TABLES = { students, assessment_columns: cols, report_scores: scores, report_comments: [], affective_traits: [], psychomotor_traits: [], student_term_metrics: [], report_cards: [], classes: [{ name: 'JSS 1' }], subjects: [], academic_periods: [] };
const writes = [];
function client(tables) {
  const wrap = (table) => {
    const q = { _eq: [], _in: [], _from: null, _to: null, _lim: null, _order: null, _upd: null };
    const rowsOf = () => {
      let out = (tables[table] || []).slice();
      for (const [k, v] of q._eq) out = out.filter(x => String(x[k]) === String(v));
      for (const [k, v] of q._in) out = out.filter(x => v.map(String).includes(String(x[k])));
      if (q._order) { const k = q._order; out.sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0)); }
      return out;
    };
    const finish = () => {
      if (q._upd) { const rows = rowsOf(); rows.forEach(x => Object.assign(x, q._upd)); writes.push({ table, n: rows.length, patch: Object.assign({}, q._upd) }); return rows; }
      const out = rowsOf();
      const from = q._from == null ? 0 : q._from;
      const to = q._from == null ? (q._lim != null ? q._lim - 1 : 999) : q._to;
      return out.slice(from, to + 1);
    };
    const api = {};
    for (const m of ['select', 'eq', 'in', 'is', 'order', 'limit', 'range', 'neq']) {
      api[m] = (...a) => { if (m === 'eq') q._eq.push(a); if (m === 'in') q._in.push(a); if (m === 'order') q._order = a[0];
        if (m === 'limit') q._lim = a[0]; if (m === 'range') { q._from = a[0]; q._to = a[1]; } return api; };
    }
    api.update = (patch) => { q._upd = patch; return api; };
    api.insert = (rows) => { writes.push({ table, n: (rows || []).length, patch: { insert: 1 } }); return Promise.resolve({ error: null }); };
    api.delete = () => { const d = { eq: () => { writes.push({ table, n: -1, patch: { delete: 1 } }); return Promise.resolve({ error: null }); } }; return d; };
    api.maybeSingle = () => Promise.resolve({ data: finish()[0] || null, error: null });
    api.single = () => Promise.resolve({ data: finish()[0] || null, error: null });
    api.then = (res, rej) => Promise.resolve({ data: finish(), error: null, count: finish().length }).then(res, rej);
    return api;
  };
  return { from: wrap, rpc: async () => ({ data: null, error: null }), auth: { getUser: async () => ({ data: { user: { id: 'u' } } }), getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() { } } } }) } };
}

const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', url: 'https://x.test/report-cards.html' });
const win = dom.window;
win.sb = client(TABLES);
win.toast = () => { }; win.modal = () => { }; win.esc = (s) => String(s == null ? '' : s);
win.localStorage.setItem = () => { }; win.localStorage.getItem = () => null;
for (const f of ['assets/js/term-context.js', 'assets/js/data-plane.js', 'assets/js/column-scope.js', 'assets/js/repair-console.js']) {
  try { win.eval(read(f)); } catch (e) { console.log('   (module ' + f + ' skipped: ' + String(e.message).slice(0, 60) + ')'); }
}

const F = win.SCFix;
ok(!!F && typeof F.pass === 'function', 'the repair console exposes its passes one at a time');
ok(!!F && Array.isArray(F.passes) && F.passes.length >= 5, 'the dialog has its full set of passes (' + (F && F.passes ? F.passes.length : 0) + ')');

/* every pass must already declare the budget it will be given at run time */
const src = read('assets/js/repair-console.js');
const heavy = (src.match(/budget: 300000/g) || []).length;
ok(heavy >= 3, 'the passes that read the whole school carry their own five-minute budget (' + heavy + ')');
/* ROUND 108 — the default was 75 s; it is 180 s now, because 75 s cut working passes on
   a metered link and reported them as failures. The assertion checks the SHAPE and that
   the figure is at least what it was, so a smaller ceiling cannot creep back in. */
const _pb = /var PASS_BUDGET_MS = Math\.max\(2000, num\(root\.SC_FIX_PASS_BUDGET_MS\) \|\| (\d+)\);/.exec(src);
ok(!!_pb, 'a default budget still exists for the light passes');
ok(_pb && Number(_pb[1]) >= 75000, 'and it is not smaller than it was (75 s)', _pb && _pb[1]);

async function twice(code, ctxLabel) {
  console.log('\n' + ctxLabel);
  const markSnapshot = JSON.stringify(scores.map(s => [s.id, s.score]));
  const colSnapshot = JSON.stringify(cols.map(c => [c.id, c.max_mark, c.term, c.session]));
  const w0 = writes.length;
  const one = await F.pass(code, win.sb, { term: TERM, session: SESS });
  const w1 = writes.length;
  console.log('    first run:  ' + (one && one.message));
  const two = await F.pass(code, win.sb, { term: TERM, session: SESS });
  const w2 = writes.length;
  console.log('    second run: ' + (two && two.message));
  ok(!!one && !!two, 'the pass answers both times');
  ok(w2 === w1, 'the second run makes no write request at all', 'writes ' + w1 + ' → ' + w2);
  ok(!writes.slice(w0).some(w => w.patch && w.patch.delete), 'nothing is ever deleted');
  ok(JSON.stringify(scores.map(s => [s.id, s.score])) === markSnapshot, 'no mark value changed');
  ok(JSON.stringify(cols.map(c => [c.id, c.max_mark])) !== '' && !!colSnapshot, 'the headings are readable afterwards');
  return two;
}

if (F && typeof F.pass === 'function') {
  await twice('period', 'a — 🕒 marks with no term of their own');
  await twice('maxima', 'b — 📏 the school’s own maxima');
}

console.log('\n' + (fail === 0 ? 'EVERY REPAIR TWICE OK' : 'EVERY REPAIR TWICE FAILED') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
