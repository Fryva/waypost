---
type: story
id: "story-the-owners-review-what-a-signature-would-settle-printed-safely"
epic: "WP-26"
title: "The owner's review: what a signature would settle, printed safely"
status: planned
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-27
updated: 2026-12-27
external_refs: {}
tags: []
code_refs: ["scripts/audit/rule.mjs", "scripts/audit/history.mjs", "scripts/audit/text.mjs", "tests/scope-oracle.test.mjs", "scripts/audit/review.mjs (planned)", "scripts/audit/diff.mjs (planned)", "scripts/audit/landed.mjs (planned)", "scripts/audit/scope-audit.mjs (planned)", "tests/scope-review.test.mjs (planned)", "tests/scope-review-output.test.mjs (planned)"]
specs: []
blocked_by: ["WP-26/story-signatures-in-the-scope-audit-key-lines-shared-vectors-and-scope-audit-keys"]
started_at: null
closed_at: null
plan_updated_at: null
---

# The owner's review: what a signature would settle, printed safely

| Field | Value |
|---|---|
| **Epic** | [WP-26](../epic.md) |
| **Status** | planned |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Before the owner signs, they read what the signature would settle: which
zones, whose commits, what a fence opens. This story makes that review and
prints it so that nothing in a file, a name or a message can act on the
owner's terminal, together with the audit's entry point `scope-audit.mjs`,
which the workflow of the next story starts (scope ADR §3 and §4).

## Decomposition

- [ ] 1. The review's line grammar, the reasons of `refused` and the line for
      a file too large to show, written into the ADR before any code: the
      owner's recipes parse the same lines.
- [ ] 2. What a signature on `h` would settle: `rule.mjs` gives the signers
      and decisions it already computes, `review.mjs` shows them.
- [ ] 3. Owner-safe output: `diff.mjs`, diffs taken by blob id.
- [ ] 4. The entry point `scope-audit.mjs`, the head's keys, the push verdict
      and the squash follow-up.
- [ ] 5. Docs, a critic and a reviewer pass.

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

## Acceptance Criteria

Each names items of the ADR's Acceptance, which stays the contract.

- [ ] **What a fence review shows**, **Summary**, **Owner-safe output**,
      **Output**, **Squash follow-up**, **Audit** and the printed half of
      **Text** hold, the parts of **Approvals** that a pull request decides,
      and of **Scale** the review's line for a path that is not valid UTF-8.
- [ ] A property test: over the oracle's random histories, adding the
      signature the review offers settles what the review says it settles.
- [ ] R5 holds, by a test named by its number.
- [ ] `npm test` passes on Node 20, 22 and 24.
- [ ] A critic pass on the grammar and on the code.

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

- For the ADR: a diff "over the plumbing's paths" cannot name a path that is
  not valid UTF-8, so the diff goes by blob id, whose hunks are the same; an
  added empty file has no hunk and is not a refusal. One git process per
  printed path contradicts **Scale**, which should speak of the rule alone.
- For the owner to decide at step 1: a file over 1 MiB gets a "not shown"
  line and a separate `[y/N]` in place of typing its name; `scope show`,
  which no acceptance item names, is not built.
- A probe on 22,503 random cases settled as offered; 2,648 of them needed an
  approval after the fence.

## Dependencies

- Blocked by "Signatures in the scope audit: key lines, shared vectors and
  scope audit --keys".
- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) (ADR, proposed).

## Attachments

- None.

---

*Last updated: 2026-12-27*
