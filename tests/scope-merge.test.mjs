// `waypost merge` where an ADR protects paths (the scope ADR, §5): a refusal leaves
// the merge in progress and prints a command that puts back the refused paths alone.
// And what holds with and without a zone: the story and the tasks, and --dry-run.
import "./env.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { START, STORY, ZONE, checkout, storyLines } from "./helpers/scope-checkout.mjs";
import { adr, bytesOf, command, files, owner } from "./helpers/scope-repo.mjs";
import { ambientEnv } from "./env.mjs";

const { [ZONE]: _, ...NO_ZONE } = START;

// A checkout on "ours", one commit past the base, and what merges take: `other`
// makes a commit from any parents, its files being the base's but for `changed`.
function diverged(t, start = START) {
  const repo = checkout(t, start), { dir, git, base } = repo;
  const other = (changed, message = "theirs\n", parents = [base]) => repo.object(parents, files({ ...start, ...changed }), message);
  git("reset", "-q", "--hard", other({ "src/b": "2\n" }, "ours\n"));
  const merge = (ref, args = [], { at = dir, ...env } = {}) => command(at, ["merge", ref, ...args], env);
  const merging = () => existsSync(join(dir, ".git", "MERGE_HEAD"));
  // A merge that is to change nothing here, whatever it answers.
  const untouched = async (ref, args, env) => {
    const state = () => [readFileSync(join(dir, ".git", "index")), git("status", "--porcelain", "-uall"), git("rev-parse", "HEAD"), merging()];
    git("status"); // settles the index's own times first
    const before = state(), r = await merge(ref, args, env);
    assert.deepEqual(state(), before, r.stdout + r.stderr);
    return r;
  };
  return { ...repo, other, merge, merging, untouched };
}

const DRY = ["--dry-run"];
const listed = (stdout) => stdout.split("--- would commit ---\n")[1].split("\n").filter(Boolean).map((line) => line.trim());
const commands = (stderr) => [...stderr.matchAll(/^ {4}(git .*)$/gm)].map(([, one]) => one);
const restoring = (stderr) => commands(stderr)[0] ?? null;
const run = (script, cwd) => spawnSync("sh", ["-c", script], { cwd, encoding: "utf8", env: ambientEnv() });

test("a refused merge stays in progress, and its command puts back the refused paths alone", async (t) => {
  // Windows takes no asterisk in a name.
  const star = process.platform === "win32" ? {} : { "src/auth/x*": "1\n" };
  const start = { ...START, ...star, [ZONE]: adr(["src/auth", "src/app"], ["WP-1"]), "src/auth/xyz": "1\n", "src/auth/src/auth/a": "1\n", "src/app/[id]/page.tsx": "1\n", "src/app/i/page.tsx": "1\n" };
  const { dir, git, base, put, commit, head, other, merge } = diverged(t, start), ours = head();
  const theirs = Object.fromEntries(["src/auth/a", ...Object.keys(star), "src/app/[id]/page.tsx", "src/auth/$(id)"].map((path) => [path, "2\n"]));
  const side = other({ ...theirs, "src/c": "1\n" });
  // Someone's work in progress, under names that patterns or a subfolder would reach.
  const kept = ["src/auth/xyz", "src/auth/src/auth/a", "src/app/i/page.tsx"];
  for (const path of kept) put(path, "mine\n");
  const r = await merge(side);
  assert.equal(r.status, 4, r.stdout + r.stderr);
  for (const path of Object.keys(theirs)) assert.ok(r.stderr.includes(`  ${/[^\w./]/.test(path) ? `"${path}"` : path}: changed without a story the zone allows in ${side.slice(0, 12)}\n`), r.stderr);
  assert.match(r.stderr, new RegExp(`Judged against ${ours.slice(0, 12)}\\. The merge is still in progress\\.`));
  assert.doesNotMatch(r.stderr, /--abort|names no story/);
  assert.equal(head("MERGE_HEAD"), side);
  assert.equal(head(), ours);

  const printed = restoring(r.stderr);
  for (const name of ["$(id)", "x*", "[id]"]) assert.ok(!printed.includes(name), printed);
  const restored = run(printed, join(dir, "src", "auth"));
  assert.equal(restored.status, 0, restored.stderr);
  assert.equal(git("diff", "--name-only", "--cached", base, "--", "src"), "src/b\nsrc/c");
  assert.equal(existsSync(join(dir, "src/auth/$(id)")), false);
  for (const path of Object.keys(theirs).filter((name) => name in start)) assert.equal(readFileSync(join(dir, path), "utf8"), "1\n");
  for (const path of kept) assert.equal(readFileSync(join(dir, path), "utf8"), "mine\n", path);
  const done = await commit(["-m", "merge"]);
  assert.equal(done.status, 0, done.stderr);
  assert.equal(head("HEAD^2"), side);
});

