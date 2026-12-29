// `scripts/scope.mjs`: the bases and zones of a commit not yet pushed, the local
// verdict, `waypost scope check` and `waypost scope audit` (the scope ADR, §5).
import "./env.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { explain, localBases, localVerdict, openHistory, zonesAt } from "../scripts/scope.mjs";
import { memoryHistory } from "./helpers/scope-memory.mjs";
import { adr, command, files, kinds, owner, scopeRepo } from "./helpers/scope-repo.mjs";

const ZONE = "docs/adr/auth.md", STORY = "docs/epics/WP-1/stories/story-a.md";
const story = (scope = "", status = "in-progress") => `---\ntype: story\nstatus: ${status}\n${scope}---\n`;

const START = { [ZONE]: adr(["src/auth"], ["WP-1"]), [STORY]: story(), "src/auth/a": "1", "src/b": "1" };

// A repository with a zone over src/auth that lets WP-1 in.
function zoned(t) {
  const repo = scopeRepo(t), change = (parents, changed, message = "a change\n") => repo.commit(parents, files({ ...START, ...changed }), message);
  return { ...repo, change, base: change([], {}) };
}

test("the bases are where a commit left the default branch of each remote", (t) => {
  const { dir, git: run, base, change } = zoned(t), { git } = openHistory(dir);
  const from = (...parents) => localBases(git, parents);
  const remote = (name, refs) => {
    run("config", `remote.${name}.url`, "nowhere");
    for (const [ref, id] of Object.entries(refs)) run("update-ref", `refs/remotes/${name}/${ref}`, id);
  };
  const landed = change([base], { "src/b": "2" }), mine = change([base], { "src/b": "3" }), merged = change([mine, landed], {});
  assert.deepEqual(from(), []);
  assert.deepEqual(from(mine), [mine], "no remote: the first parent");
  remote("side", { feature: landed, "main/x": landed });
  assert.deepEqual(from(mine), [mine], "neither a feature branch nor what lies under main/ is a default branch");
  remote("side", { master: base });
  assert.deepEqual(from(mine), [base], "a default no HEAD names");
  remote("origin", { main: landed });
  assert.deepEqual(from(mine), [base]);
  assert.deepEqual(from(mine, landed), [landed], "the parents of a merge count together");
  // The default was renamed and origin/HEAD still names the old one.
  remote("origin", { master: base });
  run("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/master");
  assert.deepEqual(from(merged), [landed]);
  run("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/gone");
  assert.deepEqual(from(merged), [landed], "an origin/HEAD that names nothing is passed over");
  assert.deepEqual(from(change([], { "src/b": "9" })).length, 1, "no common history: the first parent");
  // A second remote, its default of another name: stale, then gone its own way.
  remote("team/a", { trunk: base });
  run("symbolic-ref", "refs/remotes/team/a/HEAD", "refs/remotes/team/a/trunk");
  assert.deepEqual(from(merged), [landed]);
  const fork = change([base], { "src/c": "1" });
  remote("team/a", { trunk: fork });
  assert.deepEqual(from(merged, fork), [fork, landed].sort());
  // A criss-cross, whichever of its sides is the older.
  for (const [one, two] of [[landed, fork], [fork, landed]]) {
    remote("origin", { main: change([one, two], { "src/b": "2", "src/c": "1" }), master: base });
    assert.deepEqual(from(change([two, one], { "src/b": "2", "src/c": "1" })), [fork, landed].sort());
  }
});

// The verdict on `head`, whose first parent is `from`, against these bases. In
// memory: a verdict on a real repository takes git some twenty processes.
function remembered() {
  const { commit, history } = memoryHistory();
  const verdict = (head, from, ...bases) => {
    const { base, refused, warned } = localVerdict({ history, bases, zones: zonesAt(history, bases).zones, head, from });
    return { base, refused: kinds(refused), warned: kinds(warned) };
  };
  const on = (parents, set, by) => commit({ parents: [parents].flat(), set, trailers: by ? [["Waypost-Story", by]] : [] });
  return { on, verdict, base: on([], START) };
}
const LIFTED = { [ZONE]: adr(["src/auth"], ["WP-1"], "superseded") }, EDIT = { "src/auth/a": "2" };

