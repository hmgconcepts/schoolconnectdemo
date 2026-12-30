/* t169 — THE MONTHLY EGRESS BUDGET (V13.0, round 111)

   The screenshot this suite exists for:

     "Sign-in failed: Service for this project is restricted due to the following
      violations: exceed_egress_quota. The project owner must upgrade their plan or
      remove spend caps to restore service."

   Round 108 measured bytes and told the school how much a press cost. The org was still
   at 16.71 GB against a 5 GB allowance, because a meter that never refuses is advice.
   Round 111 turns the meter into a budget — and a budget is only worth having if it is
   arithmetic that can be checked:

     1. the cycle is the school's billing cycle, not the calendar month;
     2. spending adds up per feature and per day, and rolls over at the boundary;
     3. the four states arrive at the documented percentages, and the reserve holds;
     4. in survival, an expensive read is REFUSED with a sentence (essential reads pass);
     5. background pollers are stretched to zero as the month fills, keep-alive is not;
     6. a 402 and a 540 become two different, actionable sentences, and neither says
        "sign-in failed";
     7. calibration against the dashboard scales the projection;
     8. the ledger exports/imports round-trip, and a reset can only be explicit;
     9. the wiring is real: net-guard spends, net-resilience polls through the budget,
        login translates, Platform Health shows the panel.
*/
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const REPO = '/home/user/repos/schoolconnect';
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('  PASS ' + l); } else { fail++; console.log('  FAIL ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x).slice(0, 300))); } };

console.log('t169 — the monthly egress budget\n');

/* ---------------------------------------------------------------- a fake browser */
function makeWindow() {
  const store = new Map();
  const ls = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }
  };
  const W = { localStorage: ls, sessionStorage: { getItem: () => null, setItem: () => { } }, console: { warn: () => { } } };
  W.window = W;
  const ctx = vm.createContext({ window: W, localStorage: ls, console: { warn: () => { } }, setTimeout, Date, JSON, Math, Number, String, Object, Promise, isFinite, parseInt, alert: () => { } });
  vm.runInContext(fs.readFileSync(path.join(REPO, 'assets/js/data-budget.js'), 'utf8'), ctx, { filename: 'data-budget.js' });
  return { W, B: W.SCBudget, store };
}

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

console.log('1. The budget loads and knows its allowance');
{
  const { B } = makeWindow();
  ok(!!B, 'SCBudget is published on window');
  ok(B.version === 'V13.0-r111', 'version is recorded', B.version);
  const st = B.status();
  ok(st.budgetBytes === 5 * GB, 'Free plan allowance is 5 GB', st.budgetBytes);
  ok(st.reservePct === 15, 'a 15 % reserve is held back by default', st.reservePct);
  ok(st.state === 'ok', 'a fresh cycle starts in state ok', st.state);
  ok(st.pct === 0, 'and at 0 %', st.pct);
  ok(typeof st.cycleEnd === 'number' && st.cycleEnd > Date.now(), 'the cycle end is in the future');
}

console.log('2. The cycle follows the school\'s billing day, not the calendar month');
{
  const { B } = makeWindow();
  const b1 = B.cycleBounds(new Date(2026, 2, 3, 12).getTime(), 5);   /* 3 March, cycle starts on the 5th */
  const s1 = new Date(b1.start), e1 = new Date(b1.end);
  ok(s1.getMonth() === 1 && s1.getDate() === 5, 'a 3 March date belongs to the cycle that began 5 February', s1.toDateString());
  ok(e1.getMonth() === 2 && e1.getDate() === 5, 'and ends on 5 March', e1.toDateString());
  const b2 = B.cycleBounds(new Date(2026, 2, 8, 12).getTime(), 5);
  ok(new Date(b2.start).getMonth() === 2, 'by 8 March the cycle has rolled to 5 March', new Date(b2.start).toDateString());
  const b3 = B.cycleBounds(Date.now(), 31);   /* clamped */
  ok(new Date(b3.start).getDate() <= 28, 'a 31st billing day is clamped to a real date', new Date(b3.start).toDateString());
}

console.log('3. Spending adds up, per feature and per day');
{
  const { B } = makeWindow();
  B.tag('report-cards');
  B.spend(400 * MB);
  B.spend(100 * MB, 'fees');
  const st = B.status();
  ok(Math.round(st.usedBytes / MB) === 500, 'the total is the sum of what was spent', st.usedBytes);
  ok(st.top[0].feature === 'report-cards' && Math.round(st.top[0].bytes / MB) === 400, 'the biggest consumer is named', st.top[0]);
  ok(st.perDay.length === 1 && Math.round(st.perDay[0].bytes / MB) === 500, 'the day bucket holds it too', st.perDay);
  ok(st.pct === Math.round((500 * MB) / (5 * GB) * 1000) / 10, 'the percentage is used/allowance', st.pct);
  B.spend(0); B.spend(-5); B.spend('nonsense');
  ok(Math.round(B.status().usedBytes / MB) === 500, 'zero, negative and junk do not move the meter');
}

