// Stall records and the standing --stall value (ADR "A heavy job that stops
// using CPU is killed…", Decisions 7 and 9). A record lives per host in the
// machine state directory, outside the slot table: the watchdog never writes
// into a slot record, and release stays the wrapper's own unlink.
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { machineStateDir } from "./lib.mjs";

export const STALL_KEEP_MS = 24 * 3600_000;

export const stallsDir = (host) => join(machineStateDir(), `stalls.${host}`);

export function writeStallRecord(host, id, rec) {
  const dir = stallsDir(host);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, `${id}.json`);
  writeFileSync(file, JSON.stringify({ v: 1, id, at: new Date().toISOString(), ...rec }, null, 2) + "\n", { mode: 0o600 });
  try { chmodSync(file, 0o600); } catch { /* best-effort */ }
  return file;
}

// Records younger than 24 h, newest first; anything unreadable is skipped.
export function readStallRecords(host, now = Date.now()) {
  const dir = stallsDir(host);
  let names;
  try { names = readdirSync(dir).filter((n) => n.endsWith(".json")); } catch { return []; }
  const out = [];
  for (const n of names) {
    try {
      const rec = JSON.parse(readFileSync(join(dir, n), "utf8"));
      if (rec && now - Date.parse(rec.at) < STALL_KEEP_MS) out.push({ ...rec, file: join(dir, n) });
    } catch { /* partial or corrupt */ }
  }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

// Called by a `run --heavy` claim under the slot lock, like stale slots.
export function sweepStallRecords(host, now = Date.now()) {
  const dir = stallsDir(host);
  let names;
  try { names = readdirSync(dir); } catch { return; }
  for (const n of names) {
    const f = join(dir, n);
    try { if (now - statSync(f).mtimeMs >= STALL_KEEP_MS) { unlinkSync(f); if (n.endsWith(".json")) { const t = f.replace(/\.json$/, ".txt"); if (existsSync(t)) unlinkSync(t); } } } catch { /* raced */ }
  }
}

// One line per record, for capacity / brief / status.
export function stallLine(rec) {
  const surv = rec.survivors && rec.survivors.length ? `; survivors: ${rec.survivors.map((s) => `${s.pid}(${s.state})`).join(" ")}` : "";
  return `${rec.at} ${rec.cause} — ${rec.command}${surv}${rec.resumed ? " (resumed)" : ""}`;
}

// The owner's standing value: { v:1, stall_ms } or { v:1, off:true }; null = default.
export function readStallSetting(host) {
  try {
    const v = JSON.parse(readFileSync(join(machineStateDir(), `stall.${host}.json`), "utf8"));
    if (v && v.off === true) return { off: true };
    return v && Number.isFinite(v.stall_ms) && v.stall_ms >= 30_000 ? { stall_ms: v.stall_ms } : null;
  } catch { return null; }
}

// The newest record of the last 24 h as one line, or "" — for brief and status.
export function latestStallLine(host) {
  const r = readStallRecords(host)[0];
  return r ? stallLine(r) : "";
}
