// `waypost commit` where an ADR protects paths (the scope ADR, §5): judged before
// it is made, and compared with what was judged once it is.
import "./env.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { START, STORY, ZONE, checkout, story, storyLines } from "./helpers/scope-checkout.mjs";
import { adr, command } from "./helpers/scope-repo.mjs";

const NO_BASIS = /a protected path has no basis, and nothing was committed/;

// An environment where a shell script runs `first` before each git.
const SHIM = { skip: process.platform === "win32" && "a shell script stands in for git" };
function shimmed(dir, first) {
  const bin = join(dir, ".git", "bin"), { stdout } = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" });
  mkdirSync(bin);
  writeFileSync(join(bin, "git"), `#!/bin/sh\nreal='${stdout.trim()}'\n${first}\nexec "$real" "$@"\n`, { mode: 0o755 });
  return { PATH: `${bin}:${process.env.PATH}` };
}

test("a commit into a zone is refused before it is made, and the index stays as it was", async (t) => {
  const { dir, git, base, put, commit, head } = checkout(t), index = join(dir, ".git", "index");
  put("src/auth/a", "2\n");
  put("src/b", "2\n");
  git("add", "src/b");
  const before = readFileSync(index);
  const refused = async (args, said = [], env) => {
    const r = await commit(args, env);
    assert.equal(r.status, 4, `${args.join(" ")}: ${r.stdout}${r.stderr}`);
    for (const one of [NO_BASIS, `protected by ${ZONE}, "settled"; allow: WP-1`, "src/auth/a: changed without a story the zone allows in this commit", `Judged against ${base.slice(0, 12)}. Put each path back as it is there`, ...said]) {
      assert.ok(one instanceof RegExp ? one.test(r.stderr) : r.stderr.includes(one), `${one}: ${r.stderr}`);
    }
    assert.equal(r.stdout, "");
    assert.equal(head(), base);
    assert.deepEqual(readFileSync(index), before);
  };
  await refused(["-m", "x", "--", "src/auth/a"], ["name it with --story"]);
  await refused(["-m", "x", "--dry-run", "--", "src/auth/a"]);
  await refused(["-m", "x", "--force", "--", "src/auth/a"]);
  await refused(["-m", "x", "--all"]);
  await refused(["-m", "x", "--tracked"]);
  await refused(["-m", "x", "--task", "T-1", "--", "src"]);
  const r = await commit(["-m", "x", "--story", "WP-2/story-c", "--", "src/auth/a"]);
  assert.equal(r.status, 4);
  assert.doesNotMatch(r.stderr, /names no story|counts once/);
});

test("a story the zone allows passes, from --story or from the claim", async (t) => {
  const { git, put, commit, dir } = checkout(t), said = () => git("log", "-1", "--format=%B");
  put("src/auth/a", "2\n");
  const named = await commit(["-m", "x", "--story", "WP-1/story-a", "--", "src/auth/a"]);
  assert.equal(named.status, 0, named.stderr);
  assert.equal(named.stderr, "");
  assert.deepEqual(storyLines(said()), ["Waypost-Story: WP-1/story-a"]);

  assert.equal((await command(dir, ["sessions", "--claim", STORY])).status, 0);
  put("src/auth/a", "3\n");
  const claimed = await commit(["-m", "x", "--task", "T-1", "--", "src/auth/a"]);
  assert.equal(claimed.status, 0, claimed.stderr);
  assert.match(claimed.stdout, /story=WP-1\/story-a task=T-1/);
  assert.match(said(), /Waypost-Story: WP-1\/story-a\nWaypost-Task: T-1/);
  // Another session's claim is not this one's.
  put("src/auth/a", "4\n");
  assert.equal((await commit(["-m", "x", "--", "src/auth/a"], { WAYPOST_SESSION_ID: "another" })).status, 4);
  // --story speaks before the claim.
  assert.equal((await commit(["-m", "x", "--story", "WP-2/story-c", "--", "src/auth/a"])).status, 4);
});

