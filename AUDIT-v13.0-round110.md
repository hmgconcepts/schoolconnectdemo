# AUDIT — round 110 (V16.2 · the four things round 109 left open, finished)

Cut: 2026-11-08 · service worker cache `v13.0-20261108-11` → **`v13.0-20261108-12`**.

Round 109 finished seven items and then wrote down **four it had not done** (§8 of that report).
This round is those four. Each one is **measured by a suite or by an audit that fails the gate**,
and where a thing could not be finished the reason is stated, not softened.

| # | Round 109 §8 said | Now |
|---|---|---|
| 1 | Bulk Push CBT: a true per-row diagnose roll-up with its own repair | **FIXED** — sixth column, one press per row. `t167` §2, 12 assertions |
| 2 | `attendance` still read with `select('*')` | **FIXED** — read by name, three shapes, `*` only as a documented floor. `t166`, 14/0 |
| 3 | The remaining ~100 `select('*')` sites | **MEASURED AND LOCKED** — 31 → 18 sites, 18 → 8 bulk sites, ceiling in the gate. `audit-select-star.py` |
| 4 | Emptying the recycle bin is a decision for the school | **FIXED** — deletes by filter, counts only (`t167` §1, 14 assertions), and the server function is in the shipped schema (§4.3) |

---

## 1. Item 1 — every blocked CBT row carries its own reason *and* its own repair (FIXED)

Round 109's `auditBulkCBT` named each exam's verdict and then offered **one** button for the whole
batch. A school with three different faults read three different sentences and had one press that
could not possibly be right for all of them.

The audit table now has a **sixth column, "One click"**, and every row decides its own press from
its own verdict:

| The row's verdict | The press on that row | What it does |
|---|---|---|
| the heading it needs does not exist for this class | ➕ **Create "…"** | creates that heading for the school, never a clone per class |
| the heading exists but this exam points at nothing | 🔧 **own column** | gives that exam its own `report_column` |
| the exam has no results to push | 📋 **Open this CBT** | takes you to the sitting, does not pretend to fix it |
| the exam is a rehearsal (`is_rehearsal`) | 📄 **Send to the prep report** | |
| the row is READY | *nothing to fix* | a ready row is not given a button it does not need |

New method `fixCBTExamRow(id, kind)` with `kind` ∈ `heading | column | results | prep`, inserted
ahead of `splitClashingColumns()`. It calls the **same engines** the batch buttons call
(`SCPush.columnFor`, `ensureHeading`) so the two paths cannot drift, writes **zero marks**, re-reads
`assessment_columns` so the page's cached column list is fresh, and then **re-runs the audit** so the
verdict the school reads next is the verdict after the repair, not before it.

**Measured** (`t167` §2, 12 assertions): the table has a `One click` column; each of the four kinds
appears in the row builder; there is **one** entry point, not four copies; and pressing the row
button for `e2` gives **that** exam its own column while leaving `e1` byte-identical, re-runs the
audit exactly once, and writes no mark.

## 2. Item 2 — `attendance` is read by name (FIXED)

The attendance push read the whole table with `select('*')` — every column of up to 30,000 rows, on
every press, over a metered link. The scoring engine reads **nine** columns of it.

`result-processing.js` now asks for the nine, and if the schema does not have them it falls back in
a stated order and **records which shape worked** (`this._registerShape`): nine named columns → the
older four (`student_id, student_name, status, date`) → `*` as a floor, never as a default.

**Measured** (`t166`, 14 passed, 0 failed) against three mock schemas: a modern register (nine
columns, asked once, `*` never needed), an older one (falls back, then asks **once** with the shape
already known instead of failing again), and a register that refuses every named list (rows still
come back, and the screen records that it had to use `*`).

The fallback is the one `select('*')` that **stays** in this file, and it is named in the ledger
(§3) with that exact reason.

## 3. Item 3 — the `select('*')` ledger (MEASURED, and now locked)

Round 109 said "~100 sites". That number was **wrong**, and the reason is worth writing down: it
came from grepping the source, and **most of those matches are inside comments** — this project
writes long explanatory comments, and many of them quote the very string being counted. A ledger
that counts sentences is not a ledger.

`tools/audit-select-star.py` (new, run by the gate) scans the shipped JavaScript, **skips
comments**, and classifies every real site:

* **bulk** — reads many rows and knows which columns it uses (`limit(N)` ≥ 1000, or no limit and
  not narrowed to a single row);
* **single** — one row, or a generic table view whose columns *are* the table.

| | Round 109 code | This cut |
|---|---|---|
| `select('*')` in real code | **31** | **18** |
| of those, bulk | **18** | **8** |
| raw occurrences (comments included) | 118 | 90 |

Ten bulk reads were narrowed, each by reading the code that consumes the row, not by guessing:
`results` (30,000 rows), `students` (8,000 and 20,000), `assessment_columns` (4,000, in four
different files), `assignment_scores` (20,000, 8,000, 5,000), `cbt_results` (5,000 ×3),
`fee_payments` (20,000 and a whole-table branch aggregate), `finance_entries` (whole table),
`reading_scores` (5,000), `gallery`, `timetable` (4,000 and the .ics export), `classes`, `polls`,
`activity_log` — plus the two **fallbacks** that would have undone the narrowing the moment the fast
path was unavailable.