test("what another session stages during a merge leaves it, and the file stays as it is", async (t) => {
  const { dir, git, put, commit, other, merge, head } = diverged(t), side = other({ "src/b": "3\n", "src/auth/a": "2\n" });
  const stopped = await merge(side, ["--story", "WP-2/story-c", "--task", "T-1"]);
  assert.equal(stopped.status, 1, stopped.stderr);
  assert.match(stopped.stderr, /resolve them, then run `waypost commit -m "…"`:\n +src\/b\nwaypost commit: the merge is still in progress; finish it with waypost commit -m "…" --story WP-2\/story-c --task T-1\n$/);
  put("src/b", "both\n");
  put("src/auth/b", "theirs, not committed\n");
  git("add", "src/b", "src/auth/b");
  const place = join(dir, ".git", "waypost");
  writeFileSync(place, ""); // no room for the lists of paths
  const bare = await commit(["-m", "merge"]);
  assert.equal(bare.status, 4, bare.stderr);
  assert.deepEqual(commands(bare.stderr), []);
  assert.match(bare.stderr, /Put each path these commits changed back as it is there\.\n.*leave the file as it is, unstage it\.\n/);
  rmSync(place);
  const r = await commit(["-m", "merge", "--story", "WP-2/story-c"]);
  assert.equal(r.status, 4, r.stderr);
  assert.match(r.stderr, /src\/auth\/b: changed by no ordinary commit, only in a merge/);
  assert.match(r.stderr, /may be another session's \(waypost who <path>\)/);
  assert.match(r.stderr, /\n +Then finish it with waypost commit\.\n[^]*\nwaypost commit: the merge is still in progress; finish it with waypost commit -m "…" --story WP-2\/story-c\n$/);
  const both = commands(r.stderr);
  assert.equal(both.length, 2);
  for (const one of both) assert.equal(run(one, dir).status, 0);
  assert.equal(readFileSync(join(dir, "src/auth/a"), "utf8"), "1\n");
  assert.equal(readFileSync(join(dir, "src/auth/b"), "utf8"), "theirs, not committed\n");
  assert.equal(git("diff", "--cached", "--name-only"), "src/b");
  assert.equal((await commit(["-m", "merge"])).status, 0);
  assert.equal(head("HEAD^2"), side);
});

test("a folder staged in place of a protected file leaves the merge the same way", async (t) => {
  const { dir, git, put, commit, other, merge } = diverged(t), start = git("rev-parse", "HEAD");
  const staged = () => { rmSync(join(dir, "src/auth/b")); put("src/auth/b/one", "theirs, not committed\n"); git("add", "-A", "src/auth/b"); };
  // The merge did not touch the file.
  assert.equal((await merge(other({ "src/b": "3\n" }))).status, 1);
  put("src/b", "both\n");
  git("add", "src/b");
  staged();
  const r = await commit(["-m", "merge"]);
  assert.equal(r.status, 4, r.stderr);
  assert.doesNotMatch(r.stderr, /is a folder now/);
  assert.deepEqual(commands(r.stderr).map((one) => run(one, dir).status), [0]);
  assert.equal(git("diff", "--cached", "--name-only"), "src/b");
  assert.equal(readFileSync(join(dir, "src/auth/b/one"), "utf8"), "theirs, not committed\n");
  // The merge changed it too, and with the file back the folder has no place.
  git("reset", "-q", "--hard", start);
  assert.equal((await merge(other({ "src/b": "3\n", "src/auth/b": "2\n" }))).status, 1);
  put("src/b", "both\n");
  git("add", "src/b");
  staged();
  const both = await commit(["-m", "merge"]);
  assert.equal(both.status, 4, both.stderr);
  assert.match(both.stderr, /src\/auth\/b is a folder now: whatever else is in it goes too, so move out what is yours first/);
  assert.deepEqual(commands(both.stderr).map((one) => run(one, dir).status), [0]);
  assert.equal((await commit(["-m", "merge"])).status, 0);
  assert.equal(readFileSync(join(dir, "src/auth/b"), "utf8"), "1\n");
});

test("a merge that a hook stops says how it is finished", async (t) => {
  const { git, dir, hook, other, merge, commit, merging } = diverged(t), starter = join(dir, ".git", "waypost-merge-starter");
  hook("pre-commit", "exit 1");
  const r = await merge(other({ "src/c": "1\n" }), ["--story", "WP-2/story-c"]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /finish it with waypost commit -m "…" --story WP-2\/story-c\n$/);
  assert.ok(merging() && existsSync(starter));
  hook("pre-commit", "exit 0");
  const done = await commit(["-m", "merge", "--story", "WP-2/story-c"]);
  assert.equal(done.status, 0, done.stderr);
  assert.equal(done.stderr, "");
  assert.ok(!merging() && !existsSync(starter));
  assert.deepEqual(storyLines(git("log", "-1", "--format=%B")), ["Waypost-Story: WP-2/story-c"]);
});

test("a path goes back that is a folder now, or lies outside a sparse checkout", async (t) => {
  const start = { ...START, "src/auth/d/x": "1\n" }, { dir, git, head, object, merge, commit } = diverged(t, start), base = head("HEAD^1");
  const { "src/auth/a": _a, "src/auth/d/x": _x, ...rest } = start;
  const side = object([base], files({ ...rest, "src/auth/a/one": "1\n", "src/auth/d": "1\n", "src/auth/new": "1\n", "far/auth": "1\n" }), "theirs\n");
  const back = async () => {
    const r = await merge(side);
    assert.equal(r.status, 4, r.stdout + r.stderr);
    assert.match(r.stderr, /src\/auth\/a is a folder now: whatever else is in it goes too/);
    assert.deepEqual(readFileSync(join(dir, ".git", "waypost", `restore-paths-${head()}`), "latin1").split("\0").sort(), ["", "src/auth/a", "src/auth/d", "src/auth/d/x", "src/auth/new"]);
    const restored = run(restoring(r.stderr), dir);
    assert.equal(restored.status, 0, restored.stderr);
    const made = await commit(["-m", "merge"]);
    assert.equal(made.status, 0, made.stderr);
    assert.equal(git("diff", "--name-only", "HEAD~1", "HEAD", "--", "src", "far"), "far/auth");
    git("reset", "-q", "--hard", "HEAD~1");
  };
  await back();
  assert.equal(readFileSync(join(dir, "src/auth/a"), "utf8"), "1\n");
  git("sparse-checkout", "set", "docs");
  await back();
});

test("a merge that takes back what this side did in a zone says whose work goes", async (t) => {
  const { git, base, head, object, other, merge, commit, dir } = diverged(t);
  git("remote", "add", "origin", "https://example.invalid/x");
  git("update-ref", "refs/remotes/origin/main", base);
  const mine = other({ "src/auth/a": "2\n" }, "in the zone\n"), feature = other({ "src/c": "1\n" });
  git("reset", "-q", "--hard", feature);
  const refused = await merge(mine);
  assert.equal(refused.status, 4, refused.stderr);
  assert.match(refused.stderr, /Merged back later, this undoes the change there as well/);
  assert.equal(run(restoring(refused.stderr), dir).status, 0);
  assert.equal((await commit(["-m", "merge"])).status, 0);
  const without = head();
  git("reset", "-q", "--hard", mine);
  const r = await merge(without);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, new RegExp(`warning: this takes back a change of a protected path:\n  src/auth/a\n  made as ${base.slice(0, 12)} has it, without what was done in ${mine.slice(0, 12)}\\.\n`));
  // Names git carries and no file here can have: seen in a dry run.
  const odd = other({ "src/auth/\xff[x]": "1\n" }, "in the zone\n"), broken = other({ "src/auth/x\ny": "1\n", y: "1\n" }, "in the zone\n");
  const hidden = bytesOf("src/\u202ex");
  for (const [tip, name, work] of [[odd, "\\x{ff}[x]", `, without what was done in ${odd.slice(0, 12)}`], [broken, "x\\u{a}y", ""]]) {
    git("update-ref", "HEAD", tip);
    git("read-tree", "HEAD");
    const same = object([tip, base], files({ ...START, [hidden]: "1\n" }), "merge\n");
    const dry = await merge(same, DRY);
    assert.equal(dry.status, 0, dry.stderr);
    assert.ok(dry.stderr.includes(`\n  "src/auth/${name}"\n  made as ${base.slice(0, 12)} has it${work}.\n`), dry.stderr);
    assert.ok(dry.stdout.includes("\n  src/\\u202ex\n"), dry.stdout);
  }
});

