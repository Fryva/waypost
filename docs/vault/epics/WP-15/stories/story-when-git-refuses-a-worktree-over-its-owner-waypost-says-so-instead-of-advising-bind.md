---
type: story
id: "story-when-git-refuses-a-worktree-over-its-owner-waypost-says-so-instead-of-advising-bind"
epic: "WP-15"
title: "when git refuses a worktree over its owner, waypost says so instead of advising bind"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-22
updated: 2026-12-22
external_refs: {}
tags: []
code_refs: ["scripts/no-vault.mjs", "tests/no-vault.test.mjs"]
specs: []
started_at: "2026-12-22T06:00:24.959Z"
closed_at: "2026-12-22T07:27:13.107Z"
plan_updated_at: "2026-12-22T06:00:24.959Z"
---

# when git refuses a worktree over its owner, waypost says so instead of advising bind

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

A linked worktree takes its binding from the main one, which only git can name.
When git refuses the directory (`detected dubious ownership`: a worktree made on
Windows of a repository on `\\Mac\…`, found while closing stage 1 of `waypost
who`), Waypost said `no bound vault — run waypost bind`. The binding exists; the
advice was wrong and git's reason stayed hidden.

## Decomposition

- [x] one helper that asks git for its reason, only once no binding was found
- [x] every command that advised `bind` or `setup` uses it

## Implementation Plan

1. `scripts/no-vault.mjs`: `noVault(advice)` returns the caller's own advice, or
   git's reason with the `safe.directory` command git itself prints.
2. The call sites in `bin/cli/` and `scripts/`, the `bind-a-vault-before-…` codes
   of `team` and `handoff` included.

## Acceptance Criteria

- [x] in a refused worktree every such command names git's reason and git's own fix, and none says to run `bind` or `setup` first — evidence: tests/no-vault.test.mjs#"a worktree git refuses over its owner is told git's reason and git's own fix"
- [x] an unbound project that git reads is told to bind, word for word as before — evidence: tests/no-vault.test.mjs#"an unbound project git reads normally is still told to bind"

## Final Summary

In a directory git refuses over its owner, every command that advised `bind` or
`setup` now gives git's reason and the `safe.directory` command git prints. An
unbound project git reads gets the same words as before.

Tests: the full suite in a clean worktree on 828f348, 2798 passed, 0 failed, 10
skipped. A fresh-context review found nine missed call sites and an older git
wording; both fixed before that run. The refusal was provoked on macOS with
git's own `GIT_TEST_ASSUME_DIFFERENT_OWNER`; the new message was not run on
Windows, nor with a git older than 2.38.

Left open, seen in review: `setup` and `bind` still write a separate binding in
such a worktree, which then stops inheriting the main one; `commit` and `log`
there hide git's reason; a moved worktree whose `.git` pointer git cannot follow
still gets the bind advice.

## Technical Notes

Waypost only prints the `safe.directory` command: it turns off a git protection
for that path, so running it is the owner's decision.

The refusal is recognised by that command, the one part git neither rewords
between versions (before 2.38 it said "unsafe repository") nor translates.

The fresh-context review found nine call sites the first pass missed, because it
searched for one wording of the advice; the test now runs a command per site.

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-22*
