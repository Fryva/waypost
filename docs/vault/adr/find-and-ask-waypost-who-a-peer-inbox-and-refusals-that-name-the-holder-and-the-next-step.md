---
type: adr
id: "find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step"
title: "Find and ask: waypost who, a peer inbox, and refusals that name the holder and the next step"
status: accepted
date: 2026-11-21
authors: ["Ivan Morozov"]
tags: []
external_refs: {}
supersedes: null
superseded_by: null
review_status: reviewed
reviewed_at: 2026-12-22
drafted_by: {"harness":"claude","provider":null,"date":"2026-11-21"}
code_refs: ["scripts/commit.mjs", "scripts/brief.mjs", "scripts/lib.mjs", "scripts/presence.mjs", "scripts/presence-checkout.mjs", "scripts/presence-liveness.mjs", "scripts/presence-storage.mjs", "scripts/sessions.mjs", "scripts/lib-session-identity.mjs", "scripts/agents-detection.mjs", "scripts/team-mcp.mjs", "scripts/team-host.mjs", "scripts/lib-atomic-write.mjs", "bin/waypost.mjs", "bin/cli/core.mjs", "bin/cli/run.mjs", "bin/cli/handoff-process.mjs", "bin/cli/handoff-prepare.mjs", "skills/waypost-commit/SKILL.md", "docs/cli-reference.md", "tests/commits.test.mjs", "tests/presence.test.mjs", "tests/harness.test.mjs", "scripts/presence-places.mjs", "bin/cli/who.mjs", "bin/cli/inbox.mjs", "scripts/peer-inbox.mjs", "tests/who.test.mjs", "tests/inbox.test.mjs"]
related: "ADR-0006 (commit protocol), ADR-0007 (presence and leases), ADR-0008 (token budget), ADR-0010 (coordination follows the repository), Session and tree identity (proposed, parked 2026-11-22), Isolate and land (proposed, parked 2026-11-22), the rule-compliance-at-control-points ADR (proposed), the cooperative team inbox (team-mcp); split from the unaccepted 'Who edits what' draft"
guards: []
---

# Find and ask: waypost who, a peer inbox, and refusals that name the holder and the next step

| Field | Value |
|---|---|
| **Status** | accepted (2026-12-22, by the owner; revision 11, after the acceptance critic pass on revision 10); scope set by the owner: finding and asking on today's session ids, no authentication, `--force` unchanged |
| **Date** | 2026-11-21 |
| **Authors** | Ivan Morozov |
| **Related** | ADR-0006, ADR-0007, ADR-0008, ADR-0010, Session and tree identity (parked), Isolate and land (parked), rule-compliance ADR, team inbox |

---

## Context

The owner's report (2026-11-07): sessions of several harnesses edit one
checkout; a session that cannot commit "cannot send a message to the
unfinished sessions, because it does not know which session or harness is
busy with it". Today a lease or claim refusal names the holder but not where
it works or how to reach it; without a lease nothing names anyone; `waypost
sessions` lists live sessions, not who holds a path; the team inbox reaches
only an active team; there is no way to leave a neighbour a message.

Defects found on the way were fixed in code, without an ADR (WP-15: 562b697,
15eb6fe, d7fce9c, 84f0a7e, a2790f1, 1877b36). Found and not fixed here, each
its own story:

- leases whose holder has no presence record are never pruned;
- `isLinkedWorktree()` compares a raw root with git's canonical path, so some
  main checkouts (another case, a separate git dir, a submodule, Windows) get
  a `-wt` session id — fixing it changes ids, parked with identity;
- `sharedTree()` and the merge-starter refusal do not see a guest on the main
  checkout and will disagree with `who` about it;
- `waypost lease <the vault directory>` prints "leased" but writes an empty
  path, which `readLeases` drops;
- an exported `WAYPOST_SESSION_ID` is used raw by presence and leases and
  sanitised by `sessions` and `commit`, so `dev:1` is two sessions —
  **needed before the inbox ships** ([story](../epics/WP-15/stories/story-an-exported-waypostsessionid-is-sanitised-once-at-entry-so-presence-leases-sessions-and-commit-agree-on-one-id.md));
