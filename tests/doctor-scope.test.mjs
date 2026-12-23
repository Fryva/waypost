import "./env.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ambientEnv } from "./env.mjs";
import { checkStoryScopes } from "../scripts/doctor-scope.mjs";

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

test("doctor reports a story's scope, and next names its command", (t) => {
  const project = vault(t, {});
  const run = (...args) => spawnSync(process.execPath, [WAYPOST, ...args], { cwd: project, encoding: "utf8", timeout: 60000,
    env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: project, WAYPOST_NO_BEAT: "1" } });
  assert.equal(run("setup", "--vault", join(project, "docs")).status, 0);
  assert.equal(run("draft", "epic", "WP-1", "Billing", "--write").status, 0);
  const at = join(project, "docs", "epics", "WP-1", "stories", "story-a.md");
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, story("scope:\n  touches: [src/a]"));
  const found = JSON.parse(run("doctor", "--vault", "--json").stdout).filter((f) => f.check === "story-scope");
  assert.deepEqual(found.map((f) => [f.level, f.file]), [["issue", "epics/WP-1/stories/story-a.md"]]);
  assert.match(run("next").stdout, /block form[^]*waypost doctor/);
});
