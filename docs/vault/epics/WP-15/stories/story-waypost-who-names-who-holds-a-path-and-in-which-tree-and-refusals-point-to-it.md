---
type: story
id: "story-waypost-who-names-who-holds-a-path-and-in-which-tree-and-refusals-point-to-it"
epic: "WP-15"
title: "waypost who names who holds a path and in which tree, and refusals point to it"
status: in-progress
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-21
external_refs: {}
tags: []
code_refs: ["scripts/presence-places.mjs", "bin/cli/who.mjs", "bin/waypost.mjs", "scripts/lib.mjs", "scripts/presence.mjs", "scripts/commit.mjs", "scripts/brief.mjs", "tests/who.test.mjs", "bin/cli/help.mjs", "docs/cli-reference.md", "skills/waypost-commit/SKILL.md", "tests/harness.test.mjs"]
specs: []
started_at: "2026-12-21T22:18:03.730Z"
closed_at: null
plan_updated_at: "2026-12-21T22:18:03.730Z"
---

# waypost who names who holds a path and in which tree, and refusals point to it

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | in-progress |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Stage 1 of the ADR [Find and ask](../../../adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md): a blocked session sees who holds a
path, in which working tree and how recently, and who else worked here in the
last day; every refusal says which command to run next. No messages yet, so
no `ask` line is printed.

## Decomposition

- [x] records carry `git_dir` beside `common_dir`; `treeOf`/`placeOf` (§1)
- [x] `waypost who <path…>` with `--all` and `--json` (§2)
- [x] next step in the `lease`, `commit`, claim and merge refusals and in `brief` (§4)
- [x] CLI reference, help and the `waypost-commit` skill name the command
- [ ] the VM and Windows record

## Implementation Plan

1. `scripts/lib.mjs`: `gitDirs()` asks git once for both directories;
   `gitCommonDir()` keeps its string answer.
2. `scripts/presence-places.mjs`: tree, place, one-shot and possibly-you
   marks, escaping, the printable form of a path in a command.
3. `scripts/presence.mjs`: the beat and `acquire` write `git_dir`.
4. `bin/cli/who.mjs`, dispatched from `bin/waypost.mjs` as a quiet command.
5. The refusal lines, then tests, reference, help and skill.

## Acceptance Criteria

- [x] places: main, symlinked root, another case, separate git dir, submodule, linked worktree, removed, `rm -rf`-ed, `locked`, relative `gitdir`, another host's record, no `git_dir`, a git dir outside `worktrees/`
- [x] the beat and `acquire` write both `common_dir` and `git_dir`
- [x] `who`: exact, directory, legacy and cross-vault-boundary leases, case pairs, liveness and age, ordering, cap and `--all`, nobody recorded, escaping, no path
- [x] one-shot ids with and without `-wt<hash>` and with a host name ending in digits are marked and folded
- [x] the 24 h horizon on first sight and after an observed `seq` change
- [x] `who` does not beat and writes nothing to the coordination directory; 50 paths stay within an output budget
- [x] the stage 1 lines of ADR §4 for `lease`, `commit`, claim, merge and `brief` run back through `bin/waypost.mjs`; safe paths bare, others as a placeholder with an escaped literal; no `ask` line
- [x] `bin/waypost.mjs` stays within 14 000 bytes
- [ ] recorded here: `git rev-parse --path-format=absolute --absolute-git-dir --git-common-dir` on the Linux VM mount and on Windows (`\\Mac\…` and a mapped drive), in the main checkout and in a linked worktree made on that host, and the Mac's `who` listing those sessions as `this tree (via <host>)`

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

`scripts/presence.mjs` exports are pinned by `tests/presence-checkout.test.mjs`; the place functions live in a module of their own.

## Dependencies

- ADR [Find and ask](../../../adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md), accepted 2026-12-22

## Attachments

-

---

*Last updated: 2026-12-21*
