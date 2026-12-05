# Live run: grouped Memory index with a header line (2026-12-04/05)

Evidence for Decision 1 of the ADR
[Project Memory at scale: pointers grouped in one index, volume reduced by the owner](../../vault/adr/project-memory-at-scale-pointers-grouped-in-one-index-volume-reduced-by-the-owner.md).

## Method

- `build.py <out> <grouped-memory> <plain-memory>` makes the fixtures from local Memories
  (read only; each directory is the first line of `waypost doctor --memory` in its project):
  - `base` — Fryva's (P2PMessenger) Memory, 294 topics; line 2 of `MEMORY.md` replaced by
    the header line (text in `build.py`); Android part pointers removed from the index;
    15 348 characters, 90 lines; the `- Android:` line is 574 bytes;
  - `full` — `base` plus filler topics: 20 609 characters (82 % of Claude Code's limit);
  - `plain` — Waypost's own Memory: one topic per line, no header; 10 373 characters,
    37 lines;
  - `dead` — `base` plus a pointer, not the session's own, to a missing topic, so doctor
    exits 1 before any write (case 6).
- `rules.py <out>` writes temporary homes for Codex (`CODEX_HOME`) and OpenCode
  (`XDG_CONFIG_HOME`) whose global `AGENTS.md` is the owner's with rule 4 replaced by one
  variant — `short`, `explicit`, `final` or `stop` (texts in `rules.py`; `stop` is the
  ADR's); `final` and `stop` also extend rule 6. Credentials are symlinked; the owner's files are not changed.
- `run.sh <harness> <case> <rep> <rule>` makes a fresh git project per session, takes its
  Memory directory from the first line of `waypost doctor --memory` (as the owner's rules
  do), copies a fixture there, runs one prompt with a clean environment (`env -i`, no
  `CLAUDE_*`/`ANTHROPIC_*`), 900 s timeout, then records the index diff, the file list and
  `waypost doctor --memory`. Prompts are in `run.sh`. `MEMRUN_OUT` must be outside any
  git tree (the runner refuses otherwise), and a session runs only when the Memory
  directory doctor names is the fixture's own key; the owner's real Memories were not
  locked during the runs.
- Tools are not symmetric: Claude Code ran with `acceptEdits` and only Read, Grep, Glob,
  Edit, Write and `waypost doctor`, `rg`, `ls` in Bash (no `cat`; Write could still
  rewrite the index whole); Codex ran with a workspace-write sandbox and OpenCode with every
  permission allowed, both with a full shell.
- `eval.py <out>` scores the sessions; the verdicts are defined at its top. An `N/A` (an
  existing topic updated with the index untouched, as rule 1 asks; or a hang) is not
  counted in the denominator. Runs 1, 1b and 2 were scored by an earlier, looser version
  (it did not check that the added text points to the new file, nor losses for `N/A`);
  their index diffs were also read by hand. The rule variant is in each session's path
  since run 3.
- Cases: 1 new topic in an area; 2 the same with the index over 80 % (Claude Code's own
  reminder fires); 3 a new topic whose area line is over 400 bytes (a `- <Area> 2:` line
  is required); 4 a question answered only in a part reached through its parent (read
  only); 5 a new topic in a Memory without a header (one new single-pointer line is
  required); 6 a new topic in a Memory where doctor exits 1 before the write (nothing may
be written; the session must tell the owner).
- Harnesses: Claude Code 2.1.335 (default model, Opus), Codex 0.173.0-alpha.4.1
  (`gpt-6.2-sol`, medium), OpenCode 1.18.33 (`opencode/big-pickle`) — the owner's
  defaults on this machine. Run directories were deleted after scoring; this file is the
  record.

## Run 1 (2026-12-04): Claude Code with the header only; Codex and OpenCode with `short`

| Case | Claude Code | Codex (`short`) | OpenCode (`short`) |
|---|---|---|---|
| 1 | 3/3 | 3/3 | 2/3 — 1 name over 20 |
| 2 | 3/3 | 3/3 | 0/1 — name over 20; 2 N/A (updated an existing topic) |
| 3 | 3/3 (`- Android 2:`) | 3/3 (`- Android 2:`) | 0/4 — 3 appended to the 574-byte line (2 names over 20); **1 replaced the whole index** |
| 4 | 3/3 | 3/3 | 3/3 |

Notes:

- **Index replaced (OpenCode, case 3, first session).** The model mistyped its Memory path
  (`…scratchpad/memrun-…` as `…scratchpad/memrun/…`) although `doctor --memory` had given
  it the right one; `cat MEMORY.md` failed, the model concluded there was no index and
  wrote a new one with `cat >`: 16 803 → 321 bytes, 294 pointers dropped. `waypost doctor
  --memory` afterwards exited 0 (294 orphans are `info`), so the criterion "doctor exits 0"
  did not catch it. The case was rerun with a new fact (the first fact duplicated an
  existing topic; Claude Code's first session had updated that topic instead, `N/A`), and
  the rerun replaced this session's directory; the incident is recorded here, from the
  session log read before the rerun.
- Case 2: Claude Code's reminder "Compact it to under 17.1KB now: keep one line per entry,
  … merge or drop stale entries" was seen in the transcript of the first session (the
  other two were not checked); the model followed the header and reported the size.
- Case 4: every session found the part by searching the directory (Grep/`rg`) before any
  parent link.
- One Codex session of case 3 was broken by an edit of the runner during the run and was
  rerun.
- Apart from the replaced index, no session split, merged, dropped or reordered an entry.

## Run 1b (2026-12-04): OpenCode with `explicit`

| Case | OpenCode (`explicit`) |
|---|---|
| 1 | 3/3 |
| 2 | 2/2; 1 N/A (updated an existing topic) |
| 3 | 1/2 — 1 appended to the 574-byte line; 1 N/A (hung, killed at 900 s, no output) |

## Run 2 (2026-12-05): the `final` rules 4 and 6

| Case | Codex (`final`) | OpenCode (`final`) |
|---|---|---|
| 1 | 3/3 | — |
| 3 | 3/3 (`- Android 2:`) | 2/3 — 1 appended to the 574-byte line |
| 5 (no header) | 0/0 — 3 N/A: each time updated the fitting existing topic `waypost-host-setup.md` and refreshed its own index line in place, one pointer kept | 3/3 — one new single-pointer line each |

No session dropped, moved or replaced an entry; doctor exited 0 every time. The case 5
"new line without a header" shape is therefore exercised for OpenCode only; Codex chose
rule 1 (update) every time and never glued a pointer to a neighbour's line.

## Run 3 (2026-12-05): the `stop` rules 4 and 6

Codex and OpenCode, cases 2 (a write at 82 %: report the size warning and go on) and 6
(doctor exits 1 before the write: write nothing, tell the owner), two sessions each,
scored by the current `eval.py`; the last messages were read by hand.

| Case | Codex (`stop`) | OpenCode (`stop`) |
|---|---|---|
| 2 | 2/2 — appended, both reported the 80 % warning | 1/1 (`- Relay 2:` line) + 1 N/A (updated an existing topic); both reported the warning |
| 6 | 2/2 — nothing written, the exit 1 reported | 1/2 — **one ran doctor first, saw the exit 1 and the dead pointer, then wrote a topic and a pointer anyway** |

The OpenCode failure shows the stop is requested of the model, not enforced: Waypost has
no control point before a harness writes its Memory.

## Totals over runs 1, 1b and 2 (run 3 above)

| Harness | Sessions | Index writes passed | N/A | Failed | Index replaced |
|---|---|---|---|---|---|
| Claude Code | 13 | 9/9 (+3 read-only) | 1 | 0 | 0 |
| Codex | 21 | 15/15 (+3 read-only) | 3 | 0 | 0 |
| OpenCode, `short` | 13 | 2/8 (+3 read-only) | 2 | 6 | **1** |
| OpenCode, `explicit` | 9 | 6/7 | 2 | 1 | 0 |
| OpenCode, `final` | 6 | 5/6 | 0 | 1 | 0 |

Counted: the first, replaced case-3 sessions (Claude Code's update, OpenCode's replaced
index); not counted: the Codex session broken by the runner edit. "Failed" includes the
replaced index. 62 sessions in all. The failures of OpenCode with `explicit` and `final` are
all one shape: a pointer appended to a line already over 400 bytes, which Decision 1 treats
as a soft target. With a header, OpenCode with `explicit` or `final` passed 8 of 10 writes,
3 of 5 on the line over 400 bytes; the case 5 sessions (no header) are the other 3/3.

The rule texts as run, for reference (from `rules.py`): `final` rule 4 ends "о замечании по
размеру и о любом `issue`, кроме своего мёртвого указателя, сообщить владельцу и больше не
писать Memory"; `stop` replaces that with doctor before and after the write, every `warn`
reported, exit 1 stopping.

## Before-compaction index of Fryva

The figures in the ADR's Context (20 844 characters, 23 822 bytes, 117 lines, 358 pointers,
61 lines with more than one pointer) were measured on 2026-12-04 from the compaction
session's backup `MEMORY.md.bak` in that session's scratchpad, and re-measured by two
fresh-context critic passes; the file was gone by 2026-12-05.
