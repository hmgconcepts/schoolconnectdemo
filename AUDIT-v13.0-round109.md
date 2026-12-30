# AUDIT — round 109 (V16.2 · the seven things round 108 left open, finished)

Cut: 2026-11-08 · service worker cache `v13.0-20261108-10` → **`v13.0-20261108-11`**.

Round 108 closed the three root causes behind "the fix comes back on the next press" and then
listed **six things it had not done**. This round is those six, plus the egress work they
touched. Every one is now either **measured by a suite** or **named as still open with the
reason** — nothing in this document is claimed because it follows from a change.

---

## 1. Item 15 — 🗑 Clear unwanted scores (whole class): "endless" (FIXED)

The plan was never wrong, the number of trips was. The delete was **one request per mark**: the
recycle bin took each mark with its own `INSERT`, then each mark was deleted with its own
`DELETE`. A class with 600 unwanted marks cost **1,200 round trips after** the nine re-reads —
that is the press that never comes back on a school's link.

What changed in `assets/js/design-audit.js`:

| | before | after |
|---|---|---|
| recycle bin | 1 `INSERT` per mark | `INSERT` of **100 rows** per request, with a per-row fallback if a batch is refused |
| delete | 1 `DELETE` per mark | `DELETE … IN (100 ids)` |
| moving a heading's marks | 1 `UPDATE` per mark | `UPDATE … IN (100 ids)` |
| the press itself | unbounded — ran until it finished, or did not | **180 s per pass**, checked between headings *and* between steps |
| what a ceiling reports | nothing | *"…reached its 180s ceiling after 42.3s — everything above is done and stored; press the same button again and it continues from here"* |

Measured (`t161-clear-unwanted-batched`, **28/0**): 600 unwanted marks cleared in **116
requests** (of which ~56 are the two whole-school reads), every mark in the recycle bin
**exactly once**, nothing destroyed, the school's own 80 marks untouched. A second press makes
**zero writes**. With a 200 ms link and a 5 s ceiling it **stops cleanly mid-job** and the next
press finishes — nothing is redone.

## 2. Item 7 — "remove the columns the system created": the list, written down once (FIXED)

Five regular expressions, scattered through the repair file, each decided on its own whether a
heading was the software's. The report printed a count and no reasons, so the office could not
consent to a deletion.

There is now **one list**: `SCDesign.machineRules` — six rules, each with a stable **code**, a
sentence for the office, and one test. Every heading the plan will remove carries the rule that
matched it, and `html(rep)` prints that sentence **next to the heading**, before anything is
deleted. The old duplicate (`isMachineLegacy`) was deleted, not kept "for safety".

The round-90 regression stays fixed and is now asserted: a **`C/A 1` row stamped `auto` is the
school's heading**, never the software's. Measured by `t163-the-list-of-columns-written-once`
(**22/0**), which also fails if a second `isMachine` ever appears in the file.

## 3. Item 9 — recovered marks must stay permanently (FIXED, and now proved)

`t162-recovered-marks-stay` (**19/0**) seeds the legacy `results` sheet, recovers it for real,
and then puts the school through everything that touches marks:

```
recover (preview)        0 writes                      ✓
recover (real)           exactly what the preview said  ✓
recover (second time)    places 0, moves nothing        ✓
🔧 Fix all safe issues    deletes none of them           ✓   ← the fault the school reported
recover (third time)     still places 0                 ✓
🔧 Fix all safe issues    again: ZERO writes             ✓
```

After every step the suite re-reads `report_scores` and requires the **fingerprint** of every
row (learner, heading, subject, score) to be identical. A mark that survives one press and
vanishes on the next cannot pass this.

## 4. Item 6 — 🩺 Audit & preview these sheets: "endless, nothing happened" (FIXED)

Two faults, both real, both found by writing the measurement first (`t164`, **11/0**):

* the panel's **first repaint waited for the two-second heartbeat** — a press showed the old
  panel, or nothing, until then. It now paints **before the first await**, so the clock and the
  step list start with the press;
* **nothing refused a second press.** Each press started its own render, so four presses on a
  dead-looking screen rendered four broadsheets at once. The audit is now guarded: a press while
  one is running is answered *"An audit is already running (12s so far). This press did nothing —
  it did not start a second one."* and does nothing.

A step that runs past its ceiling still stops with the clock, the reason and **Try again** — that
was round 104's fix and it is asserted here too.

## 5. Item 13 — the "INCOMPLETE" popup before the success popup (FIXED, and now proved)

The words for the end of a backup now come from **one function**, `DriveSync.summaryWords()`:

> ✅ Backed up 41,230 row(s) in 1 min. attendance and activity_log were saved up to where its
> 90-second ceiling reached — nothing was invented and nothing was deleted. Press
> “➕ Finish the two tables that were cut off” — that uploads only those tables, not the school
> again.

