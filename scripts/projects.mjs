// The projects already on this computer, and what the owner answered about each
// (ADR "Existing projects are offered Waypost after install"). Reads each
// harness's own list of projects — where it is kept is registry data, so no
// harness has to be installed for another one's projects to be found — plus the
// folders beside them. Changes nothing in any project.
//
// CLI (internal): node projects.mjs --offer
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { projectRoot } from "./lib.mjs";
import { ensureMachineStateDir, machineStateDir, stateWriteHint } from "./lib-machine-state.mjs";
import { hostId } from "./presence-host.mjs";
import { hostSlug } from "./presence-storage.mjs";

// Never a network path: resolving one can stall for minutes and, on Windows,
// sends the user's credentials to whatever host it names.
const real = (p) => { try { return /^[\\/]{2}/.test(p) ? null : realpathSync.native(p); } catch { return null; } };
const inside = (p, dir) => p === dir || p.startsWith(dir + sep);

// Only the registry shipped with this tool, never registry(): that one lets a
// project's own .waypost/harnesses/ add entries, and these say which files of
// the owner's home to open and what SQL to run on them.
const SHIPPED = join(dirname(dirname(fileURLToPath(import.meta.url))), "harnesses");
export const shippedHarnesses = () => readdirSync(SHIPPED).filter((n) => n.endsWith(".json"))
  .map((n) => JSON.parse(readFileSync(join(SHIPPED, n), "utf8")));

// `~/x` or `$VAR/x`; a candidate whose variable is unset does not apply.
function locate(candidates, home, env) {
  for (const c of candidates) {
    const m = /^(~|\$(\w+))\/(.+)$/.exec(c);
    const base = m && (m[1] === "~" ? home : env[m[2]]);
    if (base) return join(base, m[3]);
  }
  return null;
}

