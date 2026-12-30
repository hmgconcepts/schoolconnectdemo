/* t152 — ROUND 103 (audit 3): THE REPAIRS THAT NEVER FINISHED, AND THE HEADINGS THAT
   "DID NOT EXIST" WHILE MARKS WERE BEING WRITTEN INTO THEM.

   Three faults from the school's screenshots are pinned here, each with the reason it
   happened, so none of them can come back quietly:

     1 "🧽 One heading, one name, every maximum            failed: did not answer within 75s"
       "🛠 Marks filed under a heading the software invented failed: did not answer within 75s"
        — every pass was handed the same 75 s, including the two that read every heading
          and every mark in the school. They now carry their own five-minute budget, a
          pass cut by the clock is retried once (they are idempotent), and a pass that is
          still cut says what to press instead of "failed".

     2 "192 exam(s) examined · 0 ready · 192 blocked — the heading “CBT EXAM” does not exist
        for SSS 1 in First Term — create it on the Report card page", while the push wrote
        marks into that heading. The audit demanded an exact class and a byte-identical
        period; the push accepts the school-wide heading (`class = '*'`) and the school's
        own spelling. One definition now.

     3 "6 of 6 classes have blockers — 18 mark(s) belong to a learner who is not in this
        class", on every class, and the 18 was always the size of JSS 1: each class was
        blaming the other classes' marks in the SAME school-wide heading. A row is only a
        stray for the class it claims.

   Run: node tools/verification/t152-repairs-that-finish.mjs
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, what, extra) => {
  if (cond) { pass++; console.log('  PASS ' + what); }
  else { fail++; console.log('  FAIL ' + what + (extra ? '  ' + extra : '')); }
};

const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', url: 'https://x.test/' });
const win = dom.window;

function evalFile(p) {
  const code = read(p);
  try { win.eval(code); } catch (e) {
    /* a page script may want a DOM it cannot find; that is not this suite's business */
    if (!/not defined|Cannot read|null/.test(String(e && e.message))) throw e;
  }
}
['assets/js/term-context.js', 'assets/js/result-readiness.js'].forEach(evalFile);

/* ------------------------------------------------------------------ 1 the budgets */
console.log('\n1 — a heavy repair is given time to finish, and a cut pass is not a failure');
const rc = read('assets/js/repair-console.js');

ok(/code: 'tidy', budget: 300000/.test(rc), '“one heading, one name, every maximum” carries a five-minute budget of its own');
ok(/code: 'design', budget: 300000/.test(rc), '“marks filed under a heading the software invented” carries a five-minute budget of its own');
ok(/var perPass = Math\.min\(p\.budget \|\| PASS_BUDGET_MS, Math\.max\(2000, budgetLeft\(\)\)\);/.test(rc),
  'the loop uses the pass’s own budget, never the flat 75 s for everything');
ok(/continuing where it stopped \(it is safe to repeat\)/.test(rc), 'a pass cut by the clock is retried once, and says so on screen');
ok(/press “🔧 Repair everything that can be repaired” again and it continues from where it stopped/.test(rc),
  'a pass that is cut twice reports the button that continues it — never “failed: did not answer within 75s”');
ok(!/note: 'failed: ' \+ m, failed: true/.test(rc), 'the bare “failed: …” line is gone for timeouts');
ok(/num\(root\.SC_FIX_RUN_BUDGET_MS\) \|\| 900000/.test(rc), 'the whole run is bounded at fifteen minutes, so it still always ends');
/* the arithmetic the school needs: two heavy passes must fit inside the run budget */
const passBudget = 300000, runBudget = 900000;
ok(passBudget * 2 + 120000 + 90000 < runBudget,
  'the run budget can hold both heavy passes, the first count and the proof, with room to spare');

/* --------------------------------------------------- 2 a heading that the push will find */
console.log('\n2 — the audit and the push now answer “does this heading exist?” the same way');
const re = read('assets/js/report-engine.js');
ok(/const _classOk=\(colClass,examClass\)/.test(re), 'the audit has one class test, used for every exam');
ok(/if\(!c\|\|c==='\*'\) return true;\s*\/\* school-wide: valid for every class \*\//.test(re),
  'a school-wide heading (`class = \'*\'`) is a valid destination for every class');
