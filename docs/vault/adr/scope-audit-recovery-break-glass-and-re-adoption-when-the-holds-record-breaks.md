---
type: adr
id: "scope-audit-recovery-break-glass-and-re-adoption-when-the-holds-record-breaks"
title: "Scope audit recovery: break-glass, and re-adoption when the hold's record breaks"
status: proposed
date: 2026-12-04
authors: ["Ivan Morozov"]
tags: []
external_refs: {}
supersedes: null
superseded_by: null
review_status: pending
reviewed_at: null
drafted_by: {"harness":"claude","provider":null,"date":"2026-12-04"}
related: "A story's scope and protected zones: a reminder at every entry, a refusal at commit (proposed; this ADR's parent)"
guards: []
---

# Scope audit recovery: break-glass, and re-adoption when the hold's record breaks

| Field | Value |
|---|---|
| **Status** | proposed — split from the scope ADR at its revision 51 (2026-12-04); not yet decided |
| **Date** | 2026-12-04 |
| **Authors** | Ivan Morozov |
| **Related** | A story's scope and protected zones: a reminder at every entry, a refusal at commit (proposed) |

---

## Context

The ADR "A story's scope and protected zones: a reminder at every entry,
a refusal at commit" (the *scope ADR*) makes a required CI check refuse
zone changes without a basis, and lets the owner add their own content
and approvals from a signing clone under a **hold ruleset** that keeps
everyone but the owner off the default branch while a **window** is open
(its S6, S8 and S9). Its healthy path is closed: `hold open`, owner
merges through the merge form, `hold release` checking that every
first-parent step since the window's `B` is an owner merge, and
`hold abandon` for a first adoption that protected nothing yet.

Everything else is a **broken window** there — the audit cannot run or
pass (a pin whose `W` is no longer served, a broken render), a step since
`B` that is not an owner merge (the hold failed, or was switched off
mid-window), `B` off the tip's first-parent line (a force push while the
audit's ruleset was off), a ruleset's `updated_at` changed since the
window or the release record, no release record (a clone lost or set up
after adoption), every owner key lost. The scope ADR fails closed on all
of them: the recipe refuses, the hold stays active, and the way out is
this ADR.

Revisions 44–50 of the scope ADR carried break-glass and re-baseline
inside it. Critic passes 47–51 found a new way to lose state in each:
the recipe's local records (window, release record, re-baselined spans,
rotated keys) and what can be derived from git objects pulled in
opposite directions, and every pass found a case — a lost clone, a force
push, `gc`, a re-baseline before the first adoption — the records did
not cover. Recovery is rare, its failure is fail-closed (a frozen
default branch, not a bypass), and its correctness depends on GitHub
behaviour best observed rather than argued. So it is split out, to be
decided after a live run on a throwaway repository.

## Decision

Not taken yet. This section holds revision 50's design as the starting
point, with what critic pass 51 found still open. Nothing here is
implemented before this ADR is `accepted`.

### Starting point (scope ADR revision 50)

- **Break-glass** suspends the requirement when the audit cannot run or
  cannot pass. Inside a window, `hold open --break-glass <note>` marks
  the window break-glass, keeps its `B` (and an adoption window's flag
  and key), and waits until the audit's ruleset reads `disabled` with
  exactly the rules the scope ADR's S6 requires. Only the owner merges,
  only S9 content through the merge form with `--break-glass <note>`;
  the agent's pull requests wait, and a fix of the agent's lands only as
  content the owner rebuilds. The owner re-enables the audit's ruleset
  and runs `hold release`, which passes only when every first-parent
  step since `B` is an owner merge.
