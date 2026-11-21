---
type: story
id: "story-waypost-commit-records-only-the-paths-it-was-given-and-never-completes-another-sessions-merge"
epic: "WP-15"
title: "waypost commit records only the paths it was given and never completes another session's merge"
status: in-progress
priority: p2
assignee: "Ivan Morozov"
created: 2026-11-21
updated: 2026-11-21
external_refs: {}
tags: []
code_refs: ["scripts/commit.mjs", "tests/commits.test.mjs"]
specs: []
started_at: "2026-11-21T08:26:08.785Z"
closed_at: null
plan_updated_at: "2026-11-21T08:26:08.785Z"
---

# waypost commit records only the paths it was given and never completes another session's merge

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | in-progress |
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

- [ ] Explicit paths without `--all`/`--tracked` commit only those paths (`git commit --only`); others' staged entries stay staged and are named
- [ ] `git rev-parse --git-path` for merge state, so a linked worktree is covered
- [ ] Merge state checked before reconcile and staging: refused unless this session started it (recorded by `waypost merge`) or, when no starter is recorded, no other live session shares the checkout
- [ ] Tests for each case; CHANGELOG and CLI reference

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

- [ ] `waypost commit -- a` with another file staged commits only `a`; the other file is still staged and named
- [ ] A conflicted `waypost merge` started by session A: session B's `waypost commit` is refused before staging anything; A resolves and commits with its trailers
- [ ] A plain `git merge` in progress with another live session in the checkout is refused; without one, it commits as before
- [ ] In a linked worktree, `waypost merge` with a refusal-free merge records and commits (the `MERGE_HEAD` path is the worktree's own)
- [ ] Existing commit and merge tests pass

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

<!-- Implementation hints, constraints, gotchas. -->

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-11-21*