console.log('4. The four states arrive where the documentation says');
{
  const { B } = makeWindow();
  const at = (pct) => { B.setSettings({ reservePct: 15 }); B._resetStore(); B.spend(5 * GB * pct / 100); return B.status().state; };
  ok(at(10) === 'ok', '10 % is ok');
  ok(at(70) === 'warn', '70 % warns');
  ok(at(85) === 'guard', '85 % enters guard');
  ok(at(95) === 'survival', '95 % is survival');
  ok(at(100) === 'blocked', '100 % is blocked');
  ok(at(101) === 'blocked', 'and stays blocked past it');
}

console.log('5. In survival the expensive read is refused — as an error, with a sentence');
{
  const { B } = makeWindow();
  B.spend(4.8 * GB);
  ok(B.status().state === 'survival', 'the meter is in survival', B.status().state);
  const heavy = B.allowRead('report_cards');
  ok(heavy.ok === false, 'a report-card scan is refused');
  ok(/refills on|allowance/i.test(heavy.message), 'the refusal explains itself', heavy.message.slice(0, 80));
  ok(/\d{4}/.test(heavy.message), 'and names the date the allowance refills');
  ok(B.allowRead('profiles').ok === true, 'profiles still travel (sign-in needs them)');
  ok(B.allowRead('school_settings').ok === true, 'settings still travel');
  ok(B.allowRead('login').ok === true, 'login is never refused');
  const { B: C } = makeWindow();
  C.spend(5.2 * GB);
  ok(C.status().state === 'blocked', 'the blocked state is reached', C.status().state);
  ok(C.allowRead('students').ok === false, 'blocked refuses a class list too');
  ok(C.allowRead('profiles').ok === true, 'but never a profile read');
}

console.log('6. In guard, only small reads pass');
{
  const { B } = makeWindow();
  B.spend(4.4 * GB);   /* ~88 % */
  ok(B.status().state === 'guard', 'guard at 88 %', B.status().state);
  ok(B.canSpend(1 * MB, { feature: 'fees' }) === true, 'a small read passes');
  ok(B.canSpend(800 * MB, { feature: 'fees' }) === false, 'a big one does not');
  ok(B.canSpend(800 * MB, { feature: 'login', essential: true }) === true, 'essential is exempt');
  ok(B.lite() === true, 'and lite mode is on, so screens prefer cache');
}

console.log('7. Pollers are stretched to zero, keep-alive is not');
{
  const { B } = makeWindow();
  ok(B.pollMs('bell', 120000) === 120000, 'in ok, the poll keeps its interval');
  B.spend(3.6 * GB);   /* 72 % */
  ok(B.pollMs('bell', 120000) === 240000, 'in warn, it is halved in frequency', B.pollMs('bell', 120000));
  B.spend(0.8 * GB);   /* 88 % */
  ok(B.pollMs('bell', 120000) === 480000, 'in guard, a quarter as often', B.pollMs('bell', 120000));
  B.spend(0.4 * GB);   /* 96 % */
  ok(B.pollMs('bell', 120000) === 0, 'in survival, not at all', B.pollMs('bell', 120000));
  ok(B.pollMs('keep-alive', 120000) === 120000, 'keep-alive is never governed (it is what stops the 7-day pause)');
  ok(B.pollMs('license', 1800000) === 1800000, 'the licence heartbeat is never governed either');
  const { B: fresh } = makeWindow();
  ok(fresh.pollMs('tiny', 1000) >= 60000, 'no poller may ever run faster than once a minute', fresh.pollMs('tiny', 1000));
  ok(B.pollMs('tiny', 1000) === 0, 'and in survival even the fast one stands down', B.pollMs('tiny', 1000));
}

