---
type: story
id: "story-the-audit-workflow-and-the-signing-recipes-as-code-with-a-test-per-invariant"
epic: "WP-26"
title: "The audit workflow as a file under test, with pin.mjs and the pin-upgrade review"
status: planned
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-27
external_refs: {}
tags: []
code_refs: ["tests/helpers/closure-lint.mjs", "tests/scope-closure.test.mjs", "scripts/audit/pin.mjs (planned)", "scripts/audit/scope-audit.yml (planned)", "scripts/audit/upgrade.mjs (planned)", "scripts/audit/inventory.mjs (planned)", "scripts/audit/recipes/digest.sh (planned)", "tests/scope-pin.test.mjs (planned)", "tests/scope-workflow.test.mjs (planned)", "tests/scope-pin-upgrade.test.mjs (planned)"]
specs: []
blocked_by: ["WP-26/story-the-owners-review-what-a-signature-would-settle-printed-safely"]
started_at: null
closed_at: null
plan_updated_at: null
---

# The audit workflow as a file under test, with pin.mjs and the pin-upgrade review

| Field | Value |
|---|---|
| **Epic** | [WP-26](../epic.md) |
| **Status** | planned |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

The required check that an agent cannot change: `scope-audit.yml` under
invariants R1–R6, and `pin.mjs`, which fetches the pinned closure and
compares its digest before a line of it runs (scope ADR §3 and §4). The
workflow is a file under test, not adopted here: adoption, the rulesets and
the recovery ADR's code are not part of it.

Narrowed on 2026-12-27, when it also held what are now "Signatures in the
scope audit: key lines, shared vectors and scope audit --keys", "The owner's
review: what a signature would settle, printed safely", "The owner's signing
recipes, with a test per invariant S1 to S12" and "The live runbook of the
scope audit on GitHub, macOS, Linux and Windows".

## Decomposition

- [ ] 1. `pin.mjs`, its fold compared with the main one, and the digest
      recipe: the same digest from both.
- [ ] 2. `scripts/audit/scope-audit.yml`, each `run:` block taken from the
      file and run against a local remote.
- [ ] 3. The pin-upgrade review with the closure diff, the inventory and the
      size budget.
- [ ] 4. The workflow on the throwaway repository: what only GitHub answers
      about the artifact, a re-run and the runner's versions.
- [ ] 5. Docs, a critic and a reviewer pass.

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

## Acceptance Criteria

Each names items of the ADR's Acceptance, which stays the contract.

- [ ] R1–R6 each have a test named by the invariant's number, and their items
      under **Invariants R1–R6 and S1–S12** hold.
- [ ] **Workflow files and pushes**, **Pin and closure** and **Fetch** hold,
      and the parts of **The audit's own zone** that a pull request decides.
- [ ] The workflow ran on the throwaway repository, its answers recorded in
      `docs/vault/ops/`.
- [ ] `npm test` passes on Node 20, 22 and 24.
- [ ] A critic pass on the code.

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

- **Two Actions policies, not one** (measured 2026-12-27): a policy that
  allows `pull_request_target` for `scope-audit.yml` lifts GitHub's default
  block from every other workflow of the repository. A second policy, over
  `~ALL` without that path and without the event, puts it back. The ADR's
  precondition 5 is amended with it. A blocked run leaves no check run, so
  the required check stays "expected", not red; it blocks the merge.
- For the ADR: R4 says that at an exit other than 0, 2 or 4 the closure has
  written nothing on stdout. When stdout itself takes only a part, it has
  written that part, so the step goes by the status alone. The canonical `scope-audit.yml` lives in `scripts/audit/`, so
  the digest covers it and it is not live here; whether a new pin descends
  from the old one needs history, so a fetch of commits alone; signatures in
  Waypost's own range name no keys to check against, and the line goes.
- `pin.mjs` refuses Node below 22.12 while CI also runs Node 20: its pure
  functions are tested everywhere, the whole run from 22.12.
- The job needs a `timeout-minutes`: R5 limits what a review prints, not how
  long it is worked on, and a push of many large files that differ keeps the
  audit busy for hours otherwise. It is no answer to a cost that stands in the
  base, which it would turn into a lock. The render step can hold the body to the
  size its first line states (`paths <n> bytes <m>`).
- The changed `url` of the pin is a warning of the review (ADR §4, list item
  2); `review.mjs` leaves it to this story, with the pin's reader.
- The hosted runner has Node 24, git 2.56 and PowerShell 7.6: no `setup-*`
  action is needed.

## Dependencies

- Blocked by "The owner's review: what a signature would settle, printed
  safely".
- [Ask GitHub on a throwaway repository whether the scope audit can run
  there](../../../ops/ask-github-on-a-throwaway-repository-whether-the-scope-audit-can-run-there.md).
- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) (ADR, proposed).

## Attachments

- None.

---

*Last updated: 2026-12-27*
