// Keep spawned watchdog helpers away from the developer's real machine state.
import "./env.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Watch, descendants, parseProcStat, parsePs, redact } from "../scripts/watchdog.mjs";
import { readStallRecords, sweepStallRecords, writeStallRecord } from "../scripts/stall-record.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const P = (pid, cpuMs, state = "S", key = `${pid}@a`) => ({ pid, ppid: 1, state, key, cpuMs, comm: "x" });
const S = (procs, out = "") => ({ ok: true, procs, out });

// A window of N identical quiet samples (plus the baseline one) is idle.
function drive(w, samples) { let v; samples.forEach((s, i) => { v = w.feed(s, i * 1000); }); return v; }
const mk = () => new Watch({ stallMs: 6000, sampleMs: 2000 }); // 3 steps

test("watch: no CPU, no output, no new process over a full window is idle", () => {
  assert.equal(drive(mk(), [S([P(1, 5)]), S([P(1, 5)]), S([P(1, 5)]), S([P(1, 5)]), S([P(1, 5)])]).idle, true);
});
test("watch: a window is not idle before it is full", () => {
  assert.equal(drive(mk(), [S([P(1, 5)]), S([P(1, 5)])]).idle, false);
});
test("watch: CPU above 10 ms/min of window keeps the job alive", () => {
  const w = new Watch({ stallMs: 60_000, sampleMs: 15_000 }); // 4 steps = 1 min
  const v = drive(w, [0, 1, 2, 3, 4, 5].map((i) => S([P(1, i * 5)])));
  assert.equal(v.idle, false);
});
test("watch: changing output, a new process, state R or an unknown sample each prevent idle", () => {
  const base = [S([P(1, 5)]), S([P(1, 5)]), S([P(1, 5)]), S([P(1, 5)])];
  assert.equal(drive(mk(), [...base, S([P(1, 5)], "1:1:9")]).idle, false, "output");
  assert.equal(drive(mk(), [...base, S([P(1, 5), P(2, 0)])]).idle, false, "new process");
  assert.equal(drive(mk(), [...base, S([P(1, 5, "R")])]).idle, false, "running");
  assert.equal(drive(mk(), [...base, { ok: false }]).idle, false, "unknown");
});
test("watch: a reused pid is a new process, an exiting child never lowers the gain", () => {
  const w = mk();
  const v = drive(w, [S([P(1, 5), P(2, 100)]), S([P(1, 5)]), S([P(1, 5)]), S([P(1, 5)]), S([P(1, 5)])]);
  assert.equal(v.idle, true);
  assert.equal(drive(mk(), [S([P(1, 5, "S", "1@a")]), S([P(1, 5, "S", "1@b")]), S([P(1, 5, "S", "1@b")]), S([P(1, 5, "S", "1@b")])]).idle, false);
});
test("watch: a gap over 2x the interval restarts the count; a stopped tree is not stalled", () => {
  const w = mk();
  [0, 2000, 4000, 6000].forEach((t) => w.feed(S([P(1, 5)]), t));
  assert.equal(w.feed(S([P(1, 5)]), 6000 + 60_000).idle, false, "after a pause");
  assert.equal(drive(mk(), [1, 2, 3, 4, 5].map(() => S([P(1, 5, "T")]))).idle, false, "all stopped");
});

test("parsers: ps rows and /proc stat rows", () => {
  const t = parsePs("  12   1 S    Tue Nov 24 18:44:20 2026 0:00.03 /bin/sleep\n  13  12 R+   Tue Nov 24 18:44:21 2026 1:02:03.50 node x\n");
  assert.equal(t.get(12).cpuMs, 30);
  assert.equal(t.get(13).cpuMs, (3600 + 120 + 3) * 1000 + 500);
  assert.equal(t.get(13).state, "R");
  const p = parseProcStat(5, "5 (a b) S 1 5 5 0 -1 4194304 1 0 0 0 7 3 2 1 20 0 1 0 999 1 1 18446744073709551615 0 0 0 0 0 0 0 0 0 0 0 0 17 0 0 0 0 0 0");
  assert.equal(p.comm, "a b");
  assert.equal(p.cpuMs, (7 + 3 + 2 + 1) * 10);
  assert.equal(p.key, "5@999");
  assert.deepEqual(descendants(new Map([[1, { pid: 1, ppid: 0 }], [2, { pid: 2, ppid: 1 }], [3, { pid: 3, ppid: 2 }], [9, { pid: 9, ppid: 8 }]]), 1).map((x) => x.pid), [1, 2, 3]);
});
test("redact: secrets out, argv truncated", () => {
  assert.match(redact("curl --token abc123 x"), /token \*\*\*/);
  assert.ok(redact("a".repeat(500)).length <= 301);
});

