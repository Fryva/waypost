// The rule's history read from real git: scripts/audit/{git,trailers,history}.mjs.
import "./env.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openRepository } from "../scripts/audit/git.mjs";
import { carriedPrefix, gitHistory } from "../scripts/audit/history.mjs";
import { judge } from "../scripts/audit/rule.mjs";
import { randomFrom } from "./helpers/random.mjs";
import { isUntouched, randomHistory } from "./helpers/scope-oracle.mjs";
import { readTrailers } from "../scripts/audit/trailers.mjs";
import { file, scopeRepo } from "./helpers/scope-repo.mjs";

const latin1 = (text) => Buffer.from(text).toString("latin1");
const adr = (paths, allow = [], status = "accepted") =>
  `---\ntype: adr\nstatus: ${status}\nprotect: ${JSON.stringify([{ paths, allow, why: "settled" }])}\n---\n`;
const files = (entries) => new Map(Object.entries(entries).map(([path, value]) => [path, typeof value === "string" ? file(value) : value]));
const kinds = (refusals) => refusals.map((r) => `${r.kind} ${r.path}`).sort();
const owner = (kind, base, id = "12345") => `sign\n\nWaypost-Scope-${kind}: yes\nWaypost-Scope-Base: ${base}\nWaypost-Scope-Repository: ${id}\n`;

// Runs `body` with these variables set, undefined meaning absent.
function withEnv(values, body) {
  const set = (all) => { for (const [key, value] of Object.entries(all)) if (value === undefined) delete process.env[key]; else process.env[key] = value; };
  const before = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  set(values);
  try { return body(); } finally { set(before); }
}

// Settings that would change what porcelain prints.
function hostile(repo) {
  const settings = {
    "log.showSignature": "true", "core.quotePath": "true", "diff.renames": "copies", "diff.ignoreSubmodules": "all", "diff.relative": "true",
    "diff.noprefix": "true", "diff.external": "false", "diff.submodule": "log", "color.ui": "always", "core.precomposeunicode": "true",
    "trailer.separators": "=", "trailer.ok.key": "Waypost-Scope-Approval", "format.pretty": "oneline", "log.follow": "true",
  };
  for (const [key, value] of Object.entries(settings)) repo.git("config", key, value);
}

test("a range gives each commit's own changes against its first parent", (t) => {
  const repo = scopeRepo(t);
  hostile(repo);
  repo.git("config", "submodule.m.ignore", "all");
  writeFileSync(join(repo.dir, ".gitmodules"), '[submodule "m"]\n\tpath = m\n\tignore = all\n');
  const base = files({ "src/a": "0", "src/b": "0", ".gitmodules": '[submodule "m"]\n\tpath = m\n\tignore = all\n', m: { mode: "160000", id: "1".repeat(40) } });
  const root = repo.commit([], base, "root\n");
  const one = repo.commit([root], new Map([...base, ["src/a", file("1")]]), "one\n");
  const empty = repo.commit([one], new Map([...base, ["src/a", file("1")]]), "empty\n");
  // A path that begins with LF, and one named like a commit of the range.
  const odd = repo.commit([empty], new Map([...base, ["\nsrc", file("1")], [one, file("1")], ["src/a", file("1")]]), "odd\n");
  const link = repo.commit([odd], new Map([...base, ["m", { mode: "160000", id: "2".repeat(40) }]]), "link\n");
  const orphan = repo.commit([], files({ "src/z": "z" }), "orphan\n");
  const merged = repo.commit([link, orphan], new Map([...base, ["src/z", file("z")], ["src/b", file("moved")]]), "merge\n");
  const history = gitHistory(openRepository(repo.dir));
  const range = new Map(history.range(root, merged).map((c) => [c.id, c]));
  assert.equal(range.size, 6);
  const changed = (id) => [...range.get(id).changed].sort();
  assert.deepEqual(changed(one), ["src/a"]);
  assert.deepEqual(changed(empty), []);
  assert.deepEqual(changed(odd), ["\nsrc", one].sort());
  assert.deepEqual(changed(link), ["\nsrc", one, "m", "src/a"].sort());
  assert.deepEqual(changed(orphan), ["src/z"]);
  assert.deepEqual(changed(merged), ["m", "src/b", "src/z"]);
  assert.deepEqual(range.get(merged).parents, [link, orphan]);
  assert.deepEqual(range.get(orphan).parents, []);
  assert.deepEqual(history.range(merged, merged), []);
  assert.equal(history.tree(root).get("m"), `160000 ${"1".repeat(40)}`);
  const id = history.tree(root).get(".gitmodules").split(" ")[1];
  assert.equal(history.blobs([id, id], String).get(id), base.get(".gitmodules").content);
  const before = repo.commit([], files({ "src/old": "the same text\n" }), "before\n");
  const renamed = repo.commit([before], files({ "lib/new": "the same text\n" }), "renamed\n");
  assert.deepEqual([...history.range(before, renamed)[0].changed].sort(), ["lib/new", "src/old"]);
});

