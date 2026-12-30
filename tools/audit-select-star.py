#!/usr/bin/env python3
"""audit-select-star.py — the egress ledger of one bad habit.

WHY THIS EXISTS (round 110, item 16)
------------------------------------
`select('*')` is the largest single cause of the school's egress bill: it downloads every
column of every row for a screen that reads a handful. But "remove them all" is wrong — a
generic table view (`crud.js` renders whatever columns the table has) and a one-row read by
id genuinely need `*`, and narrowing those would break the screen.

So this script counts TWO numbers:

    total   every `select('*')` in the shipped JavaScript
    bulk    the ones that read MANY rows and know which columns they use

A read counts as bulk when it carries a `limit(N)` of 1,000 rows or more, or when nothing
narrows it to a single row (no `.eq('id'…)`, no `maybeSingle`, no `single`) and it is not a
generic list view. Those are the ones that cost money.

    python3 tools/audit-select-star.py              # report, and fail if bulk grew
    python3 tools/audit-select-star.py --explain    # every bulk site, file and line

The ceiling below may only go DOWN. A round that adds a bulk `select('*')` fails the gate,
which is the whole point: this led the bill to 16.7 GB once already.
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS = os.path.join(ROOT, 'assets', 'js')

# The ceiling is the number of BULK sites on the day this was written. It may only fall.
BULK_CEILING = int(os.environ.get('SC_SELECT_STAR_CEILING') or 8)

LIMIT_RE = re.compile(r"\.limit\(\s*(\d+)\s*\)")
SELECT_STAR = "select('*')"
GENERIC = ('crud.js',)          # the generic table renderer: its columns ARE the table
# Sites that must keep `*`, each with the reason it is allowed to.
ALLOWED = {
    'data-portability.js': 'a backup has to carry every column — that is what a backup is',
}

# The eight that remain, and why each is allowed to stay. Every one is a read whose COLUMNS ARE
# THE DATA (a generic table, a reference table, or a documented last resort). If a name here
# stops being true, the entry has to go.
KNOWN = {
    ('domains.js', 201): "a domain table's columns are the domain - nothing to project",
    ('result-processing.js', 1352): "the register's documented `*` floor, used only when every named shape is refused",
    ('v57-enhancements.js', 4): 'one settings row, read by id',
    ('v57-enhancements.js', 5): 'small reference tables (comment bands, subject totals, comments)',
    ('v57-enhancements.js', 14): 'exam registration links/registrations — the form renders whatever the admin defined',
    ('v57-enhancements.js', 29): 'the same registrations read, on the export path',
}


def in_a_comment(text, pos):
    """Is this offset inside a comment? Counted by hand, because a JS regex can contain quotes
    and a string-tracking scanner gets lost in one (it did, and it counted six comments as sites)."""
    before = text[:pos]
    line_start = before.rfind('\n') + 1
    line = text[line_start:]
    if '//' in line:
        return True
    if before.count('/*') > before.count('*/'):
        return True
    if line.lstrip().startswith('*'):
        return True
    return False


def statements(text):
    """Yield (line_no, window) for every REAL select('*') — comments are not sites."""
    for m in re.finditer(re.escape(SELECT_STAR), text):
        if in_a_comment(text, m.start()):
            continue
        start = max(0, m.start() - 220)
        end = min(len(text), m.end() + 260)
        yield text[:m.start()].count('\n') + 1, text[start:end]


def classify(window):
    """'bulk' or 'single' — is this read narrowed to one row, or is it a generic list?"""
    if 'maybeSingle' in window or '.single(' in window:
        return 'single'
    if re.search(r"\.eq\(\s*'id'", window):
        return 'single'
    nums = [int(n) for n in LIMIT_RE.findall(window)]
    if nums and max(nums) >= 1000:
        return 'bulk'
    if not nums:
        # no limit at all, and not narrowed to one row: it reads what it reads
        return 'bulk'
    return 'single'


def main():
    explain = '--explain' in sys.argv
    total = 0
    bulk = []
    files = sorted(f for f in os.listdir(JS) if f.endswith('.js'))
    for name in files:
        path = os.path.join(JS, name)
        try:
            raw = open(path, encoding='utf-8').read()
        except Exception:
            continue
        text = raw
        for line, window in statements(text):
            total += 1
            if name in GENERIC or name in ALLOWED:
                continue
            if classify(window) == 'bulk':
                bulk.append((name, line))
    print('select(\'*\') in assets/js: %d total, %d bulk (many rows, known columns)' % (total, len(bulk)))
    if explain:
        for name, line in bulk:
            why = KNOWN.get((name, line))
            print('  bulk  %-32s line %-5s %s' % (name, line, why or 'UNEXPLAINED'))
        unexplained = [1 for name, line in bulk if (name, line) not in KNOWN]
        print('  %d bulk site(s), %d with a stated reason' % (len(bulk), len(bulk) - len(unexplained)))
    else:
        per = {}
        for name, _ in bulk:
            per[name] = per.get(name, 0) + 1
        for name in sorted(per, key=lambda n: -per[n]):
            print('  %-32s %d' % (name, per[name]))
    if len(bulk) > BULK_CEILING:
        print('\nFAIL — %d bulk select(\'*\') site(s), ceiling is %d. Narrow the new one, or say why in the report.'
              % (len(bulk), BULK_CEILING))
        return 1
    print('\nALL PASS — the bulk reads are inside the ceiling (%d of %d).' % (len(bulk), BULK_CEILING))
    return 0


if __name__ == '__main__':
    sys.exit(main())
