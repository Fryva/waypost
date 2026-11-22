---
type: adr
id: "isolate-and-land-a-worktree-per-concurrent-writing-session-entered-and-landed-by-waypost"
title: "Isolate and land: a worktree per concurrent writing session, entered and landed by Waypost"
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
code_refs: ["scripts/commit.mjs", "scripts/reconcile.mjs", "scripts/presence-checkout.mjs", "bin/cli/auto-clean.mjs", "scripts/cleanup-limit.mjs", "tests/harness.test.mjs", "scripts/isolate.mjs (planned)", "tests/isolate.test.mjs (planned)"]
related: "Session and tree identity (proposed; required), Find and ask (proposed; `who` names holders on a refused landing), ADR-0010 (coordination follows the repository), the merge-driver ADR, the heavy-work and disk-space ADRs, the scope ADR (proposed); split from the unaccepted 'Who edits what' draft"
guards: []
---

# Isolate and land: a worktree per concurrent writing session, entered and landed by Waypost

| Field | Value |
|---|---|
| **Status** | proposed — **parked 2026-11-22 by the owner**; third of three ADRs split from the "Who edits what" draft (revision 3), 2026-11-21; critic pass 1: needs revision |
| **Date** | 2026-11-21 |
| **Authors** | Ivan Morozov |
| **Related** | Session and tree identity (required), Find and ask, ADR-0010, merge-driver ADR, heavy-work and disk-space ADRs |

---

## Context

The root of the owner's report is that two sessions share one working tree:
one session's unfinished edit is the other's diff, failing test and refusal.
"Session and tree identity" and "Find and ask" make the collision visible and
let sessions talk; only isolation removes it — if there is a safe way into a
worktree and a safe way back to `main`, performed by Waypost rather than
described to a model.

