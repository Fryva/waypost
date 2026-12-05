---
type: story
id: "story-doctor-sees-a-lost-memory-index-and-reaches-parts-through-their-parent"
epic: "WP-22"
title: "Doctor sees a lost Memory index and reaches parts through their parent"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-05
updated: 2026-12-05
external_refs: {}
tags: []
code_refs: ["scripts/memory.mjs", "tests/memory.test.mjs", "tests/harness.test.mjs", "docs/cli-reference.md"]
specs: []
started_at: "2026-12-05T21:28:25.648Z"
closed_at: "2026-12-05T21:47:14.978Z"
plan_updated_at: "2026-12-05T21:28:25.648Z"
---

# Doctor sees a lost Memory index and reaches parts through their parent

| Field | Value |
|---|---|
| **Epic** | [WP-22](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Implements the code of ADR [Project Memory at scale: pointers grouped in one index, volume reduced by the owner](../../../adr/project-memory-at-scale-pointers-grouped-in-one-index-volume-reduced-by-the-owner.md)
(Decisions 2, 3 and 8). In the live run an OpenCode session replaced a 294-pointer index
with a 321-byte one and `waypost doctor --memory` exited 0; Fryva's parts linked from their
parent were reported as orphans; the 80 % warning gave the owner no direction.

## Decomposition

<!-- Granular checklist of concrete tasks. Each item should be small enough to complete in a session. -->

- [x] Advice sentence (≤ 60 characters, for the owner) on `memory-index-limit`
- [x] Parts `<name>--NN-*` reachable through a pointed parent's first 20 000 characters
- [x] `memory-index-lost` (`issue`): `absent` beside ≥ 10 topics; < 10 % pointed; ≥ 5 fewer pointers or a lost `Format:` line against the Memory's own git `HEAD`
- [x] Orphans over half: `warn`
- [x] Tests, budget fixture with every finding, CLI reference

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

1. `scripts/memory.mjs`: split pointer counting out of `measureMemory` into a helper that
   returns the pointed topic set for an index text (used for the working index and for
   `HEAD`); extend it with parts reached through pointed parents (Decision 3).
2. Orphan severity and `memory-index-lost` in `measureMemory`; the `HEAD` read in a small
   helper with `spawnSync("git", …)`, a timeout and the top-level check.
3. `computeMemory`: `absent` counts topic files and may add `memory-index-lost`.
4. The advice sentence appended to both `memory-index-limit` messages.
5. Tests in `tests/memory.test.mjs`; the budget fixture in `tests/harness.test.mjs` gets a
   git `HEAD`; `docs/cli-reference.md` names the new finding.

## Acceptance Criteria

<!-- How do we know we're done? Each criterion testable. Checked only with
     evidence at close: - [x] <criterion> — evidence: <path>#"<test title>" | <command> | <file>:<line> -->

- [x] The advice sentence follows `memory-index-limit` at `warn` and `issue` only, ≤ 60 characters — evidence: tests/memory.test.mjs#"E: the owner's advice follows the size finding at warn and issue only, at most 60 characters"
- [x] A part is not an orphan when its parent is pointed and links it as `[[stem]]`, `[[stem|…]]`, `[[stem.md]]` or `](stem.md)` within 20 000 characters; a part of a part, a late link and an unpointed parent leave it an orphan; a header line is not a pointer — evidence: tests/memory.test.mjs#"E: a part is reached through its pointed parent in every link form, within 20000 characters" | tests/memory.test.mjs#"E: a part stays an orphan when its parent has no pointer, links it late, or is itself a part" | tests/memory.test.mjs#"E: a link ending exactly at character 20000 counts; one crossing it does not" | tests/memory.test.mjs#"E: a header line is not a pointer"
- [x] `memory-index-lost` fires for `absent` with 10 topics (not 9), for < 10 % pointed (not under 10 topics), for 5 fewer pointers than `HEAD` (not 4) and for a lost `Format:` line; replaces the orphan line — evidence: tests/memory.test.mjs#"E: an absent index beside 10 topics is a lost index, beside 9 nothing" | tests/memory.test.mjs#"E: fewer than 10 % pointed is a lost index; over half orphaned a warn; under 10 topics never" | tests/memory.test.mjs#"E: against the Memory's own git HEAD, 5 fewer pointers or a lost Format: line is a lost index"
- [x] No comparison for a Memory inside a parent repository, without git or without a commit; a doctor run leaves the Memory directory, `.git` included, byte-identical — evidence: tests/memory.test.mjs#"E: no comparison without git, without a commit, or for a Memory inside a parent repository" | tests/memory.test.mjs#"E: a doctor run leaves a git Memory, .git included, byte-identical"
- [x] `doctor --memory` with every finding firing stays under `BUDGET_MEMORY` (1 000) — evidence: tests/harness.test.mjs#"doctor --memory stays small with a Memory over every threshold"

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

`scripts/memory.mjs`: the owner's advice on both size findings; parts reached through a
pointed parent; `memory-index-lost` (`absent` beside ≥ 10 topics, < 10 % pointed, ≥ 5 fewer
pointers or a lost `Format:` line against the Memory's own git `HEAD`, read with
`--no-optional-locks` only when the Memory directory is the top level); over half orphaned
is a `warn`. Tests: `node --test tests/memory.test.mjs tests/harness.test.mjs` (all pass;
a fresh-context reviewer pass found every criterion met, its should-fix items — the
top-level check under test, an isolated git in the budget fixture — applied). Budget: 899
characters with the lost-index line, the orphan-`warn` variant also checked. Owner's edits
of the ADR applied on the macOS host; guest hosts still need `autoDreamEnabled: false`.
Not done: a CHANGELOG entry.

## Technical Notes

<!-- Implementation hints, constraints, gotchas. -->

Waypost never writes Memory. `HEAD` is read with `git --no-optional-locks show HEAD:MEMORY.md`
only when `rev-parse --show-toplevel` is the Memory directory itself; any failure is silent.

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-05*
