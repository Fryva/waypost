// The required check as CI starts it (scripts/audit/scope-audit.mjs; scope ADR, §3
// and §4), over real git: what it writes, its exit status, and signatures that
// settle what it asked for.
import { ambientEnv } from "./env.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { openRepository } from "../scripts/audit/git.mjs";
import { gitHistory } from "../scripts/audit/history.mjs";
import { review } from "../scripts/audit/review.mjs";
import { adr, bytesOf, file, files, hostile, owner, scopeRepo } from "./helpers/scope-repo.mjs";
import { strangeLine } from "./helpers/scope-review-lines.mjs";
import { armour, makeKey, withHeader } from "./helpers/ssh-signature.mjs";

const ENTRY = fileURLToPath(new URL("../scripts/audit/scope-audit.mjs", import.meta.url));
const ZONE = "docs/adr/auth.md", STORY = "---\ntype: story\nstatus: planned\n---\n";
const START = { [ZONE]: adr(["src/auth"], ["WP-1"]), "docs/adr/README.md": "index\n", "docs/epics/WP-1/stories/s.md": STORY, "src/auth/a": "1\n", "src/b": "1\n" };
const noKeygen = spawnSync("ssh-keygen", ["-l", "-f", ENTRY]).error ? "no ssh-keygen here" : false;
const gitVersion = spawnSync("git", ["--version"], { encoding: "utf8" }).stdout.match(/(\d+)\.(\d+)/).slice(1).map(Number);

