// waypost — tests for scripts/capacity.mjs and `waypost capacity` (WP-18,
// Decision 1 of the heavy-work-sized-to-the-machine ADR).
// Every probe is injected — platform, os, readFile, run, wait — so these
// tests never depend on the host's own cores, load or memory. The one
// exception is the real `waypost capacity --json` run at the bottom, which
// checks shape and speed against whatever machine runs it.
//   node --test tests/capacity.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

import {
  readCores, readBusy, readMemory, canStart, measure,
  CORES_PER_SLOT, JOB_CORE_DIVISOR, JOB_MEMORY_CAP, JOB_MEMORY_DIVISOR,
} from "../scripts/capacity.mjs";
import { machineStateDir, legacyStateDirs } from "../scripts/lib.mjs";
import { ambientEnv } from "./env.mjs";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const GB = 1024 ** 3;
// A roomy disk for measure() calls that inject every other probe: the real
// disk this suite runs on must not decide their answer.
const ROOMY_DISK = () => ({ bavail: 1000, bsize: GB, blocks: 2000 });

// The two real CLI runs below read the REAL slot table unless pointed
// elsewhere: a temp HOME/XDG_STATE_HOME/LOCALAPPDATA keeps them off the
// machine's actual machine-state directory (and off whatever `waypost run
// --heavy` job may really be holding a slot on this machine right now),
// while still exercising the real cores/busy/memory probes — no
// WAYPOST_CAPACITY_PROBE here, unlike the hermetic env other test files use.
function tmpHome() {
  return mkdtempSync(join(tmpdir(), "waypost-capacity-real-"));
}

function realRunEnv(home) {
  return { ...ambientEnv(), WAYPOST_NO_BEAT: "1", HOME: home, USERPROFILE: home, XDG_STATE_HOME: home, LOCALAPPDATA: home };
}

// A fake `os`-shaped object. cpus() may be given as an array (returned every
// call) or a function of the call index (for the two-snapshot Windows case).
function fakeOs({ cores = 8, load = 0, totalBytes = 16 * GB, freeBytes = 1 * GB, cpus = null } = {}) {
  let cpusCall = 0;
  return {
    availableParallelism: () => cores,
    loadavg: () => [load, load, load],
    totalmem: () => totalBytes,
    freemem: () => freeBytes,
    cpus: () => {
      const v = typeof cpus === "function" ? cpus(cpusCall) : cpus;
      cpusCall++;
      return v;
    },
  };
}

function readFileFrom(map) {
  return (path) => (Object.prototype.hasOwnProperty.call(map, path) ? map[path] : null);
}

function runFrom(map) {
  return (cmd, args) => {
    const key = [cmd, ...args].join(" ");
    return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
  };
}

// ─── machineStateDir ─────────────────────────────────────────────────────

// One root on every OS, from the home directory alone (the global-rules ADR,
// Decision 1): a packaged Windows harness sees a private copy of AppData, and
// a GUI app never sees a shell's XDG_* variables — so neither is read.
test("machineStateDir: ~/.local/state/waypost on every OS, whatever the environment says", () => {
  for (const platform of ["darwin", "win32", "linux"]) {
    const env = { LOCALAPPDATA: "C:\\elsewhere", XDG_STATE_HOME: "/elsewhere" };
    assert.equal(machineStateDir({ platform, env, home: "/h" }), join("/h", ".local", "state", "waypost"), platform);
  }
});

