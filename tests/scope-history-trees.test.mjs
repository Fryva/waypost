// Real trees and ranges that git reads each in its own way: entries out of order
// or with a slash, a history cut short or rewritten, dates that run ahead.
import "./env.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openRepository } from "../scripts/audit/git.mjs";
import { gitHistory } from "../scripts/audit/history.mjs";
import { judge } from "../scripts/audit/rule.mjs";
import { randomFrom } from "./helpers/random.mjs";
import { isUntouched, randomHistory } from "./helpers/scope-oracle.mjs";
import { adr, files, kinds, owner, scopeRepo } from "./helpers/scope-repo.mjs";

// A tree with its entries in the order given: [mode, name, id].
const rawTree = (repo, entries) => repo.write("tree", Buffer.concat(entries.flatMap(([mode, name, id]) =>
  [Buffer.from(`${mode} ${name}\0`), Buffer.from(id, "hex")])));
const rawCommit = (repo, tree, parents, date = 1700000500, message = "by hand\n") => repo.write("commit", Buffer.from([`tree ${tree}`, ...parents.map((p) => `parent ${p}`),
  `author A <a@example.com> ${date} +0000`, `committer A <a@example.com> ${date} +0000`, "", message].join("\n")));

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
  const whole = gitHistory(openRepository(repo.dir));
  assert.deepEqual([whole.isWithin(x, b), whole.isWithin(b, x)], [true, false]);
  // A range that is all there needs no more of the history.
  repo.git("clone", "-q", "--depth=1", `file://${repo.dir}`, join(repo.dir, "one"));
  const one = gitHistory(openRepository(join(repo.dir, "one")));
  assert.throws(() => one.isWithin(x, b), /git fetch --unshallow/);
  assert.ok(one.isWithin(b, b));
  const onto = (parent) => repo.git("-C", "one", "-c", "user.name=A", "-c", "user.email=a@example.com", "commit-tree", "-p", parent, "-m", "c", `${b}^{tree}`);
  const c = onto(b), d = onto(c), e = onto(d);
  assert.deepEqual(one.range(b, e).map((commit) => commit.id), [e, d, c]);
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
  for (const old of ["040000", "40755", "0040000"]) {
    assert.equal(range([[file, "lib.x", one], [old, "lib", sub]])().length, 2, "the mode as old tools wrote it");
    assert.throws(range([[old, "lib", sub], [file, "lib.x", one]]), /malformed/);
  }
  assert.throws(range([["1", "lib", one]]), /malformed/);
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

test("a malformed tree the base has left behind does not come back", (t) => {
  const repo = scopeRepo(t), one = repo.write("blob", Buffer.from("1"));
  const flat = rawTree(repo, [["100644", "a/x", one], ["100644", "a/y", one]]), good = repo.tree(files({ "a/x": "1", "a/y": "1" }));
  const top = (lib, ...more) => rawTree(repo, [["40000", "lib", lib], ...more]), z = ["100644", "z", one];
  const old = rawCommit(repo, top(flat), []), b = rawCommit(repo, top(good), [old]);
  const side = rawCommit(repo, top(flat, z), [old]), merged = rawCommit(repo, top(flat, z), [b, side]);
  const { range } = gitHistory(openRepository(repo.dir));
  assert.throws(() => range(b, merged), /malformed/);
  assert.throws(() => range(b, rawCommit(repo, top(good, z), [b, side])), /malformed/, "on the side alone");
  // One the base's tip still has is its own, and removing it passes.
  assert.equal(range(old, rawCommit(repo, top(flat, z), [old])).length, 1);
  assert.equal(range(old, rawCommit(repo, rawTree(repo, [z]), [old])).length, 1);
  const root = rawCommit(repo, flat, []);
  assert.equal(range(root, rawCommit(repo, flat, [root])).length, 1);
});

test("a file entry that names another object is refused, and stops no later run", (t) => {
  const repo = scopeRepo(t), s0 = repo.tree(files({ a: "0" })), s1 = repo.tree(files({ a: "1" }));
  const top = (lib, ...more) => rawTree(repo, [["40000", "lib", lib], ...more]);
  const x = rawCommit(repo, top(s0), []), b = rawCommit(repo, top(s1), [x]);
  const { range } = gitHistory(openRepository(repo.dir));
  for (const id of [s0, x]) assert.throws(() => range(b, rawCommit(repo, top(s1, ["100644", "z", id]), [b])), /which is no file/);
  assert.throws(() => range(b, rawCommit(repo, top(x), [b])), /malformed/, "a directory that is a commit");
  const planted = rawCommit(repo, top(s1, ["100644", "z", s0]), [b]);
  assert.equal(range(planted, rawCommit(repo, top(s0, ["100644", "z", s0]), [planted])).length, 1, "a base that has one is still judged");
  assert.equal(range(b, rawCommit(repo, top(s1, ["100644", "z", "1".repeat(40)]), [b])).length, 1, "a file a partial clone lacks");
});

