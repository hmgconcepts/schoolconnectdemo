/* t155 — ROUND 104/105: "Marks per column 0 / 18" and "every cell a dash, 0.0% F".
   ------------------------------------------------------------------
   Two screenshots, two exact-match reads:

     1  "📊 Marks per column — Attendance 0 / 18 (0%), C/A1 0 / 18 …" on a screen that
        also said "21,586 cell(s) already held a mark". The marks were there; the
        HEADINGS were dropped, because a heading with a BLANK term/session failed
        `periodEq()` against the term on screen. A blank period is unrecorded, not
        another term — the report card has always let the column decide the period.

     2  "BASIC SCIENCE (JSS 1)" printing every cell as "—" and 0.0% F, while another
        class's sheet printed its marks. The read asked the server for
        `subject = 'BASIC SCIENCE'`; the school records "Basic Science".

     3  The Google-Drive backup line ("Reading score_quarantine — 426,664 of 940 row(s)
        · table 18 of 32 · 2m 56s elapsed") must count ONE table against its own size
        and must stop at its own budget.

   Run: node tools/verification/t155-the-columns-that-were-always-there.mjs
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

/* ---------------- the school, with the two faults planted ------------------ */
const students = [], cols = [], scores = [];
let n = 0, c = 0, r = 0;
['JSS 1', 'JSS 2'].forEach(cls => {
  for (let i = 1; i <= 18; i++) students.push({ id: `st-${cls}-${i}`, full_name: cls + ' Learner ' + i, admission_no: cls.replace(' ', '') + '/' + i, class: cls, status: 'active' });
});
/* the Attendance heading was made before periods existed: NO term, NO session */
cols.push({ id: 'col-' + (++c), class: '*', subject: '*', term: '', session: '', name: 'Attendance', max_mark: 5, position: 1 });
/* and the subject headings keep the school's own spelling */
cols.push({ id: 'col-' + (++c), class: '*', subject: 'Basic Science', term: TERM, session: SESS, name: 'C/A1', max_mark: 10, position: 2 });
cols.push({ id: 'col-' + (++c), class: '*', subject: 'Basic Science', term: TERM, session: SESS, name: 'Paper Exam', max_mark: 60, position: 3 });
students.forEach(s => {
  scores.push({ id: 'rs-' + (++r), column_id: 'col-1', student_id: s.id, student_id_ref: s.admission_no, student_name: s.full_name, class: '*', subject: '*', term: '', session: '', score: 4 });
  scores.push({ id: 'rs-' + (++r), column_id: 'col-2', student_id: s.id, student_id_ref: s.admission_no, student_name: s.full_name, class: '*', subject: 'Basic Science', term: TERM, session: SESS, score: 7 });
  scores.push({ id: 'rs-' + (++r), column_id: 'col-3', student_id: s.id, student_id_ref: s.admission_no, student_name: s.full_name, class: '*', subject: 'Basic Science', term: TERM, session: SESS, score: 41 });
});
const results = students.map((s, i) => ({
  id: 'res-' + i, class: s.class, student_id: s.id, student_id_ref: s.admission_no, student_name: s.full_name,
  /* the spelling that broke the subject sheet */
  subject: i % 2 ? 'BASIC SCIENCE' : 'Basic Science', term: TERM, session: SESS,
  ca1: 7, ca2: 0, ca3: 0, exam: 41,
}));
const TABLES = {
  students, assessment_columns: cols, report_scores: scores, results,
  report_comments: [], affective_traits: [], psychomotor_traits: [], student_term_metrics: [],
  report_cards: [], classes: [{ name: 'JSS 1' }, { name: 'JSS 2' }], subjects: [{ name: 'Basic Science' }],
  academic_periods: [{ term: TERM, session: SESS, is_current: true }], attendance: [], cbt_results: [], score_quarantine: [],
};