- a native team peer inherits the lead's id through its environment (WP-20;
  dropping `WAYPOST_*` is not enough, the id is derived again from
  `CLAUDE_CODE_SESSION_ID` and the like) —
  **needed before the inbox ships** ([story](../epics/WP-20/stories/story-a-native-team-peer-gets-a-session-id-of-its-own-instead-of-the-lead-id-its-environment-derives.md)), or the peer reads the lead's messages.

**Not decided here** (owner, 2026-11-21/22): Waypost does not authenticate
sessions — a borrowed id acts as that session, a stated residual; `--force`
keeps its meaning; session identity and worktree isolation are parked.

**Facts this design must live with.**

- One checkout is reached under several roots: on the Mac, mounted in the
  Linux VM and Windows, and as linked worktrees — one coordination directory
  (ADR-0010). What differs between records is which working tree a session is
  in.
- A record's `project_root` is a raw string; two hosts' paths cannot be
  compared. Two paths git canonicalises the same way can: `git rev-parse
  --path-format=absolute --absolute-git-dir --git-common-dir` prints two equal
  paths in the main working tree, and `<common dir>/worktrees/<name>` as the
  git dir of a linked worktree (verified on macOS in nine layouts; not yet on
  a VM mount or Windows).
- A session id can be inherited, fragmented (`-wt<hash>`, a harness prefix
  present or not), **one-shot** (derived from a parent pid, so it changes on
  the next command) or **reused** (`TMUX_PANE=%0` gives the same id on every
  machine and every day). Subagents of Claude Code share their parent's id.
- "Live" lasts 150 s after the last beat; an agent busy with a long step is
  not live, and still holds its work.
- Codex's default sandbox cannot write `.git`: no presence, no lease.
- PowerShell drops a bare `--` before the npm `.ps1` shim sees it.

## Decision

Two stages, each its own story: **stage 1** is §1, §2 and the `who` lines of
§4; **stage 2** is §3 and the `ask` lines of §4. No refusal prints an `ask`
line before `ask` exists.

### 1. Where a record's session works

Every new presence record and lease records `common_dir` and `git_dir` from
one `rev-parse` call, normalised as `gitCommonDir()` does. A record's **tree**
is:

- `main` when the two are equal;
- `worktree <name>` when `git_dir` is `<common_dir>/worktrees/<name>`;
- `unknown` for anything else: no `git_dir` (an older Waypost), no git, a
  moved `coordination_dir`, any other layout. Never guessed from
  `project_root`.

Its **place**, seen from here:

- `this tree` — the same tree; `this tree (via <host>)` when the record's
  `host` is another one;
- `sibling worktree` — another tree of this repository (ADR-0010: a merge
  conflict on its way); for a record of another host, `worktree <name> on
  <host>` or `main on <host>`;
- `removed worktree` — its admin directory is gone, or, for a record of this
  host, that directory's `gitdir` file (relative paths resolve from the admin
  directory) points to a path that no longer exists. A live record, or a
  `locked` admin directory, is never `removed`;
- `place unknown` — its tree, or this process's own, is `unknown`.

No path strings of two hosts are compared. Residuals: git reuses a removed
worktree's name, so an old record can show under the new one (its age is
printed); a worktree moved with plain `mv` reads as removed. Waypost never
suggests `git worktree prune`: it deletes the admin directory of a worktree
whose path exists only on another host.

### 2. `waypost who <path…>`

At least one path; without one it prints its usage and exits 2. It does not
beat and writes nothing to the coordination directory; its observations go to
the machine-local state `peers` uses, so its liveness judgement is the same as
every other command's (D-3). Paths match by `leaseKey`/`sameLease`, as
`acquire` and `waypost commit` do.

1. **Leases covering the path**: exact ones; leases on a directory containing
   it, marked as advisory (a directory lease does not refuse a commit,
   ADR-0007 unchanged); for a directory argument, the leases inside it.
   Containment holds across the vault boundary (a lease on `docs` covers a
   vault file under `docs/`). Each with the holder's id, harness, age,
   liveness (`live`, `stale`, `ended`, `unrecorded`) and place, and
   `ambiguous base` for a record written before leases had one.
