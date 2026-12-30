/* t156 — ROUND 105: THE MARK THAT HAD NO TERM OF ITS OWN.
   ------------------------------------------------------------------
   A blank `term`/`session` on a report_scores row means the same thing it meant on a
   heading: *unrecorded*, not *another term*. The pushes wrote thousands of those rows, and
   every screen that compared them with the term on view threw them away — the "2,096 CBT +
   104 attendance marks with no cell" line, the "0 / 18 (0%)" line, and the "5,324
   unreachable marks" line are one fault seen from three ends.

   This suite proves, on the school's own shape:

     1 a mark with no period is counted for the class (readiness + per-column counts);
     2 a mark that names a DIFFERENT period is still refused;
     3 the repair pass stamps the heading's period onto the blank rows — and a SECOND
       run writes nothing at all (idempotence, the school's own demand);
     4 no other column of the row is touched: the score, the learner and the heading stay.

   Run: node tools/verification/t156-the-mark-that-had-no-term.mjs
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
for (let i = 1; i <= 18; i++) students.push({ id: 'st-' + i, full_name: 'JSS 1 Learner ' + i, admission_no: 'JSS1/' + i, class: 'JSS 1', status: 'active' });
cols.push({ id: 'c-att', class: '*', subject: '*', term: '', session: '', name: 'Attendance', max_mark: 5, position: 1 });
cols.push({ id: 'c-cbt', class: '*', subject: '*', term: TERM, session: SESS, name: 'CBT EXAM', max_mark: 20, position: 2 });
cols.push({ id: 'c-ca1', class: '*', subject: '*', term: TERM, session: SESS, name: 'C/A1', max_mark: 10, position: 3 });
students.forEach((s, i) => {
  /* the attendance mark: no period anywhere */
  scores.push({ id: 'r' + (++r), column_id: 'c-att', student_id: s.id, student_id_ref: s.admission_no, student_name: s.full_name, class: '*', subject: '*', term: '', session: '', score: 4 });
  /* the CBT mark: heading has the period, the ROW does not */
  scores.push({ id: 'r' + (++r), column_id: 'c-cbt', student_id: s.id, student_id_ref: s.admission_no, student_name: s.full_name, class: '*', subject: '*', term: '', session: '', score: 15 });
  /* a mark honestly belonging to another term: must never be pulled into this one */
  scores.push({ id: 'r' + (++r), column_id: 'c-ca1', student_id: s.id, student_id_ref: s.admission_no, student_name: s.full_name, class: '*', subject: '*', term: 'Second Term', session: SESS, score: 8 });
});

const TABLES = {
  students, assessment_columns: cols, report_scores: scores, results: [],
  report_comments: [], affective_traits: [], psychomotor_traits: [], student_term_metrics: [],
  report_cards: [], classes: [{ name: 'JSS 1' }], subjects: [], academic_periods: [{ term: TERM, session: SESS, is_current: true }],
  attendance: [], cbt_results: [], score_quarantine: [],
};
const writes = [];
function client(tables) {
  function builder(table) {
    const q = { _eq: [], _in: [], _from: null, _to: null, _lim: null, _order: null, _upd: null };
    const apply = () => {
      let out = (tables[table] || []).slice();
      for (const [k, v] of q._eq) out = out.filter(x => String(x[k]) === String(v));
      for (const [k, v] of q._in) out = out.filter(x => v.map(String).includes(String(x[k])));
      if (q._order) { const k = q._order; out.sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0)); }
      return out;
    };
    const finish = () => {
      if (q._upd) {
        const rows = apply();
        rows.forEach(x => Object.assign(x, q._upd));
        writes.push({ table, ids: rows.map(x => x.id), patch: Object.assign({}, q._upd) });
        return rows;
      }
      let out = apply();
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
    api.maybeSingle = () => Promise.resolve({ data: finish()[0] || null, error: null });
    api.single = () => Promise.resolve({ data: finish()[0] || null, error: null });
    api.then = (res, rej) => Promise.resolve({ data: finish(), error: null, count: finish().length }).then(res, rej);
    api.insert = () => Promise.resolve({ error: null });
    api.delete = () => ({ eq: () => Promise.resolve({ error: null }) });
    return api;
  }
  return { from: builder, rpc: async () => ({ data: null, error: null }), auth: { getUser: async () => ({ data: { user: { id: 'u' } } }), getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() { } } } }) } };
}

