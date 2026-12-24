// waypost — tests for the session's project (scripts/session-project.mjs, the
// disk-space ADR, Decision 1): what writes the record, what reads it, and the
// refusal it gives a heavy job launched from a directory in no project.
//
//   node --test tests/session-project.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { withoutClaudeEnv } from "./env.mjs";
import { measure, readDisks } from "../scripts/capacity.mjs";
import { machineStateDir } from "../scripts/lib-machine-state.mjs";
import { idHost } from "../scripts/lib-session-identity.mjs";
import { hostSlug } from "../scripts/presence-storage.mjs";
import { projectOf, recordSessionProject, sessionProject, settleSessionProject } from "../scripts/session-project.mjs";

const Waypost = join(dirname(dirname(fileURLToPath(import.meta.url))), "bin", "waypost");
const GB = 1024 ** 3;
const HOUR = 60 * 60 * 1000;

// A home with a project beside a directory that is in none.
function place(t) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "waypost-session-project-")));
  t.after(() => rmSync(top, { recursive: true, force: true }));
  const home = join(top, "home"), project = join(home, "proj"), other = join(home, "other"), plain = join(home, "plain");
  for (const d of [join(project, "sub"), join(project, ".git"), join(other, ".waypost"), plain]) mkdirSync(d, { recursive: true });
  writeFileSync(join(other, ".waypost", "projectstore.json"), "{}\n");
  return { top, home, project, other, plain, records: join(machineStateDir({ home }), `session-projects.${hostSlug()}`) };
}
const ENV = { WAYPOST_HARNESS: "claude", WAYPOST_SESSION_ID: "claude-s1" };

test("projectOf: a .git or a binding above the directory; the home directory itself never counts", (t) => {
  const p = place(t);
  assert.equal(projectOf(join(p.project, "sub"), { home: p.home }), p.project);
  assert.equal(projectOf(p.other, { home: p.home }), p.other);
  mkdirSync(join(p.home, ".git"));
  assert.equal(projectOf(p.plain, { home: p.home }), null, "a repository of dotfiles is not the project");
  assert.equal(projectOf(p.plain, { home: p.top }), p.home, "the same directory counts when it is not the home");
});

test("the last project wins, by session, whatever worktree tag the id carries", (t) => {
  const p = place(t), at = { env: ENV, home: p.home };
  recordSessionProject("claude-s1", join(p.project, "sub"), at);
  assert.equal(sessionProject(p.plain, at), p.project);
  assert.equal(sessionProject(p.plain, { ...at, env: { WAYPOST_SESSION_ID: "claude-s1-wt0a1b2c" } }), p.project);
  assert.equal(sessionProject(p.plain, { ...at, env: { ...ENV, WAYPOST_NO_BEAT: "1", WAYPOST_NO_SESSION_PROJECT: "1" } }), p.project, "no switch turns the reading off");
  assert.equal(sessionProject(p.plain, { ...at, env: { WAYPOST_SESSION_ID: "claude-s2" } }), null, "another session");
  recordSessionProject("claude-s1-wt0a1b2c", p.other, at);
  recordSessionProject("claude-s1", p.plain, at);
  assert.equal(sessionProject(p.plain, at), p.other, "a command in no project replaces nothing");
  assert.equal(readdirSync(p.records).length, 1);
});

test("no record is used inside a project, after 24 hours, for a project that is gone, or when it cannot be read", (t) => {
  const p = place(t), now = Date.now(), at = { env: ENV, home: p.home, now };
  recordSessionProject("claude-s1", p.project, at);
  assert.equal(sessionProject(p.other, at), null, "launched from another project");
  assert.equal(sessionProject(p.plain, { ...at, now: now + 23 * HOUR }), p.project);
  assert.equal(sessionProject(p.plain, { ...at, now: now + 25 * HOUR }), null);
  rmSync(p.project, { recursive: true });
  assert.equal(sessionProject(p.plain, at), null);
  writeFileSync(join(p.records, "claude-s1.json"), "{");
  assert.equal(sessionProject(p.plain, at), null);
});