test("refs/replace and an exported git environment change nothing", (t) => {
  const repo = scopeRepo(t), other = scopeRepo(t);
  const root = repo.commit([], files({ "src/a": "0" }), "root\n");
  const edit = repo.commit([root], files({ "src/a": "1" }), "edit\n");
  const clean = repo.commit([root], files({ "src/a": "0" }), "clean\n");
  repo.git("replace", edit, clean);
  const exported = { GIT_DIR: join(other.dir, ".git"), GIT_WORK_TREE: other.dir, GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "core.bare", GIT_CONFIG_VALUE_0: "x",
    GIT_CONFIG_PARAMETERS: "'core.bare=x'", GIT_LITERAL_PATHSPECS: "0", GIT_NO_REPLACE_OBJECTS: "" };
  withEnv(exported, () => assert.deepEqual(gitHistory(openRepository(repo.dir)).range(root, edit).map((c) => c.changed), [["src/a"]]));
});

test("only a commit's own id below the base is an ancestor", (t) => {
  const repo = scopeRepo(t);
  const root = repo.commit([], files({ a: "0" }), "root\n"), main = repo.commit([root], files({ a: "1" }), "main\n");
  const side = repo.commit([root], files({ a: "2" }), "side\n");
  const tag = repo.write("tag", Buffer.from(`object ${root}\ntype commit\ntag v1\ntagger A <a@example.com> 1700000000 +0000\n\nv1\n`));
  const { isAncestor, blobs } = gitHistory(openRepository(repo.dir));
  assert.ok(isAncestor(root, main) && isAncestor(main, main));
  for (const id of [side, tag, "0".repeat(40), repo.write("blob", Buffer.from("x"))]) assert.equal(isAncestor(id, main), false);
  assert.throws(() => blobs(["0".repeat(40)], String), /no object/);
  assert.throws(() => openRepository(tmpdir()), /git rev-parse failed/);
});

test("a path a pathspec cannot carry goes by its leading directory", () => {
  const cases = { "src/auth.js": "src/auth.js", "src/caf\u00e9/x": "src", "src\\auth.js": "", "C:x/y": "", "1:x": "", "src/a:b": "src/a:b",
    "src/../evil": "src", "./a": "", "a//b": "a", "docs/a\\b/c": "docs", "src/*": "src/*", ":x": "", "\u00e9/x": "" };
  for (const [path, prefix] of Object.entries(cases)) assert.equal(carriedPrefix(path), prefix, path);
  assert.equal(carriedPrefix(latin1("src/caf\u00e9")), latin1("src/caf\u00e9"));
});

