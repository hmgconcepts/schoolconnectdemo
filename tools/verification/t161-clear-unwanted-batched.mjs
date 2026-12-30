/* t161 — ROUND 109 (item 15). "🗑 CLEAR UNWANTED SCORES (WHOLE CLASS): ENDLESS."

   The press was not wrong, it was one request per mark: the recycle bin took each mark
   with its own INSERT, and the delete took each mark with its own DELETE. A class with
   600 unwanted marks therefore cost 1,200 round trips *after* the re-reads, and on the
   school's link that is a press that never comes back.

   This suite measures the two properties that make it a press instead of a wait:

     1. BATCHED    — the requests sent to the database are a small fraction of the marks
                     moved (a hundred rows per request), and every mark is still in the
                     recycle bin afterwards (nothing is destroyed to save a request);
     2. BOUNDED    — the press has a ceiling. Given a ceiling it cannot finish inside, it
                     stops *between steps*, keeps what it did, says so in words, and the
                     same button continues from there — with zero writes on the marks it
                     has already dealt with (a rerun never repeats itself).

   Run: node tools/verification/t161-clear-unwanted-batched.mjs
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
const errs = [];
const TERM = 'First Term', SESS = '2026/2027';

const SEED = ({ TERM, SESS, LEARNERS, MACHINE, KEEP, LATENCY }) => {
  const classes = ['JSS 1'];
  const students = [];
  for (let i = 1; i <= LEARNERS; i++) students.push({ id: 'st' + i, full_name: 'Learner ' + i, admission_no: 'ADM/' + i, class: 'JSS 1', status: 'active', department: '' });
  const columns = [
    { id: 'kCA', name: 'C/A 1', class: '', subject: '*', term: TERM, session: SESS, max_mark: 10, position: 0, source: 'manual' },
    { id: 'kEX', name: 'EXAM', class: '', subject: '*', term: TERM, session: SESS, max_mark: 40, position: 1, source: 'manual' }
  ];
  for (let m = 1; m <= MACHINE; m++) columns.push({ id: 'mk' + m, name: 'Assignment · 7TGR8(' + m + ')', class: '', subject: '*', term: TERM, session: SESS, max_mark: 10, position: 90 + m, source: 'auto' });
  const scores = [];
  let n = 0;
  /* marks the school typed, under headings it designed: these must survive untouched */
  students.slice(0, KEEP).forEach((st, i) => {
    scores.push({ id: 'r' + (++n), column_id: 'kCA', student_id: st.id, student_id_ref: st.admission_no, student_name: st.full_name, class: 'JSS 1', subject: 'Mathematics', term: TERM, session: SESS, score: 7 + (i % 3) });
    scores.push({ id: 'r' + (++n), column_id: 'kEX', student_id: st.id, student_id_ref: st.admission_no, student_name: st.full_name, class: 'JSS 1', subject: 'Mathematics', term: TERM, session: SESS, score: 30 + (i % 5) });
  });
  /* the unwanted ones: every learner, every machine-made heading */
  for (let m = 1; m <= MACHINE; m++) {
    students.forEach((st, i) => {
      scores.push({ id: 'r' + (++n), column_id: 'mk' + m, student_id: st.id, student_id_ref: st.admission_no, student_name: st.full_name, class: 'JSS 1', subject: 'Mathematics', term: TERM, session: SESS, score: 5 + (i % 4) });
    });
  }
  window.__DB = {
    students, assessment_columns: columns, report_scores: scores,
    classes: classes.map(c => ({ name: c })),
    subjects: [{ name: 'Mathematics' }, { name: 'English Language' }],
    school_settings: [{ id: 1 }], report_cards: [], report_comments: [], attendance: [],
    affective_traits: [], psychomotor_traits: [], student_term_metrics: [], results: [],
    score_quarantine: [], assignments: [], cbt_exams: [], cbt_results: [], academic_periods: [],
    class_teachers: [], departments: [], fee_payments: [], subject_classes: [], timetable: []
  };
  /* every request that reaches `then` — the meter the school pays by */
  window.__req = 0;
  window.__log = [];
  const chainFor = (table) => {
    let rows = window.__DB[table].map(x => Object.assign({}, x));
    let op = null, payload = null, ins = null, f = () => true;
    const chain = {
      select() { return chain; }, order() { return chain; }, limit() { return chain; },
      range() { return chain; }, gte() { return chain; }, lte() { return chain; }, or() { return chain; },
      eq(c, v) { f = ((g) => x => g(x) && String(x[c]) === String(v))(f); return chain; },
      neq(c, v) { f = ((g) => x => g(x) && String(x[c]) !== String(v))(f); return chain; },
      is(c, v) { f = ((g) => x => g(x) && (v === null ? x[c] == null : x[c] === v))(f); return chain; },
      in(c, vs) { const s = new Set((vs || []).map(String)); f = ((g) => x => g(x) && s.has(String(x[c])))(f); return chain; },
      ilike(c, v) { const s = String(v).replace(/%/g, '').toLowerCase(); f = ((g) => x => g(x) && String(x[c] || '').toLowerCase().includes(s))(f); return chain; },
      single: async () => ({ data: rows.filter(f)[0] || null, error: null }),
      maybeSingle: async () => ({ data: rows.filter(f)[0] || null, error: null }),
      insert(v) { ins = v; op = 'insert'; return chain; },
      upsert(v) { ins = v; op = 'upsert'; return chain; },
      update(v) { payload = v; op = 'update'; return chain; },
      delete() { op = 'delete'; return chain; },
      then(res) {
        window.__req++;
        window.__latency = LATENCY || 0;
        const fin = () => {
          if (op === 'delete') {
            const vic = new Set(rows.filter(f).map(x => x.id));
            window.__DB[table] = window.__DB[table].filter(x => !vic.has(x.id));
            window.__log.push('del ' + table + ' ' + vic.size);
            return { data: null, error: null };
          }
          if (op === 'insert' || op === 'upsert') {
            const l = Array.isArray(ins) ? ins : [ins];
            /* a chunked insert carries many marks; the bin must hold every one of them */
            l.forEach(x => window.__DB[table].push(Object.assign({ id: x.id || (table + '-' + (window.__DB[table].length + 1)) }, x)));
            window.__log.push(op + ' ' + table + ' ' + l.length);
            return { data: null, error: null };
          }
          if (op === 'update') {
            const vic = new Set(rows.filter(f).map(x => x.id));
            window.__DB[table].forEach(x => { if (vic.has(x.id)) Object.assign(x, payload); });
            window.__log.push('upd ' + table + ' ' + vic.size);
            return { data: null, error: null };
          }
          return { data: rows.filter(f), error: null };
        };
        const settle = () => Promise.resolve(res ? res(fin()) : fin());
        /* LATENCY imitates the school's link: a request that is not instant is what makes
           an unbatched press endless, and what the ceiling in test 3 has to stop. */
        return (LATENCY ? new Promise(r => setTimeout(r, LATENCY)).then(settle) : settle());
      }
    };
    return chain;
  };
  window.sb = { from(table) { if (!window.__DB[table]) window.__DB[table] = []; return chainFor(table); },
    rpc: async (name) => { window.__log.push('rpc ' + name); return { data: null, error: { message: 'fixture: no server function' } }; } };
  try { if (window.SCData && window.SCData.forget) { } } catch (_) { }
  window.SC_PROFILE = { id: 'u1', full_name: 'Admin', role: 'admin', status: 'approved' };
  try { if (window.RC) { RC._role = 'admin'; RC.ctx = { class: 'JSS 1', subject: 'Mathematics', term: TERM, session: SESS }; } } catch (_) { }
};

