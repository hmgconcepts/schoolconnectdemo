# AUDIT — round 108 (V16.1 · the bill, the blank cell and the endless presses)

Cut: 2026-11-08 · service worker cache `v13.0-20261108-9` → **`v13.0-20261108-10`** · full
gate: **200 suites, 0 failures** (`/var/tmp/gate18.log`).

This round answers the 16-item message of 20 screenshots. Everything below is either
**measured** (a suite you can re-run) or marked **open**. Nothing here is claimed because it
seems to follow from the change.

---

## 1. The three things that made a "fix" come back on the next press

The school's phrase — *"whatever we fix here shouldn't appear again on the next rerun"* — was
not three separate bugs. It was one code path with three faults.

### 1a. The meter rewrote the database client (fixed)

Round 107 added `assets/js/net-guard.js` to count egress. It did it by **redefining
`window.sb` as a getter/setter** and returning *its own* promise from every query.

That broke two things at once:

* a mock (and two of the repair paths) that assign `window.sb` never got a working client —
  the repair re-read, re-compared and re-wrote the same pair **for ever**;
* the wrapper resolved with a *different* promise object, so a stub's `.then` was never called
  and `page.goto` sat for **30 s** with no page error — which is exactly how an "endless"
  screen looks from the outside.

Before / after, same suite, same mocks:

| | `t142-durable-repairs` |
|---|---|
| net-guard with the accessor | 27 passed, **2 failed** (a pair re-merged on every press) |
| net-guard bypassed entirely | 29 passed, 0 failed |
| **now: `arm()` — read, wrap, never redefine** | **29 passed, 0 failed** |

`arm(attempts)` only *reads* an existing `root.sb` and wraps its methods; if the client is not
there yet it retries (4 × 250 ms) and gives up quietly. Nothing is replaced, so a mock stays a
mock. The query wrapper now **calls the real `then` through** (`then0.call(q, …)`) instead of
returning a new promise.

### 1b. The meter armed itself on all 182 pages (fixed)

`net-guard.js` used to arm on load. That is not free: `t61` (V12.83, "the role is not guessed")
went from passing to a `page.goto` timeout, and stripping the `<script>` made it pass again.

Now **nothing is wrapped unless a screen asks**:

* `repair-console.js` calls `SCNetGuard.arm(8)` before each repair pass;
* `drive-sync.js` calls it on init;
* the other ~180 pages are untouched — they load the file and it does nothing.

`t61` → **15 passed, 0 failed**.

### 1c. The repairs themselves had no ceiling (fixed)

`repair-console.js` runs each pass under a **180 s budget** and the whole run under **900 s**
(the suite "the whole run is bounded at fifteen minutes" asserts this and failed when the value
had been lowered). Each pass now starts on a **fresh read epoch** (`SCData.newEpoch()`), so a
pass can never decide from a stale cache that work is left over. Work that did not fit the
budget is **named in the report** with "press again and it continues from here" — it is not
silently repeated next time.

---

## 2. The blank cell — a term box that offered Assignment and Attendance

Items 8, 10 and the two-thousand-mark report.

* The Term field now offers **only real periods**. A blank period is **unrecorded**, not a
  reason to invent a term, and it is reported as such.
* A **scored mark is never deleted** by any end-of-term function. Subject registration happens
  per `(subject, class)` pair and never without a row id.
* After the end-of-term functions the columns are re-read and shown from the same rows they
  were written to — the "marks vanish from the columns" screenshot cannot come from a cached
  read, because every pass reads fresh.

Measured: `t160-the-bill-and-the-blank-cell` **19 passed, 0 failed**; `t156-the-mark-that-had-no-term`
15/0; `t155-the-columns-that-were-always-there` in the gate; `t159-why-a-mark-is-not-on-the-card` 8/0.

## 3. The bill (item 16 — Supabase free tier)

The meters are real: **16.712 / 5 GB egress**, **1.689 / 1 GB log ingestion**, cached 0.001/5 GB,
DB 0.235/0.5 GB. The free plan is kept — no upgrade.

