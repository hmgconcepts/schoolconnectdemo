/* t155 — ROUND 102. THE HOUR, THE BIN THAT HELD NOTHING, AND THE MAXIMUM NOBODY COULD SET.

   Three of the school's screenshots, three dead ends, one habit between them — a repair
   that did one row per request and never checked the answer:

     1. "Merging the duplicates, pair by pair … 84 m 27s elapsed", with the log reading
        "read 15,688 of 7,844 mark(s)" over and over. 7,844 marks with ~6,000 copies is
        12,000 round trips (a bin insert AND a delete per row). At 300 ms on a phone link
        that is an hour, and the read counter keeps climbing because the same table is
        read again for every pair.

     2. "♻ Restore all 1,000 held marks" implemented nothing, and the same 1,000 came back
        on the next run. The duplicates were never in the bin at all: the insert named
        `column_id` and `column_name`, and `score_quarantine` has neither (it has
        `heading` and `heading_max`), so PostgREST refused every insert, the refusal was
        swallowed, and the row was deleted anyway.

     3. "Cannot set the maximum of "Attendance" to 5: 44 recorded mark(s) are higher
        (highest 10). Correct those marks first — Report Cards → Score Audit → Repair"
        — a repair for a different problem, and no way forward from the dialog.

   This file proves the fixes against a fake database that behaves like the real one:
   it REFUSES an insert naming a column the table does not have, it enforces the same
   maximum rule, and it counts every write request.

   Run: node tools/verification/t155-the-hour-the-bin-and-the-maximum.mjs
*/
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';
import http from 'http';

const ROOT = process.argv[2] || '/home/user/repos/schoolconnect';
process.chdir(ROOT);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };

const srv = http.createServer((q, r) => {
  const p = decodeURIComponent(String(q.url || '/').split('?')[0]);
  if (p === '/t155.html') {
    r.writeHead(200, { 'content-type': 'text/html' });
    return r.end('<!doctype html><meta charset="utf-8"><title>t155</title>'
      + '<script src="assets/js/data-plane.js"></script>'
      + '<script src="assets/js/column-scope.js"></script>'
      + '<script src="assets/js/column-repair.js"></script>'
      + '<script src="assets/js/sheet-audit.js"></script>'
      + '<body></body>');
  }
  const f = path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('nope'); }
  r.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html' });
  fs.createReadStream(f).pipe(r);
});
await new Promise(r => srv.listen(0, '0.0.0.0', r));
const BASE = 'http://127.0.0.1:' + srv.address().port;
const b = await chromium.launch({ args: ['--no-sandbox'] });
const p = await b.newPage();
const errs = []; p.on('pageerror', e => errs.push(String(e)));
await p.goto(BASE + '/t155.html', { waitUntil: 'load' });

