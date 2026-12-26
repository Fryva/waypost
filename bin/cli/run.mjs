// Waypost CLI: run.
import { askYesNo, ensureMachineStateDir, stateWriteHint } from "../../scripts/lib.mjs";
import { autoCleanup } from "./auto-clean.mjs";
import { INHERITED_HARNESS, INHERITED_PROC, INHERITED_SESSION_ID, ROOT, SCRIPT_URL, fail, flag, opt, projectRoot, splitAtTerminator } from "./core.mjs";
import { appendCleanLog } from "./remove.mjs";
import { EX_TEMPFAIL, REASON_PRINT_MS, WAIT_POLL_MS, claimSlot, delay, recordAuthority, recordJob, shellQuote, signalNumber, slotWhere, slotsDir } from "./slots.mjs";
import { DEFAULT_STALL_MS, SAMPLE_MS, Watch, diagnostics, killJob, redact, sample, scopeOf, treeLines } from "../../scripts/watchdog.mjs";
import { readStallSetting, writeStallRecord } from "../../scripts/stall-record.mjs";
import { settleSessionProject } from "../../scripts/session-project.mjs";
import { badDuration, parseDuration } from "../../scripts/lib-duration.mjs";
import { spawn, spawnSync } from "node:child_process";
import { accessSync, constants as fsConstants, readFileSync, statSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { constants as osConstants, platform as osPlatform, setPriority } from "node:os";
import { join } from "node:path";

// Lowers waypost's own priority first, so the command and everything it
// starts inherits it — Node maps PRIORITY_BELOW_NORMAL to nice +10 on POSIX,
// below-normal on Windows. No shell, except a .cmd/.bat target on Windows,
// which only cmd.exe can start (the argv is the caller's own command, not
// data from a registry).
// `claim` (not just its own release()) and `where` (the amended machine-
// wide-limit ADR): the automatic cleanup runs AFTER the wrapped command
// exits but BEFORE the slot is released, under the same claim — and needs
// both. Nothing on this whole path may call fail() or readConfig() (both
// call process.exit): a bug in the cleanup must never take the wrapped
// command's own already-decided exit status down with it.
// A probe, not a guess from XDG_RUNTIME_DIR: systemd-run fails the same way
// (exit 1) for an unreachable manager and for a command that exits 1, so the
// choice is made before the job starts.
function ownScopeAvailable(env) {
  const r = spawnSync("systemd-run", ["--user", "--scope", "--quiet", "--collect", "--", "true"], { stdio: "ignore", timeout: 5000, env });
  return r.status === 0;
}

// Wrapped in a scope, a command that is not there makes systemd-run exit 1,
// indistinguishable from a build that failed; left unwrapped, the spawn below
// fails with ENOENT and the run exits 127 as it always has.
function onPath(cmd, env) {
  const isExec = (p) => { try { accessSync(p, fsConstants.X_OK); return statSync(p).isFile(); } catch { return false; } };
  if (cmd.includes("/")) return isExec(cmd);
  return (env.PATH || "").split(":").some((dir) => dir && isExec(join(dir, cmd)));
}

// The watchdog loop (ADR "A heavy job that stops using CPU is killed…"). One
// sample per interval, asynchronous, never reading the job's stdio. Resolves
// with { cause, survivors } once it has killed the job, or null when stopped.
async function watchJob(child, claim, opts, mods, state) {
  const host = mods.presence.hostSlug();
  const command = redact(opts.command || "");
  const sampleMs = Math.min(SAMPLE_MS, Math.max(1000, Math.floor(opts.stallMs / 3)));
  const w = new Watch({ stallMs: opts.stallMs, sampleMs });
  const t0 = performance.now();
  const watching = opts.stallMs != null && osPlatform() !== "win32";
  let scope = null, procs = [], failures = 0, everOk = false, said = false, record = null, lastRec = null;
  if (opts.stallMs != null && !watching) process.stderr.write("waypost run --heavy: not watched for stalls on this platform (no process table); --max-time still applies\n");
  const note = (cause, extra = []) => {
    const lines = [`waypost run --heavy: job ${cause === "overrun" ? "OVERRAN --max-time" : `STALLED — no CPU, output or new process for ${Math.round(opts.stallMs / 1000)} s`}${opts.onStall === "kill" ? "; killed (exit 124)" : "; left running (--on-stall report)"}`,
      `  command: ${command}`, ...(procs.length ? ["  idle processes:", ...treeLines(procs, 5).map((l) => `    ${l}`)] : []), ...extra,
      cause === "overrun" ? "  rule: report the overrun to the owner; it is not a hang to fix."
        : "  rule: do not rerun the same command outside waypost; find why it hangs (full diagnostics: record below).",
      ...(record ? [`  record: ${record}`] : [])];
    return lines.slice(0, 20).join("\n") + "\n";
  };
  for (;;) {
    await new Promise((r) => setTimeout(r, sampleMs).unref());
    if (state.stopped) return null;
    let cause = null;
    if (opts.maxMs != null && performance.now() - t0 >= opts.maxMs) cause = "overrun";
    if (watching && !cause) {
      if (!scope && osPlatform() === "linux" && state.scoped) scope = await scopeOf(child.pid);
      const s = await sample(child.pid, scope);
      if (s.ok) { everOk = true; failures = 0; procs = s.procs; } else failures++;
      if (!everOk && failures >= 3 && !said) { said = true; process.stderr.write("waypost run --heavy: not watched for stalls (no usable process table); --max-time still applies\n"); }
      const v = w.feed(everOk || s.ok ? s : { ok: false }, performance.now());
      if (state.reported && s.ok && v.recent && !v.idle) { try { writeStallRecord(host, claim.id, { ...lastRec, resumed: true, resumed_at: new Date().toISOString() }); } catch {} state.reported = false; record = null; }
      if (v.idle && !state.reported) cause = "stalled";
    }
    if (!cause) continue;
    if (cause === "overrun" && watching) { const s = await sample(child.pid, scope); if (s.ok) procs = s.procs; }
    if (state.stopped) return null;
    const id = claim.id;
    const rec = { cause, command, stall_ms: opts.stallMs, on_stall: opts.onStall, session: process.env.WAYPOST_SESSION_ID || null, harness: process.env.WAYPOST_HARNESS || null, host, switches: opts.switches || null, tree: treeLines(procs, 30) };
    try {
      record = writeStallRecord(host, id, rec);
      writeFileSync(record.replace(/\.json$/, ".txt"), `${command}\n\n${await diagnostics(procs)}`, { mode: 0o600 });
    } catch (e) { process.stderr.write(`waypost run --heavy: stall record not written: ${e.message}\n`); }
    if (state.stopped) return null;
    if (opts.onStall === "report" && cause === "stalled") { state.reported = true; lastRec = rec; process.stderr.write(note(cause)); w.rebase(); continue; }
    state.killing = true;
    const set = procs.map((p) => ({ pid: p.pid, key: p.key }));
    const { survivors } = await killJob(child.pid, set, scope);
    try { writeStallRecord(host, id, { ...rec, survivors }); } catch {}
    return { cause, survivors, block: note(cause, survivors.length ? [`  survivors (not gone after SIGKILL): ${survivors.map((x) => `${x.pid} state ${x.state}`).join(", ")}`] : []) };
  }
}

async function runHeavy(argv, claim, where, mods, opts = { stallMs: null, maxMs: null, onStall: "kill" }) {
  try { setPriority(osConstants.priority.PRIORITY_BELOW_NORMAL); }
  catch { /* best-effort: a restricted sandbox must not block the run */ }
  // Linux: if memory runs out anyway, the kernel's OOM killer takes this job
  // first, not the harness beside it (ADR "Memory for heavy work: half the
  // memory up to 2 GB, …"; the job's own scope below keeps systemd from
  // taking the harness down with it). Raised only for the spawn: the child
  // inherits it at fork, and the wrapper goes straight back to its own value,
  // because the wrapper stays in the harness's unit — were it the victim,
  // systemd would stop that unit, the 2026-09-27 incident again. Going back
  // needs no privilege: an unprivileged write may lower the value down to the
  // last one a privileged process set, and that is at most what we read.
  let ownAdj = null;
  if (process.platform === "linux") {
    try {
      const before = Number(readFileSync("/proc/self/oom_score_adj", "utf8"));
      if (before < 1000) { writeFileSync("/proc/self/oom_score_adj", "1000"); ownAdj = before; }
    } catch { /* best-effort, like the priority above */ }
  }
  const restoreAdj = () => {
    if (ownAdj == null) return;
    try { writeFileSync("/proc/self/oom_score_adj", String(ownAdj)); } catch { /* best-effort */ }
    ownAdj = null;
  };

  // The command is arbitrary and may itself invoke `waypost` (this project's
  // own test suite does, extensively): it must see the environment it was
  // actually given, not this wrapper's own session/harness identity — pinned
  // onto process.env above by main(), for ITS OWN heartbeat/commit labelling
  // — when that identity was only invented (detected), not passed in. Left
  // leaking through, a nested `waypost` call would skip its OWN derivation
  // (main() only pins when unset) and inherit this wrapper's, which is how a
  // `waypost run --heavy -- node --test …` run once produced a session id
  // collision in an unrelated test.
  // The harness process (WAYPOST_PROC) is always derived, never passed in by a
  // caller, so a nested `waypost` must find its own the same way.
  const childEnv = { ...process.env };
  if (INHERITED_SESSION_ID === undefined) delete childEnv.WAYPOST_SESSION_ID;
  if (INHERITED_HARNESS === undefined) delete childEnv.WAYPOST_HARNESS;
  if (INHERITED_PROC === undefined) delete childEnv.WAYPOST_PROC;
  // The job learns its own slot, so what it starts (a team, a nested brief)
  // does not take the job it runs inside for one beside it (liveHeavyJobs).
  childEnv.WAYPOST_HEAVY_SLOT = [childEnv.WAYPOST_HEAVY_SLOT, claim.id].filter(Boolean).join(",");

  let scoped = false;
  let [cmd, ...cmdArgs] = argv;
  const useShell = process.platform === "win32" && /\.(cmd|bat)$/i.test(cmd);
  // Linux under a systemd user manager: the job gets a scope of its own. The
  // OOM killer's victim is only half of it — systemd then stops the whole
  // unit the victim sat in (DefaultOOMPolicy=stop), and that unit is the
  // harness's own app scope when the job runs in it: the 2026-09-27 VM
  // incident, reproduced 2026-10-13. `--scope` execs the command in place, so
  // its pid, signals, environment and exit status stay this child's. Without
  // a reachable user manager the command runs as before.
  if (process.platform === "linux" && onPath(cmd, childEnv) && ownScopeAvailable(childEnv)) {
    cmdArgs = ["--user", "--scope", "--quiet", "--collect", "--", cmd, ...cmdArgs];
    cmd = "systemd-run";
    scoped = true;
  }

  // A signal THIS wrapper itself caught — set the moment it arrives, so a
  // tool that traps Ctrl-C and exits 130 on its own terms (never actually
  // killed BY the signal, so `signal` below stays null) is treated exactly
  // the same as one the signal killed outright: either way, cleanup must
  // never run against a command that did not finish on its own.
  let interrupted = null;
  let child = null;
  const onSigint = () => { interrupted = "SIGINT"; if (child) { try { child.kill("SIGINT"); } catch {} } };
  const onSigterm = () => { interrupted = "SIGTERM"; if (child) { try { child.kill("SIGTERM"); } catch {} } };
  process.on("SIGINT", onSigint);
  process.on("SIGTERM", onSigterm);

  let spawnFailed = false;
  let killed = null;
  let code = null;
  let signal = null;
  try {
    child = spawn(cmd, cmdArgs, { stdio: "inherit", shell: useShell, env: childEnv });
    restoreAdj();
    if (child.pid) recordJob(claim.file, child.pid, mods.presence);
    const state = { stopped: false, reported: false, scoped };
    const exited = new Promise((res) => {
      child.on("exit", (c, s) => { if (!state.killing) state.stopped = true; res([c, s]); });
      child.on("error", (e) => {
        spawnFailed = true;
        process.stderr.write(`waypost run --heavy: ${e.message}\n`);
        res([127, null]);
      });
    });
    const watched = child.pid && (opts.stallMs != null || opts.maxMs != null)
      ? watchJob(child, claim, opts, mods, state).catch((e) => { process.stderr.write(`waypost run --heavy: watchdog failed: ${e.message}\n`); return null; }) : null;
    const first = await Promise.race([exited, ...(watched ? [watched.then((k) => (k ? { killed: k } : new Promise(() => {})))] : [])]);
    // The job's own exit can arrive while the watchdog is still killing it:
    // that run is a kill, so wait for the sequence to finish.
    const k = first && first.killed ? first.killed : state.killing && watched ? await watched : null;
    state.stopped = true;
    if (k) { killed = k; code = 124; }
    else [code, signal] = first;
  } catch (e) {
    restoreAdj();
    spawnFailed = true;
    process.stderr.write(`waypost run --heavy: ${e.message}\n`);
    code = 127;
  }

  // Default handling again: a signal that arrives DURING the cleanup below
  // ends this process at once (the ADR: "A signal that arrives during the
  // cleanup ends the process at once, with 128+n") — renaming an item
  // before it is ever actually deleted is what keeps that safe.
  process.removeListener("SIGINT", onSigint);
  process.removeListener("SIGTERM", onSigterm);

  const status = killed ? (interrupted === "SIGINT" ? 130 : 124) : signal ? 128 + signalNumber(signal) : (code == null ? 1 : code);
  process.exitCode = status;

  try {
    await autoCleanup({
      claim, where, ended: { status, signal, interrupted: interrupted || (killed ? "stall" : null), spawnFailed },
      capacity: mods.capacity, presence: mods.presence,
    });
  } catch (e) {
    process.stderr.write(`waypost: automatic cleanup failed: ${e.message}\n`);
  } finally {
    claim.release();
  }
  process.exitCode = status;
  // A killed job may leave a survivor that would keep Node alive.
  if (killed) { if (killed.block) process.stderr.write(killed.block); process.exit(status); }
}

// waypost run --heavy [--wait <dur>] [--beside-agents] -- <argv…>. No wait: refuse at once,
// with the reason and the exact retry command, exit EX_TEMPFAIL. --wait
// retries every 5 seconds until the deadline, repeating the reason every 30.
// How long a disk refusal waits for the deleter of what its own cleanup renamed.
const DELETER_GRACE_MS = 30000;

// A refused span comes with a whole command that works: an agent that sent the
// run to the background reads the refusal late, and must not guess again.
function spanRefusal(argv, name, spec, example, least) {
  return `${name} ${badDuration(spec, least)}; nothing was started\n  for example: waypost run --heavy ${name} ${example} -- ${argv.map(shellQuote).join(" ")}`;
}

// --stall <dur>|off, --on-stall kill|report, --max-time <dur>. The standing
// value is the owner's (`capacity --stall`); a switch that weakens the watchdog
// (off, report, a longer window) is the owner's too: refused under a harness
// and without a terminal, asked y/N in the owner's own terminal (Decision 9).
async function watchOptions(args, argv, presence) {
  const host = presence.hostSlug();
  const standing = readStallSetting(host);
  const base = standing && standing.off ? null : standing && standing.stall_ms ? standing.stall_ms : DEFAULT_STALL_MS;
  const out = { stallMs: base, maxMs: null, onStall: "kill", command: argv.map(shellQuote).join(" "), switches: null };
  const stallSpec = opt(args, "--stall"), onSpec = opt(args, "--on-stall"), maxSpec = opt(args, "--max-time");
  if (maxSpec != null) {
    out.maxMs = parseDuration(maxSpec);
    // Zero would kill every job at its first sample.
    if (out.maxMs == null || out.maxMs < 1000) return { refused: spanRefusal(argv, "--max-time", maxSpec, "1h", "at least 1s") };
  }
  const weakens = [];
  if (stallSpec != null) {
    if (stallSpec === "off") { out.stallMs = null; weakens.push("--stall off"); }
    else {
      const ms = parseDuration(stallSpec);
      if (ms == null || ms < 6000) return { refused: spanRefusal(argv, "--stall", stallSpec, "2m", "at least 6s") };
      if (base == null || ms > base) weakens.push(`--stall ${stallSpec}`);
      out.stallMs = ms;
    }
  }
  if (onSpec != null) {
    if (onSpec !== "kill" && onSpec !== "report") return { refused: `--on-stall expects kill or report, got "${onSpec}"` };
    if (onSpec === "report") weakens.push("--on-stall report");
    out.onStall = onSpec;
  }
  if (!weakens.length) return out;
  let gate = null, err = null;
  try {
    const agents = await import(SCRIPT_URL("agents"));
    gate = agents.gateCheck({ env: process.env, dirs: [join(ROOT, "harnesses"), join(projectRoot(), ".waypost", "harnesses")] });
  } catch (e) { err = e.message; }
  const what = weakens.join(" ");
  if (gate && gate.harness) return { refused: `${what}: a harness (${gate.harness}) is running — only the owner, in their own terminal, may weaken the stall watchdog` };
  if (err) return { refused: `${what}: could not confirm whether a harness is running — refused (${err})` };
  if (!process.stdin.isTTY) return { refused: `${what}: no interactive terminal — only the owner, in their own terminal, may weaken the stall watchdog` };
  const answer = await askYesNo(`Weaken the stall watchdog for this run (${what})? [y/N] `, { timeoutMs: 60000 });
  try { appendCleanLog(host, JSON.stringify({ v: 1, kind: "stall-switch", at: new Date().toISOString(), host, session: process.env.WAYPOST_SESSION_ID || null, switches: weakens, answer: Boolean(answer), gate: { harness: gate ? gate.harness : null, via: gate ? gate.via : null, tty: true } })); } catch { /* log is best-effort */ }
  if (!answer) return { refused: `${what}: not confirmed` };
  out.switches = { weakened: weakens, answered: true, gate: { harness: gate ? gate.harness : null, via: gate ? gate.via : null } };
  return out;
}

async function handleRun(args) {
  if (!flag(args, "--heavy")) fail('run: only "run --heavy -- <argv…>" is supported (see `waypost help`)');
  const { tail: argv } = splitAtTerminator(args);
  if (!argv.length) fail("run --heavy: usage: waypost run --heavy [--wait <dur>] [--beside-agents] -- <argv…>");

  let waitMs = null;
  const waitSpec = opt(args, "--wait");
  if (waitSpec != null) {
    waitMs = parseDuration(waitSpec);
    if (waitMs == null) fail(`run --heavy: ${spanRefusal(argv, "--wait", waitSpec, "30m")}`);
  }

  let capacity, presence;
  try {
    capacity = await import(SCRIPT_URL("capacity"));
    presence = await import(SCRIPT_URL("presence"));
  } catch (e) { fail(`run --heavy: ${e.message}`); }

  const watch = await watchOptions(args, argv, presence);
  if (watch.refused) { process.stderr.write(`waypost run --heavy: ${watch.refused}\n`); process.exitCode = 2; return; }

  const dir = slotsDir(presence);
  try { ensureMachineStateDir(dir); } catch (e) { fail(`run --heavy: ${stateWriteHint(dir, e)}`); }
  const besideAgents = flag(args, "--beside-agents");
  const retryCmd = `waypost run --heavy -- ${argv.map(shellQuote).join(" ")}`;
  const deadline = waitMs != null ? Date.now() + waitMs : null;
  let lastPrinted = 0;
  // Computed once, before the wait loop: the command's own working directory
  // never changes while this process waits, and nothing may spawn inside
  // claimSlot's own lock either way.
  const where = slotWhere(process.cwd());
  // Settled once as well: a command of this session in another project must not
  // change the disk a waiting job is measured against.
  const session = settleSessionProject(process.cwd());
  let cleanedForDisk = false;
  let deleterGraceUntil = 0;

  for (;;) {
    let claim;
    try { claim = await claimSlot(dir, argv, capacity, presence, where, { agents: true, beside: besideAgents, session }); }
    catch (e) {
      // Out of file descriptors, the machine's or this process's, passes on its
      // own: "not now", like a busy slot. Anything else still ends the command.
      if (e.code !== "ENFILE" && e.code !== "EMFILE") throw e;
      claim = { ok: false, reason: `out of file descriptors (${e.code}) — the slot could not be claimed right now` };
    }
    if (claim.ok) {
      recordAuthority(claim.file, capacity);
      await runHeavy(argv, claim, where, { capacity, presence }, watch);
      return;
    }
    // Refused for disk: run the automatic cleanup once, with no slot held,
    // then ask again (the disk-space ADR). Otherwise a full disk refuses every
    // job, and the cleanup that runs only after a job never runs at all. A
    // measured shortage only: "free space unknown" is not fixed by a sweep.
    // Only a shortage on the repository's own filesystem: its cleanup frees
    // nothing on another one (the disk-space ADR, amended 2026-11-15).
    const diskShort = /^disk: \d/.test(String(claim.reason || "")) && claim.disk_primary_short !== false;
    if (!cleanedForDisk && diskShort) {
      cleanedForDisk = true;
      process.stderr.write(`waypost run --heavy: ${claim.reason.replace(/ — .*$/, "")} — running the automatic cleanup first (up to 60 s)\n`);
      // autoCleanup pins WAYPOST_PROJECT_DIR for its own walk; the job this
      // process may still start must see the environment it was given.
      const savedProject = process.env.WAYPOST_PROJECT_DIR;
      let rec = null;
      try { rec = await autoCleanup({ claim: { id: null }, where, ended: { status: null }, capacity, presence }); }
      catch (e) { process.stderr.write(`waypost: automatic cleanup failed — ${e.message}\n`); }
      finally {
        if (savedProject === undefined) delete process.env.WAYPOST_PROJECT_DIR; else process.env.WAYPOST_PROJECT_DIR = savedProject;
      }
      // A rename frees nothing until the detached deleter has run.
      if (rec && Array.isArray(rec.renamed) && rec.renamed.length) deleterGraceUntil = Date.now() + DELETER_GRACE_MS;
      continue;
    }
    if (diskShort && Date.now() < deleterGraceUntil) {
      await delay(Math.min(WAIT_POLL_MS, deleterGraceUntil - Date.now()));
      continue;
    }

    const now = Date.now();
    if (deadline == null || now >= deadline) {
      process.stderr.write(`waypost run --heavy: refused — ${claim.reason}\n  retry: ${retryCmd}\n`);
      // A holder whose boot could not be confirmed is kept rather than pruned
      // (WP-18 amendment), so the way out of a phantom has to be said out
      // loud: the only other one is waiting for the 24-hour cap.
      if (/^slots:/.test(String(claim.reason || "")) || claim.code === "agents-live") {
        process.stderr.write("  who holds it: waypost capacity"
          + "     (a holder that is not really there: waypost capacity --release <id> --force)\n");
      }
      process.exitCode = EX_TEMPFAIL;
      return;
    }
    if (now - lastPrinted >= REASON_PRINT_MS) {
      process.stderr.write(`waypost run --heavy: waiting — ${claim.reason}\n`);
      lastPrinted = now;
    }
    await delay(Math.min(WAIT_POLL_MS, deadline - now));
  }
}

export { ownScopeAvailable, runHeavy, handleRun };
