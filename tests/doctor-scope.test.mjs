import "./env.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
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

test("a scope of the project's own is a note, not a warning", (t) => {
  const [note, ...more] = check(t, { "a.md": story("scope: backend only") });
  assert.equal(note.level, "info");
  assert.deepEqual(more, []);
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
  const found = JSON.parse(run("doctor", "--vault", "--json").stdout).filter((f) => ["story-scope", "adr-zone"].includes(f.check));
  assert.deepEqual(found.map((f) => [f.level, f.file]), [["issue", "adr/a.md"], ["issue", "epics/WP-1/stories/story-a.md"]]);
  // Neighbours with one command are printed as a group, so a check without its
  // command would leave the group.
  assert.match(run("next").stdout, /names no epic and no story.*\n.*block form.*\n    For these 2:\n    waypost doctor\n/);
});

const adr = (protect, { status = "accepted", type = "adr" } = {}) =>
  `---\ntype: ${type}\ntitle: "A decision"\nstatus: ${status}\nprotect: ${typeof protect === "string" ? protect : JSON.stringify(protect)}\n---\n# A decision\n`;
const zone = (more) => ({ paths: ["src/auth"], allow: [], why: "settled here", ...more });
const zones = (t, files) => { const dir = vault(t, files); return checkZones(dir, walkVaultFiles(dir)); };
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