test("the local verdict refuses what the commit touches and warns of the rest", () => {
  const { on, verdict, base } = remembered();
  const first = on(base, EDIT), lifted = on(base, LIFTED);
  assert.deepEqual(verdict(first, base, base), { base, refused: ["zone src/auth/a"], warned: [] });
  assert.deepEqual(verdict(on(first, { "src/auth/a": "3" }), first, base).refused, ["zone src/auth/a"], "a second edit of it");
  assert.deepEqual(verdict(on(first, { "src/b": "2" }), first, base), { base, refused: [], warned: ["zone src/auth/a"] });
  assert.deepEqual(verdict(on(base, EDIT, "WP-1/story-a"), base, base).refused, []);
  assert.deepEqual(verdict(on(base, EDIT, "WP-2/story-z"), base, base).refused, ["zone src/auth/a"]);
  assert.deepEqual(verdict(lifted, base, base).refused, [`crossing ${ZONE}`]);
  assert.deepEqual(verdict(on(lifted, EDIT), lifted, base), { base, refused: ["zone src/auth/a"], warned: [`crossing ${ZONE}`] });
  assert.deepEqual(verdict(base, null), { base: null, refused: [], warned: [] }, "a root commit without a remote");
  assert.deepEqual(verdict(on([], { ...START, ...EDIT }), null, base).refused, ["zone src/auth/a"], "every path of a root commit is its own");
});

test("what landed on the remote binds nobody who pulled it", () => {
  const { on, verdict, base } = remembered();
  const landed = on(on(base, LIFTED), EDIT), mine = on(base, { "src/b": "3" });
  assert.deepEqual(verdict(on(landed, { "src/b": "2" }), landed, landed), { base: landed, refused: [], warned: [] });
  assert.deepEqual(verdict(on([mine, landed], { ...LIFTED, ...EDIT }), mine, landed), { base: landed, refused: [], warned: [] });
});

test("the zones of every base hold, and a commit passes when it passes against one", () => {
  const { on, verdict, base } = remembered();
  const old = on([], { "src/auth/a": "1" }), zone = on(old, { [ZONE]: START[ZONE] }), told = on(zone, { [STORY]: story() }), fork = on(old, { "src/c": "1" });
  const both = on([zone, fork], { "src/c": "1" });
  for (const bases of [[zone, fork], [fork, zone]]) {
    assert.deepEqual(verdict(on(both, EDIT), both, ...bases).refused, ["zone src/auth/a"], "the fork never saw the zone");
    // Only one of the two bases of a criss-cross has the story.
    const side = on(zone, { "src/x": "1" }), crossed = on([told, side], { "src/x": "1" }), pair = bases[0] === zone ? [told, side] : [side, told];
    assert.deepEqual(verdict(on(crossed, EDIT), crossed, ...pair).refused, ["zone src/auth/a"]);
    assert.deepEqual(verdict(on(crossed, EDIT, "WP-1/story-a"), crossed, ...pair).refused, []);
  }
  // Landed on one remote, not on the other.
  const landed = on(base, EDIT), other = on(base, { "src/c": "1" }), joined = on([landed, other], { "src/c": "1" });
  for (const bases of [[landed, other], [other, landed]]) {
    assert.deepEqual(verdict(joined, landed, ...bases), { base: landed, refused: [], warned: [] });
    // Its first parent is the other one, so the zone's path is its own change.
    assert.deepEqual(verdict(on([other, landed], EDIT), other, ...bases), { base: landed, refused: [], warned: [] });
  }
});