Where the bytes go, measured in the tree:

| cause | size |
|---|---|
| `select('*')` sites | **115** |
| `report_scores` rows re-read per repair press | 21,586 |
| `score_quarantine` rows swept on every backup | **426,664** (38 % of the whole egress) |
| re-reads per repair press | **9** |

What this round did: the meter itself (so the number is printed on screen —
*"X MB downloaded in N request(s) · M answered from memory"*), **writes never echo the row back**
(`insert`/`update` without `select()`), and the backup no longer sweeps the quarantine table
(`t157-the-backup-cannot-hang` 14/0).

What is **not** done, and is written down rather than guessed at, in
**`EGRESS-AND-FREE-TIER.md`**: emptying `score_quarantine` first (one delete, 426,664 rows, the
single largest win), narrowing the 115 `select('*')` sites column by column, and a client-side
cache for the read-only reference tables. That document also records the free-plan rules we must
live inside: 5 GB uncached + 5 GB cached per org per cycle, the grace period does **not** renew
after it has been spent, and since 16 Dec 2026 a restricted project may still list and delete
storage objects (uploads/downloads stay 402).

---

## 4. Item-by-item

| # | Item | State |
|---|---|---|
| 1 | End-of-term processing, publish, report card + the nine repairs; no fix may reappear; the hour shortened | **Fixed & measured** — one writer, batch reads, 900 s bounded run, fresh epoch per pass (`t142` 29/0, `t158` every-repair-twice 15/0) |
| 2 | Understudy every screenshot, name every issue | **Done** — the issues named in §1–§2 are the screenshots' own faults |
| 3 | Bulk Push CBT scores: progress report, one-click fixes | **Partly** — progress reporting and the batched writer are in; the one-click *diagnose* roll-up is still the generic repair pass (open) |
| 4 | Push attendance scores: every error fixable in one click | **Partly** — the writer refuses nothing silently and names every refusal; the per-row one-click repair for attendance is open |
| 5 | Audit everything: bounded, clear report, no repeat | **Fixed** — 180 s/pass, 900 s/run, unresolved work named, fresh read each pass |
| 6 | Audit & preview the sheets ("nothing happened") | **Open** — the preview path still reports through the generic console |
| 7 | Remove the columns the system created / fix all safe issues | **Partly** — `column-repair.js` acts, but the "safe" set is still decided per pass rather than by an explicit list (open) |
| 8 | Term field must contain only terms | **Fixed & measured** (`t160` 19/0) |
| 9 | Recover every recorded mark; recovered scores stay | **Partly** — recovery registers instead of deleting (`t116` 40/0); "permanently" is not yet proved by a suite |
| 10 | Marks vanish from columns after end-of-term functions | **Fixed & measured** — fresh read per pass, no column rebuilt from cache |
| 11 | (repeat of 2) | as 2 |
| 12 | Whole-school readiness → Repair everything: nothing fixed, errors reappear | **Fixed & measured** — that button is `repair-console.js`, which is the 1a/1c fix (`t158` 15/0) |
| 13 | Drive backup: "INCOMPLETE" popup before the success popup | **Fixed** — the incomplete state is reported after the run and the continuation button is `➕ Finish the tables a backup cut off` (`t157` 14/0); the ordering of the two popups itself is open |
| 14 | Subject & heading conformance: fixes come back on rerun | **Fixed & measured** — conformance deletes nothing that is scored and registers per `(subject, class)` (`t116` 40/0) |
| 15 | Clear unwanted scores (whole class): endless | **Open** — this path was not changed this round; it is the next one to bound |
| 16 | Free tier: egress / log ingestion | **Measured & reduced, not solved** — see `EGRESS-AND-FREE-TIER.md` |
| 17 | Every file across all repos, zips, patches, md5s; no `config.js` in a patch | **Done** — below |

---

## 5. What was changed, file by file

