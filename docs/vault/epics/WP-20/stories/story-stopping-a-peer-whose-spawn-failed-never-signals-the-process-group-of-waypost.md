---
type: story
id: "story-stopping-a-peer-whose-spawn-failed-never-signals-the-process-group-of-waypost"
epic: "WP-20"
title: "Stopping a peer whose spawn failed never signals the process group of waypost"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-25
updated: 2026-12-25
external_refs: {}
tags: []
code_refs: ["scripts/team-transport.mjs", "tests/team-transport.test.mjs"]
specs: []
started_at: "2026-12-25T04:52:09.718Z"
closed_at: "2026-12-25T05:34:19.763Z"
plan_updated_at: "2026-12-25T04:52:09.718Z"
---

# Stopping a peer whose spawn failed never signals the process group of waypost

| Field | Value |
|---|---|
| **Epic** | [WP-20](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

When the spawn of a team peer fails and the stop runs before Node has emitted the
child's `error` event, `ownedChildLifecycle` calls `child.kill`. The handle still
exists with a pid nobody set, normally 0, so SIGTERM goes to every process in
waypost's own group: waypost itself and whatever shares the group with it. A
Claude Code peer reached it when `claude` could not be started (not on PATH, no
permission, a missing folder), a managed OpenCode server when no file descriptors
were left; no path was found for Codex. The code is this way
since the first version of the transport (73d942f, 2026-10-01).

## Decomposition

- [x] a test that fails before the change, run only in a process group of its own
- [x] the lifecycle sends no signal for a real child whose spawn failed
- [x] every other direct `child.kill` checked for the same defect
- [x] CHANGELOG

## Implementation Plan

1. `tests/team-transport.test.mjs`: a detached probe stops a peer whose
   executable is missing, once through the lifecycle and once through the Claude
   endpoint, and must send no signal.
2. `scripts/team-transport.mjs`, `ownedChildLifecycle`: a `ChildProcess` with no
   pid is a failed spawn, so `terminate` sends nothing. A test fake is not a
   `ChildProcess` and is still killed through `child.kill`.
3. The proof does not change: `stopAndWait` still waits for `close`, and a child
   that has a pid still goes through its process group.

## Acceptance Criteria

- [x] stopping a peer whose executable is missing leaves waypost's process group alone and reports it stopped, through the lifecycle and through the endpoint — evidence: tests/team-transport.test.mjs#"stopping a peer whose spawn failed never signals the process group of waypost"
- [x] a fake child without a pid is still killed, and a stop with no `close` is still unconfirmed — evidence: tests/team-transport.test.mjs#"unconfirmed native shutdown escalates and returns an explicit blocker"
- [x] a child that did start is still stopped with its whole group — evidence: tests/team-transport.test.mjs#"a child that ignores SIGTERM and outlives its root is killed with its group before stop returns"
- [x] no other direct `child.kill` can reach a failed spawn before its `error` event — evidence: read and probed, no test; the sites are in Technical Notes

## Final Summary

`ownedChildLifecycle` sends nothing to a real `ChildProcess` that has no pid: its
spawn failed and no process exists. The stop still waits for `close`, so the
proof is unchanged, and a child with a pid still goes through its process group.

Tests: before the change the new test failed, first with the probe ended by its
own SIGTERM, then, in its final form, with the recorded signal. The full suite on
the merge with main (095483a) ran 2952 tests, 2942 passed, 0 failed, 10 skipped.
After it only a comment, this test and the docs changed; the six focused files
then ran 211 tests, all passed. A fresh-context review found the code right and
the first form of the test dependent on unset memory; that is fixed.

Not checked: Linux and Windows live, Node other than 25.6.1. No real Codex,
Claude Code or OpenCode peer was started.

Left open, older than this story: with no file descriptors left Node returns a
child without `stdin` and `stdout`, so the peer start and three other spawn sites
throw a raw TypeError, and waypost can end on an unhandled `error` event. The
proof of a peer that never started still says `owned_processes: 1`.

## Technical Notes

- Node sets `child.pid` only when the spawn succeeded. A failed one keeps its
  handle until the `error` event on the next tick. libuv does not set the pid
  there (1.52.0, `src/unix/process.c`), and `uv_process_kill` passes whatever it
  holds to `kill(2)`: normally 0, but it can be any leftover number. The test
  therefore records the call and does not wait to be hit by it. On Windows the same call answers
  `EINVAL`, which `terminate` swallowed.
- "No pid, no kill" is not enough: the test fakes have no pid and expect the
  call. That variant failed 21 tests.
- Every probe of this defect runs with `detached: true`; in the test runner it
  would end the runner.
- The other direct kills run after the `error` event, when the handle is gone and
  Node sends nothing: `scripts/team-quota-native.mjs`, `scripts/team-mcp.mjs`,
  `scripts/handoff-benchmark.mjs`, `scripts/watchdog.mjs`, `bin/cli/run.mjs`,
  `bin/cli/handoff-process.mjs`, `bin/cli/handoff-capture.mjs`. They are reached
  only from timers, stream data, signals, the `error` event itself or, in
  `team-quota-native.mjs`, after a request that one of those ended.

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-25*
