---
type: story
id: "story-a-team-start-refused-beside-a-heavy-job-closes-its-managed-operation-and-shows-the-refusal"
epic: "WP-20"
title: "A team start refused beside a heavy job closes its managed operation and shows the refusal"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-25
updated: 2026-12-25
external_refs: {}
tags: []
code_refs: ["scripts/team-transport.mjs", "scripts/team-host.mjs", "tests/team-host.test.mjs", "tests/native-protocol-delivery-host.test.mjs", "tests/native-model-inventory-transport.test.mjs", "docs/team-coordination.md"]
specs: []
started_at: "2026-12-25T02:58:04.290Z"
closed_at: "2026-12-25T04:44:19.793Z"
plan_updated_at: "2026-12-25T02:58:04.290Z"
---

# A team start refused beside a heavy job closes its managed operation and shows the refusal

| Field | Value |
|---|---|
| **Epic** | [WP-20](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

A managed Codex, Claude Code or OpenCode start that is refused beside a heavy
job never spawns anything, but the refusal is thrown inside the endpoint
factory, after the owned operation has marked its launch. The operation then
cannot tell it from a process left behind: it writes no closure, the caller
sees `owned-runtime-stop-unconfirmed` instead of `heavy-job-live`, and a later
stop of that epoch fails with `owned-runtime-operation-stop-unconfirmed`, which
blocks an automatic handover for good.

## Decomposition

- [x] a refusal before the spawn carries its own closure proof
- [x] the Host closes the operation on that proof and passes the original error on, for conversations and for the model inventory
- [x] the inventory records the refusal's own code
- [x] tests, `docs/team-coordination.md`, CHANGELOG

## Implementation Plan

1. `scripts/team-transport.mjs`: `assertNoHeavyJob` and `peerRegistration`
   attach a closure to the error they throw, in the WeakMap that already holds
   the proved closures of failed inventories: no process, or, when Codex
   restarts, the awaited stop of its previous process.
2. `scripts/team-host.mjs`: one helper (`ownedStart`) for every managed start.
   It takes over what the inventory factory did for its own failures: a proved
   closure enters the operation as an endpoint already stopped.
3. `scripts/team-owned-runtime.mjs` is not touched: an error without a proof
   still leaves the operation open.

## Acceptance Criteria

- [x] a refused model inventory closes its operation, records `heavy-job-live`, and the epoch stop succeeds — evidence: tests/team-host.test.mjs#"a model inventory refused beside a heavy job closes its operation and records the refusal"
- [x] a refused subscription call does the same and reserves nothing, for Codex and Claude Code, at the factory and at the registration after the slot lock — evidence: tests/team-host.test.mjs#"closes its operation and shows the refusal" (four tests)
- [x] a refused Codex restart closes on the proof of the process that did run, at each of the three places Codex restarts — evidence: tests/team-host.test.mjs#"refused beside a heavy job, closes its operation on the stopped process" (three tests)
- [x] a handoff preflight and a relay delivery show the refusal; the question stays for the next relay — evidence: tests/team-host.test.mjs#"a handoff preflight refused beside a heavy job names it and closes its operation", tests/native-protocol-delivery-host.test.mjs#"a delivery refused beside a heavy job names it, closes its operation and leaves the question for the next relay"
- [x] a start that failed without a proved stop still leaves the operation open, whatever its code; a managed OpenCode server stopped with proof closes it — evidence: tests/team-host.test.mjs#"a start that failed without a proved stop still leaves its operation open", tests/team-host.test.mjs#"an OpenCode server that failed to start closes its operation on its own proved stop"

## Final Summary

A managed start refused before its spawn carries the proof that nothing was
started, or, when Codex restarts, that its previous process stopped. The Host
closes the operation on that proof and passes the refusal on, so the caller
sees `heavy-job-live` and a later stop of the epoch succeeds. This holds for the
model inventory, every subscription call, the relay and the handoff preflight.

Tests: before the change seven of the first eight new tests failed with
`owned-runtime-stop-unconfirmed`, the eighth is the guard; after it the full
suite ran 2951 tests, 2941 passed, 0 failed, 10 skipped. The same Host with no
injected factory, beside a real slot record in a temporary HOME, closed both
operations. A fresh-context review found no defect in the code; its remarks on
the docs, one criterion and three untested branches are in. No real Codex,
Claude Code or OpenCode peer was started, and Windows was only simulated.

Left open: a Codex start rejected after its spawn, an OpenCode server that fails
its health check and a surface refused for its model catalog still leave the
operation open and hide their own code.

## Technical Notes

- A check before the factory (`assertNoHeavyJob` in the Host's `native`) was
  the first idea. It misses the refusals that arrive later: `registerPeer`
  reads the heavy jobs again after waiting up to 15 seconds for the slot lock,
  and a restarted Codex registers a second time.
- The proof is bound to the error object, not to its code, so an error that
  only says `heavy-job-live` closes nothing. `peer-registration-failed` is
  covered without being named, and so will be `heavy-jobs-unread` once WP-18
  (commit 672b095) lands: here an unreadable slot table still reads as "none".
- The same helper also closes a conversation whose managed OpenCode server
  failed to start and was stopped with proof, as the inventory already did.
- Operations left open before this change stay open: recovery cannot prove what
  only the launcher saw.

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-25*