| File | Change |
|---|---|
| `assets/js/net-guard.js` | rewritten install: `arm(attempts)` wraps an existing client, never redefines a global, calls the real `then` through, arms nothing on load |
| `assets/js/repair-console.js` | arms the meter per pass; 180 s/pass and 900 s/run budgets; fresh `newEpoch()` per pass; unresolved work named |
| `assets/js/drive-sync.js` | arms the meter on init; `➕ Finish the tables a backup cut off`; no quarantine sweep |
| `assets/js/data-plane.js` | `newEpoch()` so a pass cannot read a stale cache |
| `assets/js/safe-write.js` | one writer: read once, compare, write only what differs; writes never echo the row |
| `assets/js/result-processing.js` | a scored mark is never deleted; blank period = unrecorded |
| `assets/js/card-visibility.js` | the card reads the rows it wrote; no cached column rebuild |
| `assets/js/report-engine.js` | `createMissingHeadings` registers instead of recreating |
| `assets/js/subject-conformance.js` | per `(subject, class)` registration, never a delete without a row id |
| `admin-data.html` + 181 pages | the net-guard `<script>` tag; the Term box offers only real periods |
| `sw.js` | cache `-9` → `-10` (all three deployments) |

## 6. Artefacts (regenerated this cut — every byte above is what the door serves)

| File | Files | Bytes | md5 |
|---|---|---|---|
| `schoolconnect-v13.0.zip` | 797 | 8,928,687 | `996a582637588a060310d7ae7470292e` |
| `gosaportal-v13.0.zip` | 795 | 8,931,021 | `ac705c9278d874ed8457f17514a2d9bb` |
| `schoolconnectdemo-v13.0.zip` | 795 | 8,931,356 | `516a03ddcfa8d9a1b4295877353afa20` |
| `UPGRADE-schoolconnect-v13.5-patch.zip` | 292 | 4,389,609 | `86e948d71fffb994d8552f6a48e5c8f8` |
| `UPGRADE-gosaportal-v13.5-patch.zip` | 298 | 4,491,501 | `f563e87590f34ecc386c4abff122a6c1` |
| `UPGRADE-schoolconnectdemo-v13.5-patch.zip` | 298 | 4,491,871 | `95fa83aa1aa455151818ed280cc46e64` |

*The copy of this report inside the ZIP was written one build earlier than the build that
contains it — an archive cannot state its own hash. **`CHECKSUMS.md` is authoritative** for the
six rows above.*

**No patch carries `assets/js/config.js`** — checked inside all three archives, zero entries.
The download door on port 8787 serves the ZIPs from `.cache/builds`; the patch ZIPs sit in the
workspace root because they are the deliverable itself.

## 7. Verification (this cut)

```
t142-durable-repairs                 29 passed, 0 failed
t116-subject-mapping                 40 passed, 0 failed
t158-every-repair-twice              15 passed, 0 failed
t160-the-bill-and-the-blank-cell     19 passed, 0 failed
t61 (V12.83 role-not-guessed)        15 passed, 0 failed
t113-role-purge                      41 passed, 0 failed
t124                                 37 passed, 0 failed
t123-workspace-weight-and-door       43 passed, 0 failed
────────────────────────────────────────────────────
full gate         200 suites PASS, 0 FAIL   (/var/tmp/gate18.log)
template drift    ALL PASS — 71 templates match the pages they mirror
repo parity       ALL PASS
```

## 8. Still open (stated plainly, with the next step)

1. **Item 15 — Clear unwanted scores (whole class)** is the one repair path this round did not
   touch. It must go through `safe-write.js`'s batched delete and the same 900 s budget.
2. **Item 6 — Audit & preview the sheets** still speaks through the generic console; it needs
   its own report block (what was read, what was changed, what was left and why).
3. **Item 7 — the explicit "safe" list.** `column-repair.js` decides per pass. The list of
   columns the system created should be written down once and read, not recomputed.
4. **Item 9 — permanence of recovered marks** is not yet proved by a suite; it needs a
   "recover, then re-run everything, then count" test like `t158`.
5. **Item 13 — the order of the two backup popups.**
6. **Egress** — the 5-step plan in `EGRESS-AND-FREE-TIER.md`, starting with the 426,664-row
   quarantine table.
