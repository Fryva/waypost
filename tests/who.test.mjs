// waypost who and the places it names (ADR "Find and ask", stage 1).
import "./host-home.mjs";
import { ambientEnv } from "./env.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { hostname, tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { idHost } from "../scripts/lib-session-identity.mjs";
import * as W from "../scripts/presence-places.mjs";
import { gitDirs } from "../scripts/lib.mjs";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const HOST = hostname().split(".")[0];
const iso = (agoMs) => new Date(Date.now() - agoMs).toISOString();
const MIN = 60_000, HOUR = 60 * MIN;

const gitEnv = () => { const env = ambientEnv(); for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) delete env[k]; return env; };
function git(cwd, ...args) {
  const r = spawnSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=T", ...args], { cwd, encoding: "utf8", env: gitEnv() });
  assert.equal(r.status, 0, `git ${args.join(" ")}\n${r.stderr}`);
  return r.stdout.trim();
}
function project(t, { vault = "docs/vault" } = {}) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "wp-who-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const root = join(base, "main");
  mkdirSync(join(root, ".waypost"), { recursive: true });
  mkdirSync(join(root, vault), { recursive: true });
  writeFileSync(join(root, ".waypost", "projectstore.json"), JSON.stringify({ vault_path: vault, layout: "engineering" }));
  writeFileSync(join(root, ".gitignore"), ".waypost/\n");
  git(root, "init", "-q", "-b", "main"); git(root, "add", "-A"); git(root, "commit", "-qm", "init");
  const coord = join(root, ".git", "waypost", vault.replace(/\//g, "-"));
  mkdirSync(join(coord, "presence"), { recursive: true }); mkdirSync(join(coord, "leases"), { recursive: true });
  const common = `${root}/.git`.replace(/\\/g, "/");
  let n = 0;
  const presence = (session, extra = {}) => writeFileSync(join(coord, "presence", `${session}.json`), JSON.stringify({
    session, host: HOST, harness: "codex", os: "x", project_root: root, common_dir: common, git_dir: common, seq: 3, at: iso(0), started_at: iso(HOUR), ...extra }));
  const lease = (path, session, extra = {}) => writeFileSync(join(coord, "leases", `l${n++}.json`), JSON.stringify({
    path, base: "project", session, host: HOST, harness: "codex", common_dir: common, git_dir: common, acquired_at: iso(5 * MIN), ...extra }));
  return { base, root, coord, common, presence, lease };
}
function waypost(root, args, env = {}) {
  return spawnSync(process.execPath, [join(REPO, "bin", "waypost.mjs"), ...args], { cwd: root, encoding: "utf8", timeout: 60_000,
    env: { ...gitEnv(), WAYPOST_PROJECT_DIR: root, WAYPOST_HARNESS: "claude", WAYPOST_SESSION_ID: "claude-me", ...env } });
}
function who(root, args, env) {
  const r = waypost(root, ["who", ...args], env);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
const whoJson = (root, args, env) => JSON.parse(who(root, [...args, "--json"], env));
const row = (j, session) => j.recent.find((p) => p.session === session);

// ─── places ────────────────────────────────────────────────────────────

test("a tree is main, a named worktree, or unknown for every other layout", () => {
  const t = (common_dir, git_dir) => W.treeOf({ common_dir, git_dir });
  assert.equal(t("/r/.git", "/r/.git"), "main");
  assert.equal(t("/r/.git/", "/r/.git"), "main");
  assert.equal(t("Z:\\r\\.git", "Z:/r/.git/worktrees/fix"), "worktree fix");
  for (const g of [undefined, null, "", "/r/.git/worktrees/", "/r/.git/worktrees/a/b", "/r/.git/worktrees/..", "/r/.git/modules/x", "/else/.git"]) assert.equal(t("/r/.git", g), null, String(g));
  assert.equal(t(undefined, "/r/.git"), null);
});

test("git's own answer reads as main or the worktree in every layout", (t) => {
  const { base, root } = project(t);
  const tree = (dir) => { const d = gitDirs(dir); return W.treeOf({ common_dir: d.common, git_dir: d.git }); };
  assert.equal(tree(root), "main");
  symlinkSync(root, join(base, "alias"), "junction");
  assert.equal(tree(join(base, "alias")), "main", "a symlinked root");
  if (existsSync(join(base, "MAIN"))) assert.equal(tree(join(base, "MAIN")), "main", "another case");
  git(base, "init", "-q", "--separate-git-dir", join(base, "elsewhere.git"), join(base, "sep"));
  assert.equal(tree(join(base, "sep")), "main", "a separate git dir");
  git(root, "-c", "protocol.file.allow=always", "submodule", "add", "-q", root, "sub");
  assert.equal(tree(join(root, "sub")), "main", "a submodule");
  git(root, "worktree", "add", "-q", join(base, "wt"));
  assert.equal(tree(join(base, "wt")), "worktree wt");
});

test("the beat and a lease record both git directories", (t) => {
  const { root, coord, common } = project(t);
  const r = waypost(root, ["lease", "a.md"]);
  assert.equal(r.status, 0, r.stderr);
  for (const d of ["presence", "leases"]) {
    const rec = JSON.parse(readFileSync(join(coord, d, readdirSync(join(coord, d))[0]), "utf8"));
    assert.equal(rec.common_dir, common, d); assert.equal(rec.git_dir, common, d);
  }
});

test("places: this tree, via another host, sibling, removed, locked, live, unknown", (t) => {
  const { base, root, common, presence } = project(t);
  for (const n of ["kept", "gone", "bare", "held", "rel"]) git(root, "worktree", "add", "-q", join(base, n));
  git(root, "worktree", "remove", join(base, "gone"));
  for (const n of ["bare", "held", "rel"]) rmSync(join(base, n), { recursive: true });
  writeFileSync(join(root, ".git", "worktrees", "held", "locked"), "");
  const wt = (name, extra) => ({ git_dir: `${common}/worktrees/${name}`, at: iso(HOUR), ...extra });
  presence("same"); presence("vm", { host: "guest", host_id: "guest-id", common_dir: "/media/psf/r/.git", git_dir: "/media/psf/r/.git" });
  presence("old-version", { git_dir: undefined });
  presence("kept", wt("kept")); presence("gone", wt("gone")); presence("bare", wt("bare")); presence("held", wt("held"));
  presence("live-gone", wt("gone", { at: iso(0) }));
  presence("foreign", wt("bare", { host: "vm2", host_id: "vm2-id" }));
  writeFileSync(join(root, ".git", "worktrees", "rel", "gitdir"), "../../../../kept/.git\n");
  presence("rel", wt("rel"));
  const j = whoJson(root, ["a.md"]);
  const place = Object.fromEntries(j.recent.map((p) => [p.session, p.place.text]));
  assert.deepEqual(place, {
    same: "this tree", vm: "this tree (via guest)", "old-version": "place unknown",
    kept: "sibling worktree (worktree kept)", gone: "removed worktree gone", bare: "removed worktree bare",
    held: "sibling worktree (worktree held)", "live-gone": "sibling worktree (worktree gone)",
    foreign: "worktree bare on vm2", rel: "sibling worktree (worktree rel)",
  });
  // Seen from a linked worktree the main checkout is the sibling.
  const from = whoJson(join(base, "kept"), ["a.md"]);
  assert.equal(row(from, "same").place.text, "sibling worktree (main)");
  assert.equal(row(from, "vm").place.text, "main on guest");
  assert.equal(row(from, "kept").place.text, "this tree");
});

test("with a moved coordination_dir every place is unknown", (t) => {
  const { base, root, common } = project(t);
  writeFileSync(join(root, ".waypost", "projectstore.json"), JSON.stringify({ vault_path: "docs/vault", coordination_dir: join(base, "coord") }));
  mkdirSync(join(base, "coord", "presence"), { recursive: true });
  writeFileSync(join(base, "coord", "presence", "x.json"), JSON.stringify({ session: "x", host: HOST, common_dir: common, git_dir: common, seq: 1, at: iso(0) }));
  assert.equal(whoJson(root, ["a.md"]).recent[0].place.text, "place unknown");
});

test("records kept outside this repository's git dir never read as this tree", (t) => {
  const a = project(t), b = project(t);
  const vault = join(a.base, "shared-vault"); mkdirSync(vault);
  for (const p of [a, b]) writeFileSync(join(p.root, ".waypost", "projectstore.json"), JSON.stringify({ vault_path: vault }));
  writeFileSync(join(a.root, "a.ts"), "x\n");
  assert.equal(waypost(a.root, ["lease", "a.ts"], { WAYPOST_SESSION_ID: "claude-other" }).status, 0);
  const j = whoJson(b.root, ["a.ts", "b.ts"]);
  assert.equal(j.paths[0].leases[0].place.text, "place unknown");
  assert.equal(row(j, "claude-other").place.text, "place unknown");
});

// ─── who ───────────────────────────────────────────────────────────────

test("leases: exact, directory across the vault boundary, inside a directory, legacy", (t) => {
  const { root, presence, lease } = project(t);
  presence("h");
  lease("adr/x.md", "h", { base: "vault" });
  lease("docs", "h");
  lease("src/a.ts", "nobody", { acquired_at: iso(50 * HOUR) });
  lease("old.md", "h", { base: undefined, git_dir: undefined, common_dir: undefined });
  const rel = (arg) => whoJson(root, [arg]).paths[0].leases.map((l) => [l.relation, l.path]);
  assert.deepEqual(rel("docs/vault/adr/x.md"), [["exact", "docs/vault/adr/x.md"], ["directory", "docs"]]);
  assert.deepEqual(rel(join(root, "docs", "vault", "adr", "x.md")), [["exact", "docs/vault/adr/x.md"], ["directory", "docs"]], "absolute");
  assert.deepEqual(rel("src"), [["inside", "src/a.ts"]]);
  assert.deepEqual(rel("src/a.tsx"), []);
  assert.deepEqual(rel("docsx/a"), []);
  for (const p of ["old.md", "docs/vault/old.md"]) {
    const l = whoJson(root, [p]).paths[0].leases.find((x) => x.relation === "exact");
    assert.equal(l.ambiguous_base, true, p);
    assert.equal(l.place.text, "this tree", "the holder's record supplies the place");
  }
  const text = who(root, ["src/a.ts", "docs/readme.md", "free.md"]);
  assert.match(text, /src\/a\.ts\n  held by nobody \(codex\) on \S+ — no presence record, this tree, leased 2 d ago/);
  assert.match(text, /directory lease docs, advisory \(it does not refuse a commit\), held by h .* — live, this tree, leased 5 min ago/);
  assert.match(text, /No lease recorded: free\.md/);
});

test("a lease line names the holder's own tree, and marks this session and its other spellings", (t) => {
  const { root, common, presence, lease } = project(t);
  presence("h"); presence("me"); presence("quiet", { at: iso(HOUR) });
  lease("a.md", "quiet"); lease("a.md", "h", { git_dir: `${common}/worktrees/w` });
  lease("b.md", "claude-me"); lease("c.md", "me", { harness: "claude" });
  const text = who(root, ["a.md", "b.md", "c.md"]);
  assert.match(text, /a\.md\n  held by h .* — live, sibling worktree \(worktree w\).*\n  held by quiet .* — stale, this tree/, "live first");
  assert.match(text, /held by claude-me .* — you — /);
  assert.match(text, /held by me .* — possibly you — /);
});

test("a path in another case finds the lease where the file system ignores case", (t) => {
  const { root, presence, lease } = project(t);
  presence("h"); lease("src/Ёлка/a.md", "h");
  git(root, "config", "core.ignorecase", "true");
  assert.equal(whoJson(root, ["SRC/ёлка/A.md"]).paths[0].leases[0].relation, "exact");
  assert.equal(whoJson(root, ["SRC"]).paths[0].leases[0].relation, "inside");
  git(root, "config", "core.ignorecase", "false");
  assert.deepEqual(whoJson(root, ["SRC/ёлка/A.md"]).paths[0].leases, []);
});

test("recent sessions: order, the 24 h horizon, claims, and only for paths no live lease of this tree answers", (t) => {
  const { root, common, presence, lease } = project(t);
  presence("ended", { at: iso(MIN), proc: { pid: 2 ** 22 + 7, started: "Mon Jan  1 00:00:00 2001" } });
  presence("stale", { at: iso(3 * HOUR) });
  presence("live", { claim: { story: "E-1/story-a" } });
  presence("yesterday", { at: iso(25 * HOUR) });
  presence("ahead", { at: iso(-HOUR) });
  presence("claude-me");
  const j = whoJson(root, ["a.md"]);
  const states = j.recent.map((p) => [p.session, p.state]);
  assert.deepEqual(states.filter(([s]) => s !== "ended"), [["ahead", "live"], ["live", "live"], ["stale", "stale"]], "not this session, not yesterday's");
  // Without a process table (Windows, a sandbox) nothing can be called ended.
  if (row(j, "ended").state !== "live") assert.deepEqual(states.at(-1), ["ended", "ended"]);
  assert.match(who(root, ["a.md"]), /live \(codex\) on \S+ — live, this tree, last seen under a minute ago, on E-1\/story-a/);
  lease("a.md", "live");
  assert.deepEqual(whoJson(root, ["a.md"]).recent, []);
  assert.match(who(root, ["a.md", "b.md"]), /for 1 of 2 paths/);
  presence("gone-quiet", { at: iso(HOUR) }); lease("d.md", "gone-quiet");
  assert.ok(whoJson(root, ["d.md"]).recent.length, "neither does a stale one");
  lease("c.md", "sib", { git_dir: `${common}/worktrees/w` }); presence("sib", { git_dir: `${common}/worktrees/w` });
  assert.ok(whoJson(root, ["c.md"]).recent.length, "a sibling's live lease does not hide this tree's sessions");
});

test("after a first sight, only an observed counter change makes an old writer recent", (t) => {
  const { root, presence } = project(t);
  const started_at = iso(40 * HOUR);
  presence("slow-clock", { at: iso(30 * HOUR), started_at, seq: 1 });
  assert.equal(row(whoJson(root, ["a.md"]), "slow-clock"), undefined);
  presence("slow-clock", { at: iso(30 * HOUR), started_at, seq: 2 });
  assert.equal(row(whoJson(root, ["a.md"]), "slow-clock").state, "live");
});

test("one-shot ids are marked, worktree tag or not, and folded; stable ids are not", (t) => {
  const { root, presence } = project(t);
  const rec = (session, extra) => ({ session, host: "debian-13-6", harness: "codex", proc: { pid: 10 }, seq: 4, ...extra });
  for (const s of ["codex-debian-13-6-81035", "debian-13-6-81035", "codex-debian-13-6-81035-wt006b15"]) assert.equal(W.oneShot(rec(s)), true, s);
  assert.equal(W.oneShot(rec("codex-debian-13-6-10")), false, "the parent is the harness itself");
  assert.equal(W.oneShot(rec("codex-debian-13-6")), false, "the host name's own digits");
  assert.equal(W.oneShot(rec("codex-9b2f-778899")), false, "a terminal id with a numeric tail");
  assert.equal(W.oneShot(rec("debian-13-6-5", { proc: null, seq: 1 })), true);
  assert.equal(W.oneShot(rec("debian-13-6-5", { proc: null, seq: 2 })), false);
  // Host and harness as the pinned id spells them.
  const host = "Мой компьютер " + "x".repeat(40), id = `my_harness-${idHost(host)}-81035`;
  assert.equal(W.oneShot(rec(id, { host, harness: "my harness" })), true, id);
  for (const n of [1, 2, 3]) presence(`codex-vm-${n}`, { host: "vm", proc: { pid: 900 }, at: iso(n * HOUR) });
  const text = who(root, ["a.md"]);
  assert.match(text, /codex-vm-1 .*; one-shot id, 3 such here — may not read messages/);
  assert.doesNotMatch(text, /codex-vm-[23]/);
});

test("an id that differs only by a harness prefix or worktree tag is possibly you", () => {
  const p = (session, harness = "claude") => W.possiblySelf({ session, harness }, "claude-abc", "claude");
  assert.equal(p("abc"), true); assert.equal(p("claude-abc-wt0a1b2c"), true);
  assert.equal(p("claude-abc"), false, "this very session"); assert.equal(p("claude-abd"), false);
});

test("nobody recorded, usage, and no trace where others read", (t) => {
  const { root, coord } = project(t);
  const text = who(root, ["a.md"]);
  assert.match(text, /Nobody recorded in the last 24 h: .*Ask the owner\./);
  assert.match(text, /never ran a working `waypost` command/);
  assert.doesNotMatch(text, /Codex/);
  writeFileSync(join(root, "AGENTS.md"), "Rules.\n");
  assert.match(who(root, ["a.md"]), /Codex in its default sandbox/);
  assert.deepEqual([...readdirSync(join(coord, "presence")), ...readdirSync(join(coord, "leases"))], [], "no beat, no write");
  const mine = project(t); mine.lease("mine.md", "claude-me");
  const mixed = who(mine.root, ["mine.md", "other.md"]);
  assert.match(mixed, /Nobody recorded in the last 24 h/, "another argument's lease explains nothing here");
  for (const args of [[], ["--all"], ["--bogus", "a"], ["-x", "a"]]) {
    const r = waypost(root, ["who", ...args]);
    assert.equal(r.status, 2, args.join(" ")); assert.match(r.stderr, /usage: waypost who <path…>/);
  }
  assert.match(who(root, ["--", "-x.md"]), /No lease recorded: -x\.md/);
});

test("self-reported fields cannot hide text or drive the terminal", (t) => {
  const { root, presence, lease } = project(t);
  const evil = "a\u001b[2Jb\u202ec\u2028d\ufe0fe\u{e0101}\u009b";
  presence("p", { host: evil, harness: evil, claim: { story: evil } });
  lease(evil, "p", { session: evil, host: evil });
  const text = who(root, ["a.md", "."]);
  assert.doesNotMatch(text, /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202e\u2028\ufe0f]|\u{e0101}/u);
  assert.match(text, /\\u001b\[2Jb\\u202ec\\u2028d\\ufe0fe\\udb40\\udd01\\u009b/);
  for (const c of ["\u00a0", "\u3000", "\u3164", "\u180b"]) assert.doesNotMatch(W.shown(`a${c}b`), new RegExp(c, "u"));
  assert.equal(W.shown("a b"), '"a b"');
  assert.equal(W.shown("Ёлка"), "\"Ёлка\"");
  assert.ok(W.shown("я".repeat(5000)).length < 310);
});

test("the output is capped, --all lifts it, and 50 paths stay within a budget", (t) => {
  const { root, presence, lease } = project(t);
  for (let i = 0; i < 25; i++) { presence(`s${String(i).padStart(2, "0")}`, { at: iso(i * MIN + HOUR) }); lease(`src/f${i}.ts`, `s${String(i).padStart(2, "0")}`); }
  presence("awake");
  const text = who(root, ["src", "free"]);
  assert.equal((text.match(/5 more: --all/g) || []).length, 1, "leases");
  assert.equal((text.match(/held by/g) || []).length, 20, "lease rows");
  assert.equal((text.match(/last seen/g) || []).length, 20, "session rows");
  assert.match(text, /6 more: --all/, "sessions");
  assert.match(text, /awake/, "a live session is never behind the cut");
  assert.doesNotMatch(who(root, ["src", "free", "--all"]), /more: --all/);
  const fifty = who(root, Array.from({ length: 50 }, (_, i) => `src/f${i}.ts`));
  assert.ok(Buffer.byteLength(fifty) < 8000, `${Buffer.byteLength(fifty)} bytes`);
});

// ─── refusals ──────────────────────────────────────────────────────────

test("a path is printed bare only where every shell reads it back unchanged", (t) => {
  const bare = { "src/a.ts": "src/a.ts", "-x.md": "./-x.md", "=x.md": "./=x.md", "@types/x.ts": "./@types/x.ts", ".github/x.yml": "./.github/x.yml", "1e5": "./1e5", "~x": "./~x" };
  for (const [p, want] of Object.entries(bare)) assert.equal(W.barePath(p), want, p);
  for (const p of ["a,b.md", "%x%.md", "it's.md", "a b", "$(x)", "$HOME", "`x`", "-it's.md", "/abs", "Ёлка.md", "a;b", ""]) assert.equal(W.barePath(p), null, p);
  for (const sh of ["sh", "bash", "zsh"]) {
    const words = Object.values(bare);
    const r = spawnSync(sh, ["-c", `printf '%s\\n' ${words.join(" ")}`], { encoding: "utf8" });
    if (r.error) continue;
    assert.deepEqual(r.stdout.trim().split("\n"), words, sh);
  }
  const lines = W.whoLines(["src/a.ts", "$(touch x).md", "-b.md"]);
  assert.match(lines, /^Who and where: waypost who src\/a\.ts \.\/-b\.md$/m);
  assert.match(lines, /^Who and where: waypost who <path>, the path being "\$\(touch x\)\.md" \(quote it for your shell\)$/m);
  assert.equal(W.whoLines([]), "");
  assert.match(W.whoLines(Array.from({ length: 25 }, (_, i) => `f${i}`)), /\(5 more path\(s\) not named here\)\n$/);
});

// Run the line a refusal printed, as printed.
function follow(root, text, session) {
  const line = /waypost (who [^\n]+|sessions)$/m.exec(text);
  assert.ok(line, text);
  const r = waypost(root, line[1].split(" "));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, new RegExp(session));
  return r.stdout;
}

test("lease and commit refusals print a who line that finds the holder", (t) => {
  const { root, presence, lease } = project(t);
  presence("holder"); lease("adr/x.md", "holder", { base: "vault" }); lease("-r.md", "holder");
  mkdirSync(join(root, "docs", "vault", "adr"), { recursive: true });
  writeFileSync(join(root, "docs", "vault", "adr", "x.md"), "x\n"); writeFileSync(join(root, "-r.md"), "x\n"); writeFileSync(join(root, "free.md"), "x\n");
  const l = waypost(root, ["lease", "docs/vault/adr/x.md", "free.md"]);
  assert.match(l.stdout, /Who and where: waypost who docs\/vault\/adr\/x\.md\n/);
  assert.match(follow(root, l.stdout, "holder"), /held by holder/);
  const c = waypost(root, ["commit", "--no-reconcile", "-m", "x", "--", "docs/vault/adr/x.md", "./-r.md", "free.md"]);
  assert.equal(c.status, 1);
  assert.match(c.stderr, /Who and where: waypost who \.\/-r\.md docs\/vault\/adr\/x\.md\n/);
  assert.equal((follow(root, c.stderr, "holder").match(/held by holder/g) || []).length, 2);
  for (const out of [l.stdout, c.stderr]) assert.doesNotMatch(out, /waypost ask/);
  assert.match(waypost(root, ["brief", "--no-install"]).stdout, /without asking \(`waypost who <path>`: who and where\)/);
});

test("claim and merge refusals point to waypost sessions", (t) => {
  const { root, presence } = project(t);
  const dir = join(root, "docs", "vault", "epics", "E-1", "stories");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "story-a.md"), "---\ntype: story\nid: story-a\nepic: E-1\ntitle: a\nstatus: in-progress\n---\n");
  presence("claimer", { claim: { story: "E-1/story-a", at: iso(0) } });
  writeFileSync(join(root, "f.md"), "x\n");
  const c = waypost(root, ["commit", "--no-reconcile", "-m", "x", "--story", "E-1/story-a", "--", "f.md"]);
  assert.equal(c.status, 1); assert.match(c.stderr, /is claimed by claimer/);
  follow(root, c.stderr, "claimer");
  writeFileSync(join(root, ".git", "MERGE_HEAD"), git(root, "rev-parse", "HEAD") + "\n");
  const m = waypost(root, ["commit", "--no-reconcile", "-m", "x", "--", "f.md"]);
  assert.equal(m.status, 1); assert.match(m.stderr, /in progress in this working tree/);
  follow(root, m.stderr, "claimer");
  writeFileSync(join(root, ".git", "waypost-merge-starter"), JSON.stringify({ session: "claimer", host: "elsewhere", head: git(root, "rev-parse", "HEAD") }));
  const st = waypost(root, ["commit", "--no-reconcile", "-m", "x", "--", "f.md"]);
  assert.equal(st.status, 1); assert.match(st.stderr, /started by claimer/);
  follow(root, st.stderr, "claimer");
});