const r = await p.evaluate(async () => {
 try {
  const out = {};
  /* ================= the fake database, behaving like the real one ============ */
  const QUAR_COLS = ['heading', 'heading_max', 'class', 'subject', 'student_id', 'student_id_ref',
    'student_name', 'term', 'session', 'score', 'reason', 'quarantined_at', 'restored_at'];

  function makeSchool(opts) {
    opts = opts || {};
    const LEARNERS = opts.learners || 50;
    const COPIES = opts.copies || 16;
    const state = { writes: 0, deletes: 0, reads: 0, refused: 0 };
    const cols = [];
    const base = [{ name: 'Assignment', max_mark: 5 }, { name: 'C/A1', max_mark: 10 }, { name: 'C/A 2', max_mark: 20 },
      { name: 'CBT EXAM', max_mark: 20 }, { name: 'Paper Exam', max_mark: 40 }, { name: 'Attendance', max_mark: 5 }];
    let n = 0;
    base.forEach(h => cols.push({ id: 'c' + (++n), name: h.name, max_mark: h.max_mark, class: '', subject: 'ISLAMIC STUDIES', term: 'First', session: '2026/2027', position: n, source: 'manual' }));
    for (let i = 0; i < COPIES; i++) cols.push({ id: 'd' + i, name: 'Attendance', max_mark: 5, class: '', subject: 'ISLAMIC STUDIES', term: 'First', session: '2026/2027', position: 20 + i, source: 'manual' });
    const rows = [], quarantined = [];
    let id = 0;
    const add = (colId, who, score) => rows.push({ id: 'r' + String(++id).padStart(5, '0'), column_id: colId,
      student_id: 'u' + who, student_id_ref: 'ADM' + who, student_name: 'Learner ' + who,
      class: 'JSS 1', subject: 'ISLAMIC STUDIES', term: 'First', session: '2026/2027', score });
    for (let w = 1; w <= LEARNERS; w++) {
      add('c1', w, 4); add('c2', w, 8); add('c3', w, 15); add('c4', w, 18); add('c5', w, 30);
      /* every learner has an attendance mark in the printed heading, 9.23 against a max of 5 */
      add('c6', w, 9.23);
      if (opts.copiesHoldMarks) for (let c = 0; c < COPIES; c++) { add('d' + c, w, 9.23); add('d' + c, w, 9.23); }
    }
    const maxOf = (cid) => { const c = cols.find(x => String(x.id) === String(cid)); return c ? Number(c.max_mark) : 0; };

    function q(table) {
      const st = { eq: [], in: null, range: null, limit: null, sel: '*', warn: null };
      const data = () => table === 'assessment_columns' ? cols : table === 'report_scores' ? rows : quarantined;
      const match = (row) => st.eq.every(([k, v]) => String(row[k]) === String(v))
        && (!st.in || st.in[1].some(v => String(row[st.in[0]]) === String(v)));
      const api = {
        select(sel) { st.sel = sel || '*'; return api; },
        order() { return api; },
        range(a, z) { st.range = [a, z]; return api; },
        limit(l) { st.limit = l; return api; },
        eq(k, v) { st.eq.push([k, v]); return api; },
        in(k, vs) { st.in = [k, vs]; return api; },
        maybeSingle() { const f = data().filter(match)[0]; return Promise.resolve({ data: f ? Object.assign({}, f) : null, error: null }); },
        update(patch) {
          const apply = (rowsHit) => {
            if (table === 'assessment_columns' && patch.max_mark != null) {
              /* the real guard: a maximum may not drop below a mark that exists */
              rowsHit.forEach(c => {
                const worst = rows.filter(r => String(r.column_id) === String(c.id) && Number(r.score) > Number(patch.max_mark) + 0.001);
                if (worst.length) { state.refused++; return; }
                Object.assign(c, patch);
              });
              return;
            }
            rowsHit.forEach(rw => Object.assign(rw, patch));
            state.writes++;
          };
          return {
            eq(k, v) { apply(data().filter(rw => String(rw[k]) === String(v))); return Promise.resolve({ data: null, error: null }); },
            in(k, vs) { const set = new Set(vs.map(String)); apply(data().filter(rw => set.has(String(rw[k])))); return Promise.resolve({ data: null, error: null }); },
            then(res) { apply(data().filter(match)); return Promise.resolve({ data: null, error: null }).then(res); }
          };
        },
        insert(payload) {
          state.writes++;
          const list = Array.isArray(payload) ? payload : [payload];
          if (table === 'score_quarantine') {
            for (const x of list) {
              const bad = Object.keys(x).filter(k => QUAR_COLS.indexOf(k) < 0);
              if (bad.length) { state.refused++; return Promise.resolve({ data: null, error: { message: 'column ' + table + '.' + bad[0] + ' does not exist' } }); }
            }
            list.forEach(x => quarantined.push(Object.assign({ quarantined_at: new Date().toISOString() }, x)));
            return Promise.resolve({ data: null, error: null });
          }
          list.forEach(x => rows.push(Object.assign({ id: 'n' + rows.length }, x)));
          return Promise.resolve({ data: null, error: null });
        },
        delete() {
          return {
            in(k, vs) {
              state.deletes++;
              const set = new Set(vs.map(String));
              const keep = data().filter(rw => !set.has(String(rw[k])));
              data().length = 0; keep.forEach(x => data().push(x));
              return Promise.resolve({ data: null, error: null });
            },
            eq(k, v) {
              state.deletes++;
              const keep = data().filter(rw => String(rw[k]) !== String(v));
              data().length = 0; keep.forEach(x => data().push(x));
              return Promise.resolve({ data: null, error: null });
            },
            is(k, v) {
              state.deletes++;
              const keep = data().filter(rw => rw[k] != null);
              data().length = 0; keep.forEach(x => data().push(x));
              return Promise.resolve({ data: null, error: null });
            },
            then(res) { return Promise.resolve({ data: null, error: null }).then(res); }
          };
        },
        then(res, rej) {
          state.reads++;
          let o = data().filter(match);
          if (st.range) o = o.slice(st.range[0], st.range[1] + 1);
          else if (st.limit) o = o.slice(0, st.limit);
          return Promise.resolve({ data: o.map(x => Object.assign({}, x)), error: null }).then(res, rej);
        }
      };
      return api;
    }
    return { db: { from: q }, state, cols, rows, quarantined, maxOf };
  }

  /* ============ 1. the tidy, with copies that all hold marks ================= */
  {
    const S = makeSchool({ learners: 50, copies: 16, copiesHoldMarks: true });
    const before = S.rows.length;
    window.SCData.newEpoch();
    const D = await SCRepair.dedupeMarks(S.db, { term: 'First', session: '2026/2027', dryRun: false });
    /* a second run must find nothing */
    window.SCData.newEpoch();
    const again = await SCRepair.dedupeMarks(S.db, { term: 'First', session: '2026/2027', dryRun: false });
    out.result = { deleted: D.deleted, binned: D.binned, message: D.message, rowsAfter: D.rowsAfter,
      before: before, writes: S.state.writes, deletes: S.state.deletes, refused: S.state.refused,
      binnedRows: S.quarantined.length, rowsAfterNow: S.rows.length,
      binColumns: [...new Set(S.quarantined.flatMap(x => Object.keys(x)))].sort(),
      binHasHeading: S.quarantined.every(x => x.heading === 'Assignment' || x.heading === 'Attendance' || x.heading === 'C/A1' || x.heading === 'C/A 2' || x.heading === 'CBT EXAM' || x.heading === 'Paper Exam'),
      binHasMax: S.quarantined.every(x => x.heading_max != null),
      secondRunDeleted: again.deleted };
  }

  /* ============ 2. deleting the copies instead of merging them ============== */
  {
    const S = makeSchool({ learners: 20, copies: 16, copiesHoldMarks: false });
    window.SCData.newEpoch();
    const dry = await SCRepair.purgeDuplicates(S.db, { term: 'First', session: '2026/2027', dryRun: true });
    const beforeRows = S.rows.length;
    const run = await SCRepair.purgeDuplicates(S.db, { term: 'First', session: '2026/2027' });
    const again = await SCRepair.purgeDuplicates(S.db, { term: 'First', session: '2026/2027', dryRun: true });
    out.purge = { dry: { empty: dry.emptyDeleted, copies: dry.copiesDeleted, merge: dry.needMerge.length },
      empty: run.emptyDeleted, copies: run.copiesDeleted, needMerge: run.needMerge.length,
      rowsBefore: beforeRows, rowsAfter: S.rows.length, attendanceLeft: S.cols.filter(c => c.name === 'Attendance').length,
      marksKept: S.rows.filter(x => String(x.column_id) === 'c6').length,
      secondRun: again.emptyDeleted + again.copiesDeleted, msg: run.message };
  }

  /* ============ 3. the maximum the database refused ========================= */
  {
    const S = makeSchool({ learners: 50, copies: 0, copiesHoldMarks: false });
    /* 44 marks sit at 10 in a column marked out of 10 */
    S.cols.push({ id: 'att10', name: 'Attendance', max_mark: 10, class: '', subject: 'ISLAMIC STUDIES', term: 'First', session: '2026/2027' });
    for (let w = 1; w <= 44; w++) S.rows.push({ id: 'a' + w, column_id: 'att10', student_id: 'u' + w, student_id_ref: 'ADM' + w, student_name: 'Learner ' + w, class: 'JSS 1', subject: 'ISLAMIC STUDIES', term: 'First', session: '2026/2027', score: 10 });
    window.SCData.newEpoch();
    const cap = await SCRepair.fixOverflowAndSetMax(S.db, { id: 'att10', newMax: 5, oldMax: 10, mode: 'cap' });
    const scoresAfterCap = S.rows.filter(r => String(r.column_id) === 'att10').map(r => Number(r.score));
    const maxAfterCap = S.maxOf('att10');

    /* rescale, on a fresh copy */
    const S2 = makeSchool({ learners: 10, copies: 0 });
    S2.cols.push({ id: 'att10', name: 'Attendance', max_mark: 10, class: '', subject: 'ISLAMIC STUDIES', term: 'First', session: '2026/2027' });
    [[1, 10], [2, 8], [3, 4], [4, 10], [5, 6]].forEach(([w, sc]) => S2.rows.push({ id: 'b' + w, column_id: 'att10', student_id: 'u' + w, student_id_ref: 'ADM' + w, student_name: 'Learner ' + w, class: 'JSS 1', subject: 'ISLAMIC STUDIES', term: 'First', session: '2026/2027', score: sc }));
    window.SCData.newEpoch();
    const resc = await SCRepair.fixOverflowAndSetMax(S2.db, { id: 'att10', newMax: 5, oldMax: 10, mode: 'rescale' });
    const rescaled = S2.rows.filter(r => String(r.column_id) === 'att10').map(r => Number(r.score)).sort((a, b) => a - b);

    /* leave */
    const S3 = makeSchool({ learners: 5, copies: 0 });
    S3.cols.push({ id: 'att10', name: 'Attendance', max_mark: 10, class: '', subject: 'ISLAMIC STUDIES', term: 'First', session: '2026/2027' });
    S3.rows.push({ id: 'c1x', column_id: 'att10', student_id: 'u1', student_id_ref: 'ADM1', student_name: 'L1', class: 'JSS 1', subject: 'S', term: 'First', session: '2026/2027', score: 10 });
    const writesBefore = S3.state.writes;
    window.SCData.newEpoch();
    const leave = await SCRepair.fixOverflowAndSetMax(S3.db, { id: 'att10', newMax: 5, oldMax: 10, mode: 'leave' });

    out.max = { cap: { changed: cap.changed, binned: cap.binned, ok: cap.ok, max: maxAfterCap, scores: [...new Set(scoresAfterCap)], readBack: cap.readBack },
      rescale: { changed: resc.changed, scores: rescaled, max: S2.maxOf('att10') },
      leave: { changed: leave.changed, writes: S3.state.writes - writesBefore, max: S3.maxOf('att10'), message: leave.message } };
  }

  /* ============ 4. the sheet audit stops counting footers as children ======= */
  {
    const html = '<table>'
      + '<tr><th>S/N</th><th>NAME</th><th>ADM</th><th>MATHS</th><th>ENGLISH</th><th>TOTAL</th><th>AVG</th><th>POS</th></tr>'
      + '<tr><td>1</td><td>Ada Obi</td><td>ADM1</td><td>70</td><td>60</td><td>130</td><td>65</td><td>1</td></tr>'
      + '<tr><td>2</td><td>Bola Ade</td><td>ADM2</td><td>—</td><td>50</td><td>50</td><td>25</td><td>2</td></tr>'
      + '<tr><td></td><td>0 of 18 (—)</td><td></td><td>1 of 18</td><td>0 of 18</td><td></td><td></td><td></td></tr>'
      + '<tr><td></td><td>SAT (AVERAGE)</td><td></td><td>12</td><td>11</td><td></td><td></td><td></td></tr>'
      + '</table>';
    const res = SCSheetAudit.auditBroadsheet({ html, roster: [{ full_name: 'Ada Obi', admission_no: 'ADM1', class: 'JSS 1' }, { full_name: 'Bola Ade', admission_no: 'ADM2', class: 'JSS 1' }], register: ['MATHS', 'ENGLISH'] });
    out.audit = { learners: res.stats.learners, ignored: res.parsed ? res.parsed.ignored : null,
      texts: res.findings.map(f => f.text), count: res.findings.length,
      nonNumericForDash: res.findings.filter(f => /is not a number/.test(f.text) && /Bola Ade \/ MATHS/.test(f.text)).length };
  }

  return out;
 } catch (e) { return { __err: String(e && e.stack || e) }; }
});

