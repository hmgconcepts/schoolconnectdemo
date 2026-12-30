/* t166 — ROUND 110 (item 16). THE REGISTER, READ BY NAME — WITHOUT GUESSING A SCHEMA.

   The attendance push read the whole `attendance` table with `select('*')`: every column
   of up to 30,000 rows, over a metered link, on every push, to use nine of them.

   Narrowing it is not a one-line edit, because a school's register has been through
   several schema versions: a hard-coded list is a 42703 waiting to happen, and a failed
   read is a wrong attendance score — which is worse than a bill. So the read tries the
   nine columns, then the three every version has had, then `*`, remembers the first shape
   the database accepts, and says which one it used.

   This suite runs the real `_readRegister` against three different databases:

     1. the full nine columns  → shape 0, one request, no `*`
     2. a register that has no `slot`/`term`/`session` (an older schema) → it falls back
        to the minimal shape and never asks for the missing columns again
     3. a register that refuses everything but `*` → it still returns the rows (the old
        behaviour is the floor, never a failure)

   Run: node tools/verification/t166-the-register-by-name.mjs
*/
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';
import http from 'http';

const ROOT = process.argv[2] || '/home/user/repos/schoolconnect';
process.chdir(ROOT);
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('  PASS ' + l); } else { fail++; console.log('  FAIL ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x).slice(0, 500))); } };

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
await page.waitForTimeout(700);

/* SHAPES: which columns this pretend database has. Everything else is 42703.
   The harness is defined INSIDE the page call so no string ever has to be eval'd. */
const run = (have, refuseNamed) => page.evaluate(async ([have, refuseNamed]) => {
  window.__asked = [];
  const rows = [];
  for (let i = 1; i <= 6; i++) {
    const r = { id: 'a' + i, student_id: 'st' + i, student_name: 'Learner ' + i, status: i === 3 ? 'absent' : 'present', date: '2026-09-0' + (i % 9 + 1) };
    if (have.indexOf('student_id_ref') >= 0) r.student_id_ref = 'ADM/' + i;
    if (have.indexOf('present') >= 0) r.present = null;
    if (have.indexOf('slot') >= 0) r.slot = i % 2 ? 'am' : 'pm';
    if (have.indexOf('term') >= 0) r.term = 'First Term';
    if (have.indexOf('session') >= 0) r.session = '2026/2027';
    rows.push(r);
  }
  /* the module reads its client from window.sb */
  window.sb = ({
    from() {
      let cols = '*';
      const chain = {
        select(c) { cols = c; return chain; },
        order() { return chain; }, limit() { return chain; }, range() { return chain; },
        eq() { return chain; }, in() { return chain; }, is() { return chain; }, neq() { return chain; },
        lt() { return chain; }, gte() { return chain; }, lte() { return chain; }, or() { return chain; },
        then(res) {
          window.__asked.push(cols);
          if (cols !== '*' && refuseNamed) {
            const err = { message: 'column attendance.slot does not exist', code: '42703' };
            return Promise.resolve(res ? res({ data: null, error: err }) : { data: null, error: err });
          }
          if (cols !== '*') {
            const want = String(cols).split(',').map(s => s.trim()).filter(Boolean);
            /* the four every version of the register has had are always present */
            const always = ['id', 'student_id', 'student_name', 'status', 'date'];
            const missing = want.filter(c => always.indexOf(c) < 0 && have.indexOf(c) < 0);
            if (missing.length) {
              const err = { message: 'column attendance.' + missing[0] + ' does not exist', code: '42703' };
              return Promise.resolve(res ? res({ data: null, error: err }) : { data: null, error: err });
            }
          }
          return Promise.resolve(res ? res({ data: rows, error: null }) : { data: rows, error: null });
        }
      };
      return chain;
    }
  });
  delete window.ResultProcessing._registerShape;
  const got = await window.ResultProcessing._readRegister(30000);
  return { asked: window.__asked.slice(), shape: window.ResultProcessing._registerShape, n: (got || []).length };
}, [have, refuseNamed]);

console.log('\n1. A modern register: nine columns, asked once');
{
  const r = await run(['student_id_ref', 'present', 'slot', 'term', 'session']);
  const first = String(r.asked[0] || '');
  ok(first !== '*', 'the first read names its columns — it is not `select(\'*\')`', first);
  ok(/student_id/.test(first) && /status/.test(first) && /date/.test(first),
    'and the named list carries the fields the scoring engine reads', first);
  ok(r.shape === 0, 'the shape that worked is remembered (0 = the nine columns)', r.shape);
  ok(r.n === 6, 'the register came back whole', r.n);
  ok(r.asked.filter(x => x === '*').length === 0, 'and `*` was never needed on this schema', r.asked);
}

console.log('\n2. An older register: it falls back, then stops asking for what is not there');
{
  const r = await run(['present']);            /* no student_id_ref, no slot, no term, no session */
  ok(r.shape > 0, 'a schema without those columns does not fail the read — it falls back', r.shape);
  ok(r.n === 6, 'and the register still comes back whole (a wrong score is worse than a bill)', r.n);
  const again = await page.evaluate(async () => {
    window.__asked = [];
    await window.ResultProcessing._readRegister(30000);
    return window.__asked.slice();
  });
  ok(again.length === 1, 'the second press asks ONCE, with the shape already known', again);
  ok(again[0] !== '*', 'and it does not ask for `*` on a schema that answered a named list', again);
}

console.log('\n3. A register that refuses every named list still reads');
{
  const r = await run([], true);               /* every named list is refused by this schema */
  ok(r.n === 6, 'the rows still come back — `*` is the floor, not a failure', r.n);
  ok(r.shape === 2, 'and the screen records that it had to use `*`', r.shape);
}

console.log('\n4. Nothing was guessed and nothing is silent');
{
  const src = fs.readFileSync(path.join(ROOT, 'assets/js/result-processing.js'), 'utf8');
  ok(/_registerShapes:\s*\[/.test(src), 'the three shapes are written down in one place');
  ok(/_registerShape/.test(src), 'and which one worked is recorded for the school and the audit');
  ok(!/from\('attendance'\)\.select\('\*'\)\.limit\(30000\)/.test(src),
    'the old unbounded `select(\'*\')` read is gone from the attendance push');
}

await b.close();
srv.close();
if (errs.length) console.log('\npage errors: ' + errs.slice(0, 4).join(' | '));
console.log('\n' + (fail ? 'THE REGISTER FAILED' : 'THE REGISTER BY NAME OK') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
