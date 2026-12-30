# Round 111 — the 402 on gosaportal.vercel.app: what it is, why it happened, and what now stops it

**Version:** V13.0 · **Round:** 111 · **Date:** 8 November 2026
**Screenshot under investigation:** `uploads/WhatsApp Image 2026-12-30 at 9.59.21 AM.jpeg`
**Plan constraint:** Free tier stays. The answer is prevention, not an upgrade.

---

## 1. What the screenshot actually says

```
gosaportal.vercel.app says
Sign-in failed: Service for this project is restricted due to the following
violations: exceed_egress_quota. The project owner must upgrade their plan
or remove spend caps to restore service.
```

Three things were wrong with that, and only one of them was Supabase's.

| # | What a reader concludes | What is true |
|---|---|---|
| 1 | "My password / my account is broken" | Nothing about the account is wrong. Supabase answered **HTTP 402** to *every* request: the **organization** is over its monthly **egress** allowance. Auth, PostgREST, Storage and Realtime are all refused together |
| 2 | "The school's data is gone / the app is broken" | The data is intact. The project is **restricted**, not paused and not damaged — 540 (paused) is the other state, and the app now tells them apart |
| 3 | "Someone should reset the quota" | **There is no reset.** Egress is a counter that only refills when the billing cycle rolls over (or immediately on an upgrade / turning the Spend Cap off). The app now says this plainly instead of implying a button exists |

The dialog was also a dead end: an `alert()` cannot be read twice, cannot be copied, and named no
next step. That sentence came from `assets/js/app.js` — `alert('Sign-in failed: ' + error.message)` —
i.e. from **our** code, which turned a billing fact into a password accusation.

**The numbers behind it** (already recorded in `assets/js/net-guard.js`, measured before this round):

| Meter | Measured | Free allowance | Over by |
|---|---|---|---|
| Egress | **16.71 GB** | 5 GB uncached (+5 GB cached) | **334 %** of allowance |
| Log ingestion | **1.689 GB** | 1 GB | **169 %** |

Two *different* quotas were over at the same time. Egress is what a browser downloads; log ingestion
is what the database writes about itself. Both are driven by the same thing — **request volume and
request wideness** — which is why the pollers and the payloads are in the same fix as the meter.

---

## 2. How Supabase egress actually works (deep research, sources in §8)

1. **Egress is bytes leaving for a client.** Database (PostgREST responses), Shared Pooler
   (Supavisor), Auth, Storage, Realtime and Edge Functions all count. A response is billed by its
   size, so `select('*')` on 426,664 recycle-bin rows is billed 426,664 times over.
2. **The quota is per organization, per billing cycle — not per project.** Every project in the
   organization is restricted together. A demo deployment polling the same project can therefore
   take the live school down.
3. **It accumulates; it never decrements.** Optimising today lowers *future* egress. It cannot give
   back a byte already served. There is no "reset" API and no "clear" button on the dashboard.
4. **The restriction lifts at the start of the next cycle** — the dashboard usually updates within
   24–48 h of the boundary — **or immediately on an upgrade / turning the Spend Cap off**.
5. **Free = 5 GB uncached + 5 GB cached.** Cached egress is Storage served through the CDN and has
   its own separate 5 GB. Both are hard caps; the Free plan has no paid overage, which is why the
   service stops rather than billing.
6. **402 means restricted; 540 means paused** (Free projects pause after ~7 days with no activity).
   Both look like "the site is broken" to a school, and both are now explained in the app.
7. **A grace period is not guaranteed.** If the organization was already over in recent cycles,
   the restriction can be applied with no grace at all, so prevention has to be arithmetic, not a
   hope.

---

## 3. Why *this* product hit it (the causes, in order of size)