The third critic pass on the combined draft rejected its `isolate`: the
snapshot through a fresh index deleted unleased files from the commit,
directory leases swept other sessions' edits, missing and renamed paths were
undefined, and `land` fast-forwarded whatever branch was checked out and
missed rebase and sequencer states. It also rejected the automatic
`git merge --abort` (it erases another session's staged edits); that part is
dropped.

## Decision

### 1. Who is a writing session

A session present in this tree (a live beat inside the ADR-0007 window) with
a detected harness (the owner's own terminal has none), keyed by
"Session and tree identity". Role runs are not excluded by a variable (role
files cannot set one): a Claude Code subagent shares its parent's session;
for other harnesses an over-count only produces advice.

### 2. Advice, not refusal

While two or more writing sessions are present in one tree, every working
command of each prints one stderr line, budgeted in `tests/harness.test.mjs`:

```
2 sessions write in this tree (codex-…). Isolate: waypost isolate
```

Not printed inside `waypost run --heavy` job output. Advice goes to **every**
writing session, so the integration tree empties rather than keeping one
privileged session whose dirty files block every landing.

### 3. `waypost isolate [<path>]`

Never uses `git stash` (`refs/stash` is shared by all worktrees). Refuses,
naming the reason, before touching anything when: the git dir is not writable
(Codex `workspace-write`); a merge, rebase, cherry-pick, revert or sequencer
state exists; or a leased path is a directory, missing, or part of a rename.

1. Build a temporary index from `HEAD` (`GIT_INDEX_FILE`, `read-tree HEAD`),
   `git add -- :(literal)<leased files>`, `write-tree`,
   `commit-tree -p HEAD`. Only leased **files** change; everything else is
   `HEAD`'s.
2. Create `wp/<tail>` at that commit (name checked with
   `git check-ref-format`, hash fallback).
3. `git worktree add <path> wp/<tail>`; default `<path>` is the harness's
   native place where one exists (`.claude/worktrees/`), else a sibling
   directory.
4. In the shared tree, restore each moved file to `HEAD` only if its content
   still equals the snapshot; a file changed meanwhile is left and named.
5. Move this session's claim and leases to (session, new tree id).

Without leases nothing moves: `isolate` creates a clean worktree, lists the
dirty paths it left, and says to commit or lease them first. Changing the
harness's working directory is the harness's act (Claude Code
`EnterWorktree`); Waypost prints the path.

**Guests** (the Linux VM, Windows) cannot share a linked worktree with the
Mac: `isolate` there advises a host-local clone with the same
`coordination_dir`.

### 4. `waypost land [<branch>]`

Run from the worktree (detached `HEAD` accepted). Refuses before any step if
either tree has a merge, rebase, cherry-pick, revert or sequencer state, or if
the integration tree is not on `main`.

1. `git rebase main`; on conflict, stop and say so.
2. `waypost reconcile --write`; commit the views if changed (merge-driver ADR:
   a replayed view is regenerated, never trusted).
3. `git -C <integration tree> merge --ff-only <branch|HEAD>`.
4. If the fast-forward would overwrite dirty files there, name their holders
   (`waypost who`) and stop. Nothing is left in progress.

### 5. Cost and cleanup

A worktree is a cold build for Rust, Xcode and Gradle and more disk; with one
heavy slot N worktrees build in turn. Waypost cleans a linked worktree's build
output on the automatic path but never the worktree, its sources or its
branch; removing merged worktrees and `wp/*` branches is a separate story.

## Rationale

1. Isolation removes the cause; Waypost performs it with checked steps rather
   than text a model may skip.
2. A snapshot from `HEAD` plus named files can only move what this session
   leased; anything ambiguous refuses before a write.
3. `land` regenerates derived views and leaves nothing in progress.

## Alternatives Considered

### A. Move edits with `git stash`
Rejected: shared `refs/stash`, untracked paths fail the pathspec, and
AGENTS.md calls stash in a shared tree destructive.

### B. Refuse every commit in a shared tree
Not decided here: open question 1.

### C. Abort a refused merge automatically
Rejected: `git merge --abort` resets the index and erases another session's
staged edits.

### D. Harness-native worktrees only
Rejected as the only path: Waypost would not know the tree, and harnesses
without the feature get nothing; the native place is used as the default
location.

## Consequences

**Positive**:
- A session can leave the shared tree and land on `main` without waiting for
  the others.

**Negative / trade-offs**:
- Without leases `isolate` moves nothing.
- Linked worktrees are single-host; guests need a clone.
- Cold builds and disk per worktree, serialized by the heavy slot.
- Unavailable in a sandbox that protects `.git`.

**What changes in code / process**:
- New `scripts/isolate.mjs` (`isolate`, `land`); the advice line;
  `docs/cli-reference.md`.

## Acceptance

Tests:
- `isolate`: an untracked leased file moves; an unleased dirty file in the
  same tree is neither moved nor lost; a directory, missing or renamed leased
  path refuses before any write; a file changed after the snapshot is left
  and named; ref names validated; a read-only git dir refuses;
- `land`: refuses in any in-progress state and when the integration tree is
  not on `main`; views regenerated and `waypost doctor` clean on `main`; a
  refused fast-forward names holders and leaves nothing in progress.

Live run: the owner's scenario — session A keeps dirty work in the main
checkout, session B isolates, works and lands on `main` without waiting for
A; `doctor` clean on `main`; then from the Linux VM with a host-local clone.

## Open questions for the owner

1. Should `waypost commit` in a tree with two or more writing sessions refuse
   (next step `waypost isolate`) rather than only advise?
2. Should `isolate` default to the harness's native worktree place or always
   to a sibling directory?

## Review history

- 2026-11-20 – 2026-11-21: three critic passes on the combined "Who edits
  what" draft (stash-based move, stale views after landing, mounts and
  read-only `.git`; then the snapshot/restore defects, `land` states and the
  automatic merge abort). Split out on the third pass's recommendation.
- 2026-11-21, revision 1 → critic: needs revision. Blockers: `land` step 3
  is a false success from a detached worktree (`HEAD` resolves in the
  integration tree), stashes another session's edit into the shared
  `refs/stash` under `merge.autoStash`, and overwrites ignored files
  (reproduced); dirty derived views in the integration tree refuse every
  vault-touching landing and `who` cannot name a holder for them; `isolate`
  step 4 is a restore in the shared tree guarded only by an advisory lease,
  so another session's edits to a leased file leave with the snapshot, and
  "commit or lease them first" invites leasing others' files — the split
  narrowed the draft's "a concurrent second session's changes are not moved
  or lost". Majors: the shared index is not restored; "equals the snapshot"
  fails on CRLF, filters and symlinks; the snapshot commit would land as WIP
  without trailers; lease keys are not git paths (vault-relative, case,
  ignored, submodules); the integration tree and its branch lost their
  definition and `main` is hard-coded; the advice flickers with the 150 s
  window and goes to sessions that cannot isolate; a guest clone has no way
  to land; worktrees need `--lock`; step order and re-entry.
- 2026-11-22: parked by the owner, status stays proposed: native worktrees in Claude Code and Codex already give a session its own tree; Waypost's own `isolate`/`land` needs session identity first and carries three reproduced blockers.

## References

- ADR-0010; the merge-driver ADR; Claude Code documentation: worktrees.

---

*Last updated: 2026-11-21*
