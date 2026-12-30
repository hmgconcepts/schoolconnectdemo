# The free plan is being spent on machine traffic — the numbers, the cause, and what to do

**Read this before the next billing cycle.** From the school's own Supabase dashboard,
29 December 2026:

| Meter | Used | Included (Free) | Where it stands |
|---|---|---|---|
| **Egress (uncached)** | **16.712 GB** | 5 GB | **334% — the one that restricts the project** |
| Egress (cached) | 0.001 GB | 5 GB | fine |
| **Log ingestion** | **1.689 GB** | 1 GB | **169%** — second meter over |
| Database size | 0.235 GB | 0.5 GB per project | 47%, not the problem |
| Storage size | 0.318 GB | 1 GB | 32%, not the problem |
| Monthly active users | 97 | 50,000 | fine |

Grace period: **over** (ended 29 Dec 2026). Fair Use now applies: if the organisation is
over quota, projects can be **restricted — API requests answer 402, the database can go
read-only, and a project can be paused**. Your data is **not** deleted, and the restriction
lifts when the cycle refills (billing period on the dashboard: 03 Dec 2026 → 03 Jan 2027).

Two facts that matter more than the rest:

1. **The meter is traffic, not size.** The database is 224 MB. We downloaded **16.7 GB** —
   about **75 times the whole database**.
2. **The grace period does not renew.** After it has run out, the *next* overage is a
   restriction **with no new grace**. So the fix has to land before the next cycle, not
   after the next warning.

---

## What was actually making the bytes (measured in this repo, not guessed)

| Behaviour | Where | What it costs |
|---|---|---|
| `select('*')` on every read | **115 call sites** | `report_scores` is 21,586 rows and `score_quarantine` **426,664**; `*` sends every column of every row |
| Nine repair passes, each re-reading the school | `assets/js/repair-console.js` | the same 21,586 rows fetched up to nine times per press, and again on every rerun |
| No cache between presses | everywhere | "press it again" cost the school the whole download a second time |
| A backup that reads the whole school | `assets/js/drive-sync.js` | 74,310 rows per archive, and the old advice ("press Back up now again") paid for that twice |
| One write per mark, echoing the row back | recover / push paths | every insert returned the row it had just sent — double traffic per mark |
| Verbose per-row logging | several passes | feeds **Log ingestion** (the 169% meter) through the database log, which is egress when drained |

That is how a school with 149 learners reaches 16.7 GB: not one big download, but the same
21,586 marks downloaded dozens of times, plus a 426,664-row recycle bin read for audits that
only needed a count.

## What has now been changed in the software