console.log('8. A 402 is a billing state, a 540 is a pause, and neither is a password');
{
  const { B } = makeWindow();
  const e402 = B.explainAuthError({ status: 402, message: 'Service for this project is restricted due to the following violations: exceed_egress_quota. The project owner must upgrade their plan or remove spend caps to restore service.' });
  ok(/RESTRICTED, not broken/.test(e402), 'a 402 says restricted, not broken', e402.slice(0, 60));
  ok(/Billing/.test(e402) && /upgrade/i.test(e402), 'it names the billing page and the upgrade');
  ok(/Spend Cap/i.test(e402), 'and the spend-cap switch');
  ok(/next billing cycle|starts/i.test(e402), 'and the date it lifts by itself');
  ok(!/Sign-in failed:/.test(e402), 'it never says "Sign-in failed:"');
  ok(B.status().restricted && B.status().restricted.kind === 402, 'the restriction is recorded for the panel');
  const e540 = B.explainAuthError({ status: 540, message: 'Project is paused.' });
  ok(/PAUSED, not broken/.test(e540) && /Resume project/.test(e540), 'a 540 says paused and names Resume', e540.slice(0, 60));
  const ePw = B.explainAuthError({ status: 400, message: 'Invalid login credentials' });
  ok(/do not match an account/.test(ePw) && !/restricted/i.test(ePw), 'a wrong password stays a wrong password', ePw.slice(0, 50));
  const eNet = B.explainAuthError({ message: 'Failed to fetch' });
  ok(/connection failed/i.test(eNet), 'a dead line says so');
  const eQuota = B.explainAuthError({ message: 'exceed_storage_quota' });
  ok(/RESTRICTED/.test(eQuota), 'any exceed_* code is treated as a restriction, not only egress');
}

console.log('9. Calibration scales the projection to the dashboard');
{
  const { B } = makeWindow();
  B.spend(500 * MB);
  const before = B.status();
  ok(before.calibrated === false, 'uncalibrated at first');
  ok(before.projectedBytes > 0, 'but it still projects', before.projectedHuman);
  B.calibrate(2.0);
  const after = B.status();
  ok(after.calibrated === true, 'calibration is recorded');
  ok(after.calibrationFactor > 1, 'the factor scales the browser measure up to the real one', after.calibrationFactor);
  ok(after.projectedBytes > before.projectedBytes, 'and the projection grows with it', [before.projectedHuman, after.projectedHuman]);
  ok(B.calibrate('junk') === null, 'junk calibration is refused');
  ok(B.setSettings({ budgetGb: 10 }).budgetBytes === 10 * GB, 'a bigger allowance is honoured');
  ok(B.setSettings({ nope: 1 }).budgetBytes === 10 * GB, 'an unknown setting is ignored, not written');
}

console.log('10. The ledger exports, imports and only resets on purpose');
{
  const { B } = makeWindow();
  B.spend(300 * MB, 'fees');
  const json = B.exportJSON();
  ok(/"cycle"/.test(json) && /fees/.test(json), 'the export carries the cycle and the features');
  const { B: other } = makeWindow();
  const r = other.importJSON(json);
  ok(r.ok === true, 'another browser can import it', r.error);
  ok(Math.round(other.status().usedBytes / MB) === 300, 'and sees the same total', other.status().usedBytes);
  ok(other.importJSON('not json').ok === false, 'junk is refused');
  ok(other.importJSON('{}').ok === false, 'an empty object is refused');
  ok(other.resetCycle() && other.resetCycle().ok === false, 'a reset with no argument does nothing');
  ok(other.resetCycle('reset').ok === true && other.status().usedBytes === 0, 'and a explicit reset clears the cycle');
}