test("a claim on a story already done names no story", async (t) => {
  const { git, put, plain, commit, dir } = checkout(t);
  assert.equal((await command(dir, ["sessions", "--claim", STORY])).status, 0);
  put(STORY, story("done"));
  plain("done", STORY);
  put("src/b", "2\n");
  const r = await commit(["-m", "x", "--", "src/b"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /still claims WP-1\/story-a, which is done/);
  assert.deepEqual(storyLines(git("log", "-1", "--format=%B")), []);
  put("src/auth/a", "2\n");
  assert.equal((await commit(["-m", "x", "--", "src/auth/a"])).status, 4);
  // Nor does one on what is no story, which --story would not take.
  assert.equal((await command(dir, ["sessions", "--claim", "my work"])).status, 0);
  put("src/b", "3\n");
  const loose = await commit(["-m", "x", "--", "src/b"]);
  assert.equal(loose.status, 0, loose.stderr);
  assert.match(loose.stderr, /still claims "my work", which is no story of the vault, so the commit names no story/);
  assert.deepEqual(storyLines(git("log", "-1", "--format=%B")), []);
});

test("a claimed story the base does not hold yet is named, and opens no zone", async (t) => {
  const { dir, git, base, put, commit } = checkout(t), fresh = "docs/epics/WP-1/stories/story-new.md";
  put(fresh, story());
  assert.equal((await command(dir, ["sessions", "--claim", fresh])).status, 0);
  const r = await commit(["-m", "x", "--", fresh]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, "");
  assert.deepEqual(storyLines(git("log", "-1", "--format=%B")), ["Waypost-Story: WP-1/story-new"]);
  git("remote", "add", "origin", "https://example.invalid/x");
  git("update-ref", "refs/remotes/origin/main", base);
  put("src/auth/a", "2\n");
  const inside = await commit(["-m", "x", "--", "src/auth/a"]);
  assert.equal(inside.status, 4, inside.stderr);
  assert.ok(inside.stderr.includes(`WP-1/story-new counts once it is on ${base.slice(0, 12)}, and while it is not done there: a new story has to land first.`), inside.stderr);
});

test("the ADR that holds the only zone is not removed without its owner", async (t) => {
  const { dir, commit } = checkout(t);
  rmSync(join(dir, ZONE));
  const r = await commit(["-m", "x", "--story", "WP-1/story-a", "--", ZONE]);
  assert.equal(r.status, 4, r.stderr);
  assert.match(r.stderr, /docs\/adr\/auth\.md: the change loosens, lifts or activates a zone/);
});

test("without a zone a commit is as it was: no story from the claim, no word on the message", async (t) => {
  const { [ZONE]: _, ...start } = START, { git, put, commit, dir, hook } = checkout(t, start);
  assert.equal((await command(dir, ["sessions", "--claim", STORY])).status, 0);
  put("src/auth/a", "2\n");
  hook("pre-commit", "echo ran >> .git/ran; echo 2 > src/auth/new; git add src/auth/new");
  const r = await commit(["-m", "x\n\nWaypost-Scope-Approval: yes", "--", "src/auth/a"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, "");
  assert.equal(readFileSync(join(dir, ".git", "ran"), "utf8"), "ran\n");
  assert.equal(git("diff", "--name-only", "HEAD~1", "HEAD"), "src/auth/a\nsrc/auth/new");
  hook("pre-commit", "exit 0");
  assert.deepEqual(storyLines(git("log", "-1", "--format=%B")), []);
  // The first candidate makes a repository one with zones, and lands as an owner's.
  put(ZONE, START[ZONE]);
  const first = await commit(["-m", "x", "--", ZONE], { WAYPOST_SESSION_ID: "no-claim" });
  assert.equal(first.status, 4, first.stderr);
  assert.match(first.stderr, /only a fence commit signed by the owner may do/);
  assert.doesNotMatch(first.stderr, /names no story/);
  // The audit's own zone does the same with its pin.
  put(".github/waypost/pin", "1\n");
  const pinned = await commit(["-m", "x", "--", ".github/waypost/pin"]);
  assert.equal(pinned.status, 0, pinned.stderr);
  assert.deepEqual(storyLines(git("log", "-1", "--format=%B")), ["Waypost-Story: WP-1/story-a"]);
  put(".github/waypost/pin", "2\n");
  const moved = await commit(["-m", "x", "--", ".github/waypost/pin"]);
  assert.equal(moved.status, 4);
  assert.match(moved.stderr, /protected by the audit's own zone/);
});

test("what a proposed ADR would protect is a note", async (t) => {
  const { put, commit } = checkout(t, { ...START, [ZONE]: adr(["src/auth"], ["WP-1"], "proposed") });
  put("src/auth/a", "2\n");
  const r = await commit(["-m", "x", "--", "src/auth/a"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /note: this would be refused once the ADR is accepted:\n +protected by docs\/adr\/auth\.md/);
});

test("the message names what Waypost writes, and nothing an owner would", async (t) => {
  const { dir, git, base, put, commit, head } = checkout(t);
  put("src/auth/a", "2\n");
  const say = (message, env, ...more) => commit(["-m", message, "--story", "WP-1/story-a", ...more, "--", "src/auth/a"], env);
  const refused = async (message, said, env) => {
    const r = await say(message, env);
    assert.equal(r.status, 4, `${message}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, said);
    assert.match(r.stderr, /Nothing was committed\.\n$/);
    assert.equal(head(), base);
  };
  const owners = /a line of the message begins with "waypost-scope-approval:", which only the owner writes/i;
  await refused("x\n\nWaypost-Scope-Approval: yes", owners);
  await refused("x\n\nwaypost-scope-approval : yes", owners);
  await refused("x\n\n---\nWaypost-Scope-Approval: yes\n\nmore", owners);
  await refused(`x\n\n${" indented\n".repeat(8)} Waypost-Scope-Approval: yes`, owners);
  await refused("x\n\nWaypost-Story: WP-2/story-c", /not the ones Waypost writes \(Waypost-Story\)\. Leave them out: a story is named with --story/);
  await refused("x\n\nwaypost-story: WP-1/story-a", /\(waypost-story\)/);

  // A value from the environment is one line, whatever it holds.
  git("config", "trailer.ok.key", "Waypost-Scope-Approval");
  const r = await say("Speak of Waypost-Scope-Approval: in a line\n\nReviewed-by: B\nok: yes", { WAYPOST_HARNESS: "claude\nWaypost-Scope-Approval: yes" });
  assert.equal(r.status, 0, r.stderr);
  const lines = readFileSync(join(dir, ".git", "COMMIT_EDITMSG"), "utf8").split("\n");
  assert.ok(lines.includes("Waypost-Harness: claude Waypost-Scope-Approval: yes"), lines.join("\n"));
  assert.ok(!lines.some((line) => line.startsWith("Waypost-Scope-")));
});

// The commit that was judged is an object no ref names: the one git finds
// unreachable once the real one is made. Gives the tree and first parent of each.
function judged(git) {
  const found = git("fsck", "--unreachable", "--no-reflogs").split("\n").filter((line) => line.startsWith("unreachable commit ")).map((line) => git("rev-parse", `${line.split(" ")[2]}^{tree}`, `${line.split(" ")[2]}^1`));
  git("reflog", "expire", "--expire=now", "--all");
  git("prune", "--expire=now");
  return found;
}

test("the tree that is judged is the tree that is committed, in every mode", async (t) => {
  const { dir, git, put, commit } = checkout(t, { ...START, "src/dir/x": "1\n", "src/gone": "1\n", "src/run": "1\n" });
  const same = async (args, paths) => {
    const r = await commit(["-m", "x", ...args]);
    assert.equal(r.status, 0, r.stderr);
    const found = judged(git);
    assert.deepEqual(found, [git("rev-parse", "HEAD^{tree}", "HEAD^1")], args.join(" "));
    assert.equal(git("diff", "--name-only", "--no-renames", "HEAD~1", "HEAD"), paths.join("\n"));
  };
  judged(git);
  // Another session's staged zone path is not in this commit.
  put("src/auth/a", "theirs\n");
  git("add", "src/auth/a");
  rmSync(join(dir, "src/dir"), { recursive: true });
  put("src/dir", "now a file\n");
  rmSync(join(dir, "src/gone"));
  put("src/new", "1\n");
  put("src/b", "2\r\n");
  git("config", "core.autocrlf", "input");
  await same(["--", "src/dir", "src/gone", "src/new", "src/b"], ["src/b", "src/dir", "src/dir/x", "src/gone", "src/new"]);
  // It is in one that takes the index.
  put("src/b", "3\n");
  for (const args of [[], ["--all"], ["--tracked"]]) {
    git("add", "src/b");
    assert.equal((await commit(["-m", "x", ...args])).status, 4, args.join(" "));
  }
  git("reset", "-q", "--hard");
  judged(git);
  put("src/b", "3\n");
  git("add", "src/b");
  put("src/b", "4\n");
  await same([], ["src/b"]);
  await same(["--tracked"], ["src/b"]);
  put("src/newer", "1\n");
  await same(["--all"], ["src/newer"]);
  rmSync(join(dir, "src/auth/b"));
  const r = await commit(["-m", "x", "--", "src/auth/b"]);
  assert.equal(r.status, 4);
  assert.match(r.stderr, /src\/auth\/b: changed without/);
});

test("what git left in progress is judged as it is committed, and is over then", async (t) => {
  const { dir, git, base, put, plain, commit } = checkout(t);
  put("src/b", "side\n");
  plain("side", "src/b");
  git("branch", "side");
  git("reset", "-q", "--hard", base);
  put("src/b", "first\n");
  plain("first", "src/b");
  put("src/b", "second\n");
  const ours = plain("second", "src/b");
  for (const [start, state] of [[["merge", "side"], "MERGE_HEAD"], [["cherry-pick", "side"], "CHERRY_PICK_HEAD"], [["revert", "HEAD~1"], "REVERT_HEAD"], [["rebase", "side"], null]]) {
    judged(git);
    assert.throws(() => git(...start));
    if (state) assert.ok(existsSync(join(dir, ".git", state)), state);
    put("src/b", `${start[0]}\n`);
    git("add", "src/b");
    const r = await commit(["-m", "x"]);
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stderr, /WARNING/);
    assert.deepEqual(judged(git), [git("rev-parse", "HEAD^{tree}", "HEAD^1")], start[0]);
    if (state) assert.equal(existsSync(join(dir, ".git", state)), false, state);
    else git("rebase", "--quit");
    git("checkout", "-q", "-B", "main", ours);
  }
});

test("a folder that became a link, a file or a repository hides no change beside it", async (t) => {
  const { dir, git, base, put, commit, head } = checkout(t, { ...START, "site/v1/index": "1\n", "site/v1/only": "1\n" });
  const refused = async (paths, change) => {
    change();
    const r = await commit(["-m", "x", "--", ...paths]);
    assert.equal(r.status, 4, r.stdout + r.stderr);
    assert.doesNotMatch(r.stderr, /WARNING/);
    assert.match(r.stderr, /src\/auth\/a: changed without/);
    assert.equal(head(), base);
    for (const path of paths) rmSync(join(dir, path), { recursive: true });
    git("reset", "-q", "--hard");
  };
  // What is staged but kept out of the working tree is no part of such a commit.
  put("src/auth/a", "2\n");
  git("add", "src/auth/a");
  git("update-index", "--skip-worktree", "src/auth/a");
  put("src/b", "2\n");
  const kept = await commit(["-m", "x", "--", "src"]);
  assert.equal(kept.status, 0, kept.stderr);
  assert.equal(git("diff", "--name-only", "HEAD~1", "HEAD"), "src/b");
  git("update-index", "--no-skip-worktree", "src/auth/a");
  git("reset", "-q", "--hard", base);

  const linked = (path, target) => { renameSync(join(dir, path), join(dir, target)); symlinkSync(basename(target), join(dir, path)); };
  // Windows gives links only to some users.
  if (process.platform !== "win32") {
    await refused(["site", "src"], () => { linked("site/v1", "site/v2"); put("src/auth/a", "2\n"); });
    await refused(["src"], () => linked("src/auth", "src/moved"));
  }
  await refused(["src"], () => { rmSync(join(dir, "src/auth"), { recursive: true }); put("src/auth", "a file\n"); });
  await refused(["src"], () => { rmSync(join(dir, "src/auth/a")); put("src/auth/a/one", "1\n"); });
  await refused(["site", "src"], () => {
    rmSync(join(dir, "site/v1"), { recursive: true });
    git("init", "-q", "site/v1");
    git("-C", "site/v1", "-c", "user.name=T", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "x");
    put("src/auth/a", "2\n");
  });
});

test("a commit is judged where its branch left the remote's", async (t) => {
  const { git, base, put, plain, commit } = checkout(t);
  git("remote", "add", "origin", "https://example.invalid/x");
  git("update-ref", "refs/remotes/origin/main", base);
  put("src/auth/a", "2\n");
  const earlier = plain("past Waypost", "src/auth/a");
  put("src/b", "2\n");
  const other = await commit(["-m", "x", "--", "src/b"]);
  assert.equal(other.status, 0, other.stderr);
  assert.match(other.stderr, /warning: earlier commits of this branch touch protected paths without a basis/);
  assert.match(other.stderr, new RegExp(`src/auth/a: changed without a story the zone allows in ${earlier.slice(0, 12)}\n`));
  put("src/auth/a", "3\n");
  const again = await commit(["-m", "x", "--story", "WP-1/story-a", "--", "src/auth/a"]);
  assert.equal(again.status, 4);
  assert.match(again.stderr, new RegExp(`in ${earlier.slice(0, 12)}\n`));
  // Put back as the base has it, it needs no story.
  put("src/auth/a", "1\n");
  const back = await commit(["-m", "x", "--dry-run", "--", "src/auth/a"]);
  assert.equal(back.status, 0, back.stderr);
  assert.match(back.stderr, new RegExp(`^waypost commit: warning: this takes back a change of a protected path:\n  src/auth/a\n  made as ${base.slice(0, 12)} has it, without what was done in ${earlier.slice(0, 12)}\\.\n$`));
  const own = await commit(["-m", "x", "--story", "WP-1/story-a", "--", "src/auth/a"]);
  assert.equal(own.status, 0, own.stderr);
  assert.equal(own.stderr, "");
  // An ADR in force the same way, unless only its text goes back.
  const text = `${START[ZONE]}More words.\n`, wider = adr(["src/auth"], ["WP-1", "WP-2"]);
  for (const [first, isWarned] of [[text, false], [wider, true]]) {
    git("reset", "-q", "--hard", base);
    put(ZONE, first);
    const fence = plain("the owner's", ZONE);
    put(ZONE, START[ZONE]);
    const r = await commit(["-m", "x", "--story", "WP-1/story-a", "--", ZONE]);
    assert.equal(r.status, 0, r.stderr);
    if (isWarned) assert.match(r.stderr, new RegExp(`takes back a change of a protected path:\n  ${ZONE}\n.*without what was done in ${fence.slice(0, 12)}\\.\n$`));
    else assert.equal(r.stderr, "");
  }
});

test("a merge in progress is judged as a merge; one not resolved is git's to refuse", async (t) => {
  const { git, base, put, plain, commit, head } = checkout(t);
  put("src/auth/a", "2\n");
  put("src/c", "1\n");
  const side = plain("past Waypost", "src/auth/a", "src/c");
  git("reset", "-q", "--hard", base);
  put("src/b", "2\n");
  plain("ours", "src/b");
  git("merge", "-q", "--no-commit", "--no-ff", side);
  const r = await commit(["-m", "merge"]);
  assert.equal(r.status, 4, r.stderr);
  assert.match(r.stderr, new RegExp(`src/auth/a: changed without a story the zone allows in ${side.slice(0, 12)}\n`));
  assert.equal(head("MERGE_HEAD"), side);
  // Without the zone path it is an ordinary merge.
  git("checkout", "-q", "HEAD", "--", "src/auth/a");
  const merged = await commit(["-m", "merge"]);
  assert.equal(merged.status, 0, merged.stderr);
  assert.equal(head("HEAD^2"), side);

  put("src/b", "3\n");
  const ours = plain("ours", "src/b");
  git("reset", "-q", "--hard", "HEAD~1");
  put("src/b", "4\n");
  plain("theirs", "src/b");
  assert.throws(() => git("merge", "-q", ours));
  const unresolved = await commit(["-m", "merge"]);
  assert.equal(unresolved.status, 128, unresolved.stderr);
  assert.match(unresolved.stderr, /unmerged files/);
  assert.doesNotMatch(unresolved.stderr, /WARNING|protected/);
});

test("a check that cannot run warns, and the commit goes on", async (t) => {
  const { dir, git, base, put, plain, commit } = checkout(t);
  put("src/c", "1\n");
  const side = plain("side", "src/c");
  git("reset", "-q", "--hard", base);
  put("src/b", "2\n");
  plain("ours", "src/b");
  git("update-ref", "refs/remotes/origin/main", base);
  git("remote", "add", "origin", "https://example.invalid/x");
  git("merge", "-q", "--no-commit", "--no-ff", side);
  writeFileSync(join(dir, ".git", "shallow"), `${side}\n`); // its history is cut
  const r = await commit(["-m", "merge"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /WARNING: the scope rule was not checked: this clone holds only a part of the history/);
  assert.match(r.stdout, /recorded /);
});

test("git failing under the check holds no commit back", SHIM, async (t) => {
  const { dir, git, put, commit } = checkout(t);
  git("remote", "add", "origin", "https://example.invalid/x");
  put("src/auth/a", "2\n");
  for (const [i, name] of ["remote", "for-each-ref", "ls-tree", "commit-tree"].entries()) {
    const env = shimmed(dir, `case " $* " in *" ${name} "*) echo "fatal: no ${name}" >&2; exit 128;; esac`);
    const r = await commit(["-m", "x", "--", "src/auth/a"], env);
    rmSync(join(dir, ".git", "bin"), { recursive: true });
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
    assert.match(r.stderr, new RegExp(`WARNING: the scope rule was not checked: git ${name} failed: fatal: no ${name}`));
    put("src/auth/a", `after ${i}\n`);
  }
});

test("each hook runs once, and what one adds to the commit is judged after it", async (t) => {
  const { dir, git, put, commit, head, hook } = checkout(t), ran = join(dir, ".git", "ran");
  const names = ["pre-commit", "prepare-commit-msg", "commit-msg", "post-commit"];
  const note = (name) => `echo ${name} >> .git/ran`;
  for (const name of names) hook(name, note(name));
  const hooks = () => { const all = readFileSync(ran, "utf8").trim().split("\n"); rmSync(ran); return all; };
  // Git 2.54 and later also runs the hooks its configuration names.
  git("config", "hook.named.event", "pre-commit");
  git("config", "hook.named.command", note("configured"));
  git("commit", "-q", "--allow-empty", "-m", "past Waypost");
  const usual = hooks();
  assert.deepEqual(usual.filter((name) => name !== "configured"), names);
  put("src/b", "2\n");
  const quiet = await commit(["-m", "x", "--", "src/b"]);
  assert.equal(quiet.status, 0, quiet.stderr);
  assert.deepEqual(hooks(), usual);
  put("src/auth/a", "2\n");
  assert.equal((await commit(["-m", "x", "--", "src/auth/a"])).status, 4);
  assert.equal(existsSync(ran), false);
  git("checkout", "-q", "--", "src/auth/a");

  const after = async (said) => {
    const parent = head();
    put("src/b", `${parent}\n`);
    const r = await commit(["-m", "x", "--story", "WP-2/story-c", "--", "src/b"]);
    if (!said) assert.equal(r.status, 0, r.stderr);
    else {
      assert.equal(r.status, 4, r.stdout + r.stderr);
      const [, id] = /waypost commit: ([0-9a-f]+) is made and stays, but a hook or another session made it other than what was judged/.exec(r.stderr) ?? [];
      assert.equal(head(`${id}^1`), parent);
      assert.match(r.stderr, said);
      assert.match(r.stdout, new RegExp(`recorded ${id} `));
    }
    return r;
  };
  hook("pre-commit", "echo 2 > src/new; git add src/new");
  await after(null);
  hook("pre-commit", "echo 2 > src/auth/new; git add src/auth/new");
  await after(/src\/auth\/new: changed without a story/);
  hook("pre-commit", "exit 0");
  hook("post-commit", 'test -e .git/once || { touch .git/once; echo 3 > src/auth/b; git add src/auth/b; git commit -q --amend --no-edit --no-verify; }');
  await after(/src\/auth\/b: changed without a story/);
  rmSync(join(dir, ".git", "once"));
  // A commit another session puts on top is that session's.
  hook("post-commit", 'test -e .git/once || { touch .git/once; echo 4 > src/auth/b; git add src/auth/b; git commit -q -m theirs --no-verify; }');
  await after(null);
  rmSync(join(dir, ".git", "once"));
  hook("post-commit", "exit 0");
  hook("commit-msg", 'sed "s/^Waypost-Story: .*/Waypost-Story: WP-2\\/gone/" "$1" > "$1.new" && mv "$1.new" "$1"');
  await after(null);
  const lone = git("commit-tree", "HEAD^{tree}", "-m", "alone");
  hook("post-commit", `git update-ref refs/heads/main ${lone}`);
  await after(new RegExp(`HEAD is ${lone.slice(0, 12)} now, which holds neither this commit nor its parent`));
});

test("a hook that takes the story off a commit in a zone takes its basis too", async (t) => {
  const { put, commit, hook, git } = checkout(t);
  hook("commit-msg", 'grep -v "^Waypost-Story:" "$1" > "$1.new"; mv "$1.new" "$1"');
  put("src/auth/a", "2\n");
  const r = await commit(["-m", "x", "--story", "WP-1/story-a", "--", "src/auth/a"]);
  assert.equal(r.status, 4, r.stderr);
  assert.match(r.stderr, new RegExp(`src/auth/a: changed without a story the zone allows in ${git("rev-parse", "HEAD").slice(0, 12)}\n`));
  assert.match(r.stderr, /Put each path back as it is there, take the commits named here off the branch/);
});

test("the commit is found by the line git prints, on any branch and in any language", async (t) => {
  const { git, put, commit, hook } = checkout(t);
  let edits = 0;
  const made = async (message, env) => {
    put("src/b", `edit ${edits += 1}\n`);
    const r = await commit(["-m", message, "--", "src/b"], env);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, new RegExp(`recorded ${git("rev-parse", "--short=4", "HEAD")}`));
  };
  git("tag", "main");
  await made("x");
  git("switch", "-q", "-c", "fix]x");
  await made("Tidy [x cafe] notes");
  git("switch", "-q", "--detach");
  for (const lang of ["C", "de_DE.UTF-8", "ru_RU.UTF-8", "zh_CN.UTF-8"]) {
    const env = { LANG: lang, LC_ALL: lang, LANGUAGE: lang.slice(0, 5) };
    await made("x", env);
    git("checkout", "-q", "--orphan", `root-${lang}`);
    await made("x", env);
    git("switch", "-q", "--detach");
  }
  // Git names the branch HEAD is on after the hooks: another one is not this commit's.
  git("switch", "-q", "main");
  hook("post-commit", "git symbolic-ref HEAD refs/heads/root-C");
  put("src/b", "moved\n");
  const r = await commit(["-m", "x", "--", "src/b"]);
  assert.equal(r.status, 4, r.stdout + r.stderr);
  assert.match(r.stderr, /the commit is made, but git's answer does not name it/);
});

test("a commit git signs is made signed", async (t) => {
  const { dir, git, put, commit } = checkout(t), key = join(dir, ".git", "key");
  if (spawnSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", key]).status !== 0) return t.skip("no ssh-keygen");
  for (const [name, value] of [["gpg.format", "ssh"], ["user.signingKey", `${key}.pub`], ["commit.gpgSign", "true"]]) git("config", name, value);
  put("src/auth/a", "2\n");
  const r = await commit(["-m", "x", "--story", "WP-1/story-a", "--", "src/auth/a"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, "");
  assert.match(git("cat-file", "commit", "HEAD"), /^gpgsig /m);
});

test("another session's commit that slips in under this one is seen", SHIM, async (t) => {
  const { dir, git, base, put, plain, commit, head } = checkout(t);
  put("src/auth/a", "theirs\n");
  const theirs = plain("theirs", "src/auth/a");
  git("reset", "-q", "--hard", base);
  put("src/b", "2\n");
  git("add", "src/b");
  // The tree is the one judged, but on top of theirs it takes their change back.
  const r = await commit(["-m", "x"], shimmed(dir, `case " $* " in *" commit -F "*) "$real" update-ref HEAD ${theirs};; esac`));
  assert.equal(head("HEAD^1"), theirs);
  assert.equal(r.status, 4, r.stdout + r.stderr);
  assert.match(r.stderr, /is made and stays.*other than what was judged:\n[^]*src\/auth\/a: changed without a story/);
});

test("a commit of many protected paths starts as many git processes as one of a single path", SHIM, async (t) => {
  const { dir, git, put, commit } = checkout(t), log = join(dir, ".git", "started"), env = shimmed(dir, `echo "$*" >> '${log}'`);
  const started = async (status, ...args) => {
    const r = await commit(["-m", "x", ...args, "--", "src/auth"], env);
    assert.equal(r.status, status, r.stderr);
    const all = readFileSync(log, "utf8").trim().split("\n");
    rmSync(log);
    return all.length;
  };
  const counts = [];
  for (const many of [1, 30]) {
    for (let i = 0; i < many; i += 1) put(`src/auth/${many}-${i}`, "1\n");
    counts.push([await started(4), await started(0, "--story", "WP-1/story-a")]);
  }
  t.diagnostic(`git processes, refused and made: ${counts[0]}`);
  assert.deepEqual(counts[1], counts[0]);
  assert.ok(git("ls-files", "src/auth").split("\n").length > 30);
});