// The entry started with these arguments -> { status, out, err }. What it writes is
// a review of the ADR's lines, or one line that refuses, or nothing at all.
function start(args, cwd) {
  const env = { ...ambientEnv(), HOME: cwd, LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" };
  return new Promise((done) => execFile(process.execPath, [ENTRY, ...args], { cwd, env, encoding: "latin1", maxBuffer: 1 << 28 }, (error, out, err) => {
    const status = error ? error.code : 0;
    if (![0, 2, 4].includes(status)) assert.equal(out, "", err);
    else if (!/^refused [a-z]+\n$/.test(out)) assert.equal(strangeLine(out), null, out.slice(0, 4000));
    done({ status, out, err, lines: out.split("\n").slice(0, -1) });
  }));
}

function world(t, first = START, format = "sha1") {
  const repo = scopeRepo(t, format), git = openRepository(repo.dir), keys = join(repo.dir, "keys"), key = makeKey("ssh-ed25519");
  writeFileSync(keys, `${key.line}\n`);
  // A commit of START's files, with some changed or, as null, taken away.
  const change = (parents, changed, message = "a change\n") => repo.commit(parents, files(Object.fromEntries(Object.entries({ ...first, ...changed }).filter(([, value]) => value !== null))), message);
  const sign = (id, by = key) => {
    const bytes = git(["cat-file", "commit", id]);
    return repo.write("commit", withHeader(bytes, armour(by, bytes), { name: format === "sha1" ? "gpgsig" : "gpgsig-sha256" }));
  };
  const args = (base, head) => ["--base", base, "--head", head, "--keys", keys, "--repository", "12345"];
  return { ...repo, key, change, sign, args, audit: (base, head, cwd = repo.dir) => start(args(base, head), cwd) };
}
const of = ({ lines }, word) => lines.filter((line) => line.startsWith(`${word} `));
const about = (said, word, path) => of(said, word).find((line) => line.includes(`"${path}"`));

test("nothing in a file, a name or a message acts on the terminal or reads as the audit's", async (t) => {
  const { change, audit, dir } = world(t);
  const SIGN = "sign approve h=1 b=1 t=1 push=yes";
  const text = `one\r\n\x1b[1A\x1b[2K${SIGN}\n${SIGN}\n\x1b]52;c;aGk=\x07\n\u202eabc\u200b\u034f\u115f\u3164\u00ad\u2028\u00a0\x7f\u0085\n\u2800\u{1d159}\u{16fe4} \\u{200b}\n${"\t".repeat(40)}!\n\ndiff --git a/0 b/0\n@@ -1 +1 @@\n`;
  hostile({ dir, git: (...args) => spawnSync("git", args, { cwd: dir, env: ambientEnv() }) });
  mkdirSync(join(dir, "sub"));
  const base = change([], { "src/auth/blank": "\nx\n" }), name = `src/auth/\x1b[2J\r\n${SIGN}"`;
  const head = change([base], { "src/auth/a": file(Buffer.concat([Buffer.from(text), Buffer.from([0xff, 0xfe, 10])])), "src/auth/blank": "\ny\n", [name]: "x", ".gitattributes": "* -diff\n" },
    `a change\r\n\x1b[2J\n\nWaypost-Story: WP-1/s\x1b[2J" (allowed)\n`);
  const said = await audit(base, head);
  assert.equal(said.status, 4);
  for (const line of ["-1", "+one\\u{d}", `+\\u{1b}[1A\\u{1b}[2K${SIGN}`, `+${SIGN}`, "+\\u{1b}]52;c;aGk=\\u{7}", "+\\u{202e}abc\\u{200b}\\u{34f}\\u{115f}\\u{3164}\\u{ad}\\u{2028}\\u{a0}\\u{7f}\\u{85}",
    "+\\u{2800}\\u{1d159}\\u{16fe4} \\\\u{200b}", `+${"\\t".repeat(40)}!`, "+diff --git a/0 b/0", "+@@ -1 +1 @@", "+\\x{ff}\\x{fe}", " ", "-x", "+y"]) assert.ok(said.lines.includes(line), line);
  assert.equal(of(said, "sign").length, 1);
  const shown = `src/auth/\\u{1b}[2J\\u{d}\\u{a}${SIGN}\\"`;
  assert.ok(about(said, "file", shown), "the name in one line");
  assert.match(about(said, "approves", shown), /; changed for "WP-1\/s\\u\{1b\}\[2J\\" \(allowed\)" \(not allowed\)$/);
  assert.deepEqual(of(said, "warning"), Array(2).fill('warning ".gitattributes" changes what git shows of other files; this review does not follow it'));
  // The directory it is started in has no say.
  assert.equal((await audit(base, head, join(dir, "sub"))).out, said.out);
});

test("links, submodules, modes, empty and deleted files show by their modes and ids", async (t) => {
  const { change, audit, git } = world(t), link = (content) => file(content, "120000"), module = (c) => ({ mode: "160000", id: c.repeat(40) });
  const ignored = '[submodule "m"]\n\tpath = src/auth/m\n\tignore = all\n';
  git("config", "diff.ignoreSubmodules", "all");
  const base = change([], { "src/auth/m": module("1"), "src/auth/tool": "x\n", "src/auth/gone": "bye\n", "src/auth/void": "", "src/auth/turns": "text\n" });
  const head = change([base], { "src/auth/m": module("2"), "src/auth/tool": file("x\n", "100755"), "src/auth/new": "", "src/auth/link": link("../b"), "src/auth/turns": link("text\n"), "src/auth/gone": null, "src/auth/void": null, ".gitmodules": ignored });
  const said = await audit(base, head), none = "0".repeat(40), after = (path) => said.lines[said.lines.indexOf(about(said, "file", `src/auth/${path}`)) + 1];
  const modes = (path) => about(said, "file", `src/auth/${path}`).split(" ").slice(1, 3).join(" ");
  assert.deepEqual(["m", "tool", "new", "link", "turns", "gone", "void"].map(modes), ["160000 160000", "100644 100755", "000000 100644", "000000 120000", "100644 120000", "100644 000000", "100644 000000"]);
  assert.ok(about(said, "file", "src/auth/m").includes(` ${"1".repeat(40)} ${"2".repeat(40)} `));
  assert.equal(about(said, "file", "src/auth/new").split(" ")[3], none);
  // A text for the two that have one, and none for the others.
  assert.deepEqual([after("link"), after("gone")], ["@@ -0,0 +1 @@", "@@ -1 +0,0 @@"]);
  assert.ok(said.lines.includes("\\\\ No newline at end of file"));
  assert.equal(said.lines.filter((line) => line.startsWith("@@")).length, 2);
  assert.match(of(said, "warning")[0], /"\.gitmodules" changes what git shows/);
});

test("a folder that a base from before the audit holds as a file is reviewed and taken away", { skip: noKeygen }, async (t) => {
  const { change, sign, audit, tree } = world(t), base = change([], { "src/auth/odd": { mode: "100644", id: tree(files({ a: "1\n" })) } });
  const head = change([base], {}), said = await audit(base, head);
  assert.match(about(said, "unshown", "src/auth/odd"), /^unshown 100644 000000 [0-9a-f]{40} 0{40} [1-9]\d* 0 [0-9a-f]{64} 0{64} "/);
  assert.equal((await audit(base, sign(change([head], {}, owner("Approval", base))))).status, 0);
});

test("a path that is not valid UTF-8 lies in every zone, said once", async (t) => {
  const { change, audit } = world(t, { ...START, "docs/adr/other.md": adr(["lib"], []) }), base = change([], {});
  const said = await audit(base, change([base], { "other/\xff": "x\n", [bytesOf("src/auth/\u00e9")]: "x\n" }));
  assert.equal(about(said, "approves", "other/\\x{ff}"), 'approves "other/\\x{ff}": a path not valid UTF-8 lies in every zone; changed for no single story');
  assert.equal(said.out.split("lies in every zone").length, 2);
  assert.ok(about(said, "file", "src/auth/\\u{e9}"));
});

test("a file over 1 MiB, or a change that long once escaped, is not shown", async (t) => {
  const { change, audit, write } = world(t), MIB = 1024 * 1024, put = (bytes, mode = "100644") => ({ mode, id: write("blob", Buffer.from(bytes)) });
  const over = "a\n".repeat(MIB / 2) + "a", raw = Buffer.alloc(MIB + 1, 0xff), edge = "b\n".repeat(MIB / 2), base = change([], { "src/auth/mode": put(over), "src/auth/edge": put(edge) });
  const head = change([base], { "src/auth/mode": put(over, "100755"), "src/auth/edge": put(`${edge.slice(2)}c\n`), "src/auth/noise": put(raw), "src/auth/words": put("\u0441\u043b\u043e\u0432\u043e\n".repeat(30000)) });
  const said = await audit(base, head);
  assert.deepEqual(of(said, "unshown").map((line) => /"src\/auth\/(.*)"$/.exec(line)[1]).sort(), ["noise", "words"]);
  assert.match(about(said, "unshown", "src/auth/noise"), new RegExp(` 0 ${MIB + 1} 0{64} ${createHash("sha256").update(raw).digest("hex")} "`));
  assert.ok(said.lines.includes("+c") && about(said, "file", "src/auth/mode") && said.out.length < 10000);
});

test("thirty ADR bodies and prose beside a decision are all printed", async (t) => {
  const { change, audit } = world(t), notes = (text) => Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`docs/adr/${i}.md`, `---\ntype: adr\n---\n${text} ${i}\n`]));
  // A file too long to show stands before the decision and hides none of it.
  const base = change([], notes("old")), said = await audit(base, change([base], { ...notes("new"), "docs/adr/README.md": "prose\n", "docs/adr/aa.md": "noise\n".repeat(400000), [ZONE]: adr(["src/auth"], ["WP-1", "WP-2"]) }));
  assert.equal(of(said, "file").length, 32);
  assert.deepEqual(of(said, "unshown").map((line) => line.split(" ").at(-1)), ['"docs/adr/aa.md"']);
  assert.ok(said.lines.includes(`entry "src/auth": allows "WP-1" +"WP-2" (dangling)`), of(said, "entry").join("\n"));
  for (let i = 0; i < 30; i++) assert.ok(said.lines.includes(`+new ${i}`));
  assert.ok(said.lines.includes("+prose"));
  assert.deepEqual([of(said, "decides").length, of(said, "verdict"), of(said, "other")], [1, ["verdict needs a fence signature"], []]);
});

