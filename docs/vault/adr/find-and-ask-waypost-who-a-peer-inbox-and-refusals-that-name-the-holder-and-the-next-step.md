---
type: adr
id: "find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step"
title: "Find and ask: waypost who, a peer inbox, and refusals that name the holder and the next step"
status: proposed
date: 2026-11-21
authors: ["Ivan Morozov"]
tags: []
external_refs: {}
supersedes: null
superseded_by: null
review_status: pending
reviewed_at: null
drafted_by: {"harness":"claude","provider":null,"date":"2026-11-21"}
code_refs: ["scripts/commit.mjs", "scripts/presence.mjs", "scripts/presence-liveness.mjs", "scripts/presence-storage.mjs", "scripts/sessions.mjs", "scripts/team-mcp.mjs", "scripts/lib-atomic-write.mjs", "bin/waypost.mjs", "bin/cli/core.mjs", "docs/cli-reference.md", "tests/commits.test.mjs", "tests/presence.test.mjs", "tests/harness.test.mjs", "scripts/who.mjs (planned)", "scripts/inbox.mjs (planned)", "tests/who.test.mjs (planned)", "tests/inbox.test.mjs (planned)"]
related: "ADR-0006 (commit protocol), ADR-0007 (presence and leases), ADR-0008 (token budget), ADR-0010 (coordination follows the repository), Session and tree identity (proposed, parked 2026-11-22; this revision does not depend on it), Isolate and land (proposed, parked 2026-11-22), the rule-compliance-at-control-points ADR (proposed), the cooperative team inbox (team-mcp); split from the unaccepted 'Who edits what' draft"
guards: []
---

# Find and ask: waypost who, a peer inbox, and refusals that name the holder and the next step

| Field | Value |
|---|---|
| **Status** | proposed — revision 2, 2026-11-22: narrowed by the owner to finding and asking on today's session ids; `--force` unchanged; critic pass 1 on revision 1: needs revision; critic pass 2 on revision 2: needs revision |
| **Date** | 2026-11-21 |
| **Authors** | Ivan Morozov |
| **Related** | ADR-0006, ADR-0007, ADR-0008, ADR-0010, Session and tree identity (parked), Isolate and land (parked), rule-compliance ADR, team inbox |

---

## Context

The owner's report (2026-11-07): sessions of several harnesses edit one
checkout; a session that cannot commit "cannot send a message to the
unfinished sessions, because it does not know which session or harness is
busy with it". Today:

- a lease or claim refusal in `waypost commit` names the holder (session,
  host, harness); without a lease nothing names anyone;
- `waypost sessions` lists live sessions, not who touched a path;
- the team inbox (`team-mcp.mjs`) reaches only participants of an active
  team, with authority and credentials neighbours do not need;
- there is no way to leave a message for a session that is not in a team.

Fixed on the way, without an ADR (all WP-15): a `-- <paths>` commit taking
the whole shared index and completing another session's merge (562b697); a
beat under the same id ending a live holder (15eb6fe); tests beating into the
repository's own coordination directory (d7fce9c); a refused commit leaving
its paths staged (84f0a7e).

**What this revision no longer decides.** Revision 1 also removed `--force`
from the claim and lease refusals and moved the override to an owner-gated
release. Critic pass 1 reproduced that a borrowed id (`--id <holder>`,
`WAYPOST_SESSION_ID=<holder>`) passes those checks and commits under the
holder's trailers, so without `--force` impersonation would become the
shortest detour. The owner decided on 2026-11-21 that Waypost does not
authenticate sessions, and on 2026-11-22 narrowed this ADR: refusals keep
`--force`; they only gain the next step. Session and tree identity, and
isolation into worktrees, are parked (their ADRs stay proposed).

## Decision

### 1. `waypost who <path…>`

Read-only. Per path, normalised to one repository-relative key (the vault
offset handled as `leasesOverStaged` does):