async function fresh(seedArgs) {
  const page = await b.newPage();
  page.on('dialog', d => d.accept().catch(() => { }));
  page.on('pageerror', e => errs.push(String(e.message || e).slice(0, 200)));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(700);
  await page.evaluate(SEED, Object.assign({ TERM, SESS }, seedArgs || {}));
  return page;
}

const state = (page) => page.evaluate(() => ({
  marks: window.__DB.report_scores.length,
  markSum: window.__DB.report_scores.reduce((a, r) => a + Number(r.score || 0), 0),
  bin: (window.__DB.score_quarantine || []).length,
  binSum: (window.__DB.score_quarantine || []).reduce((a, r) => a + Number(r.score == null ? 0 : r.score), 0),
  machineCols: window.__DB.assessment_columns.filter(c => /7TGR8/.test(String(c.name || ''))).length,
  req: window.__req,
  log: window.__log.length
}));

const LEARNERS = 40, MACHINE = 15, KEEP = 40;   /* 40 × 15 = 600 unwanted marks */
const UNWANTED = LEARNERS * MACHINE;

console.log('\n1. One press clears 600 unwanted marks — in batches, with nothing lost');
{
  const page = await fresh({ LEARNERS, MACHINE, KEEP });
  const before = await state(page);
  ok(before.machineCols === MACHINE, 'the fixture really has ' + MACHINE + ' machine-made headings', before.machineCols);
  ok(before.marks === UNWANTED + KEEP * 2, 'and ' + UNWANTED + ' unwanted marks plus ' + (KEEP * 2) + ' the school typed', before.marks);

  const t0 = Date.now();
  const out = await page.evaluate(async () => {
    const r0 = window.__req;
    const res = await SCDesign.fixAll(window.sb, { term: 'First Term', session: '2026/2027' }, { maxPasses: 3, budgetMs: 120000 });
    res.requests = window.__req - r0;
    return res;
  });
  const ms = Date.now() - t0;
  const after = await state(page);

  ok(out && out.ok, 'the press returned a report', out && out.message);
  ok(after.machineCols === 0, 'every machine-made heading is gone', after.machineCols);
  ok(after.marks === KEEP * 2, 'only the marks the school typed are left on the sheet', { marks: after.marks, want: KEEP * 2 });
  ok(after.markSum + after.binSum === before.markSum,
    'no mark was destroyed: sheet + recycle bin still hold the whole total',
    { before: before.markSum, onSheet: after.markSum, inBin: after.binSum });
  ok(after.bin === UNWANTED, 'every unwanted mark is in the recycle bin, one copy each', { bin: after.bin, want: UNWANTED });
  ok(out.requests < UNWANTED / 3,
    'the press costs far fewer requests than marks (one per mark would be ' + UNWANTED + ')', { requests: out.requests });
  ok(out.stoppedEarly === false, 'it finished well inside its ceiling', { seconds: out.seconds });
  ok(ms < 60000, 'and the whole press was quick against a local database', { ms });
  console.log('     (' + UNWANTED + ' marks · ' + out.requests + ' requests · ' + out.seconds + 's inside the page)');
  await page.close();
}

