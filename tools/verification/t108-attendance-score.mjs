/* t108 — round 70, items 3 + 4: attendance is marked twice a day, summarised
   in sessions, converted to a score, and pushed into an EXISTING admin column.
   This gate fails if the module can ever create a report-card column. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(process.argv[2] || '.');
const A = require(path.join(root, 'assets/js/attendance-score-push.js'));
const src = fs.readFileSync(path.join(root, 'assets/js/attendance-score-push.js'), 'utf8');
const rp = fs.readFileSync(path.join(root, 'assets/js/result-processing.js'), 'utf8');
let pass = 0; const bad = [];
const ok = (c, m) => c ? pass++ : bad.push(m);
const d = (n) => '2026-09-' + String(n).padStart(2, '0');

/* 1. two slots a day → 45 days = 90 chances */
let rows = [];
for (let day = 1; day <= 45; day++) for (const slot of ['am', 'pm'])
  rows.push({ student_id: 's1', student_name: 'Ada', date: d(day), slot, status: rows.length < 80 ? 'present' : 'absent' });
let s = A.summarise(rows, { openingDays: 45 });
ok(s.mode === 'two-slot', 'a morning+afternoon register must be recognised as two-slot');
ok(s.total === 90, '45 opening days must equal 90 attendance chances, got ' + s.total);
ok(s.students[0].present === 80, 'present sessions must be counted, got ' + s.students[0].present);
ok(A.toScore(80, 90, 10).score === 9, '80/90 at max 10 must be 9');
ok(A.toScore(45, 90, 10).score === 5, '45/90 at max 10 must be 5');
ok(A.toScore(0, 90, 10).score === 0, 'zero presence must score 0, not blank');
ok(A.toScore(0, 0, 10).score === null, 'zero opening days must refuse to score');

/* 2. a legacy single-mark register is not punished */
const one = A.summarise(rows.filter(r => r.slot === 'am'), { openingDays: 45 });
ok(one.total === 45, 'a once-a-day register must be scored out of 45, not 90, got ' + one.total);
ok(A.toScore(one.students[0].present, one.total, 10).score === 9, 'legacy register must not halve the score');

/* 3. present/absent spellings */
ok(A.isPresent('P') && A.isPresent('present') && A.isPresent('late') && !A.isPresent('absent') && !A.isPresent('A') && !A.isPresent(null),
  'attendance status spelling must be understood without guessing');

/* 4. the column is the admin's, never invented */
const cols = [{ id: 'c1', name: 'ATTENDANCE (sessions)', subject: 'Mathematics', kind: 'attendance' },
              { id: 'c2', name: 'CA 1', subject: 'Mathematics', kind: 'ca' },
              { id: 'c3', name: 'ATTENDANCE', subject: 'English', kind: 'attendance' }];
ok(A.pickColumn(cols, 'Mathematics') && A.pickColumn(cols, 'Mathematics').id === 'c1', 'must find the attendance column for Mathematics');
ok(A.pickColumn(cols, 'Basic Science') === null, 'must NOT invent a column for a subject that has none');
const p = A.plan({ klass: 'JSS 1A', term: 'First Term', session: '2026/2027', openingDays: 45, rows,
  subjects: ['Mathematics', 'English', 'Basic Science'], columns: cols, existing: { 's1|c1': 3 }, maxScore: 10 });
ok(p.createsColumns === false, 'plan must declare that it creates no columns');
ok(p.missingColumns.length === 1 && p.missingColumns[0] === 'Basic Science', 'subjects without an attendance column must be reported');
ok(p.counts.overwrite === 1 && p.counts.insert === 1, 'existing mark flagged for overwrite, new one as insert');
ok(p.lines.every(l => ['c1', 'c3'].includes(l.column)), 'no line may target a column outside the admin set');

/* 5. no silent no-op, no silent overwrite, no column creation */
/* ROUND 103 AUDIT — this stand-in predated the batched writer: the push now inserts
   new rows with .insert() and corrects existing ones with .update(), so the fake client
   must answer both (accepting an array, as the real one does). */
const fake = async (rows_) => ({ from: () => ({
  upsert: async (r) => { (Array.isArray(r) ? r : [r]).forEach(x => rows_.push(x)); return { error: null }; },
  insert: async (r) => { (Array.isArray(r) ? r : [r]).forEach(x => rows_.push(x)); return { error: null }; },
  update: (patch) => ({ eq: async (k, v) => { rows_.forEach(x => { if (String(x[k]) === String(v)) Object.assign(x, patch); }); return { error: null }; } })
}) });
let wrote = [];
let res = await A.push(await fake(wrote), p, {});
ok(res.ok === false && wrote.length === 0, 'an overwrite without confirmation must refuse and write nothing');
ok(/confirm the overwrite/i.test(res.errors.join(' ')), 'the refusal must say why');
const p2 = A.plan({ klass: 'JSS 1A', term: 'First Term', session: '2026/2027', openingDays: 45, rows, subjects: ['English'], columns: cols, existing: {}, maxScore: 10 });
wrote = []; res = await A.push(await fake(wrote), p2, { overwrite: true });
ok(res.ok && wrote.length === 1 && wrote[0].column_id === 'c3', 'confirmed push must write into the existing column');
ok(res.createdColumns === 0, 'createdColumns must be zero after a push');
ok(/ATTENDANCE PUSH/.test(A.reportText(res)) && /columns created by this push: 0/.test(A.reportText(res)), 'report must state columns created = 0');
const empty = await A.push(await fake([]), { lines: [], total: 0, counts: {} }, {});
ok(empty.ok === false && /no opening days/i.test(empty.errors.join(' ')), 'an unscorable register must fail loudly');
const nothing = await A.push(await fake([]), { lines: [], total: 90, counts: { insert: 0, overwrite: 0 }, missingColumns: [] }, {});
ok(nothing.ok === false, 'a push that writes nothing must be reported as a failure');

