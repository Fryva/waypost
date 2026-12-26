---
description: Run heavy work (builds, full test suites, simulator/emulator boots, whole-disk scans, background agents that build or test) through waypost's machine-wide slot instead of outside it, and check capacity before launching parallel heavy agents.
argument-hint: "[--wait 2h] -- <cmd…>"
---

You are about to run heavy work under waypost.

## What counts as heavy

Builds (`xcodebuild`, Gradle, `cargo build`, CMake/Ninja, …), full test-suite
runs, a simulator or emulator boot, a whole-disk scan (`waypost size
--global`), and any background agent that builds or tests. One machine has
one shared limit, across every session, harness and project running on it —
this is not scoped to the current project.

## Steps

1. **Check capacity first**, before starting more than one heavy thing, and
   always before launching several parallel agents that will build or test:

   ```bash
   waypost capacity
   ```

   It reports cores, load, available memory and how many more heavy jobs the
   machine can take right now — measured fresh on every call, never cached
   and never a constant tuned on one machine. `--json` gives every figure and
   who already holds a slot (`holders_live`).

2. **Run the actual work through the slot**, never directly:

   ```bash
   waypost run --heavy -- <cmd…>
   ```

   This claims one machine-wide slot, lowers priority (nice +10 on POSIX,
   below-normal on Windows) so the command and everything it starts inherits
   it, runs with stdio inherited, and releases the slot on exit — whatever
   the exit code.

   **A full test run goes to the end.** Where the runner stops at the first
   red suite, pass the flag that keeps it going —
   `cargo test --no-fail-fast`, `./gradlew test --continue` — so one failure
   does not hide the suites after it and cost another full run. The exit code
   still reports the failure.

   A job that stops using CPU, writing output and starting processes for 5
   minutes is killed (exit **124**), and a block on stderr names the command
   and what was idle. **On 124, read that block** (a command can return 124
   on its own; without the block it is the command's code). Do not rerun the
   same command outside waypost: find why it hangs (diagnostics path in the
   block, `waypost capacity` lists the last 24 h). `--max-time 1h` kills
   after a duration as "overrun": report that, it is not a hang. `--stall off`,
   `--on-stall report` and a longer `--stall` are the owner's call, refused
   to an agent. Do not poll a running job: use the harness's completion
   notice, or `waypost capacity` where it has none.

3. **Long work goes in the harness's background mode.** A heavy job can run
   well past a tool call's own timeout (Claude Code's shell tool, for
   example, times out after about two minutes by default). Start it in the
   background — a background shell/Bash call, a background agent, or
   whatever your harness offers — rather than blocking the turn on it.

4. **On refusal (exit 75), report it or retry — never run the work outside
   waypost to "save time".** stderr names which limit is binding (slots, cpu,
   memory or disk, or `agents live` — `waypost team` peers still running) and
   gives the exact retry command. A disk refusal names the filesystem. On
   the working directory's own, `run --heavy` has already run the automatic
   cleanup once (when the owner set a limit) and waited up to 30 s for its
   deleter; on another filesystem (`/`, home, a cache directory) it refuses at
   once. Either way, if it still refuses, report it: freeing more is the
   owner's call (`waypost clean`, or `waypost size --global` off the
   repository's disk). Launching from another directory to dodge a disk
   refusal is running outside waypost: report it. From a directory in no
   project, the disk of the project this session last worked in is read too. `--beside-agents` is the
   owner's call, not an agent's. Either:
   - report the reason to whoever is waiting on it and stop, or
   - retry later, or
   - pass `--wait 2h` (`90s`, `30m`, `1h30m`), before the `--`, to wait for a
     slot instead of failing at once (it still exits 75 at the deadline if none
     opened up).

   Falling back to running the command directly is exactly the pattern that
   froze the machine this rule exists to prevent.

5. **One heavy job per agent at a time.** Do not start a second heavy command
   while one you started is still running — even for a different project or
   a different repo. The slot is machine-wide: starting a second one anyway
   just makes both compete for the same real, finite resources.

6. **No background agents beside it — in either order.** `capacity`
   measures memory once, when the job starts. Agents already running keep
   growing, and an agent spawned afterwards (a critic, a reviewer, an
   explorer) is memory the job was never sized against. On a 3.8 GB VM a Rust
   test build beside background agents set off the OOM killer, which took
   the harness down too. Let the agents finish, then start the job — or the
   other way round — and check `waypost capacity` before launching several
   agents at all.

## Notes

- `waypost capacity --release <id> [--force]` is the recovery path for a slot
  that looks stuck; it refuses a still-live-looking holder unless `--force`
  is given, and always prints what it released.
- Heavy work started outside `waypost run --heavy` is still visible through
  the load it creates, so the next `waypost run --heavy` job waits for it —
  but it holds no slot of its own and is not judged by this rule the way a
  job actually run through it is. That is why every heavy command, including
  waypost's own (`npm test`, `waypost size --global`), goes through the slot.
