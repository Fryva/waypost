---
type: story
id: "story-a-spawn-that-finds-no-file-descriptors-left-fails-with-its-named-error-instead-of-ending-waypost"
epic: "WP-20"
title: "A spawn that finds no file descriptors left fails with its named error instead of ending waypost"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-25
updated: 2026-12-25
external_refs: {}
tags: []
code_refs: ["scripts/team-transport.mjs", "scripts/team-quota-native.mjs", "scripts/team-mcp.mjs", "docs/team-coordination.md", "scripts/handoff-benchmark.mjs", "bin/cli/handoff-process.mjs", "bin/cli/handoff-capture.mjs", "tests/spawn-no-descriptors.test.mjs"]
specs: []
started_at: "2026-12-25T06:29:00.984Z"
closed_at: "2026-12-25T09:01:28.623Z"
plan_updated_at: "2026-12-25T06:29:00.984Z"
---

# A spawn that finds no file descriptors left fails with its named error instead of ending waypost

| Field | Value |
|---|---|
| **Epic** | [WP-20](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

When no file descriptors are left, `spawn` fails with EMFILE (the process limit)
or ENFILE (the whole machine). For these two errors Node returns the child before
it creates `stdin`, `stdout` and `stderr`, and emits `error` on a later tick. The
code that starts team peers and handoff commands read those streams first, so it
threw "Cannot read properties of undefined (reading 'on')", and where no `error`
listener was attached yet the later event ended waypost.

## Decomposition

- [x] a test that gets the child Node really returns, without using up descriptors
- [x] team peers, model inventories and the managed OpenCode server
- [x] the Codex account quota read
- [x] the team MCP, the handoff command, the handoff capture, the coding benchmark
- [x] every other `spawn` in `bin/` and `scripts/` read for the same defect
- [x] CHANGELOG

## Implementation Plan

1. `scripts/team-transport.mjs`: right after the spawn, a child without a pid and
   without `stdout` is a start that created no process. It is refused there with
   the site's own code, the peer record is released, and the error carries the
   proof a start refused before its spawn already carries (`refusedStart`). When
   Codex restarts, that proof is the stop of its previous process.
2. `scripts/team-quota-native.mjs`: the same check, with the observer's own
   `process-error`.
3. The other four sites already report a failed start from the `error` event:
   attach that listener first and let missing streams be missing.

## Acceptance Criteria

- [x] a Claude Code, Codex or managed OpenCode peer, and the model inventory of each, fails with `native-process-failed` or `native-server-start-failed`, sends no signal and proves that nothing was started — evidence: tests/spawn-no-descriptors.test.mjs#"peer fails with", tests/spawn-no-descriptors.test.mjs#"model inventory fails with"
- [x] a Codex that cannot restart carries the stop of its first process, which did run, not a proof that nothing was started — evidence: tests/spawn-no-descriptors.test.mjs#"a Codex that cannot restart carries the stop of its first process, which did run"
- [x] the quota read, the team MCP, the handoff command, the handoff capture and the coding benchmark each fail with the error they already use for a failed start — evidence: tests/spawn-no-descriptors.test.mjs#"the Codex account quota read fails with its process error", tests/spawn-no-descriptors.test.mjs#"a team MCP call fails with team-command-failed", tests/spawn-no-descriptors.test.mjs#"a handoff team command names the failure and is closed", tests/spawn-no-descriptors.test.mjs#"a handoff capture publishes the spawn error", tests/spawn-no-descriptors.test.mjs#"the coding benchmark refuses its sandbox"
- [x] a start that did create a process is stopped and proved as before — evidence: tests/team-transport.test.mjs#"Codex and Claude stopAndWait returns only after the held child closes", tests/claude-native-counter.test.mjs#"native error result retains exact bounded usage receipt without raw output or diagnostic text", tests/team-transport.test.mjs#"a child that ignores SIGTERM and outlives its root is killed with its group before stop returns"

## Final Summary

A failed `spawn` that left a child without streams is now an ordinary failed
start at all seven places that read them. Team peers, the managed OpenCode server
and the quota read refuse it at once, before anything could signal it; a peer's
refusal carries the proof that nothing was started, so the Host closes the
managed operation. The MCP, the two handoff commands and the benchmark keep
reporting it from the `error` event, whose listener is now attached first.

Tests: before the change, on d240835, 24 of the 25 new tests failed, with the
TypeError, the unhandled `error` event or `native-inventory-failed`; the last one
checks the fixture itself. With descriptors really used up under `ulimit -n 220`
the peers, the Claude Code inventory, the quota read, the MCP, the handoff command
and the capture each gave their named error. The full suite on main d240835 with
this change ran 2983 tests in an empty temporary folder: 2972 passed, 10 skipped,
1 failed. That one looks for the word "claude" in the output of `setup`, and the
folder's own path contained it; it passes in the normal folder. An earlier run in
the normal folder, on 71119c2, failed only three `waypost size --global` tests on
their own 15 s limit, as main did without this change: that folder held 43 000
entries.

A fresh-context review found no defect in the code. It corrected the evidence of
the last criterion, two sentences of the CHANGELOG, a comment and this summary,
and asked for the paragraph in `docs/team-coordination.md`. After it only that
comment and texts changed.

Not checked: Linux and Windows live. The suite ran on Node 25.6.1; the reviewer
ran only the new tests on 24.24.0. The two benchmark tests run on macOS alone. No
real Codex, Claude Code or OpenCode peer was started.

## Technical Notes

- The test replaces only the system call under Node's `spawn`
  (`_handle.spawn` returns EMFILE or ENFILE), so the child, its missing streams
  and its late `error` are Node's own. Never exhaust descriptors without
  `ulimit -n`: two unlimited probes filled the file table of the whole machine on
  2026-12-25.
- Before the change the managed OpenCode server did not crash: it threw the
  TypeError, and its stop ran before the `error` event. That stop is what
  "Stopping a peer whose spawn failed never signals the process group of waypost"
  made harmless; now it is not reached.
- "No process" is a missing pid and missing streams together. A spawn that failed
  for another reason (ENOENT, EACCES, EAGAIN) has its streams and goes the old
  way, through the `error` event and an awaited stop.
- Not affected: `bin/cli/run.mjs` and `bin/cli/deleter.mjs` read no streams and
  attach `error` in the same tick; `scripts/watchdog.mjs` uses `execFile`, which
  checks for missing streams itself.

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-25*
