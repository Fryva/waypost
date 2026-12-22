---
type: story
id: "story-waypost-who-names-who-holds-a-path-and-in-which-tree-and-refusals-point-to-it"
epic: "WP-15"
title: "waypost who names who holds a path and in which tree, and refusals point to it"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-22
external_refs: {}
tags: []
code_refs: ["scripts/presence-places.mjs", "bin/cli/who.mjs", "bin/waypost.mjs", "scripts/lib.mjs", "scripts/presence.mjs", "scripts/commit.mjs", "scripts/brief.mjs", "tests/who.test.mjs", "bin/cli/help.mjs", "docs/cli-reference.md", "skills/waypost-commit/SKILL.md", "tests/harness.test.mjs"]
specs: []
started_at: "2026-12-21T22:18:03.730Z"
closed_at: "2026-12-22T03:26:52.505Z"
plan_updated_at: "2026-12-21T22:18:03.730Z"
---

# waypost who names who holds a path and in which tree, and refusals point to it

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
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
- [x] the VM and Windows record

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
- [x] recorded in Technical Notes: `git rev-parse --path-format=absolute --absolute-git-dir --git-common-dir` on the Linux VM mount and on Windows (`\\Mac\…` and a mapped drive), in the main checkout and in a linked worktree made on that host, and the Mac's `who` listing those sessions as `this tree (via <host>)`

## Final Summary

A blocked session can now ask who holds a path: `waypost who <path…>` names the
holder, its working tree and how recently it was seen, and who else worked here
in the last day. The `lease`, `commit`, claim and merge refusals and `brief`
name the next command. Presence and lease records carry `git_dir`, which is
what tells the main checkout from a worktree on any host.

Tests: a fresh-context review, its findings fixed; the full suite in a clean
worktree at 896bf16 gave 2774 passed, 10 skipped, 2 failed. The two (`AC12` in
`tests/limit.test.mjs`) inherited a `WAYPOST_PROJECT_DIR` set for that run and
pass without it. In a rerun of that file one other test hit its own 20 s
timeout under load; it passed in the full run and twice alone. Checked by hand
from the Mac against Debian and Windows 11 (Technical Notes).

Left open: the `no bound vault` message that hides git's ownership refusal in a
Windows worktree; the first read after a long absence showing silent sessions
as live. Stage 2 of the ADR (messages between sessions) is not started.

## Technical Notes

`scripts/presence.mjs` exports are pinned by `tests/presence-checkout.test.mjs`; the place functions live in a module of their own.

### Record from the other hosts (2026-12-22)

`git rev-parse --path-format=absolute --absolute-git-dir --git-common-dir`;
`<repo>` is `Documents/Swift/Projects/Waypost`.

| Host | Where | git dir | common dir |
|---|---|---|---|
| Debian 13.6, git 2.47.3 | main, `/media/psf/frost/<repo>` | `/media/psf/frost/<repo>/.git` | the same |
| Debian 13.6 | worktree made there, `/home/parallels/wp-who-linux` | `…/.git/worktrees/wp-who-linux` | `/media/psf/frost/<repo>/.git` |
| Windows 11, git 2.55.0 | main, `\\Mac\frost\<repo>` | `//Mac/frost/<repo>/.git` | the same |
| Windows 11 | main, mapped drive `W:\<repo>` | `//Mac/frost/<repo>/.git` | the same |
| Windows 11 | worktree made there, `%TEMP%\wp-who-win` | git refuses, see below; once allowed `//Mac/frost/<repo>/.git/worktrees/wp-who-win` | `//Mac/frost/<repo>/.git` |

The Mac's `who` listed the main-checkout sessions as `live, this tree (via
debian-13-6)` and `live, this tree (via FROSTBEBE)` (UNC and drive alike), and
the worktrees as `worktree wp-who-linux on debian-13-6` and `worktree
wp-who-win on FROSTBEBE`. No main checkout read as `place unknown`.

- **Windows refuses a new worktree of a shared repository.** Its git dir is on
  the share, so git answers `detected dubious ownership` (exit 128) until
  `safe.directory` names the worktree; the entry for the main checkout does not
  cover it. Waypost then cannot find the main worktree or its binding and says
  `no bound vault — run waypost bind`, which hides git's reason. Nothing is
  recorded, not even in `<vault>/.projectstore/`. The rows above were taken with
  `safe.directory` set for that one process.
- **First read after a long absence.** The Debian VM listed Mac sessions silent
  for hours as `live, last seen under a minute ago`: a changed `seq` counts as a
  fresh beat (the existing liveness rule, not `who`). The next reads age them.

## Dependencies

- ADR [Find and ask](../../../adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md), accepted 2026-12-22

## Attachments

-

---

*Last updated: 2026-12-22*