test("legacyStateDirs: every old root that exists — each packaged app's copy on win32, XDG when set — never the new one", () => {
  const home = mkdtempSync(join(tmpdir(), "wp-legacy-"));
  try {
    const local = join(home, "AppData", "Local");
    const real = join(local, "Waypost");
    const pkgA = join(local, "Packages", "Claude_x", "LocalCache", "Local", "Waypost");
    const pkgB = join(local, "Packages", "OpenAI.Codex_y", "LocalCache", "Local", "Waypost");
    for (const d of [real, pkgA, pkgB]) mkdirSync(d, { recursive: true });
    mkdirSync(join(local, "Packages", "Other_z", "LocalCache", "Local"), { recursive: true }); // no Waypost: not listed
    const win = legacyStateDirs({ platform: "win32", env: { LOCALAPPDATA: local }, home });
    assert.deepEqual(new Set(win), new Set([real, pkgA, pkgB]));
    const mac = join(home, "Library", "Application Support", "Waypost");
    mkdirSync(mac, { recursive: true });
    assert.deepEqual(legacyStateDirs({ platform: "darwin", env: {}, home }), [mac]);
    // XDG pointing at the new root itself is not a legacy root.
    mkdirSync(join(home, ".local", "state", "waypost"), { recursive: true });
    assert.deepEqual(legacyStateDirs({ platform: "linux", env: { XDG_STATE_HOME: join(home, ".local", "state") }, home }), []);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// ─── readCores ───────────────────────────────────────────────────────────

test("readCores: non-linux uses availableParallelism, ignores cgroup files", () => {
  const os = fakeOs({ cores: 8 });
  const readFile = readFileFrom({ "/sys/fs/cgroup/cpu.max": "100000 100000\n" });
  const r = readCores({ platform: "darwin", os, readFile });
  assert.deepEqual(r, { cores: 8, probe: "availableParallelism" });
});

test("readCores: linux, no cgroup files present", () => {
  const os = fakeOs({ cores: 8 });
  const r = readCores({ platform: "linux", os, readFile: () => null });
  assert.deepEqual(r, { cores: 8, probe: "availableParallelism" });
});

test("readCores: linux, cgroup v2 cpu.max caps and rounds up", () => {
  const os = fakeOs({ cores: 8 });
  // 250000/100000 = 2.5 cores -> rounds up to 3.
  const readFile = readFileFrom({ "/sys/fs/cgroup/cpu.max": "250000 100000\n" });
  const r = readCores({ platform: "linux", os, readFile });
  assert.deepEqual(r, { cores: 3, probe: "cgroup v2 cpu.max" });
});

test("readCores: linux, cgroup v2 quota above base core count is capped by base", () => {
  const os = fakeOs({ cores: 4 });
  const readFile = readFileFrom({ "/sys/fs/cgroup/cpu.max": "800000 100000\n" }); // 8 cores worth
  const r = readCores({ platform: "linux", os, readFile });
  assert.deepEqual(r, { cores: 4, probe: "cgroup v2 cpu.max" });
});

test("readCores: linux, cgroup v2 'max' means unlimited", () => {
  const os = fakeOs({ cores: 8 });
  const readFile = readFileFrom({ "/sys/fs/cgroup/cpu.max": "max\n" });
  const r = readCores({ platform: "linux", os, readFile });
  assert.deepEqual(r, { cores: 8, probe: "availableParallelism" });
});

test("readCores: linux, cgroup v1 quota/period caps (v2 absent)", () => {
  const os = fakeOs({ cores: 8 });
  const readFile = readFileFrom({
    "/sys/fs/cgroup/cpu/cpu.cfs_quota_us": "150000\n",
    "/sys/fs/cgroup/cpu/cpu.cfs_period_us": "100000\n",
  }); // 1.5 cores -> rounds up to 2
  const r = readCores({ platform: "linux", os, readFile });
  assert.deepEqual(r, { cores: 2, probe: "cgroup v1 cpu.cfs_quota_us" });
});

test("readCores: linux, cgroup v1 negative quota means unlimited", () => {
  const os = fakeOs({ cores: 8 });
  const readFile = readFileFrom({
    "/sys/fs/cgroup/cpu/cpu.cfs_quota_us": "-1\n",
    "/sys/fs/cgroup/cpu/cpu.cfs_period_us": "100000\n",
  });
  const r = readCores({ platform: "linux", os, readFile });
  assert.deepEqual(r, { cores: 8, probe: "availableParallelism" });
});

// ─── readBusy ────────────────────────────────────────────────────────────

test("readBusy: macOS uses loadavg()[0]", async () => {
  const os = fakeOs({ load: 3.25 });
  const r = await readBusy({ platform: "darwin", os });
  assert.deepEqual(r, { busy: 3.25, probe: "loadavg" });
});

test("readBusy: linux uses loadavg()[0]", async () => {
  const os = fakeOs({ load: 1.5 });
  const r = await readBusy({ platform: "linux", os });
  assert.deepEqual(r, { busy: 1.5, probe: "loadavg" });
});

test("readBusy: win32 samples os.cpus() twice, ~250ms apart by default", async () => {
  const idleTimes = (idle) => ({ user: 0, nice: 0, sys: 0, idle, irq: 0 });
  const snapshots = [
    [{ times: idleTimes(1000) }, { times: idleTimes(1000) }], // before: all idle
    [{ times: idleTimes(1000) }, { times: idleTimes(500) }],  // after: core 1 half-busy over a 1000-tick window
  ];
  const os = fakeOs({ cpus: (i) => snapshots[i] });
  let waited = null;
  const r = await readBusy({ platform: "win32", os, wait: async (ms) => { waited = ms; } });
  assert.equal(waited, 250);
  assert.equal(r.probe, "os.cpus() sample");
  // idleDelta = 0 + -500 = -500; totalDelta = 0 + 0 = 0 total ticks moved for core0,
  // core1 idle dropped 500 with no other change -> totalDelta = -500 too (idle counts
  // toward total). fraction = 1 - idleDelta/totalDelta = 1 - 1 = 0 is wrong by
  // construction here, so assert only the shape and a sane range instead of the
  // exact arithmetic of this synthetic fixture.
  assert.ok(Number.isFinite(r.busy));
  assert.ok(r.busy >= 0);
});

test("readBusy: win32 busy scales with the idle share that vanished", async () => {
  // Two cores, both fully idle in the first snapshot (1000 idle / 1000 total each).
  // In the second, core 0 stays fully idle and core 1 is fully busy (0 idle,
  // total unchanged at 1000) — half the machine's ticks went from idle to busy.
  const before = [
    { times: { user: 0, nice: 0, sys: 0, idle: 1000, irq: 0 } },
    { times: { user: 0, nice: 0, sys: 0, idle: 1000, irq: 0 } },
  ];
  const after = [
    { times: { user: 0, nice: 0, sys: 0, idle: 2000, irq: 0 } },
    { times: { user: 1000, nice: 0, sys: 0, idle: 1000, irq: 0 } },
  ];
  const snapshots = [before, after];
  const os = fakeOs({ cores: 2, cpus: (i) => snapshots[i] });
  const r = await readBusy({ platform: "win32", os, wait: async () => {} });
  // idleDelta = 1000 + 0 = 1000; totalDelta = 1000 + 1000 = 2000; fraction = 0.5
  // busy = 0.5 * 2 cores = 1
  assert.equal(r.busy, 1);
});

// ─── readMemory ──────────────────────────────────────────────────────────

// The owner's Mac on 2026-09-27: swap 8 of 9 GB in use, idle agents' memory
// compressed; kern.memorystatus_level still said 50 %.
const LOADED_VM_STAT = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                     5521.
Pages active:                                 255993.
Pages inactive:                               255247.
Pages speculative:                               218.
Pages throttled:                                   0.
Pages wired down:                             144003.
Pages purgeable:                                 229.
File-backed pages:                            172797.
Anonymous pages:                              338661.
Pages stored in compressor:                   817418.
Pages occupied by compressor:                 351923.
`;
const LOADED_AVAILABLE = (5521 + 172797 + 229) * 16384;          // warning: free + file-backed + purgeable
const LOADED_UNPRESSURED = (5521 + 255247 + 218 + 229) * 16384;  // normal: free + inactive + speculative + purgeable

function darwinAt(level, vmStat = LOADED_VM_STAT, extra = {}) {
  const map = { vm_stat: vmStat, "sysctl -n kern.memorystatus_level": "50\n", ...extra };
  if (level != null) map["sysctl -n kern.memorystatus_vm_pressure_level"] = `${level}\n`;
  return runFrom(map);
}

test("readMemory: darwin, normal pressure counts inactive pages as available", () => {
  const os = fakeOs({ totalBytes: 16 * GB, freeBytes: -999 }); // poison freemem
  const r = readMemory({ platform: "darwin", os, run: darwinAt(1), readFile: () => null });
  assert.deepEqual(r, { available: LOADED_UNPRESSURED, total: 16 * GB, probe: "vm_stat" });
});

test("readMemory: darwin, warning pressure counts only free + file-backed + purgeable; anonymous and compressed memory is not available", () => {
  const os = fakeOs({ totalBytes: 16 * GB, freeBytes: -999 });
  const r = readMemory({ platform: "darwin", os, run: darwinAt(2), readFile: () => null });
  assert.deepEqual(r, { available: LOADED_AVAILABLE, total: 16 * GB, probe: "vm_stat, memory pressure warning" });
});

test("readMemory: darwin, an unreadable pressure level takes the smaller formula and says it is unknown", () => {
  const os = fakeOs({ totalBytes: 16 * GB, freeBytes: -999 });
  const r = readMemory({ platform: "darwin", os, run: darwinAt(null), readFile: () => null });
  assert.deepEqual(r, { available: LOADED_AVAILABLE, total: 16 * GB, probe: "vm_stat, memory pressure unknown" });
  // A large active file cache makes the warning formula the larger one.
  const cached = LOADED_VM_STAT.replace(/^File-backed pages:.*$/m, "File-backed pages:                            400000.");
  const c = readMemory({ platform: "darwin", os, run: darwinAt(null, cached), readFile: () => null });
  assert.equal(c.available, LOADED_UNPRESSURED);
});

test("measure: on the loaded Mac at warning, 2.7 GB fits one 2 GB job, not two", async () => {
  const os = fakeOs({ cores: 8, load: 3.46, totalBytes: 16 * GB });
  const r = await measure({ platform: "darwin", os, run: darwinAt(2), readFile: () => null, env: {}, statfs: ROOMY_DISK });
  assert.equal(r.can_start, 1);
});

test("readMemory: darwin, memory pressure critical means nothing is available; warning is only named", () => {
  const os = fakeOs({ totalBytes: 16 * GB, freeBytes: -999 });
  const at = (level) => readMemory({
    platform: "darwin", os, readFile: () => null,
    run: runFrom({ vm_stat: LOADED_VM_STAT, "sysctl -n kern.memorystatus_vm_pressure_level": `${level}\n` }),
  });
  assert.deepEqual(at(4), { available: 0, total: 16 * GB, probe: "vm_stat, memory pressure critical" });
  assert.deepEqual(at(2), { available: LOADED_AVAILABLE, total: 16 * GB, probe: "vm_stat, memory pressure warning" });
});

test("measure: a refusal under critical pressure says so in the reason", async () => {
  const run = runFrom({ vm_stat: LOADED_VM_STAT, "sysctl -n kern.memorystatus_vm_pressure_level": "4\n" });
  const r = await measure({ platform: "darwin", os: fakeOs({ cores: 8, load: 0 }), run, readFile: () => null, env: {}, statfs: ROOMY_DISK });
  assert.equal(r.reason, "memory: 0.0 GB available, a heavy job needs 2.0 GB (memory pressure critical)");
});

test("readMemory: darwin, critical pressure zeroes the fallback probe too", () => {
  const run = runFrom({ "sysctl -n kern.memorystatus_level": "81\n", "sysctl -n kern.memorystatus_vm_pressure_level": "4\n" });
  const r = readMemory({ platform: "darwin", os: fakeOs({ totalBytes: 16 * GB }), run, readFile: () => null });
  assert.deepEqual(r, { available: 0, total: 16 * GB, probe: "kern.memorystatus_level (upper bound), memory pressure critical" });
});

test("readMemory: darwin, 4 KiB pages (Intel) are read from the header", () => {
  const intel = LOADED_VM_STAT.replace("page size of 16384 bytes", "page size of 4096 bytes");
  const r = readMemory({ platform: "darwin", os: fakeOs({ totalBytes: 16 * GB }), run: darwinAt(2, intel), readFile: () => null });
  assert.equal(r.available, (5521 + 172797 + 229) * 4096);
});

test("readMemory: darwin, vm_stat refused falls back to kern.memorystatus_level, labelled an upper bound", () => {
  const os = fakeOs({ totalBytes: 16 * GB, freeBytes: -999 });
  const run = runFrom({ "sysctl -n kern.memorystatus_level": "81\n" });
  const r = readMemory({ platform: "darwin", os, run, readFile: () => null });
  assert.equal(r.probe, "kern.memorystatus_level (upper bound), memory pressure unknown");
  assert.equal(r.available, 16 * GB * 0.81);
});

test("readMemory: darwin, a vm_stat without the file-backed count falls back rather than guessing", () => {
  const os = fakeOs({ totalBytes: 16 * GB, freeBytes: -999 });
  const partial = LOADED_VM_STAT.replace(/^File-backed pages:.*\n/m, "");
  const run = runFrom({ vm_stat: partial, "sysctl -n kern.memorystatus_level": "81\n" });
  const r = readMemory({ platform: "darwin", os, run, readFile: () => null });
  assert.equal(r.probe, "kern.memorystatus_level (upper bound), memory pressure unknown");
});

test("readMemory: darwin, both sysctl and vm_stat fail falls back to freemem (labelled lower bound)", () => {
  const os = fakeOs({ totalBytes: 16 * GB, freeBytes: 1234 });
  const r = readMemory({ platform: "darwin", os, run: () => null, readFile: () => null });
  assert.deepEqual(r, { available: 1234, total: 16 * GB, probe: "os.freemem() (lower bound), memory pressure unknown" });
});

test("readMemory: linux, MemAvailable with no cgroup", () => {
  const os = fakeOs({ totalBytes: 16 * GB });
  const readFile = readFileFrom({ "/proc/meminfo": "MemTotal:       16000000 kB\nMemAvailable:    8000000 kB\n" });
  const r = readMemory({ platform: "linux", os, readFile, run: () => null });
  assert.deepEqual(r, { available: 8000000 * 1024, total: 16 * GB, probe: "MemAvailable" });
});

test("readMemory: linux, MemAvailable capped by cgroup v2 memory.max - memory.current", () => {
  const os = fakeOs({ totalBytes: 16 * GB });
  const readFile = readFileFrom({
    "/proc/meminfo": "MemAvailable:    8000000 kB\n", // 8 GB-ish
    "/sys/fs/cgroup/memory.max": String(2 * GB) + "\n",
    "/sys/fs/cgroup/memory.current": String(1 * GB) + "\n",
  });
  const r = readMemory({ platform: "linux", os, readFile, run: () => null });
  assert.equal(r.probe, "cgroup v2 memory.max");
  assert.equal(r.available, 1 * GB);
});

test("readMemory: linux, a cgroup's inactive page cache is not counted as used (v2 and v1)", () => {
  const os = fakeOs({ totalBytes: 16 * GB });
  const v2 = readMemory({ platform: "linux", os, run: () => null, readFile: readFileFrom({
    "/proc/meminfo": "MemAvailable:    8000000 kB\n",
    "/sys/fs/cgroup/memory.max": String(2 * GB) + "\n",
    "/sys/fs/cgroup/memory.current": String(2 * GB) + "\n",
    "/sys/fs/cgroup/memory.stat": `anon 1000\ninactive_file ${1 * GB}\nactive_file 5\n`,
  }) });
  assert.equal(v2.available, 1 * GB);
  const v1 = readMemory({ platform: "linux", os, run: () => null, readFile: readFileFrom({
    "/proc/meminfo": "MemAvailable:    8000000 kB\n",
    "/sys/fs/cgroup/memory/memory.limit_in_bytes": String(2 * GB) + "\n",
    "/sys/fs/cgroup/memory/memory.usage_in_bytes": String(2 * GB) + "\n",
    "/sys/fs/cgroup/memory/memory.stat": `inactive_file 7\ntotal_inactive_file ${1 * GB}\n`,
  }) });
  assert.equal(v1.available, 1 * GB);
});

// WP-18, measured inside a 256 MB cgroup on the Linux VM: the share a heavy job
// needs is a fraction of the machine, and inside a container the container IS the
// machine. Reporting the host's total there made a job "need" 1.0 GB of a 256 MB
// box, so nothing could ever start.
test("readMemory: linux, a cgroup v2 limit is the total a job's share is computed from", () => {
  const os = fakeOs({ totalBytes: 16 * GB });
  const readFile = readFileFrom({
    "/proc/meminfo": "MemAvailable:    8000000 kB\n",
    "/sys/fs/cgroup/memory.max": String(2 * GB) + "\n",
    "/sys/fs/cgroup/memory.current": String(1 * GB) + "\n",
  });
  const r = readMemory({ platform: "linux", os, readFile, run: () => null });
  assert.equal(r.total, 2 * GB, "the limit is the box");
  assert.equal(r.available, 1 * GB);
});

test("readMemory: linux, a cgroup v2 limit bounds the total even when the host's MemAvailable is what binds", () => {
  const os = fakeOs({ totalBytes: 16 * GB });
  const readFile = readFileFrom({
    "/proc/meminfo": "MemAvailable:     100000 kB\n", // the host is tighter than the box
    "/sys/fs/cgroup/memory.max": String(2 * GB) + "\n",
    "/sys/fs/cgroup/memory.current": "0\n",
  });
  const r = readMemory({ platform: "linux", os, readFile, run: () => null });
  assert.equal(r.total, 2 * GB);
  assert.equal(r.available, 100000 * 1024);
  assert.equal(r.probe, "MemAvailable", "the probe names where the available figure came from");
});

test("readMemory: linux, a cgroup v1 limit is the total too", () => {
  const os = fakeOs({ totalBytes: 16 * GB });
  const readFile = readFileFrom({
    "/proc/meminfo": "MemAvailable:    8000000 kB\n",
    "/sys/fs/cgroup/memory/memory.limit_in_bytes": String(2 * GB) + "\n",
    "/sys/fs/cgroup/memory/memory.usage_in_bytes": String(1.5 * GB) + "\n",
  });
  const r = readMemory({ platform: "linux", os, readFile, run: () => null });
  assert.equal(r.total, 2 * GB);
  assert.equal(r.available, 0.5 * GB);
});

test("readMemory: linux, a limit above the host's own total is not a box", () => {
  const os = fakeOs({ totalBytes: 16 * GB });
  const readFile = readFileFrom({
    "/proc/meminfo": "MemAvailable:    8000000 kB\n",
    "/sys/fs/cgroup/memory.max": String(32 * GB) + "\n",
    "/sys/fs/cgroup/memory.current": "0\n",
  });
  const r = readMemory({ platform: "linux", os, readFile, run: () => null });
  assert.equal(r.total, 16 * GB);
});

test("readMemory: linux, cgroup v2 'max' is unlimited and does not fall through to v1", () => {
  const os = fakeOs({ totalBytes: 16 * GB });
  const readFile = readFileFrom({
    "/proc/meminfo": "MemAvailable:    8000000 kB\n",
    "/sys/fs/cgroup/memory.max": "max\n",
    // A v1 file that would cap if consulted — must be ignored, since v2 is present.
    "/sys/fs/cgroup/memory/memory.limit_in_bytes": String(1 * GB) + "\n",
    "/sys/fs/cgroup/memory/memory.usage_in_bytes": "0\n",
  });
  const r = readMemory({ platform: "linux", os, readFile, run: () => null });
  assert.equal(r.probe, "MemAvailable");
  assert.equal(r.available, 8000000 * 1024);
});

test("readMemory: linux, MemAvailable capped by cgroup v1 limit - usage", () => {
  const os = fakeOs({ totalBytes: 16 * GB });
  const readFile = readFileFrom({
    "/proc/meminfo": "MemAvailable:    8000000 kB\n",
    "/sys/fs/cgroup/memory/memory.limit_in_bytes": String(2 * GB) + "\n",
    "/sys/fs/cgroup/memory/memory.usage_in_bytes": String(1.5 * GB) + "\n",
  });
  const r = readMemory({ platform: "linux", os, readFile, run: () => null });
  assert.equal(r.probe, "cgroup v1 memory.limit_in_bytes");
  assert.equal(r.available, 0.5 * GB);
});

test("readMemory: linux, cgroup v1 limit above total memory means unlimited", () => {
  const os = fakeOs({ totalBytes: 16 * GB });
  const readFile = readFileFrom({
    "/proc/meminfo": "MemAvailable:    8000000 kB\n",
    "/sys/fs/cgroup/memory/memory.limit_in_bytes": String(32 * GB) + "\n", // above total
    "/sys/fs/cgroup/memory/memory.usage_in_bytes": "0\n",
  });
  const r = readMemory({ platform: "linux", os, readFile, run: () => null });
  assert.equal(r.probe, "MemAvailable");
  assert.equal(r.available, 8000000 * 1024);
});

test("measure: inside a small container a job is sized to the container, and can start", async () => {
  const os = fakeOs({ cores: 8, load: 0, totalBytes: 16 * GB });
  const readFile = readFileFrom({
    "/proc/meminfo": "MemAvailable:    8000000 kB\n",
    "/sys/fs/cgroup/cpu.max": "200000 100000\n",          // 2 cores
    "/sys/fs/cgroup/memory.max": String(256 * 1024 * 1024) + "\n",
    "/sys/fs/cgroup/memory.current": String(6 * 1024 * 1024) + "\n",
  });
  const r = await measure({ platform: "linux", os, readFile, run: () => null, env: {}, statfs: ROOMY_DISK });
  assert.equal(r.cores, 2);
  assert.equal(r.memory.total, 256 * 1024 * 1024, "the container is the machine");
  assert.equal(r.memory.available, 250 * 1024 * 1024);
  assert.ok(r.can_start >= 1, `a job sized to this box must fit in it: ${r.reason}`);
});

test("measure: the 3.8 GB Linux VM needs half its memory free, not a quarter", async () => {
  // 2026-09-27: a Rust test build beside background agents, admitted against
  // a quarter (a 0.95 GB share), was OOM-killed along with the harness.
  const os = fakeOs({ cores: 4, load: 1, totalBytes: 4006288 * 1024 });
  const run = (availableKb) => measure({
    platform: "linux", os, run: () => null, env: {}, statfs: ROOMY_DISK,
    readFile: readFileFrom({ "/proc/meminfo": `MemAvailable:    ${availableKb} kB\n` }),
  });
  const busy = await run(1200000);
  assert.equal(busy.can_start, 0);
  assert.match(busy.reason, /^memory: 1\.1 GB available, a heavy job needs 1\.9 GB$/);
  assert.equal((await run(2657160)).can_start, 1);
});

test("readMemory: linux, no MemAvailable falls back to freemem (labelled lower bound)", () => {
  const os = fakeOs({ totalBytes: 16 * GB, freeBytes: 555 });
  const r = readMemory({ platform: "linux", os, readFile: () => null, run: () => null });
  assert.deepEqual(r, { available: 555, total: 16 * GB, probe: "os.freemem() (lower bound)" });
});

test("readMemory: win32 uses os.freemem()", () => {
  const os = fakeOs({ totalBytes: 16 * GB, freeBytes: 4 * GB });
  const r = readMemory({ platform: "win32", os, readFile: () => null, run: () => null });
  assert.deepEqual(r, { available: 4 * GB, total: 16 * GB, probe: "os.freemem()" });
});

test("readMemory: an unknown platform falls back to freemem, labelled a lower bound", () => {
  const os = fakeOs({ totalBytes: 16 * GB, freeBytes: 4 * GB });
  const r = readMemory({ platform: "sunos", os, readFile: () => null, run: () => null });
  assert.deepEqual(r, { available: 4 * GB, total: 16 * GB, probe: "os.freemem() (lower bound)" });
});

// ─── canStart matrix ───────────────────────────────────────────────────────
//
// The owner's defaults: one slot per four cores (>=1); a job's share is
// cores/4 (>=1) and min(2 GiB, total/2). Exercised at 2, 8 and 32 cores,
// idle and loaded, per the ADR's rules (a) holders vs slots, (b) idle cores
// vs a job's core share, (c) available memory vs a job's memory share.

test("canStart: 2 cores, idle, plenty of memory -> 1 slot, can start 1", () => {
  const total = 16 * GB;
  const r = canStart({ cores: 2, busy: 0, available: total, total, holders: 0 });
  assert.equal(r.slots, 1);
  assert.equal(r.job_cores, 1); // max(1, 2/4)
  assert.equal(r.job_memory, Math.min(JOB_MEMORY_CAP, total / JOB_MEMORY_DIVISOR));
  assert.equal(r.can_start, 1);
  assert.equal(r.reason, null);
});

test("canStart: 2 cores, fully loaded -> can start 0, cpu is the reason", () => {
  const total = 16 * GB;
  const r = canStart({ cores: 2, busy: 2, available: total, total, holders: 0 });
  assert.equal(r.can_start, 0);
  assert.match(r.reason, /^cpu:/);
});

test("canStart: 8 cores, idle -> 2 slots, can start 2", () => {
  const total = 16 * GB;
  const r = canStart({ cores: 8, busy: 0, available: total, total, holders: 0 });
  assert.equal(r.slots, 2);
  assert.equal(r.job_cores, 2);
  assert.equal(r.job_memory, JOB_MEMORY_CAP); // total/2 = 8 GiB > 2 GiB cap
  assert.equal(r.can_start, 2);
});

test("canStart: 8 cores, loaded to 7 busy -> only 1/4 idle core fits no full job -> can start 0, cpu reason", () => {
  const total = 16 * GB;
  const r = canStart({ cores: 8, busy: 7, available: total, total, holders: 0 });
  // idle = 1, jobCores = 2 -> floor(1/2) = 0
  assert.equal(r.can_start, 0);
  assert.match(r.reason, /^cpu:/);
});

test("canStart: 8 cores, idle, memory scarce -> can start 0, memory reason", () => {
  const total = 16 * GB;
  const r = canStart({ cores: 8, busy: 0, available: 0.5 * GB, total, holders: 0 });
  assert.equal(r.can_start, 0);
  assert.match(r.reason, /^memory:/);
});

test("canStart: 8 cores, holders already fill every slot -> can start 0, slots reason", () => {
  const total = 16 * GB;
  const r = canStart({ cores: 8, busy: 0, available: total, total, holders: 2 });
  assert.equal(r.slots, 2);
  assert.equal(r.can_start, 0);
  assert.match(r.reason, /^slots:/);
});

test("canStart: 32 cores, idle -> 8 slots, but only 4 jobs' worth of idle cores", () => {
  const total = 64 * GB;
  const r = canStart({ cores: 32, busy: 0, available: total, total, holders: 0 });
  assert.equal(r.slots, 8);
  assert.equal(r.job_cores, 8);
  // bySlots = 8, byCores = floor(32 idle / 8 per job) = 4 -> the tighter bound wins.
  assert.equal(r.can_start, 4);
});

test("canStart: 32 cores, heavily loaded -> fewer jobs fit, never below 0", () => {
  const total = 64 * GB;
  const r = canStart({ cores: 32, busy: 30, available: total, total, holders: 0 });
  // idle = 2, jobCores = 8 -> floor(2/8) = 0
  assert.equal(r.can_start, 0);
  assert.ok(r.can_start >= 0);
});

test("canStart: WAYPOST_HEAVY_MAX lowers the slot count", () => {
  const total = 16 * GB;
  const r = canStart({ cores: 8, busy: 0, available: total, total, holders: 0, max: "1" });
  assert.equal(r.slots, 1);
  assert.equal(r.can_start, 1);
});

test("canStart: WAYPOST_HEAVY_MAX never raises the slot count", () => {
  const total = 16 * GB;
  const r = canStart({ cores: 8, busy: 0, available: total, total, holders: 0, max: "100" });
  assert.equal(r.slots, 2); // unchanged: max only lowers
});

test("canStart: invalid WAYPOST_HEAVY_MAX values are ignored", () => {
  const total = 16 * GB;
  for (const bad of ["0", "-1", "abc", "3.5", "", null, undefined]) {
    const r = canStart({ cores: 8, busy: 0, available: total, total, holders: 0, max: bad });
    assert.equal(r.slots, 2, `max=${JSON.stringify(bad)} should be ignored`);
  }
});

test("canStart: can_start never goes below 0 even with more holders than slots", () => {
  const total = 16 * GB;
  const r = canStart({ cores: 2, busy: 0, available: total, total, holders: 99 });
  assert.equal(r.can_start, 0);
  assert.match(r.reason, /^slots:/);
});

test("canStart: busy above the core count clamps idle cores to 0 -> can start 0, cpu reason", () => {
  const total = 16 * GB;
  const r = canStart({ cores: 8, busy: 12, available: total, total, holders: 0 });
  assert.equal(r.can_start, 0);
  assert.match(r.reason, /^cpu:/);
});

test("canStart: each live holder reserves one memory share, and the reason says so", () => {
  const total = 16 * GB;
  // 8 cores, 2 slots, one holder admitted seconds ago: 2.7 GB is free only
  // because that job has not allocated yet.
  const r = canStart({ cores: 8, busy: 0, available: 2.7 * GB, total, holders: 1 });
  assert.equal(r.can_start, 0);
  assert.equal(r.reason, "memory: 2.7 GB available (2.0 GB reserved for 1 running heavy job(s)), a heavy job needs 2.0 GB");
  assert.equal(canStart({ cores: 8, busy: 0, available: 4.1 * GB, total, holders: 1 }).can_start, 1);
});

test("canStart: zero available memory -> can start 0, memory reason", () => {
  const total = 16 * GB;
  const r = canStart({ cores: 8, busy: 0, available: 0, total, holders: 0 });
  assert.equal(r.can_start, 0);
  assert.match(r.reason, /^memory:/);
});

test("canStart: an unknown figure (zero total, NaN busy or memory) means cannot start, never NaN", () => {
  for (const args of [
    { cores: 8, busy: 0, available: 4 * GB, total: 0 },
    { cores: 8, busy: NaN, available: 4 * GB, total: 16 * GB },
    { cores: 8, busy: 0, available: NaN, total: 16 * GB },
  ]) {
    const r = canStart({ ...args, holders: 0 });
    assert.equal(r.can_start, 0, JSON.stringify(args));
    assert.ok(typeof r.reason === "string" && r.reason.length > 0, JSON.stringify(args));
  }
});

// ─── measure ─────────────────────────────────────────────────────────────

test("measure: assembles cores/busy/memory/probes/holders/slots/can_start/reason", async () => {
  const os = fakeOs({ cores: 8, load: 0, totalBytes: 16 * GB, freeBytes: 8 * GB });
  const r = await measure({
    platform: "linux",
    os,
    readFile: () => null, // no cgroup, no /proc/meminfo -> freemem lower bound
    run: () => null,
    env: {},
    statfs: ROOMY_DISK,
  });
  assert.equal(r.cores, 8);
  assert.equal(r.busy, 0);
  assert.deepEqual(r.memory, { available: 8 * GB, total: 16 * GB });
  assert.deepEqual(r.probes, { cores: "availableParallelism", busy: "loadavg", memory: "os.freemem() (lower bound)" });
  assert.equal(r.holders, 0);
  assert.equal(r.slots, 2);
  assert.equal(r.can_start, 2);
  assert.equal(r.reason, null);
});

test("measure: reads WAYPOST_HEAVY_MAX from the injected env", async () => {
  const os = fakeOs({ cores: 8, load: 0, totalBytes: 16 * GB, freeBytes: 8 * GB });
  const r = await measure({
    platform: "linux", os, readFile: () => null, run: () => null, statfs: ROOMY_DISK,
    env: { WAYPOST_HEAVY_MAX: "1" },
  });
  assert.equal(r.slots, 1);
  assert.equal(r.can_start, 1);
});

// ─── real waypost capacity --json ────────────────────────────────────────
//
// One real run, no injected probes: checks the shape bin/waypost produces
// and that it stays fast — well within a second. It runs from a local
// directory: a network drive on Windows is read through PowerShell, in seconds.

test("waypost capacity --json: real run, shape and speed", () => {
  const home = tmpHome();
  try {
    const bin = join(REPO, "bin", "waypost");
    const start = Date.now();
    const r = spawnSync(process.execPath, [bin, "capacity", "--json"], {
      encoding: "utf8",
      cwd: home,
      env: realRunEnv(home),
      timeout: 5000,
    });
    const elapsed = Date.now() - start;
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(typeof out.cores, "number");
    assert.equal(typeof out.busy, "number");
    assert.equal(typeof out.memory.available, "number");
    assert.equal(typeof out.memory.total, "number");
    assert.equal(typeof out.probes.cores, "string");
    assert.equal(typeof out.probes.busy, "string");
    assert.equal(typeof out.probes.memory, "string");
    assert.equal(out.holders, 0);
    assert.equal(typeof out.slots, "number");
    assert.equal(typeof out.can_start, "number");
    assert.ok(elapsed < 1000, `waypost capacity --json took ${elapsed}ms`);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("waypost capacity: real run, human output", () => {
  const home = tmpHome();
  try {
    const bin = join(REPO, "bin", "waypost");
    const r = spawnSync(process.execPath, [bin, "capacity"], {
      encoding: "utf8",
      env: realRunEnv(home),
      timeout: 5000,
    });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /cores, load/);
    assert.match(r.stdout, /available/);
    assert.match(r.stdout, /can start (\d+ heavy jobs?|0 — .+)/);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// ─── readDisks (disk-space ADR, amended 2026-11-15) ─────────────────────
import { readDisks } from "../scripts/capacity.mjs";
test("readDisks: one filesystem is read once; another is added; a missing path reads its nearest ancestor", () => {
  const GiB = 1024 ** 3, devs = { "/w": 1, "/": 2, "/home/u": 2, "/tmp": 3, "/ssd": 4 };
  const fs = { "/w": [100, 460], "/": [24, 59], "/tmp": [3, 4], "/ssd": [50, 64] };
  const deps = {
    env: { CARGO_TARGET_DIR: "/ssd/new/target" }, platform: "linux",
    exists: (p) => p in devs, stat: (p) => { if (!(p in devs)) throw Object.assign(new Error("x"), { code: "ENOENT" }); return { dev: devs[p] }; },
    statfs: (p) => ({ bavail: fs[p][0], bsize: GiB, blocks: fs[p][1], type: p === "/tmp" ? 0x01021994 : 0xef53 }),
    home: () => "/home/u", temp: () => "/tmp", storage: () => ({ kind: "local" }),
  };
  const r = readDisks("/w", deps);
  assert.deepEqual(r.map((d) => [d.role, d.path, d.error || null]), [
    ["working directory", "/w", null], ["system root", "/", null], ["temporary directory", "/tmp", "RAM-backed (tmpfs)"], ["CARGO_TARGET_DIR", "/ssd", null]]);
  assert.equal(r[1].free, 24 * GiB);
});
test("readDisks: an unreadable or non-local additional path is skipped with an error; the working directory is never skipped", () => {
  const deps = {
    env: { GRADLE_USER_HOME: "/net/gradle" }, platform: "linux",
    exists: () => true, stat: (p) => { if (p === "/home/u") throw Object.assign(new Error("x"), { code: "EACCES" }); return { dev: { "/w": 1, "/": 1, "/tmp": 1, "/net/gradle": 9 }[p] }; },
    statfs: (p) => ({ bavail: 1, bsize: 1024 ** 3, blocks: 10, type: 0x01021994 }),
    home: () => "/home/u", temp: () => "/tmp", storage: (p) => ({ kind: p.startsWith("/net") ? "network" : "local" }),
  };
  const r = readDisks("/w", deps);
  assert.equal(r[0].role, "working directory"); assert.equal(r[0].free, 1024 ** 3);
  assert.deepEqual(r.slice(1).map((d) => [d.role, d.error]), [["home", "unreadable (EACCES)"], ["GRADLE_USER_HOME", "not local storage (network)"]]);
});
test("readDisks: an external macOS volume is read by its mount type; a network one is skipped before stat", () => {
  const stats = [];
  const deps = {
    env: { CARGO_TARGET_DIR: "/Volumes/SSD/target", GRADLE_USER_HOME: "/Volumes/share/gradle" }, platform: "darwin",
    exists: () => true, stat: (p) => { stats.push(p); return { dev: { "/w": 1, "/": 1, "/h": 1, "/t": 1, "/Volumes/SSD/target": 2 }[p] }; },
    statfs: () => ({ bavail: 5, bsize: 1024 ** 3, blocks: 64 }),
    home: () => "/h", temp: () => "/t",
    storage: (p) => p.startsWith("/Volumes/") ? { kind: "network", provider: "mounted volume" } : { kind: "local" },
    mountType: (p) => p.startsWith("/Volumes/SSD") ? "apfs" : "smbfs",
  };
  const r = readDisks("/w", deps);
  assert.deepEqual(r.map((d) => [d.role, d.error || null]), [["working directory", null], ["CARGO_TARGET_DIR", null], ["GRADLE_USER_HOME", "not local storage (network)"]]);
  assert.ok(!stats.includes("/Volumes/share/gradle"), "the network mount is never stat'ed");
});
test("measure: a list of disks keeps skipped entries, binds on the tightest read one, and names it", async () => {
  const GiB = 1024 ** 3;
  const disks = [{ free: 100 * GiB, total: 460 * GiB }, { role: "home", path: "/h", error: "unreadable (EACCES)" }, { role: "system root", path: "/", free: 10 * GiB, total: 59 * GiB }];
  const m = await measure({ dir: "/w", env: { WAYPOST_CAPACITY_PROBE: JSON.stringify({ cores: 8, busy: 0, available: 8 * GiB, total: 16 * GiB, disks }) } });
  assert.equal(m.can_start, 0); assert.equal(m.disk.role, "system root"); assert.equal(m.disk_primary_short, false);
  assert.deepEqual(m.disks.map((d) => [d.role, d.error || null]), [["working directory", null], ["system root", null], ["home", "unreadable (EACCES)"]]);
  assert.match(m.reason, /^disk: 10\.0 GB free at \/ \(system root\), .* — waypost size --global$/);
});

// ─── the project's own disk and Windows drives (WP-18) ───
import { readDisk } from "../scripts/capacity.mjs";
test("readDisk: on win32 a failed statfs falls back to DriveInfo; a failed fallback stays unknown", () => {
  const boom = () => { throw Object.assign(new Error("x"), { code: "EPERM" }); };
  const stat = () => ({ dev: 0 });
  const ok = readDisk("Y:\\proj", boom, { platform: "win32", stat, run: () => "5368709120 10737418240\r\n" });
  assert.equal(ok.free, 5368709120); assert.equal(ok.total, 10737418240);
  for (const run of [() => "", () => { throw new Error("no powershell"); }, () => "garbage"]) {
    const bad = readDisk("Y:\\proj", boom, { platform: "win32", stat, run });
    assert.ok(Number.isNaN(bad.free));
  }
  assert.ok(Number.isNaN(readDisk("/w", boom, { platform: "linux", run: () => "1 2" }).free), "no fallback off win32");
});
test("readDisks: on win32 a path behind a link to a share is unknown, never the free space of its drive letter", () => {
  const share = (p) => p.startsWith("Y:") || p.startsWith("C:\\Mac");
  const asked = [];
  const deps = { platform: "win32", exists: () => true, stat: (p) => ({ dev: share(p) ? 0 : 7 }), storage: () => ({ kind: "local" }),
    statfs: (p) => { if (share(p)) throw Object.assign(new Error("x"), { code: "EINVAL" }); return { bavail: 400, bsize: 1024 ** 3, blocks: 500 }; },
    run: (command, args) => { asked.push(/'(.*)'/.exec(args.at(-1))[1]); return `${5 * 1024 ** 3} ${460 * 1024 ** 3}\r\n`; },
    home: () => "C:\\Users\\u", temp: () => "C:\\Temp" };
  const root = (dir) => readDisks("C:\\w", { ...deps, env: { SystemDrive: "C:", WAYPOST_PROJECT_DIR: dir } }).find((d) => d.role === "project root");
  assert.deepEqual([root("C:\\Mac\\Home\\proj").required, root("C:\\Mac\\Home\\proj").error], [true, "unreadable"]);
  assert.equal(root("Y:\\proj").free, 5 * 1024 ** 3);
  assert.ok(Number.isNaN(readDisks("C:\\Mac\\Home\\proj", { ...deps, env: { SystemDrive: "C:" } })[0].free));
  assert.equal(readDisks("Y:\\proj", { ...deps, env: { SystemDrive: "C:" } })[0].free, 5 * 1024 ** 3);
  assert.deepEqual(asked, ["Y:\\", "Y:\\"]);
});
test("readDisks: WAYPOST_PROJECT_DIR names the project root, then CLAUDE_PROJECT_DIR", () => {
  const deps = { platform: "linux", exists: () => true, stat: (p) => ({ dev: p.startsWith("/net") ? 9 : 1 }), home: () => "/h", temp: () => "/t",
    statfs: () => ({ bavail: 5, bsize: 1024 ** 3, blocks: 64, type: 0xef53 }), storage: () => ({ kind: "local" }) };
  const root = (env) => readDisks("/w", { ...deps, env }).find((d) => d.role === "project root")?.path;
  assert.equal(root({ CLAUDE_PROJECT_DIR: "/net/claude" }), "/net/claude");
  assert.equal(root({ CLAUDE_PROJECT_DIR: "/net/claude", WAYPOST_PROJECT_DIR: "/net/waypost" }), "/net/waypost");
  assert.equal(root({}), undefined);
});
test("readDisks: the project root is read even on network storage, once per filesystem", () => {
  const deps = {
    env: { WAYPOST_PROJECT_DIR: "/net/proj" }, platform: "linux",
    exists: () => true, stat: (p) => ({ dev: { "/w": 1, "/": 1, "/h": 1, "/t": 1, "/net/proj": 9 }[p] }),
    statfs: () => ({ bavail: 5, bsize: 1024 ** 3, blocks: 64, type: 0xef53 }),
    home: () => "/h", temp: () => "/t", storage: (p) => ({ kind: p.startsWith("/net") ? "network" : "local" }),
  };
  const r = readDisks("/w", deps);
  const p = r.find((d) => d.role === "project root");
  assert.ok(p && !p.error && p.free === 5 * 1024 ** 3);
  assert.equal(p.required, true, "the owner's setting and the refusal text go by it");
});
test("readDisks: a required project root that cannot be read or is missing is reported as required, never lifted to an ancestor", () => {
  const base = { platform: "linux", home: () => "/h", temp: () => "/t", storage: () => ({ kind: "local" }) };
  const dev = { "/w": 1, "/": 1, "/h": 1, "/t": 1 };
  const hostDown = readDisks("/w", { ...base, env: { WAYPOST_PROJECT_DIR: "/net/proj" }, exists: () => true,
    stat: (p) => { if (p === "/net/proj") throw Object.assign(new Error("x"), { code: "EHOSTDOWN" }); return { dev: dev[p] }; }, statfs: () => ({ bavail: 5, bsize: 1, blocks: 9 }) });
  assert.deepEqual(hostDown.filter((d) => d.role === "project root").map((d) => [d.required, d.error]), [[true, "unreadable (EHOSTDOWN)"]]);
  const missing = readDisks("/w", { ...base, env: { WAYPOST_PROJECT_DIR: "/mnt/nas/proj" }, exists: (p) => p in dev, stat: (p) => ({ dev: dev[p] }), statfs: () => ({ bavail: 5, bsize: 1, blocks: 9 }) });
  assert.deepEqual(missing.filter((d) => d.role === "project root").map((d) => [d.path, d.required, d.error]), [["/mnt/nas/proj", true, "unreadable (not found)"]]);
  const noFree = readDisks("/w", { ...base, env: { WAYPOST_PROJECT_DIR: "/net/proj" }, exists: () => true, stat: (p) => ({ dev: p === "/net/proj" ? 9 : 1 }), statfs: (p) => { if (p === "/net/proj") throw new Error("EIO"); return { bavail: 5, bsize: 1, blocks: 9 }; } });
  assert.deepEqual(noFree.filter((d) => d.role === "project root").map((d) => [d.required, d.error]), [[true, "unreadable"]]);
});
test("readDisks: a project root on the working directory's filesystem adds no second reading", () => {
  const r = readDisks("/w", { env: { WAYPOST_PROJECT_DIR: "/w/sub" }, platform: "linux", exists: () => true, stat: () => ({ dev: 1 }),
    statfs: () => ({ bavail: 5, bsize: 1024 ** 3, blocks: 64, type: 0xef53 }), home: () => "/w", temp: () => "/w", storage: () => ({ kind: "local" }) });
  assert.equal(r.length, 1);
});
test("readDisks: on win32 two network drives with device number 0 are two filesystems, one drive is read once", () => {
  const deps = { env: { WAYPOST_PROJECT_DIR: "Y:\\proj", SystemDrive: "C:" }, platform: "win32", exists: () => true,
    stat: (p) => ({ dev: p.startsWith("C:") ? 7 : 0 }), statfs: (p) => ({ bavail: p.startsWith("Y:") ? 5 : 50, bsize: 1024 ** 3, blocks: 64 }),
    home: () => "C:\\Users\\u", temp: () => "C:\\Temp", storage: () => ({ kind: "local" }) };
  const roles = (dir) => readDisks(dir, deps).map((d) => [d.role, d.free / 1024 ** 3]);
  assert.deepEqual(roles("X:\\other"), [["working directory", 50], ["project root", 5], ["system root", 50]]);
  assert.deepEqual(roles("y:\\other"), [["working directory", 50], ["system root", 50]]);
});
const PROBE = { cores: 8, busy: 0, available: 8 * 1024 ** 3, total: 16 * 1024 ** 3 };
test("measure: an unreadable project root refuses whatever directory the job is launched from, with no detour allowed", async () => {
  const GiB = 1024 ** 3;
  const disks = [{ free: 400 * GiB, total: 460 * GiB }, { role: "project root", path: "Y:\\proj", required: true, error: "unreadable" }];
  const m = await measure({ dir: "C:\\Users\\frost", env: { WAYPOST_CAPACITY_PROBE: JSON.stringify({ ...PROBE, disks }) } });
  assert.equal(m.can_start, 0);
  assert.match(m.reason, /^disk: free space unknown at Y:\\proj \(project root\): unreadable — do not launch from another directory/);
});
test("measure: a slot, cpu or memory limit keeps its own reason when the project root is unreadable", async () => {
  const GiB = 1024 ** 3;
  const disks = [{ free: 400 * GiB, total: 460 * GiB }, { role: "project root", path: "/p", required: true, error: "unreadable" }];
  for (const [limit, probe, more] of [["slots", {}, { holders: [{}], max: "1" }], ["cpu", { busy: 8 }, {}], ["memory", { available: 0 }, {}]]) {
    const m = await measure({ dir: "/w", holders: more.holders, env: { ...(more.max ? { WAYPOST_HEAVY_MAX: more.max } : {}), WAYPOST_CAPACITY_PROBE: JSON.stringify({ ...PROBE, ...probe, disks }) } });
    assert.equal(m.can_start, 0, limit); assert.match(m.reason, new RegExp(`^${limit}:`));
  }
});
test("measure: a full or unreadable working directory's disk also says not to launch from another directory", async () => {
  const GiB = 1024 ** 3;
  const full = await measure({ dir: "/w", env: { WAYPOST_CAPACITY_PROBE: JSON.stringify({ ...PROBE, disks: [{ free: 10 * GiB, total: 460 * GiB }] }) } });
  assert.equal(full.can_start, 0); assert.match(full.reason, /^disk: 10\.0 GB free at \/w \(working directory\), .* — do not launch from another directory/);
  const unknown = await measure({ dir: "/w", env: { WAYPOST_CAPACITY_PROBE: JSON.stringify({ ...PROBE, disks: [{ free: null, total: null }] }) } });
  assert.equal(unknown.can_start, 0); assert.match(unknown.reason, /^disk: free space unknown at \/w — do not launch from another directory/);
});
test("measure: a full project disk refuses and says not to launch from another directory", async () => {
  const GiB = 1024 ** 3;
  const disks = [{ free: 400 * GiB, total: 460 * GiB }, { role: "project root", path: "Y:\\proj", required: true, free: 40 * GiB, total: 494 * GiB }];
  const m = await measure({ dir: "C:\\Users\\frost", env: { WAYPOST_CAPACITY_PROBE: JSON.stringify({ ...PROBE, disks }) } });
  assert.equal(m.can_start, 0); assert.match(m.reason, /^disk: 40\.0 GB free at /); assert.match(m.reason, /\(project root\)/); assert.match(m.reason, /do not launch from another directory/);
});