test("a change made and undone is seen on every kind of path", (t) => {
  const repo = scopeRepo(t);
  hostile(repo);
  const odd = ["src/plain", latin1("src/caf\u00e9"), latin1("src/cafe\u0301"), "src/\u00e9", "src\\auth.js", "C:x/y", "1:x", latin1("\u00e9:x/y"), "src/../evil",
    "src/a*", "src/[id]", ":(top)x", "src/ -x", "-x", "src/new\nline"];
  const quiet = ["src/quiet", "src/abc", "src/i", latin1("src/quiet\u00e9")];
  const all = (content) => [...odd.map((path) => [path, file(content)]), ...quiet.map((path) => [path, file("0")])];
  const x = repo.commit([], new Map(all("0")), "x\n");
  const there = repo.commit([x], new Map(all("1")), "there\n"), back = repo.commit([there], new Map(all("0")), "back\n");
  const { changedSince } = gitHistory(openRepository(repo.dir));
  for (const path of odd) assert.deepEqual([...changedSince(x, back, [path])], [path], JSON.stringify(path));
  const carried = [...odd, ...quiet].filter((path) => carriedPrefix(path) !== "");
  assert.deepEqual([...changedSince(x, back, carried)].sort(), carried.filter((path) => odd.includes(path)).sort());
  assert.deepEqual([...changedSince(x, back, [...odd, ...quiet])].sort(), [...odd].sort());
  assert.deepEqual([...changedSince(x, back, quiet)], []);
  assert.deepEqual([...changedSince(x, x, odd)], []);
  assert.deepEqual([...changedSince(there, back, ["src/plain"])], ["src/plain"]);
  // A branch forked before x is on no path from x.
  const start = repo.commit([], new Map(all("9")), "start\n");
  const from = repo.commit([start], new Map(all("0")), "from\n"), side = repo.commit([start], new Map(all("8")), "side\n");
  assert.deepEqual([...changedSince(from, repo.commit([from, side], new Map(all("0")), "merge\n"), odd)], []);
});

test("more paths than one command line holds are asked in batches", (t) => {
  const repo = scopeRepo(t);
  const paths = Array.from({ length: 1500 }, (_, i) => `src/${"d".repeat(90)}/${i}`);
  const x = repo.commit([], new Map(paths.map((path) => [path, file("0")])), "x\n");
  const b = repo.commit([x], new Map(paths.map((path, i) => [path, file(i % 500 === 7 ? "1" : "0")])), "b\n");
  assert.deepEqual([...gitHistory(openRepository(repo.dir)).changedSince(x, b, paths)].sort(), [paths[7], paths[507], paths[1007]].sort());
});

test("trailers are read by git's parser with no repository or configuration", (t) => {
  const repo = scopeRepo(t);
  hostile(repo);
  const root = repo.commit([], files({ a: "0" }), "root\n");
  const messages = {
    "subject\n\nWaypost-Story: WP-1/a\nOther: x\n": [["Waypost-Story", "WP-1/a"], ["Other", "x"]],
    "subject\n\nwaypost-scope-approval : yes\n": [["waypost-scope-approval", "yes"]],
    "subject\n\nok: yes, waypost-\n": [["ok", "yes, waypost-"]],
    "subject\n\nWaypost-Story=WP-1/a\n": [],
    "Waypost-Story: WP-1/a\n": [],
    "subject\n\nWaypost-Story: WP-1/a\n\nlast words\n": [],
    "subject\n\nbody\n---\n\nWaypost-Story: WP-1/a\n": [["Waypost-Story", "WP-1/a"]],
    "subject\n\nWaypost-Story: WP-1/\n  a\n": [["Waypost-Story", "WP-1/ a"]],
    "subject\n\nWaypost-Story: caf\u00e9/x\n": [["Waypost-Story", "caf\u00e9/x"]],
    "": [],
    "subject only": [],
    "\nWaypost-Story: WP-1/a\n": [],
    " \t\n\r\n\nWaypost-Story: WP-1/a\n": [],
    "\nsubject\n\nWaypost-Story: WP-1/a\n": [["Waypost-Story", "WP-1/a"]],
    "subject\n\nWaypost-Story: WP-1/a\u00a0\n": [["Waypost-Story", "WP-1/a\u00a0"]],
  };
  const read = () => readTrailers(Object.keys(messages).map((m) => Buffer.from(m)));
  assert.deepEqual(read(), Object.values(messages));
  writeFileSync(join(repo.dir, ".gitconfig"), '[trailer "ok"]\n\tkey = Waypost-Scope-Approval\n');
  withEnv({ HOME: repo.dir, USERPROFILE: repo.dir, XDG_CONFIG_HOME: undefined, GIT_CONFIG_GLOBAL: undefined }, () =>
    assert.deepEqual(read(), Object.values(messages)));
  let head = root;
  const ids = Object.keys(messages).map((message, i) => (head = repo.commit([head], files({ a: String(i) }), message)));
  const range = new Map(gitHistory(openRepository(repo.dir)).range(root, head).map((c) => [c.id, c.trailers]));
  assert.deepEqual(ids.map((id) => range.get(id)), Object.values(messages));
});

