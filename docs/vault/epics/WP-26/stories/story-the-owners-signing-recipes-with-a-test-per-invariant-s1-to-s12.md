---
type: story
id: "story-the-owners-signing-recipes-with-a-test-per-invariant-s1-to-s12"
epic: "WP-26"
title: "The owner's signing recipes, with a test per invariant S1 to S12"
status: planned
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-27
updated: 2026-12-27
external_refs: {}
tags: []
code_refs: ["scripts/audit/recipes/sign.sh (planned)", "scripts/audit/recipes/sign.ps1 (planned)", "tests/helpers/scope-recipe.mjs (planned)"]
specs: []
blocked_by: ["WP-26/story-signatures-in-the-scope-audit-key-lines-shared-vectors-and-scope-audit-keys", "WP-26/story-the-owners-review-what-a-signature-would-settle-printed-safely"]
started_at: null
closed_at: null
plan_updated_at: null
---

# The owner's signing recipes, with a test per invariant S1 to S12

| Field | Value |
|---|---|
| **Epic** | [WP-26](../epic.md) |
| **Status** | planned |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

The owner approves a protected change from a clone of their own, with a
recipe they have read: it checks the run and its review, shows it, asks,
signs, verifies the signature and pushes (scope ADR §1 and §4, S1–S12).

A signature stops intent only when the agent runs as another OS user, or on
another machine, without the owner's `gh` login (ADR §1, precondition 1).
Where the two share one login, the recipe and the check guard against drift
and mistakes alone.

## Decomposition

Cut again at its plan: about 2,400 lines in sh by a planner's estimate, and
as much again in PowerShell.

- [ ] 1. The owner's answers below, and the ADR revision they need.
- [ ] 2. The base: S4, S5 and the shared vectors under sh, dash and bash.
- [ ] 3. The smallest whole recipe, `approve <pr>`: S1–S5, S7, S8's checks,
      display, two confirmations, signature check and push, S12.
- [ ] 4. Setup and its records (S6), the fence form.
- [ ] 5. The owner's own content (S9), a fork's push and the bundle (S10),
      the digest (S11).
- [ ] 6. The hold forms, the merge form and adoption's window (S8).
- [ ] 7. PowerShell, its half of the vectors, and the parser test run by
      `pwsh` in CI.

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

## Acceptance Criteria

Each names items of the ADR's Acceptance, which stays the contract.

- [ ] S1–S12 each have a test named by the invariant's number, and their
      items under **Invariants R1–R6 and S1–S12** hold.
- [ ] **Approval flow** and the owner's half of **Key lines** hold.
- [ ] Both recipes pass the vectors the closure passes, a CR LF armour among
      them: a none everywhere, though `verify-commit` alone gives 0.
- [ ] A critic pass on the code.

From critic pass 96, which found no blocker and left these to the code:

- [ ] A commit on which `verify-commit` exits other than 0 and 1 while the
      control passes — a committer date from 2^63, exit 128 — does not
      hold `hold scan`, `hold release` or `hold abandon` for good: it takes
      the way of a second exit 1, through `check-novalidate`. The ADR's
      sentence "any other a refusal" (S8) is amended with it.
- [ ] The copy's id is compared before the commit's form is judged, and the
      split, `cmp` and `verify-commit` read that one copy: a commit whose
      bytes in the clone give another id is a refusal, never a none.
- [ ] The control covers the types of every key set read, those of each
      `<root>^1` and setup's key included: an ECDSA key only in `<root>^1`
      with a `<k>` broken for ECDSA — the form cannot answer.
- [ ] A clone with `extensions.refstorage=files` written by hand, and a
      reftable one beside an extension git does not know, are refused with
      words that lead out, since `refs migrate` fails on both.

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

Found while planning, for the ADR revision of step 1:

- An approval needs a release record equal to the live rulesets, and only the
  hold forms write one: by the text `approve` cannot run before them. The
  smallest recipe would check the live rulesets instead.
- `updated_at` is compared as text, and GitHub writes it in the time zone
  `gh` sends: the recipe sends `Time-Zone: UTC`. It moves with a real change
  only, not with a `PUT` of the same body (measured 2026-12-27).
- A ruleset can require `scope-audit` before its first run (measured
  2026-12-27), where S6 says it cannot and builds the adoption window's form
  without the check on it: that window may become simpler.
- The recipe's docs name a key made with `ssh-keygen -O verify-required`, or a
  passphrase on the key file: nothing checks that an `sk-` key was touched
  (the owner's decision, 2026-12-27; the ADR's Alternatives).
- S6 refuses a key it does not list; GitHub already returns
  `ignore_approvals_from_contributors` on some repositories.
- No home is named for the recipe, its settings, its clone and the scratch
  repository; S5 fixes `PATH`, so a test needs its own way to a fake `gh`.

For the owner to decide at step 1:

- The ADR never weighed one self-contained Node file, read by the owner under
  S1, against two shell recipes. For: one text in place of two, the vectors'
  judge shared with the closure, no PowerShell to keep. Against: Node beside
  the owner's key, where rationale 7 has git, `gh`, `ssh-keygen` and POSIX
  tools alone.
- Moving the clone (`--from`, `--retire`): now or later.

## Dependencies

- Blocked by "Signatures in the scope audit: key lines, shared vectors and
  scope audit --keys" and "The owner's review: what a signature would settle,
  printed safely", whose lines the recipe reads.
- The rest of the ADR's open question 2 for step 6: [Ask GitHub on a
  throwaway repository whether the scope audit can run
  there](../../../ops/ask-github-on-a-throwaway-repository-whether-the-scope-audit-can-run-there.md).
- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) (ADR, proposed) and [Scope audit recovery:
  break-glass, and re-adoption when the hold's record breaks](../../../adr/scope-audit-recovery-break-glass-and-re-adoption-when-the-holds-record-breaks.md)
  (ADR, proposed; its item 12 lists what the recipes must keep).

## Attachments

- None.

---

*Last updated: 2026-12-27*