2. **Recent sessions**: presence records whose last beat is under 24 h old by
   the D-3 rule. Presence names no paths, so the list is printed once per
   call, for the arguments no live lease from this tree covers. Live first,
   then stale, then ended; each with liveness, age, place and `claim.story`.
   Ids that differ from this session's only by a harness prefix or
   `-wt<hash>` are marked `possibly you`. An id that, with any `-wt<hash>`
   removed, equals `[<record.harness>-]<record.host>-<pid>` with a pid other
   than the record's `proc.pid` (or, without `proc`, with `seq` 1) is marked
   `one-shot — may not read messages`; such records fold into one line per
   host and harness.
3. **Nobody recorded**: `who` says so, what it can mean — the owner, a
   session already pruned, a tool that never ran `waypost` — and that the
   owner is the one to ask.
4. **Blind spots**, when they apply: Codex's sandbox when `codex` is among
   this project's harnesses; always, one line: sessions that never ran a
   working `waypost` command are not recorded.
5. Output is capped at 20 leases per path and 20 session lines per call, then
   `N more`; `--all` for the rest, `--json` for programs. Fields a session
   wrote about itself are escaped as in §3.

### 3. A peer inbox

- **Address**: today's session id, as refusals, `who` and `waypost sessions`
  print it. `ask` refuses an address with no presence record. It warns, and
  still sends, for a `stale`, `ended` or one-shot recipient.
- **Commands**, with a grammar of their own (the shared parser gives
  `--release` a value):
  - `waypost ask <session> -m "<text>" [--path <p>]… [--story <id>]
    [--release]`;
  - `waypost ask --reply-to <id> -m "<text>"`, sent to that message's sender;
  - `waypost ask --path <p>… -m "<text>" [--release]` addresses the
    recorded holders of leases covering `p` that are not `ended`, live or
    not; with none it refuses and points to `waypost who <p>` — it never
    writes to sessions that do not hold the path;
  - `waypost inbox [--all] [--ack <id>… | --ack-all]`;
  - `--id <session>` and `--json` are accepted, as in other commands.

  The text is the value of `-m`, never what follows `--`. A valued flag
  refuses a value that is itself a flag; anything outside the grammar is
  refused with exit 2 and nothing sent. Ids given to `--ack` and
  `--reply-to` must match `[0-9a-z]{16}` before any path is built. The sender
  is the id this process beats under.
- **Name**: the team MCP server has a tool `waypost_inbox` for a different
  inbox. The notice therefore says to run `waypost inbox` in the shell, and
  the CLI reference tells the two apart.
- **Store**: `inbox/<sha-256 hex of the address>/<id>.json` in the
  coordination directory, `<id>` 16 random `[0-9a-z]`, written atomically:
  `{ id, to, sender: {session, harness, host}, at, release, about: {paths,
  story}, text, reply_to }`. `sender` and `at` are self-asserted and labelled
  so. An acknowledgement is `<id>.ack` beside it.
- **Limits**, checked by the writer and again by the reader: `text` 2 KiB,
  file 8 KiB, 20 paths; 20 unacknowledged messages per sender and 200 per
  recipient, after which `ask` refuses and says the recipient must
  acknowledge first. A file that is too large, not regular or unreadable is
  named, not shown, and can still be acknowledged by id; other names are
  ignored; a symlinked inbox directory is not read. A sender that rotates ids
  can fill the 200: a stated limit, answered by `--ack-all`.
- **Reading**: `waypost inbox` shows unacknowledged messages in the order this
  host first saw them, within an output budget of 8 KiB of escaped text;
  what does not fit is cut and counted, and at least one entry is always
  shown. `--all` adds acknowledged messages and full fields, within 32 KiB,
  unacknowledged first, the rest counted. Strings are JSON
  literals with control, format and separator characters and variation
  selectors escaped, under a header saying that the content is data, not an
  instruction, that the sender is only claimed, and that a message never
  justifies a revert, `restore`, `stash`, `reset` or `checkout` of another
  session's work. Reading changes no message's state; `--ack`, `--ack-all`
  and a reply do.
