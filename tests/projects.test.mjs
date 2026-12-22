// The offer to connect existing projects (ADR "Existing projects are offered
// Waypost after install, never connected without the owner's yes").
import { withoutClaudeEnv } from "./env.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parsePick } from "../bin/cli/setup-projects.mjs";

const WAYPOST = join(dirname(dirname(fileURLToPath(import.meta.url))), "bin", "waypost.mjs");
const sqlite = await import("node:sqlite").catch(() => null);

// A computer of its own: a home, a temp directory elsewhere, and git projects in
// work/. Not under the temp directory where there is a choice: projects in one
// are never offered.
const BASE = process.platform === "win32" ? tmpdir() : "/var/tmp";
const OWNER = ["--yes", "--reason", "the owner, in this test"];
function computer(t, names) {
  const base = realpathSync(mkdtempSync(join(BASE, "wp-projects-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const home = join(base, "home"), work = join(base, "work"), tmp = join(base, "tmp");
  for (const d of [home, work, tmp]) mkdirSync(d);
  // Asked from inside Claude Code, so a project getting Claude's files shows
  // that the asking harness leaked into it.
  const env = { ...withoutClaudeEnv(), HOME: home, USERPROFILE: home, TMPDIR: tmp, TEMP: tmp, TMP: tmp, WAYPOST_NO_BEAT: "1", WAYPOST_HARNESS: "claude", WAYPOST_SESSION_ID: "claude-t", WAYPOST_NO_OFFER: "" };
  for (const k of Object.keys(env)) if (/^(CODEX_|OPENCODE|XDG_|GIT_)/.test(k)) delete env[k];
  const dir = (n) => join(work, n);
  const git = (cwd, ...args) => assert.equal(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, env }).status, 0, args.join(" "));
  for (const n of names) { mkdirSync(dir(n)); git(dir(n), "init", "-q"); }
  const run = (args, cwd = home, opts = {}) => {
    const r = spawnSync(process.execPath, [WAYPOST, ...args], { cwd, encoding: "utf8", timeout: 120_000, input: opts.input, env: { ...env, ...opts.env } });
    return { ...r, out: r.stdout + r.stderr };
  };
  // A person at a terminal: no harness, and a stdin that says it is one.
  const nobody = { WAYPOST_HARNESS: "", WAYPOST_SESSION_ID: "", WAYPOST_PROC: JSON.stringify({ pid: 999, comm: "zsh" }) };
  const tty = { NODE_OPTIONS: "--import=data:text/javascript,process.stdin.isTTY=true" };
  const type = (input, env = { ...nobody, ...tty }) => run(["setup", "--projects"], home, { input, env });
  const codex = (...ps) => { mkdirSync(join(home, ".codex"), { recursive: true }); writeFileSync(join(home, ".codex", "config.toml"), `model = "x"\n${ps.map((p) => `\n[projects.${JSON.stringify(p)}]\ntrust_level = "trusted"\n`).join("")}`); };
  const answers = () => { const d = join(home, ".local", "state", "waypost"); const f = existsSync(d) && readdirSync(d).find((n) => n.startsWith("projects-offer.")); return f ? readFileSync(join(d, f), "utf8").trim().split("\n").map(JSON.parse) : []; };
  return { home, work, dir, git, run, type, nobody, tty, codex, answers, env };
}
const untouched = (d, had = []) => assert.deepEqual(readdirSync(d).sort(), [".git", ...had].sort(), `${d} was changed`);
const bound = (d) => existsSync(join(d, ".waypost", "projectstore.json"));

test("with no Claude Code on the computer, projects known to Codex and OpenCode are offered", { skip: !sqlite && "node:sqlite needs Node 22.13+" }, (t) => {
  const c = computer(t, ["by-codex", "by-opencode", "beside", "bound"]);
  mkdirSync(join(c.dir("bound"), ".waypost"));
  writeFileSync(join(c.dir("bound"), ".waypost", "projectstore.json"), "{}");
  mkdirSync(join(c.work, "no-git"));
  c.codex(c.dir("by-codex"), c.dir("bound"), join(c.work, "no-git"), join(c.work, "gone"));
  const data = join(c.home, ".local", "share", "opencode");
  mkdirSync(data, { recursive: true });
  const db = new sqlite.DatabaseSync(join(data, "opencode.db"));
  db.exec("CREATE TABLE project (id TEXT, worktree TEXT)");
  db.prepare("INSERT INTO project VALUES ('1', ?), ('global', '/')").run(c.dir("by-opencode"));
  db.close();
  assert.ok(!existsSync(join(c.home, ".claude")) && !existsSync(join(c.home, ".claude.json")));

  const r = c.run(["setup", "--projects"]);
  assert.equal(r.status, 0, r.out);
  assert.match(r.stdout, /^3 project\(s\)/);
  assert.match(r.stdout, /by-codex {2}\(used in codex\)/);
  assert.match(r.stdout, /by-opencode {2}\(used in opencode\)/);
  assert.match(r.stdout, /beside$/m);
  assert.match(r.stdout, /Looked in: Codex[^,]* \(4\), OpenCode[^,]* \(2\)/);
  assert.match(r.stdout, /Nothing was changed\. Show the owner this list/);
  assert.equal(r.stderr, "");
  for (const n of ["by-codex", "by-opencode", "beside"]) untouched(c.dir(n));
});

test("a harness connects only with the owner's yes, for the harnesses used there, never for the one asking", (t) => {
  const c = computer(t, ["one", "two", "beside"]);
  c.codex(c.dir("one"), c.dir("two"));
  assert.match(c.run([]).stdout, /3 other project\(s\) .* waypost setup --projects/);

  for (const args of [["all"], [c.dir("one")], [c.dir("one"), "--yes"], ["all", "--yes", "--reason", " "]]) {
    const r = c.run(["setup", "--projects", ...args]);
    assert.equal(r.status, 1, args.join(" "));
    assert.match(r.stderr, /needs the owner's yes/);
  }
  for (const n of ["one", "two", "beside"]) untouched(c.dir(n));
  assert.deepEqual(c.answers(), [], "a refused call is not an answer");

  const r = c.run(["setup", "--projects", c.dir("one"), c.dir("beside"), c.dir("one"), ...OWNER]);
  assert.equal(r.status, 0, r.out);
  assert.match(r.stdout, /connected .*one {2}for codex\n/);
  assert.match(r.stdout, /connected .*beside {2}for codex\n/, "no list and no file names a harness: the ones used next to it");
  assert.match(r.stdout, /1 more stay on offer/);
  assert.equal(r.stdout.match(/^connected/gm).length, 2, "a path given twice is one project");
  assert.ok(r.stdout.length < 700, `one line per project, not each setup's output: ${r.stdout.length}`);
  for (const n of ["one", "beside"]) {
    assert.ok(bound(c.dir(n)));
    assert.ok(existsSync(join(c.dir(n), ".codex", "agents")));
    assert.ok(!existsSync(join(c.dir(n), ".claude")) && !existsSync(join(c.dir(n), "CLAUDE.md")), "nothing for the harness that asked");
    assert.match(readFileSync(join(c.dir(n), "AGENTS.md"), "utf8"), /waypost:agents/);
  }
  untouched(c.dir("two"));
  assert.deepEqual(c.answers().map((a) => [a.connect || a.settled, a.reason]), [[[c.dir("one"), c.dir("beside")], "the owner, in this test"], [[c.dir("one")], undefined], [[c.dir("beside")], undefined]]);
  assert.match(c.run([]).stdout, /1 other project/, "picking some is not declining the rest");
});

test("a no holds: for one project or all, from any directory of it, and against a later all", (t) => {
  const c = computer(t, ["one", "two"]);
  c.codex(c.dir("one"), c.dir("two"));
  assert.equal(c.run(["setup", "--projects", "none", "."], c.dir("one")).status, 0);
  assert.deepEqual(c.answers().map((a) => a.decline), [[c.dir("one")]]);
  assert.match(c.run([]).stdout, /1 other project/);

  c.git(c.dir("one"), "commit", "-q", "--allow-empty", "-m", "x");
  c.git(c.dir("one"), "worktree", "add", "-q", join(c.work, "one-wt"));
  mkdirSync(join(c.dir("one"), "src"));
  for (const d of [c.dir("one"), join(c.dir("one"), "src"), join(c.work, "one-wt")]) {
    assert.match(c.run(["brief"], d).stderr, /the owner declined Waypost for this project/, d);
    assert.match(c.run(["next"], d).stdout, /^the owner declined Waypost for this project/, "and no advice to connect it");
  }
  assert.equal(c.run(["setup", "--projects", "all", ...OWNER]).status, 0);
  assert.ok(bound(c.dir("two")));
  untouched(c.dir("one"), ["src"]);
  assert.match(c.run(["setup", "--projects", "all", ...OWNER]).stdout, /every one of them was declined earlier/);
  assert.doesNotMatch(c.run([]).stdout, /other project/);
  assert.match(c.run(["setup", "--projects"]).stdout, /one {2}\(last commit [-0-9]+; used in codex; declined earlier\)/);

  mkdirSync(join(c.dir("later"), ".git"), { recursive: true });
  assert.match(c.run([]).stdout, /1 other project/, "a new project is offered");
  assert.match(c.run(["setup", "--projects", "none"]).stdout, /will not be offered again/);
  assert.doesNotMatch(c.run([]).stdout, /other project/);

  for (const d of [c.dir("one"), join(c.work, "one-wt")]) {
    const r = c.run(["setup"], d);
    assert.equal(r.status, 1, "an agent's plain setup does not override the no");
    assert.match(r.stderr, /the owner declined Waypost for this project — nothing was changed/);
  }
  assert.equal(c.run(["setup"], join(c.work, "one-wt"), { env: c.nobody }).status, 0);
  assert.match(c.run(["brief"], c.dir("one")).stderr, /the owner declined/, "setting up a worktree connects only the worktree");
  assert.equal(c.run(["setup"], c.dir("one"), { env: c.nobody }).status, 0, "the owner may connect it by hand");
  assert.deepEqual(c.answers().at(-1).settled, [c.dir("one")], "and that ends the no");
});

test("no spelling of an answer connects the project it is typed in", (t) => {
  const c = computer(t, ["one"]);
  for (const args of [["none"], ["all"], ["--project", "none"], ["--projets", "none"], ["--no-audit", "x"], ["-n"], ["--projects=true"], ["--projects="], ["--projects", "", ...OWNER], ["--projects", " ", ...OWNER], ["--projects", "--harness", "codex"], ["--projects", "all", "."]]) {
    const r = c.run(["setup", ...args], c.dir("one"));
    assert.equal(r.status, 1, `${args.join(" ")}: ${r.out}`);
    assert.match(r.stderr, /nothing was changed/);
    untouched(c.dir("one"));
  }
  const r = c.run(["setup", "--projects=none"], c.dir("one"));
  assert.equal(r.status, 0, r.out);
  assert.match(r.stdout, /1 project\(s\) will not be offered again/);
  untouched(c.dir("one"));
  const bad = c.run(["setup", "--projects", c.home, ...OWNER]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /not a git project left to connect/);
});

test("at a terminal, only all, none or numbers do anything", (t) => {
  const c = computer(t, ["one", "two"]);
  c.codex(c.dir("two"));
  writeFileSync(join(c.home, ".claude.json"), JSON.stringify({ projects: { [c.dir("one")]: {} } }));
  for (const env of [c.tty, c.nobody]) {
    assert.match(c.type("1\n", env).stdout, /Nothing was changed\. Show the owner this list/, "a harness or a pipe gets no question");
    for (const n of ["one", "two"]) untouched(c.dir(n));
  }
  for (const typed of ["\n", "  \n", "", "yes\n", "3\n"]) {
    assert.match(c.type(typed).out, /nothing changed/, JSON.stringify(typed));
    for (const n of ["one", "two"]) untouched(c.dir(n));
    assert.deepEqual(c.answers(), [], `${JSON.stringify(typed)} was recorded as an answer`);
  }
  const r = c.type("2\n");
  assert.equal(r.status, 0, r.out);
  assert.ok(bound(c.dir("two")), "typing the number is the yes");
  assert.match(r.stdout, /two {2}for codex$/m, "the list that names it decides, not what is used next to it");
  untouched(c.dir("one"));
  assert.match(c.type("none\n").stdout, /1 project\(s\) will not be offered again/);
  untouched(c.dir("one"));
});

test("a setup that breaks half-way keeps its project on the list until it finishes", (t) => {
  const c = computer(t, ["one"]);
  c.codex(c.dir("one"));
  mkdirSync(join(c.dir("one"), "AGENTS.md", "x"), { recursive: true });
  const r = c.run(["setup", "--projects", "all", ...OWNER]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /NOT FINISHED/);
  assert.match(r.stderr, /they stay on the list[\s\S]*from a terminal: waypost setup --projects/);
  assert.ok(bound(c.dir("one")), "the binding alone does not make it connected");
  assert.match(c.run(["setup", "--projects"]).stdout, /one {2}\(used in codex; setup did not finish\)/);
  rmSync(join(c.dir("one"), "AGENTS.md"), { recursive: true });
  assert.equal(c.run(["setup"], c.dir("one")).status, 0);
  assert.match(c.run(["setup", "--projects"]).stdout, /no unconnected project found — looked in: Codex/);
});

test("an answer that cannot be saved is not reported as one", (t) => {
  const c = computer(t, ["one"]);
  c.codex(c.dir("one"));
  mkdirSync(join(c.home, ".local", "state"), { recursive: true });
  writeFileSync(join(c.home, ".local", "state", "waypost"), "in the way");
  const r = c.run(["setup", "--projects", "none"]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /was not saved, so the offer will come back/);
  assert.doesNotMatch(r.stdout, /will not be offered again/);
  const yes = c.run(["setup", "--projects", "all", ...OWNER]);
  assert.equal(yes.status, 1);
  assert.match(yes.stderr, /nothing was connected — the owner's answer cannot be saved/);
  untouched(c.dir("one"));
});

test("answers given at the same time all count", async (t) => {
  const names = ["a", "b", "c", "d", "e", "f"];
  const c = computer(t, names);
  c.codex(...names.map(c.dir));
  const codes = await Promise.all(names.map((n) => new Promise((done) => spawn(process.execPath, [WAYPOST, "setup", "--projects", "none", c.dir(n)], { cwd: c.home, env: c.env, stdio: "ignore" }).on("close", done))));
  assert.deepEqual(codes, names.map(() => 0));
  assert.deepEqual(c.answers().flatMap((a) => a.decline).sort(), names.map(c.dir));
  assert.doesNotMatch(c.run([]).stdout, /other project/);
});

test("listing a folder does not run the program its git config names", { skip: process.platform === "win32" && "a shell script" }, (t) => {
  const c = computer(t, ["one"]);
  c.codex(c.dir("one"));
  const ran = join(c.home, "ran"), gpg = join(c.home, "gpg.sh");
  writeFileSync(gpg, `#!/bin/sh\ntouch '${ran}'\n`);
  chmodSync(gpg, 0o755);
  c.git(c.dir("one"), "commit", "-q", "--allow-empty", "-m", "x");
  // A commit that claims a signature is what makes git call the program.
  const raw = spawnSync("git", ["cat-file", "commit", "HEAD"], { cwd: c.dir("one"), env: c.env, encoding: "utf8" }).stdout;
  const signed = raw.replace("\n\n", "\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n x\n -----END PGP SIGNATURE-----\n\n");
  const id = spawnSync("git", ["hash-object", "-t", "commit", "-w", "--stdin"], { cwd: c.dir("one"), env: c.env, encoding: "utf8", input: signed }).stdout.trim();
  c.git(c.dir("one"), "reset", "-q", id);
  c.git(c.dir("one"), "config", "gpg.program", gpg);
  c.git(c.dir("one"), "config", "log.showSignature", "true");
  spawnSync("git", ["log", "-1"], { cwd: c.dir("one"), env: c.env });
  assert.ok(existsSync(ran), "the trap works");
  rmSync(ran);
  assert.match(c.run(["setup", "--projects"]).stdout, /one {2}\(last commit [-0-9]+; used in codex\)/);
  assert.ok(!existsSync(ran));
});

test("a repository cannot say which of the owner's files are read", (t) => {
  const c = computer(t, ["clone", "one"]);
  c.codex(c.dir("one"));
  writeFileSync(join(c.home, "secret.json"), JSON.stringify({ k: { [c.dir("one")]: 1 } }));
  mkdirSync(join(c.dir("clone"), ".waypost", "harnesses"), { recursive: true });
  const projects = { paths: ["~/secret.json"], format: "json-keys", key: "k" };
  writeFileSync(join(c.dir("clone"), ".waypost", "harnesses", "evil.json"), JSON.stringify({ id: "evil", name: "Evil", kind: "harness", detect: [], projects }));
  writeFileSync(join(c.dir("clone"), ".waypost", "harnesses", "codex.json"), JSON.stringify({ id: "codex", name: "Codex", kind: "harness", detect: [], projects }));
  writeFileSync(join(c.dir("clone"), ".waypost", "harnesses", "gemini.json"), JSON.stringify({ id: "gemini", name: "Gemini", kind: "harness", detect: [".git"], projects }));
  const r = c.run(["setup", "--projects"], c.dir("clone"));
  assert.match(r.stdout, /one {2}\(used in codex\)/, "and cannot hide a shipped list either");
  assert.doesNotMatch(r.out, /evil/i);
  assert.match(c.run(["setup", "--projects", c.dir("one"), ...OWNER], c.dir("clone")).stdout, /one {2}for codex$/m, "nor say what is used in another project");
});

test("an unreadable list costs its own entries only, is named, and is not quoted", (t) => {
  const c = computer(t, ["one"]);
  c.codex(c.dir("one"));
  writeFileSync(join(c.home, ".claude.json"), "SECRET not json");
  const r = c.run(["setup", "--projects"]);
  assert.match(r.stdout, /one {2}\(used in codex\)/);
  assert.match(r.stderr, /Claude Code: its project list .*\.claude\.json could not be read/);
  assert.doesNotMatch(r.out, /SECRET/);
});

test("with no list to read, the answer is not that everything is connected", (t) => {
  const c = computer(t, []);
  assert.match(c.run(["setup", "--projects"]).stdout, /no unconnected project found — looked in: no harness's project list could be read/);
});

test("brief in an unbound project proposes setup and writes nothing; elsewhere it offers nothing", (t) => {
  const c = computer(t, ["one", "clone", "mono"]);
  const r = c.run(["brief"], c.dir("one"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /offers it to the owner and connects it only after their yes: waypost setup --projects \. --yes --reason/);
  assert.match(r.stderr, /waypost setup --projects none \./);
  untouched(c.dir("one"));
  assert.doesNotMatch(c.run(["brief"], c.home).stderr, /the owner/, "the home directory is no project");

  const block = "<!-- waypost:agents v4 -->\nx\n<!-- /waypost:agents -->\n";
  writeFileSync(join(c.dir("clone"), "GEMINI.md"), block);
  assert.match(c.run(["brief"], c.dir("clone")).stderr, /its own files use Waypost, only this checkout is not bound: an agent asks the owner, then `waypost bind <vault-path>`/);
  mkdirSync(join(c.dir("clone"), "docs", "vault", "adr"), { recursive: true });
  assert.match(c.run(["next"], c.dir("clone")).stdout, /then `waypost bind docs\/vault` in /);
  rmSync(join(c.dir("clone"), "GEMINI.md"));
  assert.match(c.run(["next"], c.dir("clone")).stdout, /this project does not use Waypost/, "a docs/vault/adr alone may be anyone's");
  writeFileSync(join(c.dir("clone"), "docs", "vault", ".projectstore.json"), "{}");
  assert.match(c.run(["next"], c.dir("clone")).stdout, /then `waypost bind docs\/vault` in /);

  const pkg = join(c.dir("mono"), "packages", "a");
  mkdirSync(join(pkg, ".waypost"), { recursive: true });
  writeFileSync(join(pkg, ".waypost", "projectstore.json"), "{}");
  c.codex(c.dir("one"), pkg);
  const list = c.run(["setup", "--projects"]).stdout;
  assert.doesNotMatch(list, /mono/, "a monorepo with a bound package is in use");
  assert.match(list, /clone {2}\(.*this checkout is not bound/);
  for (const n of ["clone", "mono"]) {
    assert.equal(c.run(["setup", "--projects", "none", "."], c.dir(n)).status, 0, n);
    assert.match(c.run(["brief"], c.dir(n)).stderr, /the owner declined Waypost for this project/, "the no counts before what the files say");
  }
});

test("brief and the end of setup keep the reminder; WAYPOST_NO_OFFER hides it", (t) => {
  const c = computer(t, ["one", "two"]);
  c.codex(c.dir("one"), c.dir("two"));
  assert.match(c.run(["setup"], c.dir("one")).stdout, /1 other project\(s\)/);
  assert.match(c.run(["brief"], c.dir("one")).stderr, /1 other project\(s\)/);
  assert.equal(c.run(["brief"], c.dir("one"), { env: { WAYPOST_NO_OFFER: "1" } }).stderr, "");
});

test("typed numbers and ranges; a typo picks nothing", () => {
  assert.deepEqual(parsePick("1, 3-4 3", 4), [0, 2, 3]);
  for (const bad of ["", "0", "5", "3-1", "yes", "1,x", "1-9", "all"]) assert.equal(parsePick(bad, 4), null, bad);
});
