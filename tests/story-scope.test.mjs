import "./env.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ambientEnv } from "./env.mjs";
import { readScope, whyProblem, withScope } from "../scripts/story-scope.mjs";

const story = (...lines) => Buffer.from(["---", "type: story", ...lines, "status: planned", "---", "# A story", ""].join("\n"));
const flow = (scope) => story(`scope: ${typeof scope === "string" ? scope : JSON.stringify(scope)}`);
const GOOD = { touches: ["src/billing", "tests/billing"], why: "invoice export only" };

test("a scope is read from one line, whatever the line endings and the comment after it", () => {
  assert.deepEqual(readScope(flow(GOOD)), GOOD);
  assert.deepEqual(readScope(flow(`${JSON.stringify(GOOD)}   # agreed`)), GOOD);
  assert.deepEqual(readScope(Buffer.from(flow(GOOD).toString().replaceAll("\n", "\r\n"))), GOOD);
  assert.deepEqual(readScope(Buffer.concat([Buffer.from("\ufeff"), flow(GOOD)])), GOOD);
  assert.deepEqual(readScope(flow({ touches: ["src/решение # 1"], why: "a # in a string" })), { touches: ["src/решение # 1"], why: "a # in a string" });
});

test("a story without a scope declares none", () => {
  for (const bytes of [story(), story("scope:"), story("scope:   # none yet"), story("scope: null"), story("scope: ~ # later"),
    Buffer.from("no frontmatter\nscope: {\"touches\": [\"a\"]}\n"),
    Buffer.concat([story(), Buffer.from('scope: {"touches": []}\n')])]) {
    assert.equal(readScope(bytes), null, String(bytes));
  }
});