* **`assets/js/net-guard.js`** (new, on 182 pages) — wraps the client **where it already is**:
  * **the meter**: every response is measured, and the repair dialog prints
    *"12.4 MB downloaded in 38 request(s) · 9 answered from memory"* — so a regression shows
    up as a number in the report, not as a bill;
  * **writes never echo**: an insert/update no longer asks PostgREST to send the row back
    (Supabase's own guidance: *"configure your queries to not return the entire row if not
    needed"*);
  * **projection and run-cache are available and off by default** — they are one call away
    (`SCNetGuard.project(true)`, `SCNetGuard.remember({classes:1})`) for a screen whose data
    is static. They are **not** on for the ledger: two repair suites proved that a
    remembered mark table makes a pass act on a school that has already changed. An egress
    saving is never worth a wrong mark.
* **Every repair pass reads once, writes once, and comes back clean on the second press**
  (`t158`: the second press makes **zero** write requests).
* **The backup can be finished, not repeated** — `➕ Finish the tables a backup cut off`
  reads **only** the tables that were cut off.
* **A blank cell is written as NULL** — so a refused batch no longer has to be re-sent
  (that re-send was pure egress).

## What the school should press, in this order (free, no upgrade)

1. **Empty the recycle bin.** `score_quarantine` holds **426,664 rows** — more than ten
   times the whole school. Every audit that touches it pays for it. Report Cards →
   *🩺 Audit & preview* → **🗑 Empty the recycle bin** (it keeps the newest and asks first).
   *This is the single biggest lever on the meter.*
2. **Audit one class at a time.** The screens offer it; a whole-school audit downloads every
   class to answer about one.
3. **Back up monthly, and finish a backup instead of restarting it.** A fresh archive
   re-downloads everything; the new button uploads only what was cut off.
4. **Turn off what you do not use:** Settings → **Log Drains** off, and do not leave a
   `log_statement = all` / verbose `raise notice` on the database. That is the meter at 169%.
5. **Watch the meter in the app**, not only in Supabase: the repair report now ends with the
   megabytes it spent.

## If it grows past the free tier (options, cheapest first)

| Option | What it gives | What it costs | Watch out |
|---|---|---|---|
| **Stay Free + the steps above** | 5 GB uncached + 5 GB cached per cycle | ₦0 | a second overage after a spent grace period is an immediate restriction |
| **Pro, spend cap ON** | 250 GB egress, no restriction | ~$25/month | the cap still pauses at 250 GB; the cap can be turned off to pay per GB ($0.09/GB uncached, $0.03 cached) |
| **Self-host Supabase (Docker) on a small VPS** | unlimited egress on most hosts' fair-use | $5–20/month | you own the backups, upgrades and security; out of scope for the school's staff |
| **Keep Supabase for auth/storage, move reads to a cached API** | egress stops being per-row | a little work | needs a server; the free plan has no Edge Function cron to lean on |

**Do not** try to solve this by deleting rows to shrink the database: the database was never
the problem (224 MB of 500 MB), and egress already served cannot be un-served.

## Round 109 — what else came off the meter (measured by `t165`)

These are the reads the repair, audit and card screens were making, and what they cost now:

| Read | Before | After | Why it mattered |
|---|---|---|---|
| `report_scores` on *Why is my mark not on the card?* and *Re-file* | `select('*')` × 50,000 rows | the **nine** columns those screens read | every column of every mark, downloaded to answer a question about one class's headings |
| `assessment_columns` on the same two screens | `select('*')` up to 200,000 rows | the **nine** heading columns | headings carry a dozen columns no screen in that path looks at |
| the same two reads in `design-audit.js` / `column-repair.js` | `select('*')` | named columns (already so; now **locked** by a suite) | a repair re-reads these on every pass |
| a heading created by a repair | `insert(...).select(9 columns)` | `insert(...).select('id')` | the row was echoed back over the wire to read one field |
| the attendance push's heading read | `select('*')` × 3,000 | named columns | it runs on every push |
| one press of *Clear unwanted scores* | **one request per mark** (600 marks = 600 inserts + 600 deletes) | batches of 100 | this was the "endless" press **and** the most expensive one |
| the same press, unbounded | ran until it finished, or did not | 180 s per pass, continues where it stopped | a press that never returns keeps paying |

`t165` reads the six modules the repair console loads and fails if any of them asks for `*`
on `report_scores`, `assessment_columns`, `students` or `results`, if a write echoes a row
back, or if the ceilings disappear. `t161` measures the batching itself: **600 unwanted
marks in 116 requests**, not 1,200.

Still the school's call, and still the biggest single lever: **emptying `score_quarantine`**
(426,664 rows). The software now caps what it reads from that table at 20,000 rows per
backup, so it can no longer own the bill — but the rows are still there. Round 110 made that
decision cheap to take; see below.

## Round 110 — the bin can now be emptied without downloading it, and `select('*')` has a ledger

**The recycle bin.** *Empty the bin* used to read rows in order to delete them. It now counts
them (`select('id', { count: 'exact', head: true })` — a number, no rows), deletes **by filter**,
and keeps the bin a bin: the newest 500 unsettled rows and the last 30 days are never deleted,
a restored row is never touched, and each press is bounded (slices of 20 within 120 s). It
reports deleted / left / what the floors preserved, and a second press deletes nothing.
`binPreview()` puts those numbers on the screen *before* the press. Measured by `t167` §1:
**zero rows downloaded** to count, **zero rows downloaded** to delete, no report card touched.

A school that would rather do it in one round trip has `sc_prune_quarantine(...)` in the schema
it already pastes — **dry run by default**, capped at 5,000 rows per call, `service_role` only.
Getting it in there took two steps. First the function was written to fit a file that was 36 bytes
under its 1,000,000-byte paste cap. Then the cap itself was given some room back: four functions
were defined twice in the source (the later body always wins), and deleting the four dead bodies —
plus the `revoke`/`grant` statements that pointed at them before they existed, which is what broke
the first attempt — took the file from **999,964 B to 994,022 B**. Proven object-identical by
applying the old and the new file to two independent Postgres instances and diffing every table,
column, function, policy, index, constraint and grant.

**`select('*')` — the ledger, corrected.** The "~100 sites" figure this document used was
counting **comments**, not code: this project explains itself in prose, and that prose quotes
the string. `tools/audit-select-star.py` now skips comments and counts two numbers that mean
something — every real site, and the ones that are **bulk** (many rows, known columns):

| | Round 109 code | Round 110 |
|---|---|---|
| real `select('*')` sites | 31 | **18** |
| of those, bulk | 18 | **8** |

Ten bulk reads came off the meter, by reading the code that consumes the row rather than
guessing its columns: `results` (30,000 rows), `students` (8,000 / 20,000),
`assessment_columns` (4,000, in four files), `assignment_scores` (20,000 / 8,000 / 5,000),
`cbt_results` (5,000 ×3), `fee_payments` (20,000, plus a whole-table branch aggregate),
`finance_entries` (whole table), `reading_scores`, `timetable`, `gallery`, `classes`, `polls`,
`activity_log` — and the two *fallbacks* that would have undone each narrowing the moment the
fast path was unavailable. The register behind the attendance push is read by name too (nine
columns, then four, then `*` as a documented floor) — `t166` measures all three shapes.

The **gate now fails if a new bulk `select('*')` appears**: the ceiling is 8, each of the eight
remaining sites is printed with its reason by `--explain`, and the ceiling may only fall.

Worth knowing, because it nearly shipped: the first cut of those projections was written from
the screen instead of from the schema, and the permanent 42703 guard refused it with **25
phantom columns** (`gallery.title`, `timetable.start_time`, `cbt_results.class`,
`fee_payments.campus`, `activity_log.user_name`, `polls.question`, …) that would have failed at
runtime with "column does not exist" — the exact bug class that produced the voting 0 % bug.
Every list was rebuilt from the schema's own columns.

## What this does not fix (said plainly)

The app-side changes above cut the *repeat* traffic and make the cost visible; they do not
change how much a single full-school read weighs. Until the recycle bin is emptied and audits
are run per class, one press can still cost tens of megabytes. The remaining lever is the
school's own data policy — **how long the recycle bin keeps 426,664 rows** — and that is a
decision, not a bug.

---

## Round 111 — the meter became a budget, and the 402 got a sentence

Round 108 cut the *repeat* traffic (projection instead of `select('*')`, a per-epoch cache, no write
echo) and put a meter in the header. The organization was still at **16.71 GB against 5 GB** when
`gosaportal.vercel.app` answered **402 `exceed_egress_quota`** to everything, sign-in included: a
meter that never refuses is advice, and advice does not stop a counter.

What exists now (`assets/js/data-budget.js`, `window.SCBudget`):

| Before | Now |
|---|---|
| measured a *session* | measures the **billing cycle** — with the school's own billing day |
| showed bytes | shows **bytes, state, days left, projection, biggest consumers** |
| never refused | refuses at **95 %** (survival) and **100 %** (blocked) — as an **error with a sentence**, essentials exempt |
| no reserve | holds back **15 %** so a big audit cannot eat the rest of the month |
| pollers ran regardless | pollers **stretch** (×2 at 70 %, ×4 at 85 %) and **stand down** at 95 %; keep-alive is exempt |
| realtime on every tab | realtime closed in lite mode and on hidden tabs |
| the browser's own estimate | **calibrated** against the number the admin reads in Supabase's usage page |
| `alert('Sign-in failed: …')` | **402 = restricted**, **540 = paused**, wrong password = wrong password — each with the way out and the date |

**No reset exists.** Egress accumulates and refills only at the cycle boundary (or immediately on an
upgrade / spend-cap change). The panel, the banner and the login screen all say so; the panel's
"New cycle" button only clears *this browser's* ledger when the real cycle has rolled over.

The panel is deliberately **query-free**: it paints from `localStorage` and therefore still works
while the project is restricted — which is precisely when the admin needs it. It also carries the
🧹 prune-logs button (existing `sc_prune_noise`) and the project's own log-ingestion advice, because
the same request volume that spent the egress also put log ingestion at **169 %** of its 1 GB.

One-page recovery card: **SERVICE-RESTRICTED-NOW.md**. Full analysis, sources and the whole
free-tier limits table: **AUDIT-v13.0-round111.md**.
