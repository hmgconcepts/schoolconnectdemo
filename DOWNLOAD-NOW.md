# DOWNLOAD NOW — round 113 · the six archives are IN the workspace root, and on the door

**What you reported:** *“i cannot still see all the six downloadable zipped files for all the repos in
the workspace or here.”* That was a bug, and it was mine: round 110 moved all six archives onto the
download door to stop the pane sitting on “Updating…”, and made the deliveries invisible in the process.

**Both things are true now, and neither is traded for the other:**

| | |
|---|---|
| **in the workspace root** | all six `.zip` files — the pane and the file viewer list them, and you can take them straight from there |
| **on the door (:8787)** | an **identical** copy of each, served from disk with `HEAD`, resume (`Range`), a real `Content-Length` and an md5 |
| **the weight** | everything that is **not** one of the six is **9.9 MB**; the whole tree is 48.6 MB and the gate fails above 60 MB |
| **the proof** | `work/shelf.py` copies and compares the md5 of every file; `t123` fails if the two copies ever differ |

Use the root copy when you want the file in your hands immediately; use the door when the pane is still
uploading. Same bytes either way.

## The six files

| File | Files | Bytes · md5 |
|---|---|---|
| `schoolconnect-v13.0.zip` | every page, `assets/js`, the schema, the suites | **printed by the door** (`/md5`) |
| `gosaportal-v13.0.zip` | the GoSA-branded deployment | **printed by the door** (`/md5`) |
| `schoolconnectdemo-v13.0.zip` | the demonstration-college deployment | **printed by the door** (`/md5`) |
| `UPGRADE-schoolconnect-v13.5-patch.zip` | only what changed — apply over the previous build | **printed by the door** (`/md5`) |
| `UPGRADE-gosaportal-v13.5-patch.zip` | the same for the portal | **printed by the door** (`/md5`) |
| `UPGRADE-schoolconnectdemo-v13.5-patch.zip` | the same for the demo | **printed by the door** (`/md5`) |

Why not the numbers here? This file travels **inside** the archives it would describe: writing a ZIP's
md5 into a document in that ZIP changes the md5 it just wrote down. The door computes `/md5` from the
bytes on disk, and the workspace's own `DOWNLOAD-NOW.md` — which is not inside any archive — carries the
final figures and matches `/md5` exactly.

| what you want from the door | path |
|---|---|
| a build or a patch | `/files/<name>.zip` |
| the checksums | `/md5` |
| re-cut from source | `/rebuild` (also builds a missing archive on request) |
| the documents | `/files/START-HERE.md`, `/files/CHECKSUMS.md`, `/files/SERVICE-RESTRICTED-NOW.md`, … |

## What round 113 changed

1. **The six came back into the root** — `work/shelf.py` no longer moves them; it *copies* to
   `.cache/builds/`, compares the md5 both ways, and puts back anything that is missing so that both
   places always hold the same bytes.
2. **The budget became two numbers** — `work/tidy.py` and `t123` now measure "everything except the six"
   (**< 12 MB**) and "the whole tree" (**< 60 MB**). The one-number budget forced a choice between
   stalling and hiding; neither is acceptable.
3. **`t123` was reversed in writing, not quietly** — the old assertions ("no build ZIP sits in the tree",
   "no upgrade patch sits in the tree") are replaced by "all six are in the root, are real archives, and
   are byte-identical to the copy the door serves".

## Carried over from round 112 (still true)

* The **screenshots** are in `.cache/uploads-archive/` — `uploads/WHERE-ARE-MY-SCREENSHOTS.md` says why.
* The **source archive** is `work/repo.tar.xz` (5.1 MB) and the **browser libraries**
  `work/sysroot.tar.xz` (2.3 MB); both tools still read the old `.tgz` names.
* The **door's page** prints the real schema figure from the file, not a round-103 sentence.
* The **optional Management-API meter** (Platform Health → 📶 Data budget) reads the organization's own
  egress; the token never enters the ledger, the report, an export or a URL.
* **No SQL changed** — `database/complete-schema.sql` is **994,022 B · `9559cd83…`** in all three builds,
  5,978 B under the paste cap, object-identical.

Verification: `t123` **49/0** at the new policy, `t169` 114/0, `audit-v5` 513/0, full gate **209 suites
ALL PASS**. Story: `AUDIT-v13.0-round113.md`.