test("a scope that cannot be read says why, and is never taken for none", () => {
  for (const [bytes, error] of [
    [story("scope:", '  touches: ["src/a"]', "  why: x"), /block form/],
    [story("scope: # agreed", "  touches: [src/a]"), /block form/],
    [story("scope:", "", '  touches: ["src/a"]'), /block form/],
    [story("scope:", "   ", "# agreed", "  # by both", "  touches: [src/a]"), /block form/],
    [story("scope:", "  team: a", "  # none", "", '  "touches": [src/a]'), /block form/],
    [story("scope:", '  {touches: ["src/a"]}'), /block form/],
    [Buffer.from(story("scope:", "  touches:", "    - src/a").toString().replaceAll("\n", "\r\n")), /block form/],
    [flow('{touches: ["src/a"], why: "x"}'), /not a JSON object on one line/],
    [flow('{"touches": ["src/a"], "why": "x"'), /not a JSON object on one line/],
    [flow('{"touches": ["src/a"], "why": "x"} and more'), /not a JSON object on one line/],
    [story("scope: {", '  "touches": ["src/a"], "why": "x"}'), /not a JSON object on one line/],
    [flow('{"touches": ["src/a"], "touches": ["src"], "why": "x"}'), /the key "touches" twice/],
    [story(`scope: ${JSON.stringify(GOOD)}`, `scope: ${JSON.stringify(GOOD)}`), /the key scope twice/],
    [story("scope:", `scope: ${JSON.stringify(GOOD)}`), /the key scope twice/],
    [flow('{"why": "a \\"quoted\\", touches: b", "touches": {"a": [1]}}'), /touches is not a non-empty list/],
    [flow({ touches: [], why: "x" }), /touches is not a non-empty list/],
    [flow({ touches: "src/a", why: "x" }), /touches is not a non-empty list/],
    [flow({ touches: [1], why: "x" }), /an entry in touches: not a string/],
    [flow({ touches: ["src/a", "/src"], why: "x" }), /"\/src" in touches: an empty segment/],
    [flow({ touches: ["src/../b"], why: "x" }), /a \. or \.\. segment/],
    [flow({ touches: ["src/*.mjs"], why: "x" }), /a glob character/],
    [flow({ touches: ['a" in touches: *'], why: "x" }), /^"a\\" in touches: \*" in touches: a glob character/],
    [flow({ touches: ["src/a\u202e"], why: "x" }), /"src\/a\\u\{202e\}" in touches: a character outside/],
    [Buffer.from(`---\nscope: ${JSON.stringify(GOOD)}\n`), /no closing ---/],
    [Buffer.concat([Buffer.from("---\ntitle: "), Buffer.from([0xff]), Buffer.from(`\nscope: ${JSON.stringify(GOOD)}\n---\n`)]), /not valid UTF-8/],
  ]) {
    const read = readScope(bytes);
    assert.match(read?.error ?? "read", error, String(bytes));
    assert.equal(read.foreign, undefined, String(bytes));
  }
});

test("a field the project keeps for itself is told apart from a broken scope", () => {
  for (const bytes of [flow("backend only"), flow("backend, touches: all"), flow('"touches: the API"'), flow('["src/a"]'), flow("{}"), flow({ team: "a" }),
    story("scope:", "  - backend"), story("scope:", "- backend"), story("scope: |", "  touches: all of it"),
    story("scope:", "  - backend (touches: all)", "  - api"), story("scope:", "  - touches: all"), story("scope:", "  # touches: see the epic", "  team: a"),
    story("scope:", '  summary: "this touches: the API"'), story("scope:", "  api:", "    touches: all"), flow('{summary: "auth, touches: the API"}'),
    flow({ api: { touches: ["src/a"] }, all: [{ touches: [] }] }), flow({ in: ["a"], why: "speed" }), story("scope:", "  in: a", "  why: speed")]) {
    assert.equal(readScope(bytes)?.foreign, true, String(bytes));
  }
});

test("a why is there, is short and shows every character it holds", () => {
  for (const why of ["x", "x".repeat(160), "\u{1f600}".repeat(160), "выгрузка счетов"]) assert.equal(whyProblem(why), null, why);
  for (const why of [undefined, null, 1, "", "  "]) assert.equal(whyProblem(why), "no why");
  assert.match(whyProblem("x".repeat(161)), /161 characters, over 160/);
  // A control character, a line end, bidi, a tag, a variation selector, a zero-width space.
  for (const [c, printed] of [["\u0007", "\\u{7}"], ["\n", "\\u{a}"], ["\u202e", "\\u{202e}"], ["\u{e0041}", "\\u{e0041}"], ["\ufe0f", "\\u{fe0f}"], ["\u200b", "\\u{200b}"]]) {
    assert.ok(whyProblem(`a${c}b`)?.startsWith(`${printed} in why`), printed);
  }
});

const NEW = { touches: ["src/a"], why: "only a" };
const LINE = 'scope: {"touches": ["src/a"], "why": "only a"}';

test("a scope is one line of the frontmatter, and every other byte stays", () => {
  const tail = Buffer.concat([Buffer.from("# Body\n---\nscope: not this one\n"), Buffer.from([0xff, 0x0d, 0x0a, 0x00])]);
  for (const eol of ["\n", "\r\n"]) {
    for (const bom of ["", "\ufeff"]) {
      const file = (...lines) => Buffer.concat([Buffer.from(bom + ["---", "title: отчёт", ...lines, "---", ""].join(eol)), tail]);
      for (const [was, is] of [
        [[], [LINE]],
        [["scope:", "tags: []"], [LINE, "tags: []"]],
        [["scope: null   # none yet", "tags: []"], [`${LINE} # none yet`, "tags: []"]],
        [["scope: # отчёт", "tags: []"], [`${LINE} # отчёт`, "tags: []"]],
        [['scope: {"touches":["src/a"],"why":"old"}  # agreed', "tags: []"], [`${LINE} # agreed`, "tags: []"]],
      ]) {
        const { bytes, before, after, error } = withScope(file(...was), NEW);
        assert.equal(error, undefined);
        assert.deepEqual(bytes, file(...is));
        assert.equal(after, is[0]);
        assert.equal(before, was.length ? was[0] : null);
        assert.deepEqual(readScope(bytes), NEW);
      }
    }
  }
  const mixed = withScope(Buffer.from("---\nscope:\ntype: story\r\n---\n"), NEW);
  assert.equal(String(mixed.bytes), `---\n${LINE}\ntype: story\r\n---\n`);
  const bare = withScope(Buffer.from("---\ntype: story\n---"), NEW);
  assert.equal(String(bare.bytes), `---\ntype: story\n${LINE}\n---`);
});

test("new paths join the old ones and a new why replaces the old", () => {
  const once = withScope(story(), NEW).bytes;
  const twice = withScope(once, { touches: ["src/a", "src/решение \"b\" # 1", "src/a"], why: 'a "quoted" # why' }).bytes;
  assert.deepEqual(readScope(twice), { touches: ["src/a", "src/решение \"b\" # 1"], why: 'a "quoted" # why' });
  assert.equal(withScope(once, NEW).bytes, once, "nothing new writes nothing");
  assert.deepEqual(readScope(withScope(once, { ...NEW, why: "b" }).bytes), { ...NEW, why: "b" });
  assert.deepEqual(readScope(withScope(flow({ touches: ["src/b"] }), NEW).bytes), { touches: ["src/b", "src/a"], why: "only a" });
});

test("a story whose scope or frontmatter cannot be read is left alone", () => {
  for (const [bytes, error] of [
    [Buffer.from("# no frontmatter\n"), /no frontmatter/],
    [Buffer.from("---\ntype: story\n"), /no closing ---/],
    [Buffer.from("---\ntype: story\nscope:\n----\n"), /not a whole line/],
    [flow("backend only"), /field of the project's own/],
    [story("scope:", "", "  touches: [src/old]"), /block form/],
    [story(`"scope": ${JSON.stringify(GOOD)}`), /key is in quotes/],
    [story(`scope : ${JSON.stringify(GOOD)}`), /a space before the colon/],
    [flow({ touches: ["../a"], why: "x" }), /segment/],
    [flow({ touches: ["src/a"], why: "x", owner: "b" }), /a key besides touches and why/],
  ]) {
    const got = withScope(bytes, NEW);
    assert.match(got.error ?? "written", error, String(bytes));
    assert.equal(got.bytes, undefined);
  }
});

const WAYPOST = fileURLToPath(new URL("../bin/waypost.mjs", import.meta.url));

// A project with one story, claimed by this session.
function project(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "waypost-story-scope-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (args, { node = [] } = {}) => spawnSync(process.execPath, [...node, WAYPOST, ...args], { cwd: dir, encoding: "utf8", timeout: 60000,
    env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: dir, WAYPOST_SESSION_ID: "claude-scope" } });
  const ok = (...args) => { const r = run(args); assert.equal(r.status, 0, `${args.join(" ")}\n${r.stderr}${r.stdout}`); return r.stdout; };
  ok("setup", "--vault", join(dir, "docs"));
  ok("draft", "epic", "WP-1", "Billing", "--write");
  ok("draft", "story", "WP-1", "Export", "--write");
  const path = join(dir, "docs", "epics", "WP-1", "stories", "story-export.md");
  const claim = () => JSON.parse(ok("sessions", "--json")).claims.filter((c) => c.session === "claude-scope").map((c) => c.story);
  return { dir, run, ok, path, claim, text: () => readFileSync(path, "utf8") };
}

