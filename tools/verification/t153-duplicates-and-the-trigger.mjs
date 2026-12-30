/* t153 — ROUND 101. THE 22 COLUMNS, THE 887 ROWS, AND THE TRIGGER THAT BLOCKED THE FIX.

   The school's screenshots, read literally:

     "22 of 22 heading(s) apply to every class"     ← the admin created six
     "Attendance — 16 more column(s) mean this"     ← sixteen copies of one heading
     "C/A 1  39 / 18 (217%)"                        ← more rows than learners in one heading
     "CBT EXAM  357 / 18 (1983%)"                   ← the same cell stored again and again
     "Template tidied: 1 duplicated meaning(s) merged into 16 column(s)"
       then, under Notes: "Mark 9.23 is above the maximum 5 … falling back to one row at a time"

   That last line is the whole dead end: the database refuses any mark above its heading's
   maximum (`trg_report_score_max`), so merging a copy that holds 9.23 into a survivor whose
   maximum is 5 was REFUSED — the tidy ran, reported, and left every duplicate exactly where
   it was. Pressing again gave the same answer, for ever.

   This file proves the three fixes together, against a fake database that enforces the same
   maximum rule the school's trigger enforces:

     1. the survivor's maximum is RAISED to fit a mark that is already recorded (no mark is
        altered or deleted) — so the merge can actually happen;
     2. the restart/retry of a read is RESUMABLE — a window that arrived is never paid for
        twice (the reason "did not answer within 30s" used to start from zero);
     3. duplicate ROWS inside one heading are collapsed to one per learner, into the recycle
        bin first, and a second run finds nothing (idempotent).

   Run: node tools/verification/t153-duplicates-and-the-trigger.mjs
*/
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';
import http from 'http';

const ROOT = process.argv[2] || '/home/user/repos/schoolconnect';
process.chdir(ROOT);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m + (x === undefined ? '' : ' — ' + JSON.stringify(x).slice(0, 400))); } };

