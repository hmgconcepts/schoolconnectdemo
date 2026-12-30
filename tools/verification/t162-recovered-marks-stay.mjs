/* t162 — ROUND 109 (item 9). "🩺 RECOVER EVERY RECORDED MARK: RECOVERED SCORES MUST
   STAY PERMANENTLY."

   The school's sentence has two halves and only the first one was ever tested: that a
   recovery recovers. The second half — that what it recovered is still there after every
   other function has run — is what this suite measures. It seeds the legacy `results`
   sheet (the table that pre-dates the template), recovers it for real, and then puts the
   school through everything that touches marks:

       · a second recovery            (must place nothing, write nothing)
       · a preview recovery           (must write nothing at all)
       · 🔧 Fix all safe issues       (the repair that deletes things — must delete none
                                       of the recovered marks)
       · a third recovery             (must still report zero)

   After every step the suite re-reads `report_scores` and requires the recovered figures
   to be exactly where they were: same rows, same count, same total. A mark that survives
   one press and vanishes on the next is the fault the school named.

   Run: node tools/verification/t162-recovered-marks-stay.mjs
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

const SEED = ({ TERM, SESS }) => {
  const students = [];
  for (let i = 1; i <= 6; i++) students.push({ id: 'st' + i, full_name: 'Learner ' + i, admission_no: 'ADM/' + i, class: 'JSS 2', status: 'active', department: '' });
  /* the headings the school designed — recovered marks must land in these, not in new ones */
  const columns = [
    { id: 'kCA1', name: 'C/A 1', class: '', subject: '*', term: TERM, session: SESS, max_mark: 10, position: 0, source: 'manual' },
    { id: 'kCA2', name: 'C/A 2', class: '', subject: '*', term: TERM, session: SESS, max_mark: 10, position: 1, source: 'manual' },
    { id: 'kEX', name: 'EXAM', class: '', subject: '*', term: TERM, session: SESS, max_mark: 40, position: 2, source: 'manual' }
  ];
  /* the legacy sheet: one row per learner per subject, bands in columns */
  const results = [];
  students.forEach((st, i) => {
    ['Mathematics', 'English Language'].forEach((subj, j) => {
      results.push({ id: 'lg' + st.id + j, student_id: st.id, student_id_ref: st.admission_no, student_name: st.full_name,
        class: 'JSS 2', subject: subj, term: TERM, session: SESS,
        ca1: 6 + ((i + j) % 4), ca2: 7 + ((i + j) % 3), ca3: null, exam: 25 + (i % 9) });
    });
  });
  /* one mark the school already has on the card: recovery must never replace it */
  const scores = [{ id: 'pre1', column_id: 'kCA1', student_id: 'st1', student_id_ref: 'ADM/1', student_name: 'Learner 1',
    class: 'JSS 2', subject: 'Mathematics', term: TERM, session: SESS, score: 9 }];

  window.__DB = {
    students, assessment_columns: columns, report_scores: scores, results,
    classes: [{ name: 'JSS 2' }],
    subjects: [{ name: 'Mathematics' }, { name: 'English Language' }],
    subject_classes: [], school_settings: [{ id: 1 }], report_cards: [], report_comments: [],
    attendance: [], affective_traits: [], psychomotor_traits: [], student_term_metrics: [],
    score_quarantine: [], assignments: [], cbt_exams: [], cbt_results: [], academic_periods: [],
    class_teachers: [], departments: [], fee_payments: [], timetable: []
  };
  window.__req = 0; window.__log = [];
  const chainFor = (table) => {
    let rows = (window.__DB[table] || []).map(x => Object.assign({}, x));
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
        const fin = () => {
          if (op === 'delete') {
            const vic = new Set(rows.filter(f).map(x => x.id));
            window.__DB[table] = window.__DB[table].filter(x => !vic.has(x.id));
            window.__log.push('del ' + table + ' ' + vic.size);
            return { data: null, error: null };
          }
          if (op === 'insert' || op === 'upsert') {
            const l = Array.isArray(ins) ? ins : [ins];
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
        return Promise.resolve(res ? res(fin()) : fin());
      }
    };
    return chain;
  };
  window.sb = {
    from(table) { if (!window.__DB[table]) window.__DB[table] = []; return chainFor(table); },
    rpc: async (name) => { window.__log.push('rpc ' + name); return { data: null, error: { message: 'fixture: no server function' } }; }
  };
  window.SC_PROFILE = { id: 'u1', full_name: 'Admin', role: 'admin', status: 'approved' };
  try { if (window.RC) { RC._role = 'admin'; RC.ctx = { class: 'JSS 2', subject: 'Mathematics', term: TERM, session: SESS }; } } catch (_) { }
};

async function fresh() {
  const page = await b.newPage();
  page.on('dialog', d => d.accept().catch(() => { }));
  page.on('pageerror', e => errs.push(String(e.message || e).slice(0, 200)));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  await page.evaluate(SEED, { TERM, SESS });
  return page;
}

