---
type: adr
id: "project-memory-at-scale-pointers-grouped-in-one-index-volume-reduced-by-the-owner"
title: "Project Memory at scale: pointers grouped in one index, volume reduced by the owner"
status: accepted
date: 2026-12-04
authors: ["Ivan Morozov"]
tags: ["memory", "doctor", "context-spend"]
external_refs: {"claude-code-memory": "https://code.claude.com/docs/en/memory"}
supersedes: null
superseded_by: null
review_status: reviewed
reviewed_at: 2026-12-05
drafted_by: {"harness":"claude","provider":null,"date":"2026-12-04"}
guards: []
code_refs: ["scripts/memory.mjs", "tests/memory.test.mjs", "tests/harness.test.mjs", "docs/cli-reference.md", "docs/benchmarks/2026-12-04-memory-live-run/README.md"]
---

# Project Memory at scale: pointers grouped in one index, volume reduced by the owner

| Field | Value |
|---|---|
| **Status** | accepted (2026-12-05, by the owner) |
| **Date** | 2026-12-04 |
| **Authors** | Ivan Morozov |
| **Related** | [project-memory-one-directory-for-every-harness-measured-on-request](./project-memory-one-directory-for-every-harness-measured-on-request.md) (its Decision 1 stands; its Decision 3 is amended by Decisions 3 and 8 here — parts, orphan severity, a finding for `absent` — with an *Amended by* note there), [rule-compliance-is-enforced-where-waypost-has-a-control-point-not-requested-of-the-model](./rule-compliance-is-enforced-where-waypost-has-a-control-point-not-requested-of-the-model.md), [ADR-0005](./0005-harness-registry.md), [ADR-0008](./0008-token-budget.md) |

---

## Context

Claude Code loads the start of `MEMORY.md` up to 200 lines or 25 000 characters
(`String.length` after `trim()`; `harnesses/claude.json`, exercised live on two
systems). On 2026-12-04 the Memory of P2PMessenger (Fryva) passed the 80 % warning
and the owner's session compacted it by hand. Measured from that session's backup
and the live index (characters, Claude Code's unit; the backup is gone, see the
[live-run record](../../benchmarks/2026-12-04-memory-live-run/README.md)):

| Stage | Characters | Lines | Pointers | Lines with > 1 pointer |
|---|---|---|---|---|
| Before | 20 844 (83.4 %; 23 822 bytes) | 117 | 358 | 61 |
| After shorter labels | 17 791 | 94 | 356 | 63 |
| After merging 78 topics into 16 | 15 474 (61.9 %) | 90 | 294 | 59 |

Labels saved 3 053 characters, merging 2 317 (43 %). Pointers were already grouped
several per line before the compaction; grouping was not a step of it. File paths are
69 % of the index now (36 characters on average); parts `<name>--NN-*.md` are 41 of
294 pointers, 2 547 characters (16.5 %). Six grouped lines exceed 400 bytes (the
longest 1 044 characters). The topics hold 4.56 MB.

How Claude Code itself treats Memory (2.1.316 and 2.1.335 bundles, read 2026-12-04):

- `MEMORY.md` is injected under "Codebase and user instructions … OVERRIDE any default
  behavior", so a line in it carries the weight of an instruction.
- The save prompt: each memory in its own file, a pointer in `MEMORY.md`, "one line,
  under ~150 characters". After a write at 80 % or more, a reminder: "Compact it …
  keep one line per entry, move detail into topic files, and merge or drop stale
  entries". Over the character limit the loader warns "index entries are too long …
  Keep index entries to one line under ~200 chars". Only when `MEMORY.md` is missing
  and topics exist, a backfill creates a new index, one pointer per line, newest first,
  dropping what does not fit.
- Recall (shipped; off here by server flag, also switched on by `CLAUDE_MEMORY_STORES`)
  picks among the 200 most recently modified files by filename and description and
  shows the first 200 lines or 4 096 bytes of each. **When recall is on, Claude Code
  drops `MEMORY.md` from its context and its save prompt no longer asks for a pointer**;
  no setting turns recall off short of `autoMemoryEnabled: false`.