test("a signature header is no part of the message, and no temporary file stays", (t) => {
  const repo = scopeRepo(t);
  const root = repo.commit([], files({ a: "0" }), "root\n");
  const body = `tree ${repo.tree(files({ a: "1" }))}\nparent ${root}\nauthor A <a@example.com> 1 +0000\ncommitter A <a@example.com> 1 +0000\n`
    + "gpgsig -----BEGIN SSH SIGNATURE-----\n \n Waypost-Story: WP-1/a\n -----END SSH SIGNATURE-----\n\nsubject\n\nWaypost-Story: WP-2/b\n";
  const signed = repo.write("commit", Buffer.from(body));
  const temporary = join(repo.dir, "tmp");
  mkdirSync(temporary);
  withEnv({ TMPDIR: temporary, TEMP: temporary, TMP: temporary }, () =>
    assert.deepEqual(gitHistory(openRepository(repo.dir)).range(root, signed)[0].trailers, [["Waypost-Story", "WP-2/b"]]));
  assert.deepEqual(readdirSync(temporary), []);
});

test("the verdict is one from any directory, and approvals follow bytes", (t) => {
  const repo = scopeRepo(t);
  hostile(repo);
  const evil = "src/../evil", dos = "src\\auth.js", acute = latin1("src/caf\u00e9"), raw = "src/\u00ff";
  const base = { "docs/adr/a.md": adr(["src"]), "adr/b.md": adr(["src\\auth.js"]), [evil]: "0", [dos]: "0", [acute]: "0", [raw]: "0", "src/a*": "0", "src/abc": "0" };
  const root = repo.commit([], files(base), "root\n");
  const next = { ...base, [evil]: "1", [dos]: "1", [acute]: "1", [raw]: "1", "src/a*": "1" };
  const edit = repo.commit([root], files(next), "edit\n");
  const approval = repo.commit([edit], files(next), owner("Approval", root));
  const undone = repo.commit([repo.commit([root], files({ ...next, "src/a*": "0" }), "there\n")], files(base), "back\n");
  const merged = repo.commit([approval, undone], files(next), "merge\n");
  const verdict = (b, h, dir = repo.dir) => kinds(judge({ history: gitHistory(openRepository(dir)), base: b, head: h }));
  const zoned = [evil, dos, acute, raw, "src/a*"].map((path) => `zone ${path}`).sort();
  assert.deepEqual(verdict(root, edit), zoned);
  assert.deepEqual(verdict(root, approval), []);
  assert.deepEqual(verdict(undone, merged), zoned.filter((line) => line !== "zone src/a*"));
  mkdirSync(join(repo.dir, "src", "deep"), { recursive: true });
  writeFileSync(join(repo.dir, "src", "deep", "x"), "");
  assert.deepEqual(verdict(root, edit, join(repo.dir, "src", "deep")), zoned);
  // Git reads a pathspec against the directory it starts in.
  assert.deepEqual([...gitHistory(openRepository(join(repo.dir, "src", "deep"))).changedSince(root, undone, [acute])], [acute]);
});

test("the number of git processes does not follow the number of zone paths", (t) => {
  const repo = scopeRepo(t);
  const count = (n) => {
    const base = { "docs/adr/a.md": adr(["src"]) }, next = { ...base };
    for (let i = 0; i < n; i++) { base[`src/${i}`] = "0"; next[`src/${i}`] = "1"; }
    const root = repo.commit([], files(base), "root\n");
    const main = repo.commit([root], files({ ...base, lib: "1" }), "main\n");
    const signed = repo.commit([repo.commit([root], files(next), "edit\n")], files(next), owner("Approval", root));
    const merged = repo.commit([signed, main], files({ ...next, lib: "1" }), "merge\n");
    const git = openRepository(repo.dir);
    let calls = 0;
    const history = gitHistory((...args) => { calls++; return git(...args); });
    assert.deepEqual(judge({ history, base: main, head: merged }), []);
    return calls;
  };
  const few = count(2);
  assert.equal(count(400), few);
  assert.ok(few <= 24, `${few} processes`);
});

