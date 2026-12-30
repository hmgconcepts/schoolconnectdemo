/* t167 — ROUND 110 (items 4 and 1). "ONE CLICK BESIDE THE THING THAT IS WRONG."

   Two screens, one contract: the school should never be told what is wrong without being
   handed the single press that fixes that exact thing.

   1. 🧹 EMPTYING THE RECYCLE BIN (item 16/4). The bin reached 426,664 rows — ten times the
      whole school, 38 % of a metered egress bill. Emptying it used to mean reading it.
      This measures the replacement: deleting BY FILTER, with counts and no rows, keeping
      the newest N and the last N days, never touching a report card, and reporting exactly
      what was kept and why. It also proves the second press deletes nothing.

   2. 🚀 BULK PUSH CBT (item 1). The batch audit named every exam's verdict and then gave
      one button for the whole batch, so a school with three faults could not tell which
      press fixed which row. Every row now carries its own repair — and this measures that
      the repair changes THAT exam and no other.

   Run: node tools/verification/t167-the-bin-and-the-row.mjs
*/
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';
import http from 'http';

const ROOT = process.argv[2] || '/home/user/repos/schoolconnect';
process.chdir(ROOT);
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('  PASS ' + l); } else { fail++; console.log('  FAIL ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x).slice(0, 600))); } };

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(String(q.url || '/').split('?')[0]);
  if (p === '/') p = '/report-cards.html';
  const f = path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('nope'); }
  r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(r);
});
await new Promise(r => srv.listen(0, '0.0.0.0', r));
const url = 'http://127.0.0.1:' + srv.address().port + '/report-cards.html';

const b = await chromium.launch({ args: ['--no-sandbox'] });
const page = await b.newPage();
const errs = [];
page.on('pageerror', e => errs.push(String(e.message || e).slice(0, 200)));
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(900);

/* ============================ 1. the recycle bin ============================ */
const SEED_BIN = ({ rows, oldDays, recentDays, restored }) => {
  window.__rowsRead = 0;
  window.__deletes = [];
  const bin = [];
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  for (let i = 0; i < rows; i++) {
    /* a long tail of old rows, plus a recent handful, plus two already restored */
    const age = i < recentDays ? 2 + (i % 20) : oldDays + (i % 400);
    bin.push({ id: 'q' + i, score: (i % 40) + 1, quarantined_at: iso(now - age * 86400000), restored_at: null, heading: 'Assignment · 7TGR8(10)' });
  }
  for (let i = 0; i < restored; i++) bin.push({ id: 'r' + i, score: 5, quarantined_at: iso(now - 900 * 86400000), restored_at: iso(now - 500 * 86400000) });
  window.__DB = {
    score_quarantine: bin,
    report_scores: [{ id: 's1', column_id: 'c1', student_id: 'st1', score: 8, class: 'JSS 1', subject: 'Mathematics', term: 'First Term', session: '2026/2027' }],
    assessment_columns: [{ id: 'c1', name: 'C/A 1', class: '*', term: 'First Term', session: '2026/2027', max_mark: 10 }],
    students: [], subjects: [], school_settings: [{ id: 1 }]
  };
  const chainFor = (table) => {
    let filters = [];
    let cols = '*', head = false, op = null;
    const rowsMatching = () => (window.__DB[table] || []).filter(r => filters.every(f => f(r)));
    const chain = {
      select(c, opts) { cols = c; if (opts && opts.head) head = true; return chain; },
      order() { return chain; }, limit() { return chain; }, range() { return chain; }, or() { return chain; },
      eq(c, v) { filters.push(r => String(r[c]) === String(v)); return chain; },
      neq(c, v) { filters.push(r => String(r[c]) !== String(v)); return chain; },
      is(c, v) { filters.push(r => (v === null ? r[c] == null : r[c] === v)); return chain; },
      lt(c, v) { filters.push(r => String(r[c] || '') < String(v)); return chain; },
      in(c, vs) { const s = new Set((vs || []).map(String)); filters.push(r => s.has(String(r[c]))); return chain; },
      gte() { return chain; }, lte() { return chain; }, ilike() { return chain; },
      single: async () => ({ data: rowsMatching()[0] || null, error: null }),
      maybeSingle: async () => ({ data: rowsMatching()[0] || null, error: null }),
      insert() { op = 'insert'; return chain; },
      upsert() { op = 'upsert'; return chain; },
      update() { op = 'update'; return chain; },
      delete() { op = 'delete'; return chain; },
      then(res) {
        const fin = () => {
          if (op === 'delete') {
            const victims = new Set(rowsMatching().map(r => r.id));
            window.__DB[table] = (window.__DB[table] || []).filter(r => !victims.has(r.id));
            window.__deletes.push({ table, n: victims.size, filters: filters.length });
            return { data: null, error: null, count: victims.size };
          }
          const rows = rowsMatching();
          if (head) return { data: null, error: null, count: rows.length };
          window.__rowsRead += rows.length;
          return { data: rows, error: null, count: rows.length };
        };
        return Promise.resolve(res ? res(fin()) : fin());
      }
    };
    return chain;
  };
  window.sb = { from(t) { if (!window.__DB[t]) window.__DB[t] = []; return chainFor(t); },
    rpc: async () => ({ data: null, error: { message: 'fixture: no server functions' } }) };
  window.SC_PROFILE = { id: 'u1', full_name: 'Admin', role: 'admin', status: 'approved' };
  try { if (window.RC) { RC._role = 'admin'; } } catch (_) { }
  try { if (window.toast) { } } catch (_) { }
};