test("the size stands first, and git runs by batches of paths", (t) => {
  const { change, dir } = world(t), base = change([], {});
  const runs = (count) => {
    const head = change([base], Object.fromEntries(Array.from({ length: count }, (_, i) => [`src/auth/${i}`, `${i}\n`]))), git = openRepository(dir);
    let started = 0;
    const { body } = review({ history: gitHistory((...args) => { started++; return git(...args); }), base, head }), text = Buffer.concat(body).toString();
    assert.equal(strangeLine(text), null);
    assert.ok(text.startsWith(`paths ${count} bytes `));
    return started;
  };
  // Five for each 64 paths printed: two to read the files, two trees and a comparison.
  assert.equal(runs(300) - runs(10), 5 * 4);
});

test("R5: a review over 64 MiB is refused and says nothing else", async (t) => {
  const { change, audit, write } = world(t), base = change([], {});
  // Six characters on the screen for each two bytes.
  const wide = (i) => ({ mode: "100644", id: write("blob", Buffer.from(`${i}\n${`${"\u00e9".repeat(100)}\n`.repeat(1700)}`)) });
  const some = (count) => change([base], Object.fromEntries(Array.from({ length: count }, (_, i) => [`src/auth/${i}`, wide(i)])));
  const [fits, over] = await Promise.all([audit(base, some(20)), audit(base, some(70))]);
  assert.equal(of(fits, "unshown").length, 0);
  assert.ok(fits.out.length > 20 * 1000 * 1000);
  assert.deepEqual([over.status, over.out], [4, "refused size\n"]);
  assert.match(over.err, /over 64 MiB: split the pull request, or shorten the ADRs/);
});

