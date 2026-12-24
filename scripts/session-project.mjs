// The project a harness session last ran a Waypost command in (the disk-space
// ADR, Decision 1, "The session's project"). Claude Code names no project root
// in the agent's shell, so a heavy job launched from a directory in no project
// hid the project's full disk. One small file per session in the machine state
// directory; capacity-disk.mjs reads it when the environment names no root.
import { existsSync, readFileSync, readdirSync, realpathSync, statSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { homedir, hostname } from "node:os";
import { ensureMachineStateDir, machineStateDir } from "./lib-machine-state.mjs";
import { writeFileAtomic } from "./lib-atomic-write.mjs";
import { mainWorktree, projectRoot } from "./lib.mjs";
import { idHost } from "./lib-session-identity.mjs";
import { hostSlug } from "./presence-storage.mjs";

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MARKERS = [".git", join(".waypost", "projectstore.json"), join(".claude", "projectstore.json")];

const recordsDir = (home) => join(machineStateDir({ home }), `session-projects.${hostSlug()}`);
// One session in several worktrees is one session here, so its tag is dropped.
const keyOf = (id) => String(id || "").replace(/-wt[0-9a-f]{6}$/, "");

// The nearest directory at or above `dir` holding a `.git` or a Waypost
// binding. The home directory never counts: a repository of dotfiles there
// would make every directory under it a project.
export function projectOf(dir, { home = homedir() } = {}) {
  const same = (a, b) => {
    const real = (p) => { try { p = realpathSync.native(p); } catch { p = resolve(p); } return process.platform === "linux" ? p : p.toLowerCase(); };
    return real(a) === real(b);
  };
  for (let d = resolve(dir); ; d = dirname(d)) {
    if (MARKERS.some((m) => existsSync(join(d, m))) && !same(d, home)) return d;
    if (dirname(d) === d) return null;
  }
}

// Best-effort, on every command of a harness session, lookups too, unlike the
// beat: it may have asked only `capacity` before it launches a job elsewhere.
// `id` comes without a worktree tag, `dir` is the project root. An id made of
// the parent pid is another one for the next command: no session to remember.
// What a heavy job runs is not the session moving to another project.
// WAYPOST_NO_SESSION_PROJECT keeps a test's fixtures out of the developer's own
// record; it stops the writing only, so it lifts no refusal.
export function recordSessionProject(id, dir = null, { env = process.env, home = homedir(), now = Date.now() } = {}) {
  const key = keyOf(id);
  if (!key || !env.WAYPOST_HARNESS || env.WAYPOST_NO_BEAT || env.WAYPOST_HEAVY_SLOT || env.WAYPOST_NO_SESSION_PROJECT) return;
  if (key.endsWith(`${idHost(hostname().split(".")[0])}-${process.ppid}`)) return;
  try {
    dir ??= projectRoot();
    const root = projectOf(dir, { home });
    if (!root) return;
    // An agent's linked worktree is removed once its work has landed; the
    // repository it belonged to is still the project.
    const main = mainWorktree(dir);
    const at = ensureMachineStateDir(recordsDir(home), { home });
    const file = join(at, `${key}.json`);
    // A new session sweeps the records no reader accepts any more.
    if (!existsSync(file)) for (const f of readdirSync(at)) {
      try { if (f.endsWith(".json") && now - statSync(join(at, f)).mtimeMs > MAX_AGE_MS) unlinkSync(join(at, f)); } catch {}
    }
    writeFileAtomic(file, JSON.stringify({ root, ...(main && main !== root ? { main } : {}), at: new Date(now).toISOString() }) + "\n");
  } catch { /* a command never fails because of it */ }
}

// Gone, not merely unreadable: a project on a disk that denies access or does
// not answer is still the project, and its disk refuses.
const gone = (p) => { try { statSync(p); return false; } catch (e) { return e.code === "ENOENT" || e.code === "ENOTDIR"; } };

// The recorded root for a launch from `dir`, or null: no record, an old one, a
// launch from inside a project, or a project that is gone.
export const sessionProject = (dir, opts) => settleSessionProject(dir, opts)();

// The same, with the record read once and its root looked at on every call: a
// job waiting for a slot keeps its project when the session moves to another
// one, and still falls back when the worktree it names is removed meanwhile.
export function settleSessionProject(dir, { env = process.env, home = homedir(), now = Date.now() } = {}) {
  const none = () => null, key = keyOf(env.WAYPOST_SESSION_ID);
  if (!key) return none;
  try {
    const { root, main, at } = JSON.parse(readFileSync(join(recordsDir(home), `${key}.json`), "utf8"));
    if (!(now - Date.parse(at) <= MAX_AGE_MS) || projectOf(dir, { home })) return none;
    return () => [root, main].find((p) => typeof p === "string" && !gone(p)) ?? null;
  } catch { return none; }
}
