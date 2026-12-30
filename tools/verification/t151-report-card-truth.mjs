/* t151 — ROUND 103 (audit 2). Three faults the school reported twice, measured.

   1. "no attendance register exists for this class and period" — on EVERY class, while the
      register was full. `public.attendance` has no term/session columns; the readiness read
      asked for them, PostgREST refused the statement, the reader swallowed it as an empty
      list, and the audit declared the register absent. The period is now decided by the
      register's own DATES.
   2. "the field (Term) should only contain terms but not something like Assignment and
      Attendance." The dropdowns were filled with whatever a `term` column held — and the
      assignment/CBT screens write their PURPOSE there.
   3. The Google-Drive backup printed "426,664 of 940 row(s)": the school-wide count against
      ONE table's total, with a "0s left" estimate derived from the pair. The invariant now
      is that a table's rows are never compared with anything but that table's own total.

   Self-contained: a fake PostgREST client, no network, no database.
*/
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.argv[2] || '/home/user/repos/schoolconnect';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m + (x === undefined ? '' : ' — ' + JSON.stringify(x).slice(0, 400))); } };

const T = { term: 'First Term', session: '2026/2027' };
const PERIOD = { term: 'First Term', session: '2026/2027', starts_on: '2026-09-01', ends_on: '2026-12-15' };

/* ------------------------------------------------------------------ the fake client ---- */
function makeClient(tables) {
  const q = (table) => {
    const st = { table, filters: [], sel: '*', from: 0, to: null, lim: null, ord: null };
    const api = {
      select(sel) { st.sel = sel || '*'; return api; },
      order() { return api; },
      range(a, b) { st.from = a; st.to = b; return api; },
      limit(n) { st.lim = n; return api; },
      eq(k, v) { st.filters.push([k, v]); return api; },
      in(k, v) { st.filters.push([k, v]); return api; },
      is(k, v) { st.filters.push([k, v]); return api; },
      then(res, rej) {
        try {
          const rows = (tables[table] || []).filter(r => st.filters.every(([k, v]) =>
            Array.isArray(v) ? v.map(String).indexOf(String(r[k])) >= 0 : String(r[k]) === String(v)));
          /* PostgREST refuses a select naming a column the table does not have */
          const cols = String(st.sel || '*').split(',').map(s => s.trim()).filter(s => s && s !== '*');
          const present = new Set();
          (tables[table] || []).forEach(r => Object.keys(r).forEach(k => present.add(k)));
          const missing = cols.filter(c => present.size && !present.has(c));
          if (missing.length) {
            return Promise.resolve({ data: null, error: { code: '42703', message: 'column ' + table + '.' + missing[0] + ' does not exist' } }).then(res, rej);
          }
          let page = rows;
          if (st.to != null) page = rows.slice(st.from, st.to + 1);
          if (st.lim != null) page = page.slice(0, st.lim);
          return Promise.resolve({ data: page, error: null, count: rows.length }).then(res, rej);
        } catch (e) { return Promise.reject(e).then(res, rej); }
      }
    };
    return api;
  };
  return { from: q };
}

