---
type: story
id: "story-setup-and-bind-refuse-where-git-refuses-the-directory-so-a-worktree-keeps-inheriting-the-main-binding"
epic: "WP-15"
title: "setup and bind refuse where git refuses the directory, so a worktree keeps inheriting the main binding"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-22
updated: 2026-12-22
external_refs: {}
tags: []
code_refs: ["bin/cli/bind.mjs", "scripts/no-vault.mjs", "tests/no-vault.test.mjs"]
specs: []
started_at: "2026-12-22T07:53:41.589Z"
closed_at: "2026-12-22T09:46:32.682Z"
plan_updated_at: "2026-12-22T07:53:41.589Z"
---

# setup and bind refuse where git refuses the directory, so a worktree keeps inheriting the main binding

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

In a linked worktree git refuses over its owner, the inherited binding only looks
missing. `waypost bind` or `waypost setup` there wrote a separate one, and the
worktree stopped inheriting the main binding (its language and layout too) even
after git was allowed. The owner decided on 2026-12-22 that both refuse there.

## Decomposition

- [x] `bind` refuses before it writes anything; `setup` binds through it

## Implementation Plan

1. `bin/cli/bind.mjs`: with no binding found, ask `noVault("")`; if git refused,
   fail with its reason before the first write.
2. `scripts/no-vault.mjs`: "then retry" would send a refused `bind` into writing
   that separate binding; it now says to check `waypost status` first.

## Acceptance Criteria

- [x] where git refuses the directory and no binding is found, `bind` (with `--force` too) and `setup` (with `--dry-run` too) exit with git's reason and write nothing, and the worktree inherits again once git answers — evidence: tests/no-vault.test.mjs#"bind and setup write nothing where git refuses the directory, and work again once it does not"
- [x] a project with its own binding, and an unbound one git reads, bind as before — evidence: tests/no-vault.test.mjs#"bind and setup write nothing where git refuses the directory, and work again once it does not"; tests/no-vault.test.mjs#"an unbound project git reads normally is still told to bind"

## Final Summary

`waypost bind` and `waypost setup` refuse, exit 1 and write nothing where git
refuses the directory and no binding is found; once git answers, a worktree
inherits the main binding again. The check sits in `bind`, before its first
write, and `--force` does not skip it.

Tests: the full suite in a clean worktree on fe9927f, 2799 passed, 0 failed, 10
skipped. A fresh-context review followed; its fixes (the "then retry" wording,
the exit code asserted) were checked with the four affected test files, 31
passed, not with another full run. The `--dry-run` follow-up of 2026-12-23: the
full suite on 9f8a52f, 2815 passed, 0 failed, 10 skipped. Not run on Windows.

Left open: `bind` still writes a separate binding when git gives no answer
within 5 s, or when the main checkout moved.

## Technical Notes

The refusal covers an unbound main checkout too (a CI container whose checkout
belongs to another user): allow it with `safe.directory` first, then bind.

`setup` asks for itself before it prints a step, so `--dry-run` refuses too
(added on 2026-12-23, once another session had released `bin/cli/setup.mjs`).

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-22*
