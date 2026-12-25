---
type: adr
id: "heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first"
title: "Heavy work sized to the machine: waypost capacity, a machine-wide slot, and a rule to check first"
status: accepted
date: 2026-09-14
authors: ["Ivan Morozov"]
tags: []
external_refs: {}
supersedes: null
superseded_by: null
review_status: reviewed
reviewed_at: 2026-09-15
drafted_by: {"harness":"claude","provider":null,"date":"2026-09-14"}
code_refs: ["scripts/capacity.mjs", "bin/waypost", "scripts/agents.mjs", "scripts/presence.mjs", "AGENTS.md", "package.json", "prompts/heavy.md", "scripts/test.mjs", "templates/agents-block.md.tmpl", "tests/capacity.test.mjs", "tests/slots.test.mjs", "tests/harness.test.mjs", "scripts/capacity-admission.mjs", "tests/capacity-admission.test.mjs", "scripts/capacity-probes.mjs", "scripts/capacity-boot.mjs", "tests/capacity-probes-boot.test.mjs", "tests/helpers/capacity-probe-scenarios.mjs", "scripts/capacity-memory.mjs", "tests/capacity-memory.test.mjs", "scripts/machine-lock.mjs"]
related: "ADR-0001, ADR-0004, ADR-0007, ADR-0008, ADR-0010, disk-hygiene-by-discovery-a-toolchain-registry-a-machine-and-project-profile-and-cleanup-only-after-a-yes"
guards: [{"require": "waypost run --heavy", "in": "AGENTS.md", "why": "Waypost's own instructions keep sending heavy work through the machine-wide slot"}]
---

# Heavy work sized to the machine: waypost capacity, a machine-wide slot, and a rule to check first

| Field | Value |
|---|---|
| **Status** | accepted |
| **Date** | 2026-09-14 |
| **Authors** | Ivan Morozov |

---

## Context

On 2026-09-14 the owner's machine (8 cores, 16 GB) froze and had to be
restarted. Several sessions in several harnesses ran heavy work at once:
- builds for several platforms;
- a test framework next to a live build daemon and a running simulator;
- background agents, each running a full test suite.

The load average passed 56 on 8 cores.

The owner's rule, the same day: Waypost is installed by other people on other
machines. It must always take the machine's real free resources into account,
on every machine, and never start more heavy work than the machine can take.

What already exists:
- ADR-0001: no hooks. Waypost cannot intercept what a harness runs. Its
  interface is its commands, plus the routing block it installs into each
  project's instructions. That block is standing context with a budget
  (ADR-0008).
- ADR-0007 and ADR-0010: presence and leases coordinate sessions per project,
  not per machine. `scripts/presence.mjs` already detects a reused process id
  by comparing process start times.
- The disk-hygiene ADR: a machine state directory, per OS and keyed by host.
  It is local and never synced.

The traps, measured on the owner's Mac:
- Node's `os.freemem()` reported 0.18 GB free, while macOS reported 81 % of
  memory available (`kern.memorystatus_level`, the figure `memory_pressure`
  prints). macOS keeps reclaimable memory as cache, so a naive check would
  call every Mac full.
- On Windows, Node's `os.loadavg()` is always zeros.
- In a container, Linux `MemAvailable` describes the host, not the
  container's limit.

*Amended by [Memory for heavy work](memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md) (2026-11-05): the "81 %" was `kern.memorystatus_level`, which counts resident anonymous memory — every live process's own — as available; on a loaded Mac it read 8.0 of 16 GB with 8 of 9 GB of swap in use. Context there.*

"Real free resources" therefore needs each OS's own measure, with its limits
applied.

Decision drivers:
- universal: any OS, any machine, any user;
- real, current resources, never constants tuned on one machine;
- one limit shared by every session, harness and project on the machine;
- no hooks, and a small standing-context cost;
- a heavy job that cannot start says why at once, and never blocks an agent
  past its harness's timeout.

## Decision