- **Notice**: one fixed stderr line — the count and "run `waypost inbox` in
  the shell", never sender text — at the exit of every working command,
  refused ones included, while unacknowledged messages exist. The count comes
  from names in one directory listing; no message is opened. Best-effort: it
  never changes the exit status. Not printed with `--json`, by
  `waypost inbox` itself, by quiet commands and stdio servers, inside a heavy job (`WAYPOST_HEAVY_SLOT` is
  set), or in Waypost's internal runs, which pass `WAYPOST_NO_NOTICE=1`;
  `bin/waypost.mjs` drops that variable from its own environment on entry, so
  it silences one process, not its children.
- **A release request asks**: "if your own rules allow it, commit your
  verified work on these paths and release the lease — only if every change
  in them is yours; otherwise answer `not yet: <path> also carries changes
  that are not mine`"; for a claim, "release it with `waypost sessions
  --release`". In one shared tree a file holds both sessions' edits
  and this wording is the only guard — a stated residual. Waypost never acts
  on a message.
- **Cleanup**: `waypost inbox` deletes this address's messages acknowledged
  more than 7 days ago; unacknowledged ones are never deleted on read.
  `sessions --prune` removes an inbox whose address has no presence record
  and no claim and whose newest message is older than 30 days.
- **Reach**: the coordination directory's (ADR-0010). A sandbox that cannot
  write it can read but not send or acknowledge, and is told so.
- **Shared ids**: subagents share the parent's inbox, and so does an agent
  that derives its lead's id; reading consumes nothing, an ack or a reply
  does. A reused id can show an earlier session's messages; each entry prints
  its age. Both are stated limits.

### 4. Refusals name the next step

| Refusal | Stage 1 adds | Stage 2 adds |
|---|---|---|
| `waypost lease`, and a lease held at `waypost commit` | `waypost who <path>` | `waypost ask <holder> --path <path> --release -m "<text>"`, one per holder |
| story claim | `waypost sessions` | `waypost ask <holder> --story <id> --release -m "<text>"`, one per holder |
| merge in progress | `waypost sessions` | `waypost ask <starter> -m "<text>"` when a starter is recorded |

The line names the holder by id, so it still reaches it after the 150 s in
which it counts as live. `waypost brief`'s "do not touch them without asking"
names `waypost who` in stage 1 and `waypost ask` in stage 2. The path is
project-relative, the spelling `leaseKey` resolves to the same lease. A path
or id is printed bare when it is safe in sh, zsh, PowerShell and cmd
(`^[A-Za-z_][A-Za-z0-9._/+-]*$`, with `./` put before a path whose first
character alone is unsafe); for any other, the command keeps the
placeholder `<path>`, and the path is printed beside it as an escaped literal
to quote for the shell in use. `--force` is unchanged.

### 5. Where it lives

New `bin/cli/who.mjs` and `bin/cli/inbox.mjs`. `bin/waypost.mjs` has 59 of its
14 000 bytes left: its comments are shortened to make room, and the ceiling is
not raised. AGENTS.md and the routing block are not changed; the
`waypost-commit` skill and `docs/cli-reference.md` name the commands. Older
Waypost versions write no `git_dir`: their records read as `place unknown`.

## Rationale

1. Finding someone to ask, and asking, is the part of the owner's report
   Waypost can deliver without authenticating sessions.
2. Only facts refuse — a live lease, a claim, a merge in progress — and they
   already do. `who`, places and messages never refuse.
3. `who` shares `leaseKey`/`sameLease` with the code that refuses, so it names
   every holder a refusal would.
4. Places compare two paths from one host, so they hold across mounts,
   symlinks, case, submodules and separate git dirs.
5. Messages are data: bounded, escaped, labelled self-asserted, never acted
   on.
6. Stage 1 is useful alone and stores only two extra fields in records; the inbox is
   what answers "cannot send a message", so stage 2 follows it directly.

