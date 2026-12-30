# CHECKSUMS — round 113 (V16.4 · the six deliverables are in the workspace root, and on the door)

**The report:** *“i cannot still see all the six downloadable zipped files for all the repos in the
workspace or here.”* Round 110 had moved them onto the download door to stop the pane stalling — and made
them invisible. **All six are in the workspace root now**, with an identical copy on the shelf and a
`t123` assertion that the two never diverge.

| # | Round 113 | Where |
|---|---|---|
| 1 | the six ZIPs are **in the root** (visible in the pane/viewer) and the shelf copy is **byte-compared** | `work/shelf.py`, `/home/user/*.zip` |
| 2 | the budget is **two numbers**: everything except the six **< 12 MB**, the whole tree **< 60 MB** | `work/tidy.py` |
| 3 | the old assertions ("no ZIP in the tree") are **reversed in writing** — all six present, real, and identical to the door's copies | `t123` (49) |
| 4 | the docs say where the files **are**, not why they are missing | `START-HERE.md`, `DOWNLOAD-NOW.md` |

Full story: `AUDIT-v13.0-round113.md`. The 402 analysis: `AUDIT-v13.0-round111.md`. One-page recovery:
`SERVICE-RESTRICTED-NOW.md`.

## The six files



## The six files

| File | Files | Bytes · md5 |
|---|---|---|
| `schoolconnect-v13.0.zip` | 815 | **printed by the door** (`/md5`) |
| `gosaportal-v13.0.zip` | 811 | **printed by the door** (`/md5`) |
| `schoolconnectdemo-v13.0.zip` | 811 | **printed by the door** (`/md5`) |
| `UPGRADE-schoolconnect-v13.5-patch.zip` | 293 | **printed by the door** (`/md5`) |
| `UPGRADE-gosaportal-v13.5-patch.zip` | 299 | **printed by the door** (`/md5`) |
| `UPGRADE-schoolconnectdemo-v13.5-patch.zip` | 299 | **printed by the door** (`/md5`) |

Why not the numbers here? Because this file travels **inside** the archive it would be describing:
writing a ZIP's md5 into a document in that ZIP changes the md5 it just wrote down, so every honest
attempt is one cut out of date. The door computes `/md5` from the bytes on disk (`work/shelf.py`
byte-checks them on the way), and the workspace's `DOWNLOAD-NOW.md` — which is *not* inside any
archive — carries the final figures and matches `/md5` exactly.

An archive cannot contain its own final hash, so these are the numbers of the cut *before* this file
changed in it: **the door's `/md5` is the authority**, and it is computed from the bytes on disk.

Verify with `md5sum <file>` (`certutil -hashfile <file> MD5` on Windows), or read `/md5` on the
download door, which computes them from the bytes on disk. **No patch carries
`assets/js/config.js`** — checked inside all three archives, zero entries.

## The database, the cache, the versions

| What | Value |
|---|---|
| `database/complete-schema.sql` | **994,022 B** · md5 `9559cd83671fb7698c28f6208f985145` · identical in all three ZIPs |
| paste cap | 1,000,000 B — **5,978 bytes of headroom** (four dead function bodies reclaimed, object-identical) |
| new server function | `sc_prune_quarantine(p_days, p_newest, p_dry, p_max)` — dry run by default, `service_role` only |
| service worker | `sc-builder-v13.0-20261108-12` / `sc-client-v13.0-20261108-12` |
| gate | **208 suites, 0 failures** (`/var/tmp/gate26.log`, exit 0) |

The copy of this file inside each ZIP was cut one build earlier than the build that contains it —
an archive cannot state its own hash — so **the numbers in this workspace copy are the ones to
check a download against**. The md5 of the schema and of the service worker cache are the same in
the archive and here.

## What changed in the software this round

* `assets/js/report-engine.js` — `auditBulkCBT` gained a sixth column ("One click") that gives
  every row its own repair; new `fixCBTExamRow(id, kind)` with `kind` ∈ `heading | column |
  results | prep`; ten bulk reads narrowed to the columns their consumers actually read.
* `assets/js/result-processing.js` — the attendance register is read by name in three shapes and
  the shape that worked is remembered (`_registerShape`).
* `report-cards.html` — `emptyQuarantine(keepDays, keepNewest)`, `binPreview()`, `_binFloors`,
  `_binCount`: counts, deletes by filter, bounded slices, and a 🧹 button in the bin modal footer.
* `database/complete-schema.sql` — `sc_prune_quarantine`, written small enough to fit the paste cap.
* `tools/audit-select-star.py` (new) — the egress ledger the gate now enforces.
* `tools/verification/t166-the-register-by-name.mjs`, `t167-the-bin-and-the-row.mjs` (new).
* `tools/verification/t123-workspace-weight-and-door.mjs` — it no longer deletes the mirrors and
  page templates when it is running *inside* the gate (that was making four later suites fail on
  files that had existed a minute earlier).
* `assets/js/crud.js`, `enterprise.js`, `assignment-cbt.js`, `bulk-assignment-push.js`,
  `fetch-all.js`, `result-readiness.js`, `subject-conformance.js`, `app.js`, `ics-export.js`,
  `school-readiness.js`, `voting.js`, `archive-hub.js`, `term-context.js` — narrowed reads.

## Carried over from round 110 (still true)

## Not done, stated plainly

1. **Eight bulk `select('*')` sites remain** — six in `v57-enhancements.js`, one in `domains.js`,
   one in `result-processing.js` (the register's floor). Each has its reason printed by
   `python3 tools/audit-select-star.py --explain`; the ceiling is 8 and may only fall.
2. **The schema has 5,978 bytes of headroom** — recovered this round by deleting four superseded
   function bodies (proven object-identical), not by shrinking documentation. It is headroom, not
   a solution.
3. **The recycle bin's retention is still the school's decision.** The software makes the decision
   cheap (30 days / 500 newest by default, dry run first) and does not take it for them.
