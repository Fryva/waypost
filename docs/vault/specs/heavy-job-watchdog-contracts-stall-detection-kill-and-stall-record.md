---
type: spec
id: "heavy-job-watchdog-contracts-stall-detection-kill-and-stall-record"
title: "Heavy-job watchdog contracts: stall detection, kill and stall record"
status: active
date: 2026-11-24
updated: 2026-11-24
authors: ["Ivan Morozov"]
tags: []
external_refs: {}
adr: ["a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told"]
stories: ["WP-18/story-a-heavy-job-that-stalls-is-detected-killed-with-diagnostics-and-reported-to-the-agent"]
review_status: pending
reviewed_at: null
---

# Heavy-job watchdog contracts: stall detection, kill and stall record

| Field | Value |
|---|---|
| **Status** | active |
| **Date** | 2026-11-24 |
| **Covers** | WP-18: a heavy job that stalls is detected, killed with diagnostics and reported to the agent |

Spec acceptance is **additive** to the covered stories' own acceptance criteria
— a story is done only when both are green (ADR-007).

---

## How we solve

`run --heavy` samples the job it started and, when the job makes no progress for `--stall`, kills it, records why, and tells the agent. The decision, its alternatives and its measurements are in [the ADR](../adr/a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told.md); this spec fixes only the observable contracts the code and tests must satisfy. Where a number is stated here it is the ADR's (interval 15 s, idle below 10 ms CPU per minute of window, `--stall` 5 min, grace 10 s).

## Behavioral contracts

**Detection**

1. A job is idle only when, over the last ⌈`--stall`/interval⌉ samples, its CPU gain is below 10 ms per minute of window, no inherited fd 1 or 2 that is a regular file or pipe changed size or mtime, and no new process (pid plus start identity) appeared in the tree.
2. CPU is summed from per-process deltas keyed by pid and start identity, never from the difference of raw sums over live processes. A process that exits or a short child that comes and goes cannot make the total fall or look idle.
3. A failed or timed-out sample is unknown, never idle. Without a process table the run is not watched (said once on stderr) and is never killed.
4. A sample interval over 2x nominal (sleep, VM pause) restarts the count. A tree whose processes are all in state T is not stalled. State R counts as busy.
5. A tty on fd 1 or 2 does not count as output.
6. On Linux the scope is used only when the job runs under `systemd-run`, its cgroup path ends in `.scope` and differs from the wrapper's own. Otherwise no cgroup file is read for CPU and none is ever written or signalled.
7. A hung node process, a hung `cargo test` tree and any tree with no CPU, no output and no new process are marked stalled after `--stall`. A quiet CPU-busy command, a tree of sub-second children, a job with idle CPU but changing stdout, and a parent that starts a 100 ms child every 5 s from a timer are not killed within 2x `--stall`.
8. `--max-time <dur>` kills a job that exceeds it as "overrun" whatever its CPU; without it duration never kills.

**Kill**

9. The job is not detached: it stays in the caller's process group, and the wrapper's signal forwarding is unchanged.
10. The watchdog signals only the sampled set (each pid whose start identity still matches) and, on Linux with a scope, that scope. It never signals a process group and never the wrapper's own scope.
11. Order: diagnostics and the stall record are written first; SIGTERM; after 10 s SIGSTOP of the set, re-listing of children until no new pid appears, SIGKILL. Windows: one `taskkill /T /F` after the diagnostics.
12. A harness-style kill of the wrapper (SIGKILL to its process group, or SIGTERM then SIGKILL 50 ms later) leaves no process of the job running and the slot free.
13. After the kill the wrapper waits at most 10 s for the sampled set to disappear (not for `exit`), names any survivor with its state, releases the slot, skips the automatic cleanup as for an interrupted run, and exits with `process.exit` so a live child cannot keep it running.
14. Exit status is 124. Ctrl-C during the grace period exits 130.
15. `--on-stall report` prints the notice and leaves the process; when activity returns the record is marked "resumed".

**Telling the agent**

16. A block of at most 20 lines is printed last on stderr: cause (stalled or overrun), idle since, top idle processes with state, the command, and the rule from `prompts/heavy.md`.
17. A stall record `<machineStateDir>/stalls.<host>/<id>.json` (mode 0600, outside the slot table) is written before the first signal and completed with survivors. It names the command, is shown by `capacity`, `brief` and `status` after the slot is released, is ignored by readers after 24 h and is swept by the next `run --heavy` claim under the slot lock. The watchdog never writes into the slot record.
18. Diagnostics contain the process tree with state, open files under a timeout (a hung `lsof` does not delay the kill beyond the bound), argv truncated and redacted; the full text is in a 0600 file beside the record.
19. A command's own exit code 124 is not mistaken for a kill: the agent reads the code together with the block, and without a block 124 is the command's own.

**Switches**

20. `--stall off`, `--on-stall report` and a `--stall` above the standing value are refused with exit 2 under a harness, and without a harness when there is no interactive terminal. From the owner's terminal they are asked y/N and the answer is logged and copied into the stall record. `waypost capacity --stall <dur>|off` sets the standing value under the same gate.
21. `watch.helpers` in `toolchains/<tool>.json` names helper processes outside the job's tree: their CPU counts for the job, their subtree goes into the diagnostics and never into the kill.

**Windows**

22. Until the shared CIM process table exists the job is watched only through `--max-time`, and the block says "not watched". The kill is checked on a VM.

## Modules & files on disk

- `bin/cli/run.mjs` — option parsing, sampler loop, kill and exit.
- `bin/cli/slots.mjs` — slot release and survivor handling on the kill path.
- `scripts/capacity.mjs`, `bin/cli/capacity.mjs` — stall record store, sweep, `--stall`, display.
- `bin/cli/auto-clean.mjs` — "ended by a stall" outcome.
- `prompts/heavy.md`, `docs/cli-reference.md` — the agent rule and the command reference.

## Testing

Unit tests drive the idle classifier with injected samples (contracts 1 to 5, 8). Integration tests run real hung and busy fixtures under `run --heavy` with a short `--stall` (7, 12 to 17); the timer-driven parent and a hung `cargo test` are measured cases from the ADR. Linux scope behaviour (6, 10) and Windows (22) are checked on a VM. The suite takes its own slot, so tests are not wrapped in `run --heavy`.

## Acceptance

- [ ] Contracts 1 to 8 hold on macOS and Linux — stories: story-a-heavy-job-that-stalls-is-detected-killed-with-diagnostics-and-reported-to-the-agent
- [ ] Contracts 9 to 15 hold on macOS and Linux; the kill is checked on a Windows VM — stories: story-a-heavy-job-that-stalls-is-detected-killed-with-diagnostics-and-reported-to-the-agent
- [ ] Contracts 16 to 21 hold, and `prompts/heavy.md` and `docs/cli-reference.md` describe them — stories: story-a-heavy-job-that-stalls-is-detected-killed-with-diagnostics-and-reported-to-the-agent

## References

- ADR: [A heavy job that stops using CPU is killed](../adr/a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told.md)

---

*Last updated: 2026-11-24*