| Cause | Evidence | Fixed in |
|---|---|---|
| Bulk reads of the whole school (recycle bin, audits, broadsheets) | 426,664-row bin, "one press = tens of MB" recorded in the round-108 header | round 108–110 (projection + per-class scans); round 111 adds the **budget refusal** |
| Background polling: bell every 120 s, message badge every 180 s, thread every 60 s, per open tab | `notifications.js`, `messages-center.js` via `SCNet.poll` | **round 111 — poll governor** |
| Realtime channels open on every tab | 2 channels per tab (`notifications-live`, `messages-live`) — a connection *and* a WAL stream each | **round 111 — closed in lite/survival, and on hidden tabs** |
| Write echo (`return=representation`) doubling every write | removed in round 108 | round 108 |
| No knowledge of how much of the month was gone | `SCNetGuard.stats()` measured a *session*, never a *cycle* | **round 111 — cycle ledger + four states** |
| Log ingestion at 169 % | the same request volume, logged | reduced by the same fixes; §4 explains the dashboard-side lever |

---

## 4. What round 111 built

### 4.1 `assets/js/data-budget.js` — the budget the meter was missing

`window.SCBudget`, loaded on **every app page** (119 of 133; the other 14 are static/marketing pages
that never sign in). It holds a **cycle ledger** in `localStorage` and answers five questions:

| Question | Answer |
|---|---|
| How much of the month is gone? | `status()` — measured bytes vs the 5 GB allowance, per feature and per day |
| How much is left to *spend*? | the allowance minus a **15 % reserve** that is never spent, so an audit cannot eat the days after it |
| What state is the month in? | **ok** → **warn** (70 %) → **guard** (85 %, lite mode) → **survival** (95 %, essentials only) → **blocked** (100 %) |
| Where will the cycle end? | `projectedBytes` — today's pace × days in cycle, **calibrated** by the number the admin reads in Supabase's own usage page, so the estimate cannot be confidently wrong |
| When does it refill? | the cycle end date, in words, in the panel and in every refusal |

The cycle is the **school's billing cycle**, not the calendar month: with a billing day of the 5th, a
3 March press belongs to the cycle that began 5 February (`t169` asserts exactly this).

### 4.2 The refusal is real, and it is an error

`SCBudget.allowRead(table)` is consulted by `net-guard` **before** a request leaves:

* **survival / blocked** → report cards, results, audits, fee lists, class lists are refused with a
  sentence that says the allowance is spent, **the data is safe**, the date it refills, and where
  the admin can raise the allowance. It returns an **error** (`code: 'egress_budget'`), never an
  empty array — a refusal that looks like "no rows" is how a school concludes its data vanished.
* **always allowed**: `profiles`, `school_settings`, `heartbeat`, `license`, and anything the
  session needs to exist at all. Sign-in is never refused.
* **guard** → only small reads pass; **lite mode** serves a **stale cache copy** instead of buying
  the same rows again.

### 4.3 Background polling now asks the budget first

`SCNet.poll` (the poller clock in `net-resilience.js`) asks `SCBudget.pollMs(name, base)`:

| Month state | Bell (base 120 s) | Message thread (base 60 s) | Keep-alive / licence |
|---|---|---|---|
| ok | 120 s | 60 s | unchanged |
| warn (70 %) | 240 s | 120 s | unchanged |
| guard (85 %) | 480 s | 240 s | unchanged |
| survival / blocked | **stand down** | **stand down** | unchanged |
| hidden tab | ×3 | ×3 | unchanged |

**Keep-alive is deliberately exempt.** It is the thing that stops a Free project pausing after 7
days of inactivity, so spending the month's last bytes on it is correct. No poll may ever run faster
than once a minute. Realtime channels are closed in lite/survival and on hidden tabs, and reopen when
the tab is visible again.

### 4.4 The admin can see it, judge it, and try to "reset" it

**Platform Health → 📶 Data budget**. It paints **without a single query**, so it works *while the
project is restricted* — exactly when every other number on that page is unavailable:

* egress this cycle, the state, and the reserve that is being held back;
* days left and the date the cycle refills;
* the projection, and whether it is calibrated;
* the biggest consumers by feature, and a 14-day bar chart (a tall bar is the day that spent the
  month);
* **Calibrate** (type the GB from the dashboard), **Export ledger**, **Copy report**, **New cycle**;
* allowance / reserve / billing-day inputs, saved in this browser;
* a 🧹 **prune logs older than 90 days** button next to it (the existing `sc_prune_noise` RPC), so
  the database stays small too.