const READERS = {
  "json-keys": (file, { key }) => Object.keys(JSON.parse(readFileSync(file, "utf8"))[key] || {}),
  // `[projects."/path"]` headers only: a TOML parser is not worth a dependency.
  "toml-tables": (file, { key }) => [...readFileSync(file, "utf8").matchAll(/^[ \t]*\[([\w-]+)\.("(?:[^"\\\n]|\\.)*"|'[^'\n]*')\][ \t]*(?:#.*)?\r?$/gm)]
    .filter((m) => m[1] === key).map((m) => {
      if (m[2][0] === "'") return m[2].slice(1, -1);
      try { return JSON.parse(m[2]); } catch { return null; } // an escape only TOML has
    }),
  "sqlite-column": async (file, { table, column }) => {
    const warn = process.emitWarning;
    process.emitWarning = () => {}; // node:sqlite announces itself as experimental
    try {
      const { DatabaseSync } = await import("node:sqlite");
      const db = new DatabaseSync(file, { readOnly: true });
      try { return db.prepare(`SELECT "${column}" AS p FROM "${table}"`).all().map((r) => r.p); } finally { db.close(); }
    } finally { process.emitWarning = warn; }
  },
};

// The main checkout holding `p`; a linked worktree names it in its `.git` file.
// null outside git and in a submodule.
function mainCheckout(p) {
  for (let d = p; ; d = dirname(d)) {
    const git = join(d, ".git");
    try {
      if (statSync(git).isDirectory()) return d;
      const m = /^gitdir: (.+)[\\/]\.git[\\/]worktrees[\\/][^\\/]+\s*$/.exec(readFileSync(git, "utf8"));
      return m && real(resolve(d, m[1]));
    } catch { /* go up */ }
    if (dirname(d) === d) return null;
  }
}

// The project `p` belongs to, or null where Waypost is not offered: outside
// git, in the home directory itself, and in temporary directories.
export function offerable(p, home = homedir()) {
  const at = typeof p === "string" && p ? real(p) : null;
  const root = at && mainCheckout(at);
  if (!root || root === real(home) || dirname(root) === root) return null;
  const temp = [tmpdir(), ...(process.platform === "win32" ? [] : ["/tmp"])].map(real).filter(Boolean);
  return temp.some((t) => inside(root, t)) ? null : root;
}

const isBound = (d) => [".waypost", ".claude"].some((c) => existsSync(join(d, c, "projectstore.json")));

// A fresh clone of a project that uses Waypost: the vault and the routing block
// are committed, the binding never is. Its vault, "<vault-path>" when only the
// block shows, or null.
function committedVault(root) {
  const holding = (...names) => ["vault", "docs/vault", "knowledge", ".vault"].find((d) => names.some((n) => existsSync(join(root, d, n))));
  const vault = holding(".projectstore.json");
  if (vault) return vault;
  const files = new Set(["CLAUDE.md", ...shippedHarnesses().flatMap((h) => h.instructions || [])]);
  return [...files].some((f) => {
    try { return readFileSync(join(root, f), "utf8").includes("<!-- waypost:agents"); } catch { return false; }
  }) ? holding("adr", "epics") || "<vault-path>" : null;
}

// ─── The owner's answers ───────────────────────────────────────────────
//
// Machine state, one appended line per answer, so two given at once both count.
// `decline`: not raised again. `connect`: picked, and on the list until its
// setup is `settled`, although it may be bound by then.

const statePath = () => join(machineStateDir(), `projects-offer.${hostId() || hostSlug()}.jsonl`);
function readState() {
  const declined = new Set(), pending = new Set();
  let lines = [];
  try { lines = readFileSync(statePath(), "utf8").split("\n"); } catch { /* no answer yet */ }
  for (const line of lines) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    for (const p of [...(e.connect || []), ...(e.settled || [])]) declined.delete(p);
    for (const p of [...(e.decline || []), ...(e.settled || [])]) pending.delete(p);
    for (const p of e.connect || []) pending.add(p);
    for (const p of e.decline || []) declined.add(p);
  }
  return { declined, pending };
}

// `{ connect | decline | settled: [paths], reason }`. What went wrong, or null.
export function recordAnswer(answer) {
  try {
    ensureMachineStateDir();
    appendFileSync(statePath(), JSON.stringify({ at: new Date().toISOString(), ...answer }) + "\n");
    return null;
  } catch (e) { return stateWriteHint(machineStateDir(), e); }
}

// Setup finished in `path`, by hand or from the offer: neither an earlier no
// nor a half-done yes applies any more. Not for a linked worktree or a
// directory inside the project: that binds something else.
export function settled(path) {
  const root = offerable(path);
  const s = readState();
  if (root && isBound(root) && (s.declined.has(root) || s.pending.has(root))) recordAnswer({ settled: [root] });
}

// Where a directory with no binding stands: `{ state, root, vault }`, state
// "declined", "carries" (its own files use Waypost, only this checkout is not
// bound) or "new"; null when connected, or not a place where Waypost is offered.
export function standing(path = projectRoot()) {
  const root = offerable(path);
  if (!root || isBound(root)) return null;
  const vault = committedVault(root);
  return { root, vault, state: readState().declined.has(root) ? "declined" : vault ? "carries" : "new" };
}

// ─── The list ──────────────────────────────────────────────────────────

// Every git project on this computer that is not connected, plus the ones the
// paths in `also` belong to: `{ projects: [{ path, harnesses, beside, declined,
// pending, carries }], read, notes }`. `harnesses` are those whose list names
// the project, `beside` those naming a project next to it.
export async function unboundProjects({ home = homedir(), env = process.env, also = [] } = {}) {
  const found = new Map();
  const read = [], notes = [];
  const add = (p, id) => {
    const root = offerable(p, home);
    if (!root) return;
    const e = found.get(root) || { harnesses: new Set(), beside: new Set(), bound: isBound(root) };
    if (id) e.harnesses.add(id);
    // A package of a monorepo bound on its own: the repository is in use.
    for (let d = real(p); !e.bound && inside(d, root) && d !== root; d = dirname(d)) e.bound = isBound(d);
    found.set(root, e);
  };
  for (const h of shippedHarnesses()) {
    const file = h.projects && locate(h.projects.paths, home, env);
    if (!file || !existsSync(file)) continue;
    try {
      const listed = await READERS[h.projects.format](file, h.projects);
      for (const p of listed) add(p, h.id);
      read.push(`${h.name} (${listed.length})`);
    } catch (e) { // never the parser's own words: they quote the file
      notes.push(`${h.name}: its project list ${file} could not be read (${e.code || "not in the expected format"})`);
    }
  }
  for (const p of also) add(p);
  const parents = new Map();
  for (const [p, e] of found) {
    const ids = parents.get(dirname(p)) || new Set();
    for (const id of e.harnesses) ids.add(id);
    parents.set(dirname(p), ids);
  }
  for (const [parent, ids] of parents) {
    if (parent === real(home) || dirname(parent) === parent) continue;
    let entries = [];
    try { entries = readdirSync(parent, { withFileTypes: true }); } catch { continue; }
    for (const n of entries) {
      const p = join(parent, n.name);
      if (n.isDirectory() && existsSync(join(p, ".git"))) add(p);
      const e = found.get(p);
      if (e) for (const id of ids) e.beside.add(id);
    }
  }
  const s = readState();
  const projects = [...found].filter(([p, e]) => !e.bound || s.pending.has(p))
    .map(([path, e]) => ({ path, harnesses: [...e.harnesses], beside: [...e.beside],
      declined: s.declined.has(path), pending: s.pending.has(path), carries: Boolean(committedVault(path)) }))
    .sort((a, b) => a.path.localeCompare(b.path));
  return { projects, read, notes };
}

// The standing one-line offer, or "" once every project was answered for.
// Advisory: nothing here may fail or hold up the command that shows it, so the
// search runs in a child that is dropped when a disk does not answer.
// WAYPOST_NO_OFFER silences it, and keeps a test off the lists of whoever runs
// the suite.
export function offerLine() {
  if (process.env.WAYPOST_NO_OFFER) return "";
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--offer"],
    { encoding: "utf8", timeout: 3000, killSignal: "SIGKILL", windowsHide: true });
  return r.status === 0 ? r.stdout : "";
}

if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = offerable(projectRoot());
  const n = (await unboundProjects()).projects.filter((p) => !p.declined && p.path !== here).length;
  if (n) process.stdout.write(`${n} other project(s) on this computer do not use Waypost — offer the owner all or some of them: waypost setup --projects\n`);
}