test("the entry exits 0, 2 or 4 as it was called, and without an answer it says nothing", async (t) => {
  const { change, audit, args, dir, write, git } = world(t), base = change([], {}), head = change([base], { "src/auth/a": "2\n" }), whole = args(base, head);
  const lists = { empty: "", comments: "# none\n", raw: "ssh-ed25519 AAAA\n" }, at = (name) => join(dir, name);
  for (const [name, text] of Object.entries(lists)) writeFileSync(at(name), text);
  git("update-ref", "refs/heads/main", change([head], { "src/auth/a": "3\n" }));
  git("clone", "-q", "--depth=1", `file://${dir}`, "cut");
  const put = (i, value) => whole.map((one, n) => (n === i ? value : one)), broken = change([base], { "docs/adr/new.md": adr(["src/*"]) });
  const cases = [
    [whole, 4, /^paths 1 /], [args(base, change([base], { "src/b": "2\n" })), 0, /\nverdict passed\n$/], [args(base, base), 0, /^paths 0 bytes 15\nverdict passed\n$/],
    [args(base, broken), 4, /\nrepair "docs\/adr\/new\.md": "src\/\*" in paths: a glob character.*\nverdict no signature settles this: repair the file\n$/],
    [[...whole.slice(6), ...whole.slice(0, 6)], 4, /^paths 1 /],
    ...[[], ["--help"], [...whole, "x"], [...whole, "--base", base], [...whole.slice(0, 6), "--base", base], [...whole.slice(0, 5), ...whole.slice(6), "x"], ...[0, 2, 4, 6].map((i) => [...whole.slice(0, i), ...whole.slice(i + 2)]),
      ...["HEAD", base.slice(0, 12), base.toUpperCase(), `${base}^`, ""].flatMap((id) => [put(1, id), put(3, id)]), ...["", "0x1f", "012", "0", "-1", "1".repeat(19)].map((id) => put(7, id))].map((bad) => [bad, 2, /^refused arguments\n$/]),
    ...[...Object.keys(lists), "absent", ".", "\x1b[2J"].map((name) => [put(5, at(name)), 2, /^refused keys\n$/]), [put(5, ""), 2, /^refused keys\n$/],
    [args(head, base), 2, /^refused behind\n$/], [args(change([], { "src/b": "9\n" }), head), 2, /^refused behind\n$/], [args(write("blob", Buffer.from("x")), head), 2, /^refused behind\n$/],
    // No answer: a head git does not have, no repository, and a clone that cannot say whether it holds the base.
    [args(base, git("rev-parse", "main")), 1, /^$/, /git fetch --unshallow/, join(dir, "cut")],
    [args(base, "1".repeat(40)), 1, /^$/, /git merge-base failed/], [whole, 1, /^$/, /not a git repository/, dirname(dir)],
  ];
  for (let from = 0; from < cases.length; from += 8) {
    await Promise.all(cases.slice(from, from + 8).map(async ([given, status, out, err = status === 2 ? /^scope-audit: [ -~]+\n$/ : /^/, cwd = dir]) => {
      const said = await start(given, cwd), what = given.join(" ");
      assert.equal(said.status, status, `${what}\n${said.err}`);
      assert.match(said.out, out, what);
      assert.match(said.err, err, what);
    }));
  }
  // The head's own list of keys stops nobody here, and would stop every run once it lands.
  const keys = ".github/waypost/allowed_signers";
  assert.equal(about(await audit(base, change([base], { [keys]: "ssh-ed25519 AAAA\n" })), "repair", keys), `repair "${keys}": line 1 of the list of signers is no key line`);
});