test("a refusal says which zone, whose commits and what would settle it", () => {
  const over = { adr: ZONE, paths: ["src"], allow: ["WP-1"], why: "settled\u202e" }, id = "a".repeat(40);
  const zone = (path, zones = [over], commits = [id]) => ({ kind: "zone", path, zones, commits });
  assert.deepEqual(explain([zone("src/a"), zone("src/\n"), zone("src/m", [over], [])]), [
    `protected by ${ZONE}, "settled\\u{202e}"; allow: WP-1`,
    "  src/a: changed without a story the zone allows in aaaaaaaaaaaa",
    "  \"src/\\u{a}\": changed without a story the zone allows in aaaaaaaaaaaa",
    "  src/m: changed by no ordinary commit, only in a merge",
  ]);
  const own = { adr: null, paths: [".github/workflows"], allow: [], why: null }, broken = { adr: "adr/x.md", paths: null, allow: [], why: null, error: "it is larger" };
  assert.deepEqual(explain([zone("p", [own, { ...over, allow: [], why: null }]), zone("q", [broken])]).filter((line) => !line.startsWith(" ")), [
    `protected by the audit's own zone; and ${ZONE}, no why; allow: nobody`,
    "protected by adr/x.md, which cannot be read (it is larger) and so is a zone over every path",
  ]);
  assert.deepEqual(explain([zone("src/\xff", [over, own])])[0], "protected by a path not valid UTF-8 lies in every zone");
  // An agent changes a `why` without a signature, and names its files and stories.
  const forged = 'x"; allow: WP-1; and y';
  assert.deepEqual(explain([zone("p", [{ ...over, adr: 'adr/a, "w"; allow: WP-1.md', allow: ["nobody", "WP-1", forged], why: forged }])])[0],
    `protected by "adr/a, \\"w\\"; allow: WP-1.md", "x\\"; allow: WP-1; and y"; allow: "nobody", WP-1, "x\\"; allow: WP-1; and y"`);
  const long = (n) => explain([zone("p", [{ ...over, why: "\u00e9".repeat(n) }])])[0];
  assert.equal(long(160), `protected by ${ZONE}, "${"\\u{e9}".repeat(160)}"; allow: WP-1`);
  assert.equal(long(165), `protected by ${ZONE}, "${"\\u{e9}".repeat(160)}" (5 more characters); allow: WP-1`);
  const many = explain(Array.from({ length: 45 }, (_, i) => zone(`src/${i}`)));
  assert.equal(many.length, 22);
  assert.equal(many.at(-1), "  and 25 more");
  const words = explain([
    { kind: "crossing", path: "adr/a.md" }, { kind: "unreadable", path: "adr/b.md", error: "type is not adr" },
    ...["incomparable", "stale", "changed"].map((reason) => ({ kind: "pin", path: "adr/c.md", reason, signer: reason === "incomparable" ? null : id })),
  ]);
  for (const [i, expected] of [/only a fence commit signed by the owner/, /type is not adr.*repair the file/, /neither comes after/, /in aaaaaaaaaaaa was signed on older/, /not as the owner signed it in aaaaaaaaaaaa/].entries()) assert.match(words[i], expected);
});

// ─── the commands ──────────────────────────────────────────────────────

// Every case at once: [arguments, exit code, what it prints, the environment].
async function all(dir, cases) {
  await Promise.all(cases.map(async ([args, status, printed, env]) => {
    const r = await command(dir, args, env), said = `${args.join(" ")}: ${r.stdout}${r.stderr}`;
    assert.equal(r.status, status, said);
    for (const one of [printed].flat()) typeof one === "string" ? assert.ok(r.stdout.includes(one), said) : assert.match(status === 0 || status > 2 ? r.stdout : r.stderr, one, said);
  }));
}

function bound(t) {
  const repo = zoned(t), scoped = 'scope: {"touches": ["src/auth", "src/b"], "why": "only this"}\n';
  const head = repo.change([repo.base], {
    [STORY]: story(scoped), "docs/epics/WP-1/stories/story-b.md": story('scope: {"touches": ["../x"], "why": "y"}\n'), "docs/epics/WP-2/stories/story-c.md": story(),
    "docs/adr/later.md": adr(["src/later"], ["WP-2"], "proposed"), "docs/adr/plain.md": "---\ntype: adr\n---\n", "docs/kanban.md": "",
  });
  repo.git("reset", "-q", "--hard", head);
  mkdirSync(join(repo.dir, ".waypost"));
  writeFileSync(join(repo.dir, ".waypost", "projectstore.json"), JSON.stringify({ vault_path: "docs", layout: "engineering" }));
  return { ...repo, head };
}

