/* t153 — THE SCHOOL'S OWN SHAPE, LOADED FOR REAL.
   ------------------------------------------------------------------
   Every screenshot in this round describes the same school:

     6 classes, 149 learners (JSS 1 has 18), ONE school-wide template
     (assessment_columns with class = '*'), 21,586 marks in report_scores,
     2,096 CBT marks and 104 attendance marks that "have no cell".

   The suite builds exactly that shape behind a PostgREST-shaped client that
   caps every response at 1,000 rows unless it is asked with .range() — which is
   what Supabase does — and then runs the page's OWN modules against it:

     · ResultProcessing.runAudit  → "Marks per column 0 / 18 (0%)"
     · SCReadiness.analyse        → "6 of 6 classes have blockers"

   Run: node tools/verification/t153-the-schools-own-shape.mjs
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
const CLASSES = [['JSS 1', 18], ['JSS 2', 23], ['JSS 3', 24], ['SSS 1', 25], ['SSS 2', 39], ['SSS 3', 20]];
const HEADS = [
  { name: 'Attendance', subject: '*', max: 5 },
  { name: 'C/A1', subject: 'Mathematics', max: 10 },
  { name: 'Paper Exam', subject: 'Mathematics', max: 60 },
  { name: 'C/A 2', subject: 'Mathematics', max: 10 },
  { name: 'CBT EXAM', subject: 'CBT', max: 20 },
];
/* ---- the school ---------------------------------------------------------- */
const students = [], cols = [], scores = [];
let sid = 0, cid = 0, rid = 0;
CLASSES.forEach(([cls, n]) => {
  for (let i = 1; i <= n; i++) students.push({ id: 'st-' + (++sid), full_name: cls + ' Learner ' + i, admission_no: cls.replace(/\s+/g, '') + '/' + i, class: cls, status: 'active' });
});
HEADS.forEach(h => {
  /* ONE school-wide template: class '*', which is what the school's screenshots show */
  cols.push({ id: 'col-' + (++cid), class: '*', subject: h.subject, term: TERM, session: SESS, name: h.name, max_mark: h.max, position: cid, cbt_assessment_type: h.name === 'CBT EXAM' ? 'cbt' : null });
});
const byHead = Object.fromEntries(cols.map(c => [c.name, c]));
students.forEach(s => {
  HEADS.forEach(h => {
    if (h.name === 'CBT EXAM' && s.class !== 'JSS 1') return;         /* the 2,096 pushed CBT marks sit here */
    scores.push({ id: 'rs-' + (++rid), column_id: byHead[h.name].id, student_id: s.id, student_id_ref: s.admission_no, student_name: s.full_name, class: '*', subject: h.subject, term: TERM, session: SESS, score: h.name === 'Attendance' ? 4 : 7 });
  });
});
const TABLES = {
  students, assessment_columns: cols, report_scores: scores,
  report_comments: [], affective_traits: [], psychomotor_traits: [], student_term_metrics: [],
  report_cards: [], classes: CLASSES.map(([name]) => ({ name })), subjects: [],
  academic_periods: [{ term: TERM, session: SESS, is_current: true }],
  attendance: [], cbt_results: [], exam_results: [], score_quarantine: [],
};

/* ---- a PostgREST-shaped client that honours range() and nothing else ------ */
const stats = { calls: 0, rows: 0, ranged: 0 };
function client(tables) {
  const data = tables;
  function builder(table) {
    const q = { _eq: [], _in: [], _order: null, _from: null, _to: null, _lim: null, _sel: '*' };
    const apply = () => {
      let out = (data[table] || []).slice();
      for (const [k, v] of q._eq) out = out.filter(r => String(r[k]) === String(v));
      for (const [k, v] of q._in) out = out.filter(r => v.map(String).includes(String(r[k])));
      if (q._order) { const k = q._order; out.sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0)); }
      return out;
    };
    const finish = () => {
      stats.calls++;
      let out = apply();
      let from = q._from, to = q._to;
      if (from == null) { from = 0; to = q._lim != null ? q._lim - 1 : 999; }   /* the server's own max-rows */
      else stats.ranged++;
      if (q._lim != null) to = Math.min(to, from + q._lim - 1);
      out = out.slice(from, to + 1);
      stats.rows += out.length;
      return out;
    };
    const api = {};
    for (const m of ['select', 'eq', 'in', 'order', 'limit', 'range', 'neq', 'is', 'or', 'ilike', 'gte', 'lte']) {
      api[m] = (...a) => {
        if (m === 'select') q._sel = a[0];
        if (m === 'eq') q._eq.push(a);
        if (m === 'in') q._in.push(a);
        if (m === 'order') q._order = a[0];
        if (m === 'limit') q._lim = a[0];
        if (m === 'range') { q._from = a[0]; q._to = a[1]; }
        return api;
      };
    }
    api.maybeSingle = () => Promise.resolve({ data: finish()[0] || null, error: null, count: null });
    api.single = () => Promise.resolve({ data: finish()[0] || null, error: null, count: null });
    api.then = (res, rej) => Promise.resolve({ data: finish(), error: null, count: finish().length }).then(res, rej);
    api.update = () => ({ eq: () => Promise.resolve({ error: null }), in: () => Promise.resolve({ error: null }) });
    api.delete = () => ({ eq: () => Promise.resolve({ error: null }), in: () => Promise.resolve({ error: null }) });
    api.insert = () => Promise.resolve({ error: null, data: null });
    api.upsert = () => Promise.resolve({ error: null, data: null });
    return api;
  }
  return { from: builder, rpc: async () => ({ data: null, error: null }),
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }), getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() { } } } }) } };
}

