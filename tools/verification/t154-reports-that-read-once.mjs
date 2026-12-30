/* t154 — ROUND 101. A REPORT THAT READS, INSTEAD OF ONE THAT REPEATS ITSELF.

   Two screenshots from the school, two symptoms, one cause — the report was written for a
   programmer, not for the person holding the phone:

     1. "Template tidied" listed the same sentence eighteen times:
          move Ada: Mark is above the maximum 18
          move Bola: Mark is above the maximum 18
          … eighteen times
        Eighteen identical lines are ONE problem (the maximum is wrong), not eighteen, and
        printing them one after another is what makes a finished job look endless. They are
        grouped now: one line, the count, and the first few learners named. The individual
        lines are still available (`out.errorsRaw`, `res.findings`) for the audit screen.

     2. "🛠 Fix all safe issues → Repair these 55034 item(s)". Fifty-five thousand is a
        census of ROWS, not a list of things to do. Sixteen copies of one heading read as
        sixteen thousand marks over a wrong maximum. The button now counts ACTIONS (one
        merge, one raised maximum, one re-file) and reports the rows they touch beside it,
        so the number on the button can be watched going down to zero.

   Run: node tools/verification/t154-reports-that-read-once.mjs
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
  if (p === '/t154.html') {
    r.writeHead(200, { 'content-type': 'text/html' });
    return r.end('<!doctype html><meta charset="utf-8"><title>t154</title>'
      + '<script src="assets/js/data-plane.js"></script>'
      + '<script src="assets/js/column-scope.js"></script>'
      + '<script src="assets/js/column-repair.js"></script>'
      + '<script src="assets/js/sheet-audit.js"></script>'
      + '<script src="assets/js/design-audit.js"></script>'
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
await p.goto(BASE + '/t154.html', { waitUntil: 'load' });

const r = await p.evaluate(async () => {
  const out = {};

  /* ---------- 1. the eighteen identical lines ---------- */
  const eighteen = [];
  for (let i = 1; i <= 18; i++) eighteen.push('move Learner ' + i + ': Mark is above the maximum 18');
  out.collapsed = SCRepair.collapseNotes(eighteen);
  out.single = SCRepair.collapseNotes(['move Ada: Mark is above the maximum 18']);
  out.mixed = SCRepair.collapseNotes([
    'move Ada: Mark is above the maximum 18',
    'move Bola: Mark is above the maximum 18',
    'move Ada: the row could not be written'
  ]);

  /* ---------- 2. the sheet audit groups the same way ---------- */
  const findings = [];
  for (let i = 1; i <= 18; i++) findings.push({ severity: 'blocker', code: 'over-maximum', doc: 'subject sheet', text: 'Learner ' + i + ': 39 is above the maximum of 18', who: 'Learner ' + i });
  findings.push({ severity: 'blocker', code: 'duplicate-learner', doc: 'subject sheet', text: 'the same learner appears 3 times' });
  const g = SCSheetAudit.groupFindings(findings);
  out.grouped = g;
  out.reportText = SCSheetAudit.reportText({ findings: findings, summary: SCSheetAudit.summarise(findings) });

  /* ---------- 3. the button counts ACTIONS, not rows ---------- */
  /* a fake school: six designed headings, sixteen Attendance copies, 900 marks over a max */
  const cols = [], scores = [];
  let n = 0;
  const designed = [
    { name: 'Assignment', max_mark: 5 }, { name: 'C/A1', max_mark: 10 }, { name: 'C/A 2', max_mark: 20 },
    { name: 'CBT EXAM', max_mark: 20 }, { name: 'Paper Exam', max_mark: 40 }, { name: 'Attendance', max_mark: 5 }
  ];
  designed.forEach(h => cols.push({ id: 'c' + (++n), name: h.name, max_mark: h.max_mark, class: '', subject: 'ISLAMIC STUDIES', term: 'First', session: '2026/2027', position: n, source: 'manual' }));
  for (let i = 0; i < 16; i++) cols.push({ id: 'd' + i, name: 'Attendance', max_mark: 5, class: '', subject: 'ISLAMIC STUDIES', term: 'First', session: '2026/2027', position: 20 + i, source: 'manual' });
  const students = [];
  for (let w = 1; w <= 50; w++) students.push({ id: 'u' + w, full_name: 'Learner ' + w, admission_no: 'ADM' + w, class: 'JSS 1', status: 'active' });
  /* 900 attendance marks at 9.23 under a maximum of 5 — the school's own numbers, scaled */
  for (let w = 1; w <= 50; w++) {
    for (let c = 0; c < 18; c++) {
      scores.push({ id: 'r' + (w * 20 + c), column_id: c < 6 ? 'c6' : 'd' + ((w + c) % 16), student_id: 'u' + w, student_id_ref: 'ADM' + w, student_name: 'Learner ' + w, class: 'JSS 1', subject: 'ISLAMIC STUDIES', term: 'First', session: '2026/2027', score: 9.23 });
    }
  }
  const plan = SCDesign.analyse({ columns: cols, scores: scores, students: students, subjects: [{ name: 'ISLAMIC STUDIES', classes: '' }] }, { term: 'First', session: '2026/2027' });
  out.plan = { repairTotal: plan.repairTotal, repairActions: plan.repairActions, affectedRows: plan.affectedRows, overMaxHeadings: plan.overMaxHeadings, overMaxMarks: plan.overMaxMarks, doubleStoredCells: plan.doubleStoredCells, duplicates: plan.counts ? plan.counts.duplicates : null };
  return out;
});