test("a tag is merged as its commit, and a linked worktree keeps its own list of paths", async (t) => {
  const { dir, git, commit, other, merge } = diverged(t), side = other({ "src/auth/a": "2\n", "src/c": "1\n" }), tree = `${dir}-linked`;
  t.after(() => rmSync(tree, { recursive: true, force: true }));
  git("tag", "-a", "v1", "-m", "v1", side);
  git("worktree", "add", "-q", "--detach", tree);
  const at = (...args) => git("-C", tree, ...args), ours = at("rev-parse", "HEAD");
  const r = await merge("v1", [], { at: tree });
  assert.equal(r.status, 4, r.stdout + r.stderr);
  assert.doesNotMatch(r.stderr, /WARNING/);
  assert.equal(at("rev-parse", "HEAD"), ours);
  assert.equal(existsSync(join(dir, ".git", "waypost", `restore-paths-${ours}`)), false);
  assert.equal(run(restoring(r.stderr), tree).status, 0);
  const done = await command(tree, ["commit", "--no-reconcile", "-m", "merge"]);
  assert.equal(done.status, 0, done.stderr);
  assert.equal(at("rev-parse", "HEAD^2"), side);
  assert.equal(readFileSync(join(tree, "src/auth/a"), "utf8"), "1\n");
  assert.equal((await commit(["-m", "x"])).status, 1); // the main worktree has nothing to commit
});