console.log('DEBUG keys: ' + Object.keys(r || {}).join(','));
if (r && r.__err) console.log('DEBUG err: ' + r.__err);
console.log('\n1. THE TIDY: ONE REQUEST PER 200 ROWS, AND THE BIN IS REAL');
{
  const o = r.result;
  ok(o.deleted > 700, 'the duplicate rows were retired (' + o.deleted + ')', o.deleted);
  ok(o.binnedRows === o.deleted, 'and EVERY one of them is in the recycle bin first (' + o.binnedRows + ' of ' + o.deleted + ')');
  ok(o.refused === 0, 'the bin accepted every insert — no invented column names (' + o.__refused + ' refusal(s))');
  ok(o.binColumns.indexOf('heading') >= 0 && o.binColumns.indexOf('column_id') < 0,
    'the bin rows carry the table’s own columns (heading, heading_max…), not column_id/column_name', o.binColumns);
  ok(o.binHasHeading && o.binHasMax, 'each held row names the heading it came from and its maximum');
  const perRow = (o.writes + o.deletes);
  ok(perRow < 200, 'it took ' + perRow + ' write request(s) for ' + o.deleted + ' rows, not one per row (' + (o.deleted) + ' would have been the old way)');
  ok(o.secondRunDeleted === 0, 'a second run finds nothing to retire (' + o.secondRunDeleted + ')');
}

