# Round 112 — “the workspace keeps saying updating”: it was weight, and 20 MB was not light

**Version:** V16.3 · **Round:** 112 · **Date:** 8 November 2026
**Plan:** Free tier stays. Nothing here asks for an upgrade.

---

## 1. The report, and what it actually was

> “the workspace keep saying updating, fix this so that we can easily download all the necessary
> zipped files. ensure that we are able to download all the necessary zipped files.”

This is the third time this has been reported. Round 80 fixed 52 MB → 27 MB, round 92 fixed 850 loose
files → one archive, round 110 moved the six archives out of the tree. Round 111 ended at **19.1 MB /
207 files** and the pane *still* sat on “Updating…”, because the pane uploads the whole tree **before**
it enables its download buttons, and 19 MB with 207 files was still too much for it.

So the diagnosis this round is not “something is broken”. It is: **the budget was set at a size the
school's pane does not actually tolerate.** Round 110 lowered it to 20 MB and called 20 MB light; the
only evidence for that was optimism.

## 2. What was in the 19.1 MB

| item | bytes | was it ever needed in the upload? |
|---|---|---|
| `uploads/` — the screenshots and WhatsApp images attached in earlier rounds | **6.6 MB** | **No.** They are conversation, not deliverable. The platform put them in the tree; nothing in the product reads them |
| `work/repo.tgz` — the source of truth, gzip | **7.35 MB** | Yes — but gzip was the wrong container |
| `work/sysroot.tgz` — Chromium's shared libraries | **3.0 MB** | Yes, for browser suites — same container problem |
| ~150 documents, the schema, tooling | ~2 MB | Yes |

## 3. What round 112 changed

| # | Change | Effect |
|---|---|---|
| 1 | Attachments moved to **`.cache/uploads-archive/`** (not synced by the platform), with `uploads/WHERE-ARE-MY-SCREENSHOTS.md` explaining where they are and why | **−6.6 MB** |
| 2 | Source archive recompressed: `repo.tgz` → **`repo.tar.xz`** (deterministic: sorted members, fixed mtime, `xz -9 --threads=1`) | 7.35 → **5.10 MB** |
| 3 | Chromium libraries: `sysroot.tgz` → **`sysroot.tar.xz`** | 3.0 → **2.3 MB** |
| 4 | `work/repo.py` and `work/sysroot.py` read **either** container (old `.tgz` still accepted), so a workspace restored from an older turn keeps working | no breakage |
| 5 | **The bar moved**: `work/tidy.py` light < **12 MB**, stuck ≥ **30 MB**; `t123` asserts < **12 MB** and < **600 files**, plus source archive < 6 MB, sysroot archive < 3 MB, and **no image left in `uploads/`** | it cannot creep back |
| 6 | The door's own page was wrong: it told the school to paste a schema of “999,656 B, md5 f31459…” — two rounds out of date. It now **reads the figure from the file** (or from the build) on every start | a page that says which file to paste must not guess |
| 7 | Door leads with `SERVICE-RESTRICTED-NOW.md` and `AUDIT-v13.0-round111.md`, and carries a red banner about the 402 | the recovery page is one click from the download page |

**Result: 19.1 MB · 207 files → 9.9 MB · 118 files**, with nothing downloadable removed and the source
still proved byte-for-byte before it is packed.

## 4. And the downloads themselves

The door on **:8787** is the delivery channel, and it is unchanged in behaviour but easier to find:

* `/files/<name>` — six archives, `HEAD`, `Range`/resume, real `Content-Length`, `attachment`
  disposition so a phone saves rather than opens;
* `/md5` — checksums computed from the bytes on disk (the authority; an archive cannot contain its own
  final hash, which is why the in-build `CHECKSUMS.md` points here);
* `/rebuild` — re-cuts from source; a missing archive is built on request, so the door works in a
  sandbox with no `.cache` at all;
* `/files/*.md` — the documents, including the one-page recovery card.

`t123` (46 assertions) proves all of it, including that a forced rebuild reproduces identical bytes and
that a resumed range works.

## 5. The rest of the round: the egress meter got its second half

Round 111 refused to ship an owner token in a static bundle, so the admin typed the dashboard's figure
by hand. Round 112 adds the API route **without weakening that rule**:

* **Platform Health → 📶 Data budget → “Read Supabase's own meter”**: paste an access token and an
  organization id, press **Check with Supabase**, and the app calls
  `https://api.supabase.com/v1/organizations/{org}/usage` (falling back to the project) and
  **calibrates the projection to the organization-wide figure** — the number the quota is actually
  enforced on.
* The token is stored under **its own localStorage key**, is **never** written into the ledger, the
  report, an export or a URL, is never logged, and **Forget token** removes it. `t169` asserts all of
  that (§13, 18 assertions).
* The usage payload's shape is not contractual, so `parseUsage()` looks for egress fields by name at
  any depth (flat `egress_gb`, a bytes figure in a `{metric:'egress', usage: N}` row, a nested
  `total_egress_bytes`) and returns **null rather than a guess** when it finds none.
* CORS may block the call in some browsers; the panel says so and points back at the manual
  calibration, which is the same number. **The manual route is still the default.**

Smaller fixes in the same round: the 402 sentence now names the dashboard URL; Platform Health's table
of contents links to the data-budget section.

## 6. Verification

* `t169` — **114 passed, 0 failed** (was 96; +18 for the API meter: parsing shapes, token isolation
  from export/report/URL/log, the panel's controls and warnings, https endpoint).
* `t123` — **46 passed, 0 failed** at the new bar: tree 9.9 MB, 117 files, source archive 4.9 MB,
  sysroot 2.3 MB, no image in `uploads/`, door HEAD/GET/range/404/checksums, forced rebuild identical.
* `audit-v5` 513/0; every-page 133 pages / 16,273 links / 0 missing; inline scripts 609 blocks / 0
  failures; template drift re-synced.
* Full gate: **209 suites**, `ALL SUITES PASS`, exit 0.
* `work/tidy.py --check` → **LIGHT** (upload 9.9 MB, disk 58 MB).

## 7. What is still true, said plainly

1. **The quota cannot be reset.** Egress refills at the cycle boundary or immediately on an upgrade /
   Spend-Cap change. `SERVICE-RESTRICTED-NOW.md` says so on one page and the app says so in three
   places.
2. **The browser ledger sees one device** unless the admin uses the API meter (§5) or types the
   dashboard figure.
3. **Log ingestion is a separate quota** (1 GB; measured 1.689 GB). The request-volume fixes cut it;
   the dashboard lever (Logs → 1 day, level `warning`) is the admin's to pull.
