---
type: epic
id: "WP-26"
title: "Scope and protected zones"
status: planned
priority: p2
created: 2026-12-01
updated: 2026-12-01
external_refs: {}
tags: []
code_refs: []
review_status: pending
reviewed_at: null
---

# WP-26: Scope and protected zones

| Field | Value |
|---|---|
| **Status** | planned |
| **Priority** | p2 |
| **Created** | 2026-12-01 |
| **Updated** | 2026-12-01 |

---

## Goal

A story's scope and protected zones work as the ADR "A story's scope and
protected zones: a reminder at every entry, a refusal at commit" decides:
`waypost commit` refuses a zone path without a basis, and a required CI
check, run from a definition the agent cannot change, refuses what lands
without one; the owner approves from a signing clone with a recipe they
have read.

## Context

The ADR stays `proposed` until its implementation story — the audit
workflow (invariants R1–R6) and the signing recipes (S1–S12) as code, a
test per invariant and the live runbook on macOS, Linux and the Windows
VM — is done and its open question 2 is answered on a throwaway
repository. This epic holds that work, apart from WP-25, whose stories
wait for the rule-compliance ADR.

## Stories

| Story | Status | Description |
|-------|--------|-------------|
<!-- Rows: | `story-slug` | planned | … | — one per story. The first is the
audit workflow and signing recipes, drafted when the ADR's invariants
pass a critic. -->

## Expected Results

- [ ] Every invariant R1–R6 and S1–S12 has a test named by its number.
- [ ] The live runbook passes on macOS, Linux and the Windows VM.
- [ ] Open question 2 answered on a throwaway repository.

## Dependencies

- GitHub's Actions event policy allowing `pull_request_target` for the
  audit's workflow path (blocked by default in public repositories from
  2026-12-02).

## Open Questions

- [ ]

## Related

- ADR "A story's scope and protected zones: a reminder at every entry, a
  refusal at commit" (proposed)
- WP-25 "Rule compliance across harnesses, models and context sizes"

---

*Last updated: 2026-12-01*
