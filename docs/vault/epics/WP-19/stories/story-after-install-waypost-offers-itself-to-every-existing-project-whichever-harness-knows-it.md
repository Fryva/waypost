---
type: story
id: "story-after-install-waypost-offers-itself-to-every-existing-project-whichever-harness-knows-it"
epic: "WP-19"
title: "After install Waypost offers itself to every existing project, whichever harness knows it"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-22
updated: 2026-12-22
external_refs: {}
tags: []
code_refs: ["scripts/projects.mjs", "bin/cli/setup-projects.mjs", "tests/projects.test.mjs", "scripts/no-vault.mjs", "scripts/agents.mjs", "bin/cli/setup.mjs", "bin/cli/status.mjs", "bin/cli/brief.mjs", "harnesses/claude.json", "harnesses/codex.json", "harnesses/opencode.json", "tests/env.mjs", "tests/harness.test.mjs"]
specs: []
started_at: "2026-12-22T07:51:40.382Z"
closed_at: "2026-12-22T20:16:43.012Z"
plan_updated_at: "2026-12-22T07:51:40.382Z"
---

# After install Waypost offers itself to every existing project, whichever harness knows it

| Field | Value |
|---|---|
| **Epic** | [WP-19](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

A project that existed before Waypost was installed can be developed for weeks
without it, and nobody is told. After install the owner sees every such project
and connects all, some or none. It works with any set of harnesses, Claude Code
absent included. Decision: [Existing projects are offered Waypost after install, never connected without the owner's yes](../../../adr/existing-projects-are-offered-waypost-after-install-never-connected-without-the-owners-yes.md).

## Decomposition

- [x] `projects` in the claude, codex and opencode registry entries
- [x] `scripts/projects.mjs`: known projects, neighbours, the recorded answer
- [x] `waypost setup --projects`: list, terminal question, `all|none|<path>…`
- [x] the one-line offer in `waypost`, `brief` and at the end of `setup`
- [x] README, CLI reference, harness reference, help, changelog

## Implementation Plan

<!-- Route through the covering spec's contracts: which contracts, in what order, which files. Filled at the gate. -->

## Acceptance Criteria

- [x] with no Claude Code files at all, projects known to Codex and OpenCode are listed — evidence: tests/projects.test.mjs#"with no Claude Code on the computer, projects known to Codex and OpenCode are offered"
- [x] without a terminal or inside a harness the list is printed and no project changes — evidence: tests/projects.test.mjs#"at a terminal, only all, none or numbers do anything"
- [x] picked projects are bound and get their harness's roles and instruction block; the others are untouched and stay on offer until `none` — evidence: tests/projects.test.mjs#"a harness connects only with the owner's yes, for the harnesses used there, never for the one asking"
- [x] no answer records nothing — evidence: tests/projects.test.mjs#"at a terminal, only all, none or numbers do anything"
- [x] `brief` in an unbound project proposes `waypost setup` and writes nothing — evidence: tests/projects.test.mjs#"brief in an unbound project proposes setup and writes nothing; elsewhere it offers nothing"
- [x] no spelling of an answer connects the project it is typed in, and an earlier no holds against `all` — evidence: tests/projects.test.mjs#"no spelling of an answer connects the project it is typed in", "a no holds: for one project or all, from any directory of it, and against a later all"
- [x] a cloned repository cannot say which of the owner's files are read — evidence: tests/projects.test.mjs#"a repository cannot say which of the owner's files are read"

## Final Summary

`waypost setup --projects` lists the projects on this computer that do not use
Waypost and connects only what the owner names; a no is recorded, holds against
a later `all` and against an agent's plain `setup`. Every command that finds no
vault says how the project stands. Two defects found on the way are fixed: Codex's
routing block went into a file Codex does not read, and `setup` ignored words it
did not know, so `setup none` connected the current project.

Checked on macOS: the full suite in a copy with no binding, 23 seeded faults,
two critic passes and one reviewer pass. Not checked: Windows, Linux, a live
Codex sandbox.

## Dependencies

- none

---

*Last updated: 2026-12-22*