const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', url: 'https://x.test/report-cards.html' });
const win = dom.window;
win.sb = client(TABLES);
win.localStorage.setItem('sch.current', JSON.stringify({ term: TERM, session: SESS }));
win.toast = () => { }; win.modal = () => { }; win.openModal = () => { }; win.esc = (s) => String(s == null ? '' : s);
for (const f of ['assets/js/term-context.js', 'assets/js/data-plane.js', 'assets/js/column-scope.js', 'assets/js/result-readiness.js', 'assets/js/result-processing.js', 'assets/js/repair-console.js']) {
  try { win.eval(read(f)); } catch (e) { console.log('   (module ' + f + ' skipped: ' + String(e.message).slice(0, 70) + ')'); }
}

console.log('1 — a mark with no period is this term’s mark; one that names another term is not');
const RR = win.SCReadiness || win.ResultReadiness || win.RR;
ok(!!RR, 'the readiness engine loaded');
if (RR) {
  const D = {
    students, columns: cols, scores, subjects: [], terms: [TERM], sessions: [SESS], comments: [], behaviour: [],
    attendance: [], periods: [], affective: [], psychomotor: [], metrics: [], exams: [], truncated: false, partialRead: [],
  };
  const a = RR.analyse(Object.assign({}, D, { class: 'JSS 1', term: TERM, session: SESS }));
  const stray = (a.blockers || []).find(b => b.code === 'stray-marks');
  ok(!stray, 'the blank-period marks are not called strays', stray ? JSON.stringify(stray.who) : '');
  const codes = (a.blockers || []).map(b => b.code);
  ok(!codes.includes('partial-read'), 'the read is complete');
}
if (win.ResultProcessing) {
  const a = await win.ResultProcessing.runAudit('JSS 1', TERM, SESS);
  const by = Object.fromEntries((a.columns || []).map(c => [c.name, c.filled]));
  console.log('    columns: ' + JSON.stringify(by));
  ok(by['Attendance'] === 18, 'an attendance mark whose row has no period is counted (18 of 18)', String(by['Attendance']));
  ok(by['CBT EXAM'] === 18, 'a CBT mark whose row has no period is counted (18 of 18)', String(by['CBT EXAM']));
  ok(by['C/A1'] === 0, 'a mark that honestly belongs to Second Term is NOT pulled into First Term', String(by['C/A1']));
}

console.log('\n2 — the repair stamps the heading’s period, and the second run writes nothing');
const F = win.SCFix;
ok(!!F && typeof F.pass === 'function', 'a single repair pass can be run on its own');
if (F && F.pass) {
  const before = scores.map(x => ({ id: x.id, term: x.term, session: x.session, score: x.score }));
  const one = await F.pass('period', win.sb, { term: TERM, session: SESS });
  console.log('    first run: ' + one.message);
  ok(one.changed === 36, 'the 36 rows that had no period were stamped (18 attendance + 18 CBT)', String(one.changed));
  ok(writes.length > 0 && writes.every(w => Object.keys(w.patch).sort().join(',') === 'session,term'),
    'the only columns written are term and session — never a score, never a learner');
  const att = scores.filter(x => x.column_id === 'c-att');
  ok(att.every(x => String(x.term).trim() !== ''), 'the attendance rows now carry the period on screen');
  const cbt = scores.filter(x => x.column_id === 'c-cbt');
  ok(cbt.every(x => x.term === TERM && x.session === SESS), 'the CBT rows carry THEIR HEADING’s period');
  const other = scores.filter(x => x.column_id === 'c-ca1');
  ok(other.every(x => x.term === 'Second Term'), 'a row that names another term was left exactly as it was');
  ok(scores.every((x, i) => x.score === before[i].score), 'no mark value changed');
  const w1 = writes.length;
  const two = await F.pass('period', win.sb, { term: TERM, session: SESS });
  console.log('    second run: ' + two.message);
  ok(two.changed === 0, 'the second run stamps nothing', String(two.changed));
  ok(writes.length === w1, 'and it makes no write request at all — the repair is idempotent');
}

console.log('\n' + (fail === 0 ? 'THE MARK THAT HAD NO TERM OK' : 'THE MARK THAT HAD NO TERM FAILED') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
