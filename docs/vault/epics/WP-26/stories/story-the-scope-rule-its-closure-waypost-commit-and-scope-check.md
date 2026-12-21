---
type: story
id: "story-the-scope-rule-its-closure-waypost-commit-and-scope-check"
epic: "WP-26"
title: "The scope rule, its closure, waypost commit and scope check"
status: planned
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-21
external_refs: {}
tags: []
code_refs: []
specs: []
started_at: null
closed_at: null
plan_updated_at: null
---

# The scope rule, its closure, waypost commit and scope check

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
commit one without a basis. This story builds the rule once, in the audit
closure `scripts/audit/`, and the local commands that import it, as the
scope ADR decides in §2 (zones), §3 (the rule and the closure), §4 (the
trailer parser), §5 (entry points) and §6 (a story's scope).

Out of it, in the story "The audit workflow and the signing recipes as
code, with a test per invariant": `scope-audit.yml`, `pin.mjs`, the
owner's review, the verification of signatures and the recipes. Out of
it, in later stories: the hook, and recovery. Without a required check
the local refusal is a guard against a wandering agent, not a guarantee.

## Decomposition

- [ ] `scripts/audit/`: the fold, the prefix match, the strict reader of
      `protect`, the isolated trailer parser, candidates of a revision —
      each with the ADR's vectors.
- [ ] The rule as one function: bases (i) and (ii), fence commits,
      carries, crossings, `C(q)`, pins, the freshness check, paths a
      pathspec cannot carry; plumbing only.
- [ ] The invariant oracle over random small histories, a brute-force
      reference stated as intent, before any command uses the rule.
- [ ] The local base and the local verdict (§5), and the unchanged path of
      a repository without zones.
- [ ] `waypost commit` with zones: the tree each mode will commit,
      evaluated before `git commit`; the check of the reported commit
      after it; the assembled-message trailer check; `Waypost-Story` from
      the claim.
- [ ] `waypost merge` with zones: a refusal that leaves the merge in
      progress and prints the literal restore command.
- [ ] `waypost scope check` and `waypost scope audit --range`, with their
      exit codes; `--keys` parses its arguments and exits 2 until the
      signature check exists.
- [ ] `doctor`'s zone and scope checks; `waypost story scope add`; the
      bracket-aware comment cut and the exported scalar step in
      `scripts/lib-frontmatter.mjs`.
- [ ] The closure rules as a lint in `tests/`, and the test that no copy
      of the rule exists outside `scripts/audit/`.
- [ ] `agents/reviewer.md`, `docs/cli-reference.md`, `CHANGELOG.md`.

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

## Acceptance Criteria

Each names items of the ADR's Acceptance; the list there is the contract
and is not repeated here. Items of the same name that need a signature or
the rendered review belong to the second story.

- [ ] **No zones**: `waypost commit` and `waypost merge` give the same
      commits, trailers, hooks and index as before.
- [ ] **Zones**, **Reader** (both items), **Fold**, **Story**,
      **Classification**, **Parser** and **Trailer keys** hold.
- [ ] **Rule (i)**, **Rule against merges**, **Fences**, **After a fence
      commit**, **Decisions over several candidates**, **Fence commits and
      (i)**, **Signers `C(q)`**, **Decisions whole** and **Plumbing** hold,
      on the forms of the trailers alone.
- [ ] **Approvals** hold except where a signature or `--repository`
      decides, and the freshness check agrees with the step-by-step check
      on random histories.
- [ ] **Invariant oracle**: no random history passes the rule against the
      brute-force reference.
- [ ] **Local base**, **Local verdict**, **`commit` with zones**, **`commit`
      modes**, **`merge`** and **Messages** hold; a refusal exits 4 before
      `git commit` with the real index unchanged.
- [ ] **The audit's own zone** holds locally, in `commit` and `scope check`.
- [ ] **Text**: a `why` with control, bidi, tag or variation characters is a
      `doctor` issue; printed ids, paths and `why` are escaped.
- [ ] **CLI**: `scope check` exits 0, 2, 3 and 4 as the ADR says;
      `scope audit --keys` never passes while signatures are not verified.
- [ ] **Scale**: the number of git processes does not grow with the number
      of zone paths.
- [ ] **Compatibility**: the previous release's `doctor` on a fixture vault
      with `protect` and `scope` finds no issue.
- [ ] The closure lint passes, a test fails on a second copy of the rule,
      and `npm test` passes on Node 20, 22 and 24.
- [ ] A critic pass on the code.

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

- The code goes to `scripts/audit/` from the first commit: where the ADR
  names `scope.mjs`, `lib-controls.mjs` or `lib-frontmatter.mjs` for the
  audit, it means the closure, and the CLI imports it from there. The
  closure's import rules (§3) apply from the first file.
- This ADR is `proposed`, so its own `protect` is inactive and nothing in
  this repository is refused by this work; tests build their own vaults.
- CI runs `ubuntu-latest` only: items the ADR marks "on Windows" wait for
  the Windows VM and the second story's runbook.
- `scripts/commit.mjs` is also in the find-and-ask ADR's `code_refs`:
  check `waypost sessions` and lease it before editing.
- It is large for one story. Its plan may split it after the oracle passes
  — the rule and closure first, then the commands — but no command ships
  on a rule the oracle has not checked.

## Dependencies

- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) (ADR, proposed; revision 95, critic pass 96:
  accept, no blockers). It stays `proposed` until this epic's stories
  are done, so this story names no spec.
- Nothing blocks it.

## Attachments

- None.

---

*Last updated: 2026-12-21*
