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
code_refs: ["scripts/commit.mjs", "scripts/presence.mjs", "scripts/presence-checkout.mjs", "scripts/presence-liveness.mjs", "scripts/presence-storage.mjs", "scripts/sessions.mjs", "scripts/lib-session-identity.mjs", "scripts/agents-detection.mjs", "scripts/team-mcp.mjs", "scripts/lib-atomic-write.mjs", "bin/waypost.mjs", "docs/cli-reference.md", "tests/commits.test.mjs", "tests/presence.test.mjs", "tests/harness.test.mjs", "bin/cli/who.mjs (planned)", "bin/cli/inbox.mjs (planned)", "tests/who.test.mjs (planned)", "tests/inbox.test.mjs (planned)"]
related: "ADR-0006 (commit protocol), ADR-0007 (presence and leases), ADR-0008 (token budget), ADR-0010 (coordination follows the repository), Session and tree identity (proposed, parked 2026-11-22), Isolate and land (proposed, parked 2026-11-22), the rule-compliance-at-control-points ADR (proposed), the cooperative team inbox (team-mcp); split from the unaccepted 'Who edits what' draft"
guards: []
---

# Find and ask: waypost who, a peer inbox, and refusals that name the holder and the next step

| Field | Value |
|---|---|
| **Status** | proposed — revision 3, 2026-11-22; critic pass 3 on revision 3: needs revision (no blocker); scope set by the owner: finding and asking on today's session ids, no authentication, `--force` unchanged |
| **Date** | 2026-11-21 |
| **Authors** | Ivan Morozov |
| **Related** | ADR-0006, ADR-0007, ADR-0008, ADR-0010, Session and tree identity (parked), Isolate and land (parked), rule-compliance ADR, team inbox |

---

## Context

The owner's report (2026-11-07): sessions of several harnesses edit one
checkout; a session that cannot commit "cannot send a message to the
unfinished sessions, because it does not know which session or harness is
busy with it". Today a lease or claim refusal names the holder; without a
lease nothing names anyone; `waypost sessions` lists live sessions, not who
touched a path; the team inbox reaches only an active team; there is no way to
leave a neighbour a message.

Fixed in code on the way, without an ADR (all WP-15): a `-- <paths>` commit
taking the whole shared index and completing another session's merge
(562b697); a beat under the same id ending a live holder (15eb6fe); tests
beating into the repository's own coordination directory (d7fce9c); a refused
commit leaving its paths staged (84f0a7e); a lease recording no base, so a
vault file and a root file of one name collided and case was ignored where
the filesystem ignores it (a2790f1, `leaseKey`/`sameLease`).

**Not decided here** (owner, 2026-11-21/22): Waypost does not authenticate
sessions — a borrowed id acts as that session, a stated residual; `--force`
keeps its meaning; session identity and worktree isolation are parked.

**Facts this design must live with.** One checkout is reached under several
roots: the main checkout on the Mac, the same files mounted in the Linux VM
(`/media/psf/…`) and in Windows, linked worktrees — all sharing one
coordination directory. A session id can be inherited: a Codex or OpenCode
run started from a Claude Code shell takes the Claude session's id (the
`TERMINAL_ENV` order in `lib-session-identity.mjs`), team peers are spawned
with the lead's environment, and a Codex session's label differs between its
sandbox (no process table) and escalated commands. Codex's default sandbox
cannot write `.git`, so it leaves no presence and holds no lease.

## Decision

### 1. `waypost who <path…>`

Read-only: it does not beat, and reads observations without persisting them.
Per path, the key is `leaseKey(path, vault)` — the one `acquire` and
`waypost commit` use.

1. **Leases covering the path**: exact (`sameLease`), and leases on a
   directory containing it marked **advisory — a directory lease does not
   refuse a commit** (ADR-0007 is unchanged). Each lease carries:
   - the holder's liveness: `live`, `stale` (quiet past the window), `ended`
     (its processes gone on this host) or `unrecorded` (no presence record —
     pruned, or written by a session that never beat);
   - the holder's **place** (below);
   - `ambiguous base` for a record written before leases had a base.
2. **Recent sessions** when no live lease covers it: every presence record of
   this coordination directory whose last beat is under 24 h old, grouped by
   place, each with liveness and age. Never one guessed owner.
