/* t163 — ROUND 109 (item 7). "REMOVE THE COLUMNS THE SYSTEM CREATED / FIX ALL SAFE ISSUES:
   NOTHING ACTUALLY FIXED."

   Two halves, and the school was right about both.

   · WHAT will be removed was never on the screen. The question "did the software make this
     heading?" was answered by five regular expressions scattered through the repair file,
     each deciding on its own; the report printed a count and no reasons. An office cannot
     consent to a deletion it cannot read.
   · PRESSING it did not fix it — that half is measured by t142 / t158 / t161, which press
     the same repair twice and require zero writes the second time.

   This suite measures the first half as a contract:

     1. the rules are ONE list, with a code and a sentence each, and `isMachine` is the only
        implementation of the question;
     2. a heading the school designed is never called the software's, whatever its row is
        stamped (the round-90 regression: "my C/A 1 has disappeared");
     3. every heading the plan says it will remove carries the rule that matched it, and the
        reason printed on the screen is one of the rules in that list — no invented reasons;
     4. the report prints the reason next to the heading, so the list can be argued with
        before anything is deleted.

   Run: node tools/verification/t163-the-list-of-columns-written-once.mjs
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
await page.waitForTimeout(800);

console.log('\n1. One list answers "did the software make this heading?"');
{
  const R = await page.evaluate(() => {
    const D = window.SCDesign || {};
    return {
      hasList: Array.isArray(D.machineRules),
      rules: (D.machineRules || []).map(r => ({ code: r.code, why: r.why, hasTest: typeof r.test === 'function' })),
      hasFn: typeof D.isMachine === 'function' && typeof D.machineRule === 'function'
    };
  });
  ok(R.hasList, 'the rules are published as a list a screen (and a suite) can read');
  ok(R.rules.length >= 4, 'and the list is the whole vocabulary, not one regex', R.rules.map(r => r.code));
  ok(R.rules.every(r => r.code && r.why && r.hasTest), 'every rule has a stable code, a sentence for the office, and one test',
    R.rules.filter(r => !(r.code && r.why && r.hasTest)));
  ok(R.hasFn, 'isMachine() and machineRule() are exposed — the question is asked in one place');

  const src = fs.readFileSync(path.join(ROOT, 'assets/js/design-audit.js'), 'utf8');
  ok((src.match(/function isMachine\s*\(/g) || []).length === 1,
    'there is exactly ONE isMachine in the repair file — no second copy of the rules',
    (src.match(/function isMachine\s*\(/g) || []).length);
  ok(!/isMachineLegacy/.test(src), 'and the old duplicate was deleted, not kept "for safety"');
}

console.log('\n2. A heading the school designed is never called the software\'s');
{
  const R = await page.evaluate(() => {
    const D = window.SCDesign;
    const probe = (name, source) => { const r = D.machineRule(name, source); return r ? r.code : null; };
    return {
      ca1auto: probe('C/A 1', 'auto'),
      examsystem: probe('EXAM', 'system'),
      attendance: probe('Attendance', 'auto'),
      assignment: probe('Assignment', 'auto'),
      inventedCode: probe('Assignment · 7TGR8(10)', 'auto'),
      inventedDot: probe('CBT.CODE4(10)', 'manual'),
      inventedName: probe('CBT / Online Exam', 'manual'),
      inventedStamped: probe('zz9 heading', 'cbt auto'),
      blank: probe('', 'auto')
    };
  });
  ok(R.ca1auto === null, '“C/A 1” stamped auto is the SCHOOL\'s heading (the round-90 regression)', R.ca1auto);
  ok(R.examsystem === null, '“EXAM” stamped system is the school\'s', R.examsystem);
  ok(R.attendance === null && R.assignment === null, 'and so are Attendance and Assignment, whatever the row says',
    [R.attendance, R.assignment]);
  ok(R.inventedCode === 'suffix-after-the-middle-dot', 'a machine suffix after “·” is named by its rule', R.inventedCode);
  ok(R.inventedDot === 'class-code-in-the-name', 'a class code in the name is named by its rule', R.inventedDot);
  ok(R.inventedName === 'name-only-the-software-uses', 'a name only the software uses is named by its rule', R.inventedName);
  ok(R.inventedStamped === 'stamped-auto-with-an-invented-name', 'and a stamped row with a meaningless name is named by its rule', R.inventedStamped);
  ok(R.blank === null, 'a blank heading is not an invention', R.blank);
}

console.log('\n3. Every heading the plan will remove names the rule that matched it');
{
  const R = await page.evaluate(() => {
    const D = window.SCDesign;
    const TERM = 'First Term', SESS = '2026/2027';
    const columns = [
      { id: 'a1', name: 'C/A 1', class: '', subject: '*', term: TERM, session: SESS, max_mark: 10, position: 0, source: 'auto' },
      { id: 'a2', name: 'EXAM', class: '', subject: '*', term: TERM, session: SESS, max_mark: 40, position: 1, source: 'manual' },
      { id: 'm1', name: 'Assignment · 7TGR8(10)', class: '', subject: '*', term: TERM, session: SESS, max_mark: 10, position: 9, source: 'auto' },
      { id: 'm2', name: 'CBT / Online Exam', class: '', subject: '*', term: TERM, session: SESS, max_mark: 20, position: 8, source: 'auto' },
      { id: 'm3', name: 'zz9 heading', class: '', subject: '*', term: TERM, session: SESS, max_mark: 10, position: 7, source: 'cbt auto' }
    ];
    const scores = [
      { id: 'r1', column_id: 'a1', student_id: 'st1', student_id_ref: 'ADM/1', student_name: 'L1', class: 'JSS 1', subject: 'Mathematics', term: TERM, session: SESS, score: 8 },
      { id: 'r2', column_id: 'a2', student_id: 'st1', student_id_ref: 'ADM/1', student_name: 'L1', class: 'JSS 1', subject: 'Mathematics', term: TERM, session: SESS, score: 30 }
    ];
    const D0 = { columns, scores, subjects: [{ name: 'Mathematics' }], students: [{ id: 'st1', full_name: 'L1', admission_no: 'ADM/1', class: 'JSS 1', status: 'active' }] };
    const rep = D.analyse(D0, { term: TERM, session: SESS });
    return {
      invented: (rep.invented || []).map(h => ({ name: h.name, rule: h.rule, why: h.why, action: h.action })),
      codes: (D.machineRules || []).map(r => r.code),
      html: D.html(rep)
    };
  });
  ok(R.invented.length === 3, 'the three machine-made headings are found and the school\'s two are not',
    R.invented.map(h => h.name));
  ok(!R.invented.some(h => /^C\/A 1$|^EXAM$/.test(h.name)), 'the school\'s C/A 1 and EXAM are left alone', R.invented.map(h => h.name));
  ok(R.invented.every(h => h.rule && h.why), 'every heading to be removed carries a rule code and a sentence',
    R.invented.filter(h => !(h.rule && h.why)));
  ok(R.invented.every(h => R.codes.indexOf(h.rule) !== -1),
    'and the rule it names is one of the published rules — no reason invented on the spot',
    R.invented.map(h => h.rule + ' / ' + R.codes.join(',')));
  ok(R.invented.every(h => h.action === 'moved' || h.action === 'quarantined'),
    'and it says where the marks go before anything is deleted', R.invented.map(h => h.action));
}

console.log('\n4. The screen shows the reason beside each heading, before the delete');
{
  const R = await page.evaluate(() => {
    const D = window.SCDesign;
    const TERM = 'First Term', SESS = '2026/2027';
    const columns = [
      { id: 'a1', name: 'C/A 1', class: '', subject: '*', term: TERM, session: SESS, max_mark: 10, position: 0, source: 'manual' },
      { id: 'm1', name: 'Assignment · 7TGR8(10)', class: '', subject: '*', term: TERM, session: SESS, max_mark: 10, position: 9, source: 'auto' }
    ];
    const rep = D.analyse({ columns, scores: [], subjects: [], students: [] }, { term: TERM, session: SESS });
    return { html: D.html(rep), rule: (rep.invented[0] || {}).why };
  });
  ok(/Heading\(s\) the software created/.test(R.html), 'the report still has the row the school knows');
  ok(R.html.indexOf(String(R.rule).replace(/&/g, '&amp;')) !== -1,
    'and inside it, the reason is printed next to the heading — not only a count',
    { rule: R.rule, html: R.html.slice(R.html.indexOf('Heading(s) the software created'), 400) });
  ok(/7TGR8/.test(R.html), 'the heading itself is named', R.html.slice(0, 200));
}

await b.close();
srv.close();
if (errs.length) console.log('\npage errors: ' + errs.slice(0, 4).join(' | '));
console.log('\n' + (fail ? 'THE LIST FAILED' : 'THE LIST OF COLUMNS WRITTEN ONCE OK') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