**"Can the quota be reset?" — the honest answer, which the app now prints:** *no.* There is no reset
button and no API. The three real options are (1) upgrade the organization to Pro, (2) turn the
Spend Cap off on Pro, or (3) wait for the cycle date. The panel says which one applies and when the
free option lands.

### 4.5 A 402 and a 540 now arrive as sentences, not as "sign-in failed"

`SCBudget.explainAuthError()` is the single translator, used by `handleSignIn` and by the ID-lookup
path:

| Supabase answer | What the school now reads |
|---|---|
| `402` + `exceed_egress_quota` | "This deployment is **RESTRICTED, not broken**: the organization is over its egress allowance for this billing cycle. Nothing is lost and this is not a password problem." Then the three ways out, including the date the cycle starts |
| `402` + any other `exceed_*` | same treatment (`t169` proves `exceed_storage_quota` also maps here) |
| `540` / paused | "This deployment is **PAUSED, not broken**… Dashboard → Resume project. Nobody's data is lost while it is paused." |
| `Invalid login credentials` | stays a password problem, in plain words |
| `Email not confirmed` / rate limit / `Failed to fetch` | each gets its own sentence |

It lands in a **banner** (`#auth-error` on `login.html`) with a **Copy** button, keeps its formatting,
and scrolls itself into view — not an `alert()` you can only read once. A **sticky banner** appears on
*any* page when a 402/540 has been recorded in this browser (once per session, dismissible), so the
school learns it from the site rather than from WhatsApp.

---

## 5. Every other Free-tier limit, and what guards it

The instruction was "all remaining free-tier limits, robust and self-contained". Here is the whole
set, with the guard that exists in the code — not a promise in a document.

| Limit | Free value | Guard in the product | Where |
|---|---|---|---|
| **Egress** | 5 GB + 5 GB cached / org / cycle | budget ledger, four states, real refusal, lite mode, calibration | `data-budget.js`, `net-guard.js`, **round 111** |
| **Log ingestion** | 1 GB / day-ish (org) | the same request-volume fixes (poll governor, realtime closed, no echo, projections); dashboard lever: set Postgres log level to `warning`, keep API logs 1 day — §7 | this doc §7 |
| **Database size** | 500 MB / project | schema is 994,022 B (0.2 %); space meters on Platform Health; `sc_prune_noise`, `sc_prune_quarantine`, `purge_old`, Archive Vault; round 111 puts the prune button beside the egress panel | `platform-health.html`, `storage.html` |
| **File storage** | 1 GB | compressed on upload, no media in the app bundle, archive-then-delete routine in Storage Manager | `storage.html`, round 105 |
| **Realtime messages** | 2 M / month | 1 channel per concern, closed in lite/survival **and** on hidden tabs (round 111) | `notifications.js` |
| **Realtime peak connections** | 200 | same guard: channels only on visible tabs, never as the only way to get data — the badge poll is the fallback | `notifications.js` |
| **Edge function invocations** | 500 k | **zero edge functions by design** — all logic is SQL + plain JS | schema |
| **Auth MAU** | 50 k | 2,000 learners + parents ≈ 6 k; no per-page auth calls beyond the session | `app.js` |
| **Free projects per org** | 2 | three brands, and the demo can share or use its own org; a demo that polls the live project spends the *live* school's egress — the budget is per browser, and the docs say to keep the demo's project separate | this doc §7 |
| **7-day inactivity pause** | pause + 540 | 14-layer keep-alive (round 89) **exempted** from the poll governor so the budget can never switch it off | `platform-health.html`, `data-budget.js` |
| **No automatic backups** | — | verified backup card, Drive sync, Archive Vault | `admin-data.html` |
| **Paused project data access** | dashboard only | the 540 sentence tells the admin exactly where to press | `data-budget.js` |

---

## 6. Getting the live site back today (do these in order)

