---
type: adr
id: "a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told"
title: "A heavy job that stops using CPU is killed with its diagnostics, and the agent is told"
status: accepted
date: 2026-11-24
authors: ["Ivan Morozov"]
tags: []
external_refs: {}
supersedes: null
superseded_by: null
review_status: reviewed
reviewed_at: 2026-11-24
drafted_by: {"harness":"claude","provider":null,"date":"2026-11-24"}
code_refs: ["bin/cli/run.mjs", "bin/cli/slots.mjs", "bin/cli/handoff-capture.mjs", "bin/cli/capacity.mjs", "bin/cli/auto-clean.mjs", "scripts/capacity.mjs", "prompts/heavy.md"]
guards: []
---

# A heavy job that stops using CPU is killed with its diagnostics, and the agent is told

| Field | Value |
|---|---|
| **Status** | accepted |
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
   - **CPU, as per-process deltas, never a raw sum over live processes** (not monotonic when short children come and go). Linux, when the job has its own scope: the scope's `cpu.stat usage_usec` (counts exited and double-forked children), plus `/proc` deltas of tree processes outside the scope (a nested `run --heavy` moves its job into a scope of its own: systemd scopes do not nest). Linux otherwise: `/proc/<pid>/stat` utime+stime+cutime+cstime deltas keyed by pid and start ticks (cutime/cstime carry the CPU of children the parent already reaped). macOS: `ps -A -o pid=,ppid=,state=,lstart=,time=` with `LC_ALL=C`, deltas keyed by pid and start; a new process counts in full.
   - **Output.** A change in `fstat` size or mtime of the inherited fd 1 or 2 when it is a regular file or a pipe (read, never intercepted). A tty does not count: its mtime behaviour is unmeasured and a spinner could mask a hang (a later amendment may change this).
   - **New processes.** A pid (with its start identity) not seen in the previous sample counts as progress, whatever its own CPU. It sees only processes alive at a sample, so it protects a job whose children overlap the samples (a make or test runner, a shell loop around `sleep`), not one whose parent starts a 100 ms child every 5 s from a timer (seen at about 2% of samples; 0 of 10 measured): that job is kept alive by its parent's own CPU (Decision 3). Exited children's CPU is invisible: on macOS `ps` showed about 3% of the true CPU of a 100 ms child every 5 s (`ps -S` adds nothing), and on Linux without a scope `/proc` utime+stime showed about 0.3%. A new pid inside the sampled tree only; a reused pid is told apart by its start identity.
   - A failed or timed-out sample is **unknown**, never idle. Without a process table (no `/proc` on Linux, no usable `ps` elsewhere) the watchdog fails open: not watched, said once. State R counts as busy (a starved job at nice +10 is not hung).