test("a commit the base holds is not of the range, whatever the dates", (t) => {
  const repo = scopeRepo(t), at = (entries) => repo.tree(files({ "adr/a.md": adr(["src"], ["WP-1"]), "epics/WP-1/stories/a.md": "---\nstatus: planned\n---\n", ...entries }));
  // An old allowed commit dated ahead, a long base below it in time, and a merge
  // that changes the file itself.
  const old = rawCommit(repo, at({ "src/x": "1" }), [], 2000000000, "old\n\nWaypost-Story: WP-1/a\n");
  let b = old;
  for (let i = 0; i < 9; i++) b = rawCommit(repo, at({ "src/x": "1", n: String(i) }), [b], 2 + i);
  const side = rawCommit(repo, at({ "src/x": "1", s: "1" }), [old], 2000000001);
  const merged = rawCommit(repo, at({ "src/x": "2", n: "8", s: "1" }), [b, side], 2000000002);
  assert.equal(repo.git("rev-list", "--count", merged, `^${b}`), "3", "git lists one that the base holds");
  const history = gitHistory(openRepository(repo.dir));
  assert.deepEqual(history.range(b, merged).map(({ id }) => id).sort(), [side, merged].sort());
  assert.deepEqual(kinds(judge({ history, base: b, head: merged })), ["zone src/x"]);
  // The same in a clone where the base is cut and the side is whole.
  repo.git("update-ref", "refs/heads/main", b);
  repo.git("update-ref", "refs/heads/side", side);
  repo.git("clone", "-q", "--depth=1", "--branch=main", `file://${repo.dir}`, "cut");
  repo.git("-C", "cut", "fetch", "-q", "--depth=9", "origin", "side");
  const local = repo.git("-C", "cut", "-c", "user.name=A", "-c", "user.email=a@example.com", "commit-tree", "-p", b, "-p", side, "-m", "m", `${side}^{tree}`);
  assert.throws(() => gitHistory(openRepository(join(repo.dir, "cut"))).range(b, local), /git fetch --unshallow/);
});

test("a commit stands after all that descend from it, whatever their dates", (t) => {
  const repo = scopeRepo(t), tree = repo.tree(files({ a: "1" })), at = (parents, date) => rawCommit(repo, tree, parents, 1700000000 + date, `${date}\n`);
  const x = at([], 0), first = at([x], 5000), left = at([first], 10), right = at([first], 100), head = at([left, right], 200);
  assert.deepEqual(gitHistory(openRepository(repo.dir)).range(x, head).map(({ id }) => id).filter((id) => id !== right), [head, left, first]);
});

test("one folder of a commit is listed, a submodule as none", (t) => {
  const repo = scopeRepo(t), link = { mode: "160000", id: "1".repeat(40) };
  const id = repo.commit([], files({ "a/b/c": "1", "a/x\xff\n": "1", ab: "1", l: { mode: "120000", content: "a" }, m: link }), "x\n"), { folder } = gitHistory(openRepository(repo.dir));
  assert.deepEqual([...folder(id, "").keys()], ["a", "ab", "l", "m"]);
  assert.deepEqual([...folder(id, "a")], [["b", `040000 ${repo.git("rev-parse", `${id}:a/b`)}`], ["x\xff\n", `100644 ${repo.git("rev-parse", `${id}:ab`)}`]]);
  for (const path of ["ab", "l", "m", "none"]) assert.equal(folder(id, path).size, 0, path);
});

test("folders without a file, piled up from a few trees, stop no later run", (t) => {
  // Git shows none of them as a change, so they land; 90 in each of 90 in each of
  // 90 are over 500 MB of names, and one text holds no more.
  const repo = scopeRepo(t), start = repo.commit([], files({ a: "1" }), "x\n"), blob = repo.git("rev-parse", `${start}:a`);
  let pile = rawTree(repo, []);
  for (let depth = 0; depth < 3; depth++) pile = rawTree(repo, Array.from({ length: 90 }, (_, i) => ["40000", `${i + 100}${"x".repeat(252)}`, pile]));
  const top = (value) => rawTree(repo, [["100644", "a", repo.write("blob", Buffer.from(value))], ["40000", "z", pile]]);
  const { range, tree } = gitHistory(openRepository(repo.dir)), landed = rawCommit(repo, top("1"), [start]), next = rawCommit(repo, top("2"), [landed]), without = repo.commit([next], files({ a: "2" }), "y\n");
  assert.deepEqual([[start, landed], [landed, next], [next, without]].map(([b, h]) => range(b, h).map(({ changed }) => changed)), [[[]], [["a"]], [[]]]);
  assert.deepEqual([...tree(landed)], [["a", `100644 ${blob}`]]);
});

test("folders in a row past git's own limit end the run", (t) => {
  const repo = scopeRepo(t), real = openRepository(repo.dir), x = repo.commit([], files({ a: "1" }), "x\n");
  // One folder in another without an end, their ids their depth.
  const id = (depth) => `f${depth.toString(16).padStart(39, "0")}`, tree = (depth) => Buffer.concat([Buffer.from("40000 a\0"), Buffer.from(id(depth + 1), "hex")]);
  let asked = 0;
  const git = (args, options) => {
    const [, digits] = /^f([0-9a-f]{39})\n$/.exec(options?.input ?? "") ?? [];
    if (!digits) return real(args, options);
    asked++;
    const depth = parseInt(digits, 16), bytes = tree(depth), head = `${id(depth)} tree ${bytes.length}\n`;
    return args.includes("--batch") ? Buffer.concat([Buffer.from(head), bytes, Buffer.from("\n")]) : Buffer.from(head);
  };
  assert.throws(() => gitHistory(git).range(x, rawCommit(repo, id(0), [x])), /more than 2048 folders deep/);
  assert.equal(asked, 2 * 2049);
});

test("a repository of SHA-256 is read alike", (t) => {
  const repo = scopeRepo(t, "sha256"), one = repo.write("blob", Buffer.from("1"));
  const x = repo.commit([], files({ "lib/a": "1" }), "x\n"), { range } = gitHistory(openRepository(repo.dir));
  assert.deepEqual(range(x, repo.commit([x], files({ "lib/a": "2", z: "1" }), "y\n"))[0].changed, ["lib/a", "z"]);
  assert.throws(() => range(x, rawCommit(repo, rawTree(repo, [["100644", "lib/a", one]]), [x])), /malformed/);
});