// A tree with its entries in the order given: [mode, name, id].
const rawTree = (repo, entries) => repo.write("tree", Buffer.concat(entries.flatMap(([mode, name, id]) =>
  [Buffer.from(`${mode} ${name}\0`), Buffer.from(id, "hex")])));
const rawCommit = (repo, tree, parents) => repo.write("commit", Buffer.from([`tree ${tree}`, ...parents.map((p) => `parent ${p}`),
  "author A <a@example.com> 1700000500 +0000", "committer A <a@example.com> 1700000500 +0000", "", "by hand\n"].join("\n")));

test("a directory whose entries are out of order hides no change", (t) => {
  const repo = scopeRepo(t);
  const ADR = adr(["src"]), base = { "adr/a.md": ADR, "src/a": "0" };
  const x = repo.commit([], files(base), "x\n");
  const v1 = { ...base, "src/new.js": "v1" };
  const abandoned = repo.commit([repo.commit([x], files(v1), "v1\n")], files(v1), owner("Approval", x));
  const src = (names) => rawTree(repo, names.map((name) => ["100644", name, repo.write("blob", Buffer.from(`${name} v2`))]));
  const top = (names) => rawTree(repo, [["40000", "adr", repo.tree(files({ "a.md": ADR }))], ["40000", "src", src(names)]]);
  const landed = rawCommit(repo, top(["a", "zz.js", "new.js"]), [x]);
  const history = gitHistory(openRepository(repo.dir));
  assert.deepEqual([...history.changedSince(x, landed, ["src/new.js"])], ["src/new.js"]);
  const back = repo.commit([landed, abandoned], files(v1), "merge\n");
  assert.ok(kinds(judge({ history, base: landed, head: back })).includes("zone src/new.js"));
  // The same between two ordered commits, where no snapshot shows it.
  const undone = repo.commit([landed], files(base), "undone\n");
  assert.deepEqual([...history.changedSince(x, undone, ["src/new.js"])], ["src/new.js"]);
  assert.deepEqual([...history.changedSince(x, undone, ["src/NEW.js", "src"])], [], "case and a directory's name are not the path");
});

test("what a clone leaves out or a graft rewrites is not taken for the history", (t) => {
  const repo = scopeRepo(t);
  const at = (value) => files({ "src/a": value });
  const x = repo.commit([], at("0"), "x\n");
  const undone = repo.commit([repo.commit([x], at("1"), "there\n")], at("0"), "back\n");
  const b = repo.commit([repo.commit([x], at("0"), "short\n"), repo.commit([undone], at("0"), "long\n")], at("0"), "b\n");
  repo.git("update-ref", "refs/heads/main", b);
  mkdirSync(join(repo.dir, ".git", "info"), { recursive: true });
  writeFileSync(join(repo.dir, ".git", "info", "grafts"), `${undone} ${x}\n`);
  assert.deepEqual([...gitHistory(openRepository(repo.dir)).changedSince(x, b, ["src/a"])], ["src/a"]);
  writeFileSync(join(repo.dir, ".git", "info", "grafts"), "");
  const shallow = join(repo.dir, "shallow");
  repo.git("clone", "-q", "--depth=3", `file://${repo.dir}`, shallow);
  const cut = gitHistory(openRepository(shallow));
  assert.throws(() => cut.changedSince(x, b, ["src/a"]), /git fetch --unshallow/);
  assert.throws(() => cut.range(x, b), /git fetch --unshallow/);
  // A range that is all there needs no more of the history.
  repo.git("clone", "-q", "--depth=1", `file://${repo.dir}`, join(repo.dir, "one"));
  const c = repo.git("-C", "one", "-c", "user.name=A", "-c", "user.email=a@example.com", "commit-tree", "-p", b, "-m", "c", `${b}^{tree}`);
  assert.deepEqual(gitHistory(openRepository(join(repo.dir, "one"))).range(b, c).map((commit) => commit.id), [c]);
});