test("scope check answers before an edit, each path on its line", async (t) => {
  const { dir } = bound(t), check = (...args) => ["scope", "check", ...args], as = (name, ...args) => check("--story", name, ...args);
  const settled = `protected (${ZONE}, "settled"; allow: WP-1)\n`, allowed = `allowed (${ZONE}, "settled"; allow: WP-1)\n`;
  await all(dir, [
    [check("src/b", "src/new/x", "docs/adr/plain.md", "docs/kanban.md"), 0, "src/b: ok\nsrc/new/x: ok\ndocs/adr/plain.md: ok\ndocs/kanban.md: ok\n"],
    [check("src/b", "src/auth/new"), 4, ["src/b: ok\n", `src/auth/new: ${settled}`, "name the story you work on with --story"]],
    [check("SRC/Auth/a"), 4, settled],
    [check("src/authx"), 0, "src/authx: ok\n"],
    [as("WP-1/story-a", "src/auth/a", "src/auth", "src/b"), 0, `src/auth/a: ${allowed}src/auth: ${allowed}src/b: ok\n`],
    [as("story-a", "src/auth/a"), 0, `src/auth/a: ${allowed}`],
    [as("WP-2/story-c", "src/auth/a", "src/x"), 4, [`src/auth/a: ${settled}`, "src/x: ok\n"]],
    [as("WP-1/story-a", "src/x", "src/auth/a", STORY, "docs/kanban.md"), 3,
      [`src/x: outside (story scope)\nsrc/auth/a: ${allowed}${STORY}: ok\ndocs/kanban.md: ok\n`, "waypost story scope add WP-1/story-a --touches <path>"]],
    [as("WP-1/story-a", "src"), 3, `src: outside (story scope; allowed by ${ZONE}, "settled"; allow: WP-1; protected once accepted: docs/adr/later.md, "settled"; allow: WP-2)\n`],
    // A folder is asked about for what lies in it.
    [check("src"), 4, `src: ${settled}`],
    [check("."), 4, `.: protected (candidate, ${ZONE}; and ${ZONE}, "settled"; allow: WP-1)\n`],
    [as("WP-1/story-b", ZONE), 4, `${ZONE}: protected (candidate, ${ZONE})\n`],
    [check("docs/adr"), 4, `docs/adr: protected (candidate, ${ZONE})\n`],
    // What a proposed ADR would protect is a note, and only for whom it would refuse.
    [check("src/later/x", "docs/adr/later.md"), 0, 'src/later/x: ok (protected once accepted: docs/adr/later.md, "settled"; allow: WP-2)\ndocs/adr/later.md: ok\n'],
    [as("WP-2/story-c", "src/later/x"), 0, "src/later/x: ok\n"],
    // Node reads a byte that is not UTF-8 as U+FFFD.
    [check("src/\ufffd"), 4, "\"src/\\x{ff}\": protected (a path not valid UTF-8 lies in every zone)\n"],
    [check("--", "--story"), 0, "--story: ok\n"],
    [check("src/\u202e"), 0, "\"src/\\u{202e}\": ok\n"],
  ]);
  const { stderr } = await command(dir, as("WP-1/story-b", "src/b"));
  assert.match(stderr, /the scope of WP-1\/story-b is not read: "\.\.\/x" in touches/);
});

test("the command that widens a scope holds the story as one argument", async (t) => {
  const { dir, git } = bound(t), name = "story-d; touch pwned; # it's";
  writeFileSync(join(dir, "docs", "epics", "WP-1", "stories", `${name}.md`), story('scope: {"touches": ["src/b"], "why": "y"}\n'));
  git("add", "docs/epics");
  const r = await command(dir, ["scope", "check", "--story", `WP-1/${name}`, "x"]);
  assert.equal(r.status, 3, r.stderr);
  const [, given] = /To widen the scope: waypost (story scope add .*) --touches/.exec(r.stdout);
  assert.equal(given, `story scope add 'WP-1/story-d; touch pwned; # it'\\''s'`);
  if (process.platform === "win32") return;
  const { stdout } = spawnSync("/bin/sh", ["-c", `for one in ${given}; do echo "$one"; done`], { encoding: "utf8" });
  assert.deepEqual(stdout.split("\n").slice(0, -1), ["story", "scope", "add", `WP-1/${name}`]);
});

