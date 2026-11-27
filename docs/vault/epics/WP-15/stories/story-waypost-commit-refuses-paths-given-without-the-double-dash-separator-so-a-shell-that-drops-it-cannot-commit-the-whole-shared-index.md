---
type: story
id: "story-waypost-commit-refuses-paths-given-without-the-double-dash-separator-so-a-shell-that-drops-it-cannot-commit-the-whole-shared-index"
epic: "WP-15"
title: "waypost commit refuses paths given without the double-dash separator, so a shell that drops it cannot commit the whole shared index"
status: planned
priority: p2
assignee: "Ivan Morozov"
created: 2026-11-27
updated: 2026-11-27
external_refs: {}
tags: []
code_refs: ["scripts/commit.mjs", "tests/commits.test.mjs"]
specs: []
started_at: null
closed_at: null
plan_updated_at: null
---

# waypost commit refuses paths given without the double-dash separator, so a shell that drops it cannot commit the whole shared index

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | planned |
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

- [ ] `commit` refuses any positional argument outside `-m`'s value when no
  `--` was given, naming the fix (`--` lost? quote it: `'--'`)
- [ ] the same refusal text names the PowerShell case
- [ ] tests in `tests/commits.test.mjs`
- [ ] Windows: reproduce through the npm-installed shim, with another path
  staged first, before and after the fix

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

## Acceptance Criteria

<!-- How do we know we're done? Each criterion testable. Checked only with
     evidence at close: - [x] <criterion> — evidence: <path>#"<test title>" | <command> | <file>:<line> -->

- [ ] `waypost commit -m x a.md` (no `--`) refuses, stages nothing and
  leaves the shared index as it was, with another path already staged
- [ ] `waypost commit -m x -- a.md` still commits only `a.md`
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