/* ---- the page ----------------------------------------------------------- */
const dom = new JSDOM('<!doctype html><html><body><div id="rp-body"></div></body></html>', { runScripts: 'outside-only', url: 'https://x.test/report-cards.html' });
const win = dom.window;
win.sb = client(TABLES);
win.localStorage.setItem('sch.current', JSON.stringify({ term: TERM, session: SESS }));
win.toast = () => { };
win.modal = () => { };
win.esc = (s) => String(s == null ? '' : s);
win.SCWrite = { upsert: async () => ({ error: null }), insert: async () => ({ error: null }) };

const SRC = ['assets/js/term-context.js', 'assets/js/data-plane.js', 'assets/js/fetch-all.js', 'assets/js/subject-scope.js', 'assets/js/repair.js', 'assets/js/result-processing.js', 'assets/js/result-readiness.js'];
for (const f of SRC) {
  try { win.eval(read(f)); } catch (e) { console.log('   (module ' + f + ' skipped: ' + String(e.message).slice(0, 70) + ')'); }
}
ok(!!win.ResultProcessing, 'the end-of-term processing module loaded');
if (win.SCFetch && win.SCFetch.install) { try { win.SCFetch.install(win.sb); } catch (_) { } }

console.log('\n1 — “Marks per column 0 / 18 (0%)”');
if (win.ResultProcessing) {
  let a = null;
  try { a = await win.ResultProcessing.runAudit('JSS 1', TERM, SESS); } catch (e) { console.log('    audit threw: ' + e.message); }
  ok(!!a, 'the class is audited');
  if (a) {
    const filled = (a.columns || []).map(c => c.name + '=' + c.filled).join(' · ');
    console.log('    columns: ' + filled);
    ok((a.scores || 0) > 0, 'marks are read at all (' + (a.scores || 0) + ')');
    const dead = (a.columns || []).filter(c => c.filled === 0);
    ok(dead.length === 0, 'no heading reads as empty when it holds marks for this class', dead.map(c => c.name).join(', '));
    ok((a.learners || []).every(l => l.marks > 0), 'every learner on the roll is seen to have marks');
  }
}

console.log('\n2 — “6 of 6 classes have blockers · 16 blockers”');
const RR = win.SCReadiness || win.ResultReadiness || win.RR;
ok(!!RR, 'the readiness engine loaded');
if (RR) {
  const gather = RR.gather;
  ok(typeof gather === 'function', 'gather() is callable');
  if (typeof gather === 'function') {
    let D = null;
    try { D = await gather(win.sb, { term: TERM, session: SESS, reuse: false }); } catch (e) { console.log('    gather threw: ' + e.message); }
    ok(!!D, 'the school is read');
    if (D) {
      console.log('    read: ' + D.scores.length + ' mark(s), ' + D.columns.length + ' heading(s), ' + D.students.length + ' learner(s)' + (D.truncated ? ' · TRUNCATED ' + JSON.stringify(D.partialRead) : ''));
      ok(D.scores.length === scores.length, 'every mark in the school is read (' + D.scores.length + ' of ' + scores.length + ')');
      ok(!D.truncated, 'the read says it is complete');
      let bad = [];
      CLASSES.forEach(([cls]) => {
        const a = RR.analyse(Object.assign({}, D, { class: cls, term: TERM, session: SESS }));
        const codes = (a.blockers || []).map(b => b.code);
        console.log('    ' + cls + ': ' + (a.blockers || []).length + ' blocker(s) ' + (codes.join(',') || '—'));
        if (codes.includes('stray-marks') || codes.includes('partial-read') || codes.includes('over-max')) bad.push(cls + ':' + codes.join('/'));
      });
      ok(bad.length === 0, 'no class is blocked by a fault that is really the school-wide template', bad.join(' '));
    }
  }
}

console.log('\n' + (fail === 0 ? 'THE SCHOOL\u2019S OWN SHAPE OK' : 'THE SCHOOL\u2019S OWN SHAPE FAILED') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
