---
type: adr
id: "session-and-tree-identity-the-harnesss-own-session-id-and-a-tree-id-in-the-git-dir"
title: "Session and tree identity: the harness's own session id and a tree id in the git dir"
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
code_refs: ["scripts/lib-session-identity.mjs", "scripts/lib.mjs", "scripts/presence.mjs", "scripts/presence-liveness.mjs", "scripts/presence-checkout.mjs", "scripts/presence-host.mjs", "scripts/presence-process.mjs", "scripts/presence-storage.mjs", "scripts/sessions.mjs", "scripts/commit.mjs", "scripts/agents-detection.mjs", "scripts/team-transport.mjs", "scripts/handoff.mjs", "bin/waypost.mjs", "bin/cli/auto-clean.mjs", "harnesses/claude.json", "harnesses/codex.json", "harnesses/pi.json", "docs/harnesses.md", "AGENTS.md", "tests/env.mjs", "tests/presence.test.mjs", "tests/presence-checkout.test.mjs", "tests/lib-session-identity.test.mjs"]
related: "ADR-0006 (commit protocol), ADR-0007 (presence and leases; amended here), ADR-0010 (coordination follows the repository; amended here), the cleanup ADR (accepted; each caller's sharedTree rule kept), the disk-space ADR (proposed), the rule-compliance ADR (proposed), WP-19 (Codex session-id precedence); split from the unaccepted 'Who edits what' draft together with 'Find and ask' and 'Isolate and land', which both build on this one"
guards: []
---

# Session and tree identity: the harness's own session id and a tree id in the git dir

| Field | Value |
|---|---|
| **Status** | proposed — **parked 2026-11-22 by the owner**; revision 3, 2026-11-21; critic pass 3: needs revision; goal narrowed by the owner to collision avoidance, no authentication; first of three ADRs split from the "Who edits what" draft |
| **Date** | 2026-11-21 |
| **Authors** | Ivan Morozov |
| **Related** | ADR-0006, ADR-0007 (amended), ADR-0010 (amended), cleanup ADR, disk-space ADR, rule-compliance ADR, WP-19; "Find and ask" and "Isolate and land" depend on this |

---

## Context

The owner's report (2026-11-07): several sessions in several harnesses edit
one checkout, block each other's commits, and cannot tell who the other is.
Every answer — who holds a path, whom to ask, which tree a lease belongs to —
needs a session key and a tree key Waypost does not have reliably.

