// waypost — tests for the machine-wide slot table (WP-18, Decision 2 of the
// heavy-work-sized-to-the-machine ADR): scripts/capacity.mjs's bootIdentity,
// slotLive, readHolders, and `waypost run --heavy` / `waypost capacity
// --release` in bin/waypost.
//
// Every child process in this file gets HOME, XDG_STATE_HOME and
// LOCALAPPDATA pointing at a temporary directory (so machineStateDir() never
// touches the real machine state directory) and an idle WAYPOST_CAPACITY_PROBE
// unless a test needs otherwise. The pure functions (bootIdentity, sameBoot,
// slotLive) take every OS probe as a parameter, so the win32 cases never
// spawn anything real.
//
//   node --test tests/slots.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, spawn } from "node:child_process";
import { dirname, join, basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { hostname, tmpdir } from "node:os";
import {
  mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, utimesSync, realpathSync,
} from "node:fs";

import {
  bootIdentity, sameBoot, slotLive, readHolders, measure,
  bootAuthority, authorityOnce, confirmBoot, uptimeSaysOtherBoot, UPTIME_MARGIN_S,
  blockingHolder,
} from "../scripts/capacity.mjs";
import { machineStateDir } from "../scripts/lib.mjs";
import { hostSlug, processTable, processGone, startTicks } from "../scripts/presence.mjs";
import { acquireLock, lockOwnerGone } from "../scripts/machine-lock.mjs";
import { claimSlot, parseDuration } from "../bin/cli/slots.mjs";
import { ambientEnv } from "./env.mjs";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const Waypost = join(REPO, "bin", "waypost");
const GB = 1024 ** 3;
const MY_HOST = hostname().split(".")[0];

// ─── helpers ────────────────────────────────────────────────────────────

function tmpHome() {
  return mkdtempSync(join(tmpdir(), "waypost-slots-"));
}

function heavyEnv(home, extra = {}) {
  return {
    ...ambientEnv(),
    HOME: home,
    USERPROFILE: home,
    XDG_STATE_HOME: home,
    LOCALAPPDATA: home,
    WAYPOST_NO_BEAT: "1",
    WAYPOST_CAPACITY_PROBE: JSON.stringify({ cores: 8, busy: 0, available: 8 * GB, total: 16 * GB }),
    ...extra,
  };
}

function slotsDirFor(home) {
  return join(
    machineStateDir({ platform: process.platform, home, env: { XDG_STATE_HOME: home, LOCALAPPDATA: home } }),
    `slots.${hostSlug()}`,
  );
}

// Run from the temp home, not the repository: from a linked worktree the CLI
// qualifies an environment WAYPOST_SESSION_ID with the worktree (ADR-0010),
// and what these tests assert must not depend on where the suite is checked out.
function runCli(args, env) {
  return spawnSync(process.execPath, [Waypost, ...args], { encoding: "utf8", env, cwd: env.HOME, timeout: 15000 });
}

// A record naming THIS test process — genuinely alive, on this boot, on this
// host — the cheapest way to manufacture a real "live holder" for the CLI
// tests below without spawning a second process.
function selfRecord(id, extra = {}) {
  const table = process.platform === "win32" ? null : processTable();
  const self = table ? table.get(process.pid) : null;
  return {
    id,
    host: MY_HOST,
    proc: { pid: process.pid, started: self ? self.started : null, ticks: startTicks(process.pid), comm: basename(process.execPath) },
    boot: bootIdentity(),
    session: "slots-test",
    harness: "test",
    command: "node -e test",
    started_at: new Date().toISOString(),
    ...extra,
  };
}

function writeRecord(dir, rec) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${rec.id}.json`), JSON.stringify(rec, null, 2) + "\n", "utf8");
}

const SAME_BOOT = { kind: "boot_id", value: "here" };
const OTHER_BOOT = { kind: "boot_id", value: "elsewhere" };
// On win32 the machine's own boot is always the epoch fallback, where another
// kind of identity proves nothing: a record from another boot needs this too.
const NEVER_REACHED = 1e12;

// ─── hostSlug (exported for the slot directory name) ──────────────────────

test("hostSlug: exported, a stable non-empty string", () => {
  assert.equal(typeof hostSlug(), "string");
  assert.ok(hostSlug().length > 0);
  assert.equal(hostSlug(), hostSlug());
});

// ─── bootIdentity ──────────────────────────────────────────────────────────

const SESSION_A = "DD25FF84-97BE-455B-AAB6-9228E3D6E649";
const SESSION_B = "0A1B2C3D-97BE-455B-AAB6-9228E3D6E649";

test("bootIdentity: linux reads /proc/sys/kernel/random/boot_id", () => {
  const id = bootIdentity({ platform: "linux", readFile: (p) => (p === "/proc/sys/kernel/random/boot_id" ? "abc-123\n" : null) });
  assert.deepEqual(id, { kind: "boot_id", value: "abc-123" });
});

test("bootIdentity: darwin reads the sec of kern.boottime", () => {
  const id = bootIdentity({
    platform: "darwin",
    run: (cmd) => (cmd === "sysctl" ? "{ sec = 1700000000, usec = 123456 } Mon Jan  1 00:00:00 2024\n" : null),
  });
  assert.deepEqual(id, { kind: "kern.boottime", value: 1700000000 });
});

test("bootIdentity: darwin reads the boot session id in the same call, and does without it", () => {
  const calls = [];
  const read = (id) => bootIdentity({
    platform: "darwin",
    run: (cmd, args) => { calls.push([cmd, ...args]); return `{ sec = 1700000000, usec = 123456 } Mon Jan  1 00:00:00 2024\n${id}`; },
  });
  assert.deepEqual(read(`${SESSION_A}\n`), { kind: "kern.boottime", value: 1700000000, session: SESSION_A });
  assert.deepEqual(read("\n"), { kind: "kern.boottime", value: 1700000000 });
  assert.deepEqual(calls[0], ["sysctl", "-n", "kern.boottime", "kern.bootsessionuuid"]);
  assert.equal(calls.length, 2, "one spawn per reading");
});

test("bootIdentity: an uptime that cannot be read gives an identity that matches nothing", () => {
  const os = { uptime() { throw new Error("uv_uptime returned EPERM (operation not permitted)"); } };
  const id = bootIdentity({ platform: "darwin", run: () => null, os });
  assert.deepEqual(id, { kind: "epoch", value: NaN });
  assert.equal(sameBoot(id, id), false);
});

test("bootIdentity: other platforms fall back to round(now - uptime), tolerance recorded by kind", () => {
  const os = { uptime: () => 500 };
  const id = bootIdentity({ platform: "win32", os, now: 1_000_000 * 1000 });
  assert.deepEqual(id, { kind: "epoch", value: 1_000_000 - 500 });
});

test("bootIdentity: linux falls back to epoch when boot_id is unreadable", () => {
  const id = bootIdentity({ platform: "linux", readFile: () => null, os: { uptime: () => 10 }, now: 100_000 });
  assert.equal(id.kind, "epoch");
});

test("bootIdentity: darwin falls back to epoch when sysctl fails", () => {
  const id = bootIdentity({ platform: "darwin", run: () => null, os: { uptime: () => 10 }, now: 100_000 });
  assert.equal(id.kind, "epoch");
});

test("sameBoot: exact match for a real identifier, a 120s tolerance for the epoch fallback", () => {
  assert.equal(sameBoot({ kind: "boot_id", value: "a" }, { kind: "boot_id", value: "a" }), true);
  assert.equal(sameBoot({ kind: "boot_id", value: "a" }, { kind: "boot_id", value: "b" }), false);
  assert.equal(sameBoot({ kind: "epoch", value: 100 }, { kind: "epoch", value: 220 }), true, "within 120s");
  assert.equal(sameBoot({ kind: "epoch", value: 100 }, { kind: "epoch", value: 221 }), false, "past 120s");
  assert.equal(sameBoot({ kind: "epoch", value: 1 }, { kind: "boot_id", value: "1" }), false, "different kinds never match");
  assert.equal(sameBoot(null, { kind: "epoch", value: 1 }), false);
});

// Within one boot of the owner's Mac kern.boottime read ...586, ...587, ...588
// and ...589; kern.bootsessionuuid did not change across 128 sleeps.
test("sameBoot: on macOS the boot session id decides, whatever the clock did to the boot time", () => {
  const mac = (value, session) => ({ kind: "kern.boottime", value, ...(session && { session }) });
  assert.equal(sameBoot(mac(100, SESSION_A), mac(101, SESSION_A)), true, "a clock correction");
  assert.equal(sameBoot(mac(100, SESSION_A), mac(90_000, SESSION_A)), true, "a large one");
  assert.equal(sameBoot(mac(100, SESSION_A), mac(100, SESSION_B)), false, "another boot, the clock set back to the same second");
  for (const [a, b] of [[mac(100), mac(220)], [mac(100, SESSION_A), mac(220)], [mac(100), mac(220, SESSION_A)]]) {
    assert.equal(sameBoot(a, b), true, "without an id on both sides: within 120s");
    assert.equal(sameBoot(a, { ...b, value: 221 }), false, "past 120s");
  }
});

// ─── slotLive: POSIX ───────────────────────────────────────────────────────

test("slotLive: a record from another boot is stale, even with a live process", () => {
  const table = new Map([[123, { pid: 123, ppid: 1, started: "S", comm: "node" }]]);
  const rec = { host: MY_HOST, proc: { pid: 123, started: "S" }, boot: OTHER_BOOT };
  assert.equal(slotLive(rec, { table, platform: "linux", bootNow: SAME_BOOT }), false);
});

test("slotLive: POSIX, the pid is absent from the process table -> stale", () => {
  const rec = { host: MY_HOST, proc: { pid: 999999, started: "S" }, boot: SAME_BOOT };
  assert.equal(slotLive(rec, { table: new Map(), platform: "linux", bootNow: SAME_BOOT }), false);
});

test("slotLive: POSIX, a killed wrapper's record stays live while its job runs", () => {
  const job = { pid: 456, ticks: 77, started: null };
  const rec = { host: MY_HOST, proc: { pid: 999999, started: "S" }, job, boot: SAME_BOOT };
  const running = new Map([[456, { pid: 456, ppid: 1, started: "T", ticks: 77, comm: "cargo" }]]);
  assert.equal(slotLive(rec, { table: running, platform: "linux", bootNow: SAME_BOOT }), true);
  const reused = new Map([[456, { pid: 456, ppid: 1, started: "T", ticks: 78, comm: "bash" }]]);
  assert.equal(slotLive(rec, { table: reused, platform: "linux", bootNow: SAME_BOOT }), false, "a reused job pid is not the job");
  assert.equal(slotLive(rec, { table: new Map(), platform: "linux", bootNow: SAME_BOOT }), false, "both gone: stale");
});

test("slotLive: POSIX, a reused pid with another start time is not the holder -> stale", () => {
  const rec = { host: MY_HOST, proc: { pid: 42, started: "old-time" }, boot: SAME_BOOT };
  const table = new Map([[42, { pid: 42, ppid: 1, started: "new-time", comm: "node" }]]);
  assert.equal(slotLive(rec, { table, platform: "linux", bootNow: SAME_BOOT }), false);
});

test("slotLive: POSIX, matching pid and start time -> live", () => {
  const rec = { host: MY_HOST, proc: { pid: 42, started: "T" }, boot: SAME_BOOT };
  const table = new Map([[42, { pid: 42, ppid: 1, started: "T", comm: "node" }]]);
  assert.equal(slotLive(rec, { table, platform: "linux", bootNow: SAME_BOOT }), true);
});

test("slotLive: POSIX, an undecidable process table (none available) falls to a signal-0 probe", () => {
  const rec = { host: MY_HOST, proc: { pid: 42, started: "T" }, boot: SAME_BOOT };
  assert.equal(slotLive(rec, { table: null, platform: "linux", bootNow: SAME_BOOT, kill: () => true }), true);
  assert.equal(slotLive(rec, { table: null, platform: "linux", bootNow: SAME_BOOT, kill: () => false }), false);
});

// ─── slotLive: win32 (every case injected — nothing real spawns) ──────────

test("slotLive: win32, signal-0 finds nothing -> stale", () => {
  const rec = { host: "h", proc: { pid: 1, comm: "node.exe" }, boot: SAME_BOOT, started_at: new Date().toISOString() };
  assert.equal(slotLive(rec, { platform: "win32", bootNow: SAME_BOOT, kill: () => false, tasklist: () => "node.exe" }), false);
});

test("slotLive: win32, tasklist reports a different image name -> stale", () => {
  const rec = { host: "h", proc: { pid: 1, comm: "node.exe" }, boot: SAME_BOOT, started_at: new Date().toISOString() };
  assert.equal(slotLive(rec, { platform: "win32", bootNow: SAME_BOOT, kill: () => true, tasklist: () => "notepad.exe" }), false);
});

test("slotLive: win32, an image name differing only in case is the same image -> live", () => {
  // Measured 2026-10-13: node started as ...\NODE.EXE records comm NODE.EXE,
  // and tasklist reports the same process as node.exe.
  const rec = { host: "h", proc: { pid: 1, comm: "NODE.EXE" }, boot: SAME_BOOT, started_at: new Date().toISOString() };
  assert.equal(slotLive(rec, { platform: "win32", bootNow: SAME_BOOT, kill: () => true, tasklist: () => "node.exe" }), true);
  assert.equal(slotLive(rec, { platform: "win32", bootNow: SAME_BOOT, kill: () => true, tasklist: () => "notepad.exe" }), false,
    "a name differing in more than case is still another image");
  const noComm = { host: "h", proc: { pid: 1 }, boot: SAME_BOOT, started_at: new Date().toISOString() };
  assert.equal(slotLive(noComm, { platform: "win32", bootNow: SAME_BOOT, kill: () => true, tasklist: () => "node.exe" }), false,
    "a record with no comm still never matches a reported image");
});

test("slotLive: win32, a failing tasklist falls back to signal-0 and the 24h cap alone", () => {
  const rec = { host: "h", proc: { pid: 1, comm: "node.exe" }, boot: SAME_BOOT, started_at: new Date().toISOString() };
  assert.equal(slotLive(rec, { platform: "win32", bootNow: SAME_BOOT, kill: () => true, tasklist: () => null }), true);
  assert.equal(slotLive(rec, { platform: "win32", bootNow: SAME_BOOT, kill: () => false, tasklist: () => null }), false);
});

test("slotLive: win32, a record older than 24 hours is stale even when alive and matching", () => {
  const old = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
  const rec = { host: "h", proc: { pid: 1, comm: "node.exe" }, boot: SAME_BOOT, started_at: old };
  assert.equal(slotLive(rec, { platform: "win32", bootNow: SAME_BOOT, kill: () => true, tasklist: () => "node.exe" }), false);
});

test("slotLive: win32, alive, matching image, under 24h -> live", () => {
  const rec = { host: "h", proc: { pid: 1, comm: "node.exe" }, boot: SAME_BOOT, started_at: new Date().toISOString() };
  assert.equal(slotLive(rec, { platform: "win32", bootNow: SAME_BOOT, kill: () => true, tasklist: () => "node.exe" }), true);
});

// ─── the boot authority: a mismatch asks, it does not delete ───────────
//
// WP-18's amendment of 2026-09-17, measured on the owner's Windows VM: 534 s
// of host suspend moved `now — os.uptime()` by 535 s, so a live holder's
// record read as another boot, `capacity` called the slot free while the job
// ran, and the next claim deleted the record on its way in. The epoch is kept
// as the cheap answer; what changes is that it may no longer destroy anything
// on its own. Nothing here spawns: `run` is injected everywhere.

const T = 1_700_000_000;
const REC_BOOT = { kind: "epoch", value: T };                 // written before the suspend
const AFTER_SUSPEND = { kind: "epoch", value: T + 600 };      // 600 s of frozen guest later
const TRUTH = { kind: "win-system-process", value: T };        // what the kernel still says
const AUTH = (v) => ({ kind: "win-system-process", value: v });

const winRec = (over = {}) => ({
  id: "x", host: MY_HOST, proc: { pid: 1, comm: "node.exe" },
  boot: REC_BOOT, authority: TRUTH, started_at: new Date().toISOString(), ...over,
});
const winProbes = (over = {}) => ({ platform: "win32", kill: () => true, tasklist: () => "node.exe", ...over });

test("bootAuthority: win32 asks the System process for its creation time; nowhere else has one", () => {
  const calls = [];
  const run = (cmd, args) => { calls.push({ cmd, args }); return "1700000000\n"; };
  assert.deepEqual(bootAuthority({ platform: "win32", run }), { kind: "win-system-process", value: T });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cmd, "powershell", "argv, no shell");
  assert.match(calls[0].args.join(" "), /ProcessId=4/, "pid 4 is the System process, created at boot and never recomputed");
  assert.match(calls[0].args.join(" "), /ToUnixTimeSeconds/,
    "the conversion happens inside PowerShell: a formatted local date is a locale trap this project has already been bitten by");
  assert.equal(bootAuthority({ platform: "linux", run }), null, "Linux has boot_id");
  assert.equal(bootAuthority({ platform: "darwin", run }), null, "macOS has its boot session id instead");
  assert.equal(calls.length, 1, "and neither of those asked anything");
});

test("bootAuthority: anything but a number is no answer, never a boot time", () => {
  for (const out of [null, "", "   ", "INFO: nothing here", "NaN"]) {
    assert.equal(bootAuthority({ platform: "win32", run: () => out }), null, JSON.stringify(out));
  }
});

test("authorityOnce: one read per command, however many records ask — including a failed one", () => {
  let reads = 0;
  const ask = authorityOnce({ platform: "win32", run: () => { reads++; return "1700000000"; } });
  for (let i = 0; i < 20; i++) ask();
  assert.equal(reads, 1);
  assert.deepEqual(ask(), TRUTH);

  let failed = 0;
  const askBad = authorityOnce({ platform: "win32", run: () => { failed++; return null; } });
  assert.equal(askBad(), null);
  assert.equal(askBad(), null);
  assert.equal(failed, 1, "a read that failed is not retried once per record either");
});

test("confirmBoot: same, other, or it could not say — and only 'other' may destroy anything", () => {
  assert.equal(confirmBoot({ authority: AUTH(T) }, TRUTH), true);
  assert.equal(confirmBoot({ authority: AUTH(T - 3600) }, TRUTH), false, "a real restart");
  assert.equal(confirmBoot({ authority: AUTH(T) }, null), null, "no answer");
  assert.equal(confirmBoot({}, TRUTH), null, "a record written before the field existed");
  assert.equal(confirmBoot({ authority: { kind: "kern.boottime", value: T } }, TRUTH), null, "two values that cannot be compared");
});

test("slotLive: the epoch moved under a host suspend, the authority says one boot -> live (WP-18)", () => {
  // The whole point. Before the amendment this returned false, capacity
  // reported a free slot, and the next claim deleted the record.
  assert.equal(slotLive(winRec(), winProbes({ bootNow: AFTER_SUSPEND, authority: () => TRUTH })), true);
});

test("slotLive: a real restart — the authority says another boot -> stale", () => {
  assert.equal(slotLive(winRec(), winProbes({ bootNow: AFTER_SUSPEND, authority: () => AUTH(T + 500) })), false);
});

test("slotLive: what no answer means is 'keep', not 'gone'", () => {
  assert.equal(slotLive(winRec(), winProbes({ bootNow: AFTER_SUSPEND, authority: () => null })), true,
    "being ignored for one call is recoverable; being pruned is not");
  assert.equal(slotLive(winRec({ authority: null }), winProbes({ bootNow: AFTER_SUSPEND, authority: () => TRUTH })), true,
    "a record written before the field existed is kept for the same reason");
});

test("slotLive: an unconfirmable record is kept on POSIX too, and the 24-hour cap is what bounds it there now", () => {
  const table = new Map([[42, { pid: 42, ppid: 1, started: "T", comm: "node" }]]);
  const rec = { host: MY_HOST, proc: { pid: 42, started: "T" }, boot: REC_BOOT, authority: null, started_at: new Date().toISOString() };
  const probes = { table, platform: "linux", bootNow: AFTER_SUSPEND, authority: () => null };
  assert.equal(slotLive(rec, probes), true);
  const old = { ...rec, started_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString() };
  assert.equal(slotLive(old, probes), false, "the cap was Windows-only; for a record nobody can confirm it is every platform now");
});

test("slotLive: the authority is asked only when something actually needs it", () => {
  const never = () => { throw new Error("the authority must not be asked here"); };
  assert.equal(slotLive(winRec(), winProbes({ bootNow: REC_BOOT, authority: never })), true,
    "the epoch agrees: nothing to ask about");
  assert.equal(slotLive(winRec(), winProbes({ bootNow: AFTER_SUSPEND, kill: () => false, authority: never })), false,
    "the process is gone: settled for free, before the boot is ever in question");
  const other = { host: MY_HOST, proc: { pid: 1, comm: "node.exe" }, boot: OTHER_BOOT, started_at: new Date().toISOString() };
  assert.equal(slotLive(other, winProbes({ bootNow: SAME_BOOT, authority: never })), false,
    "a real boot identifier disagreeing is evidence on its own, as it always was");
});

// ─── a boot probe that failed ────────────────────────────────────────────
//
// Without file descriptors `sysctl` cannot be spawned (nor boot_id read), and
// bootIdentity() answers with the epoch fallback: on either side of the
// comparison that is a probe that failed, not another boot.
const REAL_BOOT = { kind: "kern.boottime", value: T };
const MAC_A = { ...REAL_BOOT, session: SESSION_A }, MAC_B = { ...REAL_BOOT, session: SESSION_B };
const alive = { table: null, platform: "darwin", kill: () => true, uptimeNow: 500 };
const realRec = (over = {}) => ({ host: MY_HOST, proc: { pid: 1 }, boot: REAL_BOOT, uptime: 400, started_at: new Date().toISOString(), ...over });

test("slotLive: a failed boot probe, now or when the record was written, never makes a live holder stale", () => {
  assert.equal(slotLive(realRec(), { ...alive, bootNow: REC_BOOT }), true, "the probe failed now");
  assert.equal(slotLive(realRec({ boot: REC_BOOT }), { ...alive, bootNow: REAL_BOOT }), true, "it failed when the slot was claimed");
  assert.equal(slotLive(realRec(), { ...alive, bootNow: { ...REAL_BOOT, value: T + 1 } }), true, "a clock correction moved the boot time");
  assert.equal(slotLive(realRec(), { ...alive, bootNow: { ...REAL_BOOT, value: T + 600 } }), true, "a large one: a boot time alone deletes nothing");
  assert.equal(slotLive(realRec(), { ...alive, bootNow: { ...MAC_A, value: T + 600 } }), true, "an older Waypost's record, read with the id at hand");
  assert.equal(slotLive(realRec({ boot: { kind: "epoch", value: null }, uptime: null }), { ...alive, bootNow: MAC_A }), true, "a record claimed in a sandbox, NaN written as null");
  assert.equal(slotLive(realRec({ boot: MAC_A }), { ...alive, bootNow: MAC_B }), false, "two real identifiers still decide");
  assert.equal(slotLive(realRec({ boot: MAC_A }), { ...alive, bootNow: { kind: "epoch", value: NaN }, uptimeNow: NaN }), true, "a sandbox hides everything");
  assert.equal(slotLive(realRec({ uptime: 600 }), { ...alive, bootNow: { ...MAC_B, value: T + 600 } }), false, "an older record after a restart: uptime");
  assert.equal(slotLive(realRec({ uptime: 600 }), { ...alive, bootNow: REC_BOOT }), false, "uptime still proves a restart");
  assert.equal(slotLive(realRec({ started_at: "2026-01-01T00:00:00Z" }), { ...alive, bootNow: REC_BOOT }), false, "the 24-hour cap still bounds it");
});

test("lockOwnerGone: a failed boot probe never breaks a live owner's lock", () => {
  const owner = { pid: process.pid, boot: REAL_BOOT, uptime: 0 };
  const gone = (boot, bootNow) => lockOwnerGone({ ...owner, boot }, { processGone }, null, { bootIdentity: () => bootNow, sameBoot, uptimeSaysOtherBoot });
  assert.equal(gone(REAL_BOOT, REC_BOOT), false);
  assert.equal(gone(REC_BOOT, REAL_BOOT), false);
  assert.equal(gone(REAL_BOOT, { ...REAL_BOOT, value: T + 1 }), false, "a clock correction moved the boot time");
  assert.equal(gone(REAL_BOOT, { ...REAL_BOOT, value: T + 600 }), false, "a boot time alone breaks no lock");
  assert.equal(gone(REAL_BOOT, { ...MAC_A, value: T + 600 }), false, "nor with the id on one side only");
  assert.equal(gone(MAC_A, { ...REAL_BOOT, value: T + 600 }), false);
  assert.equal(gone(MAC_A, MAC_B), true);
});

// ─── uptime confirms another boot for free (WP-18, second amendment) ─────
//
// Measured by a real Windows restart: in the minutes after boot the authority
// read takes 4–9 s against a 2 s timeout, so every read there comes back
// unconfirmable and keeps the record — which is exactly the window where
// previous-boot records exist. Uptime never decreases within one boot, so a
// record claimed above the current reading is from another boot with no spawn
// at all. One direction only: it never says "same boot".

const PREV_UPTIME = 13530;   // what the restart's records carried
const NOW_UPTIME = 2034;     // what the machine read afterwards

test("uptimeSaysOtherBoot: below the claim confirms, at or above it never does", () => {
  assert.equal(uptimeSaysOtherBoot({ uptime: PREV_UPTIME }, NOW_UPTIME), true, "the restart, as measured");
  assert.equal(uptimeSaysOtherBoot({ uptime: 100 }, 5000), false,
    "a boot that has been up longer than the claim proves nothing: this may not answer");
  assert.equal(uptimeSaysOtherBoot({ uptime: 5000 }, 5000), false, "the same reading is the same boot");
  assert.equal(uptimeSaysOtherBoot({ uptime: 5000 }, 5000 - UPTIME_MARGIN_S), false,
    "inside the margin: two readings of one monotonic clock must not round into a deletion");
  assert.equal(uptimeSaysOtherBoot({ uptime: 5000 }, 5000 - UPTIME_MARGIN_S - 1), true, "outside it, they may");
  assert.equal(uptimeSaysOtherBoot({}, NOW_UPTIME), false, "a record written before the field existed");
  assert.equal(uptimeSaysOtherBoot({ uptime: "13530" }, NOW_UPTIME), false, "a string is not a reading");
  assert.equal(uptimeSaysOtherBoot({ uptime: PREV_UPTIME }, NaN), false, "nor is NaN");
});

test("slotLive: a previous boot settled by uptime alone, with the authority forbidden (WP-18)", () => {
  const never = () => { throw new Error("the authority must not be asked here"); };
  const rec = winRec({ boot: REC_BOOT, uptime: PREV_UPTIME });
  assert.equal(slotLive(rec, winProbes({ bootNow: AFTER_SUSPEND, uptimeNow: NOW_UPTIME, authority: never })), false,
    "no spawn, no timeout, and certain: this is the post-restart window");
});

test("slotLive: a suspend is not a restart — uptime declines to confirm, and the authority keeps the holder", () => {
  // The machine slept: the epoch moved, and uptime paused and resumed, so it
  // is ABOVE the claim. Nothing may be pruned on uptime here.
  const rec = winRec({ boot: REC_BOOT, uptime: 11274 });
  assert.equal(uptimeSaysOtherBoot(rec, 11420), false);
  assert.equal(slotLive(rec, winProbes({ bootNow: AFTER_SUSPEND, uptimeNow: 11420, authority: () => TRUTH })), true);
});

test("slotLive: uptime is asked before the authority, and only falls through when it cannot answer", () => {
  const asks = [];
  const counting = () => { asks.push(1); return TRUTH; };
  // settled by uptime: not one ask
  slotLive(winRec({ uptime: PREV_UPTIME }), winProbes({ bootNow: AFTER_SUSPEND, uptimeNow: NOW_UPTIME, authority: counting }));
  assert.equal(asks.length, 0);
  // uptime cannot answer (no field): the authority decides, as before
  assert.equal(slotLive(winRec(), winProbes({ bootNow: AFTER_SUSPEND, uptimeNow: NOW_UPTIME, authority: counting })), true);
  assert.equal(asks.length, 1);
});

test("readHolders: twenty previous-boot records and not one authority read", () => {
  const dir = mkdtempSync(join(tmpdir(), "waypost-uptime-"));
  try {
    for (let i = 0; i < 20; i++) {
      writeRecord(dir, { id: "h" + i, host: MY_HOST, proc: { pid: 1, comm: "node.exe" },
        boot: REC_BOOT, authority: TRUTH, uptime: PREV_UPTIME, started_at: new Date().toISOString() });
    }
    const out = readHolders({
      dir, platform: "win32", bootNow: AFTER_SUSPEND, uptimeNow: NOW_UPTIME,
      kill: () => true, tasklist: () => "node.exe",
      run: () => { throw new Error("nothing may be spawned: uptime settles every one of these"); },
    });
    assert.equal(out.live.length, 0);
    assert.equal(out.stale.length, 20);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("readHolders: twenty records from a drifted epoch cost one authority read, not twenty", () => {
  const dir = mkdtempSync(join(tmpdir(), "waypost-auth-"));
  try {
    for (let i = 0; i < 20; i++) {
      writeRecord(dir, { id: "h" + i, host: MY_HOST, proc: { pid: 1, comm: "node.exe" },
        boot: REC_BOOT, authority: TRUTH, started_at: new Date().toISOString() });
    }
    let reads = 0;
    const out = readHolders({
      dir, platform: "win32", bootNow: AFTER_SUSPEND,
      kill: () => true, tasklist: () => "node.exe",
      run: () => { reads++; return String(T); },
    });
    assert.equal(out.live.length, 20, "every one of them survived the suspend");
    assert.equal(out.stale.length, 0);
    assert.equal(reads, 1, "one PowerShell for the whole directory");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ─── readHolders ────────────────────────────────────────────────────────────

test("readHolders: partitions live/stale, skips .lock and non-json entries", () => {
  const dir = mkdtempSync(join(tmpdir(), "waypost-holders-"));
  mkdirSync(join(dir, ".lock"));
  writeFileSync(join(dir, "notes.txt"), "hello", "utf8");
  writeFileSync(join(dir, "live.json"), JSON.stringify({ id: "live", host: MY_HOST, proc: { pid: 1, started: "T" }, boot: SAME_BOOT }), "utf8");
  writeFileSync(join(dir, "stale.json"), JSON.stringify({ id: "stale", host: MY_HOST, proc: { pid: 2, started: "T" }, boot: OTHER_BOOT }), "utf8");
  const table = new Map([[1, { pid: 1, ppid: 1, started: "T", comm: "node" }]]);
  const { live, stale } = readHolders({ dir, table, platform: "linux", bootNow: SAME_BOOT });
  assert.deepEqual(live.map((r) => r.id), ["live"]);
  assert.deepEqual(stale.map((r) => r.id), ["stale"]);
  rmSync(dir, { recursive: true, force: true });
});

test("readHolders: a missing directory yields empty live and stale, no throw", () => {
  const { live, stale } = readHolders({ dir: join(tmpdir(), "waypost-holders-does-not-exist-xyz") });
  assert.deepEqual(live, []);
  assert.deepEqual(stale, []);
});

// ─── measure({ holders }) and WAYPOST_CAPACITY_PROBE ─────────────────────

test("measure: WAYPOST_CAPACITY_PROBE replaces the machine probes, and holders counts the array given", async () => {
  const env = { WAYPOST_CAPACITY_PROBE: JSON.stringify({ cores: 8, busy: 0, available: 8 * GB, total: 16 * GB }) };
  const r = await measure({ env, holders: [{ id: "a" }, { id: "b" }] });
  assert.equal(r.cores, 8);
  assert.equal(r.busy, 0);
  assert.deepEqual(r.memory, { available: 8 * GB, total: 16 * GB });
  assert.deepEqual(r.probes, { cores: "WAYPOST_CAPACITY_PROBE", busy: "WAYPOST_CAPACITY_PROBE", memory: "WAYPOST_CAPACITY_PROBE" });
  assert.equal(r.holders, 2);
  assert.equal(r.slots, 2); // 8 cores / 4
  assert.equal(r.can_start, 0); // 2 slots - 2 holders
});

test("measure: malformed WAYPOST_CAPACITY_PROBE is ignored, falling back to the real probes", async () => {
  const r = await measure({ env: { WAYPOST_CAPACITY_PROBE: "not json" }, holders: [] });
  assert.notEqual(r.probes.cores, "WAYPOST_CAPACITY_PROBE");
  assert.equal(typeof r.cores, "number");
});

// ─── refusal: exit 75, the reason, the retry command ──────────────────────

test("run --heavy: refused at once when the only slot is already held", () => {
  const home = tmpHome();
  try {
    writeRecord(slotsDirFor(home), selfRecord("holder-1"));
    const start = Date.now();
    const r = runCli(["run", "--heavy", "--", "node", "-e", "1"], heavyEnv(home, { WAYPOST_HEAVY_MAX: "1" }));
    const elapsed = Date.now() - start;
    assert.equal(r.status, 75);
    assert.match(r.stderr, /refused — slots: 1 of 1/);
    assert.match(r.stderr, /retry: waypost run --heavy -- node -e 1/);
    // A holder nobody can confirm is kept rather than pruned (WP-18
    // amendment), so the way out has to be in the refusal itself.
    assert.match(r.stderr, /capacity --release <id>/);
    assert.ok(elapsed < 2000, `refusal took ${elapsed}ms`);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy: the retry line quotes an argument that is not plain, so it pastes back", () => {
  const home = tmpHome();
  try {
    writeRecord(slotsDirFor(home), selfRecord("holder-1"));
    const r = runCli(["run", "--heavy", "--", "node", "-e", "setTimeout(() => {}, 1)"], heavyEnv(home, { WAYPOST_HEAVY_MAX: "1" }));
    assert.equal(r.status, 75);
    const quoted = process.platform === "win32" ? '"setTimeout(() => {}, 1)"' : "'setTimeout(() => {}, 1)'";
    assert.ok(r.stderr.includes(`retry: waypost run --heavy -- node -e ${quoted}`), r.stderr);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("parseDuration: seconds, minutes and hours, nothing else", () => {
  assert.equal(parseDuration("30s"), 30_000);
  assert.equal(parseDuration("120m"), 7_200_000);
  assert.equal(parseDuration("2h"), 7_200_000);
  for (const bad of ["2", "2d", "1.5h", "h", ""]) assert.equal(parseDuration(bad), null);
});

test("run --heavy --wait 2h: hours are accepted", () => {
  const home = tmpHome();
  try {
    const r = runCli(["run", "--heavy", "--wait", "2h", "--", "node", "-e", "process.exit(7)"], heavyEnv(home));
    assert.equal(r.status, 7, r.stderr);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy --wait 2s: retries until the deadline, then gives up", () => {
  const home = tmpHome();
  try {
    writeRecord(slotsDirFor(home), selfRecord("holder-1"));
    const start = Date.now();
    const r = runCli(["run", "--heavy", "--wait", "2s", "--", "node", "-e", "1"], heavyEnv(home, { WAYPOST_HEAVY_MAX: "1" }));
    const elapsed = Date.now() - start;
    assert.equal(r.status, 75);
    assert.match(r.stderr, /refused —/);
    assert.ok(elapsed >= 1900 && elapsed < 6000, `expected ~2s, took ${elapsed}ms`);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy: on Linux the job is the OOM killer's first choice, and the wrapper is not", { skip: process.platform !== "linux" }, (t) => {
  const mine = readFileSync("/proc/self/oom_score_adj", "utf8").trim();
  if (mine === "1000") return t.skip("this test process already has oom_score_adj 1000");
  const home = tmpHome();
  try {
    // The child reads its own value and its parent's — the wrapper, whose pid
    // stays the parent: --scope execs in place, and without a manager there
    // is no systemd-run at all.
    const code = "const fs=require('fs');process.stdout.write(fs.readFileSync('/proc/self/oom_score_adj','utf8').trim()+' '"
      + "+fs.readFileSync('/proc/'+process.ppid+'/oom_score_adj','utf8').trim())";
    const r = runCli(["run", "--heavy", "--", "node", "-e", code], heavyEnv(home));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), `1000 ${mine}`);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// A stand-in systemd-run on PATH: it answers the probe, records its argv, and
// runs what follows `--` in place — exec, as --scope does. Any Linux runs it,
// with or without a user manager (CI has none), so the wrapping is pinned
// where the real scope test above skips.
function fakeSystemdRun(home) {
  const bin = join(home, "fake-bin");
  mkdirSync(bin, { recursive: true });
  const log = join(home, "systemd-run.argv");
  writeFileSync(join(bin, "systemd-run"),
    `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\nwhile [ "$1" != "--" ]; do shift; done\nshift\nexec "$@"\n`, { mode: 0o755 });
  return { bin, log };
}

test("run --heavy: a stand-in systemd-run pins the scope argv, the exit status and a missing command", { skip: process.platform !== "linux" }, () => {
  const home = tmpHome();
  try {
    const { bin, log } = fakeSystemdRun(home);
    const env = heavyEnv(home, { PATH: `${bin}:${process.env.PATH}` });
    const r = runCli(["run", "--heavy", "--", "node", "-e", "process.exit(3)"], env);
    assert.equal(r.status, 3, r.stderr);
    const calls = readFileSync(log, "utf8").trim().split("\n");
    assert.deepEqual(calls, ["--user --scope --quiet --collect -- true", "--user --scope --quiet --collect -- node -e process.exit(3)"]);
    const missing = runCli(["run", "--heavy", "--", "no-such-command-waypost"], env);
    assert.equal(missing.status, 127, "a missing command is still 127, never systemd-run's 1");
    assert.equal(readFileSync(log, "utf8").trim().split("\n").length, 2, "a missing command is not wrapped at all");
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy: the record names the job's own pid while it runs", { skip: process.platform === "win32" }, () => {
  const home = tmpHome();
  try {
    const dir = slotsDirFor(home);
    const code = "const fs=require('fs'),p=require('path'),d=process.env.WP_SLOTS;"
      + "const f=fs.readdirSync(d).filter(n=>n.endsWith('.json'))[0];"
      + "setTimeout(()=>process.stdout.write(JSON.stringify({pid:process.pid,rec:JSON.parse(fs.readFileSync(p.join(d,f),'utf8'))})),200);";
    const r = runCli(["run", "--heavy", "--", "node", "-e", code], heavyEnv(home, { WP_SLOTS: dir }));
    assert.equal(r.status, 0, r.stderr);
    const { pid, rec } = JSON.parse(r.stdout);
    assert.equal(rec.job.pid, pid);
    assert.notEqual(rec.proc.pid, pid, "the wrapper and the job are both named");
  } finally { rmSync(home, { recursive: true, force: true }); }
});

const CGROUP_OF_CHILD = "process.stdout.write(require('fs').readFileSync('/proc/self/cgroup','utf8'))";

test("run --heavy: under a systemd user manager the job sits in a scope of its own, not the caller's", { skip: process.platform !== "linux" }, (t) => {
  if (spawnSync("systemd-run", ["--user", "--scope", "--quiet", "--collect", "--", "true"], { stdio: "ignore" }).status !== 0) {
    return t.skip("no reachable systemd user manager");
  }
  const home = tmpHome();
  try {
    const r = runCli(["run", "--heavy", "--", "node", "-e", CGROUP_OF_CHILD], heavyEnv(home));
    assert.equal(r.status, 0, r.stderr);
    assert.notEqual(r.stdout.trim(), readFileSync("/proc/self/cgroup", "utf8").trim());
    assert.match(r.stdout.trim(), /\.scope$/);
    const exit = runCli(["run", "--heavy", "--", "node", "-e", "process.exit(3)"], heavyEnv(home));
    assert.equal(exit.status, 3, "the command's own exit status, not systemd-run's");
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy: without systemd-run the job runs where it was started", { skip: process.platform !== "linux" }, () => {
  const home = tmpHome();
  try {
    // An empty directory: node's own may be /bin, which holds systemd-run too.
    const bare = join(home, "bare-path");
    mkdirSync(bare);
    const r = runCli(["run", "--heavy", "--", process.execPath, "-e", CGROUP_OF_CHILD], heavyEnv(home, { PATH: bare }));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), readFileSync("/proc/self/cgroup", "utf8").trim());
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// ─── the command runs: exit codes, priority, cleanup ──────────────────────

test("run --heavy: the record carries the value a later epoch mismatch is checked against (WP-18)", () => {
  const home = tmpHome();
  try {
    const dir = slotsDirFor(home);
    // The command prints the record that exists while it is running: the only
    // moment it is on disk, and no race with the wrapper's own cleanup.
    const code = "const fs=require('fs'),p=require('path'),d=process.env.WP_SLOTS;"
      + "const f=fs.readdirSync(d).filter(n=>n.endsWith('.json'))[0];"
      + "process.stdout.write(fs.readFileSync(p.join(d,f),'utf8'));";
    const r = runCli(["run", "--heavy", "--", "node", "-e", code], heavyEnv(home, { WP_SLOTS: dir }));
    assert.equal(r.status, 0, r.stderr);
    const rec = JSON.parse(r.stdout);
    assert.ok("authority" in rec, "the field is always written, even where it is null");
    assert.ok(Number.isFinite(rec.uptime), "and the uptime at claim, which needs no platform to be readable");
    assert.equal(rec.boot.session, bootIdentity().session, "and the boot session id, where there is one");
    if (process.platform === "win32") {
      // Best-effort by design: the read gets one second after the lock is
      // released, so a loaded machine legitimately records null and leans on
      // uptime instead. What is asserted is the shape when there is one.
      if (rec.authority !== null) {
        assert.equal(rec.authority.kind, "win-system-process");
        assert.ok(Number.isFinite(rec.authority.value));
      }
    } else {
      assert.equal(rec.authority, null,
        "no authority on this platform: such a record can only ever be kept, never pruned");
    }
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// The amended machine-wide-limit ADR, Decision 4: the slot record's own
// working directory and (inside a repository) root — slotWhere(), computed
// before the lock. Outside git the temp HOME the rest of this file already
// runs from is exactly the "no repository" case: root/common stay null.
test("run --heavy: the slot record carries cwd; root stays null outside a repository", () => {
  const home = tmpHome();
  try {
    const dir = slotsDirFor(home);
    const code = "const fs=require('fs'),p=require('path'),d=process.env.WP_SLOTS;"
      + "const f=fs.readdirSync(d).filter(n=>n.endsWith('.json'))[0];"
      + "process.stdout.write(fs.readFileSync(p.join(d,f),'utf8'));";
    const r = runCli(["run", "--heavy", "--", "node", "-e", code], heavyEnv(home, { WP_SLOTS: dir }));
    assert.equal(r.status, 0, r.stderr);
    const rec = JSON.parse(r.stdout);
    assert.equal(typeof rec.cwd, "string");
    assert.ok(rec.cwd.length > 0, "cwd is recorded even with no repository to name a root in");
    assert.equal(rec.root, null);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy: inside a repository, the record's root is the working tree's own top level, as a real path", () => {
  const home = tmpHome();
  const proj = mkdtempSync(join(tmpdir(), "waypost-slots-gitproj-"));
  try {
    const init = spawnSync("git", ["init", "-q"], { cwd: proj });
    assert.equal(init.status, 0, init.stderr);
    const dir = slotsDirFor(home);
    const code = "const fs=require('fs'),p=require('path'),d=process.env.WP_SLOTS;"
      + "const f=fs.readdirSync(d).filter(n=>n.endsWith('.json'))[0];"
      + "process.stdout.write(fs.readFileSync(p.join(d,f),'utf8'));";
    const r = spawnSync(process.execPath, [Waypost, "run", "--heavy", "--", "node", "-e", code], {
      encoding: "utf8", env: heavyEnv(home, { WP_SLOTS: dir }), cwd: proj, timeout: 15000,
    });
    assert.equal(r.status, 0, r.stderr);
    const rec = JSON.parse(r.stdout);
    // root comes from git, so it is in the on-disk casing: .native, because on
    // win32 the JS realpathSync keeps the casing it was given (TEMP is
    // C:\WINDOWS\TEMP under SYSTEM). cwd is the JS realpath of process.cwd(),
    // the form blockingHolder canonicalises to as well.
    assert.equal(rec.root, realpathSync.native(proj));
    assert.equal(rec.cwd, realpathSync(proj));
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(proj, { recursive: true, force: true });
  }
});

test("run --heavy: the exit code passes through, including a crash", () => {
  const home = tmpHome();
  try {
    const ok = runCli(["run", "--heavy", "--", "node", "-e", "process.exit(0)"], heavyEnv(home));
    assert.equal(ok.status, 0);
    const crash = runCli(["run", "--heavy", "--", "node", "-e", "process.exit(3)"], heavyEnv(home));
    assert.equal(crash.status, 3);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy: a signal exits 128 + the signal number",
  { skip: process.platform === "win32" ? "POSIX signals: Windows terminates a process, it does not signal it" : false }, () => {
  const home = tmpHome();
  try {
    const r = runCli(["run", "--heavy", "--", "node", "-e", "process.kill(process.pid, 'SIGTERM')"], heavyEnv(home));
    assert.equal(r.status, 128 + 15);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// WP-18: the holder's identity has to survive the machine sleeping, so the
// record names the start time in clock ticks since boot, which a re-estimated
// boot time cannot move — unlike the wall-clock string beside it. Read back
// from /proc by the very command holding the slot, while its wrapper is alive.
test("run --heavy: the slot record names a start time a sleep cannot move", { skip: process.platform !== "linux" }, () => {
  const home = tmpHome();
  try {
    const dir = slotsDirFor(home);
    const script = [
      'const {readdirSync,readFileSync}=require("fs");const {join}=require("path");',
      `const d=${JSON.stringify(dir)};`,
      'const rec=JSON.parse(readFileSync(join(d,readdirSync(d).find(n=>n.endsWith(".json"))),"utf8"));',
      'const stat=readFileSync("/proc/"+rec.proc.pid+"/stat","utf8");',
      'console.log(JSON.stringify({recorded:rec.proc.ticks,fromProc:Number(stat.slice(stat.lastIndexOf(")")+2).split(" ")[19])}));',
    ].join("");
    const r = runCli(["run", "--heavy", "--", "node", "-e", script], heavyEnv(home));
    assert.equal(r.status, 0, r.stderr);
    const { recorded, fromProc } = JSON.parse(r.stdout);
    assert.equal(typeof recorded, "number");
    assert.equal(recorded, fromProc, "the record must carry the wrapper's own tick count");
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy: runs at lowered priority — the child reads back 10 on POSIX", { skip: process.platform === "win32" }, () => {
  const home = tmpHome();
  try {
    const r = runCli(["run", "--heavy", "--", "node", "-e", "console.log(require('os').getPriority())"], heavyEnv(home));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), "10");
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy: an interrupt reaches the command, which exits on its own terms, and the slot is released", { skip: process.platform === "win32" }, async () => {
  const home = tmpHome();
  try {
    const script = "process.on('SIGINT', () => { console.log('child got SIGINT'); process.exit(0); }); console.log('ready'); setTimeout(() => {}, 10000);";
    const parent = spawn(process.execPath, [Waypost, "run", "--heavy", "--", "node", "-e", script], {
      env: heavyEnv(home), stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    const exited = new Promise((r) => parent.on("exit", (code, signal) => r({ code, signal })));
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`no ready line: ${out}`)), 8000);
      parent.stdout.on("data", (d) => { out += d; if (out.includes("ready")) { clearTimeout(t); resolve(); } });
    });
    parent.kill("SIGINT");
    const { code, signal } = await exited;
    assert.match(out, /child got SIGINT/);
    assert.equal(signal, null, "waypost must not die of the interrupt itself");
    assert.equal(code, 0);
    const dir = slotsDirFor(home);
    const remaining = existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith(".json")) : [];
    assert.deepEqual(remaining, []);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy: releases its own record on exit, leaving the slot table empty", () => {
  const home = tmpHome();
  try {
    const r = runCli(["run", "--heavy", "--", "node", "-e", "1"], heavyEnv(home));
    assert.equal(r.status, 0, r.stderr);
    const dir = slotsDirFor(home);
    const remaining = existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith(".json")) : [];
    assert.deepEqual(remaining, []);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// Regression (found while wiring `npm test` through this command, WP-18
// Decision 4): the command is arbitrary and may itself invoke `waypost` —
// this project's own suite does — so it must not silently inherit the
// WAYPOST_SESSION_ID/WAYPOST_HARNESS this wrapper process invents for its
// OWN heartbeat/commit labelling when the caller never set them. Left
// leaking through, a nested `waypost sessions --touch --id X` sees an
// already-set WAYPOST_SESSION_ID and skips deriving its own from --id,
// producing two presence records where one was expected — exactly what
// broke tests/presence.test.mjs's traversal-id test under `npm test` before
// this fix. An identity the caller DID set explicitly still reaches the
// command, unchanged.
test("run --heavy: an invented session/harness identity and harness process are not leaked to the command, but an explicit identity is", () => {
  const home = tmpHome();
  try {
    // Strip whatever the ambient environment running THIS test suite already
    // carries, so "the caller never set these" holds regardless of how the
    // test itself was launched.
    const { WAYPOST_SESSION_ID: _sid, WAYPOST_HARNESS: _h, WAYPOST_PROC: _p, ...bare } = heavyEnv(home);
    const invented = runCli(
      ["run", "--heavy", "--", "node", "-e",
        "console.log(JSON.stringify([process.env.WAYPOST_SESSION_ID, process.env.WAYPOST_HARNESS, process.env.WAYPOST_PROC]))"],
      bare,
    );
    assert.equal(invented.status, 0, invented.stderr);
    assert.deepEqual(JSON.parse(invented.stdout), [null, null, null], "JSON.stringify turns an absent env var into null");
  } finally { rmSync(home, { recursive: true, force: true }); }

  const home2 = tmpHome();
  try {
    const explicit = runCli(
      ["run", "--heavy", "--", "node", "-e", "console.log(process.env.WAYPOST_SESSION_ID)"],
      heavyEnv(home2, { WAYPOST_SESSION_ID: "caller-chosen-id" }),
    );
    assert.equal(explicit.status, 0, explicit.stderr);
    assert.equal(explicit.stdout.trim(), "caller-chosen-id");
  } finally { rmSync(home2, { recursive: true, force: true }); }
});

// ─── the lock ───────────────────────────────────────────────────────────

test("the lock: a dead owner is broken at once", () => {
  const home = tmpHome();
  try {
    const dir = slotsDirFor(home);
    mkdirSync(dir, { recursive: true });
    const lockDir = join(dir, ".lock");
    mkdirSync(lockDir);
    writeFileSync(join(lockDir, "owner.json"), JSON.stringify({ pid: 4194999, started: "Thu Sep 3 00:00:00 2026" }), "utf8");
    const r = runCli(["run", "--heavy", "--", "node", "-e", "1"], heavyEnv(home));
    assert.equal(r.status, 0, r.stderr);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("the lock: a live owner is kept — a refused claim never starts the command", async () => {
  const home = tmpHome();
  const helper = spawn(process.execPath, ["-e", "setTimeout(()=>{}, 4000)"]);
  try {
    const dir = slotsDirFor(home);
    mkdirSync(dir, { recursive: true });
    await new Promise((r) => setTimeout(r, 300)); // let the helper appear in the process table
    const table = process.platform === "win32" ? null : processTable();
    const started = table && table.get(helper.pid) ? table.get(helper.pid).started : null;
    const lockDir = join(dir, ".lock");
    mkdirSync(lockDir);
    writeFileSync(join(lockDir, "owner.json"), JSON.stringify({ pid: helper.pid, started }), "utf8");

    const marker = join(home, "marker");
    const r = runCli(["run", "--heavy", "--", "node", "-e", `require('fs').writeFileSync(${JSON.stringify(marker)}, 'x')`], heavyEnv(home));
    assert.equal(r.status, 75);
    assert.match(r.stderr, /lock is busy/);
    assert.equal(existsSync(marker), false, "the command must never start without a slot");
  } finally {
    helper.kill();
    rmSync(home, { recursive: true, force: true });
  }
});

// The same machine-slept case, one level down: the slot lock's owner record.
// Its wall-clock string no longer matches what `ps` reports, its tick count
// does, and the owner is alive — the lock must hold.
test("the lock: a live owner survives the machine sleeping", { skip: process.platform !== "linux" }, async () => {
  const home = tmpHome();
  const helper = spawn(process.execPath, ["-e", "setTimeout(()=>{}, 4000)"]);
  try {
    const dir = slotsDirFor(home);
    mkdirSync(dir, { recursive: true });
    await new Promise((r) => setTimeout(r, 300)); // let the helper appear in the process table
    const lockDir = join(dir, ".lock");
    mkdirSync(lockDir);
    writeFileSync(join(lockDir, "owner.json"), JSON.stringify({
      pid: helper.pid,
      started: "Thu Sep 3 00:00:00 2026", // the string the sleep moved out from under it
      ticks: startTicks(helper.pid),      // the number it did not
    }), "utf8");

    const marker = join(home, "marker");
    const r = runCli(["run", "--heavy", "--", "node", "-e", `require('fs').writeFileSync(${JSON.stringify(marker)}, 'x')`], heavyEnv(home));
    assert.equal(r.status, 75, r.stderr);
    assert.match(r.stderr, /lock is busy/);
    assert.equal(existsSync(marker), false, "a lock whose owner is alive must not be broken by a sleep");
  } finally {
    helper.kill();
    rmSync(home, { recursive: true, force: true });
  }
});

test("the lock: older than five minutes is broken even with a live owner", async () => {
  const home = tmpHome();
  const helper = spawn(process.execPath, ["-e", "setTimeout(()=>{}, 4000)"]);
  try {
    const dir = slotsDirFor(home);
    mkdirSync(dir, { recursive: true });
    await new Promise((r) => setTimeout(r, 300));
    const table = process.platform === "win32" ? null : processTable();
    const started = table && table.get(helper.pid) ? table.get(helper.pid).started : null;
    const lockDir = join(dir, ".lock");
    mkdirSync(lockDir);
    writeFileSync(join(lockDir, "owner.json"), JSON.stringify({ pid: helper.pid, started }), "utf8");
    const old = new Date(Date.now() - 6 * 60 * 1000);
    utimesSync(lockDir, old, old);

    const r = runCli(["run", "--heavy", "--", "node", "-e", "1"], heavyEnv(home));
    assert.equal(r.status, 0, r.stderr);
  } finally {
    helper.kill();
    rmSync(home, { recursive: true, force: true });
  }
});

test("the lock: an owner from another boot is broken at once, even when its pid is alive", async () => {
  const home = tmpHome();
  const helper = spawn(process.execPath, ["-e", "setTimeout(()=>{}, 4000)"]);
  try {
    const dir = slotsDirFor(home);
    mkdirSync(dir, { recursive: true });
    await new Promise((r) => setTimeout(r, 300));
    const table = process.platform === "win32" ? null : processTable();
    const started = table && table.get(helper.pid) ? table.get(helper.pid).started : null;
    const lockDir = join(dir, ".lock");
    mkdirSync(lockDir);
    writeFileSync(join(lockDir, "owner.json"), JSON.stringify({ pid: helper.pid, started, boot: OTHER_BOOT, uptime: NEVER_REACHED }), "utf8");

    const r = runCli(["run", "--heavy", "--", "node", "-e", "1"], heavyEnv(home));
    assert.equal(r.status, 0, r.stderr);
  } finally {
    helper.kill();
    rmSync(home, { recursive: true, force: true });
  }
});

// ─── out of file descriptors ────────────────────────────────────────────

const OWNER_WRITE = /owner\.json$/;
const RECORD_WRITE = /[\\/]\d+-\d+-\w+\.json$/;

// A preload for the CLI: the first `times` calls of fs.`call` on a path
// matching `match` fail with `code`, and from a failure to the next such call
// rmSync fails too — it opens the directory it removes, so without descriptors
// it removes nothing, while unlink and rmdir still work.
function failing(home, code, { call = "writeFileSync", match = OWNER_WRITE, times = Infinity } = {}) {
  const file = join(home, "failing.mjs");
  writeFileSync(file, `
    import fs from "node:fs";
    import { syncBuiltinESMExports } from "node:module";
    const { ${call}: real, rmSync } = fs;
    const error = () => Object.assign(new Error("${code}: injected"), { code: "${code}" });
    let left = ${times}, out = false;
    fs.${call} = (path, ...rest) => {
      if (${match}.test(String(path))) { out = left-- > 0; if (out) throw error(); }
      return real(path, ...rest);
    };
    fs.rmSync = (...args) => { if (out) throw error(); return rmSync(...args); };
    syncBuiltinESMExports();
  `, "utf8");
  return { NODE_OPTIONS: `--import=${pathToFileURL(file)}` };
}

for (const [code, match, where] of [["ENFILE", OWNER_WRITE, "the lock's owner"], ["EMFILE", RECORD_WRITE, "the slot record"]]) {
  test(`run --heavy: ${code} writing ${where} is a refusal, and the lock is not left behind`, () => {
    const home = tmpHome();
    try {
      const marker = join(home, "marker");
      const r = runCli(["run", "--heavy", "--", "node", "-e", `require('fs').writeFileSync(${JSON.stringify(marker)}, 'x')`],
        heavyEnv(home, failing(home, code, { match })));
      assert.equal(r.status, 75, r.stderr);
      assert.match(r.stderr, new RegExp(`refused — out of file descriptors \\(${code}\\)`));
      assert.equal(existsSync(marker), false, "the command must never start without a slot");
      assert.equal(existsSync(join(slotsDirFor(home), ".lock")), false, "the lock must not outlive the claim");
    } finally { rmSync(home, { recursive: true, force: true }); }
  });
}

// The holders and the peers are read before the slot is given: "could not read
// them" must not count as "there are none".
for (const [what, call, match] of [
  ["the slot directory", "readdirSync", /[\\/]slots\.[^\\/]+$/],
  ["a holder's record", "readFileSync", /holder-1\.json$/],
  ["the peer directory", "readdirSync", /[\\/]peers\.[^\\/]+$/],
]) {
  test(`run --heavy: ENFILE reading ${what} is a refusal, never a free slot`, () => {
    const home = tmpHome();
    try {
      const rec = join(slotsDirFor(home), "holder-1.json");
      writeRecord(slotsDirFor(home), selfRecord("holder-1"));
      const marker = join(home, "marker");
      const r = runCli(["run", "--heavy", "--", "node", "-e", `require('fs').writeFileSync(${JSON.stringify(marker)}, 'x')`],
        heavyEnv(home, { WAYPOST_HEAVY_MAX: what === "the peer directory" ? "2" : "1", ...failing(home, "ENFILE", { call, match }) }));
      assert.equal(r.status, 75, r.stderr);
      assert.match(r.stderr, /refused — out of file descriptors \(ENFILE\)/);
      assert.equal(existsSync(marker), false, "the command must never start beside a holder it could not read");
      assert.equal(existsSync(rec), true, "the holder's record stays");
    } finally { rmSync(home, { recursive: true, force: true }); }
  });

  test(`capacity: ENFILE reading ${what} is "can start 0" with the reason, as the claim refuses`, () => {
    const home = tmpHome();
    try {
      const peers = what === "the peer directory";
      writeRecord(slotsDirFor(home), selfRecord("holder-1"));
      const env = heavyEnv(home, { WAYPOST_HEAVY_MAX: "2", ...failing(home, "ENFILE", { call, match }) });
      const reason = `out of file descriptors (ENFILE) — the ${peers ? "peer" : "slot"} table could not be read right now`;
      const r = runCli(["capacity"], env);
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(r.stdout.split("\n").filter((l) => /^can start/.test(l)), [`can start 0 — ${reason}`]);
      const j = JSON.parse(runCli(["capacity", "--json"], env).stdout);
      assert.deepEqual([j.can_start, j.reason], [0, reason]);
      // Unknown is null, never an empty list; what was read is still listed.
      assert.deepEqual(j.agents_live, peers ? null : []);
      assert.deepEqual(j.holders_live && j.holders_live.map((h) => h.id), peers ? ["holder-1"] : null);
      assert.equal(j.holders, peers ? 1 : null);
    } finally { rmSync(home, { recursive: true, force: true }); }
  });
}

test("capacity: a home with no slot directory at all reads as free", () => {
  const home = tmpHome();
  try {
    assert.equal(existsSync(slotsDirFor(home)), false);
    assert.match(runCli(["capacity"], heavyEnv(home)).stdout, /^can start 2 heavy jobs$/m);
    const j = JSON.parse(runCli(["capacity", "--json"], heavyEnv(home)).stdout);
    assert.deepEqual([j.can_start, j.reason, j.holders, j.holders_live, j.agents_live], [2, null, 0, [], []]);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy --wait: a passing ENFILE is waited out, and the command runs", () => {
  const home = tmpHome();
  try {
    const r = runCli(["run", "--heavy", "--wait", "10s", "--", "node", "-e", "process.exit(7)"], heavyEnv(home, failing(home, "ENFILE", { times: 1 })));
    assert.equal(r.status, 7, r.stderr);
    assert.match(r.stderr, /waiting — out of file descriptors \(ENFILE\)/);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy --wait 2s: an EMFILE that stays is refused at the deadline", () => {
  const home = tmpHome();
  try {
    const start = Date.now();
    const r = runCli(["run", "--heavy", "--wait", "2s", "--", "node", "-e", "1"], heavyEnv(home, failing(home, "EMFILE")));
    const elapsed = Date.now() - start;
    assert.equal(r.status, 75, r.stderr);
    assert.match(r.stderr, /refused — out of file descriptors \(EMFILE\)/);
    assert.ok(elapsed >= 1900, `expected ~2s, took ${elapsed}ms`);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy --wait: any other error still ends the wait, without leaving the lock", () => {
  const home = tmpHome();
  try {
    const r = runCli(["run", "--heavy", "--wait", "10s", "--", "node", "-e", "1"], heavyEnv(home, failing(home, "EACCES")));
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /EACCES: injected/);
    assert.equal(existsSync(join(slotsDirFor(home), ".lock")), false);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("claimSlot: the disk is read before the machine-wide lock, so a hung mount never holds it", async () => {
  const home = tmpHome();
  try {
    const seen = [];
    const step = (name) => seen.push([name, existsSync(join(home, ".lock"))]);
    const session = () => null;
    const capacity = { bootIdentity: () => ({ kind: "test", value: 1 }), authorityOnce: () => () => null,
      readDisks: (_, o) => { step("disk"); assert.equal(o.session, session); return []; }, readHolders: () => { step("holders"); throw new Error("stop here"); } };
    await assert.rejects(claimSlot(home, ["true"], capacity, { processTable: () => null, startTicks: () => null, hostSlug }, null, { session }), /stop here/);
    assert.deepEqual(seen, [["disk", false], ["holders", true]]);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("acquireLock: the owner carries the whole boot identity", async () => {
  const home = tmpHome();
  try {
    const lock = await acquireLock(home, { processTable: () => null, startTicks: () => null }, { bootIdentity: () => MAC_A });
    assert.deepEqual(JSON.parse(readFileSync(join(lock, "owner.json"), "utf8")).boot, MAC_A);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("acquireLock: a failure past the five-minute cap leaves the lock another process took meanwhile", async () => {
  const home = tmpHome();
  const now = Date.now;
  try {
    const lockDir = join(home, ".lock");
    const capacity = { bootIdentity: () => {
      // The machine slept inside the lock: it was broken by its age and retaken.
      rmSync(lockDir, { recursive: true });
      mkdirSync(lockDir);
      writeFileSync(join(lockDir, "owner.json"), "another process", "utf8");
      Date.now = () => now() + 6 * 60 * 1000;
      throw Object.assign(new Error("injected"), { code: "ENFILE" });
    } };
    await assert.rejects(acquireLock(home, { processTable: () => null, startTicks: () => null }, capacity), { code: "ENFILE" });
    assert.equal(readFileSync(join(lockDir, "owner.json"), "utf8"), "another process");
  } finally { Date.now = now; rmSync(home, { recursive: true, force: true }); }
});

test("capacity: WAYPOST_CAPACITY_PROBE is announced on stderr whenever it is honoured", () => {
  const home = tmpHome();
  try {
    const r = runCli(["capacity"], heavyEnv(home));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /WAYPOST_CAPACITY_PROBE is set/);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// ─── capacity --release ────────────────────────────────────────────────

test("capacity --release: refuses a live-looking record without --force, releases with --force", () => {
  const home = tmpHome();
  try {
    const dir = slotsDirFor(home);
    const rec = selfRecord("holder-live");
    writeRecord(dir, rec);

    const refused = runCli(["capacity", "--release", rec.id], heavyEnv(home));
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /still looks alive/);
    assert.equal(existsSync(join(dir, `${rec.id}.json`)), true, "refused: the record must still be there");

    const forced = runCli(["capacity", "--release", rec.id, "--force"], heavyEnv(home));
    assert.equal(forced.status, 0, forced.stderr);
    assert.match(forced.stdout, /released/);
    assert.equal(existsSync(join(dir, `${rec.id}.json`)), false);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("capacity --release: a stale record (another boot) releases without --force", () => {
  const home = tmpHome();
  try {
    const dir = slotsDirFor(home);
    const rec = selfRecord("holder-stale", { boot: OTHER_BOOT, uptime: NEVER_REACHED });
    writeRecord(dir, rec);
    const r = runCli(["capacity", "--release", rec.id], heavyEnv(home));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(existsSync(join(dir, `${rec.id}.json`)), false);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("capacity --release: an id with a path in it is refused, and nothing outside the slot directory is touched", () => {
  const home = tmpHome();
  try {
    const dir = slotsDirFor(home);
    mkdirSync(dir, { recursive: true });
    const outside = join(dir, "..", "victim.json");
    writeFileSync(outside, "{}\n", "utf8");
    for (const bad of ["../victim", "a/b", "x.y"]) {
      const r = runCli(["capacity", "--release", bad, "--force"], heavyEnv(home));
      assert.notEqual(r.status, 0, bad);
      assert.match(r.stderr, /is not a slot id/, bad);
    }
    assert.equal(existsSync(outside), true, "the file outside the slot directory must survive");
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("capacity --release: a file whose own id does not match is not a slot record", () => {
  const home = tmpHome();
  try {
    const dir = slotsDirFor(home);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "other-id.json"), JSON.stringify(selfRecord("real-id"), null, 2) + "\n", "utf8");
    const r = runCli(["capacity", "--release", "other-id", "--force"], heavyEnv(home));
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /is not a slot record/);
    assert.equal(existsSync(join(dir, "other-id.json")), true);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// ─── waypost capacity lists the holders ───────────────────────────────────

test("capacity --json: holders_live lists a live record", () => {
  const home = tmpHome();
  try {
    const dir = slotsDirFor(home);
    const rec = selfRecord("holder-json");
    writeRecord(dir, rec);
    const r = runCli(["capacity", "--json"], heavyEnv(home));
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.holders, 1);
    assert.deepEqual(out.holders_live.map((h) => h.id), ["holder-json"]);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("capacity: human output lists the holder line", () => {
  const home = tmpHome();
  try {
    const dir = slotsDirFor(home);
    writeRecord(dir, selfRecord("holder-human", { session: "sess-x", harness: "claude", command: "node -e demo" }));
    const r = runCli(["capacity"], heavyEnv(home));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /holders:/);
    assert.match(r.stdout, /holder-human\s+sess-x \(claude\)\s+node -e demo/);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("run --heavy: a clock correction under a live holder does not free its slot", { skip: process.platform !== "darwin" }, () => {
  const home = tmpHome();
  try {
    const boot = bootIdentity();
    const env = heavyEnv(home, { WAYPOST_CAPACITY_PROBE: JSON.stringify({ cores: 4, busy: 0, available: 8 * GB, total: 16 * GB }) }); // one slot
    assert.match(boot.session, /^[0-9A-F-]{36}$/, "this Mac names its boot session");
    writeRecord(slotsDirFor(home), selfRecord("holder", { boot: { ...boot, value: boot.value - 1000 } }));
    const r = runCli(["run", "--heavy", "--", process.execPath, "-e", "0"], env);
    assert.equal(r.status, 75, r.stderr);
    assert.match(r.stderr, /already held/);
    writeRecord(slotsDirFor(home), selfRecord("holder", { boot: { ...boot, session: SESSION_B } }));
    const next = runCli(["run", "--heavy", "--", process.execPath, "-e", "0"], env);
    assert.equal(next.status, 0, next.stderr);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// What Codex's sandbox does on macOS: both sysctl names denied, and os.uptime()
// with them. The holders must still be seen.
test("capacity: in a sandbox that hides the boot time, a live holder still holds its slot", { skip: process.platform !== "darwin" }, () => {
  const home = tmpHome();
  try {
    writeRecord(slotsDirFor(home), selfRecord("holder", { uptime: 1 }));
    const env = heavyEnv(home, { WAYPOST_CAPACITY_PROBE: JSON.stringify({ cores: 4, busy: 0, available: 8 * GB, total: 16 * GB }) }); // one slot
    const policy = '(version 1)(allow default)(deny sysctl-read (sysctl-name "kern.boottime") (sysctl-name "kern.bootsessionuuid"))';
    const inside = (...args) => spawnSync("/usr/bin/sandbox-exec", ["-p", policy, process.execPath, ...args], { encoding: "utf8", env, cwd: home, timeout: 15000 });
    assert.match(inside("-p", "try { require('os').uptime() } catch (e) { e.message }").stdout, /EPERM/, "the policy hides it");
    assert.match(inside(Waypost, "capacity").stdout, /can start 0 — slots: 1 of 1/);
    const r = inside(Waypost, "run", "--heavy", "--", process.execPath, "-e", "0");
    assert.equal(r.status, 75, r.stderr);
    rmSync(join(slotsDirFor(home), "holder.json"));
    const free = inside(Waypost, "run", "--heavy", "--", process.execPath, "-e", "0");
    assert.equal(free.status, 0, `a free slot can be claimed there: ${free.stderr}`);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// ─── the stress test ────────────────────────────────────────────────────
//
// Five parallel claims against a cap of one, each a trivial command, in a
// temporary state directory: the one place these tests start several
// processes on purpose, and it keeps them tiny (WP-18 Technical Notes).

test("the stress test: 5 parallel claims against a cap of one — exactly one runs, four are refused", async () => {
  const home = tmpHome();
  try {
    const env = heavyEnv(home, { WAYPOST_HEAVY_MAX: "1" });
    const runners = Array.from({ length: 5 }, () => new Promise((resolvePromise) => {
      const child = spawn(process.execPath, [Waypost, "run", "--heavy", "--", "node", "-e", "setTimeout(()=>{},1500)"], { env });
      child.on("exit", (code) => resolvePromise(code));
    }));
    const codes = await Promise.all(runners);
    const ok = codes.filter((c) => c === 0).length;
    const refused = codes.filter((c) => c === 75).length;
    assert.equal(ok, 1, `codes: ${JSON.stringify(codes)}`);
    assert.equal(refused, 4, `codes: ${JSON.stringify(codes)}`);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// ─── blockingHolder (the machine-wide-limit ADR, Decision 4) ──────────────
//
// `canon` is the identity function in every test below — hermetic on
// purpose: none of these paths need to exist for the comparison itself to
// be exercised, and the default (realpathSync, falling back to the path
// itself) would behave the same way for a path that does not exist anyway.

test("blockingHolder: the caller's own id is never a blocker, even when its own root would otherwise overlap", () => {
  const holders = [{ id: "self", root: "/proj" }];
  assert.equal(blockingHolder(holders, { self: "self", root: "/proj", platform: "linux", canon: (p) => p }), null);
});

test("blockingHolder: an overlapping root blocks, case-folded on darwin", () => {
  const holders = [{ id: "other", root: "/PROJ" }];
  const hit = blockingHolder(holders, { self: null, root: "/proj", platform: "darwin", canon: (p) => p });
  assert.ok(hit, "case-folded on darwin, so /PROJ overlaps /proj");
  assert.equal(hit.holder.id, "other");
});

test("blockingHolder: linux is case-sensitive — a differently-cased root does not overlap", () => {
  const holders = [{ id: "other", root: "/PROJ" }];
  assert.equal(blockingHolder(holders, { self: null, root: "/proj", platform: "linux", canon: (p) => p }), null);
});

test("blockingHolder: root: null falls back to cwd", () => {
  const holders = [{ id: "other", root: null, cwd: "/proj/sub" }];
  const hit = blockingHolder(holders, { self: null, root: "/proj", platform: "linux", canon: (p) => p });
  assert.ok(hit, "the working directory overlaps the root");
  assert.match(hit.reason, /working directory/);
});

test("blockingHolder: a record naming neither root nor cwd blocks unconditionally — an older Waypost", () => {
  const holders = [{ id: "old" }];
  const hit = blockingHolder(holders, { self: null, root: "/proj", platform: "linux", canon: (p) => p });
  assert.ok(hit);
  assert.equal(hit.holder.id, "old");
  assert.match(hit.reason, /older Waypost/);
});

test("blockingHolder: a root elsewhere entirely is not a blocker, and no holders at all blocks nothing", () => {
  const holders = [{ id: "other", root: "/elsewhere" }];
  assert.equal(blockingHolder(holders, { self: null, root: "/proj", platform: "linux", canon: (p) => p }), null);
  assert.equal(blockingHolder([], { self: null, root: "/proj" }), null);
  assert.equal(blockingHolder(undefined, { self: null, root: "/proj" }), null);
});