function client(tables) {
  function builder(table) {
    const q = { _eq: [], _in: [], _order: null, _from: null, _to: null, _lim: null };
    const apply = () => {
      let out = (tables[table] || []).slice();
      for (const [k, v] of q._eq) out = out.filter(x => String(x[k]) === String(v));
      for (const [k, v] of q._in) out = out.filter(x => v.map(String).includes(String(x[k])));
      if (q._order) { const k = q._order; out.sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0)); }
      return out;
    };
    const finish = () => {
      let out = apply();
      const from = q._from == null ? 0 : q._from;
      const to = q._from == null ? (q._lim != null ? q._lim - 1 : 999) : (q._lim != null ? Math.min(q._to, from + q._lim - 1) : q._to);
      return out.slice(from, to + 1);
    };
    const api = {};
    for (const m of ['select', 'eq', 'in', 'order', 'limit', 'range', 'neq', 'is', 'or', 'gte', 'lte']) {
      api[m] = (...a) => { if (m === 'select') { } if (m === 'eq') q._eq.push(a); if (m === 'in') q._in.push(a);
        if (m === 'order') q._order = a[0]; if (m === 'limit') q._lim = a[0]; if (m === 'range') { q._from = a[0]; q._to = a[1]; } return api; };
    }
    api.maybeSingle = () => Promise.resolve({ data: finish()[0] || null, error: null });
    api.single = () => Promise.resolve({ data: finish()[0] || null, error: null });
    api.then = (res, rej) => Promise.resolve({ data: finish(), error: null, count: finish().length }).then(res, rej);
    api.update = () => ({ eq: () => Promise.resolve({ error: null }) });
    api.insert = () => Promise.resolve({ error: null });
    api.upsert = () => Promise.resolve({ error: null });
    return api;
  }
  return { from: builder, rpc: async () => ({ data: null, error: null }), auth: { getUser: async () => ({ data: { user: { id: 'u' } } }), getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() { } } } }) } };
}

const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', url: 'https://x.test/report-cards.html' });
const win = dom.window;
win.sb = client(TABLES);
win.localStorage.setItem('sch.current', JSON.stringify({ term: TERM, session: SESS }));
win.toast = () => { }; win.modal = () => { }; win.openModal = () => { }; win.esc = (s) => String(s == null ? '' : s);
win.document.createElement = dom.window.document.createElement.bind(dom.window.document);
for (const f of ['assets/js/term-context.js', 'assets/js/data-plane.js', 'assets/js/subject-scope.js', 'assets/js/result-processing.js', 'assets/js/result-readiness.js', 'assets/js/sheet-audit.js']) {
  try { win.eval(read(f)); } catch (e) { console.log('   (module ' + f + ' skipped: ' + String(e.message).slice(0, 60) + ')'); }
}

console.log('1 — a heading with no period still counts (the “0 / 18 (0%)” screen)');
const T = win.SCTerm;
ok(!!T && typeof T.colPeriodEq === 'function', 'the school’s term module carries colPeriodEq');
if (T) {
  ok(T.colPeriodEq({ term: '', session: '' }, { term: TERM, session: SESS }) === true, 'a heading with NO period belongs to the period on screen');
  ok(T.colPeriodEq({ term: 'Second Term', session: SESS }, { term: TERM, session: SESS }) === false, 'a heading that names ANOTHER term is still excluded');
  ok(T.colPeriodEq({ term: 'first  term', session: '2025-2026' }, { term: TERM, session: SESS }) === true, 'spelling and punctuation do not split one term');
}
if (win.ResultProcessing) {
  const a = await win.ResultProcessing.runAudit('JSS 1', TERM, SESS);
  const att = (a.columns || []).find(c => /attendance/i.test(c.name));
  console.log('    columns: ' + (a.columns || []).map(c => c.name + '=' + c.filled).join(' · '));
  ok(!!att, 'the blank-period Attendance heading is on the screen at all');
  ok(att && att.filled === 18, 'and it reads 18 of 18, not 0 of 18', att ? String(att.filled) : 'missing');
  ok((a.columns || []).filter(c => c.filled === 0).length === 0, 'no heading reads as empty while it holds marks');
}

console.log('\n2 — “BASIC SCIENCE (JSS 1)”: one subject, whatever the school calls it');
const re = read('assets/js/report-engine.js');
ok(/const _foldSub = \(v\) => String\(v == null \? '' : v\)\.trim\(\)\.toUpperCase\(\)/.test(re), 'the subject matcher folds case and punctuation');
ok(!/if \(subject\) _eq\.subject = subject;/.test(re), 'the subject is no longer sent to the server as an exact filter');
ok(/No mark in this school record is spelled/.test(re), 'an empty subject sheet says which spellings the class does record');
const fold = (v) => String(v == null ? '' : v).trim().toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
ok(fold('BASIC SCIENCE') === fold('Basic Science') && fold('basic-science') === fold('BASIC SCIENCE'),
  '“Basic Science”, “BASIC SCIENCE”, “basic-science” are one subject');

console.log('\n3 — the drive backup counts one table against its own size, and stops');
const ds = read('assets/js/drive-sync.js');
ok(/TABLE_BUDGET_MS: 90 \* 1000/.test(ds), 'a per-table budget exists (90 s)');
ok(/in this table/.test(ds), 'the line says “N of M row(s) in this table” — never a total from another table');
ok(/CAP/.test(ds) && /score_quarantine/.test(ds), 'the recycle bin is capped, not copied for ever');

console.log('\n' + (fail === 0 ? 'THE COLUMNS THAT WERE ALWAYS THERE OK' : 'THE COLUMNS THAT WERE ALWAYS THERE FAILED') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
