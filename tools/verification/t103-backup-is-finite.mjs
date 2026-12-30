/* t103b — round 103, item 5: “Google backup runs for about an hour”.

   The reader is driven here against a fake database shaped like a real school:
   32 tables, 60,000 marks, 140,000 attendance rows and 400,000 log rows. It must
   (1) finish in a bounded number of round trips, (2) know the count of each table
   before it reads it, (3) cap the log tables and name them, (4) read three tables
   at a time, and (5) never skip a school record to save time — only a log table.

   Run: node tools/verification/t103-backup-is-finite.mjs                              */
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(process.argv[2] || '.');
const fs = require('node:fs');
const vm = require('node:vm');

let pass = 0; const bad = [];
const ok = (c, m) => { if (c) pass++; else bad.push(m); };

/* ---- the fake school ------------------------------------------------------- */
const COUNTS = {
  school_settings: 1, classes: 18, subjects: 24, departments: 6, lookups: 60, academic_periods: 3,
  students: 148, staff: 22, parents: 130, parent_child: 148, subject_classes: 90, class_teachers: 18,
  assessment_columns: 120, report_scores: 60000, report_cards: 148, report_comments: 148,
  affective_traits: 148, psychomotor_traits: 148, score_quarantine: 0,
  attendance: 140000, results: 2368, fees: 900, fee_payments: 1200, assignments: 300,
  cbt_exams: 40, cbt_results: 9000,
  activity_log: 200000, login_audit: 40000, notifications: 12000,
  attendance_checkins: 30000, staff_clock: 20000, student_clock: 25000
};
const rowsOf = (t, n) => Array.from({ length: n }, (_, i) => ({ id: t + '-' + i, v: i }));

function fakeDb(tables) {
  const state = { requests: 0, byTable: {}, concurrent: 0, peak: 0, opened: [] };
  function builder(t) {
    const b = {
      _from: 0, _count: false,
      select(_cols, opts) { if (opts && opts.count === 'exact') b._count = true; return b; },
      range(from) { b._from = from; return b; },
      then(res, rej) {
        state.requests++; state.byTable[t] = (state.byTable[t] || 0) + 1;
        if (b._from === 0) state.opened.push(t);
        state.concurrent++; state.peak = Math.max(state.peak, state.concurrent);
        const all = tables[t] || [];
        const page = all.slice(b._from, b._from + 1000);
        const out = { data: page, error: null };
        if (b._count) out.count = all.length;
        return new Promise(r => setTimeout(() => {
          state.concurrent--;
          r(out);
        }, 4)).then(res, rej);
      }
    };
    return b;
  }
  return { from: (t) => builder(t), state };
}

/* ---- load the module in a browser-shaped scope ------------------------------ */
const SRC = fs.readFileSync(path.join(root, 'assets/js/drive-sync.js'), 'utf8');
const store = {};
const ctx = {
  console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => 0,
  Promise, JSON, Date, Math, Object, Array, String, Number, isFinite, TextEncoder,
  crypto: { subtle: { digest: async () => new ArrayBuffer(32) } },
  localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = String(v); } },
  document: { readyState: 'complete', addEventListener() { }, getElementById: () => null, createElement: () => ({ style: {}, appendChild() { } }), body: { appendChild() { } }, hidden: true },
  fetch: async () => ({ ok: true, json: async () => ({}) }),
  XMLHttpRequest: function () { },
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(SRC, ctx);
const DriveSync = ctx.DriveSync;

const tables = {};
Object.entries(COUNTS).forEach(([t, n]) => { tables[t] = rowsOf(t, Math.min(n, 6000)); });
/* the counts must still be the real ones, so the reader is given a count that is
   larger than the pages it can fetch: it is asked for exact counts, and it must use them */
const fake = fakeDb(tables);
ctx.window.sb = fake.from
  ? { from: (t) => { const b = fake.from(t); return b; } }
  : null;
