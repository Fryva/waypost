---
type: adr
id: "a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told"
title: "A heavy job that stops using CPU is killed with its diagnostics, and the agent is told"
status: proposed
date: 2026-11-24
authors: ["Ivan Morozov"]
tags: []
external_refs: {}
supersedes: null
superseded_by: null
review_status: pending
reviewed_at: null
drafted_by: {"harness":"claude","provider":null,"date":"2026-11-24"}
code_refs: ["bin/cli/run.mjs", "bin/cli/slots.mjs", "bin/cli/handoff-capture.mjs", "scripts/capacity.mjs"]
guards: []
---

# A heavy job that stops using CPU is killed with its diagnostics, and the agent is told

| Field | Value |
|---|---|
| **Status** | proposed |
| **Date** | 2026-11-24 |
| **Authors** | Ivan Morozov |

---

## Context

Every build and test run goes through `waypost run --heavy`, which spawns the command with inherited stdio and waits for `exit` with no timer ([bin/cli/run.mjs](../../../bin/cli/run.mjs)). A test that deadlocks or waits on the network never exits: the harness waits forever, nobody learns why, and the job holds a machine-wide slot so other work is refused.

The watchdog matters most for **background** runs. A foreground call usually meets the harness's own tool timeout first (about two minutes in Claude Code), and there stdin is `/dev/null`, so "waiting on stdin" is not a hang. How each harness kills a timed-out call (the process group, or a walk of the tree) is unverified for Claude Code and OpenCode; Codex kills the process group (SIGKILL, or SIGTERM then SIGKILL after 50 ms).

The incident behind this decision (owner, 2026-11-24): `cargo test` runs hung for hours, many times. The primary case is therefore a hung test binary under a quiet `cargo` parent; the first measurement of that case (Verification results) is unambiguous: zero CPU over the whole tree.

## Decision

`run --heavy` carries a watchdog on the job Waypost itself started. It is a liveness guard, not a rule detector in the sense of the rule-compliance ADR (which says detectors only inform).

1. **Signal: progress of the job, read without touching stdio.** One sample every 15 s (at most a third of `--stall`), always asynchronous with a timeout, on every platform:
   - **CPU, as per-process deltas, never a raw sum over live processes** (not monotonic when short children come and go). Linux, when the job has its own scope: the scope's `cpu.stat usage_usec` (counts exited and double-forked children). Linux otherwise: `/proc/<pid>/stat` utime+stime deltas keyed by pid and start ticks. macOS: `ps -A -o pid=,ppid=,state=,lstart=,time=` with `LC_ALL=C`, deltas keyed by pid and start; a new process counts in full.
   - **Output.** A change in `fstat` size or mtime of the inherited fd 1 or 2 when it is a regular file or a pipe (read, never intercepted). A tty counts only if Verification shows its mtime moves on output and a spinner does not mask a hang.
   - **New processes.** A pid (with its start identity) not seen in the previous sample counts as progress, whatever its own CPU. This is what protects a job that runs many short children (a make or test runner) where exited children's CPU is invisible: on macOS `ps` showed about 3% of the true CPU of a 100 ms child every 5 s, and on Linux without a scope `/proc` showed about 0.3%. With a Linux scope, `cpu.stat` already counts them and this rule is a second signal. A new pid inside the sampled tree only; a pid reused for the same slot is distinguished by its start identity.
   - A failed or timed-out sample is **unknown**, never idle. Without a process table (sandbox, container without `ps`) the watchdog fails open: not watched, said once. State R counts as busy (a starved job at nice +10 is not hung).
