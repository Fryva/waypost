---
type: story
id: "story-waypost-commit-refuses-paths-given-without-the-double-dash-separator-so-a-shell-that-drops-it-cannot-commit-the-whole-shared-index"
epic: "WP-15"
title: "waypost commit refuses paths given without the double-dash separator, so a shell that drops it cannot commit the whole shared index"
status: in-progress
priority: p2
assignee: "Ivan Morozov"
created: 2026-11-27
updated: 2026-11-27
external_refs: {}
tags: []
code_refs: ["scripts/commit.mjs", "tests/commits.test.mjs"]
specs: []
started_at: "2026-11-27T20:21:10.511Z"
closed_at: null
plan_updated_at: "2026-11-27T20:21:10.511Z"
---

# waypost commit refuses paths given without the double-dash separator, so a shell that drops it cannot commit the whole shared index

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | in-progress |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

`waypost commit -m "…" -- <paths>` is the form AGENTS.md, the
`waypost-commit` skill and the `sharedTree` warning give every agent.
`scripts/commit.mjs` reads paths only after `--` and ignores other
positionals. On Windows `waypost` installed by npm is a `.ps1` shim, a
PowerShell command, and PowerShell consumes a bare `--` when it calls one
(about_Parsing; npm/cli#7375 is the same loss through `npm.ps1`). The paths
then arrive as positionals, are ignored, and the commit takes the whole
shared index under this session's trailers — the class 562b697 fixed. Found
by the critic pass on "Find and ask" revision 8; not yet reproduced through
a real shim.

## Decomposition

<!-- Granular checklist of concrete tasks. Each item should be small enough to complete in a session. -->

- [x] `commit` refuses any positional argument outside `-m`'s value when no
  `--` was given, naming the fix (`--` lost? quote it: `'--'`) — also an
  unknown option (`-a`, a path starting with `-`) and a path before a `--`
  that is present; known options are an allowlist in `scripts/commit.mjs`
- [x] the same refusal text names the PowerShell case
- [x] tests in `tests/commits.test.mjs`
- [ ] Windows: reproduce through the npm-installed shim, with another path
  staged first, before and after the fix

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

1. `scripts/commit.mjs` `main()`: right after the message check, before
   reconcile or any git write, collect the arguments before `--` that are not
   flags and not the value of `-m`/`--message`/`--story`/`--task`/`--id`; any
   such argument refuses with exit 1, naming them, the `-- <paths>` form and
   the quoted `'--'` for PowerShell. This also covers a path placed before a
   `--` that is present, which was silently ignored the same way.
2. `tests/commits.test.mjs`: with another path staged, `commit -m x a.txt`
   refuses, HEAD and the index are unchanged; `-m x -- a.txt` still commits
   only `a.txt`; `--story`/`--task` values are not taken for paths.
3. Windows through the npm shim: owner's VM run, outcome recorded here.

## Acceptance Criteria

<!-- How do we know we're done? Each criterion testable. Checked only with
     evidence at close: - [x] <criterion> — evidence: <path>#"<test title>" | <command> | <file>:<line> -->

- [x] `waypost commit -m x a.md` (no `--`) refuses, stages nothing and
  leaves the shared index as it was, with another path already staged — evidence: tests/commits.test.mjs#"a path or an unknown flag before -- (a shell ate it) refuses and commits nothing, not the whole index"
- [x] `waypost commit -m x -- a.md` still commits only `a.md` — evidence: tests/commits.test.mjs#"explicit paths commit only those paths; what is staged besides stays staged and is named" | tests/commits.test.mjs#"a path or an unknown flag before -- (a shell ate it) refuses and commits nothing, not the whole index"
- [ ] on Windows in `powershell.exe` 5.1 and `pwsh` 7 through the npm shim:
  `waypost commit -m x -- a.md` with another path staged either commits
  only `a.md` or refuses — never the other path; the outcome is recorded

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

Positional parsing: `scripts/commit.mjs` around the `--` split and the
`nothing staged` refusal. `'--'` in quotes reaches the shim's `$args` in
PowerShell and is plain `--` in sh/bash/zsh, so the refusal can suggest it.

## Dependencies

- Related: ADR "Find and ask" (proposed), Context — found on the way.

## Attachments

-

---

*Last updated: 2026-11-27*