test("story scope add previews, writes with --write and leaves the session's claim", (t) => {
  const { dir, run, ok, path, claim, text } = project(t);
  ok("draft", "story", "WP-1", "Import", "--write");
  ok("story", "plan", "docs/epics/WP-1/stories/story-import.md", "--write");
  assert.deepEqual(claim(), ["WP-1/story-import"]);
  const before = text(), add = ["story", "scope", "add", "WP-1/story-export", "--touches", "src/a", "--why", "only a"];
  const preview = ok(...add);
  assert.ok(preview.includes(`would write `) && preview.includes(`  + ${LINE}\n`) && preview.includes("--write to apply"), preview);
  assert.equal(text(), before);
  assert.ok(ok(...add, "--write").includes(`  + ${LINE}\n`));
  assert.equal(text(), before.replace(/\n---\n/, `\n${LINE}\n---\n`));
  assert.match(ok(...add, "--write"), /^unchanged /);
  const more = ok("story", "scope", "add", "docs/epics/WP-1/stories/story-export.md", "--touches=src/b", "--why=see [[epics/WP-1/stories/story-import]]", "--write");
  assert.ok(more.includes(`  - ${LINE}\n  + scope: {"touches": ["src/a", "src/b"], "why": "see [[epics/WP-1/stories/story-import]]"}\n`), more);
  assert.match(more, /derived views/);
  assert.deepEqual(claim(), ["WP-1/story-import"], "the claim is another story's, and stays");
  assert.deepEqual(JSON.parse(run(["doctor", "--vault", "--json"]).stdout).filter((f) => f.level === "issue"), []);
  ok("story", "scope", "add", "WP-1/story-export", "--touches", "src\\c", "--why", "x", "--write");
  assert.equal(readScope(readFileSync(path)).touches.at(-1), process.platform === "win32" ? "src/c" : "src\\c");

  // The two shapes a story file can have beside this one; a path names its own file.
  const alone = join(dir, "docs", "epics", "WP-1", "story-export.md"), folder = join(dir, "docs", "epics", "WP-1", "stories", "story-f", "README.md");
  mkdirSync(dirname(folder));
  for (const file of [alone, folder]) writeFileSync(file, "---\ntype: story\n---\n");
  const flat = text();
  ok("story", "scope", "add", alone, "--touches", "src/a", "--why", "only a", "--write");
  ok("story", "scope", "add", "WP-1/story-f", "--touches", "src/a", "--why", "only a", "--write");
  for (const file of [alone, folder]) assert.equal(readFileSync(file, "utf8"), `---\ntype: story\n${LINE}\n---\n`);
  assert.equal(text(), flat);
});

