// Disk readers for heavy-job admission (the disk-space ADR): split out of
// capacity.mjs, which re-exports readDisk and readDisks unchanged.
import { existsSync, statSync, statfsSync } from "node:fs";
import { posix, win32 } from "node:path";
import { homedir, tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { mountTypeOf, storageOf } from "./presence-storage.mjs";
import { sessionProject } from "./session-project.mjs";

// Free space on the filesystem holding `path` (the disk-space ADR): one
// statfs reading, never cached. An unreadable filesystem reads as NaN — the
// "cannot start" answer, never a silent pass.
export function readDisk(path = process.cwd(), statfs = statfsSync, { platform = process.platform, run = driveInfoRun, stat = statSync } = {}) {
  try {
    const s = statfs(path);
    return { free: Number(s.bavail) * Number(s.bsize), total: Number(s.blocks) * Number(s.bsize), path };
  } catch {
    // A mapped or shared drive (Y:) can refuse statfs yet answer
    // GetDiskFreeSpaceEx, which System.IO.DriveInfo calls. A failed fallback
    // stays NaN — the "cannot start" answer.
    const d = platform === "win32" ? driveInfo(path, run, stat) : null;
    return d ? { ...d, path } : { free: NaN, total: NaN, path };
  }
}

function driveInfoRun(command, args) {
  const r = spawnSync(command, args, { encoding: "utf8", timeout: 15000, windowsHide: true });
  return r.status === 0 ? String(r.stdout || "") : "";
}

// Letter drives only: DriveInfo does not take a UNC root. The drive must hold
// the path itself: C:\Mac\Home is a link to a share, and the free space of C:
// says nothing about it.
function driveInfo(path, run, stat) {
  const root = win32.parse(win32.resolve(path)).root;
  if (!/^[A-Za-z]:\\$/.test(root)) return null;
  try { if (stat(path).dev !== stat(root).dev) return null; } catch { return null; }
  let out = "";
  try {
    out = run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      `$d=[System.IO.DriveInfo]'${root}';"$($d.AvailableFreeSpace) $($d.TotalSize)"`]);
  } catch { return null; }
  const m = /^(\d+) (\d+)\s*$/.exec(String(out));
  return m && Number(m[2]) > 0 ? { free: Number(m[1]), total: Number(m[2]) } : null;
}

// Every filesystem a heavy job usually writes to (the disk-space ADR,
// amended 2026-11-15): the working directory first — always read, an
// unreadable one is "cannot start" — then the system root, home, the temp
// directory and the build-cache variables. An additional path is read at its
// nearest existing ancestor, once per filesystem (st_dev), and skipped with
// an `error` when it cannot be read, is not local storage, or is RAM-backed
// (tmpfs/ramfs, Linux only): it never refuses a job by being unreadable.
const RAM_FS = new Set([0x01021994, 0x858458f6]);
export function readDisks(dir = process.cwd(), {
  env = process.env, statfs = statfsSync, stat = statSync, exists = existsSync,
  home = homedir, temp = tmpdir, storage = storageOf, mountType = mountTypeOf, platform = process.platform, run = driveInfoRun,
  session = sessionProject,
} = {}) {
  const { dirname, parse, resolve } = platform === "win32" ? win32 : posix;
  // Windows reports device 0 for every network drive: the drive tells them apart.
  const fsOf = (path) => { const { dev } = stat(path); return dev || platform !== "win32" ? dev : parse(resolve(path)).root.toLowerCase(); };
  const primary = { role: "working directory", ...readDisk(dir, statfs, { platform, run, stat }) };
  const seen = new Set();
  try { seen.add(fsOf(dir)); } catch {}
  const out = [primary];
  const root = platform === "win32" ? (env.SystemDrive || "C:") + "\\" : "/";
  const extra = [["system root", root], ["home", () => home()], ["temporary directory", () => temp()],
    ...["CARGO_TARGET_DIR", "CARGO_HOME", "RUSTUP_HOME", "GRADLE_USER_HOME"].map((k) => [k, env[k] || null])];
  // The project's own disk, whatever directory the job is launched from: a
  // launch directory elsewhere must not lift a refusal. Required — unreadable
  // is "cannot start" — and a network or shared drive is read, not skipped.
  // With none named, the project this session last worked in (session-project.mjs).
  const named = env.WAYPOST_PROJECT_DIR || env.CLAUDE_PROJECT_DIR || null;
  const last = named ? null : session(dir, { env });
  if (named || last) extra.unshift([named ? "project root" : "this session's project", named || last, true]);
  for (const [role, raw, required] of extra) {
    let path = null;
    try {
      path = typeof raw === "function" ? raw() : raw;
      if (!path) continue;
      path = resolve(dir, path);
      // The project root is never read at an ancestor: a missing or unmounted
      // project directory is unreadable, not "the disk above it".
      if (required && !exists(path)) {
        let why = "not found";
        try { stat(path); } catch (e) { if (e.code && e.code !== "ENOENT") why = e.code; }
        out.push({ role, path, required, error: `unreadable (${why})` });
        continue;
      }
      while (!exists(path) && path !== parse(path).root) path = dirname(path);
      // Storage before stat, so a network mount is skipped unread. On macOS
      // /Volumes is "network" for coordination; for the disk, an external
      // apfs/hfs/exfat volume is local, so the mount type decides there.
      const st = required ? { kind: "local" } : storage(path);
      const kind = st.provider === "mounted volume" && !/^(nfs|smbfs|cifs|afpfs|webdav|fuse|sshfs|9p|virtiofs)/i.test(mountType(path) || "nfs") ? "local" : st.kind;
      if (kind !== "local") { out.push({ role, path, error: `not local storage (${kind})` }); continue; }
      const dev = fsOf(path);
      if (seen.has(dev)) continue;
      seen.add(dev);
      const s = required ? readDisk(path, statfs, { platform, run, stat }) : statfs(path);
      if (required) {
        if (!(Number.isFinite(s.free) && s.total > 0)) { out.push({ role, path, required, error: "unreadable" }); continue; }
        out.push({ role, path, required, free: s.free, total: s.total });
        continue;
      }
      if (platform === "linux" && RAM_FS.has(Number(s.type))) { out.push({ role, path, error: "RAM-backed (tmpfs)" }); continue; }
      const d = { role, path, free: Number(s.bavail) * Number(s.bsize), total: Number(s.blocks) * Number(s.bsize) };
      if (!(Number.isFinite(d.free) && d.total > 0)) { out.push({ role, path, error: "unreadable" }); continue; }
      out.push(d);
    } catch (e) { out.push({ role, path, ...(required ? { required } : {}), error: `unreadable (${e.code || e.message})` }); }
  }
  return out;
}