1. **`waypost capacity` measures the machine now**, on every call, never
   cached.
   - **Cores:** `os.availableParallelism()`. On Linux it is capped by the
     cgroup CPU quota when one is set (`cpu.max` in v2;
     `cpu.cfs_quota_us / cpu.cfs_period_us` in v1).
   - **Busy share:** the 1-minute load average on macOS and Linux. On
     Windows, where Node reports none, a short sample of `os.cpus()` times.
   - **Memory available to new work**, by each OS's own measure:
     - macOS: `kern.memorystatus_level` × total. It is an undocumented
       field, so if the sysctl fails or is refused (a sandbox), `vm_stat` is
       used instead: free + inactive + speculative + purgeable pages.
     - Linux: `MemAvailable`, capped by the cgroup limit minus usage when a
       limit is set (`memory.max` / `memory.current` in v2;
       `memory.limit_in_bytes` / `memory.usage_in_bytes` in v1).
     - Windows: `os.freemem()`, which is available physical memory there.
     - Anything else, or when every probe fails: `os.freemem()`, reported as
       a lower bound.

     *Amended by [Memory for heavy work](memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md) (2026-11-05): on macOS available memory follows `kern.memorystatus_vm_pressure_level` — normal: `vm_stat` free + inactive + speculative + purgeable; warning: free + file-backed + purgeable; unreadable: the smaller of the two; critical: 0 — with `kern.memorystatus_level` only as a fallback labelled an upper bound. On Linux a cgroup's usage excludes inactive file pages.*
   - **The heavy jobs holding slots** (Decision 2).

   From these, `can_start` says how many more heavy jobs the machine takes
   now. A new one may start only when all of these hold:
   - (a) fewer jobs hold slots than the hardware allows: one slot per four
     cores, at least one;
   - (b) the cores not already busy cover one job's share: a quarter of the
     cores, at least one;
   - (c) available memory covers one job's share: the smaller of 2 GB and a
     quarter of the memory, so a small container is not refused forever.

     *Amended by [Memory for heavy work](memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md) (2026-11-05): in (c) the share is the smaller of 2 GB and half the memory, and each live holder reserves one share: memory for a new job is available − holders × share.*

     *Amended 2026-11-06 (owner; story [A heavy job started while waypost team peers run…](../epics/WP-18/stories/story-a-heavy-job-started-while-waypost-team-peers-run-sees-them-and-does-not-start-beside-them.md), WP-18, under Decision 6 of [Memory for heavy work](memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md)): `run --heavy` (and `handoff capture`, which runs through it) has a fourth condition — no live `waypost team` peer on this machine (`agents-live`, exit 75, unless the owner passes `--beside-agents`). It is a refusal on top of `can_start`, which stays the machine's own answer; `clean`, `size --global` and `setup`'s audit are not subject to it.*

   Load averages lag, so (a) — enforced under the lock of Decision 2 — is
   what stops two jobs starting in the same minute. (b) and (c) are what make
   a machine already loaded by anything else wait. `WAYPOST_HEAVY_MAX` can
   only lower the slot count.

   The output is one human line, or `--json` with every figure, the probe
   that produced it, the holders, `can_start`, and the reason when it is zero.
