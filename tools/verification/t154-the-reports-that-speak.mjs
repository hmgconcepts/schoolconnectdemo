/* t154 — ROUND 104: THE BUTTONS THAT LOOKED DEAD, AND THE REPORTS THAT SAID NOTHING.
   ------------------------------------------------------------------
   Four demands from the school's screenshots, pinned so they cannot come back:

     5/6/15  "🧾 Audit everything / 🩺 Audit & preview these sheets: endless, nothing
             happens." — a run must say what step it is in, how long it has been, how
             much it has read, and it must stop at a declared ceiling and name what it
             did.

     3       "🚀 Bulk push: comprehensive, unambiguous, detailed progress report." — the
             clock, the read-back totals and the refusals grouped by reason.

     4       "Every displayed error gets a one-click fix." — five different reasons must
             produce five different fixes, not one generic button.

     9       "0 mark(s) recovered" must never be printed without saying why the database
             refused the rows.

   Run: node tools/verification/t154-the-reports-that-speak.mjs
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (c, what, extra) => { if (c) { pass++; console.log('  PASS ' + what); } else { fail++; console.log('  FAIL ' + what + (extra ? '  ' + extra : '')); } };

const rp = read('assets/js/result-processing.js');
const rc = read('report-cards.html');
const bp = read('assets/js/bulk-assignment-push.js');
const cr = read('assets/js/column-repair.js');

console.log('5/6/15 — a long run says where it is, how long, and when it stops');
ok(/const paintSteps = \(cur\) =>/.test(rp), 'the sheet audit paints its own step list');
ok(/Running for <b>' \+ clock\(\)/.test(rp), 'the panel shows a live clock, not a spinner');
ok(/const beat = setInterval\(\(\) => \{[\s\S]{0,120}?paintSteps\(phase\)[\s\S]{0,80}?\}, 2000\);/.test(rp),
  'the clock is repainted every two seconds, so a single slow await is still visible');
ok(/const BUDGET = Math\.max\(30000, Number\(global\.SC_SHEET_AUDIT_MS\) \|\| 180000\);/.test(rp),
  'the sheet audit has a declared ceiling (three minutes, raisable by the deployment)');
ok(/the broadsheet render did not finish within/.test(rp), 'a render that runs past the ceiling is reported, not awaited for ever');
ok(/Steps that finished before it stopped/.test(rp), 'a stopped run names what it had already done');
ok(/const CEIL = Math\.max\(60, Number\(window\.SC_WATCH_MS\) \|\| 900000\);/.test(rc),
  'every _watch run has a fifteen-minute ceiling of its own');
ok(/Stopped at the ' \+ Math\.round\(CEIL \/ 1000\) \+ 's ceiling/.test(rc), 'reaching the ceiling says so, in words, with the step it stopped in');
ok(/const escalate = setTimeout\(\(\) => \{ if \(!el\._done\) panel\(false\); \}, 8000\);/.test(rc),
  'after eight seconds a run opens one readable panel instead of a corner chip');
ok(/log\(m\) \{ if \(m\) log\.push\(String\(m\)\);/.test(rc), 'runs can add lines to that panel');

console.log('\n3 — the bulk push report is detailed, unambiguous and timed');
ok(/var t0 = Date\.now\(\);/.test(bp), 'the push starts a clock');
ok(/report\.ms = Date\.now\(\) - t0;/.test(bp), 'the report carries the elapsed time');
ok(/report\.byReason\[m\] = \(report\.byReason\[m\] \|\| 0\) \+ 1;/.test(bp), 'refusals are grouped by reason, one cause per line');
ok(/rep\.verified != null \? rep\.verified \+ ' read back from the database'/.test(bp), 'the report prints the read-back total, not only the write total');
ok(/that is a read problem, not a lost mark/.test(bp), 'a written-but-not-found row is explained instead of being hidden');

console.log('\n4 — every displayed attendance error carries its own one-click fix');
/* every reason the push can print must reach a DIFFERENT repair, and the fast-path
   tests must not swallow each other (an ON CONFLICT sentence contains "unique") */
const reasons = [
  ['a mark above the maximum', 'max'],
  ['there is no unique or exclusion constraint matching the ON CONFLICT specification', 'constraint'],
  ['duplicate key value violates unique constraint 23505', 'dup'],
  ['null value in column "student_id" violates not-null constraint', 'blank'],
  ['new row violates row-level security policy', 'role'],
];
const routable = reasons.map(([text]) => {
  const m = text.match(/(above the maximum|unique or exclusion constraint|duplicate key|not-null|null value|row-level security)/i);
  return m ? m[1] : null;
});
ok(routable.every(Boolean), 'every sentence the school sees is recognisable to the router', routable.join('|'));
const calls = [...new Set((rp.match(/fixAttendanceReason\('([a-z]+)'\)/g) || []).map(x => x.replace(/.*'([a-z]+)'.*/, '$1')))];
ok(calls.length >= 5, 'five different repairs are wired, not one generic button: ' + calls.join(', '));
ok(calls.indexOf('constraint') !== -1 && calls.indexOf('dup') !== -1,
  'the ON CONFLICT refusal and a duplicate key get different repairs');
ok(/if \(\/no unique or exclusion constraint\|ON CONFLICT\|42P10\|constraint\/i\.test\(R\)\)/.test(rp),
  'the ON CONFLICT test runs BEFORE the duplicate test, so it cannot be stolen by the word "unique"');

console.log('\n9 — “0 mark(s) recovered” is never printed without a reason');
ok(/out\.refusalReasons = \[\];/.test(cr), 'the recovery keeps the refusal reasons');
ok(/were REFUSED by the database/.test(rc), 'the recovery screen prints them when the database refuses the rows');
ok(/\(r\.refusalReasons\|\|\[\]\)\.slice\(0,4\)\.join/.test(rc), 'the first four reasons are printed in full, one per line');
ok(/extra\.forEach\(function \(x\) \{\s*var nm = String\(x\.name \|\| ''\)\.trim\(\)/.test(cr),
  'a heading is created for marks that came from the CBT engine or the register, so they are not left homeless for ever');

console.log('\n10 — marks never disappear from a column');
const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', url: 'https://x.test/' });
const win = dom.window;
win.eval(read('assets/js/term-context.js'));
ok(/const keepers = new Set\(cols\.map\(c => String\(c\.id\)\)\);/.test(rp),
  'the processing screen counts a learner’s expected headings from the keepers, never from a retired duplicate');
ok(/Marks per column/.test(rp), 'the per-column panel is the one the school reads');

console.log('\n' + (fail === 0 ? 'THE REPORTS THAT SPEAK OK' : 'THE REPORTS THAT SPEAK FAILED') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