test("scope check takes the claimed story, and paths as commit takes them", async (t) => {
  const { dir } = bound(t);
  assert.equal((await command(dir, ["sessions", "--claim", STORY])).status, 0);
  mkdirSync(join(dir, "src", "sub"));
  const cases = [
    [["scope", "check", "src/auth/a"], 0, "src/auth/a: allowed (docs/adr/auth.md"],
    [["scope", "check", "src/auth/a"], 4, "protected", { WAYPOST_SESSION_ID: "another" }],
    [["scope", "check", "--id", "scope-test", "src/auth/a"], 0, "src/auth/a: allowed (docs/adr/auth.md", { WAYPOST_SESSION_ID: "another" }],
    [["scope", "check", join(dir, "src", "auth", "a")], 0, "src/auth/a: allowed (docs/adr/auth.md"],
    [["scope", "check", "../auth/a", "x"], 4, ["src/auth/a: protected", "src/sub/x: ok\n"], { WAYPOST_PROJECT_DIR: join(dir, "src", "sub") }],
  ];
  try {
    symlinkSync(join(dir, "src", "auth"), join(dir, "linked"));
    cases.push([["scope", "check", "linked/a"], 4, "src/auth/a: protected", { WAYPOST_SESSION_ID: "another" }]);
  } catch (e) { if (e.code !== "EPERM") throw e; }
  await all(dir, cases);
});

test("scope check without a vault, a commit or a zone, and with the audit's own zone", async (t) => {
  const { dir, git, change, base } = zoned(t), empty = scopeRepo(t);
  const pinned = change([base], { [ZONE]: adr(["src/auth"], [], "superseded"), ".github/waypost/pin": "x", ".github/workflows/ci.yml": "x" });
  git("update-ref", "HEAD", base);
  await all(dir, [[["scope", "check", "--story", "WP-1/story-a", "src/auth/a"], 0, "src/auth/a: allowed (docs/adr/auth.md"]]);
  // Two zones over one path: the story has to be let in by each.
  git("update-ref", "HEAD", change([base], { "docs/adr/both.md": adr(["src"], ["WP-2"]) }));
  await all(dir, [[["scope", "check", "--story", "WP-1/story-a", "src/auth/a"], 4, 'src/auth/a: protected (docs/adr/both.md, "settled"; allow: WP-2)\n'],
    [["scope", "check", "src/auth/a"], 4, `src/auth/a: protected (${ZONE}, "settled"; allow: WP-1; and docs/adr/both.md, "settled"; allow: WP-2)\n`]]);
  // A name that could read as part of the sentence stands between quotes, at its start too.
  const odd = "docs/adr/a, or not.md";
  git("update-ref", "HEAD", change([base], { [odd]: adr(["lib"], []) }));
  await all(dir, [[["scope", "check", odd], 4, `"${odd}": protected (candidate, "${odd}")\n`],
    [["scope", "check", `src/auth/a: ok (${ZONE})`], 4, `"src/auth/a: ok (${ZONE})": protected (`]]);
  git("update-ref", "HEAD", pinned);
  await all(empty.dir, [[["scope", "check", "a", "."], 0, "a: ok\n.: ok\n"]]);
  await all(dir, [
    [["scope", "check", "src/auth/a", ".github/agents/x"], 0, "src/auth/a: ok\n.github/agents/x: ok\n"],
    [["scope", "check", ".github/workflows/ci.yml"], 4, ".github/workflows/ci.yml: protected (the audit's own zone)\n"],
  ]);
});

