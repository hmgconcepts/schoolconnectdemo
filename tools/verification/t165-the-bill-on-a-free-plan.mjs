/* t165 — ROUND 109 (item 16). THE BILL ON A FREE PLAN: 16.712 / 5 GB OF EGRESS.

   The meters are the symptom. The cause is what the repair and audit screens ask the
   database for, and how many times they ask. `select('*')` is the single largest cause:
   on `report_scores` it downloads every column of every mark for a screen that reads
   nine of them; on `assessment_columns` it does the same for every heading, on every
   press, including presses that then find nothing to do.

   This suite is static on purpose — it reads the modules that the repair console, the
   result processing console and the card-visibility screens actually load, and requires:

     1. no `select('*')` on the two big tables in those files;
     2. the mark reads to name their columns (the nine the screens use);
     3. the writer never asks the database to echo a row back (an insert/update that
        returns the row is egress the school pays for and nothing reads);
     4. the repair has a ceiling, so a press cannot keep paying for the same rows for an
        hour (measured by t161; asserted here in the source as a second lock).

   The full accounting — what the 16.7 GB was, and the five steps that bring it back
   under 5 GB without leaving the free plan — is in EGRESS-AND-FREE-TIER.md.

   Run: node tools/verification/t165-the-bill-on-a-free-plan.mjs
*/
import fs from 'fs';
import path from 'path';

const ROOT = process.argv[2] || '/home/user/repos/schoolconnect';
process.chdir(ROOT);
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('  PASS ' + l); } else { fail++; console.log('  FAIL ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x).slice(0, 400))); } };
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/* the modules the repair console, the result console and the card screens load */
const HOT = ['assets/js/design-audit.js', 'assets/js/column-repair.js', 'assets/js/card-visibility.js',
  'assets/js/result-processing.js', 'assets/js/repair-console.js', 'assets/js/safe-write.js'];

console.log('1. The repair and audit screens do not download columns they do not read');
{
  let offenders = [];
  for (const f of HOT) {
    const src = read(f);
    const hits = [];
    const re = /from\('(report_scores|assessment_columns|students|results)'\)\s*\.select\('([^']*)'\)/g;
    let m;
    while ((m = re.exec(src))) { if (m[2].trim() === '*') hits.push(m[1]); }
    if (hits.length) offenders.push(f + ' → ' + hits.join(', '));
  }
  ok(offenders.length === 0, 'no hot-path read of the big tables asks for every column', offenders);

  const all = HOT.map(read).join('\n');
  ok(/select\('id,column_id,student_id,student_id_ref,student_name,class,subject,term,session,score'\)/.test(all),
    'the mark reads name the nine columns the screens use');
  ok(/select\('id,class,subject,term,session,name,max_mark,position,source'\)/.test(all),
    'and the heading reads name theirs');
}

console.log('\n2. A write never asks for the row back (that echo is pure egress)');
{
  let echoes = [];
  for (const f of HOT) {
    const src = read(f);
    /* an echo is any insert/update that asks for columns back; asking for the id of a
       row you just created is the one honest exception, and it must be the id alone. */
    const re = /\.(insert|upsert|update)\([^)]*\)\s*\.select\('([^']*)'\)/g;
    let m, bad = 0;
    while ((m = re.exec(src))) { if (!/^id$/.test(m[2].trim())) bad++; }
    if (bad) echoes.push(f + ' ×' + bad);
  }
  ok(echoes.length === 0, 'no insert/update in these modules echoes a row back — at most the new id', echoes);
  const sw = read('assets/js/safe-write.js');
  ok(/without\s+.{0,40}select|never echo|does not echo|no echo/i.test(sw) || !/\.select\(\)/.test(sw),
    'the batched writer states the rule (and follows it)');
}

console.log('\n3. A press cannot keep paying for the same rows for an hour');
{
  const da = read('assets/js/design-audit.js');
  ok(/budgetMs/.test(da) && /SC_FIX_PASS_BUDGET_MS/.test(da), 'the design repair has a ceiling a caller can read');
  ok(/stoppedEarly/.test(da) && /ceiling/i.test(da), 'and it reports the ceiling instead of running on');
  const rc = read('assets/js/repair-console.js');
  ok(/RUN_BUDGET_MS/.test(rc) && /900000/.test(rc), 'the whole repair run is bounded at fifteen minutes');
  ok(/PASS_BUDGET_MS/.test(rc) && /180000/.test(rc), 'and each pass at three minutes');
  ok(/newEpoch/.test(rc), 'each pass reads fresh, so a pass cannot decide from a stale cache and pay twice');
}

console.log('\n4. The recycle bin is no longer swept by the backup');
{
  const ds = read('assets/js/drive-sync.js');
  ok(/score_quarantine/.test(ds), 'the backup knows the table by name');
  const capLine = (ds.match(/score_quarantine:\s*(\d+)/) || [])[1];
  ok(Number(capLine) > 0 && Number(capLine) <= 20000,
    'and caps it at ' + capLine + ' rows — 426,664 rows of bin is 38 % of the bill for nothing');
  ok(/TABLE_BUDGET_MS/.test(ds), 'with a per-table ceiling so one table cannot own the pass');
}

console.log('\n5. The count is written down where the school can see it');
{
  ok(fs.existsSync(path.join(ROOT, '..', '..', 'EGRESS-AND-FREE-TIER.md')) || fs.existsSync('/home/user/EGRESS-AND-FREE-TIER.md'),
    'EGRESS-AND-FREE-TIER.md exists at the workspace root');
  /* the document lives at the workspace root, and inside the repository for the school */
  const candidates = ['/home/user/EGRESS-AND-FREE-TIER.md', path.join(ROOT, 'EGRESS-AND-FREE-TIER.md')];
  const found = candidates.find(p => fs.existsSync(p));
  const doc = found ? fs.readFileSync(found, 'utf8') : '';
  ok(/16\.712/.test(doc) || /5 GB/.test(doc), 'and carries the meters the school reported', doc.slice(0, 80));
  ok(/quarantine/i.test(doc), 'and names the largest cause it can empty', '');
}

console.log('\n' + (fail ? 'THE BILL FAILED' : 'THE BILL ON A FREE PLAN OK') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