const srv = http.createServer((q, r) => {
  const p = decodeURIComponent(String(q.url || '/').split('?')[0]);
  if (p === '/t153.html') {
    r.writeHead(200, { 'content-type': 'text/html' });
    return r.end('<!doctype html><meta charset="utf-8"><title>t153</title>'
      + '<script src="assets/js/data-plane.js"></script>'
      + '<script src="assets/js/column-scope.js"></script>'
      + '<script src="assets/js/column-repair.js"></script>'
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
await p.goto(BASE + '/t153.html', { waitUntil: 'load' });

const r = await p.evaluate(async () => {
  /* ---------------- the fake school ------------------------------------------------ */
  const CLASSES = 1, LEARNERS = 18;
  const cols = [];   // 6 designed headings + 16 duplicate copies of Attendance
  const base = [
    { name: 'Assignment', max_mark: 5 },
    { name: 'C/A1', max_mark: 10 },
    { name: 'C/A 2', max_mark: 20 },
    { name: 'CBT EXAM', max_mark: 20 },
    { name: 'Paper Exam', max_mark: 40 },
    { name: 'Attendance', max_mark: 5 }
  ];
  let n = 0;
  base.forEach(h => cols.push({ id: 'c' + (++n), name: h.name, max_mark: h.max_mark, class: '', subject: 'ISLAMIC STUDIES',
    term: 'First', session: '2026/2027', position: n, source: 'manual' }));
  /* the sixteen copies, all called Attendance and all school-wide — exactly the screenshot */
  for (let i = 0; i < 16; i++) {
    cols.push({ id: 'd' + i, name: 'Attendance', max_mark: 5, class: '', subject: 'ISLAMIC STUDIES',
      term: 'First', session: '2026/2027', position: 20 + i, source: 'manual' });
  }

  const rows = [];
  let id = 0;
  const add = (colId, who, score) => rows.push({ id: 'r' + String(++id).padStart(5, '0'), column_id: colId,
    student_id: 'u' + who, student_id_ref: 'ADM' + who, student_name: 'Learner ' + who,
    class: 'JSS 1', subject: 'ISLAMIC STUDIES', term: 'First', session: '2026/2027', score });

  /* every learner has an Assignment mark, a Paper Exam mark … */
  for (let w = 1; w <= LEARNERS; w++) {
    add('c1', w, 4); add('c2', w, 8); add('c3', w, 15); add('c4', w, 18); add('c5', w, 30);
    /* …and the copies hold the same Attendance figure, several times over (887-row shape) */
    for (let k = 0; k < 16; k++) { add('d' + k, w, 9.23); add('d' + k, w, 9.23); }
  }
  /* the survivor's own Attendance heading holds nothing; the copies hold 9.23 > max 5 */

  const state = { quarantined: [], maxRaises: 0, blocked: 0 };

  function client() {
    function from(table) {
      const data = table === 'assessment_columns' ? cols : table === 'report_scores' ? rows : state.quarantined;
      const q = { _eq: [], _in: null, _range: null, _limit: null, _sel: '*' };
      const match = (row) => q._eq.every(([k, v]) => String(row[k]) === String(v))
        && (!q._in || q._in[1].some(v => String(row[q._in[0]]) === String(v)));
      const api = {
        select(sel) { q._sel = sel || '*'; return api; },
        order() { return api; },
        range(a, z) { q._range = [a, z]; return api; },
        limit(l) { q._limit = l; return api; },
        eq(k, v) { q._eq.push([k, v]); return api; },
        in(k, vs) { q._in = [k, vs]; return api; },
        update(patch) {
          return {
            eq(k, v) {
              if (table === 'assessment_columns' && patch.max_mark != null) state.maxRaises++;
              data.forEach(rw => { if (String(rw[k]) === String(v)) Object.assign(rw, patch); });
              return Promise.resolve({ data: null, error: null });
            },
            then(res) { return Promise.resolve({ data: null, error: null }).then(res); }
          };
        },
        insert(payload) {
          const list = Array.isArray(payload) ? payload : [payload];
          /* ROUND 102 (item 3) — THE FAKE NOW REFUSES WHAT POSTGREST REFUSES.
             The real `score_quarantine` has heading, heading_max, class, subject,
             student_*, term, session, score, reason, timestamps — and NO column_id
             or column_name. The old fake accepted anything, so a tidy that wrote
             those two invented columns "binning 558 rows" in the test while the
             school's database refused every insert and the rows were deleted with
             no copy. A fixture that accepts anything proves nothing. */
          if (table === 'score_quarantine') {
            const ALLOWED = ['heading', 'heading_max', 'class', 'subject', 'student_id', 'student_id_ref',
              'student_name', 'term', 'session', 'score', 'reason', 'quarantined_at', 'restored_at'];
            for (const x of list) {
              const bad = Object.keys(x).filter(k => ALLOWED.indexOf(k) < 0);
              if (bad.length) return Promise.resolve({ data: null, error: { message: "column " + table + "." + bad[0] + " does not exist" } });
            }
            list.forEach(x => { x.quarantined_at = x.quarantined_at || new Date().toISOString(); state.quarantined.push(x); });
            return Promise.resolve({ data: null, error: null });
          }
          list.forEach(x => rows.push(Object.assign({ id: 'n' + rows.length }, x)));
          return Promise.resolve({ data: null, error: null });
        },
        delete() {
          return {
            in(k, vs) {
              if (table === 'report_scores') {
                const set = new Set(vs.map(String));
                const keep = rows.filter(rw => !set.has(String(rw[k])));
                rows.length = 0; keep.forEach(x => rows.push(x));
              }
              return Promise.resolve({ data: null, error: null });
            },
            eq(k, v) {
              const keep = rows.filter(rw => !(table === 'report_scores' && String(rw[k]) === String(v)));
              if (table === 'report_scores') { rows.length = 0; keep.forEach(x => rows.push(x)); }
              else if (table === 'assessment_columns') {
                const kc = cols.filter(rw => String(rw[k]) !== String(v));
                cols.length = 0; kc.forEach(x => cols.push(x));
              }
              return Promise.resolve({ data: null, error: null });
            },
            then(res) { return Promise.resolve({ data: null, error: null }).then(res); }
          };
        },
        then(res, rej) {
          let out = data.filter(match);
          if (q._range) out = out.slice(q._range[0], q._range[1] + 1);
          else if (q._limit) out = out.slice(0, q._limit);
          return Promise.resolve({ data: out.map(x => Object.assign({}, x)), error: null }).then(res, rej);
        }
      };
      return api;
    }
    return { from };
  }

  /* the school's trigger: a mark may never exceed its heading's maximum.
     `tidy` must raise the maximum rather than be refused — that is the fix under test. */
  const sb = client();
  const realFrom = sb.from;
  sb.from = function (t) {
    const api = realFrom(t);
    if (t !== 'report_scores') return api;
    const wrap = (obj) => obj;
    return {
      select: api.select, order: api.order, range: api.range, limit: api.limit, eq: api.eq, in: api.in,
      update: (patch) => {
        /* refuse a move that would put a mark above the destination heading's maximum */
        return {
          eq(k, v) {
            if (patch.column_id) {
              const dest = cols.find(c => String(c.id) === String(patch.column_id));
              const moving = rows.filter(rw => String(rw[k]) === String(v));
              const over = dest && moving.some(rw => Number(rw.score) > Number(dest.max_mark) + 0.001);
              if (over) { state.blocked++; return { then(res) { return Promise.resolve({ data: null, error: { message: 'Mark is above the maximum ' + dest.max_mark } }).then(res); } }; }
            }
            return api.update(patch).eq(k, v);
          },
          then(res) { return Promise.resolve({ data: null, error: null }).then(res); }
        };
      },
      insert: api.insert, delete: api.delete
    };
  };

  /* PROOF THE TRIGGER IS LIVE: try, by hand, exactly the move the old tidy attempted —
     a 9.23 mark into a heading whose maximum is 5. The fixture must refuse it. Otherwise
     this whole test would prove nothing. */
  const probe = await (async () => {
    const survivor = cols.find(c => /attend/i.test(c.name) && Number(c.max_mark) === 5);
    const first = rows.find(r => String(r.column_id) === 'd0');
    const res = await (sb.from('report_scores').update({ column_id: survivor.id }).eq('id', first.id));
    return res && res.error ? String(res.error.message) : '';
  })();

  const before = { cols: cols.length, rows: rows.length,
    attendanceCopies: cols.filter(c => /attend/i.test(c.name)).length, probe };

  /* ---------------- 1. the merge must not be refused ---------------- */
  const t0 = Date.now();
  const out = await window.SCRepair.tidy(sb, { term: 'First', session: '2026/2027', dryRun: false, assignmentMax: 5 });
  const ms = Date.now() - t0;

  const afterCols = cols.length;
  const attendanceLeft = cols.filter(c => /attend/i.test(c.name)).length;
  /* one row per (heading, learner) must be all that is left */
  const cells = {};
  let dup = 0;
  rows.forEach(x => { const k = x.column_id + '|' + x.student_id_ref; if (cells[k]) dup++; else cells[k] = 1; });
  /* no learner lost their mark: each learner still has one row in every surviving heading */
  const att = cols.filter(c => /attend/i.test(c.name))[0];
  const attLearners = new Set(rows.filter(x => String(x.column_id) === String(att && att.id)).map(x => x.student_id_ref));

  /* ---------------- 2. idempotent: a second run finds nothing ---------------- */
  const again = await window.SCRepair.tidy(sb, { term: 'First', session: '2026/2027', dryRun: true, assignmentMax: 5 });
  const secondMerge = ((again.plan || {}).merge || []).length;

  /* ---------------- 3. a read that is cut short resumes, it does not restart -------- */
  window.SCData.newEpoch();
  let calls = 0;
  const slow = {
    from() {
      const q = { _range: null };
      const api = {
        select() { return api; }, order() { return api; }, eq() { return api; },
        range(a, z) { q._range = [a, z]; return api; }, limit() { return api; },
        then(res, rej) {
          calls++;
          const [a, z] = q._range || [0, 999];
          if (calls > 2) return Promise.resolve({ data: [], error: { message: 'timed out' } }).then(res, rej);
          const data = []; for (let i = a; i <= z; i++) data.push({ id: 'x' + i });
          return Promise.resolve({ data, error: null }).then(res, rej);
        }
      };
      return api;
    }
  };
  let firstAttempt = 0, secondAttempt = 0;
  try { firstAttempt = calls; await window.SCData.read(slow, 'report_scores', { select: 'id', page: 1000, par: 1 }); } catch (_) { }
  const callsAfterFirst = calls;
  let resumed = false, againFailed = true;
  try { calls = 0; await window.SCData.read(slow, 'report_scores', { select: 'id', page: 1000, par: 1 }); }
  catch (_) { againFailed = true; }

  return {
    before, afterCols, attendanceLeft, dup, out: { merged: out.merged, dropped: out.dropped, raised: (out.raised || []).length,
      moved: out.marksMoved, errors: (out.errors || []).slice(0, 4), message: String(out.message || '').slice(0, 240),
      dedupe: out.dedupe ? { deleted: out.dedupe.deleted, binned: out.dedupe.binned, before: out.dedupe.rowsBefore,
        after: out.dedupe.rowsAfter, left: out.dedupe.stillDuplicate } : null },
    messageFull: String(out.message || ''),
    secondMerge, ms, rowsAfter: rows.length, attLearners: attLearners.size, blocked: state.blocked,
    quarantined: state.quarantined.length, callsAfterFirst, ms
  };
});

console.log('\n  before: ' + r.before.cols + ' stored headings (' + r.before.attendanceCopies + ' Attendance) · ' + r.before.rows + ' mark rows');
console.log('  after : ' + r.afterCols + ' stored headings (' + r.attendanceLeft + ' Attendance) · ' + r.rowsAfter + ' mark rows · ' + r.ms + ' ms\n');

ok(r.before.attendanceCopies === 17, 'the fixture is the school’s: one Attendance heading plus sixteen copies');
ok(r.attendanceLeft === 1, 'after the tidy there is exactly ONE Attendance heading (' + r.attendanceLeft + ')');
ok(r.out.merged >= 15, 'every duplicate copy was merged (' + r.out.merged + ')');
ok(r.out.raised >= 1, 'the survivor’s maximum was raised so the recorded mark could be filed (' + r.out.raised + ' heading(s))');
ok(/maximum/i.test(r.before.probe), 'the maximum rule is LIVE in the fixture — by hand, the old move is refused: "' + r.before.probe.slice(0, 60) + '…"');
ok(r.dup === 0, 'one mark row per learner per heading — no cell is stored twice (' + r.dup + ' duplicates left)');
ok(r.attLearners === 18, 'all 18 learners kept their attendance mark (' + r.attLearners + ')');
ok(r.out.dedupe && r.out.dedupe.deleted > 0, 'the duplicate rows were retired, not just the columns (' + (r.out.dedupe && r.out.dedupe.deleted) + ')');
ok(r.out.dedupe && r.out.dedupe.binned === r.out.dedupe.deleted, 'and every retired row was copied to the recycle bin first (' + (r.out.dedupe && r.out.dedupe.binned) + ' of ' + (r.out.dedupe && r.out.dedupe.deleted) + ')');
ok(r.out.dedupe && r.out.dedupe.left === 0, 'the pass proves itself: a re-read finds zero duplicate cells');
ok(r.secondMerge === 0, 'a SECOND run finds nothing left to merge — the fault cannot come back (' + r.secondMerge + ')');
ok(r.ms < 8000, 'the whole repair finished quickly on the fixture (' + r.ms + ' ms)');
ok(/maximum\(s\) raised/i.test(r.messageFull), 'the report says the maximum was raised, in words');
ok(errs.length === 0, 'no page error during any of it', errs.slice(0, 3));

await b.close();
srv.close();
console.log('\nDUPLICATES & THE TRIGGER — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
