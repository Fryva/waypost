---
type: story
id: "story-a-failed-team-start-with-no-process-left-closes-its-managed-operation-and-shows-its-own-code"
epic: "WP-20"
title: "A failed team start with no process left closes its managed operation and shows its own code"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-25
updated: 2026-12-25
external_refs: {}
tags: []
code_refs: ["scripts/team-transport.mjs", "tests/team-host.test.mjs", "docs/team-coordination.md"]
specs: []
started_at: "2026-12-25T04:53:07.546Z"
closed_at: "2026-12-25T08:19:16.402Z"
plan_updated_at: "2026-12-25T04:53:07.546Z"
---

# A failed team start with no process left closes its managed operation and shows its own code

| Field | Value |
|---|---|
| **Epic** | [WP-20](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Commit 487d6a9 closed the managed operation of a start refused before its
spawn. Three other failed starts still left it open although no process was
left: a Codex start rejected after its spawn (at `thread/start`), a managed
OpenCode server that came up and failed its health check, and a Codex tool
surface whose model is not in `models_cache.json`. The caller saw
`owned-runtime-stop-unconfirmed` instead of the failure's own code, and every
later stop of that epoch failed, an automatic handover included.

## Decomposition

- [x] a failing test for each case, and one for a stop that is not confirmed
- [x] the awaited stop travels with the original error
- [x] `docs/team-coordination.md`, CHANGELOG

## Implementation Plan

1. `scripts/team-transport.mjs`: `stoppedStart` awaits the stop of the process
   a failed start owns and attaches that proof to the original error, in the
   WeakMap `nativeInventoryFailureClosure` reads. Used by both catch blocks of
   `codexEndpoint`, by `createNativeEndpoint` for its OpenCode server and by
   `startManagedOpenCodeServer`, which did the same by hand.
2. `writeSurfaceCatalog` runs before any spawn: its refusal carries the proof
   that nothing was started.
3. `scripts/team-host.mjs` (`ownedStart`) and `failedStop` in
   `scripts/team-owned-runtime.mjs` are not touched.

## Acceptance Criteria

- [x] a Codex start that failed after its spawn closes its operation on the stopped process, the caller sees its own code and the epoch stop succeeds: at `thread/start`, there after a restart, on an empty answer to it, and after the thread started — evidence: tests/team-host.test.mjs#"closes its operation on the stopped process and shows its own code" (four tests)
- [x] a managed OpenCode server that failed its health check does the same — evidence: tests/team-host.test.mjs#"an OpenCode server that came up and failed its health check closes its operation and shows its own code"
- [x] a tool surface whose model is not in the catalog closes its operation with nothing started — evidence: tests/team-host.test.mjs#"a Codex tool surface whose model is not in the catalog closes its operation with nothing started"
- [x] a failed start whose stop is not confirmed, or that has no proof at all, still leaves its operation open; a restarted Codex does not pass off the stop of its first process as its own — evidence: tests/team-host.test.mjs#"a failed start whose process ignores its stop still leaves its operation open, for Codex, restarted or not, and OpenCode", tests/team-host.test.mjs#"a start that failed without a proved stop still leaves its operation open"

## Final Summary

A start that fails after its spawn now carries the stop it awaited, and a
surface refused for its model catalog carries the proof that nothing was
started. The Host closes the operation on that proof, as it already did for a
refused start, so the caller sees the failure's own code and a later stop of the
epoch succeeds. A stop that is not confirmed still leaves the operation open.

Tests: the first five new tests failed with `owned-runtime-stop-unconfirmed`
before the change. On main d240835 plus this change the full suite ran 2965
tests: 2954 passed, 10 skipped, 1 failed. The failure came from the run, not
the code: "an explicit --harness still overrides what is running and what is on
disk" wants no `claude` in the output, and the temporary folder I gave the run
has it in its path. In a folder without that word the test passes. Stand-in
`codex` and `opencode` programs with a child that ignores SIGTERM, started for
real, left no process and a closed operation; on 487d6a9 the same run left it
open. A fresh-context review found no false
proof; its three remarks are in (the restarts were not covered by the guard
test, an empty answer to `thread/start` had no code, the CHANGELOG said nothing
of older operations). No real Codex, Claude Code or OpenCode peer was started,
and Windows was only simulated.

Left open: a start refused by its descriptor (a working folder that is gone, an
evaluation folder that is not empty) still leaves the operation open. A spawn
that fails with EMFILE or ENFILE does too in this commit; a separate change
closes it.

## Technical Notes

- `claudeEndpoint` does not have the pattern: nothing can fail between its spawn
  and its return, and a later failure is stopped through the endpoint itself.
- The three Codex restarts return without `await` on purpose: awaited inside
  their `try`, a failure of the new process would carry the stop of the old one.
- An unconfirmed stop throws its own error in place of the original one, and
  that error carries no proof. This is what keeps Windows open: there
  `stopAndWait` always throws for a process that was spawned.

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-25*