test("story scope add names what is wrong and writes nothing", (t) => {
  const { dir, run, path, text } = project(t);
  const before = text(), story = "WP-1/story-export", good = ["--touches", "src/a", "--why", "x"];
  const refused = (args, status, message, options) => {
    const r = run(["story", "scope", ...args, "--write"], options);
    assert.equal(r.status, status, `${args.join(" ")}\n${r.stdout}${r.stderr}`);
    assert.match(r.stderr, message);
    assert.match(r.stderr, /nothing written/);
  };
  refused(["add", story, "--touches", "src/a", "src/b", "--why", "x"], 2, /unexpected "src\/b": each path takes its own --touches/);
  refused(["add", story, ...good, "y"], 2, /unexpected "y"/);
  refused(["add", ...good], 2, /the story comes first/);
  refused(["remove", story, ...good], 2, /unknown "remove"/);
  refused([], 2, /unknown "--write"/);
  refused(["add", story, ...good, "--force"], 2, /unknown option --force/);
  refused(["add", story, "--touches", "--why", "x"], 2, /--touches needs a value/);
  refused(["add", story, "--touches", "src/a", "--why"], 2, /--why needs a value/);
  refused(["add", story, ...good, "--why", "y"], 2, /--why twice/);
  refused(["add", story, "--why", "x"], 2, /no --touches/);
  refused(["add", story, "--touches", "src/a"], 2, /no why/);
  refused(["add", story, "--touches", "src/", "--why", "x"], 2, /"src\/" in touches: an empty segment/);
  refused(["add", story, "--touches", "src/a", "--why", "x".repeat(161)], 2, /161 characters/);
  refused(["add", "WP-1/story-none", ...good], 1, /no story "WP-1\/story-none" in the vault/);
  refused(["add", join(dir, "docs", "adr", "README.md"), ...good], 1, /no story/);
  assert.equal(text(), before);

  // Another session writes between the read and the write.
  const hook = join(dir, "hook.mjs");
  writeFileSync(hook, `import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module";
const read = fs.readFileSync; let done = false;
fs.readFileSync = (path, ...rest) => { const got = read(path, ...rest);
  if (!done && !rest.length && String(path).endsWith("story-export.md")) { done = true; fs.appendFileSync(path, "theirs\\n"); }
  return got; };
syncBuiltinESMExports();`);
  refused(["add", story, ...good], 1, /changed since it was read/, { node: ["--import", pathToFileURL(hook).href] });
  assert.equal(text(), `${before}theirs\n`);

  const block = "---\ntype: story\nscope:\n  touches: [src/a]\n---\n";
  writeFileSync(path, block);
  refused(["add", story, ...good], 1, /block form/);
  assert.equal(text(), block);
});

test("a story is found by its reference in any script, and what is printed of it is escaped", (t) => {
  const { ok, run, path } = project(t);
  writeFileSync(join(dirname(path), "story-cr\u00e8me.md"), "---\ntype: story\n---\n");
  assert.match(ok("story", "scope", "add", "WP-1/story-cr\u00e8me", "--touches", "src/a", "--why", "x"), /^would write epics\/WP-1\/stories\/story-cr\\u\{e8\}me\.md\n/);
  writeFileSync(path, '---\ntype: story\nscope: {"touches": ["src/a"], "why": "a\u202eb"}\n---\n');
  const out = run(["story", "scope", "add", "WP-1/story-export", "--touches", "src/b", "--why", "x"]).stdout;
  assert.ok(out.includes("a\\u{202e}b") && !out.includes("\u202e"), out);
});