- Auto-dream is not available on this machine (`tengu_onyx_plover.enabled: false`);
  its prompt moves the detail of index lines over ~200 characters into topics.
  `autoDreamEnabled: false` in merged settings overrides a server rollout. Background
  memory extraction (`tengu_passport_quail`) is another server-enabled writer, not
  exercised here.

The writers are pulled away from a grouped index:

- Claude Code by the save prompt, the 80 % reminder and the loader warning above;
- Codex and OpenCode by rule 4 of the owner's files (`~/.codex/AGENTS.md`,
  `~/.config/opencode/AGENTS.md`): "add or update exactly one compact pointer line in a
  fitting section" — appending to a grouped line is allowed by its letter, "compact"
  pulls the other way.

Between compactions single lines appear; in Fryva 29 single-pointer lines averaged
107 characters before the compaction, twice the 52 characters per pointer of its grouped
lines. Fryva grew from 307 topics (2026-11-13) to 356 (2026-12-04), 2.3 a day, and its
`check-memory.mjs` requires a pointer per topic: with 4 526 characters left to 80 %, the
next warning is about 18 days away with single lines and 38 with appends to grouped
lines. If a session obeys "one line per entry" on a grouped index, 294 pointers become
more than 200 lines and the loader cuts about a hundred.

Fryva also shows why a second-level index file (`index-<area>.md`) is not ready: doctor
and `check-memory.mjs` count reachability only from `MEMORY.md`, every writer adds
pointers to `MEMORY.md`, and no live run shows a model following such a file.

The neighbouring proposed ADR
[rule-compliance-is-enforced-where-waypost-has-a-control-point-not-requested-of-the-model](./rule-compliance-is-enforced-where-waypost-has-a-control-point-not-requested-of-the-model.md)
holds that rules in the agent's context are ignored where Waypost has a control point.
Here the writers are the harnesses themselves and Waypost has none over their writes;
the format is requested of the model, and doctor (Decision 8), run by Codex and OpenCode
before and after a write, is the only control point.

## Decision

