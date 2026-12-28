// The rule's history read from real git: scripts/audit/{git,trailers,history}.mjs.
import "./env.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openRepository } from "../scripts/audit/git.mjs";
import { carriedPrefix, gitHistory } from "../scripts/audit/history.mjs";
import { judge } from "../scripts/audit/rule.mjs";
import { readTrailers } from "../scripts/audit/trailers.mjs";
import { adr, bytesOf as latin1, file, files, kinds, owner, scopeRepo } from "./helpers/scope-repo.mjs";

// Runs `body` with these variables set, undefined meaning absent.
function withEnv(values, body) {
  const set = (all) => { for (const [key, value] of Object.entries(all)) if (value === undefined) delete process.env[key]; else process.env[key] = value; };
  const before = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  set(values);
  try { return body(); } finally { set(before); }
}

const latin1Bytes = (text) => Buffer.from(text, "latin1");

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

test("files are compared by their ids, whatever a setting, an attribute or the text says", (t) => {
  for (const format of ["sha1", "sha256"]) {
    const repo = scopeRepo(t, format), blob = (text) => (text === null ? null : repo.write("blob", latin1Bytes(text)));
    hostile(repo);
    const more = { "diff.suppressBlankEmpty": "true", "diff.mnemonicPrefix": "true", "diff.orderFile": "/absent", "diff.context": "0", "diff.algorithm": "patience", "diff.wsErrorHighlight": "all",
      "diff.bad.textconv": "false", "diff.bad.command": "false", "diff.bad.binary": "true", "core.attributesFile": join(repo.dir, ".gitattributes") };
    for (const [key, value] of Object.entries(more)) repo.git("config", key, value);
    for (const at of [".gitattributes", ".git/info/attributes"]) { mkdirSync(join(repo.dir, at, ".."), { recursive: true }); writeFileSync(join(repo.dir, at), "* -diff\n* diff=bad binary eol=crlf\n"); }
    const header = "diff --git a/0 b/0\n@@ -1 +1 @@\n", cases = [
      ["a\n\nb\n", "a\n\nc\n", "@@ -1,3 +1,3 @@\n a\n \n-b\n+c\n"],
      [null, "x\n", "@@ -0,0 +1 @@\n+x\n"], ["x\n", null, "@@ -1 +0,0 @@\n-x\n"], [null, "", undefined], ["", null, undefined],
      ["x", "x\n", "@@ -1 +1 @@\n-x\n\\ No newline at end of file\n+x\n"],
      ["\0\xff\r\x1b\n", "\0\xfe\r\xe2\x80\xa8diff --git a/1 b/1\n", "@@ -1 +1 @@\n-\0\xff\r\x1b\n+\0\xfe\r\xe2\x80\xa8diff --git a/1 b/1\n"],
      [null, header, `@@ -0,0 +1,2 @@\n+${header.replace("\n@", "\n+@")}`],
      // Past ten the names no longer sort as the numbers do.
      ...["i", "j", "k", "l"].map((c) => ["1\n", `${c}\n`, `@@ -1 +1 @@\n-1\n+${c}\n`]),
    ];
    mkdirSync(join(repo.dir, "sub"));
    const read = () => gitHistory(openRepository(join(repo.dir, "sub"))).diffs(cases.map(([was, is]) => [blob(was), blob(is)])).map((bytes) => bytes?.toString("latin1"));
    const said = withEnv({ GIT_DIFF_OPTS: "-u0", GIT_EXTERNAL_DIFF: "false", GIT_CONFIG_PARAMETERS: "'diff.context=0'" }, read);
    assert.deepEqual(said, cases.map(([, , hunks]) => hunks), format);
    const history = gitHistory(openRepository(repo.dir));
    assert.deepEqual(history.diffs([]), []);
    assert.throws(() => history.diffs([[null, "1".repeat(repo.write("blob", latin1Bytes("")).length)]]), /git mktree failed/);
  }
  const said = (patch) => () => gitHistory(([command]) => Buffer.from(command === "mktree" ? `${"1".repeat(40)}\n` : patch)).diffs([[null, "2".repeat(40)]]);
  for (const patch of ["x\n", "diff --git a/x b/x\n", "diff --git a/0 b/1\n"]) assert.throws(said(patch), /unexpected patch/, patch);
});