`t157` (**24/0**) asserts: one toast call for the end of a backup, tone `warning` (never
`error`), the text **starts** with the tick and the row count, the saved fact comes **before**
the cut-off fact, the word `INCOMPLETE` appears nowhere, and no path anywhere sends the school to
re-download the whole school.

## 6. Item 16 — the bill on the free plan (REDUCED, and now locked by a suite)

`t165-the-bill-on-a-free-plan` (**16/0**) reads the six modules the repair console loads and
fails if any of them asks for `*` on the big tables, echoes a row back on a write, or loses its
ceilings. The reads it caught and what they cost now:

| Read | Before | After |
|---|---|---|
| `report_scores` on *Why is my mark not on the card?* and *Re-file* | `select('*')` × 50,000 | the **nine** columns those screens read |
| `assessment_columns` on the same screens | `select('*')` up to 200,000 | the **nine** heading columns |
| a heading created by a repair | `insert(...).select(9 columns)` | `insert(...).select('id')` |
| the attendance push's heading read | `select('*')` × 3,000 | named columns |
| one press of *Clear unwanted scores* | one request per mark | batches of 100 (see §1) |

The full accounting — the meters, the five steps, the paid/self-host options and what is **not**
fixed — stays in **`EGRESS-AND-FREE-TIER.md`**, which now also carries this table.

**Still the school's decision, and still the biggest lever:** emptying `score_quarantine`
(426,664 rows). The software now caps what it reads from that table at 20,000 rows per backup,
so it can no longer own the bill — but the rows are still there.

## 7. Verification

New suites this round:

```
t161-clear-unwanted-batched        28 passed, 0 failed
t162-recovered-marks-stay          19 passed, 0 failed
t163-the-list-of-columns-written-once  22 passed, 0 failed
t164-the-audit-that-says-something 11 passed, 0 failed
t165-the-bill-on-a-free-plan       16 passed, 0 failed
```

Re-run unchanged, to prove the round did not break what round 108 fixed:

```
t142-durable-repairs   29/0   t158-every-repair-twice   15/0   t159   8/0
t160-bill-and-blank-cell 19/0  t116-subject-mapping     40/0   t157  24/0
t118-repair-that-sticks 28/0   t154-reports-that-speak  25/0   t144 every button: 24 pressed, 0 silent
```

Two suites needed a **fixture** change, not a code change, and both are honest:

* `t118`'s fake `insert()` took one row — it now takes an array, because the repair writes the
  recycle bin in batches of a hundred (which is a plain array insert to PostgREST);
* `t154` asserted the exact text of the heartbeat line, which gained a bookkeeping call. It now
  asserts the property (repaint every 2000 ms) rather than the sentence.

Full gate: **204 suites, 0 failures** (`/var/tmp/gate20.log`).

## 8. What is still open (stated plainly)

1. **Bulk Push CBT scores / attendance: a true one-click *diagnose* roll-up.** Every refusal is
   named and every named error routes to a repair (`t154` asserts five distinct repairs), but the
   roll-up that puts *one* button beside *each* row's error is still generic for CBT.
2. **`attendance` is still read with `select('*')`** on the attendance-push path. The columns it
   needs are decided by the scoring engine, and guessing them would risk a wrong score — so it was
   left alone rather than narrowed blind. This is the largest single `select('*')` left in a hot
   path.
3. **The remaining ~100 `select('*')` sites** in `crud.js` (21), `report-engine.js` (11),
   `enterprise.js` (10) and others. They are page reads, not repair loops: each one needs its
   columns read out of the code that consumes the row, one file at a time.
4. **Emptying the recycle bin** remains a decision for the school (see §6).

## 9. Artefacts (regenerated this cut — the door on :8787 serves these bytes)

| File | Files | Bytes | md5 |
|---|---|---|---|
| `schoolconnect-v13.0.zip` | 803 | 8,960,181 | `fa4f154cdc61fcddf7a34fa933d7d5a9` |
| `gosaportal-v13.0.zip` | 801 | 8,962,516 | `441cfe292c1156cfebfd39df7564375a` |
| `schoolconnectdemo-v13.0.zip` | 801 | 8,962,851 | `55e20c60ef1981479bb63c08a393b243` |
| `UPGRADE-schoolconnect-v13.5-patch.zip` | 294 | 4,402,086 | `a86b462b275a424a06e017ca18fa777d` |
| `UPGRADE-gosaportal-v13.5-patch.zip` | 299 | 4,500,466 | `068fe0cafffc0d2003bb36a7f38b6b0f` |
| `UPGRADE-schoolconnectdemo-v13.5-patch.zip` | 299 | 4,500,836 | `f180557f1cc0e18c933ae7dde0d98bfc` |

Service worker `v13.0-20261108-10` → **`v13.0-20261108-11`** in all three deployments. **No
patch carries `assets/js/config.js`** — checked inside all three archives, zero entries. The
copy of this report inside the ZIP was cut one build earlier than the build that contains it (an
archive cannot state its own hash): **`CHECKSUMS.md` is authoritative** for the six rows above.
