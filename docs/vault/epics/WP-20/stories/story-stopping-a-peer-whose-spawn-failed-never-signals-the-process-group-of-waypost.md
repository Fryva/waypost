---
type: story
id: "story-stopping-a-peer-whose-spawn-failed-never-signals-the-process-group-of-waypost"
epic: "WP-20"
title: "Stopping a peer whose spawn failed never signals the process group of waypost"
status: in-progress
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-25
updated: 2026-12-25
external_refs: {}
tags: []
code_refs: ["scripts/team-transport.mjs", "tests/team-transport.test.mjs"]
specs: []
started_at: "2026-12-25T04:52:09.718Z"
closed_at: null
plan_updated_at: "2026-12-25T04:52:09.718Z"
---

# Stopping a peer whose spawn failed never signals the process group of waypost

| Field | Value |
|---|---|
| **Epic** | [WP-20](../epic.md) |
| **Status** | in-progress |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

When the spawn of a Codex, Claude Code or OpenCode peer fails (the executable is
not on PATH, or no file descriptors are left) and the stop runs before Node has
emitted the child's `error` event, `ownedChildLifecycle` calls `child.kill`. The
handle still exists with pid 0, so SIGTERM goes to every process in waypost's own
group: waypost itself and whatever shares the group with it. The code is this way
since the first version of the transport (73d942f, 2026-10-01).

## Decomposition

- [x] a test that fails before the change, run only in a process group of its own
- [x] the lifecycle sends no signal for a real child whose spawn failed
- [x] every other direct `child.kill` checked for the same defect
- [x] CHANGELOG

## Implementation Plan

1. `tests/team-transport.test.mjs`: a detached probe stops a peer whose
   executable is missing, once through the lifecycle and once through the Claude
   endpoint, and must end by itself.
2. `scripts/team-transport.mjs`, `ownedChildLifecycle`: a `ChildProcess` with no
   pid is a failed spawn, so `terminate` sends nothing. A test fake is not a
   `ChildProcess` and is still killed through `child.kill`.
3. The proof does not change: `stopAndWait` still waits for `close`, and a child
   that has a pid still goes through its process group.

## Acceptance Criteria

- [ ] stopping a peer whose executable is missing leaves waypost's process group alone and reports it stopped, through the lifecycle and through the endpoint
- [ ] a fake child without a pid is still killed, and a stop with no `close` is still unconfirmed
- [ ] a child that did start is still stopped with its whole group
- [ ] no other direct `child.kill` can reach a failed spawn before its `error` event

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

- Node sets `child.pid` only when the spawn succeeded. A failed one keeps its
  handle until the `error` event on the next tick; libuv leaves the pid at 0 there
  and `uv_process_kill` passes it to `kill(2)`. On Windows the same call answers
  `EINVAL`, which `terminate` swallowed.
- "No pid, no kill" is not enough: the test fakes have no pid and expect the
  call. That variant failed 21 tests.
- Every probe of this defect runs with `detached: true`; in the test runner it
  would end the runner.
- The other direct kills run after the `error` event, when the handle is gone and
  Node sends nothing: `scripts/team-quota-native.mjs`, `scripts/team-mcp.mjs`,
  `scripts/handoff-benchmark.mjs`, `scripts/watchdog.mjs`, `bin/cli/run.mjs`,
  `bin/cli/handoff-process.mjs`, `bin/cli/handoff-capture.mjs`. They are reached
  only from timers, stream data, signals or the `error` event itself.

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-25*