test("parents come from the commits, not from a commit-graph file", (t) => {
  const repo = scopeRepo(t);
  let args = null;
  const history = gitHistory((...call) => { args = call[0]; return openRepository(repo.dir)(...call); });
  const x = repo.commit([], files({ a: "0" }), "x\n"), b = repo.commit([repo.commit([x], files({ a: "1" }), "there\n")], files({ a: "0" }), "back\n");
  repo.git("update-ref", "refs/heads/main", b);
  repo.git("commit-graph", "write", "--reachable");
  // The file's own checksum is not verified on reading; its parents are.
  const path = join(repo.dir, ".git", "objects", "info", "commit-graph"), graph = readFileSync(path);
  const chunk = graph.indexOf("CDAT"), data = Number(graph.readBigUInt64BE(chunk + 4)), order = [x, repo.git("rev-parse", `${b}^`), b].sort();
  chmodSync(path, 0o644);
  graph.writeUInt32BE(order.indexOf(x), data + order.indexOf(b) * 36 + 20);
  writeFileSync(path, graph);
  assert.equal(repo.git("rev-list", "--count", b), "2", "the forged file is read by a plain git");
  assert.equal(history.range(x, b).length, 2);
  assert.deepEqual([...history.changedSince(x, b, ["a"])], ["a"]);
  assert.ok(args);
});

test("freshness through git is freshness step by step", (t) => {
  const repo = scopeRepo(t), next = randomFrom(11), paths = ["src/a", "src/b", "docs/adr/f.md"];
  const seen = { fresh: 0, moved: 0 };
  for (let seed = 1; seed <= 60; seed++) {
    const world = randomHistory(randomFrom(seed)), ids = repo.copy(world.memory, world.order);
    const { changedSince } = gitHistory(openRepository(repo.dir));
    const long = world.pairs.filter(([, h]) => h === world.order.at(-1));
    if (!long.length) continue;
    const [x, b] = long[next(long.length)];
    const moved = changedSince(ids.get(x), ids.get(b), paths);
    for (const path of paths) {
      assert.equal(!moved.has(path), isUntouched(world, x, b, path), `seed ${seed} ${path}`);
      if (moved.has(path)) seen.moved++; else seen.fresh++;
    }
  }
  assert.ok(seen.fresh >= 20 && seen.moved >= 20, JSON.stringify(seen));
  // A merge that takes the older side's version, then one that takes it back:
  // each agrees with its own first parent, and the second hides the first there.
  const at = (value) => files({ a: value });
  const old = repo.commit([], at("0"), "old\n"), x = repo.commit([old], at("1"), "x\n");
  const taken = repo.commit([old, x], at("0"), "takes the older\n"), b = repo.commit([x, taken], at("1"), "takes it back\n");
  assert.deepEqual([...gitHistory(openRepository(repo.dir)).changedSince(x, b, ["a"])], ["a"]);
  assert.throws(() => gitHistory(openRepository(repo.dir)).changedSince(taken, x, ["a"]), /not in the history/);
});

test("output that is not what was asked for fails", () => {
  const id = "a".repeat(40), other = "b".repeat(40);
  // Answers of a git that lists one commit and gives `diff` for it.
  const range = (diff, { objects = `${id} commit 9\ntree 1\n\nb\n`, sizes = `${id} commit 9\n` } = {}) => gitHistory(([command, option]) => Buffer.from(
    { "rev-parse": "false\n", "rev-list": `${id}\n`, "diff-tree": diff, "cat-file": option === "--batch" ? objects : sizes }[command], "latin1")).range(other, id);
  const good = `\x00${id}\x00\nsrc/p\x00`;
  assert.deepEqual(range(good), [{ id, parents: [], changed: ["src/p"], trailers: [] }]);
  for (const diff of ["", good + good, `\x00${other}\x00`, `\x00${id}\x00src/p`, `\x00${id}\x00\nsrc/p`, `\x00${id}\x00src/p\x00`, `x${good}`]) {
    assert.throws(() => range(diff), /git diff-tree/, JSON.stringify(diff));
  }
  for (const wrong of [{ sizes: `${id} missing\n` }, { sizes: "" }, { objects: `${other} commit 9\ntree 1\n\nb\n` }, { objects: `${id} commit 9\ntree 1\n` }]) {
    assert.throws(() => range(good, wrong), /git (?:has no object|gave)/, JSON.stringify(wrong));
  }
  assert.throws(() => openRepository(tmpdir()), /not a git repository/);
  const twice = gitHistory(() => Buffer.from(`100644 blob ${id}\tp\x00100644 blob ${other}\tp\x00`));
  assert.throws(() => twice.tree(id), /one path twice/);
});