const snap = (page) => page.evaluate(() => {
  const rows = window.__DB.report_scores.map(r => ({ id: String(r.id), col: String(r.column_id), ref: String(r.student_id_ref || ''), subj: String(r.subject || ''), score: Number(r.score) }));
  rows.sort((a, b) => (a.ref + a.col + a.subj).localeCompare(b.ref + b.col + b.subj));
  return {
    n: rows.length,
    sum: rows.reduce((a, r) => a + r.score, 0),
    fingerprint: rows.map(r => r.ref + '|' + r.col + '|' + r.subj + '|' + r.score).join(','),
    bin: (window.__DB.score_quarantine || []).length,
    writes: window.__log.filter(l => !/^rpc/.test(l)).length
  };
});

const recover = (page, dryRun) => page.evaluate(async (dryRun) => {
  const r = await SCRepair.recoverLegacy(window.sb, {
    term: 'First Term', session: '2026/2027', dryRun: dryRun,
    sources: { legacy: true, orphans: false, cbt: false, attendance: false }
  });
  return { placed: Number(r.placed || 0), existing: Number(r.existing || 0), refused: Number(r.refused || 0),
    errors: r.errors || [], marksBefore: r.marksBefore, marksAfter: r.marksAfter };
}, dryRun);

console.log('\n1. The legacy sheet is recovered into the school\'s own headings');
let first;
{
  const page = await fresh();
  const before = await snap(page);
  const dry = await recover(page, true);
  const afterDry = await snap(page);
  ok(dry.placed > 0, 'a preview finds marks that have no cell on the template', { placed: dry.placed });
  ok(afterDry.writes === before.writes, 'and writes NOTHING — a preview is a preview', { writes: afterDry.writes, before: before.writes });

  first = await recover(page, false);
  const after = await snap(page);
  ok(first.errors.length === 0, 'the real recovery reports no error', first.errors);
  ok(first.placed === dry.placed, 'it places exactly what the preview promised', { preview: dry.placed, placed: first.placed });
  ok(after.n === before.n + first.placed, 'every placed mark is a row in report_scores', { before: before.n, after: after.n, placed: first.placed });
  ok(after.n > 1, 'and the school\'s own card now holds more than the one mark it had', after.n);
  ok(after.fingerprint.includes('ADM/1|kCA1|Mathematics|9'),
    'the mark the school already had is untouched — a recovery fills empty cells, it never replaces a figure', after.fingerprint.slice(0, 200));
  await page.evaluate(() => { window.__first = { n: window.__DB.report_scores.length }; });
  await page.close();
}

console.log('\n2. Everything that runs afterwards leaves the recovered marks alone');
{
  const page = await fresh();
  await recover(page, false);
  const base = await snap(page);
  ok(base.n > 1, 'marks are on the card to protect', base.n);

  const second = await recover(page, false);
  const s2 = await snap(page);
  ok(second.placed === 0, 'a SECOND recovery places nothing — the first was complete', { placed: second.placed });
  ok(s2.n === base.n && s2.sum === base.sum, 'and the rows are byte-for-byte the same set', { n: [base.n, s2.n], sum: [base.sum, s2.sum] });
  ok(s2.fingerprint === base.fingerprint, 'nothing was moved to another heading by the second recovery', { changed: s2.fingerprint !== base.fingerprint });

  /* the repair that deletes things: the fault the school actually reported */
  const fixed = await page.evaluate(async () => {
    const w0 = window.__log.filter(l => !/^rpc/.test(l)).length;
    const res = await SCDesign.fixAll(window.sb, { term: 'First Term', session: '2026/2027' }, { maxPasses: 3, budgetMs: 120000 });
    return { touched: res.touched, remaining: res.remaining, deletes: window.__log.filter(l => /^del /.test(l)).slice(-40) };
  });
  const s3 = await snap(page);
  ok(s3.n === base.n, '🔧 Fix all safe issues deleted none of the recovered marks', { before: base.n, after: s3.n, touched: fixed.touched });
  ok(s3.sum === base.sum, 'and the total is unchanged', { before: base.sum, after: s3.sum });
  ok(s3.fingerprint === base.fingerprint, 'every recovered figure is still under the heading it was recovered into',
    { deletes: fixed.deletes });
  ok(s3.bin === base.bin, 'and nothing was moved into the recycle bin behind the school\'s back', { before: base.bin, after: s3.bin });

  const third = await recover(page, false);
  const s4 = await snap(page);
  ok(third.placed === 0, 'a THIRD recovery still places nothing', { placed: third.placed });
  ok(s4.fingerprint === base.fingerprint, 'and the card is still exactly what the first recovery wrote', { same: s4.fingerprint === base.fingerprint });

  /* and the second fixAll must write nothing at all: the repairs did not "come back" */
  const again = await page.evaluate(async () => {
    const w0 = window.__log.filter(l => !/^rpc/.test(l)).length;
    await SCDesign.fixAll(window.sb, { term: 'First Term', session: '2026/2027' }, { maxPasses: 3, budgetMs: 120000 });
    return window.__log.filter(l => !/^rpc/.test(l)).length - w0;
  });
  const s5 = await snap(page);
  ok(again === 0, 'the repair pressed a second time writes nothing — recovered marks do not attract a fault', { writes: again });
  ok(s5.fingerprint === base.fingerprint, 'and the marks are still there after it', { n: s5.n });
  await page.close();
}

await b.close();
srv.close();
if (errs.length) console.log('\npage errors: ' + errs.slice(0, 4).join(' | '));
console.log('\n' + (fail ? 'RECOVERED MARKS FAILED TO STAY' : 'RECOVERED MARKS STAY OK') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