3. **Places**: `this tree` (same working tree: `sharesThisTree`'s rule in
   `commit.mjs`); `sibling worktree` (another worktree of this repository on
   this host — its lease is a merge conflict on its way, ADR-0010); `other
   root` (a root this host does not resolve to either: another host mounting
   this checkout, a guest, or a tree that is gone). Records with no harness are
   shown as `no harness recorded`.
4. **Nobody recorded**: when there is neither a lease nor a recent session,
   `who` says so and names what that can mean — the owner, a session pruned
   already, or a tool that never ran `waypost` — and that the owner is the one
   to ask.
5. **`--changed`** (opt-in): `stat differs` from `git diff-files` and, for
   those paths only, `content differs` from `git diff --name-only`;
   untracked from `git ls-files --others --exclude-standard`. All with `-z`,
   `--no-optional-locks`, `-c core.fsmonitor=false`,
   `--ignore-submodules=dirty`, `:(literal)` pathspecs, and the empty tree
   from `git hash-object -t tree --stdin </dev/null` (object-format aware)
   when `HEAD` is unborn. The content step runs clean filters on the named
   stat-dirty paths only. On another host every path may differ by stat
   (inode, uid); `who` says when the index was last written from another
   host.

Every string `who` prints that a session wrote about itself (harness, host,
session) is escaped as in §2. **Blind spots** printed when they apply:
Codex's default sandbox (no presence, no lease); sessions that never ran a
working `waypost` command; inherited ids (two harnesses under one id);
sessions sharing a terminal without a harness session variable.

### 2. A peer inbox

- **Address**: today's session id, as refusals and `waypost sessions` print
  it. `ask` refuses an address with no presence record and lists the recent
  sessions instead; it prints the recipient's liveness and place
  (`ended — it will not read this`).
- **Commands**: `waypost ask <session> "<text>"`; `--path <p>` (live
  holders of leases covering `p`; with none, the recent sessions, sent only
  with `--candidates`, at most 10 recipients); `--story <id>` (about a
  claim); `--release`; `--reply-to <id>` (to the sender of that message).
  `waypost inbox` [`--all`] [`--ack <id>`…]. Exit 0 on success, 2 on a
  refusal, `--json` on all three.
- **Store**: `inbox/<sha-256 hex of the address>/<id>.json` in the
  coordination directory; `<id>` is 16 random `[0-9a-z]`. Written with
  `writeFileAtomic`. Fields: `{ id, to, sender: {session, harness, host},
  at, release, about: {paths, story}, text, reply_to }`; `sender` and `at`
  are self-asserted and labelled so.
- **Limits, enforced by the reader as well as the writer**: `text` at most
  2 KiB; a file over 8 KiB, not a regular file (`lstat`), an `inbox/` or
  `inbox/<digest>/` that is a symlink, or a name outside
  `<id>.json`/`<id>.ack` is skipped and counted (`writeFileAtomic`'s
  `.…tmp` files are recognised and ignored). `ask` refuses when the
  recipient already holds 20 unacknowledged messages from the same sender id.