test("many large files are read by batches", (t) => {
  const repo = scopeRepo(t);
  const ids = Array.from({ length: 70 }, (_, i) => repo.write("blob", Buffer.alloc(1024 * 1024, i)));
  const git = openRepository(repo.dir), sizes = [];
  const { blobs } = gitHistory((...args) => { const out = git(...args); sizes.push(out.length); return out; });
  const read = blobs(ids, (bytes) => bytes[0]);
  assert.deepEqual(ids.map((id) => read.get(id)), ids.map((_, i) => i));
  assert.ok(Math.max(...sizes) < 66 * 1024 * 1024 && sizes.length === 3, String(sizes));
});

test("every message is parsed when there are more than one batch of them", () => {
  const read = readTrailers(Array.from({ length: 2003 }, (_, i) => Buffer.from(`s\n\nWaypost-Story: WP-1/${i}\n`)));
  assert.deepEqual(read.map(([[, value]]) => value), read.map((_, i) => `WP-1/${i}`));
});

test("a malformed tree is refused in the range that brings it", (t) => {
  const repo = scopeRepo(t);
  const blob = (text) => repo.write("blob", Buffer.from(text)), one = blob("1"), sub = repo.tree(files({ a: "1", b: "1" }));
  const x = repo.commit([], files({ "lib/a": "1", "lib/b": "1", top: "1" }), "x\n");
  const range = (entries, over = x) => {
    const bad = rawCommit(repo, rawTree(repo, entries), [over]);
    // Undone at once: only the range's own trees show it.
    const head = repo.commit([bad], files({ "lib/a": "1", "lib/b": "1", top: "2" }), "head\n");
    return () => gitHistory(openRepository(repo.dir)).range(over, head);
  };
  const file = "100644", folder = "40000";
  for (const [what, entries] of Object.entries({
    "a name with a slash": [[file, "lib/a", one], [file, "lib/b", one], [file, "top", one]],
    "out of order": [[file, "top", one], [folder, "lib", sub]],
    "one name twice": [[file, "a", one], [file, "a", one]],
    "a file and a directory of one name": [[file, "lib", one], [file, "lib.x", one], [folder, "lib", sub]],
    "no name": [[file, "", one]],
    "deeper": [[folder, "lib", rawTree(repo, [[file, "a/b", one]])]],
  })) assert.throws(range(entries), /malformed|empty filename/, what);
  // Git's order: a directory sorts as if its name ended with a slash.
  const good = [[file, "lib-x", one], [file, "lib.x", one], [folder, "lib", sub], [file, "lib0", one], [file, "src\\\\x", one]];
  assert.equal(range(good)().length, 2);
  assert.equal(range([["040000", "lib", sub]])().length, 2, "the mode as old tools wrote it");
});

test("a flat tree that reads like the nested one cannot land", (t) => {
  const repo = scopeRepo(t), ADR = adr(["src"]), nested = files({ "adr/a.md": ADR, "src/a": "0" });
  const x = repo.commit([], nested, "x\n");
  const flat = rawCommit(repo, rawTree(repo, [["40000", "adr", repo.tree(files({ "a.md": ADR }))], ["100644", "src/a", repo.write("blob", Buffer.from("0"))]]), [x]);
  const history = gitHistory(openRepository(repo.dir));
  assert.deepEqual(history.tree(flat), history.tree(x), "its listing shows no change");
  assert.throws(() => judge({ history, base: x, head: flat }), /malformed/);
  // Git's own words reach the message, not a hint of its.
  assert.throws(() => history.range("0".repeat(40), x), /fatal: bad object/);
});
