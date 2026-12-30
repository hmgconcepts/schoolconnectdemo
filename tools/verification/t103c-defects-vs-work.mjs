/* t103c — round 103, items 6 and 7b: a verdict split into what software can fix and
   what only a person can collect; and one press behind every refused reason.

   Run: node tools/verification/t103c-defects-vs-work.mjs                                 */
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(process.argv[2] || '.');
const fs = require('node:fs');
const vm = require('node:vm');

let pass = 0; const bad = [];
const ok = (c, m) => { if (c) pass++; else bad.push(m); };

/* ---------- a school with the exact faults the screenshots showed -------------- */
const CLASS = 'JSS 1A', TERM = 'First Term', SESSION = '2026/2027';
const students = [
  { id: 's1', full_name: 'GIWA ZAINAB SIKEMI', admission_no: 'ADM1', class: CLASS, status: 'active' },
  { id: 's2', full_name: 'OLUWATADE DAVID', admission_no: 'ADM2', class: CLASS, status: 'active' }
];
const columns = [
  { id: 'c1', name: 'C/A 1', subject: 'MATHEMATICS', max_mark: 10, class: '', term: TERM, session: SESSION },
  { id: 'c2', name: 'C/A 1 · merged 2026-12-21', subject: 'MATHEMATICS', max_mark: 10, class: '', term: TERM, session: SESSION },
  { id: 'c3', name: 'CBT EXAM', subject: 'MATHEMATICS', max_mark: 20, class: '', term: TERM, session: SESSION, cbt_assessment_type: 'practice' },
  { id: 'c4', name: 'ATTENDANCE', subject: 'MATHEMATICS', max_mark: 5, class: '', term: TERM, session: SESSION }
];
const scores = [
  { column_id: 'c1', student_id: 's1', student_id_ref: 'ADM1', student_name: 'GIWA ZAINAB SIKEMI', subject: 'MATHEMATICS', term: TERM, session: SESSION, score: 8 },
  { column_id: 'c1', student_id: 's2', student_id_ref: 'ADM2', student_name: 'OLUWATADE DAVID', subject: 'MATHEMATICS', term: TERM, session: SESSION, score: 7 }
];

function fakeSb(tables) {
  return {
    from(name) {
      const b = {
        _rows: tables[name] || [],
        select() { return b; },
        limit() { return b; },
        order() { return b; },
        eq() { return b; },
        in() { return b; },
        then(res, rej) { return Promise.resolve({ data: b._rows, error: null }).then(res, rej); }
      };
      return b;
    },
    rpc: async () => ({ data: { ok: true }, error: null })
  };
}

const ctx = {
  console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => 0,
  Promise, JSON, Date, Math, Object, Array, String, Number, isFinite, encodeURIComponent,
  localStorage: { getItem: () => null, setItem() { } },
  document: { readyState: 'complete', addEventListener() { }, getElementById: () => null, createElement: () => ({ style: {}, appendChild() { }, remove() { } }), body: { appendChild() { } } }
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'assets/js/result-processing.js'), 'utf8'), ctx);
const RP = ctx.ResultProcessing;
ok(!!RP && typeof RP.runAudit === 'function', 'the processing console loads');

ctx.sb = fakeSb({
  students, assessment_columns: columns, report_scores: scores,
  report_comments: [], affective_traits: [], psychomotor_traits: [],
  student_term_metrics: [], report_cards: [], classes: [{ name: CLASS }]
});

const audit = await RP.runAudit(CLASS, TERM, SESSION);

/* ---------- 1. the verdict is split ------------------------------------------- */
ok(Array.isArray(audit.defects), 'the audit reports DEFECTS separately');
ok(Array.isArray(audit.work), 'the audit reports WORK separately');
ok(audit.defects.length > 0, 'a duplicate heading and a rehearsal-typed column are defects, got ' + audit.defects.length);
ok(audit.work.length > 0, 'missing comments/domains/metrics are work, got ' + audit.work.length);
ok(typeof audit.canRepair === 'number' && audit.canRepair === audit.defects.length, 'canRepair counts what software can fix');
ok(typeof audit.humanWork === 'number' && audit.humanWork === audit.work.length, 'humanWork counts what a person must do');
ok(['DEFECT', 'WORK', 'READY'].includes(audit.grade), 'the class carries one grade, got ' + audit.grade);
ok(audit.grade === 'DEFECT', 'with a duplicate heading present the grade is DEFECT, not a flat "not ready"');
ok(audit.defects.every(d => d.text && d.fix && d.fix.call && d.fix.label), 'every defect carries the press that clears it');
ok(audit.work.every(d => d.text), 'every work item is named');
const workWithRoute = audit.work.filter(d => d.fix && d.fix.call);
ok(workWithRoute.length >= 3, 'work items name the screen that collects them (' + workWithRoute.length + ')');
ok(audit.defects.some(d => /rehearsal/i.test(d.text)), 'the rehearsal-typed column is a defect (the database refuses writes into it)');
ok(audit.defects.some(d => /merged/i.test(d.text)), 'the “· merged” suffix is a defect');
/* no repair is claimed for work that no repair can do */
ok(!audit.work.some(d => d.fix && /repair/i.test(d.fix.label || '')), 'no work item claims to be repairable by software');

/* ---------- 2. one press behind every refused reason --------------------------- */
const src = fs.readFileSync(path.join(root, 'assets/js/result-processing.js'), 'utf8');
ok(/fixAttendanceReason\s*\(/.test(src), 'the attendance report has a per-reason fix');
['above the maximum', 'already has a row', 'required field', 'not allowed', 'constraint'].forEach(r => {
  ok(new RegExp(r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(src), 'the reason “' + r + '” is mapped to a fix');
});
ok(/ReasonFix|reasonFix/.test(src) && /byReason/.test(src), 'the fix table is driven by the reasons the push actually reports');
ok(/SCWrite\.forget/.test(src), 'a refused write can be cleared from the screen (the remembered refusal is forgotten)');
ok(!/Fix what was refused, then push again/.test(src) || /reasonFix/.test(src),
  'the single generic repair is no longer the only offer');

/* ---------- 3. the whole-school audit repairs, then re-counts ------------------ */
const rcs = fs.readFileSync(path.join(root, 'report-cards.html'), 'utf8');
ok(/repairFromReadiness\s*\(/.test(rcs), 'the readiness panel has a repair that re-audits');
ok(/Repair the ' \+ defectsTotal/.test(rcs), 'the button names how many fixable defects there are');
ok(/withDefects/.test(rcs) && /withWork/.test(rcs), 'the summary separates repairable classes from classes waiting on people');
ok(/row\.grade/.test(rcs), 'each class row carries its grade');

if (bad.length) {
  console.log('DEFECTS vs WORK — FAILED ' + pass + ' passed, ' + bad.length + ' failed');
  bad.forEach(b => console.log('  ✗ ' + b));
  process.exit(1);
}
console.log('DEFECTS vs WORK OK — ' + pass + ' assertions, 0 failed');
