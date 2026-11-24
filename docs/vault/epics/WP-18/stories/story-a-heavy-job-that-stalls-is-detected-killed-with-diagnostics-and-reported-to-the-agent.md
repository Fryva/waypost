---
type: story
id: "story-a-heavy-job-that-stalls-is-detected-killed-with-diagnostics-and-reported-to-the-agent"
epic: "WP-18"
title: "A heavy job that stalls is detected, killed with diagnostics and reported to the agent"
status: planned
priority: p2
assignee: "Ivan Morozov"
created: 2026-11-24
updated: 2026-11-24
external_refs: {}
tags: []
code_refs: ["bin/cli/run.mjs", "bin/cli/slots.mjs"]
specs: ["heavy-job-watchdog-contracts-stall-detection-kill-and-stall-record"]
started_at: null
closed_at: null
plan_updated_at: null
---

# A heavy job that stalls is detected, killed with diagnostics and reported to the agent

| Field | Value |
|---|---|
| **Epic** | [WP-18](../epic.md) |
| **Status** | planned |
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

- [ ] A hung node process is marked stalled on macOS and on Linux
- [ ] An idle tree is killed, the slot is freed, exit 124, automatic cleanup skipped
- [ ] A harness-style kill (SIGKILL to the wrapper's process group; SIGTERM then SIGKILL 50 ms later) leaves no process of the job running and the slot free, on macOS and Linux
- [ ] A quiet CPU-busy command, a tree of sub-second children, and a job with idle CPU but changing stdout (file or pipe) are not killed within 2x `--stall`
- [ ] A job whose node parent starts a 100 ms child every 5 s from a timer (no `sleep` child) is not marked stalled on macOS, or on Linux without a scope; a hung `cargo test` is killed with 124 on macOS and Linux
- [ ] `--max-time 1m` kills a CPU-busy job after about a minute as "overrun" (exit 124); without it duration never kills
- [ ] A failed sample is not idle; without a process table the run says "not watched" once and is never killed
- [ ] A sample gap restarts the count; a stopped tree is not stalled; state R is busy
- [ ] Without a user manager no cgroup file is written; with a scope a double-forked busy child keeps the job alive
- [ ] The stderr block, the stall record (visible after release) and `capacity`, `brief`, `status` name the command; the record is 0600 and swept after 24 h
- [ ] Diagnostics: process tree with state; a hung `lsof` is cut by its timeout and the kill starts within the bound; argv truncated and redacted
- [ ] `--stall off`, `--on-stall report` and a larger `--stall` are refused with exit 2 under a harness; `--on-stall report` leaves the process and marks "resumed"
- [ ] A survivor after SIGKILL is named and the wrapper exits within the bounded wait
- [ ] Windows: kill checked on a VM; "not watched" until the CIM table exists

## Final Summary

<!-- Written at the done gate. -->

## Technical Notes

No stdio interception (pipe breaks colours/buffering, no pty without a dependency). Writes touch `bin/cli/slots.mjs` and `scripts/capacity.mjs`, which carry uncommitted WP-18 edits: coordinate with `waypost lease`.

## Dependencies

- ADR "A heavy job that stops using CPU is killed with its diagnostics, and the agent is told" accepted

## Attachments

-

---

*Last updated: 2026-11-24*
