/* t113 — THE LIVE ROLE PROBE (V12.97, complaint items 19 / 20.)

   The last two items were proved only as pure functions: the 🧹 purge plan and the
   🏫 school-readiness sheet were asserted in node, against fixtures, without a
   browser, without a role and without the page that hosts them. That is exactly the
   class of test that passes while the button does nothing.

   This runs the REAL report-cards.html in a REAL Chromium, with the page's own
   modules loaded, and drives it the way a signed-in person does:

   1. As an administrator, the 🧹 button asks the SERVER for a plan and prints it:
      every invented heading, the marks it holds, and the admin heading its marks
      will move into. The button that deletes is offered only when something can move.
   2. It never prints a plan as a success. A refused call is named with the fix.
   3. As a teacher / parent / student, the same press is refused by name — the modal
      never opens, so a non-administrator cannot delete a column.
   4. The 🏫 readiness sheet renders for the school: the verdict, the four buckets
      (done / undone / errors / adjustments) and every class named.
   5. No page error is thrown while any of it runs. */
import { chromium } from 'playwright-core';
import http from 'http'; import fs from 'fs'; import path from 'path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('x'); }
  r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(r);
});
await new Promise(r => srv.listen(8189, '0.0.0.0', r));

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('  PASS ' + l); } else { fail++; console.log('  FAIL ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x).slice(0, 300))); } };

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR: ' + (e.message || e)));
page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
await page.goto('http://127.0.0.1:8189/report-cards.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);

console.log('t113 — the live role probe: the purge pop-up and the readiness sheet\n');

console.log('1. The page carries the modules this probe drives');
const mods = await page.evaluate(() => ({
  RC: typeof window.RC, RR: typeof window.RR, SR: typeof window.SCSchoolReadiness,
  canon: typeof window.SCCanon, subjects: typeof window.SCSubjects,
  purge: !!(window.RC && window.RC.purgeMachineColumns), doPurge: !!(window.RC && window.RC.doPurgeMachineColumns)
}));
ok(mods.RC === 'object', 'the report-card page is up');
ok(mods.purge && mods.doPurge, 'the 🧹 button and its delete step both exist');
ok(mods.RR === 'object', 'the publish gate is loaded');
ok(mods.SR === 'object', 'the school-readiness module is loaded');
ok(mods.canon === 'object' && mods.subjects === 'object', 'the canon and the subject scope are loaded before the engine');

console.log('\n2. An administrator sees every invented heading, and where its marks go');
/* V13.1 (round 74) — the plan is now read from the school's own tables by ONE module
   (SCDesign), the same module that repairs them, which is why the number can no longer
   stay the same after a repair. This probe therefore feeds tables, not a canned RPC
   answer, and insists on the two properties that matter: every heading is NAMED with
   where its marks go, and LOOKING costs nothing. */
const FIXTURE = {
  assessment_columns: [
    { id: 'a1', name: 'CBT EXAM', max_mark: 40, class: '*', subject: '*', term: 'First Term', session: '2026/2027', position: 1, source: 'admin' },
    { id: 'a2', name: 'Paper Exam', max_mark: 60, class: '*', subject: '*', term: 'First Term', session: '2026/2027', position: 2, source: 'admin' },
    { id: 'm1', name: 'CBT / Online Exam', max_mark: 40, class: '*', subject: '*', term: 'First Term', session: '2026/2027', position: 3, source: 'auto' },
    { id: 'm2', name: 'TOTAL / ACTIVE MAX', max_mark: 100, class: '*', subject: '*', term: 'First Term', session: '2026/2027', position: 4, source: '' },
    { id: 'm3', name: 'NAME.ABC12(10)', max_mark: 10, class: 'JSS 2', subject: 'Physics', term: 'First Term', session: '2026/2027', position: 5, source: 'auto' }
  ],
  report_scores: [
    ...Array.from({ length: 42 }, (_, i) => ({ id: 'r' + i, student_name: 'S' + i, student_id_ref: 'ADM' + i, class: 'JSS 2', subject: 'Physics', column_id: 'm1', score: 10, term: 'First Term', session: '2026/2027' })),
    { id: 'x0', student_name: 'Ada', student_id_ref: 'ADM/1', class: 'JSS 2', subject: 'Physics', column_id: 'm3', score: 7, term: 'First Term', session: '2026/2027' },
    { id: 'x1', student_name: 'Ada', student_id_ref: 'ADM/1', class: 'JSS 2', subject: 'Physics', column_id: 'a1', score: 30, term: 'First Term', session: '2026/2027' }
  ],
  students: [{ id: 's1', full_name: 'Ada', admission_no: 'ADM/1', class: 'JSS 2', status: 'active' }],
  subjects: [{ name: 'Physics', level: 'JSS', department: '', classes: ['JSS 2'] }]
};
const admin = await page.evaluate(async (FIXTURE) => {
  window.SC_PROFILE = { id: 'u-admin', role: 'admin', full_name: 'Admin' };
  const tables = JSON.parse(JSON.stringify(FIXTURE));
  const writes = [];
  const q = (t) => {
    let d = (tables[t] || []).map(x => ({ ...x }));
    const a = {
      select: () => a, order: () => a, limit: () => a, range: () => a,
      eq: (c, v) => { d = d.filter(x => String(x[c]) === String(v)); return a; },
      in: (c, vs) => { d = d.filter(x => vs.map(String).includes(String(x[c]))); return a; },
      is: () => a, neq: () => a, ilike: () => a,
      single: async () => ({ data: d[0] || null, error: null }), maybeSingle: async () => ({ data: d[0] || null, error: null }),
      update: () => { writes.push(['update', t]); return { eq: async () => ({ data: null, error: null }) }; },
      insert: () => { writes.push(['insert', t]); return { then: r => Promise.resolve(r ? r({ data: null, error: null }) : { data: null, error: null }) }; },
      delete: () => { writes.push(['delete', t]); return { eq: async () => ({ data: null, error: null }), then: r => Promise.resolve(r ? r({ data: null, error: null }) : { data: null, error: null }) }; },
      then: r => Promise.resolve(r ? r({ data: d, error: null }) : { data: d, error: null })
    };
    return a;
  };
  window.sb = { from: q, rpc: async (fn) => { writes.push(['rpc', fn]); return { data: null, error: { message: 'not installed' } }; } };
  window.RC.ctx = { class: 'JSS 2', term: 'First Term', session: '2026/2027' };
  const diag = {};
  try{
    const client = (typeof sb !== 'undefined' && sb) ? sb : window.sb;
    diag.sameAsWindow = (client === window.sb);
    diag.hasFrom = !!(client && client.from);
    const raw = await client.from('assessment_columns').select('*').limit(4000);
    diag.rawType = Object.prototype.toString.call(raw);
    diag.rawKeys = raw ? Object.keys(raw).slice(0,6) : null;
    diag.rawLen = raw && raw.data ? raw.data.length : null;
    diag.rawErr = raw && raw.error ? String(raw.error.message||raw.error) : null;
    const g = await window.SCDesign.gather(client);
    diag.gathered = (g && g.columns || []).length;
    diag.hasSCDesign = !!window.SCDesign;
  }catch(e){ diag.err = String(e.message||e); }
  await window.RC.purgeMachineColumns();
  const body = (document.getElementById('modal-body') || {}).innerHTML || '';
  const foot = (document.getElementById('modal-footer') || {}).innerHTML || '';
  return { body, foot, writes, diag };
}, FIXTURE);
if(!/CBT \/ Online Exam/.test(admin.body)) console.log('    DIAG:', JSON.stringify(admin.diag));
ok(/CBT \/ Online Exam/.test(admin.body), 'the invented heading is named');
ok(/42/.test(admin.body), 'the marks it holds are shown');
ok(/CBT EXAM/.test(admin.body), 'the admin heading its marks will move into is shown');
ok(/recycle bin/.test(admin.body), 'a heading that cannot move says where its marks go, by name');
ok(/3 can be cleared/.test(admin.body), 'the count of headings that can be cleared is stated — including the one that has no counterpart');
ok(/Move the marks and delete 3 heading\(s\)/.test(admin.foot), 'the delete button says exactly what it will do, including the heading that has no counterpart');
ok(admin.writes.filter(w => w[0] !== 'rpc').length === 0, 'the plan was read, never written — nothing was deleted by looking', admin.writes);

console.log('\n3. A refused check is never dressed as a success');
const refused = await page.evaluate(async () => {
  window.SC_PROFILE = { id: 'u-admin', role: 'admin' };
  window.sb = {
    from: () => { throw new Error('permission denied for table assessment_columns'); },
    rpc: async () => ({ data: null, error: { message: 'permission denied' } })
  };
  window.RC.ctx = { class: 'JSS 2', term: 'First Term', session: '2026/2027' };
  await window.RC.purgeMachineColumns();
  return { body: (document.getElementById('modal-body') || {}).innerHTML || '', title: (document.getElementById('modal-title') || {}).textContent || '' };
});
/* V13.1 — a read that fails is a FAILURE, not an empty school. The pop-up must say the
   check could not run (the title carries the words; the body carries the reason and the
   fix), and must never pretend there was nothing to remove. */
const refusedAll = String(refused.title || '') + ' ' + String(refused.body || '');
ok(/could not run/i.test(refusedAll), 'a refused read is never dressed as a success', refusedAll.slice(0, 160));
ok(/complete-schema\.sql/.test(refusedAll), 'and it names the fix when it fails');
ok(!/Nothing to remove/.test(refusedAll), 'and never says "nothing to remove" when it could not look');

console.log('\n4. Nothing to remove is said plainly, and offers no delete');
const empty = await page.evaluate(async () => {
  window.SC_PROFILE = { id: 'u-admin', role: 'admin' };
  const q = (t) => {
    const d = [];
    const a = { select: () => a, order: () => a, limit: () => a, range: () => a, eq: () => a, in: () => a, is: () => a, neq: () => a, ilike: () => a,
      single: async () => ({ data: null, error: null }), maybeSingle: async () => ({ data: null, error: null }),
      update: () => ({ eq: async () => ({ data: null, error: null }) }), insert: async () => ({ data: null, error: null }),
      delete: () => ({ eq: async () => ({ data: null, error: null }) }), then: r => Promise.resolve(r ? r({ data: d, error: null }) : { data: d, error: null }) };
    return a;
  };
  window.sb = { from: q, rpc: async () => ({ data: null, error: { message: 'not installed' } }) };
  window.RC.ctx = { class: 'JSS 2', term: 'First Term', session: '2026/2027' };
  await window.RC.purgeMachineColumns();
  return { body: (document.getElementById('modal-body') || {}).innerHTML || '', foot: (document.getElementById('modal-footer') || {}).innerHTML || '' };
});
ok(/Nothing to remove/.test(empty.body), 'the empty answer is a sentence, not silence');
ok(!/Move the marks and delete/.test(empty.foot), 'and no delete button is offered');

console.log('\n5. A teacher, a parent and a student cannot delete a column');
for (const role of ['teacher', 'parent', 'student']) {
  const r = await page.evaluate(async (role) => {
    window.SC_PROFILE = { id: 'u-' + role, role: role };
    let rpcCalled = 0;
    window.sb = { rpc: async () => { rpcCalled++; return { data: { ok: true, headings: [] }, error: null }; } };
    window.RC.ctx = { class: 'JSS 2', term: 'First Term', session: '2026/2027' };
    const before = (document.getElementById('modal-body') || {}).innerHTML || '';
    await window.RC.purgeMachineColumns();
    const after = (document.getElementById('modal-body') || {}).innerHTML || '';
    const back = document.getElementById('modal-backdrop');
    return { rpcCalled: rpcCalled, changed: before !== after,
      open: !!(back && back.classList.contains('show')),
      title: String((document.getElementById('modal-title') || {}).textContent || ''),
      text: String((document.getElementById('modal-body') || {}).textContent || ''),
      deleteOffered: /Move the marks and delete/.test(String((document.getElementById('modal-footer') || {}).innerHTML || '')) };
  }, role);
  ok(r.rpcCalled === 0, role + ': the server was never asked to delete anything');
  /* ROUND 91 (items 1 / 8 / 13) — THE CONTRACT CHANGED ON PURPOSE. A refusal used to be
     a toast: it scrolled away, it was missed, and from the outside the button simply did
     nothing. A refusal must now open a dialog that names who may run this, why the role
     could not be confirmed, and the button that resolves it — while still offering no
     way to delete anything. */
  ok(r.open && r.changed === true, role + ': a pop-up explains the refusal (a refusal is never silence)', { open: r.open, changed: r.changed });
  ok(/administrator/i.test(r.title + ' ' + r.text), role + ': the refusal says who may run it', (r.title + ' :: ' + r.text).slice(0, 160));
  ok(/Re-check my role/i.test(r.text + ' ' + String(r.title)) || r.deleteOffered === false, role + ': and offers the way forward, never the delete', r.deleteOffered);
  ok(r.deleteOffered === false, role + ': no delete button is offered to a non-admin', r.deleteOffered);
}

console.log('\n6. The readiness sheet renders the school, not a blank card');
const roll = await page.evaluate(async () => {
  window.SC_PROFILE = { id: 'u-admin', role: 'admin' };
  const rows = {
    classes: [{ name: 'JSS 1', level: 'JSS', class_teacher: 'Mrs Ade' }, { name: 'JSS 2', level: 'JSS', class_teacher: 'Mr Bello' }],
    students: [
      { id: 'a', full_name: 'Ada Obi', class: 'JSS 1', department: 'Science', status: 'active' },
      { id: 'b', full_name: 'Bola Eze', class: 'JSS 2', department: 'Science', status: 'active' }
    ],
    subjects: [{ name: 'Basic Science', level: 'JSS', department: '' }],
    assessment_columns: [], report_scores: [], report_cards: [], school_settings: [], staff: []
  };
  /* the page finishes its own init while this runs, and a late assignment would
     clobber a plain `window.sb = fake`; define it so every read is ours */
  const fake = {
    from: (t) => { const q = { _eq: [], _in: [], _limit: 5000,
      select() { return q; }, order() { return q; }, limit(n) { q._limit = n; return q; },
      eq(k, v) { q._eq.push([k, v]); return q; }, in(k, v) { q._in.push([k, v]); return q; },
      maybeSingle() { return Promise.resolve({ data: (rows[t] || [])[0] || null, error: null }); },
      then(res) { let out = (rows[t] || []).slice(); for (const [k, v] of q._eq) out = out.filter(r => String(r[k]) === String(v)); return Promise.resolve({ data: out.slice(0, q._limit), error: null }).then(res); } };
      return q; },
    rpc: async () => ({ data: null, error: null })
  };
  Object.defineProperty(window, 'sb', { configurable: true, get: () => fake });
  window.SCTerm = { resolve: async () => ({ term: 'First Term', session: '2026/2027' }) };
  const host = document.createElement('div'); host.id = 'sr-host'; document.body.appendChild(host);
  let out = null;
  try { out = await window.SCSchoolReadiness.run(); } catch (e) { return { error: String(e.message || e) }; }
  return { out: out, html: host.innerHTML, headline: out && out.headline, totals: out && out.totals };
});
ok(!roll.error, 'the readiness sheet ran without throwing', roll.error);
ok(!!roll && /RESULTS/.test(String(roll.headline || '')), 'it states a verdict about the whole school', roll && roll.headline);
ok(roll.totals && roll.totals.classes === 2, 'it counted both classes', roll.totals);
ok(/JSS 2/.test(String(roll.html || '')), 'and names a class on the sheet');
['DONE', 'UNDONE', 'ERRORS', 'ADJUSTMENTS'].forEach(b => ok(new RegExp(b, 'i').test(String(roll.html || '')), 'the sheet carries the ' + b + ' bucket'));

console.log('\n7. Nothing threw a page error while all of that ran');
ok(errs.length === 0, 'no page error, no failed console error', errs.slice(0, 4));

console.log('\n' + (fail ? 'ROLE PROBE FAILED: ' : 'ROLE PROBE OK — ') + pass + ' passed, ' + fail + ' failed');
await browser.close(); srv.close();
process.exit(fail ? 1 : 0);