2. **A machine-wide slot for heavy work:
   `waypost run --heavy [--wait <duration>] -- <argv…>`.**
   - **Claiming a slot.** Waypost takes an exclusive local lock: a lock
     directory created with `mkdir`, atomic on every OS. The lock directory
     holds its owner's pid and start time. It is broken only when that owner
     is dead by the liveness check below, or after five minutes. Under the
     lock it reads the live holders,
     checks `can_start`, and writes its own record: pid, process start time,
     boot time, host, session, harness, command and start. Then it releases
     the lock. Two processes starting in the same second cannot both pass
     the cap.
   - **Liveness.** A record from an earlier boot is stale on every OS
     (amended 2026-09-17, below: stale, but only a *confirmed* earlier boot
     may have its record deleted). The
     boot is identified by what the OS offers: Linux's
     `/proc/sys/kernel/random/boot_id`, macOS's `kern.boottime` (amended
     2026-12-24, below: `kern.bootsessionuuid`). Elsewhere
     it is now minus `os.uptime()`, compared with a tolerance of two
     minutes, and the verification runs check it across sleep and wake.
     Within one boot:
     - on POSIX, the process-table and start-time comparison that
       `presence.mjs` uses, so a reused pid is not mistaken for the holder;
     - on Windows, where Node has no process table, a signal-0 probe, plus
       the image name that `tasklist` reports for that pid (run without a
       shell), compared with the recorded command. A record older than 24
       hours is released regardless. If `tasklist` fails, or takes longer
       than a few seconds, the signal-0 probe and that 24-hour cap decide.

     **Amendment 2026-09-17: a boot identity that is not evidence, and a
     rule about deleting.** The verification this decision asked for — "the
     verification runs check it across sleep and wake" — was done on the
     owner's Windows VM, and the fallback failed it. A 534-second host
     suspend with a live holder moved `now − os.uptime()` by 535 seconds:
     `GetTickCount64` does not advance while a guest is frozen, and the host
     corrects the wall clock on resume, so every record written before the
     suspend read as a different boot. `waypost capacity` then reported the
     slot free while a three-hour heavy job was still running on it, and the
     next claim both started a second job and **deleted the first one's
     record** — `claimSlot()` prunes what it judges stale before it measures.
     The machine was left running heavy work with nothing on disk that said
     so.

     **What is and is not a second opinion, measured on the same machine
     after that suspend.** `Win32_OperatingSystem.LastBootUpTime` is not one:
     read six minutes after the resume it still gave the true boot second,
     and read twenty minutes after the resume it gave the drifted value
     (+535 s) and stayed there. It is the same biased tick count behind a
     cache, and a check that trusted it would have passed on the first read
     and failed later for reasons nobody could see. Two sources did survive
     the suspend, because the kernel stores them as absolute times and never
     recomputes them: the System process's creation time (pid 4 — boot + 2 s,
     unmoved, and read for ~0.4 s through CIM as node actually spawns it —
     409 ms median of five, 850 ms for the first call in a cold process,
     against the ~60 ms `tasklist` this command already pays per record),
     and the
     kernel's own boot event in the System log (Kernel-General, id 12 — the
     true boot second exactly, but the event log is the slower read). The
     first is the authority this decision names on Windows. `wmic` is not an
     option: it is absent from Windows 11 26200, the machine measured.

     **The rule.** On the `epoch` path only, **a mismatch is a reason to ask,
     never a reason to delete.** A record whose epoch does not match may not
     be pruned, may not release a lock, and may not be treated as absent
     until an authority has been asked and has answered. What is compared is
     not the epoch: a claim records the authoritative boot value beside the
     epoch (one spawn per heavy job, against a job that runs for minutes),
     and the mismatch path compares those two authoritative values for exact
     equality. Comparing the drifted epoch against the authority would
     re-create the same deletion for any record written after a first
     suspend — which is what a record's epoch is, once the machine has slept
     once. This is the write-side of the "carry it in the record" option
     together with the read-side ask, and the epoch stays exactly what it is:
     a cheap first answer that is allowed to be wrong in the safe direction.

     **When no authority answers** — the read fails, times out, PowerShell is
     absent, the platform has none — the record is **kept and counted as a
     holder**: the machine is protected from a second heavy job, which is
     what this ADR is for, and nothing is destroyed. The bound on that is the
     24-hour cap, which this amendment extends from Windows to any
     unconfirmable record on any platform, and the recovery is `waypost
     capacity --release <id> --force`, which the refusal message must now
     name, since the only other way out is waiting a day.

     **Cost, so that "cheap" stays true.** The authority is asked last, after
     the free checks (signal-0, the image name, the 24-hour cap) have had
     their chance to settle a record for nothing; asked at most once per
     command invocation and memoised across every record and every `--wait`
     retry; with argv and no shell, and a hard two-second timeout, whose
     expiry means unconfirmable rather than gone — the same discipline the
     other probes in `scripts/capacity.mjs` already have. And it is read
     BEFORE the lock is taken, never inside it: a claim's own read sitting in
     the critical section serialised five parallel claims so slowly that the
     first job finished before the last was admitted, and two ran at once
     — measured, by the stress test, the day this was built. The lock path
     (`lockOwnerGone()`) therefore uses that same memoised answer rather than
     its own, which also keeps its two-second retry budget intact; and
     breaking a live claimant's lock is worse than keeping a stale record,
     since it puts two processes in the critical section.

     **What this does not cover.** (macOS: closed by the fourth amendment,
     2026-12-24, below.) macOS: `bootIdentity()` never returns
     `epoch` there, and `kern.boottime` cannot be its own second opinion —
     libuv computes `os.uptime()` on darwin as `time(NULL) −
     kern.boottime.tv_sec`, so the cheap answer and the "authority" are one
     number by construction. A clock correction on wake moves both, and this
     amendment does not help. `sysctl -n kern.bootsessionuuid` is the
     candidate — an identifier with no relation to the clock — and it must be
     measured across a real sleep on the host before it is written down as
     the answer. Linux is unaffected while `/proc/sys/kernel/random/boot_id`
     is readable; where it is not (a masked `/proc`, a hardened container)
     the epoch path is reached with no authority behind it, and the rule
     degrades to "keep, never prune", bounded by the cap above.

     **Residual risk.** On a machine where no authority can be read, a record
     from a genuinely previous boot pins the machine's only slot until the
     24-hour cap or a human runs `--release --force` (narrowed by the second
     amendment below, to records uptime cannot settle). That is the direction
     this amendment deliberately chooses: a blocked machine announces itself
     and can be released, an overloaded one does not, and a deleted record
     cannot be got back.

     Decision 5's promise that tests inject the boot time extends to the
     authority probe: three hermetic cases — it confirms the same boot (keep),
     it confirms another boot (prune), it does not answer (keep) — and none
     of them spawns anything. `tests/slots.test.mjs`'s "capacity --release: a
     stale record (another boot) releases without --force" encodes the old
     rule on the epoch path and moves with it. The work is carried by WP-18's
     verification story, which measured all of this.

     **Amendment 2026-09-17, later the same day: uptime confirms another
     boot for free.** The first amendment was checked by a real Windows
     restart, and it held where it was built to hold and failed where the
     timeout it specifies meets a machine still finishing its boot. Staged: a
     running holder, and two previous-boot records naming pid 4 (the System
     process, alive on every boot, so only the boot identity can decide about
     them), one with the authority recorded and one without. Measured:

     - the authority does change across a restart (+15 880 s) — the rule has
       a real signal;
     - a clean Windows restart does **not** release a running holder, unlike
       a clean Linux shutdown, so on Windows every restart with a heavy job
       running leaves a record. That record was pruned correctly and for
       free: its pid was dead;
     - the record whose process exists again, carrying the authority, was
       judged a holder by `waypost capacity` for the first minutes after
       boot, because the authority read was taking 4–9 s (one call 74 s)
       against the two-second timeout, and every expiry means
       "unconfirmable", which keeps the record. Minutes later the same read
       fit, and `--release` took it without `--force`;
     - the record without the authority field was the designed phantom, and
       `--release --force` cleared it.

     The window right after a restart is exactly when previous-boot records
     exist, and exactly when the authority is slowest. So a free signal is
     added in front of it: **a record carries the `os.uptime()` it was claimed
     at, and `uptime_now` below that (less a five-second margin) confirms
     another boot.** Uptime never decreases within one boot — measured across
     both of the day's host suspends, where it paused and resumed (3456.8 →
     3549.4, 11274.9 → 11420.1), and across the restart, where it went from
     about 13 530 s to 2 034 s. It needs no spawn, no timeout, and no suspend
     moves it. Every record in that restart would have been settled at once.

     It is used in one direction only. `uptime_now` at or above the claim's
     proves nothing — a new boot can have been up longer than the record's own
     claim was — so it never says "same boot" and never keeps a record by
     itself; it only confirms the direction that is allowed to prune, and when
     it cannot, the authority is asked as before. The order on the epoch path
     is therefore: the free process checks, the epoch, uptime, and only then
     the authority. The margin exists because this is the destructive
     direction: two readings of the same monotonic clock in two processes
     must never be allowed to disagree by rounding into a deletion.
     `lockOwnerGone()` follows the same order.

     What still reaches the authority, and so can still be unconfirmable in a
     slow post-boot window: a record claimed in the very first minutes of its
     own boot, and any record written before either field existed. The
     residual risk above narrows to those, and its recovery is unchanged.
     macOS is still not covered; its drifting `kern.boottime` would be served
     by the same rule, and it has to be measured there before it is written
     down as covering it (done: the fourth amendment).

     **Amendment 2026-09-17, third: the authority is read after the claim, and
     only as long as it is cheap.** The first amendment had a claim record the
     authoritative value before writing its record, which put a subprocess on
     the path of every claim — including the ones that are refused. The suite
     priced it: a refusal took 2486 ms against the 2000 ms this decision's own
     "exits at once" is pinned at; the field came back `null` anyway under the
     load a heavy claim happens in; and the extra seconds moved the timings
     enough that a claim slipped past a live lock owner in a mutual-exclusion
     test. A ten-second budget, tried next, stretched a five-way stress test
     from 3 s to 52 s.

     So: a claim writes `uptime` (free) and `authority: null`, releases the
     lock, and only then reads the authority and patches its own record —
     atomically, because a reader that finds a half-written record skips it,
     and a skipped record is an unheld slot. That read gets **one second,
     best-effort**: worth having when it is cheap (~0.4 s on a quiet machine),
     worth nothing if a heavy job waits for it. A report (`capacity`,
     `--release`) keeps the two-second budget, where a no-answer is safe
     because unconfirmable keeps the record.

     The lock records `uptime` and asks nothing at all. Nothing inside the
     critical section may spawn, so an owner uptime cannot settle is kept, and
     the lock's own five-minute mtime cap is what bounds that — breaking a
     live claimant's lock puts two processes in the critical section, which is
     the worst thing either half can get wrong.

     What the record is guaranteed to carry is therefore `uptime`, and the
     authority is the extra that settles the one case uptime cannot: a restart
     whose new boot has been up longer than the record's own claim was. Where
     that extra is missing, such a record is kept, reported, and released by
     `--release --force` — the residual risk, unchanged in kind and narrower
     in reach than it was this morning.

     **Amendment 2026-12-24, fourth: on macOS the boot session id decides, and
     a boot time alone deletes nothing.** The first amendment left macOS open:
     `kern.boottime` moves with the clock, and `kern.bootsessionuuid` had to be
     measured before it was relied on. Both were, on the owner's Mac (macOS
     27.2.1, booted 2026-11-10):

     - `kern.boottime` read four values within that one boot, …586, …587, …588
       and …589, by the process start times beside them in the run budget's
       ledger: it moved between 21 and 22 November, 6 and 8 December, and 8
       and 13 December, and once in the boot before. What moved it was not
       seen; the kernel's source changes it when the clock is set, not when it
       is slewed, and the sleeps of 13–24 December left it alone. Compared for
       exact equality, each move made every live record "another boot".
       Replayed on a live holder with the recorded second changed by one,
       `capacity` answered "can start 1 heavy job", a second job started, and
       the holder's record was deleted while its job ran.
     - `kern.bootsessionuuid` is one per boot. macOS's own time records
       (`/var/db/diagnostics/timesync`) name 21 boots since 3 September, each
       with an id of its own, the last one what `sysctl` prints now. Within
       this boot it is the same in the system log from 18 December and in all
       182 diagnostic reports from 19 to 24 December; `pmset -g log` lists 128
       sleeps in those days, 81 of a minute or more.

     So a macOS record's `boot` keeps the kind and value of `kern.boottime` and
     gains `boot.session`, that id, both from one `sysctl` call. Two records
     that both carry the id are compared by it alone. Where one does not, only
     a time is known, and it is treated as the epoch is: the same two-minute
     tolerance, and beyond it a reason to ask, not to delete — `uptime`
     confirms another boot, and otherwise the record is kept while its process
     lives, up to the 24-hour cap. That covers a record from an older Waypost
     and a `sysctl` call that failed.

     A sandbox can hide both names, and Codex's on macOS does. `os.uptime()`
     reads the same value and throws there, and the error emptied the holder
     list: inside, `capacity` answered "can start 1 heavy job" beside a live
     holder. An uptime that cannot be read is now NaN, which is equal to, above
     and below nothing, so the record is kept and the slot reads as held.

     The same rule decides the machine lock and the holders in the run budget,
     where a moved boot time freed a live process's reservation. A budget
     holder records no uptime and has no 24-hour cap, so where the boot cannot
     be told it is kept for as long as any process has its pid: the budget then
     counts too much, never too little.

     What stays open. The slot table is the machine's, not a checkout's: until
     every copy of Waypost on the Mac has this, an older one still deletes a
     live record after a move, and 0.17.0 deletes one claimed in a sandbox at
     once. Between two boots less than two minutes apart, a
     record without the id is told apart by its process and start time only.

     `waypost capacity --release <id>` is the recovery path. It runs the
     same liveness check first and refuses a record that still looks alive,
     unless `--force` is given. It prints what it released.
   - **No waiting by default.** When `can_start` is zero, it exits at once
     with a distinct code, the reason (load, memory, who holds the slots) and
     the command to retry. `--wait <duration>` waits instead, repeating the
     reason at intervals, and exits with the same code at the deadline. It
     never starts anyway. Harness tool calls time out (Claude Code's shell
     tool after about two minutes by default), so an agent must never be
     left blocking on a slot it cannot get.
   - **Running.** The argv runs without a shell, with stdio inherited.
     Waypost lowers its own priority first (nice +10 on POSIX, below-normal
     on Windows), so the command and everything it starts inherit it. It
     passes interrupts and termination on, releases the slot on exit, and
     exits with the command's code.

     *Amended by [Memory for heavy work](memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md) (2026-11-05): on Linux only the job gets `oom_score_adj` 1000 (the wrapper writes its own value back after the spawn); under a reachable systemd user manager the job runs in a scope of its own (`systemd-run --user --scope`); a command not on `PATH` still exits 127; the record names the job's pid and stays live while the job runs.*

     *Amended by [A heavy job that stops using CPU is killed](a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told.md) (2026-11-24): a job that stops using CPU is killed after `--stall` (5 min by default); the wrapper then releases the slot after a bounded wait for the process set to disappear, and exits 124 instead of the command's code.*
   - **One table per machine.** The table lives per host in the machine
     state directory, and every session in any harness and any project,
     Waypost's own jobs included, shares it.
   - **What counts as heavy:** builds, full test suites, simulator or
     emulator boots, whole-disk scans, and any background agent that builds
     or tests.

   *Amended by [Cleanup to a machine-wide limit](cleanup-to-a-machine-wide-limit-set-by-the-owner-idle-artifacts-oldest-first.md) (2026-09-18): the slot record also holds the working directory and the git root it was claimed from, computed before the lock; the automatic cleanup at the end of a run reads them.*

   *Amended 2026-11-06 (owner; story [A heavy job started while waypost team peers run…](../epics/WP-18/stories/story-a-heavy-job-started-while-waypost-team-peers-run-sees-them-and-does-not-start-beside-them.md), WP-18): the slot lock has a second kind of holder. A `team` peer registers under it — reads the live jobs, refuses beside one, else writes its record into `peers.<hostSlug>/` beside the slot table — so a peer start and a claim never both pass. A peer waits up to 15 s for the lock and fails closed (`peer-registration-failed`); the claim keeps its immediate refusal. Peer records are slot-shaped and read by the same liveness rules, except that on win32 a peer's image name is unknown (signal-0 and the 24-hour cap decide); `capacity --release` reaches them.*