console.log('\n2. The same press a second time writes nothing at all');
{
  const page = await fresh({ LEARNERS, MACHINE, KEEP });
  await page.evaluate(() => SCDesign.fixAll(window.sb, { term: 'First Term', session: '2026/2027' }, { maxPasses: 3, budgetMs: 120000 }));
  const a = await state(page);
  const second = await page.evaluate(async () => {
    const r0 = window.__req;
    const w0 = window.__log.filter(l => !/^rpc/.test(l)).length;
    const res = await SCDesign.fixAll(window.sb, { term: 'First Term', session: '2026/2027' }, { maxPasses: 3, budgetMs: 120000 });
    res.requests = window.__req - r0;
    res.writes = window.__log.filter(l => !/^rpc/.test(l)).length - w0;
    return res;
  });
  const b2 = await state(page);
  ok(second.writes === 0, 'ZERO writes on the second press — the fault did not come back', { writes: second.writes });
  ok(b2.bin === a.bin && b2.marks === a.marks, 'and nothing was moved or binned twice', { binBefore: a.bin, binAfter: b2.bin });
  ok(/Nothing is left to repair/.test(second.message), 'the report says so in words', second.message);
  ok(second.requests <= 40 && second.requests < 60,
    'and it costs a few reads per table — not one request per mark', { requests: second.requests });
  await page.close();
}