2. **The job's scope (Linux)** is the cgroup v2 path read from `/proc/<job pid>/cgroup`, used only when the job was started through `systemd-run`, the path ends in `.scope` and differs from the wrapper's own `/proc/self/cgroup` (re-read until it does: the move happens before exec). Otherwise there is no scope: `/proc` decides and no cgroup file is written (the harness's own scope must never be killed). cgroup v1: `/proc` only.
3. **Idle** = CPU gained over the last ⌈`--stall`/interval⌉ samples below a calibrated rate x window, **and** no output change, **and** no new process in the window. The rate and the default `--stall` (provisionally 5 min) come from Verification (a blocked node process gains ~10 ms/min, at `ps` resolution on macOS and below it on Linux).
4. **Clocks.** Samples run on the monotonic clock; an interval over 2x nominal (sleep, VM pause) restarts the count; a tree whose processes are all stopped (state T) is not stalled.
5. **Overrun** is a separate cause, off by default; `--max-time <dur>` enables it (the name avoids `WAYPOST_HEAVY_MAX`). A legitimate job can run hours. The report names it "overrun" and the agent is told to report it, not to "fix a hang".
6. **Kill, default `--on-stall kill`.** The job is **not detached**: it stays in the caller's process group, so a harness or terminal that signals that group still reaches it, keeps its controlling terminal, and the wrapper's existing signal forwarding is unchanged. The watchdog never signals a group; it signals the sampled set (every pid of the job's tree whose start identity still matches: `/proc` starttime ticks on Linux, `lstart` on macOS) and, with a scope, the scope. Order: diagnostics and the stall record; SIGTERM to the set and the scope (each pid in `cgroup.procs`); after 10 s freeze then kill: SIGSTOP the set, re-list children until no new pid appears, SIGKILL all (Linux with a scope: write `1` to `cgroup.kill` on kernel 5.14+, else the `cgroup.procs` loop; a refused write falls back the same way). Windows: one `taskkill /T /F` after diagnostics (no soft stage; spawn unchanged). The wrapper then waits at most 10 s for the sampled set to be gone, not for `exit`, names any survivor and its state (a process stuck on a dead network mount can outlive SIGKILL), treats the run as interrupted for the automatic cleanup (logged as ended by a stall), releases the slot, and exits explicitly with `process.exit` so a child still alive cannot keep Node running. Exit **124**; Ctrl-C during the grace period still exits 130. `--on-stall report` writes the notice and leaves the process; when activity returns the record is marked "resumed".
7. **Telling the agent.** (a) A block of at most 20 lines printed last on stderr: cause (stalled or overrun), idle since, top idle processes with state, the command, the rule below. (b) A **stall record** `<machineStateDir>/stalls.<host>/<id>.json`, mode 0600, outside the slot table, written before the first signal and completed with survivors, kept 24 h (swept by `sessions --prune`), shown by `capacity`, `brief` and `status`; the watchdog never writes the slot file. (c) Exit 124, which the agent reads together with the block: a command can return 124 itself (`handoff capture --timeout-ms` does).
8. **Diagnostics.** Process tree with state and wait channel, open files via `lsof -b -w -n -P` under a timeout (or `/proc/<pid>/fd`), full text in a file beside the record (0600), argv truncated and redacted. No stack capture in the first version. Windows diagnostics are the process list from the same sampler, or none.
9. **Switches.** `--stall off`, `--on-stall report` and a `--stall` above the standing value are refused under a harness (`gateCheck` finds one) with the reason and exit 2, as `capacity --disk` is; from the owner's own terminal they are asked y/N and recorded in the stall record. The standing value is the owner's, set once: `waypost capacity --stall <dur>|off`, gated the same way. A tool whose work runs outside the job's tree names its helper processes as data in `toolchains/<tool>.json` (`watch.helpers`): their CPU counts for the job and their subtree goes into the diagnostics, never into the kill (tool knowledge is data).
10. **Windows** is watched only once the shared CIM process table exists (rule-compliance ADR, "future"); until then it is `--max-time` only and the block says "not watched". The CIM query costs 0.4 s to 74 s under load, hence the async sampler.
11. `prompts/heavy.md`: on 124 read the block; without a block 124 is the command's own code. Do not rerun the same command outside waypost: fix the hang, or for overrun report it. No polling: use the completion notice, or `waypost capacity` where a harness has none.

## Rationale

1. The wrapper is the one point every `run --heavy` command passes.
2. Per-process deltas, the scope counter and output change keep a quiet compile or a churn of short children from reading as a hang.
3. Kill by default: `report` leaves the hung process holding the slot and the harness waiting. Diagnostics are captured first.
4. Not detaching keeps the harness's own group kill effective; a set-based kill with a bounded wait keeps the wrapper from hanging itself.

## Alternatives Considered

### Alternative A: report only, never kill

**Pros**: never destroys a legitimately idle job.

**Cons**: slot stays held, the foreground harness stays blocked.

**Rejected because**: it does not end the hang; kept as `--on-stall report`, and the default if Verification cannot tell a hang from legitimate idleness.

### Alternative B: output silence over piped stdio

**Pros**: simple.

**Cons**: false positives on quiet compiles; pipes break colours and buffering; no pty without a dependency.

**Rejected because**: output change is read through `fstat`, never intercepted.

### Alternative C: spawn the job detached in its own group

**Pros**: one `kill(-pgid)`.

**Cons**: `setsid()` hides the job from a harness's group kill (an orphaned, unwatched job holds the slot), drops the controlling terminal and Ctrl-Z/SIGWINCH.

**Rejected because**: it recreates the failure being fixed. A keeper process that watches the wrapper's pipe is the fallback if sets prove unreliable.

## Consequences

**Positive**:
- A hung background run ends in minutes with a cause; the slot is freed.

**Negative / trade-offs**:
- A job idle on purpose longer than `--stall` is killed unless the threshold is raised through the owner.
- Work outside the tree and scope (Gradle daemon, sccache, the simulator under `xcodebuild test`, a cargo file-lock wait, a network wait) looks idle unless output or `watch.helpers` covers it; Verification decides.
- A wrapper killed by SIGKILL leaves the job unwatched (residual risk, named by `capacity`).
- `clean`, `setup --audit` and `size --global` claim a slot directly and are not watched.
- Where `ps` is blocked (a harness sandbox) the watchdog is off.

**What changes in code / process**:
- `bin/cli/run.mjs`, `bin/cli/slots.mjs`, a stall-record store, `capacity`/`brief`/`status`, `prompts/heavy.md`, `docs/cli-reference.md`; tests with an injectable interval and clock.
- Amends, on acceptance, each place with an *Amended by* note: [Heavy work sized to the machine](heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first.md) Decision 2 "Running" (after a stall kill the slot is released after the bounded wait and the exit status is 124); [Memory for heavy work](memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md) Decision 5 (a job that outlives a killed wrapper keeps its slot until its own stall kill); `prompts/heavy.md` step 2; and [Rule compliance](rule-compliance-is-enforced-where-waypost-has-a-control-point-not-requested-of-the-model.md) (a liveness guard is not a detector).

## Verification (before acceptance)

Record what fd 1 and 2 are per harness and mode (Claude Code foreground/background, Codex exec/unified exec, OpenCode), and mtime behaviour of pipes and ttys on Linux. Measure the idle rate on macOS and a Linux VM for: a hung node test, a hung JVM/Gradle test, a Gradle client in a quiet phase, `xcodebuild test` waiting for a simulator, docker CLI during a long RUN, `claude -p` awaiting a long answer, cargo waiting on a file lock, a build under nice on a loaded machine, and one 100 ms child every 5 s on macOS (`ps` shows no CPU of exited children). Acceptance requires, for each case, that its quietest legitimate 2x`--stall` window stays above the chosen rate or shows output, or is covered by a `watch.helpers` entry. A case that cannot be told from a hang makes `--on-stall report` the default (for it, or overall). Also confirm `ps -A` works under a Codex macOS sandbox, and how Claude Code and OpenCode kill a timed-out call.

## Verification results

**2026-11-24. Partial: the cases below are measured, the rest are open. macOS: Darwin 27.2, machine under load ~40, 15 s samples over 3 min.**

| Case | Result |
|---|---|
| **Hung `cargo test`** (the owner's incident: two tests, one a two-mutex deadlock; run as `waypost run --heavy -- timeout 260 cargo test`) | Tree `node > timeout > cargo > hangcrate-<hash>` (the test binary starts within 6 s). Over 3 min every process in the tree gained **0 ms CPU**, all state S; the idle signal is unambiguous, and the harness-side output shows libtest's own line "test t::deadlock has been running for over 60 seconds", which names the stuck test (the wrapper does not read stdio, so it cannot quote it). |
| Hung node (`setTimeout(()=>{},1e9)`; listening server + `new Promise(()=>{})`) | +10 ms CPU in 3 min (3 ms/min), one 10 ms tick in 12 steps, state S. "No growth over 5 min" would often be false; a rate threshold (tens of ms/min) classifies it as idle. |
| 100 ms busy child every 5 s (churn) | True CPU about 3.5 s over 3 min; the sampler saw 110 ms (about 3%), states S/R. Per-process CPU alone puts it at 37 ms/min, near a hung node; a rate threshold cannot separate them safely. Exited children's CPU is invisible to `ps`. |
| CPU-busy job under `nice -n 10` at load 40 | 159 s CPU in 180 s (53 s/min), state R: not starved, never idle. |
| fd 1/2 in Claude Code foreground | regular files; fd 0 is `/dev/null` (character device). |
| FIFO (shell pipe) | mtime moves on every write; size shows only unread bytes. |
| Node-spawned stdio pipe | a unix socket: `mtime` stays 0, no output signal. |

**Linux (Debian 13.6 arm64 VM under Parallels, kernel 6.12, cgroup v2, root, system `systemd-run --scope`; 4 cores, load ~1; 15 s samples over 3 min):**

| Case | Result |
|---|---|
| Hung node (timer; server + `new Promise`) | scope `cpu.stat`: +9..10 ms in 3 min (3 ms/min), one increasing step in 12; `/proc` per-process: 0..10 ms. Same as macOS. |
| Churn (100 ms child every 5 s) | scope `cpu.stat`: **3844 ms** (true about 3.5 s), increasing in 12 of 12 steps (1281 ms/min); `/proc` per-process: 10 ms, 14 distinct pids. The scope counter sees what `/proc` and macOS `ps` cannot. |
| Busy under `nice -n 10` | 180.5 s in 180 s, state R. |
| Output signal | FIFO mtime moves on every write (as on macOS). |
| `cgroup.kill` on a scope | 2 processes before, 0 after 1.5 s. |

Consequences for the decision: the Linux scope counter separates the churn case from a hang by three orders of magnitude, so on Linux a scope is required for the CPU signal (the `/proc` fallback has the macOS weakness and relies on the new-process rule of Decision 1). Untested: `--user` scope as an unprivileged user (permission to write `cgroup.kill` in a delegated cgroup), cgroup v1, kernels before 5.14.

Consequences for the decision (macOS and general): (1) the CPU rate must be a rate over a window, not "no growth"; (2) on macOS a rate alone cannot protect the churn case, so **a new process started within the window counts as progress** (Decision 1, tested by the churn case), and output mtime covers files and FIFOs but not sockets; (3) state R stays "busy".

**Not measured, still blocking acceptance:** JVM/Gradle (no JDK on the Mac or the Linux guest), `xcodebuild test`, docker (absent), `claude -p`, cargo file-lock wait, tty mtime, an unprivileged `--user` scope, and fd types for Codex and OpenCode.

## Review history

- Revision 1 critic: revise (signal undefined, out-of-tree work, clocks, kill method, record erased by release).
- Revision 2 critic: revise (detached job escapes a harness group kill, scope safety, pipe output, owner gate, amendments, async sampling).
- Revision 3: this text.

## References

- [Heavy work sized to the machine](heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first.md)
- [Memory for heavy work](memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md)
- [Rule compliance](rule-compliance-is-enforced-where-waypost-has-a-control-point-not-requested-of-the-model.md)
- [Cleanup to a machine-wide limit](cleanup-to-a-machine-wide-limit-set-by-the-owner-idle-artifacts-oldest-first.md)

---

*Last updated: 2026-11-24*