**One session appears under several ids.** On 2026-11-20
`.git/waypost/docs-vault/presence/` held three records of one conversation:
`claude-7-4b16-…` and `claude-7-4b16-…-wteec697` (same `proc`; a throwaway
test worktree, qualified by ADR-0010's `-wt<hash>`), and `7-4b16-…` with
`harness: null`, `proc.comm: node` — a child that derived its id outside
`bin/waypost.mjs`. The harness is detected only there; direct script entry
points derive ids without it. (Tests beating into the real coordination
directory were one source; fixed 2026-11-22, d7fce9c, story "The test suite
never writes into the repository's own coordination directory".)

**Another session's id is taken by inheritance.** `sessionId()` reads one
fixed list (`TERMINAL_ENV`) for every harness, so a Codex or OpenCode run
started from a Claude Code shell is named after the parent. Detecting the
harness first does not help: without a process table (Windows, Codex's
default sandbox, a `node` ancestor) detection falls back to registry order,
where `claude` is first. Inherited `WAYPOST_SESSION_ID`, `WAYPOST_HARNESS`
and `WAYPOST_PROC` override everything, and team peers are spawned with the
lead's environment (`team-transport.mjs`).

**A record is overwritten by whoever uses its id.** Every working command
beats first; `beat()` rewrites `presence/<id>.json` whole (`presence.mjs`).
Critic pass 2 reproduced: one `waypost status` under a live holder's id,
from a short-lived process, marked the holder's record ended and let a third
session take its lease. Fixed 2026-11-22 (15eb6fe, story "A beat from another
process under the same id never ends a live holder's presence"): a record
keeps every process of it still alive on this host (`procs`) and ends only
when all are gone. Overwriting the record's other fields (claim, digest) by a
borrowed id remains.

**Waypost cannot authenticate a session.** Every proof available to it — an
environment variable, `WAYPOST_PROC`, a raw harness id (readable from
transcript file names) — can be copied by any process of the same user. The
owner's decision (2026-11-21): this ADR prevents **accidental** collisions —
inheritance, fragments, a reused terminal — and states deliberate
impersonation as a residual risk, like plain `git commit` bypassing leases.

**One tree is compared by path.** `sharedTree` (`presence-checkout.mjs`;
equality, or containment when auto-clean passes `contain: true`),
`sharesThisTree` (`commit.mjs`) and auto-clean compare roots as strings. One
checkout mounted at `/Users/…` and `/media/psf/…` is two trees.

## Decision

### 1. Session id: a digest of every registered harness variable present

- A registry entry gains `session_env`: that harness's own session variables
  in precedence order — `claude`: `CLAUDE_CODE_SESSION_ID`,
  `CLAUDE_SESSION_ID`; `codex`: `CODEX_SESSION_ID`, `CODEX_THREAD_ID` (WP-19:
  a Codex subagent inherits the parent's `CODEX_SESSION_ID` and is the same
  session); `pi`: `PI_SESSION_ID`; others empty until evidenced. The field is
  read additively, as `gateCheck` reads its registry: a project entry cannot
  remove a shipped harness's variables.
- The **session key** is, for each harness with a `session_env` value in the
  environment, the pair (harness, first value present), sorted. The **session
  id** is a short digest of the key, nothing else. Neither depends on harness
  detection or on whether a process table is readable:
  - a Claude Code subagent and a node child have the parent's id;
  - a Codex run started from Claude has {claude, codex}; the parent {claude}:
    two ids, in the sandbox and escalated alike.
- The **harness label** is a separate field, for display and the
  `Waypost-Harness` trailer: the nearest harness ancestor process when a
  table proves one, otherwise the single harness in the key, otherwise null
  with the candidates recorded. Never registry order. A label change never
  changes the id.
- With an empty key: today's derivation (terminal variables, then
  `<host>-<ppid>`), minus every variable named in any `session_env`. Sessions
  sharing a terminal then share an id — today's limit, stated.
- One derivation in `lib-session-identity.mjs`, used by `bin/waypost.mjs`,
  every script entry point and the tests. Tests strip every `session_env`
  variable and `WAYPOST_*`, and use an isolated coordination directory.

### 2. Inheritance

- `bin/waypost.mjs` exports `WAYPOST_SESSION_DIGEST` (the key digest; the name
  avoids `KEY`/`TOKEN`/`SECRET`, which Codex's environment policy may strip)
  beside `WAYPOST_SESSION_ID`.
- A process with a non-empty key whose inherited `WAYPOST_SESSION_ID` does
  not come with a matching digest derives its own id, and drops inherited
  `WAYPOST_HARNESS` and `WAYPOST_PROC` with it. An explicit name only through
  `--id`.
- A process that starts another session — `team-transport.mjs`, the handoff
  drivers — removes `WAYPOST_*` and the starting harness's `session_env`
  variables from the child's environment and passes a fresh explicit id when
  the child harness has no key of its own.
- AGENTS.md stops advising harnesses to export `WAYPOST_SESSION_ID`.

### 3. A live record of another key is never overwritten

`beat()` does not rewrite a live record whose stored digest differs from this
process's (both non-empty). The command continues, prints one stderr line
("id X is in use by another live session"), and its lease, claim and commit
acts under that id are refused with the same text. This stops accidental
reuse; a process that copies the digest too is not stopped (residual risk).
Records without a digest behave as today.

### 4. Upgrade and key changes keep a session's work

On the first beat under the new scheme, the old id is derived by the old
scheme from the same environment. If a live record under it is on this host
with the same harness process (pid and start time), its claim and leases are
moved to the new id and the old record ends. The same rule applies when a
session's key changes while its harness process stays (open question 3).
Records carry `id_scheme`.

### 5. Working tree: a registered id in the git dir

- Each working tree gets `waypost-tree-id` in
  `git rev-parse --absolute-git-dir`: written to a temporary file and linked
  into place, never replacing an existing file. `EPERM`/`ENOTSUP` on `link`,
  an empty or malformed file, or a read-only git dir without the file: path
  fallback, and the output says so. A present malformed file is reported by
  `doctor`; `doctor --fix` replaces it only after the owner confirms.
- Registry: `trees/<id>/<host_id>.json` = {root, kind: main | linked | clone,
  seen} in the coordination directory; a host removes its entry when the id
  file is no longer at that root. **Resolve** means an entry exists.
- The main checkout is one tree on every host that mounts it. A linked
  worktree is single-host (ADR-0010). A clone sharing `coordination_dir` is
  its own tree. A copied checkout carries the copied id: `doctor` warns when
  one id has two roots on one host; a copy moved to another host is
  indistinguishable from a mount and is treated as one tree (errs toward
  refusing).

### 6. Presence and leases per (session, tree) (amends ADR-0010)

- `-wt<hash>` is retired from the id. A presence record is keyed by
  (session, tree): `presence/<id>.<tree>.json`, each with its own liveness.
  ADR-0010's invariant — two live worktrees never share one record — holds;
  "present in this tree" stays per record.
- Lease files are named by (path, session, tree).

### 7. Tree comparison and lease scope (amends ADR-0007)

- **Same tree** means: tree ids equal, **or** the caller's current path rule
  (equality for `sharedTree`/`sharesThisTree`, containment for auto-clean)
  says so. A record without a tree id or with a fallback uses the path rule
  alone. Every refusal and skip that holds today still holds; the disk-space
  ADR's VM root mismatch closes for the main checkout.
- `acquire` and `waypost commit` refuse over a foreign lease in the same tree.
  Across trees both **warn**: a deliberate change — today a commit in a linked
  worktree is refused by a lease in the main checkout, which ADR-0010 already
  calls advisory. A lease without a tree id, or whose tree does not resolve,
  or when this process's own tree is unknown, refuses as today.

### 8. Address for "Find and ask"

A session's inbox address is its session id. Keyless children share their
parent's id and therefore its inbox — stated there. Native harness ids are
not stored.

## Rationale

1. A key from every registered variable separates a child harness from its
   parent without trusting detection, which fails where the problem occurs.
2. An id made only of the key cannot split by label or sandbox mode.
3. Refusing to overwrite a live record of another key turns the reproduced
   lease takeover from a side effect of `status` into a deliberate act.
4. Waypost cannot authenticate; claiming to would be false. Collision
   avoidance is what it can deliver on every OS.
5. A tree id added to each caller's path rule keeps every current refusal.

## Alternatives Considered

### A. Alias records by `proc` or by terminal variables
Rejected: one terminal emulator, IDE host or app server — and one terminal —
serve many sessions.

### B. Read only the detected harness's variables (revision 1)
Rejected: detection without a process table names the inherited variable's
harness.

### C. Prove ownership from the environment or the process table (revision 2)
Rejected by the owner: every proof can be copied by a process of the same
user; on Windows and in Codex's sandbox there is no table at all.

### D. Tree id instead of path comparison (revision 1)
Rejected: drops rules for records without a tree id; contradicts the cleanup
ADR.

### E. `git worktree add --relative-paths`
Not adopted: `extensions.relativeWorktrees` is refused by older git.

### F. Accept a harness variable only when that harness is an ancestor
Rejected: the key would differ between sandboxed and escalated commands of
one session — the split it was meant to avoid.

## Consequences

**Positive**:
- One conversation is one id across fragments, node children, subagents
  (Claude; Codex per WP-19), sandbox modes and trees.
- A child harness or team peer is never its parent by inheritance.
- A command never silently ends another live session's record.
- One checkout is one tree across hosts; no current refusal weakens except
  the stated cross-tree lease case.

**Negative / trade-offs**:
- **Residual: deliberate impersonation.** A process that copies an id and its
  digest acts as that session; Waypost does not authenticate.
- Keyless harnesses share an id under one terminal, and a keyless child has
  its parent's id and inbox.
- A variable leaked into a long-lived process (tmux, an IDE started from a
  Claude shell) gives every keyless session inside it the leaked key.
- A lease in another tree becomes a warning at commit.
- A copy moved to another host is one tree.
- Linked worktrees stay single-host.

**What changes in code / process**:
- `lib-session-identity.mjs`: key, digest id, label, empty-key fallback, one
  exported derivation; `bin/waypost.mjs`: `WAYPOST_SESSION_DIGEST`,
  inheritance rule, `-wt` removed, label for `WAYPOST_HARNESS`.
- Registry: `session_env` (claude, codex, pi), additive loading;
  `docs/harnesses.md`; `codex.json` notes.
- `presence.mjs`, `presence-liveness.mjs`, `sessions.mjs`: digest, label,
  (session, tree) records, no overwrite of another key, adoption,
  `id_scheme`, lease names, `acquire` scope.
- `presence-checkout.mjs`, `commit.mjs` (`sharesThisTree`,
  `leasesOverStaged`, trailer label), `bin/cli/auto-clean.mjs`: same-tree rule.
- `presence-storage.mjs`: tree registry.
- `team-transport.mjs`, handoff drivers: clean child environment.
- `tests/env.mjs`; AGENTS.md (within its budget); amendment notes in ADR-0007
  and ADR-0010 once accepted.

## Acceptance

Tests:
- id: a Claude subagent and a node child share the parent's id; a Codex
  child of a Claude shell has a different id, and the **same** id with
  `table: null`, a `node` ancestor and a real table; a Codex subagent
  inheriting `CODEX_SESSION_ID` is its parent's session; the trailer label
  never comes from registry order;
- inheritance: an inherited id without a matching digest is ignored, with
  `WAYPOST_HARNESS` and `WAYPOST_PROC`; a team peer's environment has no
  `WAYPOST_*` and no lead `session_env`;
- overwrite: a command under a live holder's id with another digest leaves
  the holder's record and lease intact and refuses its own ownership acts;
- adoption: after the scheme change a live session keeps its claim and leases;
- trees: created by link, never replaced; `EPERM` falls back; read-only git
  dir reads an existing id; registry per host, entry removed when the id file
  is gone; one main checkout under two mount paths is one tree; a record
  without a tree id matches by the caller's path rule; same path with a new
  tree id refuses;
- presence: one session in two trees has two records and both are "present"
  in their trees;
- lease scope: refuse in the same tree, warn across, legacy lease refuses.

Live runs: Claude Code and Codex (default sandbox, then an escalated command)
in one checkout, Codex started from a Claude shell; an OpenCode child of a
Claude shell; team peers Codex and OpenCode; one session in two worktrees; an
upgrade mid-session; Windows; the Linux VM mount.

## Open questions for the owner

1. Should `session_env` be added for OpenCode now (documented, not yet
   verified), or only after a live run?
2. Is a cross-tree lease as a warning at commit acceptable (§7)?
3. Does `/clear` in Claude Code change `CLAUDE_CODE_SESSION_ID`, and do
   in-process agent-team teammates get their own? §4 carries work over a key
   change in one process; teammates sharing a key would be one session.

## Review history

- 2026-11-20 – 2026-11-21: three critic passes on the combined "Who edits
  what" draft. The second rejected `proc` aliasing; the third found inherited
  harness variables, the read-only `.git` in Codex's sandbox and that an
  unknown tree id weakened a lease, and recommended this split.
- 2026-11-21, revision 1 → critic: needs revision. Blockers: without a
  process table (Windows, Codex's default sandbox where `ps` is denied, a
  `node` ancestor) detection falls back to env markers in registry order and
  names an inherited Claude variable `claude`, so a child Codex becomes the
  parent session (reproduced); tree id "instead of" path strings drops the
  `sharedTree`, merge-starter and auto-clean containment rules for records
  without a tree id and contradicts the accepted cleanup ADR. Majors: the
  Codex variable order is reversed against WP-19's recorded precedence and
  the per-harness subagent rule was lost in the split; an empty
  `session_env` still reads other harnesses' variables (merges, not
  fragments); the `presence-host.mjs` pattern overwrites an existing id on a
  failed `link()`; "resolve" a tree id is undefined (a guest clone, a deleted
  worktree); the 2026-11-20 evidence shows a shared `proc` and a `node`
  child, and the root of fragmentation is entry points and tests deriving
  ids outside `bin/waypost.mjs`. Minors: `--relative-paths`, `-wt`, reading a
  read-only id, `acquire` vs commit scope, hashing `native_id`.
- 2026-11-21, revision 2: key from every registered harness variable present
  (detection only labels); WP-19 Codex order kept; inherited ids checked
  against `WAYPOST_SESSION_KEY`; proof of "mine" (closes the id spoof found
  on "Find and ask"); create-only tree id with a tree registry; tree id added
  to path rules, not replacing them; `-wt` retired; one derivation for all
  entry points and isolated tests; evidence corrected.
- 2026-11-21, revision 2 → critic: needs revision. Resolved: the Codex
  order, the subagent rule, the key's independence from detection, tree id as
  an added match for `sharedTree`/auto-clean, create-only id, the minors.
  Blockers: "proof of mine" guards four acts while `beat()` still rewrites the
  holder's presence record (claim, `proc`, digest) under a borrowed id, so one
  `status` under the holder's id from a short-lived process ends its record
  and a third session takes its lease (reproduced on current code); keyless
  proof reads `WAYPOST_PROC`, which the caller sets; unlisted acts
  (`sessions --end`, `watch` stop, merge starter, team-cli claims, `self`)
  still compare id strings; raw harness ids are readable from transcript
  file names, so "cannot be borrowed" overstates. The label is part of the id,
  so one key yields `multi-…` in Codex's sandbox and `codex-…` when escalated;
  the `Waypost-Harness` trailer still comes from registry order. Majors:
  retiring `-wt` merges one session's presence across trees and breaks
  "present in this tree" (ADR-0010's invariant); keyless children and team
  peers (OpenCode, inherited `WAYPOST_PROC`) still become the lead; keyless
  proof undefined without a process table and unstable with one; upgrade
  blocks a session on its own claim for 30 min; §6 weakens today's
  cross-worktree commit refusal and "same tree" is not tied to §5; the tree
  registry overwrites per host and has no removal; `WAYPOST_SESSION_KEY` is
  dropped by Codex's `*KEY*` env filter and fails open; "Find and ask" still
  needs a `native_id` this revision removed.

- 2026-11-21, revision 3: the owner chose collision avoidance without
  authentication. The id is only the key digest, the harness label a separate
  field (no split by sandbox mode, trailer never from registry order);
  `WAYPOST_SESSION_DIGEST` replaces `…_KEY`, with `WAYPOST_PROC` and
  `WAYPOST_HARNESS` dropped on mismatch; launchers clean peers' environment;
  a live record of another key is never overwritten; adoption on upgrade and
  key change; presence per (session, tree) keeps ADR-0010's invariant; tree
  registry per host with removal; same tree tied to each caller's path rule;
  the cross-tree lease warning stated as a change; inbox address defined;
  deliberate impersonation stated as residual.
- 2026-11-21, revision 3 → critic: needs revision. Resolved: the split by
  label and sandbox mode, `…_DIGEST`, impersonation moved to residual, tree
  id as an added match, create-only `link`, the Codex order and subagent rule.
  Blockers: a digest-only id deliberately merges processes with different
  harness processes (keyless children, wrappers, `run --heavy` jobs), and
  `beat()` still records the last writer's `proc`, so one beat from a
  short-lived child ends the live holder's record and a third session takes
  its lease (reproduced on current code) — a regression against today's
  harness-prefixed ids; §4 adopts by "same harness process", which Windows and
  Codex's sandbox cannot check and which Codex desktop's single app-server
  process (all threads) turns into one thread taking another's claims.
  Majors: launcher cleaning keeps the grandparent's variable, strips
  `WAYPOST_HEAVY_SLOT`/`WAYPOST_HOME` and names no channel for the fresh id;
  auto-clean's same-session skip and keyless children's leases weaken
  (ownership and "present in this tree" must be separate questions); no
  rollout section and ADR-0006's accepted id precedence is changed silently;
  §3 protects keyed sessions only, "live" is undefined, and the unlisted acts
  remain. Minors: the registry cannot hold two roots per host, `link` errors,
  null `hostId`; unlisted readers (observation cache, `watch`, brief,
  team-cli, team-host, clean-plan); label rules; additive `session_env` from
  a project; sibling ADRs still on `native_id`.
- 2026-11-22: three defects reproduced by the critic passes were fixed in
  code without this ADR (WP-15: 15eb6fe beat keeps live processes, d7fce9c
  tests no longer beat into the repository, 84f0a7e a refused commit leaves
  the index as it was). Pass 3's blocker B1 (a keyless child's beat ending
  the holder) is closed by 15eb6fe; its merge of a keyless child into the
  parent's id is not.
- 2026-11-22: parked by the owner, status stays proposed: Find and ask revision 2 no longer depends on it; the parts still worth doing — a child harness never taking its parent's id, one id derivation for every entry point — are to be small WP-15 stories, each with its own reviewer pass.

## References

- `scripts/lib-session-identity.mjs` — `sessionId`, `TERMINAL_ENV`;
  `scripts/agents-detection.mjs` — `detectHarness`, `gateCheck`;
  `scripts/presence.mjs` — `beat`, `acquire`;
  `scripts/presence-checkout.mjs` — `sharedTree`; `scripts/commit.mjs` —
  `sharesThisTree`, `leasesOverStaged`; `scripts/presence-process.mjs`;
  `scripts/team-transport.mjs`; `bin/waypost.mjs` — id export and `-wt`.
- ADR-0007 and its 2026-09-04 addendum; ADR-0010; the cleanup ADR,
  Decision 4; the disk-space ADR, known limits; WP-19.

---

*Last updated: 2026-11-21*