The **eight that remain** are each named with its reason, printed by
`python3 tools/audit-select-star.py --explain`, and the gate's ceiling is **8 and may only fall**:
a new bulk `select('*')` fails the build.

### 3.1 What the guard caught in my own work (and why it matters)

The first cut of these projections was **written from the screen, not from the schema**. The
permanent 42703 guard (`tools/audit-42703.py`) refused it with **25 phantom columns** — `gallery.title`,
`timetable.start_time`, `cbt_results.class`, `fee_payments.campus`, `activity_log.user_name`,
`polls.question`, `classes.department` and eighteen more that the schema does not have.

Those reads would have failed with `column … does not exist` (42703) at runtime — the exact defect
class that produced the "voting 0 %" and "empty recipient list" bugs this project already carries a
guard for. Every projection was rebuilt from the schema's real columns (a `create table` + `alter
table add column` model), and the guard now passes **208 files, 140 tables — no phantom columns
selected**. Nothing here is shipped because it looked right.

## 4. Item 4 — emptying the recycle bin, without downloading it (FIXED in the software)

### 4.1 The problem, in numbers

`score_quarantine` holds **426,664 rows** — ten times the school's own roster. The old "empty the
bin" path read rows in order to delete them, and 426,664 rows at ~60 bytes is ~26 MB of egress per
attempt, inside a 5 GB free cycle that had already been spent once. So the button was never pressed.

### 4.2 What replaces it

`emptyQuarantine(keepDays = 30, keepNewest = 500)` in `report-cards.html`:

* **counts, never rows** — `select('id', { count: 'exact', head: true })` returns a number;
* **deletes by filter** — `quarantined_at < floor`, `restored_at is null`, never a read-to-delete;
* **floors that keep the bin a bin** — the newest 500 unsettled rows and the last 30 days are never
  deleted; a restored row is never touched at all;
* **bounded** — slices of ≤ 20 within a 120 s budget, re-counting after each slice, so one press can
  never lock a table or the tab;
* **honest at the end** — deleted / left / what the floors preserved, and a second press that
  deletes **nothing** because the floors are already respected.

`binPreview()` shows the same numbers *before* anything is deleted, so the decision is made on
numbers rather than on hope. That is the whole point of item 4: the school decides, and it decides
with a count in front of it.

**Measured** (`t167` §1, 14 assertions) on a 4,003-row fixture: the total is the real total, the
"past the floors" number is smaller than the total, **the count downloads zero rows**, the delete
downloads zero rows, every delete is on `score_quarantine` and nothing else, three restored rows are
untouched, the last 30 days stay, **not one report card row was touched**, and the second press
deletes nothing.

### 4.3 The paste cap: the function fit, and then 5,942 bytes came back

`sc_prune_quarantine(p_days, p_newest, p_dry, p_max)` first **did not fit**:
`database/complete-schema.sql` was 998,565 bytes against the **1,000,000-byte cap** on a single
pasted SQL file, and the function pushed it to 1,000,328. The builder refused, correctly: a schema
that cannot be pasted is not a schema. Shipping it as a side file was tried and rejected — this
project has **one SQL file** (`audit-single-sql.py`, `audit-v5.py`) so a school never has to work
out which of a hundred fragments to paste.

So it was written to fit: one counted scan instead of two (`count(*)` + `count(*) filter (…)` in
a single pass), short variable names, the argument list omitted from `grant`/`revoke` (legal — the
name is unique), no `nulls last` where `desc` already orders, no `greatest()` around a default that
is non-negative. That landed the file at **999,964 B — 36 bytes of headroom**, which is not a
budget, it is a coincidence.

**So the space was reclaimed instead.** Four functions were defined twice in the raw source, each
later definition superseding the earlier one with a different body:

```
cbt_list_all_results(uuid)     1,811 B → superseded
cbt_recover_pending(jsonb)     1,355 B → superseded
cbt_audit_all_missing()        1,934 B → superseded
sc_is_midterm_column(text,text)  499 B → superseded
```

The later body is the one Postgres keeps, so the earlier ones were dead — but simply deleting them
**broke the file**: each had a `revoke execute on function … from public, anon;` before its
definition, and with the body gone that statement runs against a function that does not exist yet.
The orphaned grants/revokes went with them, and the result is proven, not assumed:

| | before | after |
|---|---|---|
| `complete-schema.sql` | 999,964 B (36 B of headroom) | **994,022 B — 5,978 B of headroom** |
| objects created | — | **identical**: 140 tables, 1,749 columns, 323 functions, 325 policies, 409 indexes, 396 constraints, 1,089 grants, 140 RLS flags, 1 sequence |
| applies twice | yes | yes |

`node tools/verify-complete-schema.mjs <the previous shipped file>` boots two PGlite instances,
applies the old schema to one and the new to the other, and diffs the catalogue object by object:
**ALL PASS — object-identical**. The V5 audit (513/0), the upgrade-safety audit and the
"API catalogue signal is last" suite all still pass, and the file remains the only SQL a school
pastes.

## 5. Verification

New this round:

```
t166-the-register-by-name                14 passed, 0 failed   (item 2)
t167-the-bin-and-the-row                 26 passed, 0 failed   (items 4 and 1)
audit-select-star.py                     18 sites / 8 bulk, ceiling 8, 8 of 8 explained
audit-42703.py                           208 files, 140 tables — no phantom columns
```

Re-run unchanged, to prove this round did not break what round 109 fixed: `t142` 29/0, `t144` 24
buttons pressed, `t153` 11/0, `t154` 25/0, `t157` 24/0, `t158` 15/0, `t159` 8/0, `t160` 19/0,
`t161` 28/0, `t162` 19/0, `t163` 22/0, `t164` 11/0, `t165` 16/0, `t116` 40/0, `t118` 28/0.

Full gate: **208 suites, 0 failures** (`/var/tmp/gate26.log`, exit 0) — round 109's gate had 205,
and the three extra rows are `t166`, `t167` and the `select(*)` ledger.

### 5.1 Three gate runs, and what the third one found in the workspace itself

The first full run of this round failed three suites, and all three were **real**:

* the branded deployments carried an older `report-cards.html` than the generator (the recycle-bin
  change had reached the page but not its template) — fixed by refreshing the template and running
  `tools/sync-v5-repos.py`; parity and template-drift now pass;
* the new SQL function had been appended **after** the file's two final statements, so the
  "self-contained schema" and "API catalogue signal is last" suites refused it — the function now
  sits before `select 'V12.87 ok'` / `pg_notify('pgrst', …)`, which is where the schema says the
  file ends;
* and one suite crashed on a file **that had existed at the start of the run**.

That last one was not flakiness to be shrugged at: four more suites failed the same way on the
next run — `assets/templates/pages/cbt-exam.html`, `schoolconnectdemo/assets/js/templates.js`,
"gosaportal — repository missing". The cause was found: `t123-workspace-weight-and-door.mjs`
builds the release twice to prove the build is reproducible, and at the end **puts the workspace
back the way it found it** — dropping the two mirrors and the page templates if they were not
there when it started. Inside a gate run the gate had put them there, so its own bookkeeping
deleted 50 MB of a tree that a dozen later suites audit. It now does that cleanup **only when it is
not running inside a gate** (`SC_KEEP_MIRRORS` / `SC_KEEP_TEMPLATES`), and the final run is
clean from the first suite to the last. Every one of the affected suites was also re-run on its
own and passes (**23/0, 14/0, 30/0, 13/0, 53/0, 52/0, 18 checks × 3 deployments**).

## 6. What is still open (stated plainly)

1. **Eight bulk `select('*')` sites remain** — six in `v57-enhancements.js` (small reference tables
   and the exam-registration export), one in `domains.js` (a domain table whose columns are the
   domain), one in `result-processing.js` (the register's documented floor). They are named with
   reasons in `audit-select-star.py`; the ceiling is 8 and may only fall.
2. **`complete-schema.sql` now has 5,978 bytes of headroom** (994,022 of a 1,000,000-byte cap),
   recovered by deleting four superseded function bodies and their orphaned grants — proven
   object-identical (§4.3). It is headroom, not a solution: the file still grows every round, and
   the next reclaim has to come from the same place — dead SQL, not prose.
3. **The bin's own retention policy is still the school's decision.** The software now makes it
   *operable* (30 days / 500 newest by default, both adjustable, dry run first). It does not decide
   for the school, and it should not.

## 7. Artefacts (regenerated this cut)

These are the bytes of this cut. **`CHECKSUMS.md` is authoritative** for these six rows: the copy of
this report inside each ZIP was cut one build earlier than the build that contains it (an archive
cannot state its own hash), so the numbers *inside* an archive are the previous build's.

| File | Files | Bytes | md5 |
|---|---|---|---|
| `schoolconnect-v13.0.zip` | 811 | 9,001,946 | `e02fc1cfb6dd529c7098b529cc0a5850` |
| `gosaportal-v13.0.zip` | 807 | 8,995,615 | `9423eb5026f23ed5a2f99071e354a1fd` |
| `schoolconnectdemo-v13.0.zip` | 807 | 8,995,950 | `5f4cf39e0f256f9861db17f2b6278a2b` |
| `UPGRADE-schoolconnect-v13.5-patch.zip` | 293 | 4,410,041 | `4f3f113dfd8a37651d07fc3d689b2b9d` |
| `UPGRADE-gosaportal-v13.5-patch.zip` | 298 | 4,504,053 | `2c1c597ce710151bf538f6d51eacd6f5` |
| `UPGRADE-schoolconnectdemo-v13.5-patch.zip` | 298 | 4,504,423 | `cb1f2270033fe8f711555a7add344af6` |

Service worker `v13.0-20261108-11` → **`v13.0-20261108-12`** in all three deployments. **No patch
carries `assets/js/config.js`** — verified inside all three archives, zero entries.