1. **Supabase dashboard → Organization → Billing.** The plan and this cycle's egress are at the top.
   If it says Free: **Upgrade to Pro** (the restriction lifts at once), *or* if already Pro:
   **turn the Spend Cap off**.
2. If neither is possible today: **wait** — the restriction clears at the next cycle start
   (`SCBudget.status().cycleEnd` prints the date; Supabase's dashboard can lag 24–48 h). Deploy this
   round meanwhile: sign-in will then *explain* the state instead of accusing the password.
3. **Cut the cause so it does not recur:** deploy the new build (round 111), then on Platform Health →
   📶 Data budget press **Calibrate** with the GB figure from the dashboard, and set the billing day
   to the day the cycle actually starts (usually the signup date).
4. **Free the log quota:** dashboard → Project Settings → Logs, keep API/Postgres logs at 1 day and
   the level at `warning`; that alone accounts for the 1.689 GB of log ingestion.
5. If the restriction persists past the cycle boundary by more than 48 h, open a support ticket and
   quote the organization ref and the date — that is the documented escalation for a stuck 402.

`SERVICE-RESTRICTED-NOW.md` is the one-page version of this, for the person holding the phone.

---

## 7. Operating rules the school should keep

* **One project per school; keep the demo in its own organization.** Egress is counted per
  organization — a demo sharing the org spends the school's month.
* **Audits one class at a time.** Every audit screen already offers the narrow buttons.
* **Empty the recycle bin on a schedule** (it is the single largest read in the product).
* **Calibrate weekly.** The browser sees its own traffic; the dashboard sees all devices. One number
  typed a week keeps the projection honest.
* **Watch the state, not the number:** `WARN` is the moment to stop the big scans, not `SURVIVAL`.
* **Never let a demo, a crawler or a monitoring service poll the live project.** Nothing in this
  build polls faster than once a minute, and only while visible.

---

## 8. Sources

* Supabase — *Manage your usage: Egress* (`/docs/guides/platform/manage-your-usage/egress`): what
  counts, organization-wide, accumulates, resets at cycle start only.
* Supabase — *Billing on Supabase* / *Billing FAQ*: Free = 5 GB uncached + 5 GB cached, no paid
  overage; 500 MB DB, 1 GB storage, 1 GB log ingestion, 500 k edge invocations, 2 M realtime
  messages, 200 peak connections, 2 free projects.
* Supabase — *Troubleshooting HTTP status codes*: 402 + `exceed_*` = fair-use restriction; **540** =
  project paused for inactivity, data still reachable from the dashboard.
* Supabase — *Egress cost FAQ*: the restriction clears at the next cycle start (can lag 24–48 h) or
  immediately on upgrade / spend-cap change; may apply to every project in the organization.
* Supabase — *Storage bandwidth*: the Explorer query that separates cached (`cf_cache_status = 'HIT'`)
  from uncached Storage egress.
* Supabase — *Access control / Management API*: token + `/v1/organizations/{id}/usage` for a
  server-side meter. **Not shipped in this build on purpose** — an owner token inside a static
  bundle is a worse bug than a stale meter; the dashboard number is typed in instead (§4.4).

---

## 9. Verification

* `node tools/verification/t169-the-data-budget.mjs` → **96 passed, 0 failed** — cycle maths on a
  non-calendar billing day, per-feature/per-day accounting, the four states at 70/85/95/100, a
  refusal that is an *error* with a date in it, essentials exempt, poll stretching to zero with
  keep-alive exempt, 402 vs 540 vs wrong-password sentences, calibration, ledger round-trip,
  explicit-only reset, and the wiring (net-guard spends and refuses, net-resilience polls through the
  budget, app.js translates, login.html has the banner, Platform Health mounts the panel, 119/119
  net-guard pages load the budget first).
* Template drift re-synced (44 templates + the 18 generator pairs) so a generated client cannot ship
  an older page than the root.
* Full gate: **209 suites**. Round-111 rows: `t169` 96/0; `audit-v5` 513/0; `audit-global-scope`
  206 pages; inline scripts 609 blocks / 0 failures; every-page 133 pages, 16,273 links, 0 missing.
