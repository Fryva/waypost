import "./env.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ambientEnv } from "./env.mjs";
import { checkStoryScopes, checkZones } from "../scripts/doctor-scope.mjs";
import { walkVaultFiles } from "../scripts/doctor-artifacts.mjs";

const WAYPOST = fileURLToPath(new URL("../bin/waypost.mjs", import.meta.url));

function vault(t, files) {
  const dir = mkdtempSync(join(tmpdir(), "waypost-doctor-scope-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

const story = (scope, status = "planned") => `---\ntype: story\ntitle: "A story"\nstatus: ${status}\n${scope}\n---\n# A story\n`;
const artifact = (dir, rel, body, kind = "story") => ({ kind, abs: join(dir, rel), rel, body: String(body) });

function check(t, files) {
  const dir = vault(t, files);
  return checkStoryScopes(Object.entries(files).map(([rel, body]) => artifact(dir, rel, body)));
}

test("a broken story scope is an issue at any status, a good one says nothing", (t) => {
  const good = 'scope: {"touches": ["src/a"], "why": "only a"}';
  assert.deepEqual(check(t, { "a.md": story(good), "b.md": story("spec: null"), "c.md": story("scope:") }), []);
  for (const status of ["planned", "in-progress", "done"]) {
    assert.deepEqual(check(t, { "a.md": story('scope: {"touches": ["src/a"]}', status) }),
      [{ group: "vault", level: "issue", check: "story-scope", message: "a.md: scope: no why.", file: "a.md" }]);
  }
  const [block] = check(t, { "a.md": story("scope:\n  touches: [src/a]\n  why: x") });
  assert.equal(block.level, "issue");
  assert.match(block.message, /block form, which the line-based frontmatter reader sees as empty/);
});

test("a scope of the project's own is a note, not a warning, and one for all its stories", (t) => {
  const own = story("scope: backend only"), one = check(t, { "a.md": own }), all = check(t, { "a.md": own, "b.md": own, "c.md": own });
  for (const notes of [one, all]) assert.deepEqual(notes.map((f) => [f.level, f.file]), [["info", "a.md"]]);
  assert.match(one[0].message, /of the project's own\.$/);
  assert.match(all[0].message, /of the project's own, as in 2 more\.$/);
});

test("only stories are read, and from their bytes", (t) => {
  const broken = Buffer.concat([Buffer.from("---\ntitle: "), Buffer.from([0xff]), Buffer.from('\nscope: {"touches": ["a"], "why": "x"}\n---\n')]);
  const dir = vault(t, { "a.md": broken });
  assert.match(checkStoryScopes([artifact(dir, "a.md", broken)])[0].message, /not valid UTF-8/);
  assert.deepEqual(checkStoryScopes([artifact(dir, "a.md", broken, "adr")]), []);
});

test("what an artifact's name or scope holds is printed escaped, in every field", (t) => {
  const [found] = check(t, { "отчёт.md": story('scope: {"touches": ["src/\u202e"], "why": "x"}') });
  assert.match(JSON.stringify(found), /^[\x20-\x7e]+$/);
  assert.ok(found.message.startsWith(`${found.file}: `), "the report would print the name a second time");
});

test("doctor reports zones and scopes, and next names the command", (t) => {
  const project = vault(t, {});
  const run = (...args) => spawnSync(process.execPath, [WAYPOST, ...args], { cwd: project, encoding: "utf8", timeout: 60000,
    env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: project, WAYPOST_NO_BEAT: "1" } });
  assert.equal(run("setup", "--vault", join(project, "docs")).status, 0);
  assert.equal(run("draft", "epic", "WP-1", "Billing", "--write").status, 0);
  const at = join(project, "docs", "epics", "WP-1", "stories", "story-a.md");
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, story("scope:\n  touches: [src/a]"));
  writeFileSync(join(project, "docs", "adr", "a.md"), adr([zone({ allow: ["WP-9"] })]));
  index(project, ["docs/adr/a.md", "src/auth/a"]);
  const found = JSON.parse(run("doctor", "--vault", "--json").stdout).filter((f) => ["story-scope", "adr-zone"].includes(f.check));
  assert.deepEqual(found.map((f) => [f.level, f.file]), [["issue", "adr/a.md"], ["issue", "epics/WP-1/stories/story-a.md"]]);
  // Neighbours with one command are printed as a group, so a check without its
  // command would leave the group.
  assert.match(run("next").stdout, /names no epic and no story.*\n.*block form.*\n    For these 2:\n    waypost doctor\n/);
});

const adr = (protect, { status = "accepted", type = "adr" } = {}) =>
  `---\ntype: ${type}\ntitle: "A decision"\nstatus: ${status}\nprotect: ${typeof protect === "string" ? protect : JSON.stringify(protect)}\n---\n# A decision\n`;
const zone = (more) => ({ paths: ["src/auth"], allow: [], why: "settled here", ...more });
// What the vault's files alone say: outside git the rest is one finding of no file.
const zones = (t, files) => { const dir = vault(t, files); return checkZones(dir, walkVaultFiles(dir), dir).filter((f) => f.file); };
const brief = (found) => found.map((f) => [f.level, f.message]);

test("a readable zone says nothing, and a file that is no candidate is none", (t) => {
  assert.deepEqual(zones(t, {
    "adr/a.md": adr([zone({ allow: ["WP-1", "WP-1/story-a"] }), zone()]),
    "adr/b.md": adr([]),
    "adr/c.md": `---\ntype: adr\nstatus: accepted\n---\n\`\`\`\nprotect: [{"paths": []}]\n\`\`\`\n`,
    "adr/deep/d.md": adr("broken"),
    "specs/e.md": adr("broken"),
    "epics/WP-1/epic.md": "---\ntype: epic\n---\n",
    "epics/WP-1/stories/story-a.md": story("spec: null"),
  }), []);
});

test("an ADR whose protect cannot be read is an issue at any status", (t) => {
  for (const [body, error] of [
    [adr("\n  - paths: [src/auth]"), /protect is not a JSON list on one line/],
    [adr(""), /protect is not a JSON list on one line/],
    [adr("nonsense", { status: "proposed" }), /not a JSON list/],
    [adr("nonsense", { status: "superseded" }), /not a JSON list/],
    [adr([zone({ paths: ["src/auth/"] })]), /"src\/auth\/" in paths: an empty segment/],
    [adr([zone({ paths: ["src/*"] })]), /a glob character/],
    [adr([zone()], { type: "spec" }), /type is not adr/],
    [adr([zone()]).replace("status:", "type: adr\nstatus:"), /the key type twice/],
    [adr([zone()]) + "x".repeat(1024 * 1024), /larger than 1 MiB/],
    [adr([zone()]).replaceAll("\n", "\r\n").replace("type: adr", "type: spec"), /type is not adr/],
  ]) {
    const found = zones(t, { "adr/a.md": body });
    assert.equal(found.length, 1);
    assert.deepEqual([found[0].level, found[0].check, found[0].file], ["issue", "adr-zone", "adr/a.md"]);
    assert.match(found[0].message, error);
    assert.match(found[0].message, /a zone over every path/);
  }
});

test("a zone without a good why is an issue, accepted or not", (t) => {
  for (const status of ["accepted", "proposed", "Accepted  # agreed"]) {
    assert.deepEqual(brief(zones(t, { "adr/a.md": adr([zone(), zone({ why: undefined }), zone({ why: "a\u202eb" })], { status }) })), [
      ["issue", "adr/a.md: protect, zone 2: no why."],
      ["issue", "adr/a.md: protect, zone 3: \\u{202e} in why, which a screen may hide or act on."],
    ]);
  }
  assert.deepEqual(zones(t, { "adr/a.md": adr([zone({ why: "", allow: ["WP-9"] })], { status: "superseded" }) }), []);
});

test("an allow that lets nobody in is an issue once the ADR is accepted, a note before", (t) => {
  const files = {
    "epics/WP-1/epic.md": "---\ntype: epic\n---\n",
    "epics/WP-1/stories/story-a.md": story("spec: null"),
    "epics/WP-1/stories/story-f/README.md": story("spec: null"),
    "epics/WP-1/story-s.md": story("spec: null"),
    "epics/WP-2/stories/story-b.md": story("spec: null"),
  };
  const NONE = /names no epic and no story of its vault/;
  for (const [entry, problem] of [
    ["WP-1", null], ["WP-2", null], ["WP-1/story-a", null], ["WP-2/story-b", null],
    ["WP-9", NONE], ["WP", NONE], ["", NONE], ["WP-1/", NONE], ["WP-1/story-b", NONE], ["WP-1/story-a/x", NONE], ["WP-1/story-s/x", NONE], ["WP-1/story-a.md", NONE], ["WP-1/epic", NONE],
    ["wp-1", NONE], ["wp-1/story-a", NONE], ["WP-1/Story-A", NONE],
    ["WP-1/story-f", /filed as epics\/WP-1\/stories\/story-f\/README\.md, and the scope rule knows a story only at/],
    ["WP-1/story-s", /filed as epics\/WP-1\/story-s\.md/],
    ['WP-1" in allow is fine', /"WP-1\\" in allow is fine" in allow names no epic/],
    ["ВП-1", /"\\u\{412\}\\u\{41f\}-1" in allow names no epic/],
  ]) {
    for (const [status, level] of [["accepted", "issue"], ["proposed", "info"]]) {
      const found = zones(t, { ...files, "adr/a.md": adr([zone({ allow: [entry] })], { status }) });
      assert.deepEqual(found.map((f) => f.level), problem ? [level] : [], entry);
      if (problem) assert.match(found[0].message, problem);
    }
  }
});

test("an ADR's own vault is the folder above its adr/", (t) => {
  const inner = { "old/adr/a.md": adr([zone({ allow: ["WP-1"] })]), "epics/WP-1/epic.md": "---\ntype: epic\n---\n" };
  assert.match(zones(t, inner)[0].message, /^old\/adr\/a\.md: protect, zone 1: "WP-1" in allow names no epic/);
  assert.deepEqual(zones(t, { ...inner, "old/epics/WP-1/epic.md": "---\ntype: epic\n---\n" }), []);
});

test("an ADR that cannot be read is a warning of its own and hides nothing", (t) => {
  const dir = vault(t, { "adr/a.md": adr("broken") });
  const list = short(checkZones(dir, [{ rel: "adr/\u001bgone.md" }, ...walkVaultFiles(dir)], dir));
  assert.equal(list[0], "warn adr/\\u{1b}gone.md: not read (ENOENT), so a zone it may hold is not checked.");
  assert.match(list[1], /^issue adr\/a\.md: protect cannot be read/);
});

const git = (cwd, args, input) => {
  const r = spawnSync("git", args, { cwd, input, env: ambientEnv() });
  assert.equal(r.status, 0, String(r.stderr));
  return r.stdout.toString().trim();
};
// A repository whose index names `paths`, given as git's bytes, one character
// per byte; one that ends in @ is a submodule. The disk holds none of them, so a
// disk that ignores case or refuses a byte is no obstacle. One that ends in > is
// a symlink.
function index(dir, paths) {
  git(dir, ["init", "-q"]);
  const id = git(dir, ["hash-object", "-w", "--stdin"], "x");
  const line = (path) => (path.endsWith("@") ? `160000 ${"1".repeat(id.length)}\t${path.slice(0, -1)}\0`
    : path.endsWith(">") ? `120000 ${id}\t${path.slice(0, -1)}\0` : `100644 ${id}\t${path}\0`);
  git(dir, ["-c", "core.ignorecase=false", "update-index", "-z", "--index-info"], Buffer.from(paths.map(line).join(""), "latin1"));
}
const PIN = ".github/waypost/pin";
// A project with its vault in docs/, holding `adrs`; the index names the vault and `paths`.
function tracked(t, adrs, paths, { status } = {}) {
  const dir = vault(t, { "docs/epics/WP-1/epic.md": "---\ntype: epic\n---\n",
    ...Object.fromEntries(adrs.map((protect, i) => [`docs/adr/${i}.md`, adr(protect, { status })])) });
  index(dir, ["docs/epics/WP-1/epic.md", ...adrs.map((_, i) => `docs/adr/${i}.md`), ...paths]);
  return dir;
}
const found = (dir, { at = "docs", project = dir } = {}) => checkZones(join(dir, at), walkVaultFiles(join(dir, at)), project);
const short = (list) => list.map((f) => `${f.level} ${f.message}`);

test("an entry that covers no tracked file is told, by whole segments and folded", (t) => {
  const paths = ["src/auth/a.mjs", "src/Кот/b.mjs", "README.md"].map((path) => Buffer.from(path).toString("latin1"));
  const entries = ["src/auth", "SRC/Auth", "src/auth/a.mjs", "src/кОТ", "src/aut", "src/auth/b.mjs", "readme"];
  for (const [status, level] of [["accepted", "warn"], ["proposed", "info"], ["superseded", null]]) {
    const list = short(found(tracked(t, [[zone(), zone({ paths: entries })]], paths, { status })));
    assert.deepEqual(list, level ? ["src/aut", "src/auth/b.mjs", "readme"].map((entry) =>
      `${level} adr/0.md: protect, zone 2: "${entry}" in paths covers no tracked file.`) : []);
  }
});

test("an allow names an epic or a story as git spells it, not as the disk does", (t) => {
  const latin1 = (path) => Buffer.from(path).toString("latin1"), epic = "---\ntype: epic\n---\n";
  const allowed = (entry, onDisk, inGit) => {
    const dir = vault(t, { "docs/adr/a.md": adr([zone({ allow: [entry] })]), [`docs/epics/${onDisk}`]: epic });
    index(dir, ["src/auth/a", "docs/adr/a.md", ...inGit.map((path) => latin1(`docs/epics/${path}`))]);
    return short(found(dir)).map((line) => line.replace(/^(\w+) .* in allow names no epic.*/, "$1"));
  };
  const nfc = "caf\u00e9", nfd = "cafe\u0301";
  for (const [entry, onDisk, inGit, expected] of [
    ["WP-1", "WP-1/epic.md", ["wp-1/epic.md"], ["issue"]],
    ["wp-1", "WP-1/epic.md", ["wp-1/epic.md"], []],
    [`WP-1/story-${nfc}`, `WP-1/stories/story-${nfd}.md`, [`WP-1/stories/story-${nfc}.md`], []],
    [`WP-1/story-${nfd}`, `WP-1/stories/story-${nfd}.md`, [`WP-1/stories/story-${nfc}.md`], ["issue"]],
    // Left out of a sparse checkout, and not added yet.
    ["WP-2/story-b", "WP-1/epic.md", ["WP-2/stories/story-b.md"], []],
    ["WP-1", "WP-1/epic.md", [], []],
  ]) assert.deepEqual(allowed(entry, onDisk, inGit), expected, `${entry} ${inGit}`);
  // The folder of a vault inside the vault, too.
  const dir = vault(t, { "docs/Old/adr/a.md": adr([zone({ allow: ["WP-1"] })]), "docs/Old/epics/WP-1/epic.md": epic });
  index(dir, ["src/auth/a", "docs/old/adr/a.md", "docs/old/epics/WP-1/epic.md"]);
  assert.deepEqual(found(dir), []);
});

test("an ADR git does not track as a file has no zone for the rule", (t) => {
  const NOT = /adr\/a\.md: git tracks no such file, so its protect does not apply/;
  for (const [status, level] of [["accepted", "warn"], ["proposed", "info"]]) {
    for (const [paths, isTold] of [[["docs/x"], true], [["docs/x", "docs/adr/a.md>"], true], [["docs/x", "docs/adr/a.md"], false], [["DOCS/adr/a.md"], false], [["docs/ADR/a.md"], true]]) {
      const dir = vault(t, { "docs/adr/a.md": adr([zone({ allow: ["WP-1"] })], { status }), "docs/epics/WP-1/epic.md": "---\ntype: epic\n---\n" });
      index(dir, ["src/auth/a", ...paths]);
      const list = short(found(dir));
      assert.equal(list.length, isTold ? 1 : 0, String(list));
      if (isTold) assert.ok(NOT.test(list[0]) && list[0].startsWith(level), list[0]);
    }
  }
});

test("an entry inside a submodule is told apart from the submodule itself", (t) => {
  const list = short(found(tracked(t, [[zone({ paths: ["lib/dep", "Lib/dep/src", "lib/depth"] })]], ["lib/dep@"])));
  assert.equal(list.length, 2);
  assert.match(list[0], /^warn adr\/0\.md: protect, zone 1: "Lib\/dep\/src" in paths lies inside the submodule "lib\/dep" — .*name the submodule itself/);
  assert.match(list[1], /"lib\/depth" in paths covers no tracked file/);
});

test("an allow over the audit's own zone has no effect, once the pin is tracked", (t) => {
  const protect = [[".github"], [".github/workflows/ci.yml", ".github/dependabot.yml"], ["src"]].map((paths) => zone({ paths, allow: ["WP-1"] }));
  const paths = [".github/workflows/ci.yml", ".github/dependabot.yml", "src/a"];
  const over = short(found(tracked(t, [[...protect, zone({ paths: [".github"] })]], [PIN, ...paths])));
  assert.deepEqual(over.map((line) => line.replace(/ — .*/, "")), [
    `warn adr/0.md: protect, zone 1: allow has no effect on ".github" where the audit's own zone holds .github/workflows, .github/waypost, .github/dependabot.yml, .github/dependabot.yaml`,
    `warn adr/0.md: protect, zone 2: allow has no effect on ".github/workflows/ci.yml" where the audit's own zone holds .github/workflows`,
    `warn adr/0.md: protect, zone 2: allow has no effect on ".github/dependabot.yml" where the audit's own zone holds .github/dependabot.yml`,
  ]);
  assert.deepEqual(found(tracked(t, [protect], paths)), []);
});

test("zones of a vault the project's repository does not hold do not apply, and doctor says so", (t) => {
  const good = adr([zone()]), NOT = /^warn protected zones do not apply — the project's checkout tracks no file of this vault/;
  // Outside it, in another repository inside it, as its submodule, and never added.
  const outside = vault(t, { "adr/a.md": good }), project = vault(t, {});
  index(project, ["src/auth/a"]);
  assert.match(short(found(outside, { at: "", project })).join("\n"), NOT);
  for (const paths of [["src/auth/a"], ["src/auth/a", "docs@"], ["src/auth/a", "docs2/a"]]) {
    const dir = vault(t, { "docs/adr/a.md": good, "docs/adr/b.md": adr([zone({ paths: ["nowhere"], why: "" })], { status: "proposed" }) });
    index(dir, paths);
    const list = short(found(dir));
    assert.equal(list.length, 2, String(list));
    assert.equal(list[0], "issue adr/b.md: protect, zone 1: no why.");
    assert.match(list[1], NOT);
  }
  const draft = vault(t, { "docs/adr/a.md": adr([zone()], { status: "proposed" }) });
  index(draft, ["src/auth/a"]);
  assert.match(short(found(draft)).join("\n"), /^info protected zones do not apply/);
  const empty = vault(t, { "adr/a.md": good });
  index(empty, []);
  assert.match(short(found(empty, { at: "" })).join("\n"), NOT);
  // No repository at all.
  assert.match(short(found(draft.replace(/$/, "/docs"), { at: "", project: outside })).join("\n"), /^info protected zones are not held against the tracked files/);
  assert.match(short(found(outside, { at: "" })).join("\n"), /^warn protected zones are not held against the tracked files, and outside git none applies: git rev-parse failed: fatal: not a git repository/);
});

test("the vault and the project may each lie anywhere in the repository", (t) => {
  const dir = vault(t, { "app/x": "", "Docs/adr/a.md": adr([zone(), zone({ paths: ["nowhere"] })]), "adr/a.md": adr([zone({ paths: ["none"] })]) });
  index(dir, ["src/auth/a", "docs/adr/a.md", "adr/a.md"]);
  assert.match(short(found(dir, { at: "Docs", project: join(dir, "app") })).join("\n"), /^warn adr\/a\.md: protect, zone 2: "nowhere" in paths covers no tracked file\.$/);
  assert.match(short(found(dir, { at: "" })).join("\n"), /"none" in paths covers no tracked file/);
});

test("two tracked paths that are one name on some disk are told, where a zone holds them", (t) => {
  const paths = ["src/auth/A.mjs", "src/auth/a.mjs", "other/B", "other/b", "src/auth/e\u0301", "src/auth/\u00e9"].map((path) => Buffer.from(path).toString("latin1"));
  const list = short(found(tracked(t, [[zone({ paths: ["src"] })]], paths)));
  assert.deepEqual(list.map((line) => line.replace(/ — .*/, "")), [
    'warn adr/0.md: protect, zone 1: "src/auth/A.mjs" and "src/auth/a.mjs", and 1 more like them, are one name to a disk that ignores case',
  ]);
  const accents = tracked(t, [[zone({ paths: ["src"] })]], paths.slice(4));
  assert.match(short(found(accents)).join("\n"), /^warn [^\n]*"src\/auth\/e\\u\{301\}" and "src\/auth\/\\u\{e9\}" are one name[^\n]*$/);
  const both = tracked(t, [[zone({ paths: ["other"] })]], ["other/B", "other/b"], { status: "proposed" });
  assert.match(short(found(both)).join("\n"), /^info adr\/0\.md: [^\n]*"other\/B" and "other\/b"[^\n]*$/);
  // An accepted zone over the same pair is the one that speaks.
  writeFileSync(join(both, "docs/adr/1.md"), adr([zone({ paths: ["other/b"] })]));
  git(both, ["add", "docs/adr/1.md"]);
  assert.match(short(found(both)).join("\n"), /^warn adr\/1\.md: [^\n]*$/);
  // The audit's own zone needs no ADR, and is seen from a project below the top.
  const own = vault(t, { [PIN]: "", "app/docs/adr/a.md": "---\ntype: adr\n---\n" });
  index(own, [PIN, ".github/workflows/CI.yml", ".github/workflows/ci.yml", "x/A", "x/a"]);
  const OWN = /^warn the audit's own zone: "\.github\/workflows\/CI\.yml" and [^\n]*$/, cwd = process.cwd();
  assert.match(short(found(own, { at: "app/docs", project: join(own, "app") })).join("\n"), OWN);
  t.after(() => process.chdir(cwd));
  process.chdir(join(own, "app"));
  assert.match(short(found(own, { at: "app/docs", project: "." })).join("\n"), OWN);
  process.chdir(cwd);
});

test("a tracked path not valid UTF-8 is told where a zone is active", (t) => {
  const paths = ["src/auth/a", "caf\xe9", "src/\x8f"];
  const list = (...args) => short(found(tracked(t, ...args))).filter((line) => !line.startsWith("issue"));
  assert.match(list([[zone()]], paths).join("\n"), /^warn "caf\\x\{e9\}" and 1 more: a path not valid UTF-8 lies in every zone[^\n]*$/);
  assert.match(list([[zone()]], paths.slice(0, 2)).join("\n"), /^warn "caf\\x\{e9\}": a path/);
  assert.match(list(["unreadable"], paths).join("\n"), /^warn "caf/);
  assert.deepEqual(list([[zone()]], paths, { status: "proposed" }), []);
  assert.deepEqual(list([[zone()]], ["src/auth/a"]), []);
  const own = vault(t, { [PIN]: "", "docs/a.md": "" });
  index(own, [PIN, ...paths]);
  assert.match(short(found(own)).join("\n"), /^warn "caf/);
});

test("without a zone git is not started", (t) => {
  const none = tracked(t, [], ["src/A", "src/a", "caf\xe9"]), some = tracked(t, [[zone()]], ["src/auth/a"]);
  writeFileSync(join(none, "docs/a.md"), adr([zone()]));
  const path = process.env.PATH;
  t.after(() => { process.env.PATH = path; });
  process.env.PATH = none;
  assert.deepEqual(found(none), []);
  assert.match(short(found(some)).join("\n"), /^warn protected zones are not held against the tracked files, and outside git none applies: git did not run/);
});

// The release before both fields, by name: a later one knows them and proves
// nothing about a project that has not upgraded.
const BEFORE = "v0.17.0";
const ROOT = fileURLToPath(new URL("../", import.meta.url));
// A fork on GitHub gets no tags, whatever its workflow fetches.
const isHome = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).repository.url.endsWith(`/${process.env.GITHUB_REPOSITORY}.git`);

test("the release before these fields reads a vault that holds them, and finds what this one does where there are none", (t) => {
  if (spawnSync("git", ["rev-parse", "-q", "--verify", `${BEFORE}^{commit}`], { cwd: ROOT }).status !== 0) {
    assert.ok(!isHome, `no tag ${BEFORE}: the workflow's checkout needs fetch-depth: 0`);
    return t.skip(`no tag ${BEFORE} in this checkout`);
  }
  const base = realpathSync(vault(t, {})), old = join(base, "old"), project = join(base, "project"), home = join(base, "home");
  for (const dir of [project, home]) mkdirSync(dir);
  // A clone and no worktree: that would be written into the .git other sessions use.
  git(base, ["clone", "-q", "--shared", "--no-checkout", ROOT, old]);
  git(old, ["checkout", "-q", BEFORE, "--", ".", ":(exclude)docs"]);
  const env = { ...ambientEnv(), HOME: home, USERPROFILE: home, WAYPOST_PROJECT_DIR: project, WAYPOST_NO_BEAT: "1" };
  const run = (waypost, ...args) => {
    const r = spawnSync(process.execPath, [waypost, ...args], { cwd: project, encoding: "utf8", timeout: 60000, env });
    assert.equal(r.status, 0, `${args.join(" ")}\n${r.stderr}${r.stdout}`);
    return r.stdout;
  };
  const OLD = join(old, "bin", "waypost.mjs"), docs = join(project, "docs");
  const doctor = (waypost) => JSON.parse(run(waypost, "doctor", "--vault", "--json"));
  const write = (path, text) => { mkdirSync(dirname(join(docs, path)), { recursive: true }); writeFileSync(join(docs, path), text); };
  const plain = adr([zone({ allow: ["WP-1"] })]).replace(/^protect: .*\n/m, "");
  git(project, ["init", "-q"]);
  run(OLD, "bind", docs);
  write("epics/WP-1/epic.md", "---\ntype: epic\nid: WP-1\ntitle: Billing\nstatus: planned\n---\n# Billing\n");
  write("epics/WP-1/stories/story-a.md", story("spec: null"));
  write("adr/auth.md", plain);
  // One name twice, by its slug and, where the disk can hold both, by its case.
  const twins = ["adr/ADR-0002-auth.md", "research/Same.md", "research/same.md"];
  for (const path of twins) write(path, plain);
  const before = doctor(OLD);
  for (const check of ["identity", "index"]) assert.ok(before.some((f) => f.check === check), JSON.stringify(before));
  // No more than these fields could change: other findings may be reworded.
  const after = doctor(WAYPOST), collisions = (list) => list.filter((f) => ["identity", "portable-names"].includes(f.check)).map((f) => [f.level, f.file]);
  assert.deepEqual(after.filter((f) => ["adr-zone", "story-scope"].includes(f.check)), []);
  assert.deepEqual(collisions(after), collisions(before));

  for (const path of twins) rmSync(join(docs, path), { force: true });
  run(OLD, "reconcile", "--write");
  run(OLD, "graph");
  const graph = readFileSync(join(docs, "graph.md"), "utf8");
  write("adr/auth.md", adr([zone({ allow: ["WP-1"] })]));
  run(WAYPOST, "story", "scope", "add", "WP-1/story-a", "--touches", "src/a", "--why", "only a", "--write");
  assert.match(readFileSync(join(docs, "epics/WP-1/stories/story-a.md"), "utf8"), /^scope: /m);
  run(OLD, "reconcile", "--write");
  assert.equal(readFileSync(join(docs, "graph.md"), "utf8"), graph);
  assert.deepEqual(doctor(OLD).filter((f) => f.level === "issue"), []);
});

test("every workflow that runs the tests fetches the tags and takes the whole runner", () => {
  const dir = join(ROOT, ".github", "workflows");
  const running = readdirSync(dir).map((name) => readFileSync(join(dir, name), "utf8")).filter((text) => /\bnpm test\b/.test(text));
  assert.ok(running.length >= 2);
  for (const text of running) {
    assert.match(text, /uses: actions\/checkout@\S+\n\s+with:\n\s+fetch-depth: 0$/m);
    assert.match(text, /run: npm test -- --test-concurrency=\$\(nproc\)$/m);
  }
});