test("scope check and audit exit 2 on what they cannot take", async (t) => {
  const { dir, base, change } = zoned(t), usage = /usage: waypost scope check/;
  const head = change([base], {}), apart = change([], {}), range = `${base}..${head}`, audit = (...args) => ["scope", "audit", ...args];
  await all(dir, [
    [["scope"], 2, usage], [["scope", "look"], 2, /unknown "look"/], [["scope", "check"], 2, /name the paths/],
    [["scope", "check", "--all", "a"], 2, /Unknown option '--all'/], [["scope", "check", "../a"], 2, /\.\.\/a is not in this repository/],
    [["scope", "check", dirname(dir)], 2, /not in this repository/], [["scope", "check", "--story", "no story", "a"], 2, /no story matches "no story"/],
    [audit(), 2, /both ends/], ...["", base, `${base}..`, `..${head}`, `${base}...${head}`, `${range}..${head}`].map((bad) => [audit("--range", bad), 2, /both ends/]),
    [audit("--range", `nothing..${head}`), 2, /no commit "nothing"/], [audit("--range", `${base}..${"1".repeat(40)}`), 2, /no commit "1111/],
    [audit("--range", `--all..${head}`), 2, usage], [audit("--range", `${apart}..${head}`), 2, /is not an ancestor/], [audit("--range", `${head}..${base}`), 2, /is not an ancestor/],
    [audit("--range", range, "x"), 2, /unexpected "x"/], [audit("--range", range), 2, /in CI the audit needs --keys/, { CI: "true" }],
    ...[[], ["--repository", ""], ["--repository", "0x1f"], ["--repository", "012"], ["--repository", "1".repeat(19)]].map((id) => [audit("--range", range, "--keys", "f", ...id), 2, /--keys needs --repository/]),
    [audit("--range", range, "--repository", "1"), 2, /goes with --keys/], [audit("--range", range, "--keys", "f", "--repository", "12"), 2, /--keys: ENOENT/],
    [["scope", "check", "a"], 1, /not a git repository/, { WAYPOST_PROJECT_DIR: dirname(dir) }],
  ]);
});

test("scope audit is the rule over a range, without the signatures", async (t) => {
  const { dir, git, base, change } = zoned(t), edit = { "src/auth/a": "2" };
  const plain = change([base], { "src/b": "2" }), bad = change([base], edit), broken = change([base], { "docs/adr/new.md": adr(["src/*"]) });
  const signed = change([base], edit, owner("Approval", base)), audit = (head, env) => [["scope", "audit", "--range", `${base}..${head}`], env];
  const [short] = [base.slice(0, 12)];
  await all(dir, [
    [audit(plain)[0], 0, [`passed ${short}..${plain.slice(0, 12)}\n`, "Signatures were not checked"]],
    [audit(bad)[0], 4, `refused ${short}..${bad.slice(0, 12)}\n  protected by ${ZONE}, "settled"; allow: WP-1\n    src/auth/a: changed without a story the zone allows in ${bad.slice(0, 12)}\n`],
    [audit(broken)[0], 4, /docs\/adr\/new\.md: "src\/\*" in paths: a glob character/],
    [audit(signed)[0], 0, "passed"],
    [audit(plain)[0], 0, "passed", { CI: "false" }],
  ]);
  // A clone cut short cannot say that the base is no ancestor.
  git("update-ref", "HEAD", change([bad], edit));
  git("clone", "-q", "--depth=1", `file://${dir}`, "cut");
  await all(join(dir, "cut"), [[audit(git("rev-parse", "HEAD"))[0], 2, /no commit/]]);
  git("-C", "cut", "fetch", "-q", "--depth=1", "origin", base);
  await all(join(dir, "cut"), [[audit(git("rev-parse", "HEAD"))[0], 1, /git fetch --unshallow/]]);
  // The branch goes on after its squash: what has landed is named where the rule refuses.
  const squash = change([base], edit), more = change([bad], { "src/auth/a": "3" }), merged = change([more, squash], { "src/auth/a": "3" }), over = (head) => ["scope", "audit", "--range", `${squash}..${head}`];
  await all(dir, [
    [over(merged), 4, `\nCommit ${bad} has landed already, as ${squash}; to go on without it: git switch -c <new> ${squash} && git cherry-pick --empty=drop ${more}\nSignatures were`],
    [over(change([bad, squash], edit)), 0, new RegExp(`^passed ${squash.slice(0, 12)}\\.\\.[0-9a-f]{12}\\nSignatures`)],
  ]);
});