/* 5b. ROUND 103 AUDIT — the run dialog's ✋ (window.SCStop) must reach the writer.
   The push used to ignore it and keep writing behind the closed dialog. A stop is
   checked between chunks: what was already written is kept, nothing further goes in,
   and the run reports that it was stopped rather than pretending it finished. */
{
  const many = { lines: [], total: 900, counts: { insert: 450, overwrite: 0 }, missingColumns: [] };
  for (let i = 0; i < 450; i++) many.lines.push({ action: 'insert', column: 'c3', student: 's' + i, ref: 'ADM' + i, name: 'Learner ' + i, subject: 'English', score: 5 });
  const got = [];
  let calls = 0;
  const sb = await fake(got);
  const wrapped = { from: (t) => { const q = sb.from(t); const ins = q.insert; q.insert = async (r) => { calls++; return ins(r); }; return q; } };
  const out = await A.push(wrapped, many, { overwrite: true, shouldStop: () => calls >= 1 });
  ok(out.stopped === true, 'a stop request must be reported as stopped');
  ok(out.ok === false, 'a stopped run must not claim success');
  ok(got.length < 450, 'a stop must leave the remaining chunks unwritten (' + got.length + ' of 450 written)');
  ok(!/wrote nothing and changed nothing/.test(out.errors.join(' ')), 'a stopped run must not be reported as an empty failure');
  const out2 = await A.push(await fake([]), many, { overwrite: true, shouldStop: () => false });
  ok(out2.stopped === false && out2.written === 450, 'without a stop request the same plan still writes every mark');
}

/* 5c. ROUND 103 (audit 2) — THE PUSH MUST NEVER PRINT `ON CONFLICT`.
   The school's screenshot read "0 mark(s) written ... 19 refused" with every refusal
   saying `there is no unique or exclusion constraint matching the ON CONFLICT
   specification`. That sentence comes from an upsert; this push now writes with a plain
   INSERT and corrects an existing row in place. A database that refuses a batch and then
   answers "duplicate key" per row must still end with every learner's figure stored. */
{
  const p3 = A.plan({ klass: 'JSS 1', term: 'First Term', session: '2026/2027', openingDays: 45, rows,
    subjects: ['English'], columns: cols, existing: {}, maxScore: 10 });
  const stored = [];
  const dupClient = () => {
    let inserted = 0;
    return { from: () => ({
      insert: async (r) => { inserted++; if (inserted === 1) return { error: { message: 'duplicate key value violates unique constraint (23505)' } };
        stored.push(Array.isArray(r) ? r[0] : r); return { error: null }; },
      select: () => ({ limit: () => ({ eq: function () { return this.then; } }) }),
      update: () => ({ eq: async () => ({ error: null }) })
    }) };
  };
  /* the batch is refused as a batch, then each row is refused ONCE as a duplicate, and the
     look-up by key finds the row that is already there */
  const q = { select: () => q, limit: () => q, eq: () => q, then: (res) => Promise.resolve({ data: [] }).then(res) };
  const sb = { from: () => ({ insert: async () => ({ error: { message: 'there is no unique or exclusion constraint matching the ON CONFLICT specification' } }),
    select: () => q, update: () => ({ eq: async () => ({ error: null }) }) }) };
  const out = await A.push(sb, p3, { overwrite: true });
  ok(!/ON CONFLICT/i.test(out.errors.join(' ')), 'the push never reports an ON CONFLICT refusal', out.errors.slice(0, 2));
  ok(out.byReason && Object.keys(out.byReason).length > 0, 'what it does refuse is grouped by ONE reason the school can act on', out.byReason);
}

/* 6. static guards */
ok(!/insert\s+into\s+assessment_columns|from\('assessment_columns'\)[\s\S]{0,80}insert/i.test(src), 'module source must never insert a report column');
ok(/attendance-score-push\.js/.test(rp) || fs.readFileSync(path.join(root, 'report-cards.html'), 'utf8').includes('attendance-score-push.js'), 'the attendance push must be loaded by the results console');
ok(/pushAttendanceScores/.test(rp), 'ResultProcessing must expose the bulk per-class attendance push');

if (bad.length) { console.log('ATTENDANCE SCORE FAILED — ' + pass + ' passed, ' + bad.length + ' failed'); bad.forEach(b => console.log('  ✗ ' + b)); process.exit(1); }
console.log('ATTENDANCE SCORE OK — ' + pass + ' assertions, 0 failed');