/* ------------------------------------------------------------------- 1. attendance ------ */
{
  const students = [];
  for (let i = 0; i < 18; i++) students.push({ id: 's' + i, full_name: 'Learner ' + i, admission_no: 'ADM' + i, class: 'JSS 1', status: 'active', department: 'Junior' });
  const attendance = students.map((s, i) => ({ student_id: s.id, class: 'JSS 1', date: '2026-10-0' + (1 + (i % 7)), status: 'present' }));
  const col = { id: 'c1', name: 'C/A 1', class: '*', subject: '*', term: T.term, session: T.session, max_mark: 10, source: 'admin' };
  const scores = students.map(s => ({ id: 'r' + s.id, column_id: 'c1', student_id: s.id, student_id_ref: s.admission_no, student_name: s.full_name, subject: '*', term: T.term, session: T.session, score: 5 }));
  const tables = {
    students, assessment_columns: [col], subjects: [{ name: 'Mathematics' }], report_scores: scores,
    report_comments: [], affective_traits: [], psychomotor_traits: [], student_term_metrics: [],
    attendance, academic_periods: [PERIOD], classes: [{ name: 'JSS 1' }]
  };
  const dom = new JSDOM('<!doctype html><meta charset="utf-8"><div id="host"></div>', { url: 'http://localhost/', runScripts: 'outside-only' });
  const win = dom.window;
  win.sb = makeClient(tables);
  win.SCHOOL = { name: 'School Connect Demonstration College' };
  const load = f => win.eval(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  load('assets/js/data-plane.js');
  load('assets/js/term-context.js');
  load('assets/js/result-readiness.js');
  const api = win.SCReadiness || win.ResultReadiness || win.RR;
  ok(!!api && typeof api.auditClass === 'function', 'result-readiness is on the page and exposes auditClass');
  const res = await api.auditClass('JSS 1', T.term, T.session);
  const text = (res.blockers || []).map(b => b.text).join(' | ');
  ok(!/no attendance register/i.test(text), 'a full register is not reported as "no attendance register exists"', text.slice(0, 200));
  const attInfo = (res.info || []).find(i => /attendance record/i.test(i.text || ''));
  ok(!!attInfo, 'the audit counts the register it found: ' + (attInfo ? attInfo.text : 'nothing said'));
  ok(!(res.blockers || []).some(b => /could not be read in full/i.test(b.text || '')), 'the attendance read did not fail on a column that does not exist');

  /* a register OUTSIDE the period is still not this period's register */
  const far = [Object.assign({}, tables, { attendance: students.map(s => ({ student_id: s.id, class: 'JSS 1', date: '2025-01-10', status: 'present' })) })];
  win.sb = makeClient(far[0]);
  const res2 = await api.auditClass('JSS 1', T.term, T.session);
  ok((res2.blockers || []).some(b => /no attendance register/i.test(b.text || '')), 'a register from another year is not counted as this term’s', (res2.blockers || []).map(b => b.text).slice(0, 3));
}

/* ------------------------------------------------------------------ 2. term dropdowns -- */
{
  const dom = new JSDOM('<!doctype html><meta charset="utf-8"><select id="t"></select><select id="s"></select>', { url: 'http://localhost/', runScripts: 'outside-only' });
  const win = dom.window;
  win.sb = makeClient({
    academic_periods: [{ term: 'First Term', session: '2026/2027' }, { term: 'Second Term', session: '2026/2027' }],
    assessment_columns: [{ term: 'Assignment', session: '2026/2027' }, { term: 'Attendance', session: '' }, { term: 'First Term', session: '2026/2027' }],
    report_scores: [{ term: 'Midterm' }, { term: 'First Term' }],
    lookups: [{ kind: 'term', value: 'Third Term' }, { kind: 'session', value: '2025/2026' }]
  });
  win.eval(fs.readFileSync(path.join(ROOT, 'assets/js/term-context.js'), 'utf8'));
  const T2 = win.SCTerm;
  ok(typeof T2.isTerm === 'function' && T2.isTerm('First Term') === true, 'SCTerm says "First Term" is a term');
  ok(T2.isTerm('Assignment') === false && T2.isTerm('Attendance') === false, 'and that "Assignment"/"Attendance" are not terms');
  ok(T2.isSession('2026/2027') === true && T2.isSession('Assignment') === false, 'and a session is a school year, not a heading');
  await T2.fillSelect(win.document.getElementById('t'), 'term');
  const opts = [...win.document.querySelectorAll('#t option')].map(o => o.value).filter(Boolean);
  ok(opts.length > 0, 'the term box has options: ' + JSON.stringify(opts));
  ok(!opts.some(v => /^(assignment|attendance|midterm)$/i.test(v)), 'and none of them is a heading (' + JSON.stringify(opts) + ')');
  ok(opts.some(v => /first term/i.test(v)), 'a real term is still offered');
  await T2.fillSelect(win.document.getElementById('s'), 'session');
  const sopts = [...win.document.querySelectorAll('#s option')].map(o => o.value).filter(Boolean);
  ok(sopts.every(v => /^\d{4}\s*\/\s*\d{4}$/.test(v)), 'every session option is a school year (' + JSON.stringify(sopts) + ')');
}

/* ------------------------------------------------------- 3. the backup's own numbers --- */
{
  const big = Array.from({ length: 2500 }, (_, i) => ({ id: 'q' + i, column_id: 'c1' }));
  const small = [{ id: 'a1' }, { id: 'a2' }];
  const dom = new JSDOM('<!doctype html><meta charset="utf-8">', { url: 'http://localhost/', runScripts: 'outside-only' });
  const win = dom.window;
  win.sb = makeClient({ score_quarantine: big, students: small, classes: [] });
  win.eval(fs.readFileSync(path.join(ROOT, 'assets/js/drive-sync.js'), 'utf8'));
  const DS = win.DriveSync || win.SCDriveSync || (win.DataPortability && win.DataPortability.DriveSync);
  ok(!!DS, 'the drive-sync reader is on the page');
  if (DS) {
    const seen = [];
    const reader = Object.create(DS);      /* DriveSync is a plain object, not a class */
    reader.SELF_TABLES = ['score_quarantine', 'students'];
    reader.CAP = { score_quarantine: 20000 };
    const env = await reader.readSchool((done, total, table, rows, phase, extra) => {
      seen.push({ table, rows, expected: extra && extra.rowsExpected, inHand: extra && extra.rowsInHand, phase });
    });
    const bad = seen.filter(s => s.phase === 'page' && Number(s.expected) > 0 && Number(s.rows) > Number(s.expected));
    ok(bad.length === 0, 'a table’s rows are never compared with another total', bad.slice(0, 2));
    const pages = seen.filter(s => s.phase === 'page' && s.table === 'score_quarantine');
    ok(pages.length > 0 && pages[pages.length - 1].rows <= 2500, 'the big table is counted against its own size (' + JSON.stringify(pages[pages.length - 1] || {}) + ')');
    ok(env && env.meta && env.meta.row_count === 2502, 'the archive still holds every row of both tables (' + (env && env.meta && env.meta.row_count) + ')');
  }
}

if (bad0()) process.exit(1);
function bad0() { return fail > 0; }
console.log('\n' + (fail ? 'REPORT-CARD TRUTH FAILED — ' + pass + ' passed, ' + fail + ' failed' : 'REPORT-CARD TRUTH OK — ' + pass + ' passed, 0 failed'));
process.exit(fail ? 1 : 0);