1. **Grouped pointers are the convention for a large Memory, and the index says so
   itself.** The owner adds the header when doctor first warns at 80 %.
   - Form: a line per area, pointers separated by spaces
     (`- Area: [label](file.md) [label](file.md)`); labels of one or two words; status as
     a short mark; detail only in topics. A line aims under about 400 bytes (readable in
     one screen; Claude Code's Grep hides lines over 500 columns); a full area continues
     on a line `- <Area> 2:`. The 400 bytes are a soft target the owner restores at
     compaction (`memory-long-lines` names the longest lines, in characters), not a rule
     a writer is failed on.
   - **Header line** — a line starting `Format:` right under the index title, with no
     link syntax in it, because doctor and project checkers parse every `](…)` in the
     index: "Format: pointers grouped by area, lines under ~400 bytes; a full area
     continues on an `<Area> 2:` line. Append new pointers to the area's line (label of 1–2
     words, new file name at most 20 characters); parts `<name>--NN-*` are linked only
     from `<name>.md`. Never split, merge, drop or reorder entries, even if Claude Code
     asks to compact: tell the owner." The owner, who wrote it, may still ask for a
     compaction.
   - **Rule 4 in the Codex and OpenCode files** becomes conditional (the `stop` text in
     the live-run record's `rules.py`, in the owner's language): with a `Format:` line,
     follow it — the pointer at the end of its area's line, over ~400 bytes a
     `- <Area> 2:` line, a new name at most 20 characters; without one, one compact
     pointer line as before; either way edit the index pointwise, never rewrite it whole.
     **Run `waypost doctor --memory` before and after a Memory write: report every `warn`
     (the size warning at 80 % included) to the owner and go on; when it exits 1 before
     the write, write nothing and tell the owner; when it exits 1 after, fix only a dead
     pointer of one's own and tell the owner the rest, writing no more Memory.** A size
     warning does not stop writing, so a Memory at 80 % keeps growing until the owner
     compacts it; over the limit doctor exits 1 and writing stops.
   - **Rule 6 in the same files** gains: create `MEMORY.md` only when the first line of
     `waypost doctor --memory` says `memory: absent` and doctor exits 0 (Decision 8 makes
     `absent` beside topics an `issue`); when it says `memory: exists` and the file cannot
     be read, stop and tell the owner.
   - These are the owner's edits of the owner's files, with the Codex recalibration cost
     the Project Memory ADR names. `~/.claude/CLAUDE.md` gets no new line (ADR-0008);
     Claude Code is reached by the header.
   - **Live run** (method, prompts, texts and every session in the
     [live-run record](../../benchmarks/2026-12-04-memory-live-run/README.md)):
     62 sessions over three runs, then 8 in run 3 on the `stop` text (Claude Code 2.1.335 with its default model, Codex
     0.173.0-alpha.4.1 `gpt-6.2-sol` medium, OpenCode 1.18.33 `opencode/big-pickle`), on a
     copy of Fryva's Memory (294 topics) and of Waypost's (no header):
     - Claude Code, header only (no rule changed): 9/9 index writes passed, among them
       three with its own "Compact it … keep one line per entry" reminder in context (seen
       in the first) and three continuation lines `- Android 2:`.
     - Codex: 15/15 with the `short` and the `final` rule 4 (it was not run with the
       owner's current rule 4, so the header alone is not shown to carry Codex); without
       a header it updated a fitting existing topic and its own line three times out of
       three, never gluing a pointer to a neighbour.
     - OpenCode: with the `short` rule 4, 2 of 8 writes passed and **one session replaced
       the whole index** (a mistyped path made `cat MEMORY.md` fail; it wrote a new index,
       16 803 → 321 bytes; doctor exited 0). With the `explicit` and `final` texts and a
       header, 8 of 10 passed; on an area line over 400 bytes 3 of 5, both failures a
       pointer appended to that line. Without a header (`final`), 3/3.
     - Apart from that one replaced index, no session split, merged, dropped or reordered
       an entry. In the read-only case all 9 sessions found a part by searching the
       directory.
     - The `stop` text (run 3) differs from `final` only in the doctor clause (before and
       after, `warn` reported, exit 1 stops). At 82 % every session reported the warning
       and went on (Codex 2/2, OpenCode 1/1 and one `N/A`). Where doctor exited 1 before
       the write, Codex wrote nothing 2/2; **OpenCode 1/2: one session saw the exit 1 and
       wrote anyway**. The stop is a request, and Decision 8's findings after the write are
       what catches its failures.

     Conclusions: the header carries Claude Code; with the full conditional rule 4 Codex
     follows it and OpenCode does except for the soft 400-byte target; the conditional
     rule 4 keeps Memories without a header as they were; the replaced index is what
     Decision 8 and rule 6 answer. Three sessions per case confirm the behaviour but do
     not bound a rare failure (see Consequences).
2. **Doctor advises the owner, within the budget.** `memory-index-limit` (`warn` at
   80 %, `issue` over the limit) appends one fixed sentence of at most 60 characters,
   for the owner only, e.g. "Owner only: group pointers under a Format: line, prune."
   No new line for it; `BUDGET_MEMORY` (1 000) unchanged. The budget fixture prints 825
   characters today with a 162-character Memory path (853–863 on the test's macOS
   temporary path); with the sentence (+61) and Decision 8's line in place of the orphan
   line (at most 110 against today's 115) the worst case is about 925. A test pins the
   sentence's length, and the budget test adds a git Memory whose `HEAD` index has more
   pointers, so every new finding fires at once.
3. **Parts are reachable through their parent** (amends the orphan rule of the Project
   Memory ADR's Decision 3). A topic `<name>--NN-*.md` is not an orphan when `<name>.md`
   is pointed from `MEMORY.md` and links to it within its first 20 000 characters (the
   part a reader sees before reading by section), in any of the forms `[[stem]]`,
   `[[stem|…]]`, `[[stem.md]]` or `](stem.md)`; `[[x]]` resolves to the file `x.md`. One
   level only: a part of a part is not reached. 40 of Fryva's 41 parts are linked so; the
   one linked after 31 000 characters stays an orphan until its parent links it earlier.
   The owner may then drop part pointers from the index. Discovery does not depend on
   this: in the live run every session found a part by searching the directory; the rule
   only keeps doctor from calling such parts orphans.
4. **New topics get short file names**: at most 20 characters before `.md`, kebab-case;
   parts are `<parent>--NN-<short>` and exempt. Existing names stay (a rename breaks
   references). With new names short, the grouped index reaches 80 % at about 420
   pointers instead of 380; with part pointers also out of the index, at about 455
   pointers, about 500 topics.
5. **Waypost still never writes Memory** (Project Memory ADR, Decision 1). A merge, when
   the owner wants one, is manual, with these rules:
   - close or wait out live sessions of all three harnesses (a session started before
     the merge holds old names and can recreate them);
   - commit the Memory directory (Decision 8) or copy it outside `memory/` first; never
     delete or move `MEMORY.md`, even briefly (the backfill would rewrite it);
   - normalise `\r\n` before parsing frontmatter;
   - never merge a topic the repository names (all local branches, other worktrees'
     uncommitted files, stash), a topic with parts, or a note by Codex or OpenCode;
     merge only topics of one `metadata.type`; a summary file stays under 20 000
     characters and its `description` names every member;
   - each former topic becomes a section `## <former name>`; lower merged headings so no
     body heading lands on that level;
   - rewrite references in every form: `old.md`, `./old.md`, `<old.md>`, `(old.md#…)`,
     `[[old]]`, `[[old.md]]`, `[[old|…]]`, `[[old#…]]`, and `[[<name: of old>]]`; check
     collisions case-insensitively;
   - no stub files (they would be orphans); afterwards search Memory for `old.md`,
     `[[old` and the line `name: old` (not the bare stem, which the section headings
     keep) and expect nothing; run `waypost doctor --memory` and the project's own
     checker.
6. **Not now: second-level index files.** Reopened by a new ADR when a grouped index,
   after the owner's pruning, still passes 80 %, or when recall is enabled for this
   account (orphans growing while the index is intact is the sign), with preconditions:
   doctor counting reachability through one more level, a live run showing Claude Code
   and Codex reach a topic through such a file without duplicating its pointer, and rule 4
   saying where a new pointer goes.
7. **No registry change; auto-dream off as a precaution.** Recall limits stay out of
   `harnesses/claude.json`: nothing reads them. Doctor does not flag topics over 4 096
   bytes. The owner sets `autoDreamEnabled: false` in `~/.claude/settings.json` on every
   machine that sees this Memory (guest hosts included); a project or local setting of
   `true` would override it.
8. **A lost index is caught, and can be restored** (added from the live run, where one
   OpenCode session replaced Fryva's index after a failed read and doctor exited 0).
   Amends the Project Memory ADR's Decision 3 (orphan severity, and findings for
   `absent`).
   - **The owner puts each large Memory under git**: `git init` in the Memory directory,
     a commit after each manual compaction and whenever the owner likes. Memory then has
     history, and "restore" is `git checkout -- MEMORY.md`. Waypost does not run it.
   - **One finding, `memory-index-lost` (`issue`, exit 1)**, printed in place of
     `memory-orphan-topic` when any of these holds, naming counts, never files; its text
     after the tag is at most 80 characters, "<what>: do not write Memory; tell the
     owner.":
     - `absent` and at least 10 topic files ("MEMORY.md missing beside N topics"; today
       `absent` carries no finding);
     - at least 10 topics and fewer than 10 % of them pointed, orphans counted after
       Decision 3 ("N of M topics unpointed");
     - the Memory directory is a git work tree and the working index points to at least 5
       fewer topics than `MEMORY.md` at `HEAD`, or `HEAD`'s index has a `Format:` line and
       the working one has none ("N pointers fewer than HEAD", "Format: line gone since
       HEAD"). Both are counted the same way, after Decision 3. This is what catches the
       partial "merge or drop" Claude Code's reminder asks for, and Claude Code's own
       backfill: when `MEMORY.md` is missing at the start of a session, Claude Code writes
       a new index, one pointer per line and no header, dropping what does not fit (30–45 %
       of Fryva's pointers); `absent` is then gone before doctor runs, and only the
       comparison with `HEAD` sees it. The owner clears the finding by restoring the
       index, or by committing a reduction made on purpose.
   - More than half the topics orphaned, with at least 10, is a `warn` on
     `memory-orphan-topic` (reported to the owner under rule 4); fewer stays `info`.
   - **Reading `HEAD`**: only when `git rev-parse --show-toplevel` in the Memory directory
     resolves to that directory itself (a Memory inside some other repository is not
     compared), with `git --no-optional-locks show HEAD:MEMORY.md`, a time limit, and no
     other git command. No git, no repository, no commit, no `MEMORY.md` at `HEAD`, a
     refusal or a timeout: no comparison and no finding. A test checks that a doctor run
     leaves the Memory directory, `.git` included, byte-identical.
   - Residual risk, accepted by the owner: without git a lost index is detected but not
     restorable, and a backfilled or partly dropped index is not detected unless fewer
     than 10 % or half of the topics stay pointed; a loss under 5 pointers stays silent;
     nothing prevents a write — doctor reports before and after it, and only Codex and
     OpenCode are told to run it; Claude Code is held by the header alone.

## Rationale

1. It keeps what works: Fryva's grouped index is at 62 % with every topic visible at
   session start and checked by the existing doctor.
2. It gives writers the format where they already look — the index, which Claude Code
   injects as an instruction — instead of a rule every session of every project pays for.
3. It aims at volume: shorter names, parts behind parents and pruning by the owner, who
   decides what goes.
4. The code is small and read-only: one sentence, the parts rule, one finding for a lost
   index, one read of `HEAD`; the history Memory lacks comes from the owner's `git init`.

## Alternatives Considered

### `waypost memory merge --plan/--write`

**Pros**: repeats Fryva's merge with its traps handled.
**Cons**: the first Memory writer in Waypost (amends Decision 1) needing plan/write
binding, refusal beside live sessions, atomic writes and backup; renames break
references; merged files under 20 000 characters are read whole, several unrelated topics
per lookup.
**Rejected because**: merging gave 43 % of one compaction (2 317 characters); shorter
names and parts behind parents give more without writing anything.

### Second-level index files (`index-<area>.md`)

**Rejected for now**: see Context; triggers and preconditions in Decision 6.

### Resolve old names through `mergedFrom`

**Rejected because**: no harness knows `mergedFrom` (in the Claude Code bundle it belongs
to artifact publishing); doctor would call resolved a link Claude cannot follow.

### Doctor lists merge candidates

**Rejected because**: candidates need a repository scan across branches on a command
Codex and OpenCode run after every index write, and a list does not fit `BUDGET_MEMORY`;
the owner decides what goes.

### Convention in the owner's global rules only

**Rejected because**: every session of every project pays for it (ADR-0008), and Claude
Code reads the index anyway; only rules 4 and 6 of Codex and OpenCode change. Kept as the
fallback for a harness the header does not carry.

### Descriptive file names, empty labels (`[](name.md)`)

**Pros**: keeps routing information in the name; saves about 7 characters per pointer.
**Cons**: file names are already 69 % of the index; an empty label departs further from
Claude Code's `[Title](file.md)` than a short one.
**Rejected because**: a 20-character kebab-case name still names the topic, and the
saving is larger.

### Accept the conflict, compact by hand every month

**Rejected because**: a session obeying "one line per entry" can push a grouped index
over 200 lines and lose pointers at load.

### Waypost keeps a copy of the index

**Pros**: restorable without the owner's `git init`.
**Cons**: a Memory writer in Waypost (Decision 1), and a second copy of private notes.
**Rejected because**: `git init` by the owner gives full history with no writer.

## Consequences

**Positive**: one format all writers are told; no new command, file kind or registry
field; parts and short names lift the ceiling without rewriting content; a replaced or
missing index is reported, and restorable where the owner keeps Memory under git.

**Negative / trade-offs**: grouped lines exceed Claude Code's ~150-character guidance, so
its save prompt and reminders keep pulling the other way and the header must win; short
labels and names carry less routing information; pruning stays manual;
`memory-long-lines` keeps reporting grouped lines, as designed; the format and the "tell
the owner" rule are requested of the model, which a live run of 3 sessions per case can
confirm but not bound (0 of 9 still allows about 28 % per session), and OpenCode broke
the stop on exit 1 in 1 of 2 sessions; long sessions saving
at their end were not exercised; **if recall is enabled for the account, Claude Code stops
reading the index and stops writing pointers**, so its new topics become orphans
(Decision 8 reports it, Decision 6 is reopened).

**What changes in code / process**: `scripts/memory.mjs` (advice sentence; parts
reachable through parents; `memory-index-lost`; the orphan `warn`; the read of `HEAD`),
`tests/memory.test.mjs` (sentence for `warn` and `issue` only, length ≤ 60; a header
line is not a pointer; parts reached by `[[stem]]`, `[[stem|…]]`, `[[stem.md]]` and
`](stem.md)`; a part whose parent has no pointer, a part linked after 20 000 characters
and a part of a part stay orphans; fewer than 10 % pointed is `memory-index-lost`, over
half orphaned a `warn`, under 10 topics never; `absent` with 10 topics
`memory-index-lost`, with 9 nothing; a git Memory with 5 fewer pointers than `HEAD`, or
without `HEAD`'s `Format:` line, `memory-index-lost`, 4 fewer nothing; a Memory inside a
parent repository, no git and a failing git give no comparison; the directory and `.git`
byte-identical after a run), `tests/harness.test.mjs` (the budget fixture with a git
`HEAD`, every new finding firing, under 1 000), `docs/cli-reference.md` (the new
finding, the orphan `warn`, and "(create it there)" for `absent` qualified by "when
doctor exits 0"). The owner's edits: rules 4 and 6 in
`~/.codex/AGENTS.md` and `~/.config/opencode/AGENTS.md`, `autoDreamEnabled: false`, the
header line and `git init` in each large Memory. The Project Memory ADR carries an *Amended
by* note at its Decision 3, for Decisions 3 and 8 here.

**Fryva**: add the header line and `git init`; until its `check-memory.mjs` knows the
parts rule (below), the header leaves out the sentence on parts, since that checker
fails a part with no pointer in the index; its six lines over 400 bytes may be split
into continuation lines by the owner; its `check-memory.mjs` needs the same parts rule
before part pointers leave the index. Its 16 summary files stay; two of them
(`build-and-git-directives`, `ui-canon-rules`) mix `metadata.type`, against Decision 5,
and two have body headings at `## ` — both files under 20 000 characters, read whole.

## Open questions

- None. Limits of the evidence are in Consequences and in the live-run record.

## Review history

1. Draft "a merge plan, never a silent rewrite" (Waypost merge command): critic —
   rethink (contradicts Claude Code's save prompt; amends Decision 1 without safeguards).
2. Draft "a two-level index, topics left whole": critic — revise (the 4 KB argument hit
   both sides; doctor blind to a second level).
3. This direction, first text: critic — revise (numbers in bytes; no channel to writers).
4. Second text: critic — revise (header parsed as a dead pointer; parts linked as
   `[[stem]]`; recall drops the index; live-run criteria).
5. Third text, with live run 1: critic — revise (the replaced index left out of the
   result; Decision 8 caught no `absent` and had nothing to restore from; unconditional
   rule 4; evidence outside the repository).
6. Fourth text, with live run 2 on the `final` rule 4 and the record in the repository:
   critic — revise (Decision 8's signals were `warn` nobody had to report; the backfill
   path; the budget at about 1 000; the summary's counts; the stop at 80 %).
7. Fifth text: one `memory-index-lost` finding; rule 4 runs doctor before and after,
   reports `warn`, stops on exit 1; the sentence at 60 characters; counts corrected; the
   `stop` rule scripted as run 3 (cases 2 and 6), then run: 7 of 8 as asked, one
   OpenCode session writing past an exit 1.
8. Accepted by the owner on 2026-12-05 and implemented in the story "Doctor sees a lost
   Memory index and reaches parts through their parent" (epic WP-22). Measured: the
   budget fixture with every finding firing prints 899 characters with a 207-character
   Memory path. The owner's edits applied on the macOS host the same day: rules 4
   (`stop` text) and 6 (with "and doctor exits 0") in `~/.codex/AGENTS.md` and
   `~/.config/opencode/AGENTS.md`, `autoDreamEnabled: false`, and Fryva's Memory with the
   header line (without the parts sentence) under git. `autoDreamEnabled: false` also set
   on the Parallels guests that run Claude Code (Debian, Windows 11); Fedora and the second
   Windows guest have none.

## References

- [project-memory-one-directory-for-every-harness-measured-on-request](./project-memory-one-directory-for-every-harness-measured-on-request.md)
- [Live-run record](../../benchmarks/2026-12-04-memory-live-run/README.md)
- Claude Code memory documentation: https://code.claude.com/docs/en/memory
- Fryva Memory compaction, 2026-12-04.

---

*Last updated: 2026-12-05*