console.log('\n3. A ceiling it cannot finish inside stops the press cleanly — and the next press continues');
{
  /* 60 ms per request imitates the school's link: the same 600 marks now take long
     enough that a five-second ceiling lands in the middle of the job. */
  const page = await fresh({ LEARNERS, MACHINE, KEEP, LATENCY: 200 });
  const before = await state(page);
  const first = await page.evaluate(async () => {
    const res = await SCDesign.fixAll(window.sb, { term: 'First Term', session: '2026/2027' }, { maxPasses: 3, budgetMs: 1 });
    return res;
  });
  const mid = await state(page);
  ok(first.budgetMs >= 5000, 'the ceiling has a floor — a caller cannot ask for an instant wall', first.budgetMs);
  ok(first.stoppedEarly === true, 'the press stopped at its ceiling instead of running on', { seconds: first.seconds, stoppedEarly: first.stoppedEarly });
  ok(mid.machineCols > 0, 'work was left for the next press, and the report says so', { left: mid.machineCols });
  ok(/ceiling/i.test(String(first.message)) && /continue/i.test(String(first.message)),
    'the report names the ceiling and the press that continues — not an endless spinner', first.message);
  ok(mid.markSum + mid.binSum === before.markSum, 'whatever it did before stopping, nothing was destroyed',
    { before: before.markSum, sheet: mid.markSum, bin: mid.binSum });

  const second = await page.evaluate(async () => {
    window.__DB.__fast = true;
    const res = await SCDesign.fixAll(window.sb, { term: 'First Term', session: '2026/2027' }, { maxPasses: 3, budgetMs: 120000 });
    res.writes2 = window.__log.filter(l => !/^rpc/.test(l)).length;
    return res;
  });
  const after = await state(page);
  ok(after.machineCols === 0, 'the press after it finishes the job', after.machineCols);
  ok(after.bin === UNWANTED, 'every unwanted mark is in the bin exactly once — nothing the first press did was redone', { bin: after.bin, want: UNWANTED });
  ok(after.markSum + after.binSum === before.markSum, 'and the total is still whole',
    { before: before.markSum, sheet: after.markSum, bin: after.binSum });
  await page.close();
}

console.log('\n4. The button itself — RC.clearUnwantedClass counts, deletes and reads back');
{
  const page = await fresh({ LEARNERS: 12, MACHINE: 6, KEEP: 12 });
  const before = await state(page);
  const snap = await page.evaluate(() => RC._unwantedNow());
  ok(snap && !snap.error, 'the class can be counted before anything is deleted', snap && snap.error);
  ok(snap.total === 12 * 6, 'the count names the unwanted marks and nothing else', { total: snap.total, want: 72 });
  const done = await page.evaluate(async () => {
    const t = Date.now();
    await RC.doClearUnwanted();
    return { ms: Date.now() - t, body: String((document.getElementById('modal-body') || {}).textContent || '').replace(/\s+/g, ' ').trim() };
  });
  const after = await state(page);
  ok(/mark\(s\) removed/.test(done.body), 'the panel reports how many were removed', done.body.slice(0, 240));
  ok(/after: 0/.test(done.body), 'and reads the table back to prove it — "after: 0"', done.body.slice(0, 240));
  ok(after.machineCols === 0, 'the headings the software made are gone from the database', after.machineCols);
  ok(after.markSum + after.binSum === before.markSum, 'the school\'s own marks are untouched and nothing was destroyed',
    { before: before.markSum, sheet: after.markSum, bin: after.binSum });
  await page.close();
}

await b.close();
srv.close();
if (errs.length) console.log('\npage errors: ' + errs.slice(0, 4).join(' | '));
console.log('\n' + (fail ? 'CLEAR UNWANTED FAILED' : 'CLEAR UNWANTED BATCHED OK') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