console.log('\n1. 🧹 Emptying the bin deletes by filter — it never downloads what it deletes');
{
  await page.evaluate(SEED_BIN, { rows: 4000, oldDays: 400, recentDays: 30, restored: 3 });
  const stale = await page.evaluate(() => window.__DB.score_quarantine.length);
  const seen = await page.evaluate(async () => {
    const p = await RC.binPreview(30, 500);
    return { p, rowsRead: window.__rowsRead };
  });
  ok(seen.p && !seen.p.error, 'the bin can be counted before anything is deleted', seen.p && seen.p.error);
  ok(seen.p.total === stale, 'the total is the real one', { total: seen.p.total, want: stale });
  ok(seen.p.candidate > 0 && seen.p.candidate < seen.p.total,
    'and "past the floors" is a smaller number than the total — a bin that can be emptied is still a bin',
    { total: seen.p.total, candidate: seen.p.candidate });
  ok(seen.rowsRead === 0, 'THE COUNT DOWNLOADED NO ROWS (head:true)', { rowsRead: seen.rowsRead });

  const out = await page.evaluate(async () => {
    const r = await RC.emptyQuarantine(30, 500);
    return { r, left: window.__DB.score_quarantine.length, deletes: window.__deletes.slice(), rowsRead: window.__rowsRead };
  });
  ok(out.r && out.r.deleted > 0, 'the press deleted the old part of the bin', out.r && out.r.deleted);
  /* what is left in the bin is on purpose: the newest N, the last N days, and the
     restored rows. What the press reports as "left" is what is still PAST the floors. */
  ok(out.r.left === 0, 'it reports nothing left past the floors', { left: out.r.left });
  ok(out.left === stale - out.r.deleted, 'and the bin holds exactly what it kept', { left: out.left, kept: stale - out.r.deleted });
  ok(out.rowsRead === 0, 'the delete downloaded no rows either — only counts came back', { rowsRead: out.rowsRead });
  ok(out.deletes.length >= 1 && out.deletes.every(d => d.table === 'score_quarantine'),
    'every delete was on the bin, and nothing else', out.deletes);
  const survivors = await page.evaluate(() => window.__DB.score_quarantine.map(r => ({ id: r.id, restored: r.restored_at, at: r.quarantined_at })));
  const keptRestored = survivors.filter(s => s.restored).length;
  ok(keptRestored === 3, 'a row that was already restored is never touched', { kept: keptRestored });
  const recentKept = survivors.filter(s => !s.restored && (Date.now() - Date.parse(s.at)) < 29 * 86400000).length;
  ok(recentKept > 0, 'and the last 30 days are still in the bin', { recentKept });
  const cards = await page.evaluate(() => window.__DB.report_scores.length);
  ok(cards === 1, 'not one report card row was touched', { cards });

  const second = await page.evaluate(async () => {
    const r = await RC.emptyQuarantine(30, 500);
    return { r, rowsRead: window.__rowsRead };
  });
  ok(second.r.deleted === 0, 'a second press deletes nothing — the floors are already respected', second.r.deleted);
  ok(second.rowsRead === 0, 'and it still downloads nothing', second.rowsRead);
}

