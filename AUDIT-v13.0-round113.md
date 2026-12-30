# Round 113 — “I cannot see the six ZIPs”: the delivery was on a door the school could not see

**Version:** V16.4 · **Round:** 113 · **Date:** 8 November 2026
**Plan:** Free tier stays. No SQL changed.

---

## 1. The report

> “i cannot still see all the six downloadable zipped files for all the repos in the workspace or here.
> fix that bug”

It was a bug, and it was introduced by the round that fixed the *other* complaint.

Round 110's report was “the workspace keeps saying updating … so that we are able to download relevant
files”. The measured cause was weight: the pane uploads the whole tree **before** it enables its download
buttons, and 22 MB of archives parked in that tree was 22 MB of dead time. Round 110 moved them to
`.cache/builds` and served them from a download door on port 8787. The stall went away.

What also went away was **the visibility of the deliverables**. They were no longer in the workspace at
all — not in the file pane, not in the file viewer, not in any copy of the workspace a school might take
away. A door on a live preview is a different place from “the files are here”. Round 112 then made the
tree smaller still and *celebrated* the absence: its own gate assertion said **“no build ZIP sits in the
tree the pane uploads”**. The test was enforcing the bug.

## 2. Why both constraints can be satisfied at once

They were never actually in conflict — the mistake was a **single-number budget** (“the tree must be
under 20 MB”) applied to a tree that has two kinds of content:

| content | belongs in the tree? | why |
|---|---|---|
| the six deliverables | **yes** | they are the reason the school opens the workspace. Round 110's 22 MB was not the problem; **22 MB on top of 27 MB of build output** was |
| pages, modules, schema, tooling, documents | yes | small, and they are the product's source |
| the packed source (`repo.tar.xz`), browser libs (`sysroot.tar.xz`), npm store, brand mirrors, attached screenshots | **no** | derived or conversational; 5.1 + 2.3 + 74 + 50 + 6.6 MB |

So round 113 splits the budget in two and keeps the six where a person can see them.

## 3. What changed

| # | Change | Where |
|---|---|---|
| 1 | **`work/shelf.py` rewritten**: it no longer *moves* the six off the root. It **copies** each to `.cache/builds/`, compares md5 in both directions, and **restores** a root copy from the shelf if one is missing. A mismatch aborts rather than leaving a half-delivery | `work/shelf.py` |
| 2 | **The six are in the workspace root** — `schoolconnect`, `gosaportal`, `schoolconnectdemo` builds and the three `UPGRADE-…-patch.zip` files | `/home/user/*.zip` |
| 3 | **Two-number budget**: everything **except** the six must be **< 12 MB**; the whole tree **< 60 MB** (stuck ≥ 80). `tidy.py` prints both numbers and names the six | `work/tidy.py` |
| 4 | **`t123` reversed in writing** (49 assertions): "no build ZIP in the tree" and "no patch in the tree" are now "**all six are in the root**, each is a real archive, and each is **byte-identical to the copy the door serves**" | `t123` |
| 5 | **Docs say where the files are**, not why they are missing — `START-HERE.md`, `DOWNLOAD-NOW.md`, `CHECKSUMS.md`, `DOWNLOADS.md` | repo + workspace root |
| 6 | The door's page lists the same six, with `/md5` computed from the bytes it actually serves | `work/download-server.py` |

The door remains, and remains useful: it answers **while the pane is still uploading**, it supports
resume for a phone that drops the line, and its `/md5` is computed from disk. The root copies are what
the pane, the viewer and any offline copy of the workspace show.

## 4. The numbers

| | |
|---|---|
| six deliverables, in the root **and** on the shelf | 3 × ≈9.04 MB builds + 3 × ≈4.5 MB patches = **38.7 MB** |
| everything else in the tree | **9.9 MB · 119 files** |
| whole tree the pane uploads | **48.6 MB** (budget 60; stuck 80) |
| disk under `/home/user` | 94 MB (budget 120) |

The one-number budget could not express this; the two-number budget can, and `t123` enforces both.

## 5. Verification

* `t123` — **49 passed, 0 failed**: tree core 9.9 MB, whole tree 48.6 MB, six present and real, six
  byte-identical to the door's copies, patches present, source/sysroot archives under budget, no images
  in `uploads/`, door HEAD/GET/range/404/checksums, forced rebuild reproduces identical bytes, and
  `START-HERE.md` says "workspace root" and "six".
* `t169` — 114/0 (the egress budget and the optional API meter).
* `audit-v5` 513/0; every-page 133 pages / 16,273 links / 0 missing; template drift 0.
* Full gate — **209 suites, ALL SUITES PASS, exit 0**.
* `work/shelf.py` — “6 of 6 present in the workspace root and on the shelf — both byte-identical.”

## 6. What I would tell the next round

A delivery is not delivered until it is **where the person is looking**. The door solved a stall; it did
not solve delivery. When a fix trades one half of a user's need for the other, the trade must be written
down where the next round will read it — which is exactly why the old assertion in `t123` is documented as
*reversed* rather than deleted, and why the budget is two numbers with the six named in both.