## Alternatives Considered

### A. Snapshot attribution on every beat
Rejected (draft revision 1): an index lock and filter runs on every command.

### B. `reported` edits as implicit leases
Rejected: no acquire, takeover or release step.

### C. Extend the team inbox
Rejected: its authority, epochs and credentials are not justified between
neighbours.

### D. Remove `--force`, override through an owner-gated release (revision 1)
Rejected for now: without authenticated sessions a borrowed id is a shorter
detour than `--force`.

### E. Wake the recipient through a harness's native channel
Not adopted here: Claude Code's cross-session messaging addresses its own
session names on one machine.

### F. Places by path strings (revisions 2–4)
Rejected: raw and canonical strings differ through a symlink, in another
case, in a submodule, with a separate git dir and on Windows.

### G. A rate-limited notice (revision 3)
Rejected: subagents and internal runs spent the window.

### H. `who --changed`: which paths differ in git (revisions 2–10)
Cut: it names nobody, `git status -- <path>` answers most of it, and its
pathspec was wrong whenever the project root is not the repository's top.

### I. Asking recent sessions that do not hold the path (revisions 3–10)
Cut: a release request to sessions that hold nothing is noise. `who` lists
them, and `ask <session>` reaches any one of them.

## Consequences

**Positive**:
- A blocked session sees who holds a path and who worked here recently, in
  which place — the owner's VM and Windows sessions included — or that nobody
  recorded did, and can leave any recorded session a message it will see on
  its next command.
- Refusals say what to do next.

**Negative / trade-offs**:
- Messages are unauthenticated and asynchronous; one-shot ids may never read
  theirs; inherited, fragmented and reused ids misaddress or split an inbox.
- Codex in its default sandbox is invisible; records from older Waypost
  versions have no place.
- A release request in one shared tree relies on the holder's honesty about
  whose changes a file holds.
- Directory leases are shown, not enforced; orphaned leases stay visible (with
  their age) until their own story lands.
- `who` and today's `sharedTree`/merge-starter checks can disagree about a
  guest on the main checkout until those use the same place function.
- `--json` callers and commands inside a heavy job do not get the notice: an
  agent started under `waypost run --heavy` must run `waypost inbox` itself.

## Acceptance

Details not fixed above (order of filling a page, field cuts, wording) belong
to the implementation and its tests.

**Stage 1 closes with** tests for:
- places: main, symlinked root, another case, separate git dir, submodule,
  linked worktree, removed, `rm -rf`-ed, `locked`, relative `gitdir`, another
  host's record, no `git_dir`, a git dir outside `worktrees/`; `acquire` and
  the beat write both fields;
- `who`: exact, directory, legacy and cross-vault-boundary leases; case pairs;
  liveness and age; one-shot ids with and without `-wt<hash>`, a host name
  ending in digits; ordering, cap and `--all`; the 24 h horizon on first sight
  and after an observed `seq` change; nobody recorded; escaping; no beat and
  nothing written to the coordination directory; 50 paths within an output
  budget; no path;
- refusals: the stage 1 lines of §4 for `lease`, `commit`, claim, merge and
  `brief`, run back through `bin/waypost.mjs`; bare and escaped paths; no
  `ask` line; `bin/waypost.mjs` within 14 000 bytes.

And, recorded in the story: the `rev-parse` pair of §1 on the Linux VM mount
and on Windows (`\\Mac\…` and a mapped drive), in the main checkout and in a
linked worktree made on that host; and the Mac's `who` listing those sessions
as `this tree (via <host>)`. A surprise costs a label, not a refusal, but if
the main checkout reads `place unknown` there, it goes to the owner before the
story closes. Where git refuses for
"dubious ownership", coordination falls back to `<vault>/.projectstore/` and
the two hosts do not see each other: the record says which it was.

**Stage 2 starts** after the two stories marked in Context are done, and
**closes with** tests for:
- the grammar through `bin/waypost.mjs`: text, each valued flag, a flag given
  as a value, a stray argument, a bare `--`; one id for the beat and the
  sender; nothing sent on a refusal;
