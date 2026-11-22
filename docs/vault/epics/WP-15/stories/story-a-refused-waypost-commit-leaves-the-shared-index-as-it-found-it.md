---
type: story
id: "story-a-refused-waypost-commit-leaves-the-shared-index-as-it-found-it"
epic: "WP-15"
title: "A refused waypost commit leaves the shared index as it found it"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-11-22
updated: 2026-11-22
external_refs: {}
tags: []
code_refs: ["scripts/commit.mjs", "tests/commits.test.mjs"]
specs: []
started_at: "2026-11-22T03:09:47.795Z"
closed_at: "2026-11-22T04:12:28.176Z"
plan_updated_at: "2026-11-22T03:09:47.795Z"
---

# A refused waypost commit leaves the shared index as it found it

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Found by critic pass 1 on the proposed ADR "Find and ask" (2026-11-21) and
reproduced there: `waypost commit` runs `git add` on the real index first and
checks afterwards. A refusal after staging — a live foreign lease on a staged
path, a rename with one side named — leaves the paths staged in the shared
index. Another session's plain `git commit` then takes them, and its
`waypost commit -- <other>` reports them as "left staged". The refusal tells
the session to wait, so the stray entries stay there for as long as it waits.

## Decomposition

- [x] Stage into a copy of the index (the dry run's `scratchIndex()`), and run every check that needs the staged list against it
- [x] Stage into the real index only after the checks pass, inside the team gate (its refusal leaves the index alone too); the dry run stops before that; a sweep the real index refuses (`index.lock`) is a refusal
- [x] Tests: lease, team-gate and one-sided rename refusals leave the index as it was; an ignored path leaves nothing staged; a locked sweep commits nothing
- [x] CHANGELOG

## Implementation Plan

`scripts/commit.mjs` `main()`: the `git add` block becomes `stage(io)`; it
runs first with `io` = a scratch copy of the index for every run (not only
`--dry-run`). The staged list, the rename check, the "left staged" note, the
views note and the lease check read the scratch index. A dry run prints and
returns there. Otherwise `stage({})` replays the add on the real index, and
the commit uses the checked staged list as before (`--only` with literal
paths); the team gate reads the real index.

## Acceptance Criteria

- [x] A commit refused by a live foreign lease leaves the index byte-for-byte as it was — evidence: tests/commits.test.mjs#"a refused commit leaves the shared index exactly as it found it"
- [x] A commit refused for a one-sided rename, or by the team gate, leaves the index as it was — evidence: tests/commits.test.mjs#"a refused commit leaves the shared index exactly as it found it" | tests/commits.test.mjs#"a rename named by its old side alone is refused; a deletion named beside other paths commits them all; an ignored path stops"
- [x] Commits that pass stage and record exactly what they did before (existing commit tests) — evidence: node --test tests/commits.test.mjs tests/team*.test.mjs tests/presence.test.mjs: 547 tests, 545 pass, 0 fail, 2 skipped
- [x] The full suite passes — evidence: full `npm test` in a `git clone --local` of ff78700 plus this story's two files, 2026-11-22: 2658 tests, 2648 pass, 0 fail, 10 skipped

## Final Summary

`waypost commit` ran `git add` on the real index and checked afterwards, so a
refusal — a live foreign lease, a one-sided rename, an ignored path (git
stages the other names and exits 1), the team gate's authority lock — left
the paths staged in the index every session of the checkout shares.

`scripts/commit.mjs` `main()`: staging is `stage(io)`, which returns git's
refusal instead of exiting. It runs first on a scratch copy of the index
(`scratchIndex()`, formerly only for `--dry-run`); every waypost check reads
that copy. The real index is staged only inside the commit closure, under
the team gate, which now checks the already-checked staged list. A sweep
(`--all`/`--tracked`) that git refuses fatally (a held `index.lock`) is a
refusal; its exit 1 for a skipped ignored path is not.

Tests: the new commit test (lease refusal byte-for-byte, gate refusal, rename
refusal, a passing commit, a locked sweep) fails on the old code; the
ignored-path test now asserts nothing is left staged. One fresh-context
reviewer pass; its findings (gate after staging, unchecked sweep status,
CHANGELOG overstatement, comments, test robustness) were fixed. Evidence
above.

Risks: a git hook that refuses the commit still leaves the named paths
staged, as plain git does (stated in CHANGELOG). A non-`--only` commit
(sweep with `--force`, one's own merge) is gated on the checked list, not a
fresh read of the real index — the same check-to-commit window the lease
check already had. Each commit stages twice (measured by the reviewer: about
+50–150 ms on a 30k-file repository).

## Technical Notes

<!-- Implementation hints, constraints, gotchas. -->

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-11-22*