test("a body that cannot be written whole is no answer", { skip: process.platform === "win32" && "no limit on a file's size here" }, async (t) => {
  const { change, args, dir } = world(t), base = change([], {}), out = join(dir, "out"), head = change([base], { "src/auth/a": "a line of the file\n".repeat(20000) });
  const into = (limit) => {
    const { status } = spawnSync("/bin/sh", ["-c", `trap '' XFSZ; ${limit} exec "$@" > "$OUT"`, "sh", process.execPath, ENTRY, ...args(base, head)], { cwd: dir, env: { ...ambientEnv(), OUT: out } });
    return [status, readFileSync(out).length];
  };
  const [status, size] = into(""), [cut, some] = into("ulimit -f 64;");
  assert.equal(status, 4);
  assert.ok(![0, 2, 4].includes(cut) && some < size, `${cut}, ${some} of ${size}`);
});

test("what GitHub may take for a workflow is compared as git holds it", async (t) => {
  const FLOWS = ".github/workflows", { change, audit, git, write, dir } = world(t, { ...START, [`${FLOWS}/ci.yml`]: "on: push\n" }), base = change([], {});
  const make = (lines) => spawnSync("git", ["mktree", "--missing"], { cwd: dir, env: ambientEnv(), input: `${lines.join("\n")}\n`, encoding: "utf8" }).stdout.trim();
  const inside = (tree, name, id) => make([...git("ls-tree", tree).split("\n").filter((line) => !line.endsWith(`\t${name}`)), `040000 tree ${id}\t${name}`]);
  // A folder with nothing in it changes no file, and the folder above it all the same.
  const head = change([base], { "src/auth/a": "2\n" }), flows = inside(`${head}:${FLOWS}`, "empty", write("tree", Buffer.alloc(0)));
  const tree = inside(head, ".github", inside(`${head}:.github`, "workflows", flows)), text = openRepository(dir)(["cat-file", "commit", head]).toString("latin1");
  const [plain, odd] = await Promise.all([head, write("commit", Buffer.from(text.replace(/^tree .*/, `tree ${tree}`), "latin1"))].map((id) => audit(base, id)));
  assert.deepEqual([plain, odd].map((said) => [said.lines.at(-1).split(" ").at(-1), of(said, "warning").length, of(said, "file").length]), [["push=yes", 0, 1], ["push=no", 2, 1]]);
});

