/* t164 — ROUND 109 (item 6). "🩺 AUDIT & PREVIEW THESE SHEETS: ENDLESS, NOTHING HAPPENED."

   The panel printed one line, then went quiet while four reads and two renders ran. On a
   big class that is minutes of a screen that looks dead — so the button was pressed again,
   and again, and the page rendered several broadsheets at once.

   The fix has to prove three things, and this suite proves them with a deliberately slow
   engine (a stub that takes longer than the budget):

     1. THE PANEL MOVES — the clock and the step list are repainted while work runs, so
        "nothing happened" is never what the school sees;
     2. IT COMES BACK — a step that runs past its budget stops the audit and says so, in
        words, with the clock and a button; it does not hang and it does not silently stop;
     3. A SECOND PRESS DOES NOT STACK — a press while one is already running is refused in
        words rather than starting a second render.

   Run: node tools/verification/t164-the-audit-that-says-something.mjs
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

/* ---- the page's own furniture, plus a slow engine and a stub audit ---- */
const STUB = () => {
  const mk = (id, tag) => { let el = document.getElementById(id); if (!el) { el = document.createElement(tag); el.id = id; document.body.appendChild(el); } return el; };
  mk('rp-body', 'div');
  const fill = (id, vals, sel) => { const el = mk(id, 'select'); el.innerHTML = vals.map(v => '<option value="' + v + '">' + v + '</option>').join(''); el.value = sel; };
  fill('rp-class', ['JSS 1'], 'JSS 1');
  fill('rp-term', ['First Term'], 'First Term');
  fill('rp-session', ['2026/2027'], '2026/2027');

  /* reads that answer instantly, with a realistic number of rows */
  window.S = () => ({
    from(table) {
      const chain = {
        select() { return chain; }, order() { return chain; }, limit() { return chain; }, range() { return chain; },
        eq() { return chain; }, in() { return chain; }, is() { return chain; }, neq() { return chain; }, or() { return chain; },
        then(res) {
          const rows = table === 'students'
            ? Array.from({ length: 40 }, (_, i) => ({ full_name: 'Learner ' + (i + 1), admission_no: 'ADM/' + (i + 1), class: 'JSS 1', status: 'active' }))
            : table === 'subjects' ? [{ name: 'Mathematics' }, { name: 'English Language' }] : [];
          return Promise.resolve(res ? res({ data: rows, error: null }) : { data: rows, error: null });
        }
      };
      return chain;
    }
  });

  window.__renders = 0;
  window.ReportEngine = window.ReportEngine || {};
  window.ReportEngine.renderClass = () => new Promise(r => setTimeout(() => { window.__renders++; r('<table><tr><td>sheet</td></tr></table>'); }, 4000));
  window.ReportEngine.listClassStudents = async () => ['Learner 1'];
  window.ReportEngine.renderStudent = async () => '<div>card</div>';
  window.SCSheetAudit = {
    auditBroadsheet: () => ({ findings: [] }),
    auditCard: () => ({ findings: [] }),
    summarise: (f) => ({ total: 0, blockers: 0, warnings: 0, findings: [] }),
    causes: () => ({})
  };
  window.SC_SHEET_AUDIT_MS = 1200;      /* a ceiling this slow engine cannot meet */
  if (!window.ResultProcessing) window.ResultProcessing = {};
};

console.log('\n1. The panel moves while the work runs — "nothing happened" cannot be what is seen');
{
  await page.evaluate(STUB);
  const shots = await page.evaluate(async () => {
    const seen = [];
    const body = document.getElementById('rp-body');
    const grab = () => String(body.textContent || '').replace(/\s+/g, ' ').trim();
    const p = window.ResultProcessing.auditSheets();
    for (let i = 0; i < 8; i++) {
      await new Promise(r => setTimeout(r, 400));
      seen.push(grab());
    }
    await p;
    seen.push(grab());
    return seen;
  });
  const distinct = [...new Set(shots.filter(Boolean))];
  ok(distinct.length >= 2, 'the panel is repainted more than once — the clock and the step list move',
    { distinct: distinct.length });
  ok(/Running for|so far/.test(shots.slice(0, 3).join(' ')), 'and it says how long it has been running, from the first paint',
    shots.slice(0, 3).map(s => s.slice(0, 80)));
  ok(/Auditing the sheets|Rendering/.test(shots[0] || ''), 'the first paint already names the step — not a blank panel',
    (shots[0] || '').slice(0, 160));
}

console.log('\n2. A slow render stops at the ceiling and says so in words');
{
  const out = await page.evaluate(async () => {
    document.getElementById('rp-body').innerHTML = '';
    await window.ResultProcessing.auditSheets();
    return String(document.getElementById('rp-body').textContent || '').replace(/\s+/g, ' ').trim();
  });
  ok(/did not finish within|Could not render/.test(out), 'the audit reports the render that did not finish, by name', out.slice(0, 200));
  ok(/1|2|s\b/.test(out) && /second|s\)/.test(out), 'and puts a number of seconds on it', out.slice(0, 200));
  ok(/Nothing was written/.test(out), 'it says plainly that nothing was written — this audit is read-only', out.slice(0, 260));
  ok(/Try again/.test(out), 'and offers the one press that continues', out.slice(-300));
  ok(!/^\s*$/.test(out), 'the panel is never left blank');
}

console.log('\n3. Two presses never render two broadsheets at once');
{
  const before = await page.evaluate(() => window.__renders);
  const res = await page.evaluate(async () => {
    const p1 = window.ResultProcessing.auditSheets();
    await new Promise(r => setTimeout(r, 200));
    const p2 = window.ResultProcessing.auditSheets();
    const bodies = [];
    bodies.push(String(document.getElementById('rp-body').textContent || '').replace(/\s+/g, ' ').trim());
    await Promise.all([p1, p2]);
    return { second: bodies[0], renders: window.__renders };
  });
  ok(res.renders - before <= 1, 'the engine was asked for ONE broadsheet, not one per press',
    { renders: res.renders - before });
  ok(/already running/i.test(res.second),
    'a second press while one is running is answered in words ("already running"), not silently repeated',
    res.second.slice(0, 200));
  ok(/did not start a second one|This press did nothing/i.test(res.second),
    'and it says the press did nothing — so the school knows the first one is still working', res.second.slice(0, 220));
}

await b.close();
srv.close();
if (errs.length) console.log('\npage errors: ' + errs.slice(0, 4).join(' | '));
console.log('\n' + (fail ? 'THE AUDIT FAILED TO SPEAK' : 'THE AUDIT THAT SAYS SOMETHING OK') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