test("stall record: 0600, live for 24 h, swept after", () => {
  const home = mkdtempSync(join(tmpdir(), "wd-"));
  const prev = process.env.HOME; process.env.HOME = home;
  try {
    const file = writeStallRecord("h", "id1", { cause: "stalled", command: "sleep 1" });
    if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600); // no mode bits on Windows
    assert.equal(readStallRecords("h").length, 1);
    assert.equal(readStallRecords("h", Date.now() + 25 * 3600_000).length, 0);
    sweepStallRecords("h", Date.now() + 25 * 3600_000);
    assert.equal(existsSync(file), false);
  } finally { process.env.HOME = prev; rmSync(home, { recursive: true, force: true }); }
});

// ─── CLI, hermetic: own HOME and a fixed capacity probe ───
function heavy(args, extra = {}) {
  const home = mkdtempSync(join(tmpdir(), "wd-cli-"));
  const env = { ...process.env, HOME: home, WAYPOST_CAPACITY_PROBE: JSON.stringify({ cores: 8, busy: 0, available: 2 ** 34, total: 2 ** 34 }), WAYPOST_DISK_CHECK: "off", ...extra };
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [join(ROOT, "bin/waypost"), "run", "--heavy", ...args], { encoding: "utf8", env, timeout: 90_000 });
  return { ...r, home, ms: Date.now() - t0 };
}
const slots = (home) => { const d = join(home, ".local/state/waypost"); return readdirSync(d).filter((n) => n.startsWith("slots.")).flatMap((n) => readdirSync(join(d, n)).filter((f) => f.endsWith(".json"))); };

test("run --heavy: a hung job is killed, exit 124, block and record, slot freed", { skip: process.platform === "win32" }, () => {
  const r = heavy(["--stall", "6s", "--", "sleep", "300"]);
  try {
    assert.equal(r.status, 124, r.stderr);
    assert.match(r.stderr, /STALLED/);
    assert.ok(r.stderr.trim().split("\n").length <= 20);
    assert.deepEqual(slots(r.home), []);
    const dir = join(r.home, ".local/state/waypost");
    const sd = readdirSync(dir).find((n) => n.startsWith("stalls."));
    assert.equal(readdirSync(join(dir, sd)).length, 2);
    assert.match(readFileSync(join(dir, sd, readdirSync(join(dir, sd)).find((f) => f.endsWith(".json"))), "utf8"), /sleep 300/);
    assert.ok(r.ms < 30_000);
  } finally { rmSync(r.home, { recursive: true, force: true }); }
});
test("run --heavy: a CPU-busy job is not killed within 2x --stall", { skip: process.platform === "win32" }, () => {
  const busy = heavy(["--stall", "6s", "--", process.execPath, "-e", "const e=Date.now()+14000; while(Date.now()<e){}"]);
  assert.equal(busy.status, 0, busy.stderr);
});
test("run --heavy: a job with idle CPU but output to a file is not killed", { skip: process.platform === "win32" }, () => {
  const home = mkdtempSync(join(tmpdir(), "wd-out-"));
  const fd = openSync(join(home, "out.txt"), "w");
  const env = { ...process.env, HOME: home, WAYPOST_CAPACITY_PROBE: JSON.stringify({ cores: 8, busy: 0, available: 2 ** 34, total: 2 ** 34 }), WAYPOST_DISK_CHECK: "off" };
  const r = spawnSync(process.execPath, [join(ROOT, "bin/waypost"), "run", "--heavy", "--stall", "6s", "--", process.execPath, "-e",
    "const i=setInterval(()=>require('fs').writeSync(1,'x\\n'),3000); setTimeout(()=>{clearInterval(i)},14000)"], { stdio: ["ignore", fd, fd], env, timeout: 60_000 });
  closeSync(fd);
  try { assert.equal(r.status, 0, readFileSync(join(home, "out.txt"), "utf8")); } finally { rmSync(home, { recursive: true, force: true }); }
});
test("run --heavy: a child that ignores SIGTERM and lost its parent is killed, not reported gone", { skip: process.platform === "win32" }, () => {
  const marker = `wd-orphan-${process.pid}`;
  const script = `process.on('SIGTERM',()=>{}); setTimeout(()=>{},3e5); // ${marker}`;
  const r = heavy(["--stall", "6s", "--", "sh", "-c", `${JSON.stringify(process.execPath)} -e ${JSON.stringify(script)} & wait`]);
  try {
    assert.equal(r.status, 124, r.stderr);
    const left = spawnSync("pgrep", ["-f", marker], { encoding: "utf8" });
    assert.equal(left.stdout.trim(), "", `survivor: ${left.stdout} ${r.stderr}`);
    assert.doesNotMatch(r.stderr, /survivors/);
  } finally { spawnSync("pkill", ["-9", "-f", marker]); rmSync(r.home, { recursive: true, force: true }); }
});
test("run --heavy: --max-time kills a busy job as overrun; a harness cannot weaken the watchdog", { skip: process.platform === "win32" }, () => {
  const over = heavy(["--max-time", "5s", "--", "sh", "-c", "while :; do :; done"]);
  assert.equal(over.status, 124);
  assert.match(over.stderr, /OVERRAN/);
  const off = heavy(["--stall", "off", "--", "true"], { WAYPOST_HARNESS: "claude", CLAUDECODE: "1" });
  assert.equal(off.status, 2, off.stderr);
});
