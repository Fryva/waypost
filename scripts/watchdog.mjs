// The heavy-job watchdog (ADR "A heavy job that stops using CPU is killed with
// its diagnostics, and the agent is told"; spec "Heavy-job watchdog contracts").
// Pure classifier, asynchronous samplers and the kill sequence for the job
// `waypost run --heavy` started. It never touches the job's stdio and never
// signals a process group: only the sampled set and, on Linux, the job's scope.
import { execFile } from "node:child_process";
import { fstatSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { platform } from "node:os";

export const SAMPLE_MS = 15_000;
export const DEFAULT_STALL_MS = 5 * 60_000;
export const IDLE_MS_PER_MIN = 10; // CPU gain below this per minute of window = idle (ADR Decision 3)
export const TERM_GRACE_MS = 10_000;
export const GONE_WAIT_MS = 10_000;
const CLK_TCK = 100; // ticks per second on every Linux Waypost supports

// A hard bound: execFile's own timeout waits for the child to close, and a
// child that ignores SIGTERM (or sits in D state) would hold the caller.
function run(cmd, args, timeout) {
  return new Promise((res) => {
    let child = null;
    const timer = setTimeout(() => { try { child && child.kill("SIGKILL"); } catch {} res(null); }, timeout + 500);
    timer.unref();
    try {
      child = execFile(cmd, args, { encoding: "utf8", timeout, killSignal: "SIGKILL", maxBuffer: 16 << 20, env: { ...process.env, LC_ALL: "C" } },
        (err, stdout) => { clearTimeout(timer); res(err ? null : stdout); });
    } catch { clearTimeout(timer); res(null); }
  });
}
const bounded = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms).unref())]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); // referenced: the kill sequence must keep Node alive

// ─── process table: Map(pid → { pid, ppid, state, key, cpuMs, comm }) ───
// `key` is pid plus start identity, so a reused pid is a different process.
// null means "unknown" (never idle); Windows has no table here.
function psCpuMs(t) { // [[dd-]hh:]mm:ss[.cc]
  const m = String(t).match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  return Math.round((((+(m[1] || 0)) * 24 + +(m[2] || 0)) * 60 + +m[3]) * 60_000 + +m[4] * 1000) ;
}

export function parsePs(text) {
  const t = new Map();
  for (const line of String(text).split("\n")) {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(\S+)\s*(.*)$/);
    if (!m) continue;
    const cpuMs = psCpuMs(m[5]);
    if (cpuMs == null) continue;
    t.set(+m[1], { pid: +m[1], ppid: +m[2], state: m[3][0], key: `${m[1]}@${m[4].replace(/\s+/g, " ")}`, cpuMs, comm: m[6].trim() });
  }
  return t.size ? t : null;
}

export function parseProcStat(pid, text) {
  const s = String(text);
  const open = s.indexOf("("), close = s.lastIndexOf(")");
  if (open < 0 || close < open) return null;
  const f = s.slice(close + 2).split(" "); // f[0] = state (field 3)
  const n = (i) => Number(f[i - 3]);
  const [ppid, utime, stime, cutime, cstime, start] = [n(4), n(14), n(15), n(16), n(17), n(22)];
  if (![ppid, utime, stime, cutime, cstime, start].every(Number.isFinite)) return null;
  return { pid, ppid, state: f[0], key: `${pid}@${start}`, cpuMs: Math.round((utime + stime + cutime + cstime) * 1000 / CLK_TCK), comm: s.slice(open + 1, close) };
}

export async function readTable(os = platform()) {
  if (os === "win32") return null;
  if (os === "linux") return bounded(readProcTable(), 5000);
  return readPsTable();
}
async function readProcTable() {
  {
    let names;
    try { names = (await readdir("/proc")).filter((n) => /^\d+$/.test(n)); } catch { return null; }
    const t = new Map();
    await Promise.all(names.map(async (n) => {
      try { const p = parseProcStat(+n, await readFile(`/proc/${n}/stat`, "utf8")); if (p) t.set(p.pid, p); } catch { /* exited */ }
    }));
    return t.size ? t : null;
  }
}
async function readPsTable() {
  const out = await run("ps", ["-A", "-o", "pid=,ppid=,state=,lstart=,time=,comm="], 5000);
  return out == null ? null : parsePs(out);
}

export function descendants(table, root) {
  const kids = new Map();
  for (const p of table.values()) { if (!kids.has(p.ppid)) kids.set(p.ppid, []); kids.get(p.ppid).push(p); }
  const out = [], seen = new Set([root]);
  const stack = [root];
  while (stack.length) for (const c of kids.get(stack.pop()) || []) if (!seen.has(c.pid)) { seen.add(c.pid); out.push(c); stack.push(c.pid); }
  const self = table.get(root);
  return self ? [self, ...out] : out;
}

