---
type: story
id: "story-a-heavy-job-that-stalls-is-detected-killed-with-diagnostics-and-reported-to-the-agent"
epic: "WP-18"
title: "A heavy job that stalls is detected, killed with diagnostics and reported to the agent"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-11-24
updated: 2026-11-25
external_refs: {}
tags: []
code_refs: ["bin/cli/run.mjs", "scripts/watchdog.mjs", "scripts/stall-record.mjs", "tests/watchdog.test.mjs"]
specs: ["heavy-job-watchdog-contracts-stall-detection-kill-and-stall-record"]
started_at: null
closed_at: "2026-11-24T22:23:54.720Z"
plan_updated_at: null
---

# A heavy job that stalls is detected, killed with diagnostics and reported to the agent

| Field | Value |
|---|---|
| **Epic** | [WP-18](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

A hung test or build run through `waypost run --heavy` waits forever: the harness never learns it is stuck and the job keeps its machine-wide slot. Implements the watchdog decided in [the ADR](../../../adr/a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told.md) (accepted 2026-11-24). `waypost ready` still holds the story back until the spec is active.

## Decomposition

- [ ] Verification: record fd 1/2 per harness, measure the idle rate and mtime behaviour on macOS and Linux; confirm the default `--stall` and rate; failures are fixed by data or an amendment, the default stays `kill`
- [ ] Sampler (async, timeout): Linux scope `cpu.stat` or `/proc` deltas, macOS `ps` deltas, output `fstat` size/mtime; unknown on failure; monotonic clock; fail open without a process table
- [ ] Kill by the sampled set and the scope, no detach; SIGSTOP and re-list; bounded wait; explicit exit 124; skip automatic cleanup after a stall
- [ ] Stall record store outside the slot table (0600, 24 h sweep); show in `capacity`, `brief`, `status`
- [ ] Flags `--stall`, `--max-time`, `--on-stall`, `capacity --stall`; refusal under a harness; `watch.helpers` in toolchains data
- [ ] Stderr block, diagnostics file, `prompts/heavy.md`, `docs/cli-reference.md`, *Amended by* notes in the three ADRs

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan). -->

## Acceptance Criteria

- [x] A hung node process is marked stalled on macOS and on Linux
- [x] An idle tree is killed, the slot is freed, exit 124, automatic cleanup skipped
- [ ] A harness-style kill (SIGKILL to the wrapper's process group; SIGTERM then SIGKILL 50 ms later) leaves no process of the job running and the slot free, on macOS and Linux
- [x] A quiet CPU-busy command, a tree of sub-second children, and a job with idle CPU but changing stdout (file or pipe) are not killed within 2x `--stall`
- [ ] A job whose node parent starts a 100 ms child every 5 s from a timer (no `sleep` child) is not marked stalled on macOS, or on Linux without a scope; a hung `cargo test` is killed with 124 on macOS and Linux
- [x] `--max-time 1m` kills a CPU-busy job after about a minute as "overrun" (exit 124); without it duration never kills
- [ ] A failed sample is not idle; without a process table the run says "not watched" once and is never killed
- [x] A sample gap restarts the count; a stopped tree is not stalled; state R is busy
- [ ] Without a user manager no cgroup file is written; with a scope a double-forked busy child keeps the job alive
- [x] The stderr block, the stall record (visible after release) and `capacity`, `brief`, `status` name the command; the record is 0600 and swept after 24 h
- [ ] Diagnostics: process tree with state; a hung `lsof` is cut by its timeout and the kill starts within the bound; argv truncated and redacted
- [x] `--stall off`, `--on-stall report` and a larger `--stall` are refused with exit 2 under a harness; `--on-stall report` leaves the process and marks "resumed"
- [ ] A survivor after SIGKILL is named and the wrapper exits within the bounded wait
- [ ] Windows: kill checked on a VM; "not watched" until the CIM table exists

## Final Summary

Implemented in c658345 (`scripts/watchdog.mjs`, `scripts/stall-record.mjs`, wiring in `bin/cli/run.mjs`, `capacity --stall`, `capacity`/`brief`/`status` lines, `prompts/heavy.md`). Checked on macOS and, from 2026-11-25, on Linux (Debian 13.6 aarch64 VM; see below), with `tests/watchdog.test.mjs` (14 tests): a hung `sleep` is killed (124), a child that ignores SIGTERM and lost its parent is killed, a CPU-busy job and a job writing to a file are not, `--max-time` kills as overrun, a harness cannot weaken the watchdog.

Closed at the owner's request with these acceptance items **not met** (left unchecked): the harness-style group kill (AC3), the macOS run of the timer-driven parent (AC5; both halves passed on Linux), "not watched" once (AC7), no cgroup write without a user manager and the double-forked child with a scope (AC9, Linux), the `lsof` timeout and the process-tree format (AC11), survivor naming (AC13), the stall-detection half of the Windows check (AC14). Linux pass of 2026-11-25 (Parallels VM, kernel with cgroup v2): all 14 tests of `tests/watchdog.test.mjs` pass as root without a user manager (no scope, `/proc` sampling); with `loginctl enable-linger` and a user scope, a hung job with a `setsid` double-forked child that ignores SIGTERM is killed (124) and no process is left. That run found a defect: scope members were not in the live set, so the escapee survived and the record said `survivors: []`; fixed in ecfc5de. A hung `cargo test` (a test blocked on `recv()` with the sender alive, user scope, `--stall 8s`) was killed with 124 and left no `cargo` or test process; the tree showed `cargo` and the test binary at 0 ms CPU. A node parent that starts a 100 ms CPU-busy child every 5 s from a timer (no `sleep` child, `--stall 12s`, 40 s run) was not killed and exited 0, both in a user scope and as root without one; the AC5 timer half is met on Linux. Still unchecked on Linux: a long compile that must not be killed, AC3, AC7, AC11, AC13, and AC9's "double-forked *busy* child keeps the job alive" half; no regression test for the scope case (needs a user systemd session). Windows pass of 2026-11-25 (Parallels Windows 11, node 24.19, as SYSTEM): 9 of 14 tests pass, the 5 CLI tests are skipped by design; the stall-record test asserted 0600, which Windows has no bits for, and is now guarded. `run --heavy` says "not watched for stalls on this platform (no process table)" once, as the story requires (AC14, second half). `--max-time 6s` on `cmd /c ping -n 120` kills the tree with one `taskkill /T /F`: exit 124, overrun block and record, no `ping.exe` left. Stall detection, an orphaned descendant and survivor naming cannot be checked on Windows until a process table exists. Spec contract 21 (`watch.helpers`) is not implemented. Follow-up needed: the Linux items above, a Windows process table (CIM), the measurements listed in the ADR's Verification section.

## Technical Notes

No stdio interception (pipe breaks colours/buffering, no pty without a dependency). Writes touch `bin/cli/slots.mjs` and `scripts/capacity.mjs`, which carry uncommitted WP-18 edits: coordinate with `waypost lease`.

## Dependencies

- ADR "A heavy job that stops using CPU is killed with its diagnostics, and the agent is told" accepted

## Attachments

-

---

*Last updated: 2026-11-25*