console.log('\n1. THE NOTE THAT REPEATED EIGHTEEN TIMES');
{
  ok(r.collapsed.length === 1, 'eighteen identical notes become ONE line (' + r.collapsed.length + ')', r.collapsed);
  ok(/^18 × /.test(r.collapsed[0] || ''), 'and it says how many: "18 × …"', r.collapsed[0]);
  ok(/Mark is above the maximum 18/.test(r.collapsed[0] || ''), 'the reason is still there, in words', r.collapsed[0]);
  ok(/Learner 1/.test(r.collapsed[0] || '') && /and 14 more/.test(r.collapsed[0] || ''), 'the first learners are named and the rest are counted', r.collapsed[0]);
  ok(r.single.length === 1 && !/×/.test(r.single[0]), 'a note that happens once is printed as it happened, without a count', r.single);
  ok(r.mixed.length === 2, 'two different reasons give two lines, not three (' + r.mixed.length + ')', r.mixed);
}

console.log('\n2. THE SHEET AUDIT PRINTS IT THE SAME WAY');
{
  const over = (r.grouped || []).filter(f => f.code === 'over-maximum');
  ok(over.length === 1, 'eighteen per-learner over-maximum findings are one row on the report (' + over.length + ')');
  ok(over[0] && over[0].count === 18, 'and the row carries the count (18)', over[0] && over[0].count);
  ok(/18 × 39 is above the maximum of 18/.test(over[0] ? over[0].text : ''), 'the sentence leads with the count and then the reason', over[0] && over[0].text);
  ok((r.grouped || []).length === 2, 'a different problem keeps its own line (' + (r.grouped || []).length + ' groups)');
  ok(/18 × 39 is above the maximum of 18/.test(r.reportText), 'the text the school can copy says "18 ×", not eighteen lines');
  ok((r.reportText.match(/is above the maximum of 18/g) || []).length === 1, 'the same sentence appears once in the whole report');
}

console.log('\n3. THE BUTTON COUNTS THINGS TO DO, NOT ROWS');
{
  ok(r.plan.repairActions > 0, 'the plan still has work to do (' + r.plan.repairActions + ' action(s))', r.plan);
  ok(r.plan.repairTotal === r.plan.repairActions, 'and the number on the button is that count of actions (' + r.plan.repairTotal + ')');
  ok(r.plan.repairTotal < r.plan.affectedRows, 'it is far smaller than the rows those actions touch (' + r.plan.repairTotal + ' vs ' + r.plan.affectedRows + ')');
  ok(r.plan.overMaxMarks >= 100 && r.plan.overMaxHeadings <= 6, 'nine hundred over-maximum marks are counted as a handful of headings (' + r.plan.overMaxMarks + ' marks, ' + r.plan.overMaxHeadings + ' heading(s))');
  ok(r.plan.repairTotal < 60, 'so the button says a number a person can watch go to zero, not 55,034 (' + r.plan.repairTotal + ')');
  ok(r.plan.doubleStoredCells === 50 && r.plan.affectedRows > 1500, 'a cell stored many times is ONE thing to fix, with the extra rows counted beside it (' + r.plan.doubleStoredCells + ' cell(s), ' + r.plan.affectedRows + ' row(s))');
}

console.log('\n4. THE PAGE ITSELF');
{
  const page = fs.readFileSync(path.join(ROOT, 'report-cards.html'), 'utf8');
  ok(/thing\(s\) to do/.test(page) && /mark\(s\) affected/.test(page), 'the repair button shows actions and the marks they touch');
  ok(/const run = this\._run\('🏁 Print readiness/.test(page), '"Print readiness — every class" runs under a real dialog with stages');
  ok(/SCStop && SCStop\.requested\) \{ stopNote/.test(page), 'and it can be stopped from that dialog');
  ok(!/report_scores'\)\.select\('\*'\)\.limit\(\d+\)/.test(page), 'no screen measures a truncated school (no row ceiling on the marks)');
  ok(/_plane\(table, opts\)/.test(page) && /this\._plane\('report_scores'/.test(page), 'the screens read through the data plane, so one sweep pays for the school once');
  ok(/collapseNotes/.test(fs.readFileSync(path.join(ROOT, 'assets/js/column-repair.js'), 'utf8')), 'the note-collapsing lives in the repair engine, not in a screen');
}

ok(errs.length === 0, 'no page error during any of it', errs.slice(0, 3));

await b.close(); srv.close();
console.log('\n' + (fail ? 'REPORTS THAT READ ONCE — ' + fail + ' failed, ' + pass + ' passed' : 'REPORTS THAT READ ONCE OK — ' + pass + ' passed, 0 failed'));
process.exit(fail ? 1 : 0);