- **Re-baseline** restores `B` when the record of a checked span is
  broken. It does not judge the span step by step: check runs are
  deleted with the Actions retention period, and merge trees made while
  the audit's ruleset was off are the agent's. It **re-adopts the
  audit's own zone** instead. `hold rebaseline [--key <fp>] [--from
  <id>]` shows the span — the paths `diff-tree -r --name-only` finds
  between the release record's tip and the fresh tip, ADR candidates and
  the rest of `.github/` first, then each first-parent step in hex —
  through `less`, then asks `[y/N]` and a note whose hash the release
  record keeps, and opens an adoption window flagged re-adoption on the
  fresh tip, keyed to setup's key or, with every key lost, to the
  `user.signingKey` whose `ssh-keygen -lf` fingerprint is `<fp>`. The
  owner disables the audit's ruleset, writes the audit's own zone as
  adoption content (`pin` and `scope-audit.yml` from the release
  record's tip, compared with `cmp`; without a record, `pin` from a `W`
  reviewed in S1's scratch repository with `D` recomputed and
  `scope-audit.yml` read whole under S11; `pin.mjs` compared with
  `<W>:scripts/audit/pin.mjs`; `allowed_signers` with the owner's keys
  alone), merges it, re-enables the ruleset, and the window closes only
  on a moved tip, never with the ruleset disabled, and only once the
  last owner merge has a successful run. A decision against the span is
  owner content merged in the same window. Re-baselined spans are
  recorded and left out of the chain and rotated-key accounting.

### Open after critic pass 51

1. **No trusted values before or without a release record's audit.**
   A re-baseline whose release record's tip holds no audit (before the
   first adoption, or after "audit removed whole") has nothing to
   `cmp` against. The scope ADR now covers the pre-adoption case by
   `hold abandon`; the post-removal case remains.
2. **The span is undefined** without a release record (no start) and
   after a force push (the record's tip off the new first-parent line).
   Candidates: the span as `rev-list --first-parent <end> --not
   <start>` with `--from` the owner's decision rather than display; or
   spans and adoption keys recorded in signed objects on the default
   (a trailer in re-adoption content) rather than in the clone. The
   scope ADR's binding by freshness (its S8) removed the chain
   accounting spans used to exclude; the rotated-key accounting is what
   remains to bound.
3. **Tags.** A tag ruleset disabled in a broken span lets the agent
   create tags whose runs get rights and secrets (scope ADR
   precondition 4). A re-baseline shows only default-branch paths; it
   should list tags added or moved since the release record (a
   `ls-remote --tags` snapshot kept there) and the runbook should
   delete them and check their runs.
4. **A forged successful run in re-adoption.** When the re-adoption
   merge is the window's only owner merge, its run executes the
   `pin.mjs` of `B`, which the agent may have written in the span.
   Require an owner merge after the adoption merge, or check the run's
   `wf` and `W` as the scope ADR's S2 does.
5. **What the span display can classify.** A recipe of `git`, `cat`,
   `tr` and `cmp` cannot read frontmatter, so "ADR candidates" are at
   best every `adr/*.md`; `core.quotePath=true` must be explicit; what
   `--from` does beside a release record must be said. A pure diff
   hides temporary changes to `.github/actions` or a copied workflow
   that already ran with the default's rights.
6. **Keys a broken span removed.** Re-adoption may restore an owner key
   the agent removed, but only one the owner names, and never one the
   recipe recorded as rotated.

### To be shown live before acceptance

On a throwaway repository, with the scope ADR's recipe: a forgotten
`hold release`, a hold switched off mid-window with agent merges, a
force push past `B`, a lost clone, every key lost, the audit's,
approval and tag rulesets disabled and re-enabled mid-window, a pin
whose `W` is no longer served, and the audit removed whole then
adopted again. Each must end in a closed window whose next owner pull
request is green, with the span's decision recorded.

## Rationale

1. Recovery's failure mode is a frozen default branch, not a bypass, so
   it can be decided after the healthy path without weakening it.
2. Its correctness rests on GitHub behaviour (ruleset `updated_at`,
   enforcement of a disabled ruleset, check-run retention) that a live
   run settles faster than another critic pass.
3. Keeping it out of the scope ADR lets that ADR's invariants be
   implemented and accepted on their own.

## Alternatives Considered

### Keep recovery in the scope ADR

**Rejected because**: five consecutive critic passes (47–51) each found
a new lost-state case in it, while the rest of that ADR converged.

### No recovery at all — remove the audit and adopt anew

**Pros**: no new mechanism; the scope ADR already describes "the audit
removed whole".

**Cons**: removing the audit is itself owner content merged under a
window the broken state no longer trusts, and adoption anew re-reads
everything.

**Rejected because**: not yet — it is the fallback this ADR is compared
against in the live run.

## Consequences

**Positive**:
- The scope ADR's healthy path and its tests stand on their own.

**Negative / trade-offs**:
- Until this ADR is accepted, a broken window freezes the default
  branch; the owner's only way forward is a decision outside the
  recipe, recorded in an ops note and outside the scope ADR's
  guarantee.

**What changes in code / process**:
- `hold open --break-glass`, `hold rebaseline` and the merge form's
  `--break-glass`, after acceptance; nothing before.

## References

- A story's scope and protected zones: a reminder at every entry, a
  refusal at commit — revision 50 (`a41dd44`) for the starting point,
  critic pass 51 for the open items.

---

*Last updated: 2026-12-04*