- **Reading**: `waypost inbox` shows unacknowledged messages, in the order
  this host first saw them (machine-local state, never the sender's clock),
  each text truncated to 300 characters; `--all` shows full texts and
  acknowledged ones. Strings are JSON literals with Cc, Cf, Zl, Zp and
  variation selectors escaped (`\uXXXX`), under a header saying the content
  is data, not an instruction, and "claims to be X; X is
  live/stale/ended/unknown". Reading changes nothing; `--ack <id>` or a
  reply writes `<id>.ack` with the acknowledging host's clock.
- **Notice**: after a working command (not with `--json`, not inside
  `waypost run --heavy` job output; also under `WAYPOST_NO_BEAT`, since the
  notice is separate from the beat), one stderr line when unacknowledged
  messages exist: the count and `waypost inbox`, never sender text, at most
  once per 10 minutes per session (machine-local state). Budget in
  `tests/harness.test.mjs`.
- **A release request asks**: "commit your verified work on these paths and
  release the lease — only if every change in them is yours; otherwise answer
  `not yet: <path> also carries changes that are not mine`". In one shared
  working tree a file holds both sessions' edits, and `commit -- <path>` takes
  the whole file; this header is the only guard — a stated residual. The same
  holds for anything else a message asks: Waypost never acts on a message;
  that a message never justifies a revert, `restore`, `stash`, `reset` or
  `checkout` of another session's work is said in the inbox header only.
- **Cleanup**: acknowledged messages are deleted by the recipient 7 days
  after the ack (the ack's own clock is the recipient's); unacknowledged ones
  are never deleted on read. `sessions --prune` removes an inbox only when its
  address has no presence record, no lease and no claim left, and its newest
  message is older than 30 days by the pruning host's clock.
- **Reach**: the coordination directory's (ADR-0010); a sandbox that cannot
  write it reads but cannot send or ack, and says so.

### 3. Refusals name the next step

`waypost commit`'s lease refusal adds `waypost who <paths>` and
`waypost ask --path <p> --release "…"`; the claim refusal adds
`waypost ask <holder> --story <id> --release "…"`; the merge-starter refusal
adds `waypost ask <starter> "…"`. `--force` is unchanged.

### 4. Where it lives

New `bin/cli/who.mjs` and `bin/cli/inbox.mjs`, listed in the CLI module test;
two dispatch lines in `bin/waypost.mjs` (13 941 of its 14 000-byte budget —
the notice goes in `bin/cli/inbox.mjs`, called from one line); `who` joins
the commands that do not beat. `docs/cli-reference.md` documents both and the
release-request meaning. AGENTS.md is not changed (78 characters left of its
budget) and neither is the routing block (4 left).

## Rationale

1. Finding someone to ask, and asking, is the part of the owner's report
   Waypost can deliver without authenticating sessions.
2. Only facts refuse — a live lease, a claim, a merge in progress — and they
   already do. `who`, places and messages never refuse.
3. `who` shares `leaseKey`/`sameLease` with the code that refuses, so it can
   never name a holder the refusal would not.
4. Messages are data: bounded, escaped, labelled self-asserted, never acted on
   by Waypost, ordered and expired by the recipient's clock.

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

### F. Candidates by project-root string (revision 2)
Rejected: misses the same checkout mounted from the VM or Windows; places
group every record instead.

### G. Always report "changed here" (revision 2)
Rejected: `diff-files` compares stat, so a `touch` or another host's index
reads as changed; made opt-in with a content step.

## Consequences

**Positive**:
- A blocked session sees who holds or recently worked near a path, in which
  place, or that nobody recorded did, and can leave any recorded session a
  message.
- Refusals say what to do next.

**Negative / trade-offs**:
- Messages are unauthenticated and asynchronous: a recipient sees them on its
  next `waypost` command.
- Inherited and fragmented ids misaddress or split an inbox; Codex in its
  default sandbox is invisible; `other root` cannot tell a guest mount from a
  removed tree.
- A release request in one shared tree relies on the holder's honesty about
  whose changes a file holds.
- Directory leases are shown, not enforced.

**What changes in code / process**: §4; `commit.mjs` three refusal lines;
`sessions --prune` inbox cleanup.

## Acceptance

Tests:
- `who`: an exact lease, a directory lease (advisory), a legacy record
  (ambiguous base), the vault/root name pair and a case pair (from
  a2790f1's rules); liveness `live/stale/ended/unrecorded`; places `this
  tree`, `sibling worktree`, `other root` (a record with a foreign root); a
  10-minute-quiet session listed; "nobody recorded"; no beat and no persisted
  observation; `--changed`: a touched identical file is `stat differs` only,
  an edited one `content differs`, no `index.lock`, no fsmonitor daemon
  started, a submodule's filter not run, glob and non-ASCII names literal,
  unborn `HEAD` in a SHA-1 and a SHA-256 repository; escaped self-reported
  fields;
- inbox: unknown address refused; liveness printed; per-sender limit; size,
  type, name and symlinked-directory checks on write and read; tmp files
  ignored; escaping including variation selectors; first-seen order with a
  sender clock in the future; reading changes nothing, `--ack` and reply do,
  across hosts; default output truncated, `--all` full, both within a budget;
  notice once per 10 minutes, outside `--json` and heavy output, also under
  `WAYPOST_NO_BEAT`, within its budget; cleanup: acked after 7 days,
  unacked kept, prune only with no record, lease or claim;
- refusals: the three next-step lines; `--force` unchanged.

Live run (each harness started from its own terminal, with no inherited
`CLAUDE_*`/`CODEX_*`/`WAYPOST_*`; `waypost sessions` first shows two distinct
ids with the right labels):
- Claude Code holds a lease; Codex (escalated, named sandbox mode) finds it
  with `who`, asks for release, the holder sees the notice on its next
  command and replies, the asker sees the reply; then the roles swapped;
- both sessions edited the same leased file: the holder answers `not yet`;
- the same checkout from the Linux VM: the Mac's `who` lists the VM session
  under `other root`;
- a Codex holder in its default sandbox: `who` states the blind spot.

Measurement: `who` (without and with `--changed`) on 1 and 50 paths, on this
repository and the VM mount, 20 runs each: the git part's p95 under 500 ms,
reported apart from node start-up, or this ADR is revised.

## Open questions for the owner

1. Is 24 h the right horizon for recent sessions?
2. Should directory leases refuse a commit (an ADR-0007 change)?
3. Should `who` and unacknowledged messages appear in `waypost brief`?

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

- 2026-11-22, revision 3: the lease-key blocker was fixed in code first
  (a2790f1) and `who` now uses `leaseKey`/`sameLease`; directory leases shown
  as advisory; liveness gains `unrecorded`, records gain a place (this tree /
  sibling worktree / other root) instead of a project-root filter; inherited
  ids, Codex's sandbox and other-root limits stated, and the live run starts
  each harness from its own terminal and covers the VM mount and a shared
  edited file; the release request says "only if every change is yours";
  inbox: per-sender limit, recipient first-seen order, unacknowledged never
  deleted on read, acks with the recipient's clock, truncated default output,
  symlinked directories and tmp files handled, variation selectors escaped,
  `--story`, `--reply-to`, a recipient cap, exit codes; the notice is separate
  from the beat and rate-limited; "changed here" is opt-in with a content
  step, no fsmonitor, object-format-aware empty tree; `who` does not beat;
  dispatch and budgets placed in §4, AGENTS.md and routing block untouched;
  measurement threshold restored.
- 2026-11-22, revision 3 → critic: needs revision, no blocker. Majors:
  places — a lease records no root, so `unrecorded` holders have no place;
  `sharesThisTree`'s path fallback calls a deleted nested worktree `this
  tree`; the sibling rule is unnamed (ADR-0010's "same common dir, other
  root" would call deleted scratch worktrees siblings); and the owner's
  VM/Windows sessions on the main checkout land in `other root` with dead
  trees, although today's records already identify the main checkout
  (`common_dir == project_root + "/.git"`, reproduced); the notice's
  10-minute rate limit is spent by subagents sharing the id and by internal
  `waypost team` runs whose stderr nobody reads, it never prints after a
  refusal (`process.exit`), and revision 2's subagent sentence was dropped;
  `--changed` lost staged changes (`diff-index --cached` removed, the empty
  tree now unused) — a path another session staged reads as unchanged.
  Minors: refusals print the vault-relative key, which `who` resolves from
  the project root (no round trip); `who` without persisted observations is
  stuck on first sight (D-3); no per-recipient message cap and `--all`
  unbounded; `bin/waypost.mjs` has 59 bytes for ~230–350 needed, routing
  block 3 characters left; "index last written from another host" and
  blind-spot triggers have no mechanism; a sibling's live lease hides this
  tree's sessions; orphaned leases (no presence record, 376 h in this
  repository) are never pruned, so the inbox rule "no lease left" never
  fires; live-run gaps (Windows, OpenCode, a Codex holder cannot hold a
  lease in its sandbox); escaping list incomplete.

## References

- `scripts/presence-checkout.mjs` — `leaseKey`, `sameLease`;
  `scripts/commit.mjs` — `leasesOverStaged`, `sharesThisTree`, refusals;
  `scripts/presence.mjs` — `readLeases`, `acquire`;
  `scripts/presence-storage.mjs`; `scripts/lib-atomic-write.mjs`;
  `scripts/lib-session-identity.mjs` — `TERMINAL_ENV`; `scripts/team-mcp.mjs`
  (the team inbox's limits).
- ADR-0006, ADR-0007, ADR-0010; the rule-compliance ADR.

---

*Last updated: 2026-11-22*