3. **The rule reaches every project.** The routing block that
   `waypost agents register` installs gains one line of about 45 characters:
   "Heavy work: `waypost run --heavy -- <cmd>`." It fits the existing budget
   test (ADR-0008: the block stays under 1400 characters, and it is 1333
   today) without raising it. That leaves about 20 characters, so any later
   addition to the block has to fit the same test.

   *Amended by [Memory for heavy work](memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md) (2026-11-05): the line became "Heavy work: `waypost run --heavy -- <cmd>`; no agents beside it." (block v3); the block has been rebudgeted since (v4, ADR-0008's test).*

   Everything else is on demand. The refusal message says why and how to
   retry. `waypost prompt heavy` gives the procedure:
   - check `waypost capacity` before launching parallel agents that build or
     test;
   - run long work in the harness's background mode;
   - when the machine is busy, report it or retry later, rather than starting
     the work without Waypost.

   Waypost's own `AGENTS.md` says the same, and a guard on this ADR keeps it
   there.

   Waypost has no hooks, so the line and the commands are the mechanism.
   Heavy work started outside `waypost run` still shows in the real load, so
   the next job waits for it.
4. **Waypost's own heavy work obeys the same limit.**
   - Its test suite sizes `--test-concurrency` from `waypost capacity` and
     holds a slot.
   - The machine audit in `waypost setup`, and `waypost size --global`, hold
     a slot too.
   - On a machine that cannot take it, `npm test` says why and stops, and
     `WAYPOST_HEAVY_WAIT=<duration> npm test` waits instead. Because a job's
     memory share scales with the machine (Decision 1 (c)), a small CI
     container is not refused forever.
5. **Verified, not assumed.**
   - Tests inject the platform, the probes' output, cgroup files, the
     process table and the boot time.
   - A stress test starts several claims at once against a cap of one, each
     with a trivial command, in a temporary state directory, and asserts that
     exactly one holds the slot.
   - The owner's Linux and Windows virtual machines check the per-OS probes
     and a slot shared by two sessions.

## Rationale

1. The owner's rule, taken literally: real free resources, on every machine,
   for every user.
2. Only a machine-wide slot coordinates sessions and harnesses that know
   nothing of each other. A rule each agent had to remember did not prevent
   the freeze.
3. Real measures instead of constants. The same defaults fit a 4-core laptop,
   a 32-core workstation and a 2-CPU container, and a machine busy with
   anything else waits.
4. Each OS's own memory measure avoids the trap measured on the owner's Mac:
   0.18 GB "free" against 81 % of 16 GB available.

   *Amended by [Memory for heavy work](memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md) (2026-11-05): the 81 % itself was optimistic — see the amendment in Context.*
5. A lock around the check, and liveness by start and boot time, make the cap
   hold in exactly the moment it exists for: several sessions starting at
   once, right after a restart.
6. Failing fast with the reason, instead of blocking or starting anyway,
   leaves an agent able to report to its user within its tool's timeout.

## Alternatives Considered

### Alternative A: a rule only

**Cons**:
- It holds only as long as every agent in every harness remembers it. The
  freeze happened with such a rule in place.

**Rejected because**: the owner chose the command and the slot.

### Alternative B: strictly one heavy job per machine

**Pros**:
- The simplest limit.

**Cons**:
- A large machine idles, and a small machine that is already loaded is still
  allowed one.

**Rejected because**: the owner chose sizing to the machine's real resources.

### Alternative C: hooks that intercept heavy commands

**Rejected because**: ADR-0001.

### Alternative D: `os.freemem()` on every OS

**Rejected because**: on macOS it reports a small fraction of the memory
actually available (measured: 0.18 GB against 81 % of 16 GB). In a container,
the host's figure ignores the limit.

### Alternative E: per-project leases (ADR-0007) for heavy work

**Rejected because**: a lease belongs to one vault, and the machine is shared
by every project.

### Alternative F: a queue daemon

**Rejected because**: no dependencies and no long-running process; a lock
directory, files and pids are enough.

### Alternative G: waiting by default

**Rejected because**: harness tool calls time out long before a useful wait
ends. The agent would read a timeout as a failure and run the work outside the
slot.

### Alternative H: liveness by signal 0 alone

**Rejected because**: after a restart, process ids are reused at once. A
stale record would hold the only slot of a small machine indefinitely.

## Consequences

**Positive**:
- On one machine, heavy work from any session, harness or project queues
  behind one limit.
- A loaded machine refuses new heavy work at once, and says why.
- Nothing is tuned to one machine, and containers see their own limits.

**Negative / trade-offs**:
- Only work launched through `waypost run --heavy` holds a slot. Other heavy
  work is seen only through its load, once the load average catches up.
- The per-OS probes need upkeep and verification on each OS: a sysctl with a
  `vm_stat` fallback on macOS, `/proc` and cgroup files on Linux, a CPU
  sample on Windows. `kern.memorystatus_level` is undocumented, which is why
  the fallback exists.

  *Amended by [Memory for heavy work](memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md) (2026-11-05): `vm_stat` is now the first probe on macOS and `kern.memorystatus_level` the fallback.*
- WSL and native Windows on one computer keep two slot tables: WSL is a Linux
  virtual machine with its own state directory. Each side sees the other only
  as load. This is a known limitation, not in scope.
- At lowered priority a heavy job runs slower on a busy machine. That is the
  point.
- It needs the machine state directory of the disk-hygiene ADR. Resolving it
  lands with this work, in `scripts/lib.mjs`, and the paused discovery story
  reuses it.

**What changes in code / process**:
- New: `scripts/capacity.mjs`, which measures and computes but never writes,
  and `tests/capacity.test.mjs`.
- Changed:
  - `bin/waypost`: `capacity`, `run --heavy`, the lock and the slot files;
  - the routing block, and a new `prompts/heavy.md`;
  - `AGENTS.md`;
  - Waypost's test runner;
  - docs;
  - `CHANGELOG.md`.

## Owner's decisions

On 2026-09-15 the owner answered the open questions and approved this ADR:

1. One heavy job's share is a quarter of the cores (at least one) and the
   smaller of 2 GB and a quarter of the memory. There is one slot per four
   cores, at least one.

   *Amended by [Memory for heavy work](memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md) (2026-11-05): the memory share is the smaller of 2 GB and half the memory (owner, 2026-09-27).*
2. Heavy work runs at lowered priority: nice +10 on POSIX, below-normal on
   Windows.
3. The safety bounds stand as written:
   - a lock is broken only when its owner is dead, or after five minutes;
   - on Windows, a slot older than 24 hours is released;
   - `--release` refuses a live-looking record unless `--force` is given.

Accepted with the rule story (2026-09-15), once the guard on `AGENTS.md`
passed.

## Review history

- A fresh-context critic pass (2026-09-14) returned "revise", with three
  blockers:
  - the claim was a check followed by a write, so two jobs started in one
    second could both pass the cap;
  - liveness by signal 0 alone would mistake a pid reused after a restart for
    the holder;
  - a ten-minute default wait collided with harness tool timeouts.

  It also raised three should-fix items (cgroup limits, an undocumented
  sysctl without a fallback, WSL) and one nit (when the priority is lowered).
  Decisions 1, 2, 3 and 5 answer them, and WSL is recorded as a limitation.
- A second fresh-context pass (2026-09-14) returned "accept with changes". It
  found the first pass's blockers closed, and raised two new blockers:
  - the routing-block text would have overflowed ADR-0008's budget of 1400
    characters (1333 today, plus about 300);
  - `--release` could defeat the throttle.

  It also raised four should-fix items: boot time across sleep, fencing the
  stale lock, the Windows pid check, and the test suite on a small machine.
  Decisions 1–4 answer them, and the owner settled the safety bounds (Owner's
  decisions, item 3).
- A third check of those answers (2026-09-15) found all six closed and no
  blockers. Its three nits (the block's remaining headroom, a fallback when
  `tasklist` fails, an unquantified tolerance) are answered in Decisions 2
  and 3.

- A fresh-context critic pass on the fourth amendment (2026-12-24) returned
  "accept after edits": without the id on both sides a clock move past two
  minutes still deleted a live record; Codex's sandbox hid the holders; older
  copies, the evidence for a new id per boot and the runbook were missing. All
  taken, the first two in code. The owner approved the
  amendment on 2026-12-24.

## References

- ADR-0001, ADR-0004, ADR-0007, ADR-0008, ADR-0010; the disk-hygiene ADR (the
  machine state directory); `scripts/presence.mjs` (start-time liveness).
- The owner's directive, 2026-09-14.
- The owner's personal rule "Тяжёлые процессы — строго по одному" in the
  global instructions, which this generalizes.

---

*Last updated: 2026-12-24*