test("a file its owner signed is not put back to the base, and one both sides changed is", async (t) => {
  const both = (first, last) => ({ "src/auth/a": `${first}\n-\n-\n-\n${last}\n` });
  const { dir, git, base, head, other, merge, commit } = diverged(t, { ...START, ...both(1, 1) }), allow = (...more) => adr(["src/auth"], ["WP-1", ...more]);
  git("remote", "add", "origin", "https://example.invalid/x");
  git("update-ref", "refs/remotes/origin/main", base);
  const signed = other({ [ZONE]: allow("WP-2") }, owner("Fence", base));
  const ours = other({ [ZONE]: allow("WP-2"), ...both(1, 2) }, "in the zone\n\nWaypost-Story: WP-1/story-a\n", [signed]);
  git("reset", "-q", "--hard", ours);
  const side = other({ [ZONE]: allow("WP-2", "WP-3"), ...both(2, 1) }, "theirs\n", [signed]);
  const r = await merge(side);
  assert.equal(r.status, 4, r.stdout + r.stderr);
  assert.match(r.stderr, new RegExp(`${ZONE}: it is not as the owner signed it in ${signed.slice(0, 12)}`));
  assert.equal(readFileSync(join(dir, ".git", "waypost", `restore-paths-${base}`), "latin1"), "src/auth/a\0");
  assert.equal(run(restoring(r.stderr), dir).status, 0);
  assert.equal(readFileSync(join(dir, "src/auth/a"), "utf8"), both(1, 1)["src/auth/a"]);
  const again = await commit(["-m", "merge"]);
  assert.equal(again.status, 4, again.stderr);
  assert.equal(restoring(again.stderr), null);
  assert.match(again.stderr, /The merge is still in progress:\n +ask the owner to approve; for an ADR, commit the merge with plain git/);
  assert.equal(head(), ours);
});

