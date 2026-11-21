---
type: story
id: "story-waypost-commit-records-only-the-paths-it-was-given-and-never-completes-another-sessions-merge"
epic: "WP-15"
title: "waypost commit records only the paths it was given and never completes another session's merge"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-11-21
updated: 2026-11-21
external_refs: {}
tags: []
code_refs: ["scripts/commit.mjs", "tests/commits.test.mjs"]
specs: []
started_at: "2026-11-21T08:26:08.785Z"
closed_at: "2026-11-21T12:02:06.134Z"
plan_updated_at: "2026-11-21T08:26:08.785Z"
---

# waypost commit records only the paths it was given and never completes another session's merge

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Found by the third critic pass on the proposed ADR "Who edits what: one
identity per session and tree, a worktree per concurrent session, an inbox any
session can reach" (2026-11-21) and reproduced on git 2.54. In a checkout
several sessions share, `waypost commit` takes other sessions' work under its
own trailers:

1. `waypost commit -m "…" -- <paths>` runs `git add -- <paths>` and then
   `git commit` with no pathspec, so whatever another session had staged
   enters this commit. AGENTS.md recommends exactly this form for a shared
   checkout.
2. A merge another session left in progress (`waypost merge` with conflicts,
   or a plain `git merge`) is completed by the next `waypost commit` of any
   session, and that commit stages its paths into the merge before anything
   checks.
3. `merge()` looks for `<root>/.git/MERGE_HEAD`, which never exists in a
   linked worktree, where `.git` is a file.

## Decomposition

- [x] Explicit paths without `--all`/`--tracked` commit only those paths (`git commit --only`); others' staged entries stay staged and are named
- [x] `git rev-parse --git-path` for merge state, so a linked worktree is covered
- [x] Merge state checked before reconcile and staging: refused unless this session started it (recorded by `waypost merge`) or, when no starter is recorded, no other live session shares the checkout
- [x] Tests for each case; CHANGELOG and CLI reference

## Implementation Plan

All in `scripts/commit.mjs`:

- `gitPath(name)`: `git rev-parse --git-path`, made absolute against the
  project root (the pattern `scratchIndex()` already uses); `scratchIndex()`
  and `merge()` switch to it.
- `merge()` writes `<git-path>/waypost-merge-starter` = `{session, head}` right
  after `git merge --no-commit` when `MERGE_HEAD` exists — before the conflict
  exit, so the starter can resolve and commit. A successful commit removes it.
- `main()`, first thing after the message check: if `MERGE_HEAD`,
  `CHERRY_PICK_HEAD` or `REVERT_HEAD` exists — allowed when the starter record
  names this session and matches `MERGE_HEAD`; refused when it names another
  session; with no matching record, refused only when another live presence
  record reports this project root. The refusal names the operation and the
  starter, and does not offer `git merge --abort` as a fix (it unstages other
  sessions' staged edits).
- With a pathspec and no sweep and no operation in progress: the staged list
  is `git diff --cached -- <pathspec>`; the commit is
  `git commit --only -F - -- <pathspec>`; other staged paths are named on
  stderr and left staged. Inside one's own merge the pathspec only stages, and
  the whole index is committed, as before (git refuses a partial commit during
  a merge).

No ADR: the defects are reproduced and the fix has no real alternative; the
ADR above records the wider design.

## Acceptance Criteria

- [x] `waypost commit -- a` with another file staged commits only `a`; the other file is still staged and named
- [x] A conflicted `waypost merge` started by session A: session B's `waypost commit` is refused before staging anything; A resolves and commits with its trailers
- [x] A plain `git merge` in progress with another live session in the checkout is refused; without one, it commits as before
- [x] In a linked worktree, `waypost merge` with a refusal-free merge records and commits (the `MERGE_HEAD` path is the worktree's own)
- [x] Existing commit and merge tests pass

## Final Summary

Landed in 562b697 (`scripts/commit.mjs`, `tests/commits.test.mjs`, CHANGELOG
`[Unreleased]`, CLI reference).

- `waypost commit -- <paths>` stages those paths and commits them with
  `git commit --only -- :(literal)<staged>`; anything else staged stays
  staged and is named ("left staged, not in this commit"). A rename named by
  one side only is refused; paths already staged as deletions are kept;
  an ignored path stops the commit.
- Merge, cherry-pick, revert and rebase state is found through
  `git rev-parse --git-path` / `rev-parse -q --verify`, so a linked worktree
  sees its own. It is checked before reconcile and before any `git add`.
- `waypost merge` records a starter (`waypost-merge-starter`: session, host,
  MERGE_HEAD content, inode/mtime) before the conflict exit. The starter's
  commit is allowed; another session is refused while the starter is not
  ended; with no recorded starter the commit is refused only when another live
  session works in this same tree (most specific worktree containing its
  root). The refusal never suggests `git merge --abort`.

Evidence: two reviewer passes on the diff; full `npm test` on 562b697 in a
detached worktree (2026-11-21): 2656 tests, 2646 pass, 0 fail, 10 skipped.

Risks and follow-ups (not in this story): session ids split for harnesses
without a native id; Windows command-line length for a long `--only` list;
`sequencer/` between cherry-pick steps; pre-commit hooks under `--only`;
a starter on another host or on Windows is never seen as ended. The wider
design stays in the proposed ADR "Who edits what".

## Technical Notes

<!-- Implementation hints, constraints, gotchas. -->

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-11-21*
