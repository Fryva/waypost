---
type: story
id: "story-the-scope-rule-its-closure-waypost-commit-and-scope-check"
epic: "WP-26"
title: "waypost commit, merge and scope check refuse on the scope rule"
status: planned
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-23
external_refs: {}
tags: []
code_refs: ["scripts/scope.mjs (planned)", "scripts/scope-local.mjs (planned)", "scripts/commit-scope.mjs (planned)", "scripts/commit.mjs", "bin/waypost.mjs", "bin/cli/help.mjs", "agents/reviewer.md", "docs/cli-reference.md", "tests/scope-cli.test.mjs (planned)", "tests/scope-commit.test.mjs (planned)", "tests/scope-merge.test.mjs (planned)"]
specs: []
blocked_by: ["WP-26/story-the-scope-rule-in-its-audit-closure-checked-by-an-oracle-over-random-histories", "WP-26/story-doctor-checks-zones-and-story-scopes-and-waypost-story-scope-add-writes-one"]
started_at: null
closed_at: null
plan_updated_at: null
---

# waypost commit, merge and scope check refuse on the scope rule

| Field | Value |
|---|---|
| **Epic** | [WP-26](../epic.md) |
| **Status** | planned |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

An agent working in a repository with protected zones is told before it
edits a zone path, and `waypost commit` and `waypost merge` refuse to
commit one without a basis. This story puts the closure's rule behind the
local commands, as the scope ADR decides in §4 (the message) and §5
(entry points).

Split on 2026-12-22 from a larger story: the rule is in "The scope rule in its audit closure, checked by an oracle over random histories", `doctor` and
`story scope add` in "Doctor checks zones and story scopes, and waypost story scope add writes one". Out of it too, in "The audit
workflow and the signing recipes as code, with a test per invariant":
`scope-audit.yml`, `pin.mjs`, the owner's review, signatures and the
recipes; and in later stories the hook and recovery. Without a required
check the local refusal is a guard against a wandering agent, not a
guarantee.

## Decomposition

- [ ] The local base and the local verdict (§5), and the unchanged path of
      a repository without zones.
- [ ] `waypost scope check` and `waypost scope audit --range`, with their
      exit codes; `--keys` parses its arguments and exits 2 until the
      signature check exists.
- [ ] `waypost commit` with zones: the tree each mode will commit,
      evaluated before `git commit`; the check of the reported commit
      after it; the assembled-message check; `Waypost-Story` from the
      claim.
- [ ] `waypost merge` with zones: a refusal that leaves the merge in
      progress and prints the literal restore command.
- [ ] `agents/reviewer.md` and its rendered copies, `docs/cli-reference.md`,
      `CHANGELOG.md`.

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

## Acceptance Criteria

Each names items of the ADR's Acceptance; the list there is the contract
and is not repeated here.

- [ ] **No zones**: `waypost commit` and `waypost merge` give the same
      commits, trailers, hooks and index as before.
- [ ] **Local base**, **Local verdict**, **`commit` with zones**, **`commit`
      modes**, **`merge`** and **Messages** hold; a refusal exits 4 before
      `git commit` with the real index unchanged.
- [ ] The commands' half of **Zones**, **Story** (a missing claim names
      `--story`) and **Trailer keys** holds.
- [ ] **The audit's own zone** holds locally, in `commit` and `scope check`.
- [ ] A zone of a `proposed` ADR refuses nothing: `commit` and `scope check`
      say what it would refuse, as a note.
- [ ] **Text**: printed ids, paths and `why` are escaped.
- [ ] **CLI**: `scope check` exits 0, 2, 3 and 4 as the ADR says;
      `scope audit --keys` never passes while signatures are not verified.
- [ ] **Scale**: the number of git processes a command starts does not grow
      with the number of zone paths; a path that is not valid UTF-8 is
      named in a refusal and in `scope check` once, as "lies in every zone".
- [ ] `npm test` passes on Node 20, 22 and 24.
- [ ] A critic pass on the code.

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

- **This repository is judged from the day this lands.** The scope ADR
  itself holds `protect`, and any candidate, `proposed` or not, puts
  `waypost commit` on the path with zones (§5): the story comes from the
  claim, and `Waypost-*` trailers written by hand in `-m` are refused. No path is
  refused while no zone is active; accepting that ADR is then a fence
  crossing. Tell the owner before it lands.
- The installed `waypost` runs this checkout, so a half-saved edit of
  `scripts/commit.mjs` breaks every session: work in a worktree, after the
  "waypost who names who holds a path…" story commits its edits of
  `scripts/commit.mjs`, `scripts/lib.mjs` and `bin/waypost.mjs`.
- `bin/waypost.mjs` has a 14,000-byte ceiling in `tests/harness.test.mjs`
  and is close to it.
- `git()` in `scripts/commit.mjs` has a 20-second timeout and `die()` exits
  1; `merge` drops `--story` and `--task`; the last line prints `HEAD`, not
  the commit git reported. All four change where zones apply.
- CI runs `ubuntu-latest` only: items the ADR marks "on Windows" wait for
  the Windows VM and the runbook of the audit workflow's story.

## Dependencies

- Blocked by "The scope rule in its audit closure, checked by an oracle over random histories" and
  "Doctor checks zones and story scopes, and waypost story scope add writes one".
- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) (ADR, proposed). It stays
  `proposed` until this epic's stories are done, so this story names no
  spec.

## Attachments

- None.

---

*Last updated: 2026-12-21*