test("what has landed on the remote's branch is merged from it", async (t) => {
  const { git, head, other, merge } = diverged(t);
  const landed = other({ [ZONE]: adr(["src/auth"], ["WP-1", "WP-2"]), "src/auth/a": "2\n" });
  git("remote", "add", "origin", "https://example.invalid/x");
  git("update-ref", "refs/remotes/origin/main", landed);
  const r = await merge("origin/main");
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /waypost commit:/);
  assert.equal(head("HEAD^2"), landed);
});

test("a dry run refuses what the merge would, and starts none", async (t) => {
  const { dir, git, base, other, merge, untouched } = diverged(t), side = other({ "src/auth/a": "2\n", "src/c": "1\n" });
  git("tag", "-a", "v1", "-m", "v1", side);
  const r = await untouched("v1", DRY);
  assert.equal(r.status, 4, r.stdout + r.stderr);
  assert.equal(r.stdout, "");
  assert.ok(r.stderr.includes(`src/auth/a: changed without a story the zone allows in ${side.slice(0, 12)}\n`), r.stderr);
  assert.match(r.stderr, /Judged against [0-9a-f]{12}\. The merge itself would stop here, stay in progress and say how to go on\.\n/);
  assert.equal(existsSync(join(dir, ".git", "waypost", `restore-paths-${git("rev-parse", "HEAD")}`)), false);
  const allowed = await untouched(other({ "src/auth/a": "2\n" }, "in the zone\n\nWaypost-Story: WP-1/story-a\n", [base]), DRY);
  assert.equal(allowed.status, 0, allowed.stderr);
  assert.equal((await merge("v1")).status, 4);
});

test("two branches a zone lets in may meet in it", async (t) => {
  const { git, put, commit, other, merge } = diverged(t), allowed = "in the zone\n\nWaypost-Story: WP-1/story-a\n";
  git("reset", "-q", "--hard", other({ "src/auth/a": "ours\n" }, allowed));
  const r = await merge(other({ "src/auth/a": "theirs\n" }, allowed));
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /1 file\(s\) still conflict/);
  put("src/auth/a", "both\n");
  git("add", "src/auth/a");
  const done = await commit(["-m", "merge"]);
  assert.equal(done.status, 0, done.stderr);
});

