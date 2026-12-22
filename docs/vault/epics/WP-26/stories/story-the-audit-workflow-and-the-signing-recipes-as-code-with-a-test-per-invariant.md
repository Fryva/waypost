---
type: story
id: "story-the-audit-workflow-and-the-signing-recipes-as-code-with-a-test-per-invariant"
epic: "WP-26"
title: "The audit workflow and the signing recipes as code, with a test per invariant"
status: planned
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-21
external_refs: {}
tags: []
code_refs: []
specs: []
blocked_by: ["WP-26/story-the-scope-rule-its-closure-waypost-commit-and-scope-check"]
started_at: null
closed_at: null
plan_updated_at: null
---

# The audit workflow and the signing recipes as code, with a test per invariant

| Field | Value |
|---|---|
| **Epic** | [WP-26](../epic.md) |
| **Status** | planned |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

The required check that an agent cannot change, and the recipe with which
the owner approves from a signing clone: `scope-audit.yml` under
invariants R1–R6 and the signing recipes for sh and PowerShell under
S1–S12, as code with a test named by each invariant's number, as the
scope ADR decides in §3, §4 and its preconditions.

It also brings what the check needs beyond the rule: `pin.mjs`, the
verification of signatures, the owner-safe review, the pin-upgrade review
and the digest recipe. Adoption in this repository, the rulesets and the
recovery ADR's code are not part of it.

## Decomposition

- [ ] One file of signature vectors, read by the closure and by both
      recipes: every form of S8's judgment, positive and negative.
- [ ] The signature check in the closure, and `scope audit --keys
      --repository`.
- [ ] The owner-safe renderer and the review (R1–R3, R5).
- [ ] `pin.mjs`, its fold compared with the main one, the digest recipe.
- [ ] `scope-audit.yml` (R1–R6), as a file under test, not adopted here.
- [ ] The sh recipe: S1–S7, then S8's approval and fence forms, S9, S10,
      S11, S12.
- [ ] The PowerShell recipe, with its half of the shared vectors and the
      parser test run by `pwsh` in CI.
- [ ] After open question 2 is answered: the hold forms, the merge form and
      adoption's window.
- [ ] The pin-upgrade review with the closure diff, the inventory and the
      size budget.
- [ ] The live runbook in `docs/vault/ops/`, run on macOS, Linux and the
      Windows VM.

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

## Acceptance Criteria

Each names items of the ADR's Acceptance, which stays the contract.

- [ ] R1–R6 and S1–S12 each have a test named by the invariant's number,
      and every item under **Invariants R1–R6 and S1–S12** holds.
- [ ] **Approval flow**, **What a fence review shows**, **Owner-safe
      output**, **Output**, **Summary**, **Squash follow-up**, **Workflow
      files and pushes**, **Pin and closure**, **Fetch**, **Audit**,
      **Key lines** and the printed half of **Text** hold, and the parts of
      **Approvals** and **The audit's own zone** that a signature,
      `--repository` or a pull request decides, and of **Scale** the
      review's line for a path that is not valid UTF-8.
- [ ] The live runbook passes on macOS, Linux and the Windows VM with every
      item of the epic's Expected Results, its results recorded.
- [ ] A critic pass on the code and the runbook results.

From critic pass 96, which found no blocker and left these to the code:

- [ ] A commit on which `verify-commit` exits other than 0 and 1 while the
      control passes — a committer date from 2^63, exit 128 — does not
      hold `hold scan`, `hold release` or `hold abandon` for good: it takes
      the way of a second exit 1, through `check-novalidate`. The ADR's
      sentence "any other a refusal" (S8) is amended with it.
- [ ] The copy's id is compared before the commit's form is judged, and the
      split, `cmp` and `verify-commit` read that one copy: a commit whose
      bytes in the clone give another id is a refusal, never a none.
- [ ] The closure and both recipes pass the same vectors, a CR LF armour
      among them: a none everywhere, though `verify-commit` alone gives 0.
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

- The runbook pushes one more commit to the scratch repository beside those
  the epic lists: one with a committer date from 2^63. Whether GitHub takes
  it is unverified; a local `receive.fsckObjects` refuses it
  (`badDateOverflow`).
- Not verified by any critic pass, so the first things to try on the VM:
  PowerShell and Windows as a whole, `sk-` keys, a real OpenSSH 8.6.
- The `sk-` vectors are signed once with the owner's security key.

## Dependencies

- Blocked by "waypost commit, merge and scope check refuse on the scope rule".
- The hold forms, the merge form and adoption's window wait for the ADR's
  open question 2, answered by the owner, as administrator, on a throwaway
  GitHub repository. Everything else can be written before that.
- The owner's Windows VM, a security key, and `pwsh` in CI.
- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) (ADR, proposed) and [Scope audit recovery:
  break-glass, and re-adoption when the hold's record breaks](../../../adr/scope-audit-recovery-break-glass-and-re-adoption-when-the-holds-record-breaks.md)
  (ADR, proposed; its item 12 lists what the recipes must keep).

## Attachments

- None.

---

*Last updated: 2026-12-21*
