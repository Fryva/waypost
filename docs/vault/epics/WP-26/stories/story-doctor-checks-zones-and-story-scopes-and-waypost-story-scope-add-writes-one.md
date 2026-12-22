---
type: story
id: "story-doctor-checks-zones-and-story-scopes-and-waypost-story-scope-add-writes-one"
epic: "WP-26"
title: "Doctor checks zones and story scopes, and waypost story scope add writes one"
status: planned
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-21
external_refs: {}
tags: []
code_refs: ["scripts/doctor-scope.mjs (planned)", "scripts/story-scope.mjs (planned)", "scripts/doctor.mjs", "scripts/story-section.mjs", "bin/cli/artifacts.mjs", "bin/cli/core.mjs", "tests/doctor-scope.test.mjs (planned)", "tests/story-scope.test.mjs (planned)"]
specs: []
blocked_by: ["WP-26/story-the-scope-rule-in-its-audit-closure-checked-by-an-oracle-over-random-histories"]
started_at: null
closed_at: null
plan_updated_at: null
---

# Doctor checks zones and story scopes, and waypost story scope add writes one

| Field | Value |
|---|---|
| **Epic** | [WP-26](../epic.md) |
| **Status** | planned |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

`waypost doctor` validates zones and story scopes with the closure's own
reader, and `waypost story scope add` writes a story's `scope` (scope ADR
§5's `doctor` row and §6), so a wrong zone is found before any command
refuses on it.

## Decomposition

- [ ] `scripts/doctor-scope.mjs`, called beside the guards in
      `scripts/doctor.mjs`: every check of §5's `doctor` row.
- [ ] `scripts/story-scope.mjs`: the shape and reading of `scope`.
- [ ] `waypost story scope add`, a preview, then `--write`.
- [ ] The previous release's `doctor` on a fixture vault.

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

## Acceptance Criteria

Each names items of the ADR's Acceptance, which stays the contract.

- [ ] The `doctor` half of **Zones**, **Reader** and **The audit's own
      zone** holds, and of **Scale**: a tracked path that is not valid
      UTF-8 is a warning.
- [ ] **Text**: a `why` with control, bidi, tag or variation characters is a
      `doctor` issue; what `doctor` prints is escaped.
- [ ] **CLI**: `--touches a b` reports `b` as an error; `story scope add`
      previews, writes with `--write`, and leaves the session's claim as it
      was.
- [ ] A `scope` in block form gets the finding block-form `guards` has.
- [ ] **Compatibility**: the previous release's `doctor` on a fixture vault
      with `protect` and `scope` finds no issue, in CI too.
- [ ] `npm test` passes on Node 20, 22 and 24.

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

- `bin/cli/artifacts.mjs` ends every `story` mode with `claimForStory`,
  which releases the claim for any mode but `plan`: `scope add` must skip
  it.
- **Compatibility** needs the previous release's tag, and CI checks out
  without tags: `fetch-depth: 0`, which the ADR puts in the adoption
  commit, comes forward here.
- A story at `epics/<id>/story-*.md`, outside `stories/`, never satisfies
  an `allow` (§3); `doctor` says so.

## Dependencies

- Blocked by "The scope rule in its audit closure, checked by an oracle over random histories".
- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) (ADR, proposed).

## Attachments

- None.

---

*Last updated: 2026-12-21*