// ─── Linux scope: the job's own cgroup, never the wrapper's ───
export async function scopeOf(pid) {
  if (platform() !== "linux") return null;
  try {
    const own = (await readFile("/proc/self/cgroup", "utf8")).match(/^0::(.*)$/m);
    const job = (await readFile(`/proc/${pid}/cgroup`, "utf8")).match(/^0::(.*)$/m);
    if (!job || !job[1].endsWith(".scope") || (own && own[1] === job[1])) return null;
    return `/sys/fs/cgroup${job[1]}`;
  } catch { return null; }
}
async function scopeCpuMs(dir) {
  try { const m = (await bounded(readFile(`${dir}/cpu.stat`, "utf8"), 2000)).match(/^usage_usec (\d+)/m); return m ? Number(m[1]) / 1000 : null; } catch { return null; }
}
async function scopePids(dir) {
  try { return (await readFile(`${dir}/cgroup.procs`, "utf8")).split("\n").filter(Boolean).map(Number); } catch { return []; }
}

// Output of the job: a change in size or mtime of an inherited fd 1 or 2 that
// is a regular file or a FIFO (read-only fstat). A tty never counts.
export function outputSig() {
  const parts = [];
  for (const fd of [1, 2]) {
    try { const s = fstatSync(fd); if (s.isFile() || s.isFIFO()) parts.push(`${fd}:${s.size}:${s.mtimeMs}`); } catch { /* closed */ }
  }
  return parts.join("|");
}

// One sample: { ok, procs: [{key,pid,state,cpuMs,comm}], scopeMs, out }.
export async function sample(jobPid, scope = null) {
  const table = await readTable();
  if (!table || !table.get(jobPid)) return { ok: false };
  const procs = descendants(table, jobPid);
  const s = { ok: true, procs, scopeMs: null, scopeOnly: [], out: outputSig() };
  if (scope) {
    s.scopeMs = await scopeCpuMs(scope);
    if (s.scopeMs != null) {
      const inScope = new Set(await scopePids(scope));
      s.scopeOnly = [...inScope].filter((p) => table.has(p) && !procs.some((q) => q.pid === p)).map((p) => table.get(p));
    }
  }
  return s;
}

// ─── the classifier: pure, fed one sample at a time ───
export class Watch {
  constructor({ stallMs = DEFAULT_STALL_MS, sampleMs = SAMPLE_MS } = {}) {
    this.sampleMs = sampleMs;
    this.steps = Math.max(1, Math.ceil(stallMs / sampleMs));
    this.window = [];
    this.prev = null; // Map key → cpuMs
    this.prevScope = null;
    this.prevOut = null;
    this.lastT = null;
    this.idleSince = null;
  }
  // After the wrapper wrote its own notice to a shared stderr: that write is not the job's output.
  rebase() { this.prevOut = outputSig(); }
  // `t` is a monotonic millisecond reading. Returns { idle, rate } where idle
  // is true only for a full window with no activity of any kind.
  feed(s, t) {
    if (this.lastT != null && t - this.lastT > 2 * this.sampleMs) { this.window = []; this.prev = null; this.prevScope = null; this.prevOut = null; this.idleSince = null; }
    this.lastT = t;
    if (!s || !s.ok) { this.window.push({ unknown: true }); return this.verdict(t); }
    const procs = [...s.procs, ...(s.scopeOnly || [])];
    const first = this.prev == null;
    const cur = new Map();
    let gain = 0, fresh = false, busy = false, running = false;
    for (const p of procs) {
      cur.set(p.key, p.cpuMs);
      const was = this.prev ? this.prev.get(p.key) : undefined;
      if (was === undefined) { if (!first) { fresh = true; gain += p.cpuMs; } } else gain += Math.max(0, p.cpuMs - was);
      if (p.state === "R") busy = true;
      if (p.state !== "T" && p.state !== "t") running = true;
    }
    if (s.scopeMs != null) {
      const sg = this.prevScope == null ? 0 : Math.max(0, s.scopeMs - this.prevScope);
      gain = Math.max(gain, sg);
      this.prevScope = s.scopeMs;
    }
    const outChanged = this.prevOut != null && s.out !== this.prevOut;
    this.prev = cur; this.prevOut = s.out;
    this.window.push({ gain, active: fresh || busy || outChanged || !running, first });
    return this.verdict(t);
  }
  verdict(t) {
    if (this.window.length > this.steps) this.window.shift();
    const full = this.window.length >= this.steps;
    const gain = this.window.reduce((a, w) => a + (w.gain || 0), 0);
    const minutes = (this.steps * this.sampleMs) / 60_000;
    const rate = gain / minutes;
    const active = this.window.some((w) => w.unknown || w.active || w.first);
    const idle = full && !active && gain < IDLE_MS_PER_MIN * minutes;
    if (!idle) this.idleSince = null; else if (this.idleSince == null) this.idleSince = t;
    const last = this.window[this.window.length - 1];
    return { idle, rate, gain, recent: Boolean(last && !last.unknown && (last.active || last.gain > 0)) };
  }
}