test("the base's own line gives its first parents with their trees, the newest first", (t) => {
  for (const format of ["sha1", "sha256"]) {
    const repo = scopeRepo(t, format);
    hostile(repo);
    const root = repo.commit([], files({ a: "0" }), "root\n"), side = repo.commit([root], files({ a: "1" }), "side\n");
    const one = repo.commit([root], files({ a: "2" }), `commit ${root}\n`), merged = repo.commit([one, side], files({ a: "3" }), "merge\n");
    assert.deepEqual(gitHistory(openRepository(repo.dir)).line(merged), [merged, one, root].map((id) => [id, repo.git("rev-parse", `${id}^{tree}`)]), format);
  }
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
  // Each way git reads an alias from outside a repository, `clean` having none.
  const clean = scopeRepo(t), at = (name, text) => { writeFileSync(join(repo.dir, name), text); return join(repo.dir, name); };
  const alias = at(".gitconfig", '[trailer "ok"]\n\tkey = Waypost-Scope-Approval\n'), conditional = at("conditional", '[includeIf "gitdir:**"]\n\tpath = .gitconfig\n');
  for (const env of [{ HOME: repo.dir, USERPROFILE: repo.dir, XDG_CONFIG_HOME: undefined, GIT_CONFIG_GLOBAL: undefined }, { GIT_CONFIG_GLOBAL: conditional }, { GIT_CONFIG_SYSTEM: alias, GIT_CONFIG_NOSYSTEM: undefined },
    { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "trailer.ok.key", GIT_CONFIG_VALUE_0: "Waypost-Scope-Approval" }, { GIT_CONFIG_PARAMETERS: "'trailer.ok.key'='Waypost-Scope-Approval'" }]) {
    withEnv(env, () => {
      const git = spawnSync("git", ["interpret-trailers", "--parse"], { cwd: clean.dir, input: "subject\n\nok: yes\n", encoding: "utf8" });
      assert.match(git.stdout, /^Waypost-Scope-Approval: yes$/m, `git itself reads it: ${Object.keys(env)}`);
      assert.deepEqual(read(), Object.values(messages));
    });
  }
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
  hostile(repo);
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
  assert.ok(few <= 30, `${few} processes`);
});

test("a git that fails before it has read its input says why", (t) => {
  // More than a pipe holds, so the pipe breaks on every run.
  const git = openRepository(scopeRepo(t).dir), input = "x\n".repeat(1 << 20);
  assert.throws(() => git(["cat-file", "--batch-check", "--no-such-option"], { input }), /^Error: git cat-file failed: error: unknown option/);
});

test("output that is not what was asked for fails", () => {
  const [id, other, tree] = ["a", "b", "c"].map((c) => c.repeat(40)), body = `tree ${tree}\n\nb\n`;
  const good = `\x00${id}\x00\nsrc/p\x00`;
  // The answers of a git that lists one commit, each passed through `fault`.
  const range = (fault = (name, out) => out) => {
    const objects = { [id]: ["commit", body], [other]: ["commit", body], [tree]: ["tree", ""] };
    const about = (input, one) => input.trim().split("\n").map(one).join("");
    const answers = {
      "rev-parse": () => "false\n", "rev-list": () => `${id}\n`, "merge-base": () => `${other}\n${id}\n`, "ls-tree": () => "", "diff-tree": () => good,
      "--batch-check": (input) => about(input, (x) => `${x} ${objects[x][0]} ${objects[x][1].length}\n`),
      "--batch": (input) => about(input, (x) => `${x} ${objects[x][0]} ${objects[x][1].length}\n${objects[x][1]}\n`),
    };
    return gitHistory(([command, option], { input } = {}) => {
      const name = command === "cat-file" ? option : command;
      return Buffer.from(fault(name, answers[name](input)), "latin1");
    }).range(other, id);
  };
  assert.deepEqual(range(), [{ id, parents: [], tree, changed: ["src/p"], trailers: [] }]);
  for (const diff of ["", good + good, `\x00${other}\x00`, `\x00${id}\x00src/p`, `\x00${id}\x00\nsrc/p`, `\x00${id}\x00src/p\x00`, `x${good}`]) {
    assert.throws(() => range((name, out) => (name === "diff-tree" ? diff : out)), /git diff-tree/, JSON.stringify(diff));
  }
  const wrong = { missing: ["--batch-check", (out) => out.replace(/commit [0-9]+/, "missing")], silent: ["--batch-check", () => ""], cut: ["--batch", (out) => out.slice(0, -2)],
    another: ["--batch", (out) => out.replaceAll(other, id)] };
  for (const [what, [at, change]] of Object.entries(wrong)) {
    assert.throws(() => range((name, out) => (name === at ? change(out) : out)), /^Error: git (?:has no object|gave)/, what);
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

test("a freshness check's output grows with the commits, not with what they changed", (t) => {
  const repo = scopeRepo(t), COMMITS = 40, dos = "src\\auth.js", all = { "src/x": "0", "src/\u00e9": "0", [dos]: "0" };
  const x = repo.commit([], files(all), "x\n");
  let head = x;
  for (let i = 0; i < COMMITS; i++) head = repo.commit([head], files(Object.assign(all, { [`gen/file-${i}`]: "1" })), "more\n");
  const git = openRepository(repo.dir);
  const output = (path) => {
    let bytes = 0;
    const history = gitHistory((args, options) => {
      const out = git(args, options);
      if (args[0] === "diff-tree") bytes += out.length;
      return out;
    });
    assert.deepEqual([...history.changedSince(x, head, [path])], []);
    return bytes;
  };
  for (const path of ["src/x", "src/\u00e9"]) assert.ok(output(path) <= COMMITS * 60, path);
  assert.ok(output(dos) > COMMITS * 60, "no pathspec carries its first segment");
  // An empty root as the first parent of a merge: its step is no change of the path.
  const flat = repo.commit([repo.commit([], files({}), "empty\n"), x], files({ "src/x": "0" }), "flat\n");
  assert.deepEqual([...gitHistory(git).changedSince(x, flat, ["src/x"])], []);
});