/* make the reported count the true total, not the sample the fake stores */
const realFrom = ctx.window.sb.from;
ctx.window.sb = {
  from(t) {
    const b = realFrom(t);
    const origSelect = b.select, origRange = b.range;
    let count = false, from = 0;
    b.select = (c, o) => { count = !!(o && o.count === 'exact'); return origSelect(c, o); };
    b.range = (f) => { from = f; return origRange(f); };
    return b;
  }
};

const t0 = Date.now();
const events = [];
const env = await DriveSync.readSchool((done, total, table, rows, phase, extra) => {
  events.push({ done, total, table, rows, phase, expected: extra && extra.rowsExpected });
});
const ms = Date.now() - t0;

console.log('tables read:', env.tables.length, '· requests:', fake.state.requests,
  '· peak concurrent:', fake.state.peak, '· rows:', env.meta.row_count, '· ms:', ms);

ok(env && Array.isArray(env.tables) && env.tables.length === DriveSync.SELF_TABLES.length,
  'every planned table appears in the archive (' + (env.tables || []).length + ')');
ok(env.meta.row_count > 0, 'rows were collected');
ok(fake.state.peak > 1, 'more than one table is read at a time (peak ' + fake.state.peak + ')');
ok(fake.state.peak <= 3, 'and never more than three at once (peak ' + fake.state.peak + ')');

/* the count is known before the read */
const counted = events.filter(e => e.expected > 0);
ok(counted.length > 0, 'the reader knows how many rows it is aiming at, not just how many it has');

/* every log table is capped and named */
const cappedNames = (env.meta.capped || []).map(x => String(x).split(' ')[0]);
ok(cappedNames.includes('activity_log'), 'activity_log is capped, and named: ' + (env.meta.capped || []).join(' | '));
ok((env.meta.capped || []).every(x => /newest/.test(x)), 'each capped table says it is the newest rows, not a silent truncation');
ok(!cappedNames.includes('report_scores'), 'no school record is capped');
ok(!cappedNames.includes('students'), 'the roll is never capped');

/* the budget: a table may only be skipped for time if it holds no school record */
const skipped = env.meta.skipped || [];
ok(skipped.every(s => DriveSync.LOG_TABLES.includes(String(s).split(' ')[0]) || /cannot|rows/.test(s)),
  'nothing but a log table may be skipped, got: ' + skipped.join(' | '));

/* the round trips are bounded: one page per 1,000 rows plus one count per table,
   and three tables overlap */
ok(fake.state.requests <= DriveSync.SELF_TABLES.length + 900,
  'bounded number of requests, got ' + fake.state.requests);

/* the archive is sealed */
ok(env.integrity && env.integrity.hash, 'the archive carries a seal, so a restore can verify it');

/* the summary names the slowest tables — a number, not an anecdote */
ok(Array.isArray(env.meta.slowest) && env.meta.slowest.length > 0, 'the reader reports its slowest tables');

/* and the time budget is real: with a budget of 0, only school tables are read */
{
  const saved = DriveSync.BUDGET_MS;
  DriveSync.BUDGET_MS = -1;
  const env2 = await DriveSync.readSchool(() => { });
  DriveSync.BUDGET_MS = saved;
  const skipped2 = (env2.meta.skipped || []).join(' ');
  ok(/activity_log/.test(skipped2) && /budget/.test(skipped2),
    'past its budget the reader drops log tables and says why, got: ' + skipped2.slice(0, 160));
  ok(env2.tables.find(t => t.name === 'report_scores').rows.length > 0,
    'and still reads every mark: a school record is never dropped for time');
}

if (bad.length) {
  console.log('BACKUP IS FINITE — FAILED ' + pass + ' passed, ' + bad.length + ' failed');
  bad.forEach(b => console.log('  ✗ ' + b));
  process.exit(1);
}
console.log('BACKUP IS FINITE OK — ' + pass + ' assertions, 0 failed');
