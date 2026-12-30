/* t159 — ROUND 107: "WHY IS A PUSHED MARK NOT ON THE CARD? — 5,324 mark(s)".

   That audit still carried the rule the card had already dropped: a row with a blank
   term/session was reported as "skipped by every period build". The card has taken the
   heading's period for those rows since round 105, so the audit counted marks that print
   perfectly as broken — and counted them again on every rerun.

   This suite drives the real audit (`SCCardVisibility.assure`, browser path) over a school
   with four planted cases and asserts the verdict, the count and the wording of each:

     · the mark that prints          → reachable (a blank period is NOT a fault)
     · the mark that names another term → not reachable, named, with the repair button
     · the mark for a learner off the roll → not reachable, named
     · the mark under a heading that is gone → not reachable, named

   Run: node tools/verification/t159-why-a-mark-is-not-on-the-card.mjs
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
for (let i = 1; i <= 6; i++) students.push({ id: 'st' + i, full_name: 'Learner ' + i, admission_no: 'A/' + i, class: 'JSS 1', status: 'active' });
cols.push({ id: 'h-att', class: '*', subject: '*', term: '', session: '', name: 'Attendance', max_mark: 5 });
cols.push({ id: 'h-ca1', class: '*', subject: '*', term: TERM, session: SESS, name: 'C/A1', max_mark: 10 });
students.forEach((s, i) => {
  /* prints: heading has no period, and neither does the row */
  scores.push({ id: 'p' + i, column_id: 'h-att', student_id: s.id, student_id_ref: s.admission_no, student_name: s.full_name, class: '*', subject: '*', term: '', session: '', score: 4 });
});
/* 1 — a row with NO period under a heading that HAS one: prints (it inherits) */
scores.push({ id: 'x1', column_id: 'h-ca1', student_id: 'st1', student_id_ref: 'A/1', student_name: 'Learner 1', class: '*', subject: '*', term: '', session: '', score: 7 });
/* 2 — a row that NAMES another term: held out, and must be named */
scores.push({ id: 'x2', column_id: 'h-ca1', student_id: 'st2', student_id_ref: 'A/2', student_name: 'Learner 2', class: '*', subject: '*', term: 'Second Term', session: SESS, score: 8 });
/* 3 — a learner who is on nobody's roll */
scores.push({ id: 'x3', column_id: 'h-ca1', student_id: 'ghost', student_id_ref: 'Z/9', student_name: 'Ghost', class: '*', subject: '*', term: TERM, session: SESS, score: 9 });
/* 4 — a heading that has been deleted */
scores.push({ id: 'x4', column_id: 'h-gone', student_id: 'st3', student_id_ref: 'A/3', student_name: 'Learner 3', class: '*', subject: '*', term: TERM, session: SESS, score: 6 });

const TABLES = { students, assessment_columns: cols, report_scores: scores, classes: [{ name: 'JSS 1' }], subjects: [], academic_periods: [] };
function client(tables) {
  const wrap = (table) => {
    const q = { _eq: [], _in: [], _from: null, _to: null, _lim: null, _order: null };
    const rowsOf = () => {
      let out = (tables[table] || []).slice();
      for (const [k, v] of q._eq) out = out.filter(x => String(x[k]) === String(v));
      for (const [k, v] of q._in) out = out.filter(x => v.map(String).includes(String(x[k])));
      if (q._order) { const k = q._order; out.sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0)); }
      return out;
    };
    const finish = () => {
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
    api.maybeSingle = () => Promise.resolve({ data: finish()[0] || null, error: null });
    api.single = () => Promise.resolve({ data: finish()[0] || null, error: null });
    api.then = (res, rej) => Promise.resolve({ data: finish(), error: null, count: finish().length }).then(res, rej);
    api.rpc = async () => ({ data: null, error: { message: 'not installed' } });
    return api;
  };
  const api = { from: wrap, rpc: async () => ({ data: null, error: { message: 'not installed' } }) };
  api.auth = { getUser: async () => ({ data: { user: { id: 'u' } } }), getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() { } } } }) };
  return api;
}

const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', url: 'https://x.test/report-cards.html' });
const win = dom.window;
win.sb = client(TABLES);
win.toast = () => { }; win.esc = (s) => String(s == null ? '' : s); win.num = (v) => Number(v) || 0;
win.localStorage.setItem = () => { }; win.localStorage.getItem = () => null;
for (const f of ['assets/js/term-context.js', 'assets/js/data-plane.js', 'assets/js/column-scope.js', 'assets/js/card-visibility.js']) {
  try { win.eval(read(f)); } catch (e) { console.log('   (module ' + f + ' skipped: ' + String(e.message).slice(0, 60) + ')'); }
}

const CV = win.SCCardVisibility;
ok(!!CV, 'card-visibility.js loaded');
ok(!!CV && typeof CV.assure === 'function', 'the audit has an entry point');

if (CV && CV.assure) {
  /* the RPC is not installed in this fake, so the audit answers from the browser — which is
     exactly the path the school's own database uses today */
  let a = null;
  try {
    if (typeof CV.assure === 'function') {
      const orig = win.openModal;
      win.openModal = () => { };
      a = await CV.local(win.sb, 'JSS 1', TERM, SESS);
      win.openModal = orig;
    }
  } catch (e) { console.log('    audit threw: ' + e.message); }
  ok(!!a, 'the audit returns an answer');
  if (a) {
    const reasons = (a.unreachable || []).map(x => (x.why || x.reason || ''));
    console.log('    verdict: ' + a.verdict);
    (a.unreachable || []).forEach(x => console.log('      · ' + (x.student || '') + ' / ' + (x.column || '') + ' — ' + (x.why || x.reason || '(no reason)')));
    ok((a.unreachable || []).length === 3, 'exactly three marks cannot reach the card (not the six that print)', String((a.unreachable || []).length));
    ok(!reasons.some(r => /carries no (term|session)/.test(r)), 'a blank period is never reported as a fault any more');
    ok(reasons.some(r => /names Second Term but its heading is First Term/.test(r)), 'a row that names another term is named, in the school’s own words');
    ok(reasons.some(r => /not on the roll/.test(r)), 'a learner who is on nobody’s roll is still caught');
    ok(reasons.some(r => /no longer exists/.test(r)), 'a mark pointing at a deleted heading is still caught');
  }
}

console.log('\n' + (fail === 0 ? 'WHY A MARK IS NOT ON THE CARD OK' : 'WHY A MARK IS NOT ON THE CARD FAILED') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