test("the fence commit and then the approval that the reviews ask for pass", { skip: noKeygen }, async (t) => {
  for (const format of ["sha1", "sha256"]) {
    const { change, sign, audit, git, write, dir } = world(t, START, format), base = change([], {});
    const changed = { [ZONE]: adr(["src/auth"], ["WP-1", "WP-2"]), "src/auth/a": "2\n" }, head = change([base], changed);
    // Signs what the last line says, as the recipe would: an empty commit on the head.
    const settle = (said, id = "12345", by) => {
      const [, kind, h, b, tree] = /^sign (approve|fence) h=(\S+) b=(\S+) t=(\S+) push=yes$/.exec(said.lines.at(-1));
      assert.equal(git("rev-parse", `${h}^{tree}`), tree);
      return sign(change([h], changed, owner(kind === "fence" ? "Fence" : "Approval", b, id)), by);
    };
    const first = await audit(base, head);
    assert.deepEqual([first.status, of(first, "verdict"), of(first, "leaves").length], [4, ["verdict needs a fence signature, then an approval"], 1]);
    const fence = settle(first), second = await audit(base, fence);
    assert.deepEqual([second.status, of(second, "verdict"), of(second, "decides")], [4, ["verdict needs an approval"], []], format);
    const approval = settle(second), last = await audit(base, approval);
    assert.deepEqual([last.status, last.lines.at(-1)], [0, "verdict passed"], format);

    // Neither does the same tree on a branch rebuilt without it, nor what the owner signed elsewhere and a merge brought in.
    const elsewhere = sign(change([base], changed, owner("Approval", base, "54321"))), rebuilt = change([base], changed);
    for (const id of [rebuilt, change([fence, elsewhere], changed, "ours\n")]) assert.equal((await audit(base, id)).status, 4);

    // One for another repository or by another key is an ordinary commit, and named.
    const others = await Promise.all([settle(second, "54321"), settle(second, "12345", makeKey("ssh-ed25519")), change([fence], changed, owner("Approval", base))].map(async (id) => [id, await audit(base, id)]));
    for (const [id, said] of others) assert.deepEqual([said.status, of(said, "warning")[0]], [4, `warning commit ${id} has a signature's trailers and counts as an ordinary commit`]);
    // One by a listed key that does not verify is no answer.
    const bad = openRepository(dir)(["cat-file", "commit", approval]).toString("latin1").replace("\n\nsign\n", "\n\nsigm\n"), said = await audit(base, write("commit", Buffer.from(bad, "latin1")));
    assert.deepEqual([said.status, said.out], [1, ""]);
    assert.match(said.err, /the signature of [0-9a-f]+ gives no answer/);
  }
});

test("a branch that goes on after its squash is told what landed, and the way on passes", { skip: noKeygen }, async (t) => {
  const { change, sign, audit, git } = world(t), body = (first, last) => `${first}\n2\n3\n4\n5\n6\n7\n8\n${last}\n`, base = change([], { "src/auth/a": body("1", "9") });
  const mine = { "src/auth/a": body("one", "9") }, more = { "src/auth/a": body("one", "nine") }, allowed = "more\n\nWaypost-Story: WP-1/s\n";
  const approved = sign(change([change([base], mine)], mine, owner("Approval", base))), squash = change([base], mine, "squashed\n");
  const next = change([approved], more, allowed), updated = change([next, squash], more, "update\n");
  const [before, behind, after] = await Promise.all([audit(base, approved), audit(squash, next), audit(squash, updated)]);
  assert.deepEqual([before.status, behind.out, after.status], [0, "refused behind\n", 4]);
  // Nothing changed since: the old commits explain nothing and are asked nothing.
  assert.equal((await audit(squash, change([approved, squash], mine, "update\n"))).status, 0);
  const [, way] = /^warning the changes this review shows are not in the base, though commit [0-9a-f]{40} has landed already, as [0-9a-f]{40}; to go on without it: (.*)$/.exec(of(after, "warning")[0]);
  assert.equal(way, `git switch -c <new> ${squash} && git cherry-pick --empty=drop ${next}`);
  // An empty commit and a signature made after it stop no cherry-pick: they are left out.
  const blank = change([next], more, "nothing\n"), wide = { ...more, [ZONE]: adr(["src/auth"], ["WP-1", "WP-2"]) }, fence = sign(change([blank], wide, owner("Fence", base)));
  const later = await audit(squash, change([fence, squash], wide, "update\n"));
  assert.ok(of(later, "warning")[0].endsWith(` ${next}`));
  if (gitVersion[0] < 2 || (gitVersion[0] === 2 && gitVersion[1] < 45)) return t.skip("this git has no cherry-pick --empty=drop");
  git("config", "user.name", "A");
  git("config", "user.email", "a@example.com");
  git("reset", "-q", "--hard", squash);
  for (const command of way.replace("<new>", "again").split(" && ")) git(...command.split(" ").slice(1));
  const on = await audit(squash, git("rev-parse", "HEAD"));
  assert.deepEqual([on.status, git("log", "--format=%s", `${squash}..HEAD`)], [0, "more"]);
  // The owner signs again what was left out, on the new branch.
  const again = change([git("rev-parse", "HEAD")], wide), asked = await audit(squash, again);
  assert.deepEqual(of(asked, "verdict"), ["verdict needs a fence signature"]);
  assert.equal((await audit(squash, sign(change([again], wide, owner("Fence", squash))))).status, 0);
});