console.log('\n2. 🚀 Every row of the CBT batch carries its own single press');
{
  const src = fs.readFileSync(path.join(ROOT, 'assets/js/report-engine.js'), 'utf8');
  ok(/One click<\/th>/.test(src), 'the audit table has a column for the press that fixes the row');
  /* the row builder emits one button per verdict, each naming its own kind */
  for (const [kind, what] of [['heading', 'a missing heading'], ['column', 'a contested cell'], ['results', 'an exam with no results'], ['prep', 'a rehearsal']]) {
    const n = (src.match(new RegExp("\\\\'" + kind + "\\\\'", 'g')) || []).length;
    ok(n >= 1, 'and ' + what + ' is offered its own repair (' + kind + ')', { kind, n });
  }
  ok(/async fixCBTExamRow\(id, kind\)/.test(src), 'the per-row repair has one entry point, not four copies');

  const res = await page.evaluate(async () => {
    const exams = [
      { id: 'e1', code: 'CBT-1', title: 'Maths', class: 'JSS 1', subject: 'Mathematics', term: 'First Term', session: '2026/2027', report_column: 'CBT EXAM', assessment_type: 'exam' },
      { id: 'e2', code: 'CBT-2', title: 'English', class: 'JSS 1', subject: 'English Language', term: 'First Term', session: '2026/2027', report_column: 'CBT EXAM', assessment_type: 'exam' }
    ];
    window.ReportEngine._bulkCBT = { exams: exams.map(e => Object.assign({}, e)), columns: [{ id: 'c9', name: 'CBT EXAM', max_mark: 20, class: '*' }], filtered: exams };
    window.__audits = 0;
    const realAudit = window.ReportEngine.auditBulkCBT;
    window.ReportEngine.auditBulkCBT = async () => { window.__audits++; return { stubbed: true }; };
    window.__DB.cbt_exams = exams.map(e => Object.assign({}, e));
    const chain = (t) => {
      let filt = [], payload = null, op = null;
      const ch = {
        select() { return ch; }, order() { return ch; }, limit() { return ch; }, range() { return ch; },
        eq(c, v) { filt.push(r => String(r[c]) === String(v)); return ch; },
        update(v) { payload = v; op = 'update'; return ch; },
        delete() { op = 'delete'; return ch; },
        then(r2) {
          const hit = (window.__DB[t] || []).filter(x => filt.every(f => f(x)));
          if (op === 'update') hit.forEach(x => Object.assign(x, payload));
          return Promise.resolve(r2 ? r2({ data: op === 'update' ? hit.map(x => ({ id: x.id })) : null, error: null }) : {});
        }
      };
      return ch;
    };
    const prev = window.sb;
    window.sb = { from(t) { if (!window.__DB[t]) window.__DB[t] = []; return chain(t); }, rpc: prev.rpc };
    window.ReportEngine.sb = window.sb;
    let out = null, err = '';
    try { out = await window.ReportEngine.fixCBTExamRow('e2', 'column'); } catch (e) { err = String(e && e.message || e); }
    window.ReportEngine.auditBulkCBT = realAudit;
    window.sb = prev;
    return { out, err, audits: window.__audits, exams: window.__DB.cbt_exams.map(e => e.code + ' → ' + e.report_column), cards: window.__DB.report_scores.length };
  });
  ok(!res.err, 'the row repair ran without throwing', res.err);
  ok(res.out && res.out.ok, 'and it reports success', res.out);
  ok(res.exams[1] === 'CBT-2 → CBT EXAM · CBT-2', 'it gave THAT exam its own destination', res.exams);
  ok(res.exams[0] === 'CBT-1 → CBT EXAM', 'and left the other exam exactly as it was', res.exams);
  ok(res.audits === 1, 'it re-ran the audit, so the verdict the school reads next is fresh', { audits: res.audits });
  ok(res.cards === 1, 'it wrote no mark', { cards: res.cards });
}

await b.close();
srv.close();
if (errs.length) console.log('\npage errors: ' + errs.slice(0, 4).join(' | '));
console.log('\n' + (fail ? 'THE BIN AND THE ROW FAILED' : 'THE BIN AND THE ROW OK') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