console.log('\n2. DELETING THE DUPLICATE HEADINGS INSTEAD OF MERGING THEM');
{
  const p2 = r.purge;
  ok(p2.dry.empty + p2.dry.copies === 16, 'the dry run finds all 16 copies deletable (' + (p2.dry.empty + p2.dry.copies) + ')');
  ok(p2.dry.merge === 0, 'and none of them needs a merge (' + p2.dry.merge + ')');
  ok(p2.attendanceLeft === 1, 'after the press there is exactly ONE Attendance heading (' + p2.attendanceLeft + ')');
  ok(p2.marksKept === 20, 'every learner kept their attendance mark (' + p2.marksKept + ')');
  ok(p2.secondRun === 0, 'a second run finds nothing to delete — the fault cannot come back (' + p2.secondRun + ')');
  ok(/removed/.test(p2.msg), 'and the report says what it removed', p2.msg);
}

console.log('\n3. THE MAXIMUM THE DATABASE REFUSED (10 → 5 WITH 44 MARKS AT 10)');
{
  const m = r.max;
  ok(m.cap.changed === 44, 'the cap brought all 44 marks down (' + m.cap.changed + ')');
  ok(m.cap.scores.length === 1 && m.cap.scores[0] === 5, 'every one of them now reads 5 (' + JSON.stringify(m.cap.scores) + ')');
  ok(m.cap.binned === 44, 'and all 44 original figures are in the recycle bin (' + m.cap.binned + ')');
  ok(m.cap.max === 5 && m.cap.readBack === 5, 'the maximum is 5, and it was READ BACK from the database (' + m.cap.readBack + ')');
  ok(m.rescale.scores.join(',') === '3,4,4,5,5', 'rescale halves what is over the line (10→5, 8→4, 6→3) and leaves the 4 alone (' + m.rescale.scores.join(',') + ')');
  ok(m.rescale.max === 5, 'and the maximum follows (' + m.rescale.max + ')');
  ok(m.leave.changed === 0 && m.leave.writes === 0 && m.leave.max === 10, '“leave it alone” writes nothing at all (' + m.leave.writes + ' write(s))');
}

console.log('\n4. THE SHEET AUDIT STOPS INVENTING LEARNERS');
{
  const a = r.audit;
  ok(a.learners === 2, 'only the two real learners are counted (' + a.learners + ')');
  ok(a.ignored === 2, 'the two summary rows are read and deliberately ignored (' + a.ignored + ')');
  ok(!a.texts.some(t => /0 of 18|SAT \(AVERAGE\)/.test(t)), 'no footer row is reported as a learner on the wrong roster', a.texts);
  ok(a.nonNumericForDash === 0, 'a dash is “no mark yet”, not “is not a number”');
  ok(a.texts.filter(t => /is not a number/.test(t)).length === 0, 'and no blank cell is a finding at all (' + a.texts.filter(t => /is not a number/.test(t)).length + ')');
}

ok(errs.length === 0, 'no page error during any of it', errs.slice(0, 3));

await b.close(); srv.close();
console.log('\n' + (fail ? 'THE HOUR, THE BIN AND THE MAXIMUM — ' + fail + ' failed, ' + pass + ' passed' : 'THE HOUR, THE BIN AND THE MAXIMUM OK — ' + pass + ' passed, 0 failed'));
process.exit(fail ? 1 : 0);