- addressing: unknown, stale, ended, one-shot; `--path` alone with a holder
  quiet for more than 150 s, with several holders, with none;
- limits, malformed and symlinked files, acknowledging an unreadable one;
  escaping; the output budget on worst-case text; acks across hosts; first-seen
  order, one session's cleanup keeping another's entries; cleanup and prune;
  read-only coordination directory (`EROFS`, `EPERM`, `EACCES`);
- notice: on working and refused commands; absent in every case §3 lists;
  present in a child of an internal run; exit status kept when stderr is
  closed (Node 20, 22, 24);
- the stage 2 lines of §4, run back through `bin/waypost.mjs`.

And, recorded in the story:
- on Windows, from an `npm pack` of the tested build: a printed `ask` line
  pasted into `powershell.exe` 5.1 and `pwsh` 7 with a text holding spaces,
  `'` and Cyrillic reaches its recipient intact (an embedded `"` in 5.1 is a
  known limit);
- a live run, each harness from its own clean terminal: Claude Code holds a
  lease, Codex finds it with `who`, asks, the holder sees the notice and
  replies, the asker reads the reply; then the roles swapped; then OpenCode on
  both sides;
- the notice's cost at exit with 0 and 200 messages, 20 runs, here and on a
  mount. A p95 over 50 ms on a mount goes to the owner before the story
  closes.

## Owner's answers

Confirmed by the owner on acceptance, 2026-12-22.

1. One ADR, two stories; stage 1 ships without waiting for the inbox.
2. Recent sessions reach back 24 h, by the D-3 rule every other command uses,
   with its known gap (a record that changed while this host was not looking
   reads as fresh).
3. `waypost brief` shows the notice like any working command, not the
   messages.
4. Reviewing subagents may see the parent's notice; reading consumes nothing.
5. A `waypost` inside a heavy job stays silent, so an agent started under
   `waypost run --heavy` gets no notice and must run `waypost inbox` itself.
6. The command is `waypost inbox`, told apart from the team tool in the notice
   and the reference.

Whether directory leases should refuse a commit is an ADR-0007 question and is
not asked here.

## Review history

Full text of revisions 1–10 and of each pass: this file at 17ae0d5.

- Revisions 1–2 (2026-11-21/22): split from "Who edits what". The owner
  dropped authentication and the removal of `--force` after the critic showed
  a borrowed id bypasses both.
- Revisions 3–5 (2026-11-22/27): the lease key gained a base, fixed in code
  first; places moved from path strings to `git_dir` against `common_dir`.
- Revisions 6–10 (2026-11-27): no blockers; the passes narrowed to the notice
  in internal runs, the command grammar under PowerShell, output budgets,
  shell quoting and `--changed` pathspecs.
- Revision 10 → acceptance critic (2026-12-22): accept after listed edits.
  Three were mandatory: a precondition that needed the unwritten command;
  `ask --path` losing the holder 150 s after its last beat; `--changed` wrong
  for a project below the repository's top. Also stale text since 1877b36, no
  next step in `waypost lease` refusals, one-shot ids with a worktree tag
  missed, and a size twice the largest accepted ADR.
- Revision 11 (2026-12-22): those edits; two stages; `--changed`,
  `--candidates`, paging and the two quoted shell forms cut; the peer-id and
  raw-id fixes moved to their own stories; the notice counts names only and is
  silent in a heavy job. The same critic checked the result: accept after ten
  small edits, all made.

## References

- `scripts/lib.mjs` — `gitCommonDir`; `scripts/presence-checkout.mjs` —
  `leaseKey`, `sameLease`, `sharedTree`; `scripts/commit.mjs` and
  `scripts/presence.mjs` — refusals, `acquire`, `readLeases`;
  `scripts/presence-liveness.mjs` — D-3; `bin/cli/run.mjs` —
  `WAYPOST_HEAVY_SLOT`; `scripts/team-mcp.mjs` — `waypost_inbox`.
- ADR-0006, ADR-0007, ADR-0010; the rule-compliance ADR.

---

*Last updated: 2026-12-22*