// ─── kill: the sampled set and, on Linux, the scope ───
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
const signal = (pid, sig) => { try { process.kill(pid, sig); } catch { /* gone */ } };

// `set` is [{pid,key}] from the last samples. A pid is signalled only while its
// start identity still matches, whoever its parent is now: a child that lost its
// parent when the root died is still the job's. New children of a live member
// join the set; a reused pid never does.
export async function killJob(jobPid, set, scope, { grace = TERM_GRACE_MS, waitGone = GONE_WAIT_MS } = {}) {
  if (platform() === "win32") {
    await run("taskkill", ["/PID", String(jobPid), "/T", "/F"], 10_000);
    return { survivors: [] };
  }
  const known = new Map(set.map((p) => [p.pid, p.key]));
  let lastLive = [...known.keys()], blind = false;
  const refresh = async () => {
    let table = await readTable();
    if (!table) table = await readTable(); // one retry: an empty table must never mean "all gone"
    if (!table) { blind = true; return lastLive.filter(alive); }
    blind = false;
    const live = new Set([...known].filter(([pid, key]) => table.get(pid) && table.get(pid).key === key).map(([pid]) => pid));
    for (let grew = true; grew;) {
      grew = false;
      for (const p of table.values()) if (!known.has(p.pid) && live.has(p.ppid)) { known.set(p.pid, p.key); live.add(p.pid); grew = true; }
    }
    // Members of the job's own scope are the job's whatever their parent: a
    // setsid double fork never shows up as a descendant of the root.
    if (scope) for (const pid of await scopePids(scope)) live.add(pid);
    lastLive = [...live];
    return lastLive;
  };
  for (const pid of await refresh()) signal(pid, "SIGTERM");
  if (scope) for (const pid of await scopePids(scope)) signal(pid, "SIGTERM");
  const end = Date.now() + grace;
  while (Date.now() < end) { if (!(await refresh()).length) break; await sleep(250); }
  if ((await refresh()).length || blind) {
    let seen = new Set();
    for (let i = 0; i < 5; i++) { // freeze, then re-list until no new pid shows up
      const now = await refresh();
      for (const pid of now) signal(pid, "SIGSTOP");
      if (now.every((p) => seen.has(p))) break;
      seen = new Set(now);
    }
    const inScope = scope ? await scopePids(scope) : [];
    let scoped = false;
    if (scope) { try { await writeFile(`${scope}/cgroup.kill`, "1"); scoped = true; } catch { /* kernel < 5.14: signal the list */ } }
    if (!scoped) for (const pid of inScope) signal(pid, "SIGKILL");
    for (const pid of await refresh()) signal(pid, "SIGKILL");
    for (const pid of inScope) signal(pid, "SIGKILL");
  }
  const stop = Date.now() + waitGone;
  let left = [];
  while (Date.now() < stop) { left = (await refresh()).filter(alive); if (!left.length) break; await sleep(200); }
  const table = left.length && !blind ? await readTable() : null;
  return { survivors: left.map((pid) => ({ pid, state: table && table.get(pid) ? table.get(pid).state : "?" })) };
}

// ─── diagnostics (text, argv truncated and redacted) ───
export function redact(s, max = 300) {
  const r = String(s).replace(/((?:token|key|secret|passw(?:or)?d|auth|bearer)[\w-]*[=\s:]+)\S+/gi, "$1***").replace(/\/\/([^:\/\s]+):[^@\s]+@/g, "//$1:***@").replace(/\r?\n/g, " ⏎ ");
  return r.length > max ? `${r.slice(0, max)}…` : r;
}
export function treeLines(procs, top = 8) {
  return procs.slice().sort((a, b) => b.cpuMs - a.cpuMs).slice(0, top)
    .map((p) => `${p.pid} ${p.state} ${p.comm || ""} cpu=${p.cpuMs}ms`);
}
export async function diagnostics(procs) {
  const pids = procs.map((p) => p.pid);
  const lsof = pids.length ? await run("lsof", ["-b", "-w", "-n", "-P", "-p", pids.join(",")], 5000) : null;
  return `process tree:\n${treeLines(procs, 50).join("\n")}\n\nopen files:\n${lsof == null ? "(lsof unavailable or timed out)" : lsof.split("\n").slice(0, 400).join("\n")}\n`;
}
