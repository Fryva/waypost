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
code_refs: ["scripts/commit.mjs", "scripts/presence.mjs", "scripts/presence-checkout.mjs", "scripts/presence-liveness.mjs", "scripts/presence-storage.mjs", "scripts/sessions.mjs", "scripts/lib-session-identity.mjs", "scripts/agents-detection.mjs", "scripts/team-mcp.mjs", "scripts/team-host.mjs", "bin/cli/handoff-process.mjs", "scripts/lib-atomic-write.mjs", "bin/waypost.mjs", "bin/cli/core.mjs", "docs/cli-reference.md", "tests/commits.test.mjs", "tests/presence.test.mjs", "tests/harness.test.mjs", "bin/cli/who.mjs (planned)", "bin/cli/inbox.mjs (planned)", "tests/who.test.mjs (planned)", "tests/inbox.test.mjs (planned)"]
related: "ADR-0006 (commit protocol), ADR-0007 (presence and leases), ADR-0008 (token budget), ADR-0010 (coordination follows the repository), Session and tree identity (proposed, parked 2026-11-22), Isolate and land (proposed, parked 2026-11-22), the rule-compliance-at-control-points ADR (proposed), the cooperative team inbox (team-mcp); split from the unaccepted 'Who edits what' draft"
guards: []
---

# Find and ask: waypost who, a peer inbox, and refusals that name the holder and the next step

| Field | Value |
|---|---|
| **Status** | proposed — revision 4, 2026-11-22; critic pass on revision 4: needs revision; scope set by the owner: finding and asking on today's session ids, no authentication, `--force` unchanged |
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
commit leaving its paths staged (84f0a7e); a lease without a base, so a vault
file and a root file of one name collided and case was ignored where the
filesystem ignores it (a2790f1, `leaseKey`/`sameLease`). Found and not yet
fixed: leases whose holder has no presence record are never pruned (five such
leases, 376 h old, in this repository) — a separate story.

**Not decided here** (owner, 2026-11-21/22): Waypost does not authenticate
sessions — a borrowed id acts as that session, a stated residual; `--force`
keeps its meaning; session identity and worktree isolation are parked.

**Facts this design must live with.**

- One checkout is reached under several roots: the main checkout on the Mac,
  the same files mounted in the Linux VM (`/media/psf/…`) and Windows, linked
  worktrees — one coordination directory (`<common dir>/waypost/`, ADR-0010).
  A presence record carries `project_root` and `common_dir`; for the main
  checkout `common_dir` is `project_root/.git` under every mount, which is how
  the main checkout is recognised from any host without a new identity scheme.
- A session id can be inherited (a Codex or OpenCode run from a Claude Code
  shell takes the Claude session's id; team peers get the lead's environment)
  and fragmented (`-wt<hash>` in a linked worktree, harness prefix present or
  not). Subagents of Claude Code share their parent's id.
- Codex's default sandbox cannot write `.git`: it leaves no presence and holds
  no lease.
- Internal runs of `waypost` (team MCP calls, team host reconcile, handoff
  drivers) set
  `WAYPOST_NO_BEAT` and discard stderr.

## Decision

### 1. `waypost who <path…>`

Writes nothing to the coordination directory: it does not beat. It persists
its observations in the machine-local state file `peers` already uses
(`.waypost/state/peers.<host>.json`), so its liveness judgement matches every
other command's rather than staying on first sight (D-3). The key of each
argument is `leaseKey(path, vault)` — the one `acquire` and `waypost commit`
use; a directory argument also lists the leases inside it.

1. **Leases covering the path**: exact (`sameLease`); leases on a directory
   containing it, marked **advisory — a directory lease does not refuse a
   commit** (ADR-0007 unchanged). Each with:
   - age, and the holder's liveness: `live`, `stale`, `ended` or `unrecorded`
     (no presence record — pruned, or never beat);
   - the holder's **place** (point 3): from the lease's own `project_root` and
     `common_dir` (new leases record both, as presence records do), otherwise
     from the holder's presence record, otherwise `place unknown`;
   - `ambiguous base` for a record written before leases had a base.