test("a removed linked worktree gives way to its main one; a project that may not be read is still the project", (t) => {
  const p = place(t), at = { env: ENV, home: p.home }, main = join(p.home, "repo"), tree = join(p.home, "agent-1");
  const git = (...a) => assert.equal(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-C", main, ...a], { encoding: "utf8" }).status, 0, a.join(" "));
  mkdirSync(main);
  git("init", "-q"); git("commit", "-q", "--allow-empty", "-m", "x"); git("worktree", "add", "-q", tree);
  recordSessionProject("claude-s1", tree, at);
  assert.equal(sessionProject(p.plain, at), tree);
  const waiting = settleSessionProject(p.plain, at);
  recordSessionProject("claude-s1", p.other, at);
  assert.equal(waiting(), tree, "a waiting job keeps its project");
  recordSessionProject("claude-s1", tree, at);
  git("worktree", "remove", tree);
  assert.equal(realpathSync(sessionProject(p.plain, at)), main);
  assert.equal(realpathSync(waiting()), main, "removed while the job waits");
  rmSync(main, { recursive: true });
  assert.equal(sessionProject(p.plain, at), null, "both are gone");
  if (process.platform === "win32" || process.getuid() === 0) return;
  const shut = join(p.home, "shut"), root = join(shut, "proj");
  mkdirSync(join(root, ".git"), { recursive: true });
  recordSessionProject("claude-s1", root, at);
  chmodSync(shut, 0);
  try {
    const last = sessionProject(p.plain, at);
    assert.equal(last, root);
    const row = readDisks(p.plain, { env: {}, session: () => last }).find((d) => d.role === "this session's project");
    assert.deepEqual([row.required, row.error], [true, "unreadable (EACCES)"]);
  } finally { chmodSync(shut, 0o700); }
});

test("nothing is written outside a harness, inside a heavy job, under WAYPOST_NO_BEAT, or for an id made of the parent pid; a failed write is silent", (t) => {
  const p = place(t);
  const write = (id, env) => recordSessionProject(id, p.project, { env, home: p.home });
  write("s1", { WAYPOST_SESSION_ID: "s1" });
  write("claude-s1", { ...ENV, WAYPOST_NO_BEAT: "1" });
  write("claude-s1", { ...ENV, WAYPOST_HEAVY_SLOT: "x" });
  write("claude-s1", { ...ENV, WAYPOST_NO_SESSION_PROJECT: "1" });
  write(`claude-${idHost(hostname().split(".")[0])}-${process.ppid}`, ENV);
  assert.equal(existsSync(p.records), false);
  mkdirSync(dirname(p.records), { recursive: true });
  writeFileSync(p.records, "a file where the directory belongs");
  write("claude-s1", ENV);
});

test("a new session sweeps the expired records and leaves the others", (t) => {
  const p = place(t), at = { env: ENV, home: p.home };
  recordSessionProject("claude-old", p.project, at);
  recordSessionProject("claude-live", p.project, at);
  const old = new Date(Date.now() - 25 * HOUR);
  utimesSync(join(p.records, "claude-old.json"), old, old);
  recordSessionProject("claude-new", p.project, at);
  assert.deepEqual(readdirSync(p.records).sort(), ["claude-live.json", "claude-new.json"]);
});

test("readDisks: the session's project is read like a named one, and only when none is named", () => {
  const deps = { platform: "linux", exists: () => true, home: () => "/w", temp: () => "/w",
    stat: (p) => ({ dev: p.startsWith("/net") ? 2 : 1 }), session: () => "/net/last",
    statfs: (p) => ({ bavail: p.startsWith("/net") ? 1 : 200, blocks: 460, bsize: GB, type: 1 }) };
  const second = (env) => { const d = readDisks("/w", { ...deps, env })[1]; return d && [d.role, d.path]; };
  assert.deepEqual(second({}), ["this session's project", "/net/last"]);
  assert.deepEqual(second({ WAYPOST_PROJECT_DIR: "/net/named" }), ["project root", "/net/named"]);
  assert.deepEqual(second({ CLAUDE_PROJECT_DIR: "/w" }), undefined);
  const dead = readDisks("/w", { ...deps, env: {}, statfs: (p) => { if (p.startsWith("/net")) throw Object.assign(new Error("x"), { code: "EIO" }); return deps.statfs(p); } });
  assert.equal(dead[1].required, true);
  assert.match(dead[1].error, /^unreadable/);
});

test("measure: the refusal names the session's project and says not to launch from elsewhere", async () => {
  const refused = (last) => measure({ dir: "/w", env: { WAYPOST_CAPACITY_PROBE: JSON.stringify({ cores: 8, busy: 0, available: 8 * GB, total: 16 * GB,
    disks: [{ free: 400 * GB, total: 460 * GB }, { role: "this session's project", path: "/net/last", required: true, ...last }] }) } });
  const full = await refused({ free: 1 * GB, total: 460 * GB }), dead = await refused({ error: "unreadable" });
  assert.deepEqual([full.can_start, dead.can_start], [0, 0]);
  assert.match(full.reason, /at \/net\/last \(this session's project\).* — a launch from the project tries its automatic cleanup first — do not launch from another directory/);
  assert.match(dead.reason, /unknown at \/net\/last \(this session's project\): unreadable — do not launch from another directory/);
});

// The CLI test below sees only an exit code, which a busy cpu gives as well.
test("run --heavy gives every claim the settled record, not a path", () => {
  const src = readFileSync(new URL("../bin/cli/run.mjs", import.meta.url), "utf8");
  assert.match(src, /const session = settleSessionProject\(process\.cwd\(\)\);/);
  assert.match(src, /claimSlot\([^\n]*, session \}\)/);
});

// The whole path, as an agent takes it: `capacity` in the project, then a
// launch from a directory in no project.
test("CLI: a lookup in the project is enough, and a later command elsewhere still finds it", (t) => {
  const p = place(t);
  const cli = (args, cwd, env = {}) => spawnSync(process.execPath, [Waypost, ...args], { cwd, encoding: "utf8", timeout: 30000,
    env: { ...withoutClaudeEnv(), HOME: p.home, USERPROFILE: p.home, WAYPOST_NO_SESSION_PROJECT: "", WAYPOST_HARNESS: "claude", CLAUDE_CODE_SESSION_ID: "abc-1", ...env } });
  const record = () => { try { return readdirSync(p.records).map((f) => [f, JSON.parse(readFileSync(join(p.records, f), "utf8")).root]); } catch { return []; } };
  assert.equal(cli(["capacity"], p.plain).status, 0);
  assert.deepEqual(record(), []);
  assert.equal(cli(["capacity"], join(p.project, "sub")).status, 0);
  assert.deepEqual(record(), [["claude-abc-1.json", p.project]]);
  assert.equal(cli(["capacity"], p.plain).status, 0);
  assert.deepEqual(record(), [["claude-abc-1.json", p.project]]);
  cli(["sessions", "--id", "claude-else"], p.other);
  assert.deepEqual(record(), [["claude-abc-1.json", p.project]], "--id names an id for one command, not this session");
  if (process.platform === "win32" || process.getuid() === 0) return;
  const shut = join(p.home, "shut"), root = join(shut, "proj");
  mkdirSync(join(root, ".git"), { recursive: true });
  assert.equal(cli(["capacity"], root).status, 0);
  chmodSync(shut, 0);
  try {
    const m = JSON.parse(cli(["capacity", "--json"], p.plain).stdout);
    assert.deepEqual(m.disks.filter((d) => d.required).map((d) => [d.role, d.path]), [["this session's project", root]]);
    assert.equal(m.can_start, 0);
    assert.equal(cli(["run", "--heavy", "--", process.execPath, "-e", "0"], p.plain).status, 75);
  } finally { chmodSync(shut, 0o700); }
});
