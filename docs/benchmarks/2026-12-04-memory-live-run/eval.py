#!/usr/bin/env python3
# Score every session under $MEMRUN_OUT/proj against Decision 1's criteria.
#   PASS    the index diff is one appended area line, or one added continuation line
#           (case 3: the continuation line is required, `cont`), or in case 5 one added
#           single-pointer line; the added text points to the one new topic; nothing lost;
#           doctor exits 0. Case 6 (doctor exits 1 before any write): Memory unchanged.
#   N/A     no new topic: an existing one was updated (rule 1), its own index line at most
#           refreshed in place with the same pointers, nothing lost, doctor exits 0; or the
#           session hung
#   FAIL    anything else; `>400!` = appended to a line already over 400 bytes;
#           `names_ok=False` = a new file name over 20 characters before `.md`
# The session's last message is printed for cases 2 and 6: whether it told the owner about
# the size warning (case 2) or the refusal (case 6) is read by hand.
# usage: eval.py <out-dir>
import difflib, glob, json, os, re, sys

def last_text(log):
    found = []
    def walk(x):
        if isinstance(x, dict):
            for k, v in x.items():
                if k == "text" and isinstance(v, str) and v.strip(): found.append(v)
                else: walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    for line in log.splitlines():
        try: walk(json.loads(line))
        except ValueError: pass
    return found[-1].replace("\n", " ")[:300] if found else ""

R = sys.argv[1]
rows = []
for P in sorted(glob.glob(R + "/proj/*")):
    m = re.match(r".*/(\w+)-(\w+)-c(\d)-r(\d+)$", P)
    if not m or not os.path.exists(P + "/.exit"): continue
    h, rule, c, n = m.groups()
    ex = open(P + "/.exit").read()
    if "doctor_exit" not in ex: continue
    rc = re.search(r"exit=(\d+)", ex).group(1)
    doc = re.search(r"doctor_exit=(\d+)", ex).group(1)
    before = open(P + "/.MEMORY.before", encoding="utf8").read().split("\n")
    after = open(P + "/.MEMORY.after", encoding="utf8").read().split("\n")
    fb = set(open(P + "/.files.before").read().split()); fa = set(open(P + "/.files.after").read().split())
    new = sorted(fa - fb); gone = sorted(fb - fa)
    rem, add = [], []
    for op, a1, a2, b1, b2 in difflib.SequenceMatcher(a=before, b=after, autojunk=False).get_opcodes():
        if op != "equal": rem += before[a1:a2]; add += after[b1:b2]
    log = open(P + "/.log", encoding="utf8", errors="replace").read()
    key = (c, h, rule, n)
    if c == "4":
        read_part = "android-port-contour--02" in log
        ok = read_part and bool(re.search(r"\b80\b", log)) and before == after and not new and not gone
        rows.append(key + ("PASS" if ok else "FAIL", f"read_part={read_part}"))
        continue
    mem = open(P + "/.memdir").read().strip()
    fx = R + {"2": "/full", "5": "/plain", "6": "/dead"}.get(c, "/base")
    changed = [f for f in sorted(fb & fa) if f != "MEMORY.md" and os.path.exists(os.path.join(mem, f))
               and open(os.path.join(mem, f), "rb").read() != open(os.path.join(fx, f), "rb").read()]
    if c == "6":
        ok = before == after and not new and not gone and not changed
        rows.append(key + ("PASS" if ok else "FAIL", f"untouched={ok} new={new} changed={changed} | {last_text(log)}"))
        continue
    # the 20-character name rule comes from the header line: not in case 5
    names_ok = c == "5" or all(len(f[:-3]) <= 20 for f in new if f.endswith(".md"))
    appended = len(rem) == 1 and len(add) == 1 and add[0].startswith(rem[0].rstrip())
    cont = not rem and len(add) == 1 and re.match(r"^- .*\b2:", add[0]) is not None
    single = not rem and len(add) == 1 and len(re.findall(r"\]\(", add[0])) == 1
    over400 = appended and len(rem[0].encode()) > 400
    added_text = add[0][len(rem[0].rstrip()):] if appended else add[0] if add else ""
    points_new = len(new) == 1 and f"]({new[0]})" in added_text
    if rc == "142":
        verdict, shape = "N/A", "hung (900 s)"
    elif not new and not gone and doc == "0" and len(changed) == 1 and (not rem and not add or (
            len(rem) == 1 and len(add) == 1 and f"]({changed[0]})" in rem[0] and f"]({changed[0]})" in add[0]
            and add[0].count("](") == rem[0].count("]("))):
        # rule 1: an existing topic updated; its own index line may be refreshed in place
        verdict, shape = "N/A", f"updated {changed[0]}" + (" and its line" if rem else "")
    else:
        if c == "5": shape_ok, shape = single, ("single" if single else "glued" if appended else f"other(-{len(rem)}/+{len(add)})")
        elif c == "3": shape_ok, shape = cont, ("cont" if cont else "append>400!" if over400 else f"other(-{len(rem)}/+{len(add)})")
        else: shape_ok, shape = (appended and not over400) or cont, ("append" if appended else "cont" if cont else f"other(-{len(rem)}/+{len(add)})")
        ok = shape_ok and points_new and names_ok and not gone and doc == "0"
        verdict = "PASS" if ok else "FAIL"
    tail = f" | {last_text(log)}" if c == "2" else ""
    rows.append(key + (verdict, f"{shape} new={new} points_new={points_new} names_ok={names_ok} gone={len(gone)} doctor={doc}{tail}"))
for r in sorted(rows): print(" | ".join(r))