for (const [where, start] of [["with a zone", START], ["without one", NO_ZONE]]) {
  test(`the story and the tasks of a merge are recorded ${where}, and refused before it starts`, async (t) => {
    const { dir, git, other, merge, merging } = diverged(t, start), side = other({ "src/c": "1\n" });
    for (const [args, said, env] of [
      [["--story", "nope"], /no story matches "nope"/],
      [["--task", "a b"], /"a b" is not a task id/],
      [["--story", "WP-1/story-a"], /story WP-1\/story-a is claimed by another/],
    ]) {
      if (args[1] === "WP-1/story-a") assert.equal((await command(dir, ["sessions", "--claim", STORY], { WAYPOST_SESSION_ID: "another" })).status, 0);
      const r = await merge(side, args, env);
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stderr, said);
      assert.equal(merging(), false);
    }
    const r = await merge(side, ["--story", "WP-2/story-c", "--task", "T-1", "--task", "T-2", "-m", "Merge it"]);
    assert.equal(r.status, 0, r.stderr);
    const message = git("log", "-1", "--format=%B");
    assert.match(message, /^Merge it\n/);
    assert.deepEqual(storyLines(message), ["Waypost-Story: WP-2/story-c"]);
    assert.match(message, /Waypost-Task: T-1\nWaypost-Task: T-2/);
  });

  test(`a dry run ${where} says what the merge then does`, async (t) => {
    const { git, head, other, merge, untouched } = diverged(t, start), side = other({ "src/c": "1\n", "docs/n.md": "n\n" });
    const args = ["--story", "WP-2/story-c", "--task", "T-1", "-m", "Merge it"];
    const tried = await untouched(side, [...args, ...DRY]);
    assert.equal(tried.status, 0, tried.stderr);
    const ours = head(), done = await merge(side, args);
    assert.equal(done.status, 0, done.stderr);
    const [message] = tried.stdout.split("\n--- would commit ---"), files = listed(tried.stdout);
    assert.equal(message.trim(), git("log", "-1", "--format=%B").trim());
    assert.deepEqual(files, ["docs/n.md", "src/c", "and the derived views, which are rebuilt once the files are merged"]);
    const made = git("diff", "--name-only", ours, "HEAD").split("\n");
    for (const file of files.slice(0, 2)) assert.ok(made.includes(file), file);
    const again = await untouched(side, DRY);
    assert.deepEqual([again.status, again.stdout], [0, "Already up to date.\n"]);
    git("checkout", "-q", "-b", "next", side);
    git("checkout", "-q", "-");
    assert.equal((await untouched("-", DRY)).stdout, "Already up to date.\n"); // git's name for the branch before
  });

  test(`a dry run ${where} stops where the merge would`, async (t) => {
    const { dir, git, put, head, other, merge, untouched } = diverged(t, start), side = other({ "src/c": "1\n" });
    const both = async (ref, said) => {
      const r = await untouched(ref, DRY);
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stderr, said);
      assert.match(r.stderr, /Nothing was merged/);
      assert.equal(r.stdout, "");
      assert.notEqual((await merge(ref)).status, 0);
    };
    await both("nope", /nope is not something git can merge/);
    git("tag", "file", git("rev-parse", "HEAD:src/b"));
    await both("file", /expected commit type/);
    await both(other({}, "alone\n", []), /unrelated histories/);
    put("src/c", "mine\n");
    await both(side, /working tree file 'src\/c' would be overwritten/);
    git("add", "src/c");
    await both(side, /over what is staged:\n {2}src\/c\n/);
    git("rm", "-q", "-f", "src/c");
    const later = other({ "src/b": "3\n" }, "theirs\n", [head()]);
    utimesSync(join(dir, "src/b"), 1, 1); // only the date is new
    assert.equal((await merge(later, DRY)).status, 0);
    put("src/b", "mine\n");
    assert.equal((await untouched(side, DRY)).status, 0); // a change the merge leaves alone
    await both(later, /'src\/b' not uptodate/);
    git("checkout", "src/b");
    await both(other({ "src/b": "3\n" }), /1 file\(s\) would conflict:\n {2}src\/b\n/);
    git("merge", "--abort");
  });

  test(`a merge that leaves our side as it was is made ${where}`, async (t) => {
    const { dir, git, plain, head, other, merge, commit } = diverged(t, start);
    assert.equal((await command(dir, ["reconcile", "--write"])).status, 0);
    plain("views", "docs");
    const tree = head("HEAD^{tree}"), side = other({ "src/b": "2\n" });
    const r = await merge(side);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(head("HEAD^{tree}"), tree);
    assert.equal(head("HEAD^2"), side);
    const nothing = await commit(["-m", "x"]);
    assert.equal(nothing.status, 1);
    assert.match(nothing.stderr, /nothing staged/);
  });
}

test("an option merge does not take stops it, and --force reaches its commit", async (t) => {
  const { dir, git, head, other, merge, untouched } = diverged(t, NO_ZONE), side = other({ "src/c": "1\n" });
  for (const args of [["--dryrun"], [head()], ["--all"], ["-m", "two", "words"], ["--", "src/c"]]) {
    const r = await untouched(side, args);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stderr.includes(`'${args.at(-1)}': not an option of waypost merge`), r.stderr);
  }
  const story = ["--story", "WP-1/story-a"], another = { WAYPOST_SESSION_ID: "another" };
  assert.equal((await command(dir, ["sessions", "--claim", STORY], another)).status, 0);
  assert.equal((await command(dir, ["lease", "src/c"], another)).status, 0);
  assert.match((await untouched(side, [...story, ...DRY])).stderr, /story WP-1\/story-a is claimed by another/);
  assert.match((await untouched(side, DRY)).stderr, /leased by another live session:\n +src\/c/);
  assert.equal((await untouched(side, [...story, ...DRY, "--force"])).status, 0);
  const r = await merge(side, [...story, "--force"]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(storyLines(git("log", "-1", "--format=%B")), ["Waypost-Story: WP-1/story-a"]);
});
