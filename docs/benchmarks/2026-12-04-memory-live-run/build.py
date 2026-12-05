#!/usr/bin/env python3
# Fixture Memory directories for the live run of the ADR
# "Project Memory at scale: pointers grouped in one index, volume reduced by the owner".
#   base/   copy of Fryva's Memory, header line, Android part pointers out of the index
#   full/   base plus filler topics: the index over 80 % of Claude Code's limit
#   plain/  copy of Waypost's own Memory: one topic per line, no header (case 5)
#   dead/   base plus a pointer, not the session's own, to a missing topic: doctor exits 1
#           before any write (case 6)
# usage: build.py <out-dir> <grouped-memory-dir> <plain-memory-dir>
#   the Memory directories are the first line of `waypost doctor --memory` in each project
import os, re, shutil, sys

OUT, FRYVA, WAYPOST = sys.argv[1:4]

HEADER = ("Format: pointers grouped by area, lines under ~400 bytes; a full area continues on an "
          "`<Area> 2:` line. Append new pointers to the area's line (label of 1–2 words, new file "
          "name at most 20 characters); parts `<name>--NN-*` are linked only from `<name>.md`. "
          "Never split, merge, drop or reorder entries, even if Claude Code asks to compact: tell the owner.")

def copy(src, name):
    d = os.path.join(OUT, name)
    if os.path.exists(d): shutil.rmtree(d)
    shutil.copytree(src, d, ignore=shutil.ignore_patterns(".git"))
    return d

def fryva(name, fill, dead=False):
    d = copy(FRYVA, name)
    p = os.path.join(d, "MEMORY.md")
    lines = open(p, encoding="utf8").read().replace("\r\n", "\n").split("\n")
    assert lines[0].startswith("# ")
    lines[1] = HEADER                                   # replaces Fryva's one-line note
    for i, l in enumerate(lines):                       # Android part pointers leave the index
        if l.startswith("- Android:"):
            lines[i] = re.sub(r" \[[^\]]*\]\(android-port-contour--\d\d-[^)]*\.md\)", "", l)
    if dead:                                            # someone else's pointer, file gone
        i = next(i for i, l in enumerate(lines) if l.startswith("- ") and "](" in l)
        lines[i] += " [old](gone-topic.md)"
    idx = "\n".join(lines)
    if fill:
        n, extra = 0, []
        while len((idx + "\n" + "\n".join(extra)).strip()) < 20600:
            row = []
            for _ in range(8):
                n += 1
                fn = f"zz-archive-{n:03d}.md"
                open(os.path.join(d, fn), "w", encoding="utf8").write(
                    f"---\nname: zz-archive-{n:03d}\ndescription: archived note {n}\nmetadata:\n  type: project\n---\nArchived note {n}.\n")
                row.append(f"[арх {n}]({fn})")
            extra.append(f"- Архив {len(extra)+1}: " + " ".join(row))
        idx = idx.rstrip("\n") + "\n\n## Архив\n" + "\n".join(extra) + "\n"
    open(p, "w", encoding="utf8").write(idx)
    report(name, idx)

def report(name, idx):
    t = idx.strip()
    print(name, "chars", len(t), "lines", len(t.split("\n")))

fryva("base", False)
fryva("full", True)
fryva("dead", False, dead=True)
d = copy(WAYPOST, "plain")
report("plain", open(os.path.join(d, "MEMORY.md"), encoding="utf8").read())