2. **The job's scope (Linux)** is the cgroup v2 path read from `/proc/<job pid>/cgroup`, used only when the job was started through `systemd-run`, the path ends in `.scope` and differs from the wrapper's own `/proc/self/cgroup` (re-read at each sample until it does: the move happens before exec; until then `/proc` decides). Otherwise there is no scope: `/proc` decides and no cgroup file is written (the harness's own scope must never be killed). cgroup v1: `/proc` only.
3. **Idle** = CPU gained over the last ⌈`--stall`/interval⌉ samples below **10 ms per minute of window** (50 ms over the default window), **and** no output change, **and** no new process in the window. Default `--stall` **5 min**; the owner changes it with `capacity --stall` (Decision 9); the rate changes only by an amendment. Measured: a hung node process gains about 3 ms/min, a hung `cargo test` tree 0, and a node parent that starts a 100 ms child every 5 s from a timer gains about 30 ms/min of its own CPU, the only CPU `ps` attributes to that job once the child has exited (10 ms is the tick of `ps` and `/proc`).
4. **Clocks.** Samples run on the monotonic clock; an interval over 2x nominal (sleep, VM pause) restarts the count; a tree whose processes are all stopped (state T) is not stalled.
5. **Overrun** is a separate cause, off by default; `--max-time <dur>` enables it (the name avoids `WAYPOST_HEAVY_MAX`). A legitimate job can run hours. The report names it "overrun" and the agent is told to report it, not to "fix a hang".
6. **Kill, default `--on-stall kill`.** The job is **not detached**: it stays in the caller's process group, so a harness or terminal that signals that group still reaches it, keeps its controlling terminal, and the wrapper's existing signal forwarding is unchanged. The watchdog never signals a group; it signals the sampled set (every pid of the job's tree whose start identity still matches: `/proc` starttime ticks on Linux, `lstart` on macOS) and, with a scope, the scope. Order: diagnostics and the stall record; SIGTERM to the set and the scope (each pid in `cgroup.procs`); after 10 s freeze then kill: SIGSTOP the set, re-list children until no new pid appears, SIGKILL all (Linux with a scope: write `1` to `cgroup.kill` on kernel 5.14+, else the `cgroup.procs` loop; a refused write falls back the same way). Windows: one `taskkill /T /F` after diagnostics (no soft stage; spawn unchanged). The wrapper then waits at most 10 s for the sampled set to be gone, not for `exit`, names any survivor and its state (a process stuck on a dead network mount can outlive SIGKILL), treats the run as interrupted for the automatic cleanup (logged as ended by a stall), releases the slot, and exits explicitly with `process.exit` so a child still alive cannot keep Node running. Exit **124**; Ctrl-C during the grace period still exits 130. `--on-stall report` writes the notice and leaves the process; when activity returns the record is marked "resumed".
7. **Telling the agent.** (a) A block of at most 20 lines printed last on stderr: cause (stalled or overrun), idle since, top idle processes with state, the command, the rule below. (b) A **stall record** `<machineStateDir>/stalls.<host>/<id>.json`, mode 0600, outside the slot table, written before the first signal and completed with survivors, kept 24 h (swept by the next `run --heavy` claim under the slot lock, as stale slot and peer records are; readers ignore older ones), shown by `capacity`, `brief` and `status`; the watchdog never adds stall data to the slot record (release stays the wrapper's existing unlink). (c) Exit 124, which the agent reads together with the block: a command can return 124 itself (`handoff capture --timeout-ms` does).
8. **Diagnostics.** Process tree with state and wait channel, open files via `lsof -b -w -n -P` under a timeout (or `/proc/<pid>/fd`), full text in a file beside the record (0600), argv truncated and redacted. No stack capture in the first version. Windows diagnostics are the process list from the same sampler, or none.
9. **Switches.** `--stall off`, `--on-stall report` and a `--stall` above the standing value are refused under a harness (`gateCheck` finds one) with the reason and exit 2 (a refused switch; a slot refusal is 75, and `capacity --disk` and `clean --limit` refuse with 1); without a harness and without an interactive terminal they are refused the same way; from the owner's own terminal they are asked y/N, and the answer with the gate's view is logged the way `capacity --disk` logs its own, and copied into the stall record if one is made. The standing value is the owner's, set once: `waypost capacity --stall <dur>|off`, gated the same way. A tool whose work runs outside the job's tree names its helper processes as data in `toolchains/<tool>.json` (`watch.helpers`): their CPU counts for the job and their subtree goes into the diagnostics, never into the kill (tool knowledge is data).
10. **Windows** is watched only once the shared CIM process table exists (the rule-compliance ADR, proposed: "until a story builds it"); until then it is `--max-time` only and the block says "not watched". A CIM call costs 0.4 s to 74 s under load, hence the async sampler.
11. `prompts/heavy.md`: on 124 read the block; without a block 124 is the command's own code. Do not rerun the same command outside waypost: fix the hang, or for overrun report it. No polling: use the completion notice, or `waypost capacity` where a harness has none.

## Rationale

1. The wrapper is the one point every `run --heavy` command passes.
2. Per-process deltas, the scope counter, output change and new processes keep a quiet compile or a churn of short children from reading as a hang.
3. Kill by default: `report` leaves the hung process holding the slot and the harness waiting. Diagnostics are captured first.
4. Not detaching keeps the harness's own group kill effective; a set-based kill with a bounded wait keeps the wrapper from hanging itself.

## Alternatives Considered

### Alternative A: report only, never kill

**Pros**: never destroys a legitimately idle job.

**Cons**: slot stays held, the foreground harness stays blocked.

**Rejected because**: it does not end the hang; kept as `--on-stall report`, an owner-gated switch (Decision 9). The default stays `kill`, the unmeasured cases included (owner's decision).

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
- Work outside the tree and scope (Gradle daemon, sccache, the simulator under `xcodebuild test`, a cargo file-lock wait, a network wait) looks idle unless output or `watch.helpers` covers it, and is killed after `--stall`; these cases are unmeasured caveats (Verification results).
- A wrapper killed by SIGKILL leaves the job unwatched (residual risk, named by `capacity`).
- `clean`, `setup --audit` and `size --global` claim a slot directly and are not watched.
- Where `ps` is blocked (a harness sandbox) the watchdog is off.
- False negatives: a polling loop that keeps spawning processes (`until curl …; do sleep 1; done`), a hung job spinning in state R, and a JVM or Go runtime that stays above the rate are never judged stalled; only `--max-time` ends them.

**What changes in code / process**:
- `bin/cli/run.mjs`, `bin/cli/slots.mjs`, a stall-record store, `capacity`/`brief`/`status`, `prompts/heavy.md`, `docs/cli-reference.md`; tests with an injectable interval and clock.
- Amends, on acceptance, each place with an *Amended by* note: [Heavy work sized to the machine](heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first.md) Decision 2 "Running" (after a stall kill the slot is released after the bounded wait and the exit status is 124); [Memory for heavy work](memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md) Decision 5 (after a stall kill the wrapper releases the slot after the bounded wait even when a survivor remains, which the stall record names; a job that outlives a wrapper killed by SIGKILL is not watched and keeps its slot until it exits or `capacity --release --force`); [Cleanup to a machine-wide limit](cleanup-to-a-machine-wide-limit-set-by-the-owner-idle-artifacts-oldest-first.md) Decision 4 "Exit status and reporting" (a stall or overrun kill exits 124, not the wrapped command's status; like a signal it triggers no cleanup); `prompts/heavy.md` step 2. The rule-compliance ADR is proposed and not yet in git, so it is not amended here; its next revision states that a liveness guard on a job Waypost started is not a detector.

## Verification (follow-up after acceptance)

Record what fd 1 and 2 are per harness and mode (Claude Code foreground/background, Codex exec/unified exec, OpenCode), and mtime behaviour of ttys on Linux. Measure the idle rate on macOS and a Linux VM for: a hung JVM/Gradle test, a Gradle client in a quiet phase, `xcodebuild test` waiting for a simulator, docker CLI during a long RUN, `claude -p` awaiting a long answer, cargo waiting on a file lock, and a hung `cargo test` on Linux. The follow-up checks, for each case, that its quietest legitimate 2x`--stall` window stays above the rate or shows output, or is covered by a `watch.helpers` entry. A case that fails is fixed by data (`watch.helpers`), by the owner's standing `--stall`, or by an amendment; the default stays `kill` (owner's decision). Also confirm `ps -A` works under a Codex macOS sandbox, and how Claude Code and OpenCode kill a timed-out call.

## Verification results

**2026-11-24. Partial: the cases below are measured, the rest are caveats. macOS: Darwin 27.2, machine under load ~40, 15 s samples over 3 min.**

| Case | Result |
|---|---|
| **Hung `cargo test`** (the owner's incident: two tests, one a two-mutex deadlock; run as `waypost run --heavy -- timeout 260 cargo test`) | Tree `node > timeout > cargo > hangcrate-<hash>` (the test binary starts within 6 s). Over 3 min every process in the tree gained **0 ms CPU**, all state S; the idle signal is unambiguous, and the harness-side output shows libtest's own line "test t::deadlock has been running for over 60 seconds", which names the stuck test (the wrapper does not read stdio, so it cannot quote it). |
| Hung node (`setTimeout(()=>{},1e9)`; listening server + `new Promise(()=>{})`) | +10 ms CPU in 3 min (3 ms/min), one 10 ms tick in 12 steps, state S. "No growth over 5 min" would often be false; a rate of 10 ms/min classifies it as idle (Decision 3). |
| 100 ms busy child every 5 s (churn) | True CPU about 3.5 s over 3 min; the sampler saw 110 ms (about 3%), states S/R. Per-process CPU alone puts it at 37 ms/min, near a hung node; a rate threshold alone cannot separate them safely on macOS. Exited children's CPU is invisible to `ps`. |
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

Consequences for the decision: the Linux scope counter separates the churn case from a hang by about 400x (1281 vs 3 ms/min), so on Linux the scope is the strong CPU signal; without one (no user manager, cgroup v1) `/proc` has the macOS weakness and the churn case rests on the parent's own CPU and the new-process rule (Decisions 1 and 3). Untested: `--user` scope as an unprivileged user (permission to write `cgroup.kill` in a delegated cgroup), cgroup v1, kernels before 5.14.

Consequences for the decision (macOS and general): (1) the CPU rate must be a rate over a window, not "no growth"; (2) on macOS a rate alone cannot protect the churn case, so **a process first seen at a sample counts as progress** (Decision 1); it sees only processes alive at a sample, so the rate (Decision 3) stays below the own CPU of a timer-driven parent; output mtime covers files and FIFOs but not sockets; (3) state R stays "busy".

**Not measured; caveats accepted by the owner (2026-11-24), measured by a follow-up in WP-18:** JVM/Gradle (a hung test, a client in a quiet phase; no JDK on the Mac or the Linux guest), `xcodebuild test` waiting for a simulator, docker CLI during a long RUN, `claude -p` awaiting a long answer, cargo waiting on a file lock, a hung `cargo test` on Linux, tty mtime, an unprivileged `--user` scope (`cgroup.kill` in a delegated cgroup), cgroup v1, kernels before 5.14, fd 1/2 for Claude Code background, Codex exec / unified exec and OpenCode, `ps -A` under the Codex macOS sandbox, and how Claude Code and OpenCode kill a timed-out call. Until then a legitimate job of these kinds with no CPU above the rate, no output and no new process for `--stall` is killed (exit 124); the remedy is the owner's (`capacity --stall`, `watch.helpers`), never a rerun outside waypost.

## Owner's decision

2026-11-24: accepted with `--on-stall kill` as the default before every case under Verification was measured. The unmeasured cases are documented caveats with a follow-up, not conditions of acceptance. The idle rate of 10 ms/min is the critic's proposal (the middle of the measured gap between 3 and 30 ms/min) and is amended, not tuned, if measurements disagree.

## Review history

- Revision 1 critic: revise (signal undefined, out-of-tree work, clocks, kill method, record erased by release).
- Revision 2 critic: revise (detached job escapes a harness group kill, scope safety, pipe output, owner gate, amendments, async sampling).
- Revision 3, then the new-process rule, the cargo test incident and the macOS/Linux measurements (2ddf844, a6ee64a).
- Critic pass 4 (2026-11-24): accept-with-edits; edits applied (verification as follow-up, idle rate, amendments, exit codes, new-process claim narrowed).

## References

- [Heavy work sized to the machine](heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first.md)
- [Memory for heavy work](memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md)
- [Cleanup to a machine-wide limit](cleanup-to-a-machine-wide-limit-set-by-the-owner-idle-artifacts-oldest-first.md)

---

*Last updated: 2026-11-24*