ok(/return c\.replace\(\/\[\^a-z0-9\]\/g,'\'\)===e\.replace\(\/\[\^a-z0-9\]\/g,'\'\);/.test(re),
  '“SSS 1” and “SSS1”, “JSS 1 A” and “JSS1A” are one class once punctuation is gone');
ok(/const _periodOk=\(colVal,examVal,kind\)=>/.test(re), 'the period is compared through the school’s own normaliser');
ok(/if\(!a\|\|!b\) return true;\s*\/\* an unrecorded side accepts any period \*\//.test(re),
  'an exam with no session recorded is not blocked by a session on the column');
ok(/const existsFor=\(e,name\)=>\{[\s\S]{0,400}?_classOk\(c\.class,e\.class\)/.test(re),
  'existsFor uses the tolerant class test');
ok(!/const have=\{\}; \(cols\|\|\[\]\)\.forEach/.test(re), 'the exact-match table that produced 192 false “missing heading” rows is gone');

/* ---------------------------------------------------- 3 a shared heading is not a stray */
console.log('\n3 — another class’s mark in a shared heading is not this class’s blocker');
const RR = win.SCReadiness || win.ResultReadiness || win.RR;
ok(!!RR, 'the readiness engine loaded');
if (RR) {
  const TERM = 'First Term', SESS = '2025/2026';
  const classes = ['JSS 1', 'JSS 2'];
  const roster = [];
  classes.forEach((c) => { for (let i = 1; i <= 18; i++) roster.push({ id: c + '-' + i, full_name: c + ' Learner ' + i, class: c, admission_no: c + i }); });
  /* ONE school-wide heading, marked for every learner of both classes — the design the
     school actually runs */
  const col = { id: 'CBT', name: 'CBT EXAM', class: '*', subject: 'CBT', term: TERM, session: SESS, max_mark: 20 };
  const scores = [];
  classes.forEach((c) => { for (let i = 1; i <= 18; i++) scores.push({ id: c + i, column_id: 'CBT', student_id: c + '-' + i, student_name: c + ' Learner ' + i, class: c, subject: 'CBT', term: TERM, session: SESS, score: 12 }); });

  const D = {
    students: roster, columns: [col], scores,
    subjects: classes.map((c) => ({ name: 'CBT', class: c, term: TERM, session: SESS })),
    terms: [TERM], sessions: [SESS], comments: [], behaviour: [], attendance: [], periods: [], affective: [], psychomotor: [], metrics: [], fees: [], health: [],
    exams: [], truncated: false, partialRead: [],
  };
  let a = null;
  try { a = RR.analyse(Object.assign({}, D, { class: 'JSS 2', term: TERM, session: SESS })); } catch (e) { console.log('    analyse threw: ' + e.message + ' :: ' + String(e.stack || '').split('\n')[1]); }
  ok(!!a, 'the class is analysed');
  if (a) {
    const stray = (a.blockers || []).find((b) => b.code === 'stray-marks');
    ok(!stray, 'JSS 2 is not told that JSS 1’s 18 marks are its own strays', stray ? '(still ' + stray.n + ')' : '');
  }
  /* …and a row that DOES claim this class, with a learner off the roll, is still caught */
  const D2 = JSON.parse(JSON.stringify(D));
  D2.scores.push({ id: 'x1', column_id: 'CBT', student_id: 'ghost', student_name: 'Ghost Learner', class: 'JSS 2', subject: 'CBT', term: TERM, session: SESS, score: 9 });
  const a2 = RR.analyse(Object.assign({}, D2, { class: 'JSS 2', term: TERM, session: SESS }));
  const s2 = (a2.blockers || []).find((b) => b.code === 'stray-marks');
  ok(!!s2 && s2.n === 1, 'a mark filed under this class for somebody not on its roll is still a blocker (1)', s2 ? 'n=' + s2.n : 'missing');
  ok(/name this class but their learner is not on its roll, or name no class anybody has/.test(read('assets/js/result-readiness.js')),
    'the sentence says exactly what it means — a wrong-class mark and a mark nobody owns are both named');
}

console.log('\n' + (fail === 0 ? 'REPAIRS THAT FINISH OK' : 'REPAIRS THAT FINISH FAILED') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);