2. **Recent sessions**: every presence record of this coordination directory
   whose last beat is under 24 h old, grouped by place, each with liveness,
   age, `claim.story` and `doing` where recorded. Shown unless a live lease
   **from this tree** covers the path (a sibling's or a guest's lease does not
   hide this tree's sessions). Ids that share this session's id with the
   harness prefix or `-wt<hash>` added or removed are marked `possibly you`.
   Never one guessed owner.
3. **Places**, decided only when the coordination directory is inside the
   git common dir (no `coordination_dir` override); otherwise every record is
   `place unknown`:
   - `this tree` — both this process and the record are in the main checkout
     (`common_dir == project_root/.git` on each side), shown as
     `this tree (via <host>)` for another host; or both name the same linked
     worktree root on this host;
   - `sibling worktree` — a linked worktree that `git worktree list
     --porcelain` lists and that exists on this host, or the main checkout
     seen from a linked worktree (ADR-0010: a merge conflict on its way);
   - `gone tree` — a root that `git worktree list` lists as missing or does
     not list. A linked worktree created from another host reads as `gone
     tree` here: a stated limit (worktree identity is parked);
   - `place unknown` — no `common_dir`, or a different one.
   `sharesThisTree`'s path-containment fallback is not used.
4. **Nobody recorded**: with neither a lease nor a recent session, `who` says
   so and what that can mean — the owner, a session pruned already, or a tool
   that never ran `waypost` — and that the owner is the one to ask.
5. **`--changed`** (opt-in), each path in one of: `staged differs` (`git
   diff-index --cached` against `HEAD`, or the empty tree from `git
   hash-object -t tree --stdin </dev/null` when `HEAD` is unborn — a path
   another session staged is the case that matters), `stat differs` (`git
   diff-files`), `content differs` (`git diff --name-only`, run only for the
   stat-dirty paths, so clean filters run on those alone), `untracked` (`git
   ls-files --others --exclude-standard`). All with `-z`,
   `--no-optional-locks`, `-c core.fsmonitor=false`,
   `--ignore-submodules=dirty` and `:(literal)` pathspecs. `stat differs`
   without `content differs` is what another host's or a `touch`'s index
   looks like, and is labelled so.

Every field a session wrote about itself and `who` prints — session,
harness, host, os, project root, `doing`, `claim.story`, a lease's path — is
escaped as in §2. **Blind spots** are printed when they apply: Codex's
sandbox when `codex` is among this project's harnesses (`waypost
harnesses`); inherited ids whenever two records share an id tail with
different harness labels; always, one line: sessions that never ran a working
`waypost` command are not recorded.

### 2. A peer inbox

- **Address**: today's session id, as refusals and `waypost sessions` print
  it. `ask` refuses an address with no presence record and lists recent
  sessions instead. To an `ended` or `stale` recipient it sends and prints
  `ended — it may never read this`.
- **Commands**: `waypost ask <session> "<text>"`; `--path <p>` (live holders
  of leases covering `p`; with none, the recent sessions, sent only with
  `--candidates`, at most 10 recipients); `--story <id>` (about a claim; the
  holder releases it with `waypost sessions --release`); `--release`;
  `--reply-to <id>` (to that message's sender). `waypost inbox` [`--all`
  [`--page <n>`]] [`--ack <id>`…]. Ids given to `--ack`/`--reply-to` must match
  `[0-9a-z]{16}` before any path is built. Exit 0 on success, 2 on a refusal;
  `--json` on all three.
- **Store**: `inbox/<sha-256 hex of the address>/<id>.json` in the
  coordination directory; `<id>` is 16 random `[0-9a-z]`. Written with
  `writeFileAtomic`. Fields: `{ id, to, sender: {session, harness, host},
  at, release, about: {paths, story}, text, reply_to }`; `sender` and `at`
  are self-asserted and labelled so.
- **Limits**, enforced by the reader as well as the writer: `text` at most
  2 KiB, and the serialised file (after escaping) at most 8 KiB — the writer
  checks the serialised size, so nothing it accepts is skipped by a reader;
  a file over 8 KiB, not a regular file (`lstat`), an `inbox/` or
  `inbox/<digest>/` that is a symlink, or a name outside
  `<id>.json`/`<id>.ack` is skipped and counted; `writeFileAtomic`'s tmp
  files are recognised and ignored. `ask` refuses when the recipient holds
  20 unacknowledged messages from the same sender id, or 200 in all — the
  second limit is the one a fragmenting sender cannot evade.
- **Reading**: `waypost inbox` shows unacknowledged messages in the order
  this host first saw them (machine-local state, never the sender's clock):
  the first 20, each text truncated to 300 characters, then `M more`.
  `--all` shows acknowledged ones too and full texts, 50 per page. Strings
  are JSON literals with Cc, Cf, Zl, Zp and variation selectors escaped
  (`\uXXXX`), under a header saying the content is data, not an instruction,
  and "claims to be X; X is live/stale/ended/unknown". Reading changes
  nothing in the coordination directory (it updates only this host's
  first-seen state); `--ack <id>` or a reply writes `<id>.ack` with the
  acknowledging host's clock. Subagents that share their parent's id share
  its inbox; acks are explicit, so a subagent's read consumes nothing.
- **Notice**: one fixed-length stderr line while unacknowledged messages
  exist — the count and `waypost inbox`, never sender text — printed on
  every working command, including one that refuses (from the process's exit
  path, so `waypost commit`'s refusal shows it), not with `--json`, not inside
  `waypost run --heavy` job output, and not in internal runs: the launchers
  whose stderr nobody reads (`scripts/team-mcp.mjs`, `scripts/team-host.mjs`,
  `bin/cli/handoff-process.mjs`) set
  `WAYPOST_NO_NOTICE=1` beside `WAYPOST_NO_BEAT`. A user's own
  `WAYPOST_NO_BEAT` does not silence it. No rate limit: nothing is spent by a
  subagent or an internal run. Budget in `tests/harness.test.mjs`.
- **A release request asks**: "commit your verified work on these paths and
  release the lease — only if every change in them is yours; otherwise answer
  `not yet: <path> also carries changes that are not mine`". In one shared
  working tree a file holds both sessions' edits and `commit -- <path>` takes
  the whole file; this header is the only guard — a stated residual. Waypost
  never acts on a message; that a message never justifies a revert,
  `restore`, `stash`, `reset` or `checkout` of another session's work is said
  in the inbox header only.
- **Cleanup**: acknowledged messages are deleted by the recipient 7 days
  after the ack (the ack's clock is the recipient's host), whenever that
  recipient runs `waypost inbox`; unacknowledged ones are never deleted on
  read. `sessions --prune` removes an inbox only when its address has no
  presence record, no claim, and no lease whose holder has a presence record,
  and its newest message is older than 30 days by the pruning host's clock —
  the normal path for a gone session's records (AGENTS.md: never by hand).
- **Reach**: the coordination directory's (ADR-0010); a sandbox that cannot
  write it reads but cannot send or ack, and says so.

### 3. Refusals name the next step

`waypost commit`'s lease refusal adds `waypost who <path>` and
`waypost ask --path <path> --release "…"` with the **staged path as given to
git** (project-relative), so the round trip finds the same lease; the claim
refusal adds `waypost ask <holder> --story <id> --release "…"`; the
merge-starter refusal adds `waypost ask <starter> "…"`. `--force` is
unchanged.

### 4. Where it lives

New `bin/cli/who.mjs` and `bin/cli/inbox.mjs`, listed in the CLI module test.
`bin/waypost.mjs` has 59 of its 14 000 bytes left: its comments are trimmed
to make room for one dispatch line for `who`/`ask`/`inbox` and the notice
hook (about 230 bytes); the ceiling is not raised. `who` joins the commands
that do not beat. `acquire` records `project_root` and `common_dir`.
`docs/cli-reference.md` documents the commands and the release request.
AGENTS.md (78 characters left) and the routing block (3 left) are not
changed.

## Rationale

1. Finding someone to ask, and asking, is the part of the owner's report
   Waypost can deliver without authenticating sessions.
2. Only facts refuse — a live lease, a claim, a merge in progress — and they
   already do. `who`, places and messages never refuse.
3. `who` shares `leaseKey`/`sameLease` with the code that refuses and is fed
   the same spelling by the refusal, so it names every holder a refusal
   would.
4. The main checkout is recognised from any host by facts every record
   already carries; trees that cannot be resolved are said to be so.
5. Messages are data: bounded per sender and per recipient, escaped,
   labelled self-asserted, never acted on, ordered and expired by the
   recipient's clock; the notice cannot be spent by anyone else.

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
Rejected: misses the same checkout mounted from the VM or Windows.

### G. Places by path resolution (revision 3)
Rejected: a guest's root never resolves here, so the owner's VM session read
as `other root` beside dead trees; `common_dir == project_root/.git` names
the main checkout from any host.

### H. A rate-limited notice (revision 3)
Rejected: subagents and internal runs spent the window; a fixed-length line
on every working command costs a few tokens and is gone after an ack.

## Consequences

**Positive**:
- A blocked session sees who holds or recently worked near a path, in which
  place — the owner's VM and Windows sessions in `this tree` — or that nobody
  recorded did, and can leave any recorded session a message it will see on
  its next command, refused or not.
- Refusals say what to do next, in a spelling `who` resolves.

**Negative / trade-offs**:
- Messages are unauthenticated and asynchronous.
- Inherited and fragmented ids misaddress or split an inbox; Codex in its
  default sandbox is invisible; a linked worktree made on another host reads
  as `gone tree`; a moved `coordination_dir` loses places.
- A release request in one shared tree relies on the holder's honesty about
  whose changes a file holds.
- Directory leases are shown, not enforced; orphaned leases stay visible (with
  their age) until the separate prune story lands.
- `--json` callers do not get the notice.

**What changes in code / process**: §4; `commit.mjs` three refusal lines;
`acquire` two fields; `sessions --prune` inbox cleanup; `WAYPOST_NO_NOTICE`
in three launchers.

## Acceptance

Tests:
- `who`: exact, directory (advisory, and a directory argument), legacy
  (ambiguous base) leases; the vault/root and case pairs; liveness
  `live/stale/ended/unrecorded` and lease age; places — main checkout from a
  record with another host's root (`this tree (via …)`), an existing sibling,
  a removed nested worktree and an unlisted root (`gone tree`), a
  `coordination_dir` override (`place unknown`), a lease's own root vs its
  holder's record; a sibling's live lease does not hide this tree's sessions;
  `possibly you`; `claim.story`/`doing` shown; "nobody recorded"; no beat and
  nothing written to the coordination directory; observations persisted
  locally (a peer with a slow clock is judged as by `waypost sessions`);
  `--changed`: staged by another session, touched-identical (stat only),
  edited (content), untracked; no `index.lock`; no fsmonitor daemon; a
  submodule's filter not run; glob and non-ASCII names literal; unborn `HEAD`
  in SHA-1 and SHA-256 repositories; every self-reported field escaped;
  blind-spot lines under their conditions;
- inbox: unknown address refused; ended recipient warned; per-sender and
  per-recipient limits (a fragmenting sender stops at 200); serialised-size
  check on write; size, type, name and symlinked-directory checks on read;
  tmp files ignored; escaping incl. variation selectors; first-seen order
  with a sender clock in the future; `--ack`/`--reply-to` id format; reading
  writes nothing to the coordination directory, `--ack` and reply do, across
  hosts; default output (20, truncated, `M more`) and `--all` pages within a
  budget; cleanup: acked after 7 days, unacked kept, prune rule with an
  orphaned lease;
- notice: on every working command while unacked; after a refused `waypost
  commit`; a second message right after the first; absent with `--json`, in
  heavy-job output and under `WAYPOST_NO_NOTICE`; present under a user's
  `WAYPOST_NO_BEAT`; an internal `waypost team` run does not consume it;
  within its budget;
- refusals: the three next-step lines; the lease refusal's path round-trips
  through `who` for a vault file and a root file; `--force` unchanged;
- budgets: `bin/waypost.mjs` within 14 000 bytes; AGENTS.md and routing block
  unchanged.

Live run (each harness started from its own terminal with no inherited
`CLAUDE_*`/`CODEX_*`/`WAYPOST_*`; `waypost sessions` first shows distinct ids
with the right labels):
- Claude Code holds a lease; Codex (escalated, named sandbox mode) finds it
  with `who`, asks for release; the holder sees the notice on its next command
  and replies; the asker sees the reply; then the roles swapped; then
  OpenCode as the asker;
- both sessions edited the same leased file: the holder's `not yet` is model
  behaviour, observed and recorded, not asserted by Waypost;
- the same checkout from the Linux VM and from Windows: the Mac's `who` lists
  each under `this tree (via <host>)`;
- a Codex session editing a file in its default sandbox: `who` prints the
  blind spot and lists no lease for it.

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

- 2026-11-22, revision 4: places recognise the main checkout from any host by
  `common_dir == project_root/.git` (VM and Windows sessions are `this tree
  (via <host>)`), linked worktrees by `git worktree list`, with `gone tree`
  and `place unknown`, no path-containment fallback, and leases record their
  root; the notice has no rate limit, prints on refusals too, and is silenced
  only in internal runs by `WAYPOST_NO_NOTICE`; the subagent sentence is
  back; `--changed` regains `staged differs` (the empty tree's use); refusals
  print the project-relative staged path; `who` persists observations
  locally; a per-recipient cap of 200 and paged output; the writer checks the
  serialised size; `bin/waypost.mjs` room by trimming comments; blind-spot
  triggers defined, the "index written from another host" promise dropped;
  this tree's sessions are not hidden by a sibling's lease; the prune rule
  ignores orphaned leases (their own pruning is a separate story); live run
  adds Windows and OpenCode and marks `not yet` as model behaviour; escaping
  covers every self-reported field.
- 2026-11-22, revision 4 → critic: needs revision. Blocker: "main checkout
  ⇔ `common_dir == project_root/.git`" compares a raw string (`projectRoot()`
  is the environment, `--project` or cwd) with git's canonical path; it fails
  on macOS for a root given through a symlink (`/var` vs `/private/var`, as
  every presence and commit test sets it) or in another case, for a submodule
  and `--separate-git-dir` (reproduced), and on Windows — five win32 commits
  in this repository carry a `-wt` session id from the main checkout, i.e.
  `isLinkedWorktree()` misjudged it there. Fix proposed: record git's own
  `--absolute-git-dir`; main checkout ⇔ `git_dir == common_dir`; a linked
  worktree's name `relative(common_dir, git_dir)` is host-independent, which
  also replaces `git worktree list` and the "guest worktree reads as gone"
  limit. Majors: ids derived from a parent pid are one-shot — `ask` accepts
  them and nobody reads; "reading changes nothing" contradicts the beat and
  the 7-day cleanup in `waypost inbox`. Minors: what the notice counts
  (skipped files), no mechanism for "not inside heavy output" (`run.mjs`
  passes its environment), `handoff-prepare.mjs` missing from the internal
  launchers, exit-path write must be best-effort; the 200 cap lets a broken
  sender block an inbox (`--ack-all` needed); `gone tree` beside `prunable`
  invites pruning a guest's live worktree; `who` and today's `sharedTree` /
  merge-starter refusal will disagree about the VM (a separate story, the
  owner's call); `git ls-files` rejects `--ignore-submodules`, porcelain
  `diff --cached` handles an unborn HEAD; first-seen ties and state file;
  no output cap for `who`; the waypost-commit skill should name `who`/`ask`.

## References

- `scripts/presence-checkout.mjs` — `leaseKey`, `sameLease`, `sharedTree`;
  `scripts/commit.mjs` — `leasesOverStaged`, refusals;
  `scripts/presence.mjs` — `readLeases`, `acquire`;
  `scripts/presence-liveness.mjs` — first sight (D-3);
  `scripts/presence-storage.mjs`; `scripts/lib-atomic-write.mjs`;
  `scripts/team-mcp.mjs`, `scripts/team-host.mjs`,
  `bin/cli/handoff-process.mjs` (internal runs);
  `scripts/lib-session-identity.mjs` — `TERMINAL_ENV`.
- ADR-0006, ADR-0007, ADR-0010; the rule-compliance ADR.

---

*Last updated: 2026-11-22*