console.log('11. The panel says what the school needs, without a query');
{
  const { B } = makeWindow();
  B.spend(4.4 * GB, 'report-cards');
  const html = B.panelHTML();
  ok(/Egress this cycle/.test(html), 'the panel leads with the egress figure');
  ok(/GUARD/.test(html), 'and names the state', 'guard');
  ok(/Cycle refills/.test(html), 'it shows the days left');
  ok(/At today&#39;s pace|At today's pace/.test(html), 'and the projection');
  ok(/report-cards/.test(html), 'and the biggest consumer');
  ok(/Calibrate/.test(html) && /Export ledger/.test(html), 'with the calibrate and export controls');
  ok(/egress-budget/.test(html) && /egress-reserve/.test(html) && /egress-day/.test(html), 'and the allowance/reserve/billing-day inputs');
  ok(!/<script/i.test(html), 'the panel injects no script tags');
}

console.log('12. The wiring is real');
{
  const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
  const ng = read('assets/js/net-guard.js');
  ok(/SCBudget\.spend/.test(ng), 'net-guard spends every measured byte against the budget');
  ok(/SCBudget\.allowRead/.test(ng), 'and refuses a read in survival, as an error');
  ok(/egress_budget/.test(ng), 'the refusal carries a code a caller can act on');
  ok(/SCBudget\.lite/.test(ng), 'and a stale cache copy is served in lite mode');
  ok(/noteRestriction/.test(ng), 'a 402 met anywhere is recorded for the panel');

  const nc = read('assets/js/net-resilience.js');
  ok(/SCBudget\.pollMs/.test(nc), 'the poller clock asks the budget how often it may run');
  ok(/p\.due = now \+ 3600000/.test(nc), 'and stands down entirely when the answer is zero');

  const app = read('assets/js/app.js');
  ok(/explainAuthError/.test(app), 'login translates auth errors through the budget');
  ok(/showAuthError/.test(app), 'and shows them in a banner, not only an alert');
  ok(/restricted|paused/.test(app), 'the ID lookup no longer blames the ID when the project is restricted');

  const login = read('login.html');
  ok(/id="auth-error"/.test(login), 'login.html has the banner element');
  ok(/assets\/js\/data-budget\.js/.test(login), 'and loads the translator');

  const health = read('platform-health.html');
  ok(/sec-egress/.test(health), 'Platform Health has the data-budget section');
  ok(/egress-budget-host/.test(health), 'with the mount point');
  ok(/SCBudget\.mount/.test(health), 'and mounts it without a query');
  ok(/sc_prune_noise/.test(health), 'and offers retention pruning next to it');

  let pages = 0, withBudget = 0;
  for (const f of fs.readdirSync(REPO)) {
    if (!f.endsWith('.html')) continue;
    const s = read(f);
    if (/net-guard\.js/.test(s)) { pages++; if (/data-budget\.js/.test(s)) withBudget++; }
  }
  ok(pages > 100, 'net-guard is on every app page', pages);
  ok(pages === withBudget, 'and every one of them loads the budget first', [withBudget, pages]);
}

console.log('13. The optional Management-API meter — the organization\'s own number');
{
  const { B, W, store } = makeWindow();
  /* three plausible payload shapes; the parser must not depend on one of them */
  const a = B.parseUsage({ usage: { egress_gb: 2.41, storage_gb: 0.3 } });
  ok(a && a.gb === 2.41, 'a flat egress_gb field is read', a);
  const b = B.parseUsage([{ metric: 'egress', usage: 3221225472 }, { metric: 'storage', usage: 5 }]);
  ok(b && b.gb === 3, 'a bytes figure in a metric row is converted to GB', b);
  const c = B.parseUsage({ data: { cycle: { total_egress_bytes: 1073741824 } }, other: 9 });
  ok(c && c.gb === 1, 'a deeply nested total_egress_bytes is found', c);
  ok(B.parseUsage({ storage_gb: 1 }) === null, 'a payload with no egress figure returns null, not a guess');
  ok(B.parseUsage(null) === null, 'and null input does not throw');

  /* the token is a credential: it must never travel with the ledger */
  B.setMgmt({ token: 'sbp_secret_value', org: 'org_abc123' });
  B.spend(10 * MB, 'fees');
  const exported = B.exportJSON();
  ok(!/sbp_secret_value/.test(exported), 'the access token is never in the exported ledger');
  ok(!/org_abc123/.test(exported), 'and the organization id is not either');
  ok(/sbp_secret_value/.test(JSON.stringify(W.localStorage.getItem('sc.data-budget.mgmt.v1'))), 'it is stored under its own key, in this browser only');
  const report = B.report();
  ok(!/sbp_secret_value/.test(report), 'and never appears in the copyable report');
  B.forgetMgmt();
  ok(B.mgmt().token === undefined, '“Forget token” really forgets it');

  const html = B.panelHTML();
  ok(/mgmt-token/.test(html) && /mgmt-org/.test(html), 'the panel offers the token + organization fields');
  ok(/Check with Supabase/.test(html) && /Forget token/.test(html), 'and the two buttons');
  ok(/api\.supabase\.com/.test(html), 'and says where the token is sent');
  ok(/CORS/.test(html), 'and warns that the call can be blocked, with the manual fallback named');
  ok(/never bundled, never exported/.test(html), 'and states the token rule plainly');

  /* the source itself: the endpoint is https, and nothing puts the token in a URL or a log */
  const src = fs.readFileSync(path.join(REPO, 'assets/js/data-budget.js'), 'utf8');
  ok(/https:\/\/api\.supabase\.com/.test(src), 'the meter endpoint is https');
  ok(!/console\.log\([^)]*token/i.test(src), 'the token is never logged');
  ok(!/\?token=|&token=|access_token=/.test(src), 'and never placed in a URL query');
}

console.log('\nt169 — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