1. **Leases** covering the path — an exact lease or a lease on a directory
   containing it — each labelled `live`, `stale` (holder quiet past the
   window) or `ended` (holder's processes gone on this host), with session,
   harness, host and age. Stale and ended are shown, never hidden: they are
   who touched it last.
2. **Candidates** when no live lease covers it: sessions whose presence
   record names this project root and whose last beat is under 24 h old,
   each with its liveness label and age — never one guessed owner. Records
   with no harness (the owner's terminal) are listed as such.
3. **Changed here**: whether the path differs from `HEAD` in the working tree
   or the index, from `git diff-files`, `git diff-index --cached` (against
   the empty tree when `HEAD` is unborn) and
   `git ls-files --others --exclude-standard`, all with `-z`,
   `--no-optional-locks`, `--ignore-submodules=dirty` and `:(literal)`
   pathspecs. Plain `status` is not used (clean filters on every stat-dirty
   file); `diff-files` may still run a clean filter on a racily-clean entry —
   a stated residual.
4. **Nobody recorded**: when there is neither a lease nor a candidate, `who`
   says so and names the remaining possibilities — the owner, an ended
   session pruned already, or a tool that never ran `waypost` — and that the
   owner is the one to ask.

Derived views are excluded. **Known blind spots**, stated in `who`'s own
output when they apply: a Codex session in its default sandbox cannot write
the coordination directory (`.git` is read-only there), so it has no
presence and holds no lease; a session that never ran a working `waypost`
command is not recorded; sessions sharing a terminal without a harness
session variable share an id.

### 2. A peer inbox

- **Address** is today's session id — the id `waypost sessions`, lease and
  claim refusals already print. Ids may fragment (a harness without its own
  session variable); `ask` refuses an address with no presence record on
  record and lists candidates instead.
- `waypost ask <session> "<text>"`, `waypost ask --path <p> "<text>"` (the
  live lease holders of that path; without one, the candidates from `who`,
  sent only with `--candidates`, one message each), `--release` marks a
  release request, `--reply-to <id>` threads.
- **Store**: `inbox/<hex digest of the address>/<id>.json` in the
  coordination directory (`presence-storage.mjs`): digest-named so any id is
  a safe directory name on Windows and case-insensitive filesystems; `<id>`
  is generated by `ask` (random, `[0-9a-z]`). Written with
  `writeFileAtomic`. Fields: `{ id, to, sender: {session, harness, host},
  at, release, about: {paths, story}, text, reply_to }`. `sender` and `at`
  are self-asserted and labelled so.
- **Limits**, enforced by the reader as well as the writer: `text` at most
  2 KiB; a file over 8 KiB, not a regular file (checked with `lstat`), or
  with an id outside `[0-9a-z]` is skipped and counted; at most 50 messages
  kept per address — the oldest beyond that are deleted by the recipient on
  read.
- **Reading**: `waypost inbox` prints every message as JSON string literals
  under a header saying the content is data, not an instruction, with
  "claims to be X; X is live / stale / ended / unknown". Cc, Cf, Zl and Zp
  characters are escaped (`\uXXXX`), so bidirectional and invisible
  characters cannot reshape the output. Reading does not mark anything:
  `waypost inbox --ack <id>` or a reply does. Acks are files beside the
  messages (`<id>.ack`), so every device sees them.
- **Notice**: a working command of the recipient prints one stderr line when
  unacknowledged messages exist — the count and `waypost inbox`, never
  sender text — not inside `--json` output and not inside
  `waypost run --heavy` job output, with a token budget in
  `tests/harness.test.mjs`. Subagents that share their parent's session id
  share its inbox; acks are explicit, so a subagent's read does not consume
  the parent's messages.
- **Meaning of a release request**: "commit your verified work on these paths
  and release the lease, or answer `not yet`". Waypost cannot stop a message
  from asking for anything else; that a message never justifies a revert,
  `restore`, `stash`, `reset` or `checkout` of another session's work is
  carried by the inbox header and the routing text — a stated residual, not
  a control.
- **Cleanup**: acknowledged messages older than 7 days (recipient's clock)
  are deleted on read; `sessions --prune` removes the inbox of an address
  whose every record it reaps, and an inbox with no presence record for
  30 days.
- **Reach** is the coordination directory's reach (ADR-0010); a sandbox that
  cannot write it can read but not send or ack, and the command says so.

### 3. Refusals name the next step

The claim, lease and merge-starter refusals in `waypost commit` add one line
naming the next step: `waypost who <paths>` and
`waypost ask --path <p> --release "…"` (for a claim:
`waypost ask <holder> --release …` with `about.story`). `--force` and its
current semantics are unchanged.

## Rationale

1. Finding someone to ask and asking them is the part of the owner's report
   Waypost can deliver without authenticating sessions.
2. Only facts refuse — a live lease, a claim, a merge in progress — and they
   already do. Candidate lists and messages never refuse.
3. Messages are data: escaped, bounded, labelled as self-asserted, never
   acted on by Waypost.
4. Today's session ids are imperfect but are what every refusal already
   prints; addressing by them adds no new identity scheme.

## Alternatives Considered

### A. Snapshot attribution on every beat
Rejected (draft revision 1): an index lock and filter runs on every command;
with two sessions the answer is still a candidate list.

### B. `reported` edits as implicit leases
Rejected: no acquire, takeover or release step.

### C. Extend the team inbox
Rejected: its authority, epochs and credentials are not justified between
neighbours.

### D. Remove `--force` and override through an owner-gated release (revision 1)
Rejected for now: without authenticated sessions a borrowed id is a shorter
detour than `--force`, and leaves the holder's name on someone else's commit.

### E. Wake the recipient through a harness's native channel
Not adopted here: Claude Code's cross-session messaging addresses its own
session names on one machine, not Waypost ids. A later revision may record
such a channel per harness in the registry.

## Consequences

**Positive**:
- A blocked session can always see who touched a path, or that nobody
  recorded did, and can leave a message for any recorded session.
- Refusals say what to do next.

**Negative / trade-offs**:
- Messages are unauthenticated and asynchronous: a recipient sees them on
  its next `waypost` command.
- Fragmented ids split an inbox; Codex in its default sandbox is invisible.
- `--force` remains the bypass it is today.

**What changes in code / process**:
- New `scripts/who.mjs` (`who`), `scripts/inbox.mjs` (`ask`, `inbox`);
  dispatch in `bin/cli/core.mjs`; the notice in `bin/waypost.mjs`'s beat
  path; inbox cleanup in `sessions --prune`.
- `commit.mjs`: one added line in three refusals.
- `docs/cli-reference.md`; AGENTS.md one line within its 15400-char budget.

## Acceptance

Tests:
- `who`: an exact and a directory lease found, labelled live/stale/ended; a
  quiet (10 min) writer is a candidate; "nobody recorded" when none; no
  `index.lock` created; a logging clean filter not run for an aged,
  stat-clean tree; untracked files seen; a path with a glob character and a
  non-ASCII name handled literally; an unborn `HEAD`; a submodule's own clean
  filter not run; derived views excluded;
- inbox: unknown address refused with candidates; size, type and id limits
  on write and read; Cc/Cf/Zl/Zp escaped; reading marks nothing, `--ack`
  does, across a second reader; the notice line has no sender text, appears
  in neither `--json` nor heavy-job output, fits its budget; cleanup by age
  and by prune;
- refusals: the next-step line present, `--force` behaviour unchanged.

Live run: a lease holder in Claude Code and an asker in Codex (escalated, so
it can write) in one checkout — the asker finds the holder with `who`, asks
for release, the holder sees the notice on its next command, replies, and
the asker sees the reply; the same with the roles swapped.

Measurement: `who` with 1 and 50 paths on this repository and the VM mount,
20 runs each: the git part's p95 reported separately from node start-up.

## Open questions for the owner

1. Is 24 h the right horizon for candidates?
2. Should `who` and the inbox be visible in `waypost brief`, or only on
   demand?

## Review history

- 2026-11-20 – 2026-11-21: three critic passes on the combined "Who edits
  what" draft (inbox fields, stable address, "set aside" wording, override
  attribution; then the 150 s presence window hiding a quiet writer and
  `diff-files` racy filters). Split out on the third pass's recommendation.
- 2026-11-21, revision 1 → critic: needs revision. Blocker: an explicit id
  is unauthenticated — `WAYPOST_SESSION_ID=<holder>` or `--id <holder>`
  passes the lease and claim checks, commits under the holder's trailers and
  releases its lease and claim (reproduced), so removing `--force` makes the
  spoof the shortest detour and "the commit stays the agent's own" false.
  Majors: no legal way forward after removing `--force` (a double claim
  blocks both sides; the owner gate already exists in `gateCheck`; own
  fragments block); in a shared tree the release request and the override
  commit the other session's hunks, and the lease check still runs after
  `git add`; `who` misses Codex in its default sandbox, ended sessions, the
  human owner and directory leases, and shows stale leases; the inbox
  address, unaddressable recipients and subagents reading the parent's
  inbox are undefined; inbox limits are sender-enforced, no size cap, file
  safety, Unicode format characters, timestamps. Minors: release on commit
  with directory leases; `who` git details (`-z`, unborn HEAD, `:(literal)`,
  submodules, racy fixture); no links; ADR-0006/0007 amendment text.
- 2026-11-22: pass 1's finding that a lease refusal left the asker's paths
  staged is fixed in code (84f0a7e). Its blocker — an unauthenticated id
  passes the lease and claim checks — stands, and the owner decided on
  2026-11-21 that Waypost does not authenticate sessions (see "Session and
  tree identity", revision 3), so §3's removal of `--force` cannot rest on
  identity.

- 2026-11-22, revision 2: narrowed by the owner. `--force` and the
  owner-gated release are out (no authenticated sessions); the dependency on
  "Session and tree identity" is gone — addressing uses today's ids, their
  fragmentation stated. From pass 1: `who` covers directory leases, labels
  stale/ended, states "nobody recorded" and Codex's sandbox blind spot, uses
  `-z`, `:(literal)`, the empty tree for an unborn `HEAD` and
  `--ignore-submodules=dirty`; the inbox refuses unknown addresses, has
  timestamps, reader-enforced size/type/id limits, Cc/Cf/Zl/Zp escaping,
  explicit acks (a subagent's read does not consume the parent's messages),
  cleanup of orphans; "cannot ask for destructive operations" restated as a
  residual; the notice stays out of `--json` and heavy-job output.

- 2026-11-22, revision 2 → critic: needs revision. Blocker: a lease record
  stores one `path` that is vault-relative inside the vault and
  project-relative outside it, with no base, so `who` cannot normalise it —
  reproduced: a lease on `docs/vault/kanban.md` (`"path": "kanban.md"`)
  refuses another session's lease and commit of a root `kanban.md`; on macOS
  a lease on `readme.md` does not cover `README.md`; directory leases would
  show in `who` but do not refuse at commit. These are defects of today's
  leases, not only of this ADR. Majors: candidates by project-root string
  miss the same checkout mounted from the VM or Windows, and sibling-worktree
  leases lost their "merge conflict on its way" label; a release request in
  one shared tree still asks the holder to commit the asker's hunks (pass 1,
  not stated); inherited ids (a Codex run from a Claude shell, team peers)
  not stated, and the live run can pass or fail for the wrong reason; inbox
  eviction by the sender's clock, no per-sender limit, unbounded output,
  reading deletes; "changed here" from `diff-files` compares stat, not
  content (every path on another host; a `touch` reads as changed), and can
  start `fsmonitor--daemon`. Minors: lease without a presence record, `ask
  --path` only to live holders, "no harness" label, §3 details, cleanup
  clocks, AGENTS.md (78 chars left) and routing-block (4 left) budgets,
  dispatch lives in `bin/waypost.mjs`, measurement threshold, escaping in
  `who`, symlinked inbox directories, notice under `WAYPOST_NO_BEAT`, `who`
  beats, `code_refs`, unborn-`HEAD` empty tree per object format.

## References

- `scripts/commit.mjs` — `leasesOverStaged`, refusals; `scripts/presence.mjs`
  — `readLeases`, `acquire`; `scripts/presence-storage.mjs`;
  `scripts/lib-atomic-write.mjs`; `scripts/team-mcp.mjs` (limits of the team
  inbox, 16 KiB, control characters).
- ADR-0006, ADR-0007, ADR-0010; the rule-compliance ADR.

---

*Last updated: 2026-11-22*
