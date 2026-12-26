// waypost — CLI-script tests. The core scripts are pure compute; drive them via
// spawnSync against a throwaway bound project, never against whatever vault
// the developer's own checkout happens to be bound to.
//   node --test tests/*.test.mjs

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync as fsMkdtemp, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, symlinkSync, rmSync, cpSync, lstatSync, realpathSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { ambientEnv } from "./env.mjs";

// Every temp dir this file makes goes through here and is removed once its
// tests finish, so a run leaves nothing behind in $TMPDIR (WP-17).
const TMP_DIRS = [];
const mkdtempSync = (prefix) => { const p = fsMkdtemp(prefix); TMP_DIRS.push(p); return p; };
after(() => { for (const p of TMP_DIRS) rmSync(p, { recursive: true, force: true }); });

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));

// A bound project of our own: story-section reads `language` and the vault
// from the config, and a test that borrows the developer's bind passes or
// fails depending on their machine.
const SCRATCH = (() => {
  const proj = mkdtempSync(join(tmpdir(), "waypost-scratch-"));
  mkdirSync(join(proj, ".waypost"), { recursive: true });
  const vault = join(proj, "vault");
  mkdirSync(join(vault, "epics"), { recursive: true });
  writeFileSync(join(proj, ".waypost", "projectstore.json"),
    JSON.stringify({ vault_path: vault, layout: "engineering", language: "en" }), "utf8");
  return proj;
})();
const ENV = { ...ambientEnv(), WAYPOST_PROJECT_DIR: SCRATCH, WAYPOST_HOME: REPO };

// `setup` ends with an audit of the machine's disk when a heavy slot is free,
// about 15 s: a test of anything else in setup reads a busy machine, or it
// times out whenever the real one happens to be idle.
const BUSY_MACHINE = { WAYPOST_CAPACITY_PROBE: JSON.stringify({ cores: 8, busy: 8, available: 8 * 1024 ** 3, total: 16 * 1024 ** 3 }) };

function run(script, args) {
  const r = spawnSync(process.execPath, [join(REPO, "scripts", script), ...args], {
    encoding: "utf8", env: ENV, cwd: REPO, timeout: 15000,
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

// bin/waypost end to end. WAYPOST_NO_BEAT=1 keeps a test from writing presence
// files and from paying for the heartbeat's dynamic imports on every call.
function runBinRaw(projectDir, args) {
  return spawnSync(process.execPath, [join(REPO, "bin", "waypost"), ...args], {
    encoding: "utf8", env: { ...ENV, WAYPOST_PROJECT_DIR: projectDir, WAYPOST_NO_BEAT: "1" },
    cwd: REPO, timeout: 15000,
  });
}

function runBin(projectDir, args) {
  const r = runBinRaw(projectDir, args);
  assert.equal(r.status, 0, `${args.join(" ")}\n${r.stderr}${r.stdout}`);
  return r;
}

const STORY = `---
type: story
id: "story-050"
title: "T"
status: review
updated: 2026-01-01
started_at: null
closed_at: null
plan_updated_at: null
---

# T

## Decomposition

- [x] a

## Implementation Plan

HAND WRITTEN — must survive.

## Acceptance Criteria

- [ ] c

---

*Last updated: 2026-01-01*
`;

test("story-section plan: idempotent, preserves hand-written plan, no downgrade from review", () => {
  const p = join(mkdtempSync(join(tmpdir(), "ps-ss-")), "s.md");
  writeFileSync(p, STORY);
  const out = run("story-section.mjs", ["plan", p]);
  assert.equal((out.content.match(/## Implementation Plan/g) || []).length, 1);
  assert.ok(out.content.includes("HAND WRITTEN — must survive."));
  assert.match(out.content, /status: review/);           // never downgraded
  assert.match(out.content, /started_at: "20/);          // stamped
  assert.match(out.content, /plan_updated_at: "20/);     // stamped
  assert.match(out.content, /\*Last updated: 20\d\d-\d\d-\d\d\*/); // footer synced
});

test("story-section keeps the field table's Status row in step with frontmatter, in any language (G-5)", () => {
  const dir = mkdtempSync(join(tmpdir(), "ps-ss-"));
  const en = join(dir, "en.md");
  writeFileSync(en, "---\ntype: story\nid: \"story-row\"\nstatus: planned\n---\n\n# Row\n\n| Field | Value |\n|---|---|\n| **Epic** | [E1](../epic.md) |\n| **Status** | planned |\n| **Priority** | p2 |\n\n---\n");
  const planned = run("story-section.mjs", ["plan", en]);
  assert.match(planned.content, /^\| \*\*Status\*\* \| in-progress \|$/m, "a rendered page never sees the frontmatter");
  assert.match(planned.content, /^\| \*\*Priority\*\* \| p2 \|$/m, "the neighbouring rows are untouched");
  writeFileSync(en, planned.content);
  assert.match(run("story-section.mjs", ["close", en]).content, /^\| \*\*Status\*\* \| done \|$/m);
  const ru = join(dir, "ru.md");
  writeFileSync(ru, "---\ntype: story\nid: \"story-ru\"\nstatus: planned\n---\n\n# Строка\n\n| Поле | Значение |\n|---|---|\n| **Статус** | planned |\n\n---\n");
  assert.match(run("story-section.mjs", ["close", ru]).content, /^\| \*\*Статус\*\* \| done \|$/m, "registry-driven: every bundled label");
});

test("story-section close: inserts Final Summary, stamps closed_at, status done", () => {
  const p = join(mkdtempSync(join(tmpdir(), "ps-ss-")), "s.md");
  writeFileSync(p, STORY);
  const out = run("story-section.mjs", ["close", p]);
  assert.match(out.content, /## Final Summary/);
  assert.match(out.content, /status: done/);
  assert.match(out.content, /closed_at: "20/);
  assert.ok(out.content.includes("HAND WRITTEN — must survive."));
  writeFileSync(p, out.content);
  const again = run("story-section.mjs", ["close", p]);
  assert.equal(again.notes.filter((n) => n.includes("closed_at")).length, 0, "closed_at stamped once");
});

test("story-section plan: a CRLF story file is not \"no frontmatter block\" (P1-1, B-4)", () => {
  const p = join(mkdtempSync(join(tmpdir(), "ps-ss-")), "s.md");
  writeFileSync(p, STORY.replace(/\n/g, "\r\n"));
  const out = run("story-section.mjs", ["plan", p]);
  assert.equal((out.content.match(/## Implementation Plan/g) || []).length, 1);
  assert.ok(out.content.includes("HAND WRITTEN — must survive."));
  assert.match(out.content, /status: review/);
  assert.match(out.content, /started_at: "20/);
});

test("story-section: output carries original_sha256 of the exact bytes read (P1-6, A-2/A-3)", () => {
  const p = join(mkdtempSync(join(tmpdir(), "ps-ss-")), "s.md");
  writeFileSync(p, STORY);
  const out = run("story-section.mjs", ["plan", p]);
  const expected = createHash("sha256").update(STORY, "utf8").digest("hex");
  assert.equal(out.original_sha256, expected);
});

test("story-section plan: insertSection's fallback never splices into frontmatter on a minimal story (P1-3, G-4)", () => {
  const p = join(mkdtempSync(join(tmpdir(), "ps-ss-")), "min.md");
  // No anchor sections (Decomposition/Description) and no footer `---` —
  // exactly the shape that used to make the fallback match the frontmatter's
  // OWN closing delimiter instead of a real footer.
  writeFileSync(p, "---\ntype: story\nepic: E1\nstatus: planned\n---\n# Minimal\nSome prose without any headings.\n");
  const out = run("story-section.mjs", ["plan", p]);
  const fmBlock = out.content.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(fmBlock, "frontmatter block still well-formed");
  assert.ok(!fmBlock[1].includes("Implementation Plan"), "section not spliced inside frontmatter");
  assert.match(out.content, /^status: in-progress$/m);
  const fmEnd = out.content.indexOf("\n---\n") + 5;
  assert.ok(out.content.indexOf("## Implementation Plan") > fmEnd, "section lands in the body");
});

// ─── draft.mjs golden tests (ADR-010 / SPEC-002 contracts 1–4) ─────────
//
// draft reads the project config for vault/language, so these run against a
// throwaway project dir + vault; WAYPOST_HOME stays this repo (layouts,
// templates).

function runIn(projectDir, script, args) {
  const r = spawnSync(process.execPath, [join(REPO, "scripts", script), ...args], {
    encoding: "utf8", env: { ...ENV, WAYPOST_PROJECT_DIR: projectDir }, cwd: REPO, timeout: 15000,
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

function makeVaultProject() {
  const proj = mkdtempSync(join(tmpdir(), "ps-draft-"));
  const vault = join(proj, "vault");
  for (const d of ["adr", "specs", join("epics", "PS-X", "stories")]) {
    mkdirSync(join(vault, d), { recursive: true });
  }
  mkdirSync(join(proj, ".waypost"), { recursive: true });
  writeFileSync(join(proj, ".waypost", "projectstore.json"), JSON.stringify({
    vault_path: vault, layout: "engineering", language: "en", default_author: "Test",
  }));
  return { proj, vault };
}

test("draft adr/spec: slug-only filename, machine id, external_refs, no number (contracts 1, 3)", () => {
  const { proj } = makeVaultProject();
  for (const kind of ["adr", "spec"]) {
    const out = runIn(proj, "draft.mjs", [kind, "Foo Bar Baz"]);
    assert.ok(out.path.endsWith("foo-bar-baz.md"), out.path);
    assert.match(out.content, /^id: "foo-bar-baz"$/m);
    assert.match(out.content, /^external_refs: \{\}$/m);
    assert.doesNotMatch(out.content, /^number:/m);
    assert.match(out.content, /^# Foo Bar Baz$/m); // H1 without a number
    assert.equal(out.collision, null);
    assert.deepEqual(out.warnings, []);
  }
});

test("draft story: story-<slug>.md under the epic, external_refs replaces external_tracker (contracts 2, 3)", () => {
  const { proj } = makeVaultProject();
  const out = runIn(proj, "draft.mjs", ["story", "PS-X", "Do", "the", "thing"]);
  assert.ok(out.path.endsWith(join("epics", "PS-X", "stories", "story-do-the-thing.md")), out.path);
  assert.match(out.content, /^id: "story-do-the-thing"$/m);
  assert.match(out.content, /^external_refs: \{\}$/m);
  assert.doesNotMatch(out.content, /external_tracker/);
  assert.equal(out.collision, null);
});

test("draft: cross-era collisions surface in the collision field (contract 4)", () => {
  const { proj, vault } = makeVaultProject();
  writeFileSync(join(vault, "adr", "ADR-003-foo.md"), "");
  const adr = runIn(proj, "draft.mjs", ["adr", "Foo"]);
  assert.equal(adr.collision.with, "ADR-003-foo.md");
  assert.equal(adr.collision.identity, "foo");

  writeFileSync(join(vault, "epics", "PS-X", "stories", "story-006-payments.md"), "");
  const story = runIn(proj, "draft.mjs", ["story", "PS-X", "Payments"]);
  assert.equal(story.collision.with, "story-006-payments.md");
  assert.equal(story.collision.identity, "payments");

  // Standalone epics/<id>/story-*.md shares the epic's identity scope.
  writeFileSync(join(vault, "epics", "PS-X", "story-refunds.md"), "");
  const standalone = runIn(proj, "draft.mjs", ["story", "PS-X", "Refunds"]);
  assert.equal(standalone.collision.with, "story-refunds.md");

  const clean = runIn(proj, "draft.mjs", ["adr", "Unrelated topic"]);
  assert.equal(clean.collision, null);
});

test("mixed-era vault: index orders by date with number badge, doctor identity checks stay clean (contracts 6, 8)", () => {
  const { proj, vault } = makeVaultProject();
  const fm = (extra) => `---\n${extra}\n---\n\n# T\n`;
  writeFileSync(join(vault, "adr", "README.md"),
    "# ADRs\n\n| File | Title | Status | Date |\n|------|-------|--------|------|\n");
  writeFileSync(join(vault, "adr", "ADR-001-caching.md"),
    fm('type: adr\nnumber: "001"\ntitle: "Caching"\nstatus: accepted\ndate: 2026-01-01'));
  writeFileSync(join(vault, "adr", "zebra.md"),
    fm('type: adr\nid: "zebra"\ntitle: "Zebra"\nstatus: proposed\ndate: 2026-01-02\nexternal_refs: {}'));
  writeFileSync(join(vault, "adr", "apple.md"),
    fm('type: adr\nid: "apple"\ntitle: "Apple"\nstatus: proposed\ndate: 2026-01-02\nexternal_refs: {}'));
  writeFileSync(join(vault, "epics", "PS-X", "stories", "story-001-legacy-work.md"),
    fm('type: story\nid: "story-001"\ntitle: "Legacy work"\nstatus: planned\ncreated: 2026-01-01'));
  writeFileSync(join(vault, "epics", "PS-X", "stories", "story-do-thing.md"),
    fm('type: story\nid: "story-do-thing"\ntitle: "Do thing"\nstatus: planned\ncreated: 2026-01-02\nexternal_refs: {}'));

  const rec = runIn(proj, "reconcile.mjs", []);
  const adrIndex = rec.indexes.find((i) => i.folder === "adr");
  assert.ok(adrIndex.changed);
  const labels = adrIndex.content.split("\n").filter((l) => /^\| \[/.test(l))
    .map((l) => l.match(/^\| \[([^\]]+)\]/)[1]);
  // Date asc; numbered before unnumbered is moot across dates; badge only
  // where a number exists, slug labels elsewhere; same-date slugs sort by slug.
  assert.deepEqual(labels, ["ADR-001", "apple", "zebra"]);

  const r = spawnSync(process.execPath, [join(REPO, "scripts", "doctor.mjs"), "--vault", "--json"], {
    encoding: "utf8", env: { ...ENV, WAYPOST_PROJECT_DIR: proj }, cwd: REPO, timeout: 15000,
  });
  const findings = JSON.parse(r.stdout);
  const identityChecks = findings.filter((f) =>
    ["identity", "artifact-name", "external-refs", "spec-links"].includes(f.check));
  assert.deepEqual(identityChecks, [], JSON.stringify(identityChecks));
});

test("draft: digit-leading slug warns via the warnings array (contract 4)", () => {
  const { proj } = makeVaultProject();
  const out = runIn(proj, "draft.mjs", ["adr", "2026 Roadmap"]);
  assert.equal(out.warnings.length, 1);
  assert.match(out.warnings[0], /digit-leading/);
  assert.equal(out.collision, null);
});

test("draft: nextNumber is gone from the creation path (contract 1)", () => {
  assert.ok(!readFileSync(join(REPO, "scripts", "draft.mjs"), "utf8").includes("nextNumber"));
});

// ─── reconcile --write (spec: atomic-regeneration-of-derived-views) ────

// Raw sibling of runIn for tests that EXPECT a nonzero exit. runIn's
// status-0 assert is load-bearing as a failure message for six call sites —
// do not loosen it.
function runInRaw(projectDir, script, args) {
  return spawnSync(process.execPath, [join(REPO, "scripts", script), ...args], {
    encoding: "utf8", env: { ...ENV, WAYPOST_PROJECT_DIR: projectDir }, cwd: REPO, timeout: 15000,
  });
}

// A vault with one target of each kind dirty: kanban absent, code-map absent
// (epic carries code_refs), adr index empty with prose below the table.
function seedDerivedFixture() {
  const { proj, vault } = makeVaultProject();
  const fm = (extra) => `---\n${extra}\n---\n\n# T\n`;
  writeFileSync(join(vault, "adr", "README.md"),
    "# ADRs\n\n| File | Title | Status | Date |\n|------|-------|--------|------|\n\nPROSE BELOW THE TABLE.\n");
  writeFileSync(join(vault, "adr", "caching.md"),
    fm('type: adr\nid: "caching"\ntitle: "Caching"\nstatus: accepted\ndate: 2026-01-01\nexternal_refs: {}'));
  writeFileSync(join(vault, "epics", "PS-X", "epic.md"),
    fm('type: epic\nid: "PS-X"\ntitle: "X"\nstatus: in-progress\ncreated: 2026-01-01\ncode_refs: ["scripts/"]'));
  writeFileSync(join(vault, "epics", "PS-X", "stories", "story-ship-it.md"),
    fm('type: story\nid: "story-ship-it"\ntitle: "Ship it"\nstatus: planned\ncreated: 2026-01-01\nexternal_refs: {}'));
  return { proj, vault };
}

const normEq = (s) => s.split("\n").filter((l) => !l.startsWith("generated_at:")).join("\n").trimEnd();

test("reconcile --write: applies compute output atomically, idempotent second pass (contracts 1, 4, 8)", () => {
  const { proj, vault } = seedDerivedFixture();
  const preview = runIn(proj, "reconcile.mjs", []);
  const w = runIn(proj, "reconcile.mjs", ["--write"]);
  assert.equal(w.summary.failed, 0, JSON.stringify(w));
  assert.ok(w.summary.written >= 3, JSON.stringify(w.summary)); // kanban + codemap + adr index
  assert.ok(!JSON.stringify(w).includes('"content"'), "--write emits no content on stdout");
  // On-disk bytes are normalize-equal to what compute previewed (contract 8).
  assert.equal(normEq(readFileSync(join(vault, "kanban.md"), "utf8")), normEq(preview.kanban.content));
  const adrIdx = preview.indexes.find((i) => i.folder === "adr");
  assert.equal(readFileSync(adrIdx.path, "utf8"), adrIdx.content);
  assert.ok(readFileSync(adrIdx.path, "utf8").includes("PROSE BELOW THE TABLE."), "prose preserved");
  const again = runIn(proj, "reconcile.mjs", ["--write"]);
  assert.equal(again.summary.written, 0, "immediately repeated --write is a fixed point");
  assert.equal(again.summary.changed, 0);
});

test("reconcile --write: recomputes at write time — status flip and prose edit in the approval gap both land (contract 3)", () => {
  const { proj, vault } = seedDerivedFixture();
  runIn(proj, "reconcile.mjs", ["--write"]); // settle
  assert.equal(runIn(proj, "reconcile.mjs", []).summary.changed, 0);
  // The approval gap: a second session flips a status and edits README prose.
  const storyPath = join(vault, "epics", "PS-X", "stories", "story-ship-it.md");
  writeFileSync(storyPath, readFileSync(storyPath, "utf8").replace("status: planned", "status: in-progress"));
  const readmePath = join(vault, "adr", "README.md");
  writeFileSync(readmePath, readFileSync(readmePath, "utf8").replace("PROSE BELOW THE TABLE.", "PROSE EDITED DURING APPROVAL."));
  const w = runIn(proj, "reconcile.mjs", ["--write"]);
  assert.equal(w.summary.failed, 0);
  const board = readFileSync(join(vault, "kanban.md"), "utf8");
  const inProgress = board.split(/^## In Progress$/m)[1].split(/^## /m)[0];
  assert.ok(inProgress.includes("Ship it"), "written board reflects the post-preview status");
  assert.ok(readFileSync(readmePath, "utf8").includes("PROSE EDITED DURING APPROVAL."), "prose edit survives");
});

test("reconcile --only: limits both modes; unknown/absent selectors die loudly (contract 6)", () => {
  const { proj, vault } = seedDerivedFixture();
  const w = runIn(proj, "reconcile.mjs", ["--write", "--only", "kanban"]);
  assert.ok(w.kanban.written);
  assert.equal(w.codemap.skipped, "not selected");
  assert.deepEqual(w.indexes, []);
  assert.ok(!existsSync(join(vault, "code-map.md")), "codemap untouched");
  assert.ok(!readFileSync(join(vault, "adr", "README.md"), "utf8").includes("caching"), "adr index untouched");

  const named = runIn(proj, "reconcile.mjs", ["--write", "--only", "indexes=adr"]);
  assert.equal(named.indexes.length, 1);
  assert.ok(named.indexes[0].written);
  assert.ok(readFileSync(join(vault, "adr", "README.md"), "utf8").includes("caching"));

  const unknown = runInRaw(proj, "reconcile.mjs", ["--only", "kanbn"]);
  assert.notEqual(unknown.status, 0);
  assert.match(unknown.stderr, /unknown selector/);

  const notInLayout = runInRaw(proj, "reconcile.mjs", ["--write", "--only", "indexes=nonexistent"]);
  assert.notEqual(notInLayout.status, 0);
  assert.match(notInLayout.stderr, /no folder/);

  // In the layout, named explicitly, but the vault has no README for it.
  const noReadme = runInRaw(proj, "reconcile.mjs", ["--write", "--only", "indexes=specs"]);
  assert.notEqual(noReadme.status, 0);
  assert.match(noReadme.stderr, /README/);
});

test("reconcile --write: partial failure — per-target error, remaining targets written, nonzero exit (contract 1)", () => {
  const { proj, vault } = seedDerivedFixture();
  mkdirSync(join(vault, "kanban.md")); // reading/replacing a directory fails
  const r = runInRaw(proj, "reconcile.mjs", ["--write"]);
  assert.notEqual(r.status, 0, "cron caller must notice");
  const j = JSON.parse(r.stdout);
  assert.ok(j.kanban.error, "failed target carries its error");
  assert.ok(j.kanban.path, "failed target still names its path");
  assert.notEqual(j.kanban.written, true);
  assert.ok(j.codemap.written, "remaining targets still attempted");
  assert.ok(j.indexes.find((i) => i.folder === "adr").written);
  assert.equal(j.summary.failed, 1);
});

test("reconcile compute: per-target error surfaces in summary.failed, exit stays 0 (reporting tool)", () => {
  const { proj, vault } = seedDerivedFixture();
  mkdirSync(join(vault, "kanban.md"));
  const r = runInRaw(proj, "reconcile.mjs", []);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.ok(j.kanban.error);
  assert.equal(j.summary.failed, 1, "compute mode counts failures too");
});

test("reconcile --write: a named-absent index aborts BEFORE any side effect (contract 1)", () => {
  const { proj, vault } = seedDerivedFixture();
  // specs/ is in the layout but this vault has no specs/README.md.
  const r = runInRaw(proj, "reconcile.mjs", ["--write", "--only", "kanban,indexes=specs"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /specs\/README\.md/);
  assert.ok(!existsSync(join(vault, "kanban.md")),
    "config errors abort with nothing written — no unreported mutation");
});

// ─── creation-time index regeneration ────────────────────────────────────
// spec: creation-time-index-updates-are-regenerations-not-appends
//
// Its own fixture — seedDerivedFixture's exact board/write counts are pinned
// by six tests above; do not extend it. Every layout folder that carries a
// README gets an empty managed table plus prose below it, so a creation into
// any kind can be driven end to end.

const IDX_HEAD = "| File | Title | Status | Date |\n|------|-------|--------|------|\n";

function seedCreationFixture() {
  const { proj, vault } = makeVaultProject();
  for (const path of ["adr", "specs", "epics", "research", "concepts", "meetings", "ops"]) {
    mkdirSync(join(vault, path), { recursive: true });
    writeFileSync(join(vault, path, "README.md"),
      `# ${path}\n\n## Index\n\n${IDX_HEAD}\nPROSE BELOW THE TABLE.\n`);
  }
  return { proj, vault };
}

// The creation flow as the command prose performs it: draft (pure), Write the
// artifact, then regenerate that one folder's index through the core.
function createThrough(proj, draftArgs, extraDirs = []) {
  const out = runIn(proj, "draft.mjs", draftArgs);
  mkdirSync(dirname(out.path), { recursive: true });
  writeFileSync(out.path, out.content);
  for (const d of extraDirs) mkdirSync(join(dirname(out.path), d), { recursive: true });
  const rep = runIn(proj, "reconcile.mjs", ["--write", "--only", `indexes=${out.index.folder}`]);
  return { out, rep, entry: rep.indexes.find((i) => i.folder === out.index.folder) };
}

test("creation e2e: the index row lands via the core write path, prose survives, second pass is a no-op (contracts 1, 4)", () => {
  const { proj, vault } = seedCreationFixture();
  const { out, entry } = createThrough(proj, ["adr", "Cache invalidation"]);
  assert.equal(out.index.folder, "adr");
  assert.equal(entry.written, true, JSON.stringify(entry));

  const idx = readFileSync(join(vault, "adr", "README.md"), "utf8");
  assert.ok(idx.includes("[cache-invalidation](./cache-invalidation.md)"), idx);
  assert.ok(idx.includes("PROSE BELOW THE TABLE."), "manual prose outside the table survives");

  const again = runIn(proj, "reconcile.mjs", ["--write", "--only", "indexes=adr"]);
  assert.equal(again.indexes.find((i) => i.folder === "adr").written, false, "idempotent");
});

test("creation e2e: epic — subfolder shape, row written after the epic exists on disk (contract 1)", () => {
  const { proj, vault } = seedCreationFixture();
  const { out, entry } = createThrough(proj, ["epic", "PS-NEW", "Brand new epic"], ["stories"]);
  assert.equal(out.index.folder, "epics");
  assert.equal(entry.written, true, JSON.stringify(entry));
  const idx = readFileSync(join(vault, "epics", "README.md"), "utf8");
  assert.ok(idx.includes("[PS-NEW](./PS-NEW/epic.md)"), idx);
  assert.ok(idx.includes("PROSE BELOW THE TABLE."));
});

test("draft: index.folder is the layout folder, not the kind; stories carry no index (contract 1)", () => {
  const { proj } = seedCreationFixture();
  for (const [kind, folder] of [["runbook", "ops"], ["concept", "concepts"], ["meeting", "meetings"], ["adr", "adr"]]) {
    assert.equal(runIn(proj, "draft.mjs", [kind, "Some title"]).index.folder, folder,
      `${kind} must select its layout folder — a kind-derived selector would miss ${folder}`);
  }
  assert.equal(runIn(proj, "draft.mjs", ["story", "PS-X", "Some title"]).index, null);
});

test("draft: the previewed index row is byte-identical to the row the regeneration writes (contract 4)", () => {
  const { proj, vault } = seedCreationFixture();
  // meeting is the case that used to disagree: draft labelled by bare slug
  // while the regeneration labels by the date-prefixed filename stem.
  for (const args of [["adr", "Some decision"], ["meeting", "Some sync"], ["runbook", "Some drill"], ["epic", "PS-Z", "Some epic"]]) {
    const { out } = createThrough(proj, args, args[0] === "epic" ? ["stories"] : []);
    const rows = readFileSync(join(vault, out.index.folder, "README.md"), "utf8")
      .split("\n").filter((l) => l.startsWith("| ["));
    assert.ok(rows.includes(out.index.line),
      `${args[0]}: preview\n  ${out.index.line}\nis not among written rows\n  ${rows.join("\n  ")}`);
  }
});

test("creation e2e: rows land in SPEC-002 contract 8 order across eras (contract 4)", () => {
  const { proj, vault } = seedCreationFixture();
  const fm = (extra) => `---\n${extra}\n---\n\n# T\n`;
  writeFileSync(join(vault, "adr", "ADR-001-grandfathered.md"),
    fm('type: adr\nid: "ADR-001"\nnumber: "001"\ntitle: "Grandfathered"\nstatus: accepted\ndate: 2026-01-01'));
  writeFileSync(join(vault, "adr", "alpha.md"),
    fm('type: adr\nid: "alpha"\ntitle: "Alpha"\nstatus: accepted\ndate: 2026-01-01'));
  runIn(proj, "reconcile.mjs", ["--write", "--only", "indexes=adr"]);
  createThrough(proj, ["adr", "Zulu"]); // today's date — sorts last
  const labels = readFileSync(join(vault, "adr", "README.md"), "utf8")
    .split("\n").filter((l) => l.startsWith("| [")).map((l) => l.slice(3, l.indexOf("]")));
  assert.deepEqual(labels, ["ADR-001", "alpha", "zulu"]);
});

test("creation e2e: an unrecognized index header is rejected before any write; the artifact survives (contract 3)", () => {
  const { proj, vault } = seedCreationFixture();
  writeFileSync(join(vault, "adr", "README.md"), "# ADRs\n\n| Nope | Nah |\n|------|-----|\n\nPROSE.\n");
  const out = runIn(proj, "draft.mjs", ["adr", "Still created"]);
  writeFileSync(out.path, out.content);
  const r = runInRaw(proj, "reconcile.mjs", ["--write", "--only", `indexes=${out.index.folder}`]);
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout.trim(), "", "a named pre-flight rejection emits no stdout JSON");
  assert.match(r.stderr, /adr\/README\.md/);
  assert.ok(existsSync(out.path), "the creation is not rolled back by a failed index step");
  assert.ok(readFileSync(join(vault, "adr", "README.md"), "utf8").includes("PROSE."));
});

test("index header: extra hand-added columns are not the managed table — no silent column loss (contract 6)", () => {
  const { proj, vault } = seedCreationFixture();
  const five = "# ADRs\n\n| File | Title | Status | Date | Notes |\n|------|-------|--------|------|-------|\n" +
    "| [caching](./caching.md) | Caching | accepted | 2026-01-01 | hand-kept context |\n";
  writeFileSync(join(vault, "adr", "README.md"), five);
  writeFileSync(join(vault, "adr", "caching.md"),
    '---\ntype: adr\nid: "caching"\ntitle: "Caching"\nstatus: accepted\ndate: 2026-01-01\n---\n\n# T\n');
  const r = runInRaw(proj, "reconcile.mjs", ["--write", "--only", "indexes=adr"]);
  assert.notEqual(r.status, 0, "a five-column header is not a recognised index table");
  assert.equal(readFileSync(join(vault, "adr", "README.md"), "utf8"), five,
    "the hand-kept fifth column is never rewritten away");
  // doctor sees the same fact, per its own documented intent.
  const findings = runIn(proj, "doctor.mjs", ["--vault", "--json"]);
  assert.ok(findings.some((f) => f.check === "index-header" && f.file === "adr/README.md"),
    JSON.stringify(findings));
});

test("creation e2e: a localized index header reconciles (registry-driven, not an English literal)", () => {
  const { proj, vault } = makeVaultProject();
  writeFileSync(join(proj, ".waypost", "projectstore.json"), JSON.stringify({
    vault_path: vault, layout: "engineering", language: "de", default_author: "Test",
  }));
  mkdirSync(join(vault, "adr"), { recursive: true });
  writeFileSync(join(vault, "adr", "README.md"),
    "# ADRs\n\n| Datei | Titel | Status | Datum |\n|-------|-------|--------|-------|\n\nPROSA.\n");
  const { out, entry } = createThrough(proj, ["adr", "Zwischenspeicher leeren"]);
  assert.equal(entry.written, true, JSON.stringify(entry));
  const idx = readFileSync(out.index.path, "utf8");
  assert.ok(idx.includes("[zwischenspeicher-leeren]"), idx);
  assert.ok(idx.includes("PROSA."), "prose survives in a localized vault too");
});

// ─── link graph (spec: vault-link-graph-derived-view-and-shared-link-resolver) ──

// Its own fixture — seedDerivedFixture's exact board/write counts are pinned
// by six tests above; do not extend it. One artifact of every edge kind:
// two-sided supersedes and spec↔story declarations (must collapse to one
// edge each), a dead link, an ambiguous stem, an out-of-scope link repeated
// twice (dedup), and all three story shapes.
function seedGraphFixture() {
  const { proj, vault } = makeVaultProject();
  const put = (rel, content) => {
    mkdirSync(join(vault, dirname(rel)), { recursive: true });
    writeFileSync(join(vault, rel), content);
  };
  const fm = (extra, body = "") => `---\n${extra}\n---\n\n# T\n${body}`;
  put(join("adr", "old-way.md"),
    fm('type: adr\nid: "old-way"\ntitle: "Old way"\nstatus: superseded\ndate: 2026-01-01\nsuperseded_by: "new-way"'));
  put(join("adr", "new-way.md"),
    fm('type: adr\nid: "new-way"\ntitle: "New way"\nstatus: accepted\ndate: 2026-01-02\nsupersedes: "old-way"',
      "\n[[kanban]] twice: [[kanban]]\n[[missing-target]]\n[[dup]]\n"));
  put(join("adr", "dup.md"), fm('type: adr\nid: "dup-adr"\ntitle: "Dup A"\nstatus: proposed\ndate: 2026-01-03'));
  put(join("specs", "dup.md"), fm('type: spec\nid: "dup-spec"\ntitle: "Dup S"\nstatus: draft\ndate: 2026-01-03'));
  put(join("specs", "covering.md"),
    fm('type: spec\nid: "covering"\ntitle: "Covering"\nstatus: active\ndate: 2026-01-01\nstories: ["PS-X/story-ship-it"]\nadr: ["new-way"]'));
  put(join("specs", "one-sided.md"),
    fm('type: spec\nid: "one-sided"\ntitle: "One sided"\nstatus: draft\ndate: 2026-01-04\nstories: ["PS-X/story-loose"]'));
  put(join("epics", "PS-X", "epic.md"),
    fm('type: epic\nid: "PS-X"\ntitle: "X"\nstatus: in-progress\ncreated: 2026-01-01\ncode_refs: ["scripts/"]'));
  put(join("epics", "PS-X", "stories", "story-ship-it.md"),
    fm('type: story\nid: "story-ship-it"\ntitle: "Ship it"\nstatus: planned\ncreated: 2026-01-01\nspecs: ["covering"]',
      "\n[[new-way]]\n"));
  put(join("epics", "PS-X", "stories", "story-nested", "README.md"),
    fm('type: story\nid: "story-nested"\ntitle: "Nested"\nstatus: planned\ncreated: 2026-01-02'));
  put(join("epics", "PS-X", "story-loose.md"),
    fm('type: story\nid: "story-loose"\ntitle: "Loose | Pipe"\nstatus: planned\ncreated: 2026-01-02'));
  writeFileSync(join(vault, "kanban.md"), "stub board\n");
  return { proj, vault };
}

test("graph.mjs golden: three story shapes are nodes; typed edges normalized, deduplicated, plain-text, deterministic (contracts 2, 4)", () => {
  const { proj } = seedGraphFixture();
  const g1 = runIn(proj, "graph.mjs", []);
  const g2 = runIn(proj, "graph.mjs", []);
  assert.equal(normEq(g1.content), normEq(g2.content), "byte-identical modulo generated_at");
  for (const p of ["epics/PS-X/stories/story-ship-it.md",
                   "epics/PS-X/stories/story-nested/README.md",
                   "epics/PS-X/story-loose.md"]) {
    assert.ok(g1.content.includes(`| ${p} |`), `${p} is a node`);
  }
  const edges = g1.content.split("\n").filter((l) => l.startsWith("|")).map((l) => l.trim());
  assert.deepEqual(edges.filter((l) => l.includes("| spec-covers |")),
    ["| specs/covering.md | spec-covers | epics/PS-X/stories/story-ship-it.md |",
     "| specs/one-sided.md | spec-covers | epics/PS-X/story-loose.md |"],
    "two-sided declaration collapses to ONE edge; a one-sided declaration is still an edge");
  assert.ok(g1.content.includes("| epics/PS-X/story-loose.md | Loose \\| Pipe | story |"),
    "titles escape | inside tables");
  assert.deepEqual(edges.filter((l) => l.includes("| supersedes |")),
    ["| adr/new-way.md | supersedes | adr/old-way.md |"],
    "two-sided supersedes declaration collapses to one edge");
  assert.ok(edges.includes("| specs/covering.md | spec-implements-adr | adr/new-way.md |"));
  assert.ok(edges.includes("| epics/PS-X/epic.md | epic-contains | epics/PS-X/story-loose.md |"),
    "standalone story is contained by its epic");
  assert.ok(edges.includes("| adr/new-way.md | dead | missing-target |"), "dead To = raw target text");
  assert.ok(edges.includes("| adr/new-way.md | ambiguous | dup (matches: adr/dup.md, specs/dup.md) |"),
    "ambiguous lists candidate paths in the row");
  assert.equal(edges.filter((l) => l === "| adr/new-way.md | out-of-scope | kanban.md |").length, 1,
    "duplicate (from, to, kind) triple deduplicated");
  assert.ok(!g1.content.includes("[["), "plain text — never wikilinks (Obsidian backlink pollution)");
  assert.equal(g1.stats.by_kind["spec-covers"], 2);
  assert.ok(g1.stats.nodes >= 8 && g1.stats.edges >= 7);
});

test("graph.mjs shared lookup preserves source scopes and refreshes injected membership", async () => {
  const { vault } = seedGraphFixture();
  const { buildGraph } = await import("../scripts/graph.mjs");
  const { loadLayout } = await import("../scripts/lib.mjs");
  const { walkVaultFiles } = await import("../scripts/doctor.mjs");
  const put = (rel, extra, body = "") => writeFileSync(join(vault, rel), `---\n${extra}\n---\n\n# T\n${body}`);
  put("specs/typed-only.md", 'type: spec\nid: "typed-only"\nadr: ["new-way", "old-way", "new-way", "specs/dup.md", "no-adr"]');
  put("adr/target.md", 'type: adr\nid: "target-adr"');
  put("specs/target.md", 'type: spec\nid: "target-spec"');
  put("adr/source.md", 'type: adr\nid: "source-adr"', '[local](./target.md)\n[asset](../image.png)\n[[../loose.md]]');
  put("specs/source.md", 'type: spec\nid: "source-spec"\nadr: ["../adr/new-way.md"]', '[local](./target.md)');
  put("adr/fresh-source.md", 'type: adr\nid: "fresh-source"', '[[adr/fresh.md]]');
  writeFileSync(join(vault, "loose.md"), "not a node\n");
  writeFileSync(join(vault, "image.png"), "asset");
  const files = walkVaultFiles(vault), layout = loadLayout("engineering");
  const sync = () => files.splice(0, files.length, ...walkVaultFiles(vault));
  const graph = () => buildGraph({ vault_path: vault }, layout, { files });
  const first = graph();
  for (const edge of [
    "| adr/source.md | mdlink | adr/target.md |", "| specs/source.md | mdlink | specs/target.md |",
    "| adr/source.md | out-of-scope | image.png |", "| adr/source.md | out-of-scope | loose.md |",
    "| specs/source.md | spec-implements-adr | adr/new-way.md |",
    "| specs/typed-only.md | out-of-scope | specs/dup.md |", "| specs/typed-only.md | dead | no-adr |",
    "| adr/fresh-source.md | dead | adr/fresh.md |",
  ]) assert.ok(first.content.includes(edge), edge);
  assert.equal(first.content.split("\n").filter(line => line === "| specs/typed-only.md | spec-implements-adr | adr/new-way.md |").length, 1);
  put("adr/fresh.md", 'type: adr\nid: "fresh"'); sync();
  assert.ok(graph().content.includes("| adr/fresh-source.md | wikilink | adr/fresh.md |"));
  renameSync(join(vault, "adr/fresh.md"), join(vault, "adr/renamed.md"));
  put("adr/fresh-source.md", 'type: adr\nid: "fresh-source"', '[[adr/renamed.md]]'); sync();
  assert.ok(graph().content.includes("| adr/fresh-source.md | wikilink | adr/renamed.md |"));
  rmSync(join(vault, "adr/renamed.md")); sync();
  const last = graph();
  assert.ok(last.content.includes("| adr/fresh-source.md | dead | adr/renamed.md |"));
  const walked = buildGraph({ vault_path: vault }, layout);
  assert.equal(normEq(walked.content), normEq(last.content)); assert.deepEqual(walked.stats, last.stats);
});

test("graph.mjs structural relations do not prepare generic lookup inputs", async () => {
  const { vault } = makeVaultProject();
  const { buildGraph } = await import("../scripts/graph.mjs");
  const { loadLayout } = await import("../scripts/lib.mjs");
  const put = (rel, fm) => writeFileSync(join(vault, rel), `---\n${fm}\n---\n`);
  put("epics/PS-X/epic.md", 'type: epic\nid: "PS-X"');
  put("epics/PS-X/stories/story-a.md", 'type: story\nid: "story-a"');
  put("specs/cover.md", 'type: spec\nid: "cover"\nstories: ["PS-X/story-a"]');
  const files = new Proxy([], { get(target, key, receiver) {
    if (key === "map") throw new Error("unused file Set prepared");
    return Reflect.get(target, key, receiver);
  } });
  const g = buildGraph({ vault_path: vault }, loadLayout("engineering"), { files });
  assert.deepEqual(g.stats.by_kind, { "epic-contains": 1, "spec-covers": 1 });
});

test("bin/waypost graph query: generated modern relations remain typed edges", () => {
  const { proj, vault } = seedGraphFixture();
  const graph = runIn(proj, "graph.mjs", []);
  writeFileSync(join(vault, "graph.md"), graph.content);
  const r = runBinRaw(proj, ["graph", "--for", "adr/new-way.md"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^adr\/new-way\.md\n  New way · adr · accepted\n/);
  assert.match(r.stdout, /\nedges \(\d+\):\n/);
  assert.match(r.stdout, /out dead: missing-target/);
  assert.match(r.stdout, /out ambiguous: dup \(matches:/);
  assert.match(r.stdout, /in spec-implements-adr: specs\/covering\.md/);
});

test("bin/waypost graph query: section identity bounds all edge kinds and preserves nodes on LF and CRLF", () => {
  const { proj, vault } = makeVaultProject();
  const target = "adr/center.md";
  const kinds = ["epic-contains", "spec-covers", "spec-implements-adr", "wikilink", "mdlink", "dead", "ambiguous", "out-of-scope", "future-kind", "supersedes"];
  for (const count of [0, 60, 61, 65]) for (const eol of ["\n", "\r\n"]) {
    const edges = Array.from({ length: count }, (_, i) => i % 2
      ? [target, kinds[i % kinds.length], `adr/item-${i}.md`]
      : [`adr/item-${i}.md`, kinds[i % kinds.length], target]);
    writeFileSync(join(vault, "graph.md"), ["## Nodes", "", "| Path | Title | Type | Status |",
      `| ${target} | links | adr | accepted |`, "", "## Edges", "", "| From | Kind | To |",
      ...edges.map(cells => `| ${cells.join(" | ")} |`), ""].join(eol));
    const render = shown => `${target}\n  links · adr · accepted\n` + (count
      ? `\nedges (${count}):\n` + shown.map(([from, kind, to]) => from === target
        ? `  out ${kind}: ${to}\n` : `  in ${kind}: ${from}\n`).join("") +
        (shown.length < count ? `  …and ${count - shown.length} more (--all)\n` : "") : "");
    // Past the bound incoming rows go first, so a hub's backlinks stay visible.
    const bounded = count > 60
      ? [...edges.filter(([from]) => from !== target), ...edges.filter(([from]) => from === target)].slice(0, 60) : edges;
    const r = runBinRaw(proj, ["graph", "--for", ".\\adr\\center.md"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, render(bounded));
    const all = runBinRaw(proj, ["graph", "--for", target, "--all"]);
    assert.equal(all.status, 0, all.stderr);
    assert.equal(all.stdout, render(edges));
  }
  const missing = runBinRaw(proj, ["graph", "--for", "adr/not-here.md"]);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /no node or edge mentions "adr\/not-here\.md"/);
  assert.match(missing.stderr, /Nodes are keyed by vault-relative path/);
  rmSync(join(vault, "graph.md"));
  const absent = runBinRaw(proj, ["graph", "--for", target]);
  assert.notEqual(absent.status, 0);
  assert.match(absent.stderr, /no graph.md yet/);
});

test("bin/waypost graph query: past the bound a backlink from an unlinked node precedes mirrored ones", () => {
  const { proj, vault } = makeVaultProject();
  const target = "epics/E1/epic.md", stories = Array.from({ length: 40 }, (_, i) => `epics/E1/stories/s${i}.md`);
  const rows = [...stories.map(s => [target, "epic-contains", s]), ...stories.map(s => [s, "mdlink", target]),
    ["research/note.md", "wikilink", target]];
  writeFileSync(join(vault, "graph.md"), ["## Nodes", `| ${target} | Epic | epic | in-progress |`, "## Edges",
    ...rows.map(r => `| ${r.join(" | ")} |`), ""].join("\n"));
  const r = runBinRaw(proj, ["graph", "--for", target]);
  assert.equal(r.status, 0, r.stderr);
  const edgeLines = r.stdout.split("\nedges (81):\n")[1].split("\n");
  assert.equal(edgeLines[0], "  in wikilink: research/note.md", "the one real backlink is not lost behind mirrored ones");
  assert.equal(edgeLines[1], "  in mdlink:", "then the mirrored backlinks, grouped");
  assert.ok(r.stdout.endsWith("  …and 21 more (--all)\n"));
});

test("bin/waypost graph query: compact directions round-trip and ambiguous rows keep full fallback", () => {
  const { proj, vault } = makeVaultProject();
  const target = `epics/${"long-path-".repeat(15)}/stories/story-target.md`;
  const other = "adr/Путь with spaces.md";
  const triples = [[target, "future-kind", other], [other, "wikilink", target], [target, "self-kind", target]];
  const fallback = [
    [`| ${target}-suffix | wikilink | adr/other.md |`, `  ${target}-suffix → wikilink → adr/other.md`],
    [`| adr/source.md | ambiguous | dup (matches: ${target}, adr/else.md) |`, `  adr/source.md → ambiguous → dup (matches: ${target}, adr/else.md)`],
    [`| ${target} | future: typed | other |`, `  ${target} → future: typed → other`],
    [`| ${target} | wikilink | a | b |`, `  ${target} → wikilink → a → b`],
    [`| ${target} | wikilink | a \\| b |`, `  ${target} → wikilink → a \\ → b`],
    [`|${target}|wikilink|other|`, `  ${target} → wikilink → other`],
  ];
  for (const eol of ["\n", "\r\n"]) {
    writeFileSync(join(vault, "graph.md"), ["## Nodes", `| ${target} | Target | story | planned |`,
      "## Edges", ...triples.map(t => `| ${t.join(" | ")} |`), ...fallback.map(([row]) => row), ""].join(eol));
    const r = runBinRaw(proj, ["graph", "--for", target]);
    assert.equal(r.status, 0, r.stderr);
    const edgeLines = r.stdout.split("\nedges (9):\n")[1].trimEnd().split("\n");
    assert.deepEqual(edgeLines.slice(0, 3), [`  out future-kind: ${other}`, `  in wikilink: ${other}`, "  self self-kind"]);
    const recovered = edgeLines.slice(0, 3).map(line => {
      if (line.startsWith("  self ")) return [target, line.slice(7), target];
      const [, direction, kind, endpoint] = /^  (out|in) ([^:]+): (.+)$/.exec(line);
      return direction === "out" ? [target, kind, endpoint] : [endpoint, kind, target];
    });
    assert.deepEqual(recovered, triples, "complete directed facts survive compact rendering");
    assert.deepEqual(edgeLines.slice(3), fallback.map(([, expected]) => expected));
    assert.ok(r.stdout.startsWith(`${target}\n  Target · story · planned\n`));
  }
});

test("bin/waypost graph query: adjacent edge labels preserve ordered facts and the row cap", () => {
  const { proj, vault } = makeVaultProject();
  const target = "adr/center.md", kind = "future:type:";
  const decode = output => {
    const triples = []; let group = null;
    for (const line of output.split("\n").slice(4)) {
      if (line.startsWith("  …and ") || !line) continue;
      if (line.startsWith("    ")) {
        assert.ok(group, "endpoint must have a label");
        const endpoint = line.slice(4);
        triples.push(group[0] === "out" ? [target, group[1], endpoint] : [endpoint, group[1], target]);
      } else {
        const header = /^  (in|out) (.+):$/.exec(line);
        if (header) { group = header.slice(1); continue; }
        group = null;
        const single = /^  (in|out) (.+?): (.*)$/.exec(line);
        assert.ok(single, line);
        triples.push(single[1] === "out" ? [target, single[2], single[3]] : [single[3], single[2], target]);
      }
    }
    return triples;
  };
  for (const eol of ["\n", "\r\n"]) for (const direction of ["in", "out"]) for (const count of [4, 5, 60, 61, 65]) {
    const triples = Array.from({ length: count }, (_, i) => {
      const endpoint = ` adr/Путь 🚀:${i % 4} with spaces.md `;
      return direction === "out" ? [target, kind, endpoint] : [endpoint, kind, target];
    });
    writeFileSync(join(vault, "graph.md"), ["## Nodes", `| ${target} | Center | adr | accepted |`, "## Edges",
      ...triples.map(row => `| ${row.join(" | ")} |`), ""].join(eol));
    const result = runBinRaw(proj, ["graph", "--for", target]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(decode(result.stdout), triples.slice(0, 60), "duplicates, raw endpoint spaces and order survive");
    assert.ok(result.stdout.startsWith(`${target}\n  Center · adr · accepted\n\nedges (${count}):\n`));
    const firstEdge = result.stdout.split("\n")[4];
    assert.equal(firstEdge, count < 5 ? `  ${direction} ${kind}: ${triples[0][direction === "out" ? 2 : 0]}` : `  ${direction} ${kind}:`);
    assert.equal(result.stdout.endsWith(`  …and ${count - 60} more (--all)\n`), count > 60);
  }
});

test("bin/waypost graph query: self, fallback, direction and raw kind changes break edge groups", () => {
  const { proj, vault } = makeVaultProject(); const target = "adr/center.md";
  const out = kind => `| ${target} | ${kind} | adr/other.md |`;
  const self = `| ${target} | wikilink | ${target} |`;
  const fallback = `|${target}|wikilink|adr/fallback.md|`;
  const incoming = `| adr/source.md | wikilink | ${target} |`;
  const rows = [...Array(4).fill(out("wikilink")), self, ...Array(4).fill(out("wikilink")), fallback,
    ...Array(4).fill(out("wikilink")), incoming, ...Array(4).fill(out("wikilink")), out("Wikilink"), ...Array(4).fill(out("wikilink"))];
  writeFileSync(join(vault, "graph.md"), ["## Nodes", `| ${target} | Center | adr | accepted |`, "## Edges", ...rows, ""].join("\n"));
  const result = runBinRaw(proj, ["graph", "--for", target]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.split("\n").filter(line => line === "  out wikilink: adr/other.md").length, 20);
  assert.ok(result.stdout.includes("  out Wikilink: adr/other.md\n"));
  assert.ok(result.stdout.includes("  self wikilink\n"));
  assert.ok(result.stdout.includes(`  ${target} → wikilink → adr/fallback.md\n`));
  assert.ok(result.stdout.includes("  in wikilink: adr/source.md\n"));
  assert.ok(!result.stdout.includes("\n    "));
  writeFileSync(join(vault, "graph.md"), ["## Nodes", `| ${target} | Center | adr | accepted |`, "## Edges",
    ...Array(56).fill(self), ...Array(5).fill(out("wikilink")), ""].join("\n"));
  const capped = runBinRaw(proj, ["graph", "--for", target]);
  assert.equal(capped.status, 0, capped.stderr);
  assert.equal(capped.stdout.split("\n").filter(line => line === "  out wikilink: adr/other.md").length, 4);
  assert.ok(!capped.stdout.includes("\n    "), "the fifth matching row outside the cap cannot complete a group");
  assert.ok(capped.stdout.endsWith("  …and 1 more (--all)\n"));
});

test("bin/waypost graph query: exact node metadata inherits the header while mixed fallbacks stay full", () => {
  const { proj, vault } = makeVaultProject();
  const target = `epics/${"long-".repeat(20)}/stories/Путь with spaces.md`;
  const metadata = ["Название 🚀", "future-type", "-"];
  const canonical = `| ${target} | ${metadata.join(" | ")} |`;
  const fallback = [
    [`| ${target}-suffix | Title | story | done |`, `${target}-suffix · Title · story · done`],
    [`| adr/other.md | ${target} | adr | draft |`, `adr/other.md · ${target} · adr · draft`],
    [`|${target}|Title|story|done|`, `${target} · Title · story · done`],
    [`| ${target} | A | story | done | extra |`, `${target} · A · story · done · extra`],
    [`| ${target} | A | story |`, `${target} · A · story`],
    [`| ${target} | A \\| B | story | done |`, `${target} · A \\ · B · story · done`],
    [`| ${target} | A · B | story | done |`, `${target} · A · B · story · done`],
    [`| ${target} | A · | story | done |`, `${target} · A · · story · done`],
    [`| ${target} | · B | story | done |`, `${target} · · B · story · done`],
    [`| ${target} | Title | future·kind | - |`, `${target} · Title · future·kind · -`],
    [`| ${target} | Title | story · | done |`, `${target} · Title · story · · done`],
  ];
  for (const eol of ["\n", "\r\n"]) {
    writeFileSync(join(vault, "graph.md"), ["## Nodes", canonical, canonical,
      ...fallback.map(([row]) => row), "## Other", canonical, "## Edges",
      `| ${target} | self-kind | ${target} |`, ""].join(eol));
    const r = runBinRaw(proj, ["graph", "--for", target]);
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.split("\n");
    assert.equal(lines[0], target);
    assert.deepEqual(lines.slice(1, 3), Array(2).fill(`  ${metadata.join(" · ")}`));
    for (const line of lines.slice(1, 3)) assert.deepEqual([lines[0], ...line.slice(2).split(" · ")], [target, ...metadata]);
    assert.deepEqual(lines.slice(3, 3 + fallback.length), fallback.map(([, text]) => `  ${text}`));
    assert.equal(lines[3 + fallback.length], `  ${target} · ${metadata.join(" · ")}`, "the same row in an unknown section stays full");
    assert.ok(r.stdout.endsWith("\nedges (1):\n  self self-kind\n"));
    writeFileSync(join(vault, "graph.md"), ["## Nodes", "| Path | Title | Type | Status |", ""].join(eol));
    const header = runBinRaw(proj, ["graph", "--for", "Path"]);
    assert.equal(header.status, 0, header.stderr);
    assert.equal(header.stdout, "Path\n  Path · Title · Type · Status\n");
  }
});

test("reconcile graph: bare skips while absent, explicit creates, repairs edits, idempotent; grep contract holds (contract 1 + ACs)", () => {
  const { proj, vault } = seedGraphFixture();
  const bare = runIn(proj, "reconcile.mjs", ["--write"]);
  assert.match(bare.graph.skipped, /does not exist/);
  assert.ok(!existsSync(join(vault, "graph.md")), "bare --write never mints graph.md");
  // The standing signal for a missing/deleted graph (contracts 1 + 6).
  const missing = runIn(proj, "doctor.mjs", ["--vault", "--json"]);
  assert.ok(missing.some((f) => f.check === "graph" && f.level === "info"),
    "missing graph.md is a standing doctor info");

  const w = runIn(proj, "reconcile.mjs", ["--write", "--only", "graph"]);
  assert.ok(w.graph.written, "explicit selection creates it");
  const again = runIn(proj, "reconcile.mjs", ["--write", "--only", "graph"]);
  assert.equal(again.graph.written, false, "idempotent");
  const bare2 = runIn(proj, "reconcile.mjs", ["--write"]);
  assert.ok(!bare2.graph.skipped, "once the file exists, bare invocation includes it");

  // Grep contract: one path returns both directions.
  const story = "epics/PS-X/stories/story-ship-it.md";
  const rows = readFileSync(join(vault, "graph.md"), "utf8").split("\n").filter((l) => l.includes(story));
  assert.ok(rows.some((l) => l.startsWith(`| ${story} | wikilink |`)), "outgoing edge in the neighborhood");
  assert.ok(rows.some((l) => l.trimEnd().endsWith(`| spec-covers | ${story} |`)), "incoming edge in the neighborhood");

  // Hand-edit → doctor staleness issue → reconcile repairs → doctor clean.
  const p = join(vault, "graph.md");
  writeFileSync(p, readFileSync(p, "utf8") + "\nHAND EDIT\n");
  const stale = runIn(proj, "doctor.mjs", ["--vault", "--json"]);
  assert.ok(stale.some((f) => f.check === "graph" && f.level === "issue"), "doctor flags a hand-edited graph");
  const repair = runIn(proj, "reconcile.mjs", ["--write", "--only", "graph"]);
  assert.ok(repair.graph.written, "reconcile repairs an existing graph.md");
  const clean = runIn(proj, "doctor.mjs", ["--vault", "--json"]);
  assert.ok(!clean.some((f) => f.check === "graph"), "no graph findings after repair");
});

test("doctor↔graph parity: dead and ambiguous body links are the same facts in both reports (contract 5)", () => {
  const { proj } = seedGraphFixture();
  const wikilink = runIn(proj, "doctor.mjs", ["--vault", "--json"]).filter((f) => f.check === "wikilink");
  const dead = wikilink.filter((f) => f.level === "issue");
  const ambiguous = wikilink.filter((f) => f.level === "warn");
  assert.equal(dead.length, 1, JSON.stringify(wikilink));
  assert.match(dead[0].message, /missing-target/);
  assert.equal(ambiguous.length, 1, "ambiguous is a NEW warn the basename set could not see");
  assert.match(ambiguous[0].message, /dup.*adr\/dup\.md, specs\/dup\.md/);
  const g = runIn(proj, "graph.mjs", []);
  assert.deepEqual(g.content.split("\n").filter((l) => l.includes("| dead |")).map((l) => l.trim()),
    ["| adr/new-way.md | dead | missing-target |"]);
  assert.equal(g.content.split("\n").filter((l) => l.includes("| ambiguous |")).length, 1);
  // out-of-scope is silent in doctor: the [[kanban]] link produced no finding.
  assert.ok(!wikilink.some((f) => f.message.includes("kanban")), "out-of-scope is not a doctor finding");
});

test("generated_at is a full ISO timestamp on all three derived views (contract 6)", () => {
  const { proj } = seedGraphFixture();
  for (const script of ["kanban.mjs", "codemap.mjs", "graph.mjs"]) {
    const out = runIn(proj, script, []);
    assert.match(out.content, /^generated_at: \d{4}-\d\d-\d\dT\d\d:\d\d/m, script);
  }
});

test("diff-refs: no args => fallback true; --since returns file lists", () => {
  const none = run("diff-refs.mjs", []);
  assert.equal(none.fallback, true);
  const since = run("diff-refs.mjs", ["--since", "2020-01-01T00:00:00Z"]);
  assert.ok(Array.isArray(since.files) && Array.isArray(since.uncommitted));
  assert.ok(!since.uncommitted.some((f) => f.endsWith("/")), "directories expanded to files");
  assert.ok(!since.files.some((f) => f.includes("package-lock")), "ignore globs applied");
});

// ─── P1-2: folder-shape and standalone stories are visible to every
// generator, `_templates` is visible to none (B-1/B-2/B-3) ────────────

// Three "done epic, one non-done child story" epics, one per story shape,
// plus a `_templates` epic that must stay invisible everywhere.
function seedStoryShapesFixture() {
  const { proj, vault } = makeVaultProject();
  const fm = (extra) => `---\n${extra}\n---\n\n# T\n`;
  const put = (rel, content) => {
    mkdirSync(join(vault, dirname(rel)), { recursive: true });
    writeFileSync(join(vault, rel), content);
  };
  put("epics/E1/epic.md", fm('type: epic\nid: "E1"\ntitle: "E1"\nstatus: done\ncreated: 2026-01-01'));
  put("epics/E1/stories/story-folder/README.md",
    fm('type: story\nid: "story-folder"\ntitle: "Folder story"\nstatus: in-progress\ncreated: 2026-01-01\ncode_refs: ["scripts/lib.mjs"]'));
  put("epics/E2/epic.md", fm('type: epic\nid: "E2"\ntitle: "E2"\nstatus: done\ncreated: 2026-01-01'));
  put("epics/E2/stories/story-flat.md",
    fm('type: story\nid: "story-flat"\ntitle: "Flat story"\nstatus: in-progress\ncreated: 2026-01-01\ncode_refs: ["scripts/lib.mjs"]'));
  put("epics/E3/epic.md", fm('type: epic\nid: "E3"\ntitle: "E3"\nstatus: done\ncreated: 2026-01-01'));
  put("epics/E3/story-standalone.md",
    fm('type: story\nid: "story-standalone"\ntitle: "Standalone story"\nstatus: in-progress\ncreated: 2026-01-01\ncode_refs: ["scripts/lib.mjs"]'));
  put("epics/_templates/epic.md", fm('type: epic\ntitle: "TEMPLATE — do not use"\nstatus: planned'));
  return { proj, vault };
}

test("doctor: epic-status sees a non-done child in ALL three story shapes, never _templates (B-1)", () => {
  const { proj } = seedStoryShapesFixture();
  const findings = runIn(proj, "doctor.mjs", ["--vault", "--json"]);
  const epicStatus = findings.filter((f) => f.check === "epic-status");
  assert.deepEqual(epicStatus.map((f) => f.file).sort(),
    ["epics/E1/epic.md", "epics/E2/epic.md", "epics/E3/epic.md"],
    JSON.stringify(epicStatus));
  assert.ok(!JSON.stringify(findings).includes("_templates"), "_templates never surfaces in any finding");
});

test("codemap.mjs: story_rows covers all three shapes; _templates is not counted as an epic (B-2/B-3)", () => {
  const { proj } = seedStoryShapesFixture();
  const out = runIn(proj, "codemap.mjs", []);
  assert.equal(out.stats.epics, 3, "_templates excluded from the epic count");
  assert.equal(out.stats.story_rows, 3, JSON.stringify(out.stats));
  for (const label of ["Folder story", "Flat story", "Standalone story"]) {
    assert.ok(out.content.includes(label), `${label} missing from code-map.md content`);
  }
  assert.ok(!out.content.includes("_templates"));
});

test("kanban.mjs: all three story shapes reach the board; _templates does not (regression)", () => {
  const { proj } = seedStoryShapesFixture();
  const out = runIn(proj, "kanban.mjs", []);
  assert.equal(out.stats.total, 3, JSON.stringify(out.stats));
  assert.ok(!out.content.includes("_templates"));
});

// ─── P1-4: a `|` in a title round-trips through reconcile/draft without
// tripping doctor's index check (B-5) ───────────────────────────────────

test("index title containing '|' round-trips without a false doctor index finding (B-5)", () => {
  const { proj, vault } = seedCreationFixture();
  const { out, entry } = createThrough(proj, ["adr", "Fix A|B toggle"]);
  assert.equal(entry.written, true, JSON.stringify(entry));
  const idx = readFileSync(join(vault, "adr", "README.md"), "utf8");
  assert.ok(idx.includes("Fix A\\|B toggle"), "the row escapes the pipe");
  const findings = runIn(proj, "doctor.mjs", ["--vault", "--json"]);
  const idxFindings = findings.filter((f) => f.check === "index");
  assert.deepEqual(idxFindings, [], JSON.stringify(idxFindings));
});

// ─── bin/waypost: vault containment, atomic writes, and the rest of the CLI
// fixes in the plan's Проход 1 (P1-5 .. P1-12). bin/waypost had no drive at all
// before this pass — every test below is a first, not a regression guard for
// something checked elsewhere. ──────────────────────────────────────────

test("bin/waypost story --write refuses to write outside the vault, file left untouched (P1-5, A-1)", () => {
  const { proj } = makeVaultProject();
  const outside = join(proj, "outside.md"); // inside the project, but not under vault/
  const original = '---\ntype: story\nstatus: planned\n---\n\n# Notes\nHand-written text, not a vault artifact.\n';
  writeFileSync(outside, original, "utf8");
  const r = runBinRaw(proj, ["story", "plan", outside, "--write"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /refusing to write outside the vault/);
  assert.equal(readFileSync(outside, "utf8"), original, "the file outside the vault is untouched");
});

// Simulates the race between story-section.mjs's read and bin/waypost's own
// pre-write re-read without timing two real processes against each other: a
// copy of the entry, bin/waypost and bin/waypost.mjs (real files — ROOT comes
// from import.meta.url, which follows a symlink to the real repo and would
// defeat the substitution) plus
// a story-section.mjs that delegates to the REAL script and then, using the
// answer it got back, overwrites the story file with different bytes before
// returning — landing bin/waypost in exactly the position "someone else wrote
// this file after I read it" describes.
function makeRaceRepo(raceContent, binSource = join(REPO, "bin")) {
  const tmp = mkdtempSync(join(tmpdir(), "ps-race-"));
  mkdirSync(join(tmp, "bin"));
  mkdirSync(join(tmp, "scripts"));
  // Real files, not symlinks: ESM resolves a symlink to its real path, and the
  // entry must compute ROOT from tmp so the story-section substitution applies.
  for (const f of ["waypost", "waypost.mjs"]) {
    writeFileSync(join(tmp, "bin", f), readFileSync(join(binSource, f), "utf8"), "utf8");
  }
  if (existsSync(join(binSource, "cli"))) {
    cpSync(join(binSource, "cli"), join(tmp, "bin", "cli"), { recursive: true, dereference: true });
  }
  for (const f of readdirSync(join(REPO, "scripts"))) {
    if (f === "story-section.mjs") continue;
    symlinkSync(join(REPO, "scripts", f), join(tmp, "scripts", f));
  }
  for (const d of ["scaffold", "templates"]) symlinkSync(join(REPO, d), join(tmp, d));
  const realStorySection = JSON.stringify(join(REPO, "scripts", "story-section.mjs"));
  writeFileSync(join(tmp, "scripts", "story-section.mjs"), [
    'import { spawnSync } from "node:child_process";',
    'import { writeFileSync } from "node:fs";',
    `const r = spawnSync(process.execPath, [${realStorySection}, ...process.argv.slice(2)], { encoding: "utf8" });`,
    'if (r.status !== 0) { process.stderr.write(r.stderr || ""); process.exit(r.status ?? 1); }',
    "// The concurrent edit: lands between the real script's read (just above) and bin/waypost's own pre-write re-read.",
    `writeFileSync(process.argv[3], ${JSON.stringify(raceContent)}, "utf8");`,
    "process.stdout.write(r.stdout);",
  ].join("\n"), "utf8");
  return tmp;
}

// Exercise the real dispatcher on independent copies, with all writable state
// kept in the fixture. Corrupt lazy imports, never the eagerly imported core.
function lazyDispatchFixture() {
  const root = makeRaceRepo("unused");
  const scratch = mkdtempSync(join(tmpdir(), "waypost-lazy-state-"));
  const env = { ...ambientEnv(), HOME: scratch, USERPROFILE: scratch,
    XDG_STATE_HOME: scratch, XDG_CONFIG_HOME: scratch, XDG_CACHE_HOME: scratch,
    LOCALAPPDATA: scratch, APPDATA: scratch, WAYPOST_PROJECT_DIR: scratch,
    WAYPOST_HOME: root, WAYPOST_NO_BEAT: "1", WAYPOST_NO_STATE_MIGRATION: "1" };
  return { root, scratch, invoke: (...args) => spawnSync(process.execPath,
    [join(root, "bin", "waypost"), ...args],
    { encoding: "utf8", cwd: scratch, env, timeout: 15000 }) };
}

test("CLI lazy dispatch names the requested module on direct syntax failure", () => {
  const { root, invoke } = lazyDispatchFixture();
  writeFileSync(join(root, "bin", "cli", "help.mjs"), "export const broken = ;\n");
  const result = invoke("help");
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /requested \.\/cli\/help\.mjs:/);
});

test("CLI lazy dispatch keeps requested-module identity for a broken dependency", () => {
  const { root, invoke } = lazyDispatchFixture();
  const dependency = join(root, "bin", "cli", "lazy-broken.mjs");
  writeFileSync(join(root, "bin", "cli", "help.mjs"),
    'import "./lazy-broken.mjs"; export function help() {}\n');
  writeFileSync(dependency, "export const broken = ;\n");
  const result = invoke("help");
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /requested \.\/cli\/help\.mjs:/);
  assert.doesNotMatch(result.stderr, /requested \.\/cli\/lazy-broken\.mjs/);
  const syntax = spawnSync(process.execPath, ["--check", dependency],
    { encoding: "utf8", env: ambientEnv(), timeout: 15000 });
  assert.equal(syntax.status, 1, syntax.stderr);
  assert.match(syntax.stderr, /lazy-broken\.mjs/);
});

test("CLI early MCP configuration route reports its requested lazy module", () => {
  const { root, invoke } = lazyDispatchFixture();
  writeFileSync(join(root, "bin", "cli", "mcp-config.mjs"), "export const broken = ;\n");
  const result = invoke("team-mcp-config");
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /requested \.\/cli\/mcp-config\.mjs:/);
});

test("CLI early internal deletion names its lazy module on syntax failure", () => {
  const { root, scratch, invoke } = lazyDispatchFixture();
  writeFileSync(join(root, "bin", "cli", "deleter.mjs"), "export const broken = ;\n");
  const result = invoke("__waypost-delete");
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /requested \.\/cli\/deleter\.mjs:/);
  assert.deepEqual(readdirSync(scratch), [], "failed early import creates no session or machine state");
});

test("CLI early internal deletion awaits an unbound handler before session startup", () => {
  const { root, scratch, invoke } = lazyDispatchFixture();
  // Replace only the copied early handler; no real removal is called.
  writeFileSync(join(root, "bin", "cli", "deleter.mjs"), [
    'export async function handleInternalDelete(args) {',
    '  if (this !== undefined) throw new Error("bound receiver");',
    '  for (const key of ["WAYPOST_HARNESS", "WAYPOST_SESSION_ID", "WAYPOST_PROC"]) {',
    '    if (process.env[key] !== undefined) throw new Error("session startup ran");',
    '  }',
    '  await new Promise(resolve => setTimeout(resolve, 5));',
    '  throw new Error("EARLY_DELETE_SENTINEL:" + JSON.stringify(args));',
    '}',
  ].join("\n"));
  const result = invoke("__waypost-delete", "fixture", "--project", "sentinel");
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr.trim(), 'waypost: EARLY_DELETE_SENTINEL:["fixture","--project","sentinel"]');
  assert.deepEqual(readdirSync(scratch), [], "early deletion creates no session or machine state");
});

test("CLI lazy dispatch preserves handler errors without an import label", () => {
  const { root, invoke } = lazyDispatchFixture();
  writeFileSync(join(root, "bin", "cli", "help.mjs"),
    'export function help() { throw new Error("HANDLER_SENTINEL"); }\n');
  const result = invoke("help");
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stderr.trim(), "waypost: HANDLER_SENTINEL");
  assert.doesNotMatch(result.stderr, /requested /);
});

test("CLI lazy dispatch calls handlers without a module receiver", () => {
  const { root, invoke } = lazyDispatchFixture();
  writeFileSync(join(root, "bin", "cli", "help.mjs"),
    'export function help() { if (this !== undefined) throw new Error("bound receiver"); console.log("UNBOUND_OK"); }\n');
  const result = invoke("help");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), "UNBOUND_OK");
});

test("CLI lazy story dispatch awaits handler rejection and preserves arguments", () => {
  const { root, invoke } = lazyDispatchFixture();
  writeFileSync(join(root, "bin", "cli", "artifacts.mjs"), [
    'export async function handleStory(args) {',
    '  if (this !== undefined) throw new Error("bound receiver");',
    '  await new Promise(resolve => setTimeout(resolve, 5));',
    '  throw new Error("ASYNC_SENTINEL:" + JSON.stringify(args));',
    '}',
  ].join("\n"));
  const result = invoke("story", "fixture", "--write");
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stderr.trim(), 'waypost: ASYNC_SENTINEL:["fixture","--write"]');
  assert.doesNotMatch(result.stderr, /requested /);
});

test("CLI module race fixture copies real nested modules and isolates dependency faults", () => {
  const source = mkdtempSync(join(tmpdir(), "ps-race-source-"));
  mkdirSync(join(source, "cli/nested"), { recursive: true });
  writeFileSync(join(source, "waypost"), 'await import("./waypost.mjs");');
  writeFileSync(join(source, "waypost.mjs"), 'export const entry=true;');
  writeFileSync(join(source, "cli/command.mjs"), 'export {location} from "./nested/location.mjs";');
  writeFileSync(join(source, "cli/nested/location.mjs"), 'export const location=import.meta.url;');
  const copy = makeRaceRepo("unused", source);
  for (const path of ["waypost", "waypost.mjs", "cli/command.mjs", "cli/nested/location.mjs"]) {
    assert.equal(lstatSync(join(copy, "bin", path)).isSymbolicLink(), false);
    assert.deepEqual(readFileSync(join(copy, "bin", path)), readFileSync(join(source, path)));
  }
  const command = pathToFileURL(join(copy, "bin/cli/command.mjs")).href;
  const load = () => spawnSync(process.execPath, ["--input-type=module", "-e",
    `const {location}=await import(${JSON.stringify(command)}); console.log(location);`], {
    encoding: "utf8", cwd: copy, env: ENV, timeout: 15000,
  });
  const loaded = load();
  assert.equal(loaded.status, 0, loaded.stderr);
  assert.equal(loaded.stdout.trim(), pathToFileURL(realpathSync(join(copy, "bin/cli/nested/location.mjs"))).href);
  const original = readFileSync(join(source, "cli/nested/location.mjs"));
  writeFileSync(join(copy, "bin/cli/nested/location.mjs"), 'export const location=;');
  const broken = load();
  assert.notEqual(broken.status, 0);
  assert.match(broken.stderr, /SyntaxError/);
  assert.deepEqual(readFileSync(join(source, "cli/nested/location.mjs")), original);
});

test("bin/waypost story --write refuses a stale sha256 — a concurrent edit is not silently discarded (P1-6, A-2/A-3)", () => {
  const { proj, vault } = makeVaultProject();
  const storyPath = join(vault, "epics", "PS-X", "stories", "story-race.md");
  const original = '---\ntype: story\nid: "story-race"\nstatus: planned\n---\n\n# Race\n';
  writeFileSync(storyPath, original, "utf8");
  const raceContent = '---\ntype: story\nid: "story-race"\nstatus: planned\nconcurrent: "yes"\n---\n\n# Race\n';
  const raceRepo = makeRaceRepo(raceContent);
  const r = spawnSync(process.execPath, [join(raceRepo, "bin", "waypost"), "story", "plan", storyPath, "--write"], {
    encoding: "utf8", env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_NO_BEAT: "1" }, timeout: 15000,
  });
  assert.notEqual(r.status, 0, r.stdout);
  assert.match(r.stderr, /changed since it was read/);
  assert.equal(readFileSync(storyPath, "utf8"), raceContent,
    "the concurrent write survives — bin/waypost must not overwrite it with content computed from stale bytes");
});

test("bin/waypost: a broken .waypost/projectstore.json fails loudly instead of letting setup rebind over it (P1-7, G-5)", () => {
  const proj = mkdtempSync(join(tmpdir(), "ps-badcfg-"));
  mkdirSync(join(proj, ".waypost"), { recursive: true });
  const cfgPath = join(proj, ".waypost", "projectstore.json");
  const broken = '{ "vault_path": "/some/vault", "layout": "engineering", }'; // trailing comma
  writeFileSync(cfgPath, broken, "utf8");
  const r = runBinRaw(proj, ["setup", "--dry-run"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /config exists but is unreadable/);
  assert.equal(readFileSync(cfgPath, "utf8"), broken, "broken config left untouched, not silently rebound");
});

test("readConfig (lib.mjs): a script sees an unparseable config as a loud failure, not \"unbound\" (P1-7, G-5)", () => {
  const proj = mkdtempSync(join(tmpdir(), "ps-badcfg2-"));
  mkdirSync(join(proj, ".waypost"), { recursive: true });
  writeFileSync(join(proj, ".waypost", "projectstore.json"), "{ not json", "utf8");
  const r = spawnSync(process.execPath, [join(REPO, "scripts", "kanban.mjs")], {
    encoding: "utf8", env: { ...ENV, WAYPOST_PROJECT_DIR: proj }, cwd: REPO, timeout: 15000,
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /unreadable/);
  assert.doesNotMatch(r.stderr, /No projectstore config/, "must not read as simply unbound");
});

test("doctor: a broken <vault>/.projectstore.json is its own issue-level finding (P1-7, G-6)", () => {
  const { proj, vault } = makeVaultProject();
  writeFileSync(join(vault, ".projectstore.json"), '{ "spec_policy": "required", }', "utf8"); // trailing comma
  const r = spawnSync(process.execPath, [join(REPO, "scripts", "doctor.mjs"), "--vault", "--json"], {
    encoding: "utf8", env: { ...ENV, WAYPOST_PROJECT_DIR: proj }, cwd: REPO, timeout: 15000,
  });
  const findings = JSON.parse(r.stdout);
  const policy = findings.find((f) => f.check === "vault-policy" && f.level === "issue");
  assert.ok(policy, JSON.stringify(findings));
  assert.match(r.stderr, /vault policy unreadable/);
});

test("waypost next: a warn message truncates on a sentence boundary, not the first literal dot (P1-8, G-7)", () => {
  const proj = mkdtempSync(join(tmpdir(), "ps-next-"));
  spawnSync("git", ["init", "-q"], { cwd: proj });
  const vault = join(proj, "vault");
  mkdirSync(join(vault, "epics"), { recursive: true });
  mkdirSync(join(proj, ".waypost"), { recursive: true });
  writeFileSync(join(proj, ".waypost", "projectstore.json"),
    JSON.stringify({ vault_path: vault, layout: "engineering", language: "en" }), "utf8");
  const r = runBinRaw(proj, ["next"]);
  assert.equal(r.status, 0, r.stderr);
  // checkGitignore's message: "Machine-specific files not gitignored: .waypost/projectstore.json, ...".
  // Its first literal "." sits inside ".waypost/projectstore.json" — cutting there
  // used to leave a dangling "not gitignored: " with nothing after the colon.
  assert.ok(r.stdout.includes("Machine-specific files not gitignored: .waypost/projectstore.json"),
    `expected the full clause in:\n${r.stdout}`);
});

test("doctor: empty vault group is compact only in ordinary text", () => {
  const { proj, vault } = makeVaultProject();
  rmSync(join(vault, "epics", "PS-X"), { recursive: true, force: true });
  for (const folder of ["research", "concepts", "meetings", "ops", "diagrams"]) mkdirSync(join(vault, folder));
  writeFileSync(join(vault, ".projectstore.json"), JSON.stringify({ spec_policy: "optional", self_install: "off" }));
  for (const args of [["graph", "--write"], ["codemap", "--write"], ["reconcile", "--write"]]) runBin(proj, args);
  const json = runBin(proj, ["doctor", "--vault", "--json"]);
  assert.deepEqual(JSON.parse(json.stdout), []);
  const compact = runBin(proj, ["doctor", "--vault"]);
  assert.match(compact.stdout, /\n  ✓ vault: clean\n/);
  assert.doesNotMatch(compact.stdout, /## vault/);
  assert.match(compact.stdout, /\nSummary: 0 issues, 0 warnings\.\n$/);
  for (const flag of ["--full", "--fix"]) {
    const full = runBin(proj, ["doctor", "--vault", flag]);
    assert.match(full.stdout, /## vault \(0 issue\(s\), 0 warning\(s\)\)\n  ✓ clean\n/);
    assert.doesNotMatch(full.stdout, /✓ vault: clean/);
    assert.ok(full.stdout.includes("Summary: 0 issue(s), 0 warning(s). Vault and wiring look healthy."));
  }
  assert.equal(runBin(proj, ["doctor", "--vault", "--fix", "--json"]).stdout, json.stdout);
  assert.equal(runBin(proj, ["doctor", "--vault", "--json"]).stdout, json.stdout);
});

test("doctor: info-only group retains checks with compact severity totals and no execution", () => {
  const { proj, vault } = makeVaultProject();
  rmSync(join(vault, "epics", "PS-X"), { recursive: true, force: true });
  for (const folder of ["research", "concepts", "meetings", "ops", "diagrams"]) mkdirSync(join(vault, folder));
  writeFileSync(join(vault, ".projectstore.json"), JSON.stringify({ spec_policy: "optional", self_install: "off" }));
  const marker = join(proj, "must-not-execute");
  const check = `node -e ${JSON.stringify(`require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'bad')`)}`;
  writeFileSync(join(vault, "adr", "notes.md"), `---\ntype: adr\nid: notes\ntitle: Notes\nstatus: accepted\ndate: 2026-11-01\nguards: ${JSON.stringify([{ check, why: "first reason" }, { check, why: "second reason" }])}\n---\n`);
  for (const args of [["graph", "--write"], ["codemap", "--write"], ["reconcile", "--write"]]) runBin(proj, args);
  const json = runBin(proj, ["doctor", "--vault", "--json"]);
  const findings = JSON.parse(json.stdout);
  assert.equal(findings.length, 2);
  assert.ok(findings.every(f => f.level === "info"));
  const compact = runBin(proj, ["doctor", "--vault"]);
  assert.match(compact.stdout, /## vault \(no issues or warnings\)\n/);
  assert.ok(compact.stdout.includes("2 declarative checks (not executed)"));
  for (const flag of ["--full", "--fix"]) {
    const full = runBin(proj, ["doctor", "--vault", flag]);
    assert.match(full.stdout, /## vault \(0 issue\(s\), 0 warning\(s\)\)/);
    assert.ok(full.stdout.includes(check));
  }
  assert.equal(runBin(proj, ["doctor", "--vault", "--json"]).stdout, json.stdout);
  runBin(proj, ["doctor", "--startup"]);
  assert.ok(!existsSync(marker));
});

test("doctor: text-mode exit reflects an issue finding; --json stays a reporting tool (P1-9, G-10)", () => {
  const proj = mkdtempSync(join(tmpdir(), "ps-doctorexit-"));
  // No .waypost/projectstore.json at all => checkConfig is an issue-level finding.
  const rText = spawnSync(process.execPath, [join(REPO, "scripts", "doctor.mjs")], {
    encoding: "utf8", env: { ...ENV, WAYPOST_PROJECT_DIR: proj }, cwd: REPO, timeout: 15000,
  });
  assert.notEqual(rText.status, 0, "text mode must fail on an issue-level finding");
  const rJson = spawnSync(process.execPath, [join(REPO, "scripts", "doctor.mjs"), "--json"], {
    encoding: "utf8", env: { ...ENV, WAYPOST_PROJECT_DIR: proj }, cwd: REPO, timeout: 15000,
  });
  assert.equal(rJson.status, 0, "json mode (a reporting tool) always exits 0");
});

test("doctor: exact file prefixes avoid duplicate suffixes without changing findings or exit policy", () => {
  const { proj, vault } = makeVaultProject();
  const marker = join(proj, "guard-must-not-run");
  writeFileSync(join(proj, "danger.mjs"), "unsafe\n");
  const check = `node -e ${JSON.stringify(`require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'bad')`)}`;
  for (const [name, status, guards] of [
    ["accepted", "accepted", [{ check, why: "declarative only" }, { forbid: "unsafe", in: "danger.mjs", why: "reject unsafe" }]],
    ["proposed", "proposed", [{ forbid: "unsafe", in: "danger.mjs", why: "preview unsafe" }]],
    ["malformed", "accepted", [{ check: "never", why: "" }]],
  ]) writeFileSync(join(vault, "adr", `${name}.md`),
    `---\ntype: adr\nid: ${name}\ntitle: ${name}\nstatus: ${status}\ndate: 2026-10-23\nguards: ${JSON.stringify(guards)}\n---\n`);
  const before = runBinRaw(proj, ["doctor", "--vault", "--json"]);
  assert.equal(before.status, 0, before.stderr);
  const findings = JSON.parse(before.stdout);
  const guards = findings.filter(f => f.check === "adr-guard");
  assert.equal(guards.length, 4);
  const human = runBinRaw(proj, ["doctor", "--vault"]);
  assert.equal(human.status, 1, "issue findings still fail in text mode");
  const lines = human.stdout.split("\n");
  for (const f of guards) {
    const icon = f.level === "issue" ? "✖" : f.level === "warn" ? "⚠" : "ℹ";
    const prefix = f.file === "adr/accepted.md";
    const expected = `  ${icon} [adr-guard] ${f.message}${prefix ? "" : `  — ${f.file}`}`;
    assert.ok(lines.includes(expected), `complete finding retained: ${expected}`);
    if (prefix) assert.ok(!lines.includes(`${expected}  — ${f.file}`));
  }
  assert.ok(guards.some(f => f.level === "issue" && f.message.startsWith("adr/accepted.md: ")));
  assert.ok(guards.some(f => f.message.startsWith("would fail: ")));
  assert.ok(guards.some(f => f.message.startsWith("adr/malformed.md guard 1: ")));
  const after = runBinRaw(proj, ["doctor", "--vault", "--json"]);
  assert.equal(after.status, 0, after.stderr);
  assert.deepEqual(JSON.parse(after.stdout), findings, "text reporting preserves complete JSON findings");
  assert.ok(!existsSync(marker), "declarative check commands are never executed");
});

test("doctor: shared ADR check guidance preserves JSON, failing exit and declarative non-execution", () => {
  const { proj, vault } = makeVaultProject();
  const marker = join(proj, "shared-check-must-not-run");
  writeFileSync(join(proj, "danger.mjs"), "unsafe\n");
  const check = `node -e ${JSON.stringify(`require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'bad')`)}`;
  const guards = [{ check, why: "first reason" }, { check, why: "second reason" },
    { forbid: "unsafe", in: "danger.mjs", why: "reject unsafe" }];
  writeFileSync(join(vault, "adr", "multi.md"),
    `---\ntype: adr\nid: multi\ntitle: Multi\nstatus: accepted\ndate: 2026-10-23\nguards: ${JSON.stringify(guards)}\n---\n`);
  const before = runBinRaw(proj, ["doctor", "--vault", "--json"]);
  assert.equal(before.status, 0, before.stderr);
  const findings = JSON.parse(before.stdout);
  const checks = findings.filter(f => f.check === "adr-guard" && f.level === "info");
  assert.equal(checks.length, 2);
  for (const f of checks) assert.ok(f.message.endsWith(" — it runs in the project's own test suite; doctor never executes it."));
  const compact = runBinRaw(proj, ["doctor", "--vault"]);
  assert.equal(compact.status, 1);
  assert.ok(compact.stdout.includes("2 declarative checks (not executed). Repeat this command with `--full`"));
  assert.ok(!compact.stdout.includes("first reason"));
  assert.ok(!compact.stdout.includes("second reason"));
  const issueFinding = findings.find(f => f.check === "adr-guard" && f.level === "issue");
  assert.ok(compact.stdout.includes(`  ✖ [adr-guard] ${issueFinding.message}`));
  const human = runBinRaw(proj, ["doctor", "--vault", "--full"]);
  assert.equal(human.status, 1, "the unsafe finding still fails text mode");
  const lines = human.stdout.split("\n");
  for (const why of ["first reason", "second reason"]) {
    assert.ok(lines.includes(`  ℹ [adr-guard] adr/multi.md: check \`${check}\` encodes this decision (${why})`));
  }
  assert.equal(lines.filter(l => l === "  ADR check commands run in the project's test suite; doctor never executes them.").length, 1);
  const issue = findings.find(f => f.check === "adr-guard" && f.level === "issue");
  assert.ok(lines.includes(`  ✖ [adr-guard] ${issue.message}`));
  const after = runBinRaw(proj, ["doctor", "--vault", "--json"]);
  assert.equal(after.status, 0, after.stderr);
  assert.deepEqual(JSON.parse(after.stdout), findings);
  for (const flags of [["--full", "--json"], ["--fix", "--json"]]) {
    const machine = runBinRaw(proj, ["doctor", "--vault", ...flags]);
    assert.equal(machine.status, 0, machine.stderr);
    assert.deepEqual(JSON.parse(machine.stdout), findings);
  }
  const startup = runBinRaw(proj, ["doctor", "--startup"]);
  const fullStartup = runBinRaw(proj, ["doctor", "--startup", "--full"]);
  assert.equal(startup.status, fullStartup.status);
  assert.deepEqual(JSON.parse(startup.stdout), JSON.parse(fullStartup.stdout));
  const repair = runBinRaw(proj, ["doctor", "--vault", "--fix"]);
  assert.equal(repair.status, 0, repair.stderr);
  for (const why of ["first reason", "second reason"]) assert.ok(repair.stdout.includes(why));
  assert.ok(repair.stdout.includes("## repairs"));
  assert.ok(!existsSync(marker), "default/full/JSON/startup/repair never execute declarative commands");
});

test("waypost setup: the repair step prints doctor's own report instead of swallowing it (P1-9, G-10)", () => {
  const proj = mkdtempSync(join(tmpdir(), "ps-setup-"));
  spawnSync("git", ["init", "-q"], { cwd: proj });
  // WP-17: `setup` now runs real discovery (a step through the same `step()`
  // as everything else here), so PATH must be hermetic like the dedicated
  // WP-17 tests below — only a symlink to the real `git` this step's own
  // plumbing needs, nothing else on the machine running this suite is ever
  // probed or asked.
  const bin = mkdtempSync(join(tmpdir(), "ps-setup-bin-"));
  const gitPath = spawnSync("which", ["git"], { encoding: "utf8" }).stdout.trim();
  symlinkSync(gitPath, join(bin, "git"));
  const home = mkdtempSync(join(tmpdir(), "ps-setup-home-"));
  const env = {
    ...ENV, ...BUSY_MACHINE, WAYPOST_PROJECT_DIR: proj, WAYPOST_NO_BEAT: "1",
    PATH: bin, HOME: home, USERPROFILE: home, XDG_STATE_HOME: home, LOCALAPPDATA: home,
  };
  const r = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "setup", "--vault", join(proj, "vault")],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /audit skipped: cpu/);
  assert.match(r.stdout, /## repairs/, "doctor --fix's own report must be visible, not discarded");
  assert.match(r.stdout, /discover tools and ecosystems/);
});

test("draft --lang overrides the bound vault's language for one call (P1-10, A-5)", () => {
  const { proj } = makeVaultProject(); // language: "en"
  const out = runIn(proj, "draft.mjs", ["adr", "Lang Test", "--lang", "ru"]);
  assert.match(out.content, /## Контекст/, "ru template rendered, not the bound en default");
});

test("draft --lang rejects an unknown language before touching the vault (P1-10, A-5)", () => {
  const { proj } = makeVaultProject();
  const r = runInRaw(proj, "draft.mjs", ["adr", "Lang Test", "--lang", "xx"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /unknown language/);
});

test("bin/waypost draft --lang forwards to draft.mjs (P1-10, A-5)", () => {
  const { proj } = makeVaultProject();
  const r = runBinRaw(proj, ["draft", "adr", "Lang Test", "--lang", "ru", "--json"]);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.match(out.content, /## Контекст/);
});

test("draft --write names only the views it actually wrote, not a fixed four (E-2)", () => {
  const { proj } = makeVaultProject();
  const r = runBinRaw(proj, ["draft", "adr", "Fresh Decision", "--write"]);
  assert.equal(r.status, 0, r.stderr);
  // A fresh vault with no code_refs skips code-map and (first-run) graph by design.
  assert.match(r.stdout, /derived views reconciled \(/, "it still reports success");
  assert.doesNotMatch(r.stdout, /graph/, "must not claim graph was written when it was skipped (doctor says 'No graph.md yet' next)");
  assert.ok(!existsSync(join(proj, "vault", "graph.md")), "…and indeed graph.md was not created");
});

test("derived JSON previews preserve generator data without writing and ordinary views still write", () => {
  const { proj, vault } = seedDerivedFixture();
  const names = { kanban: "kanban.md", graph: "graph.md", codemap: "code-map.md" };
  for (const [command, name] of Object.entries(names)) {
    const target = join(vault, name);
    assert.ok(!existsSync(target));
    const expected = runIn(proj, `${command}.mjs`, []);
    const result = runBin(proj, [command, "--json"]);
    const report = JSON.parse(result.stdout);
    assert.equal(report.path, expected.path);
    assert.equal(report.path, target);
    assert.equal(normEq(report.content), normEq(expected.content));
    assert.deepEqual(report.stats, expected.stats);
    assert.equal(result.stderr, "");
    assert.ok(!existsSync(target), "JSON previews never create the derived target");
  }
  for (const [command, name] of Object.entries(names)) {
    const result = runBin(proj, [command]);
    assert.equal(result.stdout, `written ${join(vault, name)}\n`);
    assert.ok(existsSync(join(vault, name)), "ordinary view commands still write");
  }
  const query = runBin(proj, ["graph", "--for", "adr/caching.md", "--json"]);
  assert.ok(query.stdout.startsWith("adr/caching.md\n"), "graph query takes precedence over generator JSON preview");
  assert.ok(!query.stdout.startsWith("{"));
});

test("`waypost reconcile` counts unchanged targets and keeps pending changes, skips and JSON (E-5)", () => {
  const { proj, vault } = seedDerivedFixture();
  const settled = runIn(proj, "reconcile.mjs", ["--write"]);
  assert.equal(settled.summary.failed, 0);
  const machine = runIn(proj, "reconcile.mjs", ["--write"]);
  const targets = out => [out.kanban, out.codemap, out.graph, ...out.indexes];
  const unchanged = targets(machine).filter(t => t.changed === false && !t.written && !t.skipped && !t.error).length;
  assert.ok(unchanged > 2);
  const human = runBin(proj, ["reconcile", "--write"]);
  assert.match(human.stdout, /^reconciled\n/);
  assert.ok(human.stdout.includes(`  ${unchanged} unchanged (details: --json)\n`));
  assert.ok(human.stdout.includes(`  graph: ${machine.graph.skipped}\n`), "skips stay explicit and do not count as unchanged");
  assert.ok(!human.stdout.includes(join(vault, "adr", "README.md")), "unchanged index paths stay behind --json");
  assert.ok(human.stdout.length < 350, `settled fixture output is ${human.stdout.length} chars`);
  const json = runBin(proj, ["reconcile", "--write", "--json"]);
  assert.deepEqual(JSON.parse(json.stdout), machine, "the CLI preserves complete generator JSON");

  const board = join(vault, "kanban.md");
  writeFileSync(board, "broken board\n");
  const before = targets(machine).filter(t => t.path && existsSync(t.path)).map(t => [t.path, readFileSync(t.path)]);
  const preview = runBin(proj, ["reconcile"]);
  assert.match(preview.stdout, /^dry run \(nothing written; add --write\)\n/);
  assert.ok(preview.stdout.includes(`  kanban: would change ${board}\n`), "pending changes are not called unchanged");
  assert.ok(preview.stdout.includes(`  ${unchanged - 1} unchanged (details: --json)\n`));
  for (const [path, bytes] of before) assert.deepEqual(readFileSync(path), bytes, "preview never writes derived targets");
  const pending = JSON.parse(runBin(proj, ["reconcile", "--json"]).stdout);
  assert.equal(pending.kanban.changed, true);
  assert.ok(pending.kanban.content.includes("Ship it"));
  const applied = runBin(proj, ["reconcile", "--write"]);
  assert.ok(applied.stdout.includes(`  kanban: written ${board}\n`));
  assert.ok(applied.stdout.includes(`  ${unchanged - 1} unchanged (details: --json)\n`));
  assert.equal(normEq(readFileSync(board, "utf8")), normEq(pending.kanban.content));
});

test("reconcile prose shows a changed index path once while preserving preview, write and JSON", () => {
  const { proj, vault } = seedDerivedFixture();
  const index = join(vault, "adr", "README.md");
  const stale = readFileSync(index, "utf8");
  const preview = runBin(proj, ["reconcile", "--only", "indexes=adr"]);
  assert.ok(preview.stdout.includes(`  ${index}: would change\n`));
  assert.ok(!preview.stdout.includes(`would change ${index}`));
  assert.equal(readFileSync(index, "utf8"), stale, "preview never writes");
  const raw = JSON.parse(runBin(proj, ["reconcile", "--only", "indexes=adr", "--json"]).stdout);
  const target = raw.indexes.find(t => t.path === index);
  assert.equal(target.changed, true);
  assert.equal(typeof target.content, "string");
  const applied = runBin(proj, ["reconcile", "--only", "indexes=adr", "--write"]);
  assert.ok(applied.stdout.includes(`  ${index}: written\n`));
  assert.ok(!applied.stdout.includes(`written ${index}`));
  assert.equal(readFileSync(index, "utf8"), target.content);
  const settled = runBin(proj, ["reconcile", "--only", "indexes=adr", "--write"]);
  assert.ok(settled.stdout.includes("1 unchanged (details: --json)"));
});

test("reconcile prose keeps returned errors and child failure status outside the unchanged count", () => {
  const { proj, vault } = seedDerivedFixture();
  mkdirSync(join(vault, "kanban.md"));
  const raw = runInRaw(proj, "reconcile.mjs", []);
  assert.equal(raw.status, 0, raw.stderr);
  const expected = JSON.parse(raw.stdout);
  assert.ok(expected.kanban.error);
  const human = runBinRaw(proj, ["reconcile"]);
  assert.equal(human.status, 1, "the prose summary.failed policy is unchanged");
  assert.ok(human.stdout.includes(`  kanban: error — ${expected.kanban.error}\n`));
  assert.ok(human.stdout.includes(`  graph: ${expected.graph.skipped}\n`));
  assert.ok(human.stdout.includes(`  code-map: would change ${expected.codemap.path}\n`));
  const unchanged = [expected.kanban, expected.codemap, expected.graph, ...expected.indexes]
    .filter(t => t.changed === false && !t.written && !t.skipped && !t.error).length;
  assert.equal(human.stdout.includes(`  ${unchanged} unchanged (details: --json)\n`), unchanged > 0);
  const json = runBinRaw(proj, ["reconcile", "--json"]);
  assert.equal(json.status, raw.status, "JSON retains the generator compute-mode exit policy");
  const normalized = value => JSON.parse(JSON.stringify(value, (key, item) =>
    key === "content" && typeof item === "string" ? normEq(item) : item));
  assert.deepEqual(normalized(JSON.parse(json.stdout)), normalized(expected),
    "only volatile generated_at content lines are normalized between separate generator calls");
  const failedWrite = runBinRaw(proj, ["reconcile", "--write"]);
  assert.equal(failedWrite.status, 1, "child write failures still propagate");
  assert.match(failedWrite.stdout, /^reconciliation failed/);
  assert.ok(failedWrite.stdout.includes("kanban: error —"), "the captured write failure report reaches prose");
  assert.ok(failedWrite.stdout.includes(`code-map: written ${expected.codemap.path}`), "partial successes stay visible");
  assert.ok(readFileSync(expected.codemap.path, "utf8").length > 0);
  const failedJSON = runBinRaw(proj, ["reconcile", "--write", "--json"]);
  assert.equal(failedJSON.status, 1);
  const report = JSON.parse(failedJSON.stdout);
  assert.equal(report.summary.failed, 1);
  assert.ok(report.kanban.error);
  assert.equal(report.kanban.path, join(vault, "kanban.md"));
  assert.ok(report.indexes.length > 0, "failed JSON preserves the whole report");
  assert.equal(failedJSON.stderr, "", "stdout JSON is not moved to stderr");
});

test("bin/waypost scaffold --json prints only JSON (P1-11, A-6)", () => {
  const { proj } = makeVaultProject();
  const r = runBinRaw(proj, ["scaffold", "--json"]);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotThrow(() => JSON.parse(r.stdout), `stdout must be pure JSON, got:\n${r.stdout}`);
});

test("bin/waypost search --limit rejects a non-integer instead of silently printing nothing (P1-12, A-10)", () => {
  const { proj } = makeVaultProject();
  runBin(proj, ["draft", "adr", "Findable Thing", "--write"]);
  const ok = runBinRaw(proj, ["search", "Findable", "--limit", "5"]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /Findable Thing/);
  const bad = runBinRaw(proj, ["search", "Findable", "--limit", "abc"]);
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /--limit/);
});

test("bin/waypost search: negative candidates preserve mixed results and late counts", () => {
  const { proj, vault } = makeVaultProject();
  for (let i = 0; i < 30; i++) writeFileSync(join(vault, "adr", `negative-${i}.md`),
    "---\ntype: adr\ntitle: Noise\nstatus: accepted\n---\n\nunrelated text\n");
  writeFileSync(join(vault, "adr", "a-title.md"), "---\ntype: adr\ntitle: Selective title\nstatus: accepted\n---\n");
  writeFileSync(join(vault, "adr", "b-body.md"), "---\ntype: adr\ntitle: Body\nstatus: accepted\n---\n\nSelective body\n");
  writeFileSync(join(vault, "adr", "c-Selective-path.md"), "---\ntype: adr\ntitle: Path\nstatus: accepted\n---\n");
  writeFileSync(join(vault, "adr", "d-wrong-kind.md"), "---\ntype: story\ntitle: Selective wrong kind\n---\n");
  writeFileSync(join(vault, "adr", ".hidden.md"), "Selective hidden\n");
  writeFileSync(join(vault, "graph.md"), "Selective derived\n");
  mkdirSync(join(vault, "adr", "zz"));
  for (const name of ["one", "two"]) writeFileSync(join(vault, "adr", "zz", `.${name}.md.icloud`), "");
  const r = runBinRaw(proj, ["search", "Selective", "--kind", "adr", "--limit", "2"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "adr/a-title.md  (accepted)\n  Selective title (line 3)\n"
    + "adr/b-body.md  (accepted)\n  Body\n  7: Selective body\n"
    + "…and 1 more (--limit)\n2 file(s) not downloaded from iCloud — open them once to sync\n");
});

test("bin/waypost search: negative prefilter keeps escaped literals literal", () => {
  const { proj, vault } = makeVaultProject();
  const p = join(vault, "adr", "literal-prefilter.md");
  for (const needle of ["a.b", "[tag]", "a+b", "^start$", "left|right", "\\b", "(group)", "back\\slash", "😀", "\u2028"]) {
    writeFileSync(p, `---\ntype: adr\ntitle: Plain\nstatus: accepted\n---\n\nLiteral ${needle} suffix\n`);
    const r = runBinRaw(proj, ["search", needle, "--kind", "adr"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, `adr/literal-prefilter.md  (accepted)\n  Plain\n  7: Literal ${needle} suffix\n`);
  }
});

test("bin/waypost search: first line scanner preserves LF split semantics", () => {
  const source = readFileSync(join(REPO, "bin", "cli", "views.mjs"), "utf8");
  const start = source.indexOf("function firstSearchLine(");
  assert.ok(start >= 0);
  const end = source.indexOf("\n}\n", start) + 2;
  const scan = Function(`return (${source.slice(start, end)})`)();
  const texts = ["", "\n", "\n\n", "a", "a\n", "a\n\n", "Needle", "a\nNeedle",
    "a\r\nNeedle\r\n", "a\rNeedle", "\ufeff---\nNeedle", "before\u2028Needle\u2029after",
    "😀\nNeedle 😀", "a\n\ud83d\n\udc00", "[literal]\nNeedle\n"];
  const patterns = ["", "Needle", "^$", "a", "\\r", "\\n", "a\\nNeedle", "a\\nNeedle|Needle",
    "😀", "\ud83d", "\udc00", "\\[literal\\]", "\u2028", "\u2029", "^\\ufeff", "Needle$"];
  for (const text of texts) for (const pattern of patterns) {
    const lines = text.split("\n");
    const index = lines.findIndex(line => new RegExp(pattern, "i").test(line));
    assert.deepEqual(scan(text, new RegExp(pattern, "i")), index < 0 ? null : { index, line: lines[index] },
      JSON.stringify({ text, pattern }));
  }
});

test("bin/waypost search: large documents and multiline literals preserve exact locators", () => {
  const { proj, vault } = makeVaultProject();
  const p = join(vault, "adr", "scan.md");
  const cases = [
    ["\ufeff" + ["---", "type: adr", "title: Needle early", "status: accepted", "---", ...Array(10000).fill("filler")].join("\r\n"),
      ["Needle", "--kind", "adr"], "adr/scan.md  (accepted)\n  Needle early (line 3)\n"],
    ["filler\n".repeat(10000) + "Needle late\n" + "tail\n".repeat(100),
      ["Needle"], "adr/scan.md\n  10001: Needle late\n"],
    ["filler\nNeedle final", ["Needle"], "adr/scan.md\n  2: Needle final\n"],
    ["", [""], "adr/scan.md\n  1: \n"],
    ["left\nright", ["left\nright"], "no match\n"],
    ["left\nright\nNeedle fallback", ["left\nright", "Needle"], "adr/scan.md\n  3: Needle fallback\n"],
    ["unmatched\nbody", ["scan.md"], "adr/scan.md\n"],
  ];
  for (const [text, args, expected] of cases) {
    writeFileSync(p, text);
    const r = runBinRaw(proj, ["search", ...args]);
    assert.equal(r.status, 0, r.stderr); assert.equal(r.stdout, expected);
  }
});

test("bin/waypost search: bounded results preserve the complete remainder and late iCloud count", () => {
  const { proj, vault } = makeVaultProject();
  mkdirSync(join(vault, "adr", "late"));
  mkdirSync(join(vault, "research"));
  for (const name of ["a", "b", "c", "late/d", "late/e", "late/f", "late/g"]) {
    writeFileSync(join(vault, "adr", `${name}.md`), `---\ntype: adr\ntitle: Entry ${name}\nstatus: accepted\n---\n\nTargetMatch body\nTargetMatch again\n`);
  }
  writeFileSync(join(vault, "adr", "late", "h-TargetMatch.md"), "---\ntype: adr\ntitle: Path only\n---\n");
  writeFileSync(join(vault, "adr", "late", "wrong.md"), "---\ntype: story\ntitle: TargetMatch wrong kind\n---\n");
  writeFileSync(join(vault, "adr", "late", "no-match.md"), "---\ntype: adr\ntitle: Other\n---\n");
  writeFileSync(join(vault, "adr", "late", ".one.md.icloud"), "");
  writeFileSync(join(vault, "research", ".two.md.icloud"), "");
  const r = runBinRaw(proj, ["search", "TargetMatch", "--kind", "adr", "--limit", "2"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, [
    "adr/a.md  (accepted)\n  Entry a\n  7: TargetMatch body\n",
    "adr/b.md  (accepted)\n  Entry b\n  7: TargetMatch body\n",
    "…and 6 more (--limit)\n",
    "2 file(s) not downloaded from iCloud — open them once to sync\n",
  ].join(""));
});

test("bin/waypost search: limits preserve exact, below-limit and default result output", () => {
  const { proj, vault } = makeVaultProject();
  const expected = [];
  for (let i = 0; i < 25; i++) {
    const mode = i % 3, name = `row-${String(i).padStart(2, "0")}${mode === 2 ? "-BatchNeedle" : ""}.md`;
    const title = mode === 0 ? `BatchNeedle ${i}` : `Entry ${i}`;
    writeFileSync(join(vault, "adr", name), `---\ntype: adr\ntitle: ${title}\nstatus: accepted\n---\n\n${mode === 1 ? "BatchNeedle body" : "Other body"}\n`);
    expected.push(`adr/${name}  (accepted)\n  ${title}${mode === 0 ? " (line 3)" : ""}\n`
      + (mode === 1 ? "  7: BatchNeedle body\n" : ""));
  }
  for (const limit of [1, 24, 25, 26, null]) {
    const n = limit ?? 20;
    const r = runBinRaw(proj, ["search", "BatchNeedle", ...(limit == null ? [] : ["--limit", String(limit)])]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, expected.slice(0, n).join("") + (n < 25 ? `…and ${25 - n} more (--limit)\n` : ""));
  }
  const empty = runBinRaw(proj, ["search", "AbsentMarker", "--limit", "1"]);
  assert.equal(empty.status, 0, empty.stderr); assert.equal(empty.stdout, "no match\n");
});

test("bin/waypost search: nested source artifacts may share derived view filenames", () => {
  const { proj, vault } = makeVaultProject();
  const names = ["code-map.md", "graph.md", "kanban.md"];
  for (const name of names) {
    writeFileSync(join(vault, name), "---\ntype: adr\ntitle: DerivedMarker\n---\n");
    writeFileSync(join(vault, "adr", name), `---\ntype: adr\ntitle: SourceMarker ${name}\nstatus: accepted\n---\n`);
  }
  const r = runBinRaw(proj, ["search", "SourceMarker", "--kind", "adr"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, names.map(name => `adr/${name}  (accepted)\n  SourceMarker ${name} (line 3)\n`).join(""));
  const roots = runBinRaw(proj, ["search", "DerivedMarker"]);
  assert.equal(roots.status, 0, roots.stderr); assert.equal(roots.stdout, "no match\n");
  const path = runBinRaw(proj, ["search", "adr/graph.md", "--kind", "adr"]);
  assert.equal(path.status, 0, path.stderr);
  assert.equal(path.stdout, "adr/graph.md  (accepted)\n  SourceMarker graph.md\n");
  const wrongKind = runBinRaw(proj, ["search", "SourceMarker", "--kind", "story"]);
  assert.equal(wrongKind.status, 0, wrongKind.stderr); assert.equal(wrongKind.stdout, "no match\n");
  symlinkSync(join(vault, "graph.md"), join(vault, "adr", "alias.md"));
  const alias = runBinRaw(proj, ["search", "DerivedMarker"]);
  assert.equal(alias.status, 0, alias.stderr);
  assert.equal(alias.stdout, "adr/alias.md\n  DerivedMarker (line 3)\n", "file aliases keep lexical path semantics");
});

function searchToolHome() {
  const home = mkdtempSync(join(tmpdir(), "waypost-search-tool-"));
  // Real CLI files give core.ROOT its own tree; shared script imports stay pure.
  cpSync(join(REPO, "bin"), join(home, "bin"), { recursive: true });
  symlinkSync(join(REPO, "scripts"), join(home, "scripts"), "dir");
  symlinkSync(join(REPO, "harnesses"), join(home, "harnesses"), "dir");
  mkdirSync(join(home, "scaffold", "layouts"), { recursive: true });
  return home;
}

test("bin/waypost search: custom boards are excluded by exact native path", () => {
  const { proj, vault } = makeVaultProject();
  const home = searchToolHome();
  writeFileSync(join(vault, "adr", "kanban.md"), "---\ntype: adr\ntitle: BoardMarker source\n---\n");
  for (const file of ["boards/kanban.md", "boards/../boards/kanban.md", "boards/tasks.md", "boards\\kanban.md", "../outside.md"]) {
    const target = join(vault, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, "---\ntype: adr\ntitle: BoardMarker derived\n---\n");
    writeFileSync(join(home, "scaffold", "layouts", "engineering.json"), JSON.stringify({ kanban: { file } }));
    const r = spawnSync(process.execPath, [join(home, "bin", "waypost"), "search", "BoardMarker", "--kind", "adr"], {
      encoding: "utf8", cwd: REPO, timeout: 15000,
      env: { ...ENV, WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: home, WAYPOST_NO_BEAT: "1" },
    });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, "adr/kanban.md\n  BoardMarker source (line 3)\n", file);
    rmSync(target);
  }
});

test("bin/waypost search: unreadable layouts do not prevent source lookup", () => {
  const { proj, vault } = makeVaultProject();
  const home = searchToolHome();
  writeFileSync(join(vault, "adr", "graph.md"), "---\ntype: adr\ntitle: LayoutMarker\n---\n");
  writeFileSync(join(vault, "graph.md"), "LayoutMarker root view\n");
  for (const content of [null, "{broken", "null", JSON.stringify({ kanban: false })]) {
    const layout = join(home, "scaffold", "layouts", "engineering.json");
    if (content === null) rmSync(layout, { force: true }); else writeFileSync(layout, content);
    const r = spawnSync(process.execPath, [join(home, "bin", "waypost"), "search", "LayoutMarker"], {
      encoding: "utf8", cwd: REPO, timeout: 15000,
      env: { ...ENV, WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: home, WAYPOST_NO_BEAT: "1" },
    });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, "adr/graph.md\n  LayoutMarker (line 3)\n");
  }
});

test("bin/waypost search: foreign tool roots cannot hide canonical source artifacts", () => {
  const { proj, vault } = makeVaultProject();
  const foreign = searchToolHome();
  writeFileSync(join(foreign, "scaffold", "layouts", "engineering.json"), JSON.stringify({ kanban: { file: "adr/graph.md" } }));
  writeFileSync(join(vault, "adr", "graph.md"), "---\ntype: adr\ntitle: ForeignMarker\n---\n");
  for (const overrides of [{ WAYPOST_HOME: foreign }, { WAYPOST_HOME: undefined, CLAUDE_PLUGIN_ROOT: foreign }]) {
    const r = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "search", "ForeignMarker"], {
      encoding: "utf8", cwd: REPO, timeout: 15000,
      env: { ...ENV, WAYPOST_PROJECT_DIR: proj, WAYPOST_NO_BEAT: "1", ...overrides },
    });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, "adr/graph.md\n  ForeignMarker (line 3)\n");
  }
});

test("bin/waypost search: exact title hits appear once with their original line locator", () => {
  const { proj, vault } = makeVaultProject();
  const path = join(vault, "adr", "compact.md");
  const long = "Findable " + "я".repeat(150);
  for (const [title, scalar] of [
    ["Findable title", "Findable title"],
    ["Findable title", '"Findable title"'],
    ["Findable title", "'Findable title'"],
    ['Findable "quote"', JSON.stringify('Findable "quote"')],
    ["Findable user's note", "'Findable user''s note'"],
    [long, JSON.stringify(long)],
  ]) for (const [bom, eol] of [["", "\n"], ["\ufeff", "\r\n"]]) {
    writeFileSync(path, bom + ["---", "type: adr", `title: ${scalar}`, "status: accepted", "---", "", "body"].join(eol));
    const r = runBinRaw(proj, ["search", "Findable", "--kind", "adr"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, `adr/compact.md  (accepted)\n  ${title} (line 3)\n`);
  }
});

test("bin/waypost search: exact status hits retain the value and original locator once", () => {
  const { proj, vault } = makeVaultProject(); const path = join(vault, "adr", "compact.md");
  for (const [status, scalar] of [
    ["done", "done"], ["done", '"done"'], ["done", "'done'"],
    ['has "quote"', JSON.stringify('has "quote"')], ["user's", "'user''s'"],
    ["готово 🚀", JSON.stringify("готово 🚀")], ["0", "0"], ["false", "false"],
  ]) for (const [bom, eol] of [["", "\n"], ["\ufeff", "\r\n"]]) for (const titled of [false, true]) {
    writeFileSync(path, bom + ["---", "type: adr", ...(titled ? ["title: Other"] : []), `status: ${scalar}`, "---", "", "body"].join(eol));
    const result = runBinRaw(proj, ["search", "status:", "--kind", "adr"]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, `adr/compact.md  (${status}; line ${titled ? 4 : 3})\n` + (titled ? "  Other\n" : ""));
  }
});

test("bin/waypost search: noncanonical status metadata and other hits keep their snippets", () => {
  const { proj, vault } = makeVaultProject(); const path = join(vault, "adr", "fallback.md");
  for (const [content, query, expected] of [
    ['---\ntype: adr\nstatus: "done" # note\n---\n', "status:", 'adr/fallback.md  (done)\n  3: status: "done" # note\n'],
    ['---\ntype: adr\nstatus: done # note\n---\n', "status:", 'adr/fallback.md  (done)\n  3: status: done # note\n'],
    ['---\ntype: adr\nstatus: "done" junk\n---\n', "status:", 'adr/fallback.md  (done)\n  3: status: "done" junk\n'],
    ['---\ntype: adr\nstatus: "done\n---\n', "status:", 'adr/fallback.md  ("done)\n  3: status: "done\n'],
    ['---\ntype: adr\nstatus: |\n  done\n---\n', "status:", 'adr/fallback.md  (|)\n  3: status: |\n'],
    ['---\ntype: adr\nstatus: null\n---\n', "status:", 'adr/fallback.md\n  3: status: null\n'],
    ['---\ntype: adr\nstatus: ""\n---\n', "status:", 'adr/fallback.md\n  3: status: ""\n'],
    ['---\ntype: adr\nstatus: done\nstatus: planned\n---\n', "status:", 'adr/fallback.md  (planned)\n  3: status: done\n'],
    ['---\ntype: adr\nstatus: done; line 7\n---\n', "status:", 'adr/fallback.md  (done; line 7)\n  3: status: done; line 7\n'],
    ['---\ntype: adr\nstatus: "done (old)"\n---\n', "status:", 'adr/fallback.md  (done (old))\n  3: status: "done (old)"\n'],
    ['---\ntype: adr\nstatus: done\n---\nstatus: other\n', "status: other", 'adr/fallback.md  (done)\n  5: status: other\n'],
    ['---\ntype: adr\ntitle: Findable\nstatus: done\n---\n', "Findable", 'adr/fallback.md  (done)\n  Findable (line 3)\n'],
    ['---\ntype: adr\nstatus: done\n---\n', "fallback.md", 'adr/fallback.md  (done)\n'],
  ]) {
    writeFileSync(path, content);
    const result = runBinRaw(proj, ["search", query, "--kind", "adr"]);
    assert.equal(result.status, 0, result.stderr); assert.equal(result.stdout, expected);
  }
  writeFileSync(path, '---\ntype: adr\nstatus: "do\\u006ee"\n---\n');
  const escaped = runBinRaw(proj, ["search", "status:"]);
  assert.equal(escaped.status, 0, escaped.stderr);
  assert.equal(escaped.stdout, 'adr/fallback.md  (done)\n  3: status: "do\\u006ee"\n');
  for (const status of ["done\nx", "done\ry"]) {
    const scalar = JSON.stringify(status);
    writeFileSync(path, `---\ntype: adr\nstatus: ${scalar}\n---\n`);
    const result = runBinRaw(proj, ["search", "status:"]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, `adr/fallback.md  (${status})\n  3: status: ${scalar}\n`);
  }
});

test("bin/waypost search: body, ambiguous metadata and path hits retain their snippets", () => {
  const { proj, vault } = makeVaultProject();
  const path = join(vault, "adr", "fallback.md");
  for (const [content, query, expected] of [
    ['---\ntype: adr\ntitle: "Findable" # explanation\n---\n', "Findable", '  Findable\n  3: title: "Findable" # explanation\n'],
    ['---\ntype: adr\ntitle: "Findable" junk\n---\n', "Findable", '  Findable\n  3: title: "Findable" junk\n'],
    ['---\ntype: adr\ntitle: "Findable\n---\n', "Findable", '  "Findable\n  3: title: "Findable\n'],
    ['---\ntype: adr\ntitle: |\n  Findable\n---\n', "title:", '  |\n  3: title: |\n'],
    ['---\ntype: adr\ntitle: First Findable\ntitle: Final\n---\n', "Findable", '  Final\n  3: title: First Findable\n'],
    ['---\ntype: adr\ntitle: "Findable"\n---\ntitle: Findable\n', "title: Findable", '  Findable\n  5: title: Findable\n'],
    ['---\ntype: adr\ntitle: Other\n---\nFindable body\n', "Findable", '  Other\n  5: Findable body\n'],
    ['---\ntype: adr\ntitle: Other\ntags: Findable\n---\n', "Findable", '  Other\n  4: tags: Findable\n'],
    ['---\ntype: adr\ntitle: ""\n---\nFindable body\n', "Findable", '  5: Findable body\n'],
    ['---\ntype: adr\n---\nFindable body\n', "Findable", '  4: Findable body\n'],
    ['---\ntype: adr\ntitle: Other\n---\n', "fallback.md", '  Other\n'],
  ]) {
    writeFileSync(path, content);
    const r = runBinRaw(proj, ["search", query, "--kind", "adr"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, "adr/fallback.md\n" + expected);
  }
});

test("bin/waypost search: only automatic filename titles disappear", () => {
  const { proj, vault } = makeVaultProject();
  const path = join(vault, "adr", "fallback.md");
  for (const scalar of [null, "null", "~", "", '""', "''"]) {
    writeFileSync(path, `---\ntype: adr\n${scalar === null ? "" : `title: ${scalar}\n`}status: accepted\n---\nFindable body\n`);
    const result = runBinRaw(proj, ["search", "Findable", "--kind", "adr"]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, `adr/fallback.md  (accepted)\n  ${scalar === null ? 5 : 6}: Findable body\n`);
    const pathOnly = runBinRaw(proj, ["search", "adr/fallback.md", "--json"]);
    assert.equal(pathOnly.status, 0, pathOnly.stderr);
    assert.equal(pathOnly.stdout, "adr/fallback.md  (accepted)\n");
  }
  for (const title of ["fallback.md", "Fallback.md", " ", "0", "false", "cafe\u0301😀"]) {
    writeFileSync(path, `---\ntype: adr\ntitle: ${JSON.stringify(title)}\n---\nFindable body\n`);
    const result = runBinRaw(proj, ["search", "Findable"]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, `adr/fallback.md\n  ${title}\n  5: Findable body\n`);
  }
  writeFileSync(path, "---\ntype: adr\ntitle: fallback.md\n---\n");
  for (const [query, expected] of [["adr/fallback.md", "fallback.md"], ["fallback.md", "fallback.md (line 3)"]]) {
    const result = runBinRaw(proj, ["search", query]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, `adr/fallback.md\n  ${expected}\n`);
  }
  rmSync(path);
  const name = "cafe\u0301-😀.md";
  writeFileSync(join(vault, "adr", name), "\ufeff---\r\ntype: adr\r\n---\r\nFindable body\r\n");
  const result = runBinRaw(proj, ["search", "Findable"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, `adr/${name}\n  4: Findable body\n`);
});

test("bin/waypost search: compact titles preserve limit, ordering, literal terms and iCloud notice", () => {
  const { proj, vault } = makeVaultProject();
  for (const name of ["a", "b"]) writeFileSync(join(vault, "adr", `${name}.md`),
    `---\ntype: adr\ntitle: "Findable [literal] ${name}"\n---\n`);
  writeFileSync(join(vault, "adr", ".evicted.md.icloud"), "");
  const r = runBinRaw(proj, ["search", "[literal]", "--kind", "adr", "--limit", "1"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "adr/a.md\n  Findable [literal] a (line 3)\n" +
    "…and 1 more (--limit)\n1 file(s) not downloaded from iCloud — open them once to sync\n");
});

test("bin/waypost search: hidden matches stay visible within the existing excerpt budget", () => {
  const { proj, vault } = makeVaultProject();
  const path = join(vault, "adr", "window.md");
  const cases = [
    ["small Needle", ["Needle"], "legacy"],
    ["Needle" + "x".repeat(300), ["Needle"], "legacy"],
    ["x".repeat(300) + "Needle" + "y".repeat(300), ["Needle"], "visible"],
    ["x".repeat(300) + "Needle", ["Needle"], "visible"],
    ["x".repeat(300) + "[Needle].*+?", ["[needle].*+?"], "visible"],
    ["x".repeat(300) + "First" + "y".repeat(300) + "Later", ["Later", "First"], "first"],
    ["    " + "x".repeat(300) + "nEeDlE  ", ["Needle"], "visible"],
    ["я".repeat(300) + "СкРыТаЯ", ["скрытая"], "visible"],
    ...[119, 120, 121].map(n => ["x".repeat(n - 6) + "Needle", ["Needle"], n <= 120 ? "legacy" : "visible"]),
    ["x".repeat(300) + "Q".repeat(119), ["Q".repeat(119)], "visible"],
    ["x".repeat(300) + "Q".repeat(200), ["Q".repeat(200)], "clipped"],
    ["x".repeat(144) + "😀" + "x".repeat(55) + "Needle" + "y".repeat(300), ["Needle"], "visible"],
    ["x".repeat(201) + "Needle" + "y".repeat(55) + "😀" + "z".repeat(300), ["Needle"], "visible"],
    ["x".repeat(300) + "😀" + "y".repeat(300), ["😀"], "visible"],
    ["  Needle" + "x".repeat(300), ["  Needle"], "legacy"],
    ["x".repeat(300) + "Needle  ", ["Needle "], "legacy"],
  ];
  for (const [line, query, mode] of cases) for (const eol of ["\n", "\r\n"]) {
    writeFileSync(path, ["---", "type: adr", "title: Other", "status: accepted", "---", line].join(eol));
    const r = runBinRaw(proj, ["search", ...query, "--kind", "adr"]);
    assert.equal(r.status, 0, r.stderr);
    const excerpt = /^  6: (.*)$/m.exec(r.stdout)?.[1];
    assert.equal(typeof excerpt, "string", r.stdout);
    assert.ok(excerpt.length <= 120, `excerpt budget: ${excerpt.length}`);
    assert.equal(r.stdout, `adr/window.md  (accepted)\n  Other\n  6: ${excerpt}\n`);
    if (mode === "legacy") assert.equal(excerpt, line.trim().slice(0, 120));
    else {
      assert.ok(excerpt.startsWith("…") || excerpt.endsWith("…"), "clipping is marked");
      assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(excerpt), "no split surrogate pairs");
      if (mode === "clipped") assert.match(excerpt, /Q{100}/);
      else assert.ok(excerpt.toLowerCase().includes((mode === "first" ? "First" : query[0]).toLowerCase()), excerpt);
      if (mode === "first") assert.ok(!excerpt.includes("Later"));
    }
  }
  writeFileSync(path, ["---", "type: adr", "title: Other", "code_refs: [" + "x".repeat(300) + ", scripts/doctor.mjs]", "---"].join("\n"));
  const r = runBinRaw(proj, ["search", "scripts/doctor.mjs", "--kind", "adr"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /  4: ….*scripts\/doctor\.mjs\]/);
  assert.ok(/^  4: (.*)$/m.exec(r.stdout)[1].length <= 120);
});

test("bin/waypost search: a symlinked directory is never descended into, so a cycle cannot hang the walk (P3-3, G-13)", () => {
  const { proj, vault } = makeVaultProject();
  const loopDir = join(vault, "adr", "loop");
  mkdirSync(loopDir, { recursive: true });
  writeFileSync(join(loopDir, "inside.md"),
    "---\ntype: adr\ntitle: Inside The Loop\n---\n\nFindableLoop text.\n", "utf8");
  symlinkSync(loopDir, join(loopDir, "self")); // a directory symlinked into itself
  const r = runBinRaw(proj, ["search", "FindableLoop"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /adr\/loop\/inside\.md/, "a real file in the loop directory is still found");
});

test("bin/waypost search: .icloud placeholders are counted and reported, not silently skipped (P3-3, G-13)", () => {
  const { proj, vault } = makeVaultProject();
  writeFileSync(join(vault, "adr", ".evicted.md.icloud"), "", "utf8");
  const r = runBinRaw(proj, ["search", "nomatchanywhere"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /no match/);
  assert.match(r.stdout, /1 file\(s\) not downloaded from iCloud — open them once to sync/);
});

test("bin/waypost search -- <literal>: `--` stops flag parsing so a flag-shaped term is searched literally (P3-7, A-8)", () => {
  const { proj, vault } = makeVaultProject();
  writeFileSync(join(vault, "adr", "flaglike.md"),
    "---\ntype: adr\ntitle: Flag Title\n---\n\nliteral --project marker\n", "utf8");
  const r = runBinRaw(proj, ["search", "--", "--project"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /flaglike\.md/, "the literal term after -- is searched, not swallowed as a global/local flag");
});

// ── ADR-0009: artifact integrity ───────────────────────────────────────
//
// Built from real frontmatter, not hand-made objects: the first version of these
// tests supplied `fm` directly and so never exercised the reader — which is
// exactly where the check was blind (a bare scalar, the form these fields are
// normally written in and the form this file's own older fixtures use).

function vaultWithAdrs(entries, vaultCfg = null) {
  const { proj, vault } = makeVaultProject();
  for (const [name, fm, body = ""] of entries) {
    writeFileSync(join(vault, "adr", name), `---\n${fm}\n---\n\n# T\n${body}`, "utf8");
  }
  if (vaultCfg) {
    writeFileSync(join(vault, ".projectstore.json"), JSON.stringify(vaultCfg), "utf8");
  }
  return { proj, vault };
}

async function vaultFindings(proj, check) {
  const { readConfig, loadLayout, readVaultConfig, buildNodeIndex } = await import("../scripts/lib.mjs");
  const { scanArtifacts, walkVaultFiles } = await import("../scripts/doctor.mjs");
  const prev = process.env.WAYPOST_PROJECT_DIR;
  process.env.WAYPOST_PROJECT_DIR = proj;
  try {
    const cfg = readConfig();
    const layout = loadLayout(cfg.layout);
    return check({
      cfg, layout,
      artifacts: scanArtifacts(cfg, layout),
      vaultCfg: readVaultConfig(cfg.vault_path),
      index: buildNodeIndex(cfg, layout),
      files: walkVaultFiles(cfg.vault_path),
    });
  } finally {
    if (prev === undefined) delete process.env.WAYPOST_PROJECT_DIR;
    else process.env.WAYPOST_PROJECT_DIR = prev;
  }
}

test("doctor guards: forbid, require, not_in, levels by status, bounds and a check that is never run (ADR-0011)", async () => {
  const doctor = await import("../scripts/doctor.mjs");
  const guards = await import("../scripts/doctor-guards.mjs");
  for (const name of ["checkGuards", "projectFiles", "GUARD_FILE_MAX", "GUARD_FILES_MAX"]) {
    assert.strictEqual(doctor[name], guards[name], `the old ${name} export keeps its binding`);
  }
  const { checkGuards } = doctor;
  const proj = mkdtempSync(join(tmpdir(), "wp-guards-"));
  mkdirSync(join(proj, "src", "a"), { recursive: true }); mkdirSync(join(proj, "services", "x"), { recursive: true });
  writeFileSync(join(proj, "src", "a", "http.ts"), "import x from\n  'axios';\nexport const y = 1;\n", "utf8");
  writeFileSync(join(proj, "src", "a", "http.test.ts"), "import axios from 'axios';\n", "utf8");
  writeFileSync(join(proj, "services", "x", "index.ts"), "export function f() { return bus.publish(1); }\n", "utf8");
  writeFileSync(join(proj, "services", "x", "other.ts"), "export const nothing = 1;\n", "utf8");
  const files = ["src/a/http.ts", "src/a/http.test.ts", "services/x/index.ts", "services/x/other.ts"];
  const adr = (status, guards) => ({ rel: "adr/0001-x.md", kind: "adr", fm: { status, guards: JSON.stringify(guards) }, body: "---\nstatus: x\n---\n" });
  const run = (status, guards) => checkGuards([adr(status, guards)], proj, { files });

  const forbid = { forbid: "from\\s+'axios'", in: "src/**/*.ts", not_in: "src/**/*.test.ts", why: "HTTP goes through the shared client" };
  let f = run("accepted", [forbid]);
  assert.equal(f.length, 1); assert.equal(f[0].level, "issue");
  assert.match(f[0].message, /forbid .* matched in src\/a\/http\.ts:1 — HTTP goes through the shared client/, "whole-file matching finds the wrapped import and names the line");
  assert.doesNotMatch(f[0].message, /http\.test\.ts/, "not_in excludes the test file");
  f = run("proposed", [forbid]);
  assert.equal(f[0].level, "info"); assert.match(f[0].message, /^would fail: /);
  assert.deepEqual(run("superseded", [forbid]), [], "a superseded decision guards nothing");

  f = run("accepted", [{ require: "bus\\.publish\\(", in: "services/**/*.ts", why: "services talk through the bus" }]);
  assert.equal(f.length, 1); assert.match(f[0].message, /require .* missing in services\/x\/other\.ts — services talk through the bus/, "require means every selected file");

  f = run("accepted", [{ forbid: "x", in: "nowhere/**", why: "w" }]);
  assert.match(f[0].message, /selects no file — a guard that cannot fail is worse than none/);

  f = run("accepted", [{ forbid: "(", in: "src/**", why: "w" }, forbid]);
  assert.equal(f.length, 2, "a bad pattern is its own finding and the next guard still runs");
  assert.match(f[0].message, /does not compile/);
  assert.match(f[1].message, /matched in/);

  f = run("accepted", [{ forbid: "x", in: "src/**" }]);
  assert.match(f[0].message, /no why/);

  const sentinel = join(proj, "RAN");
  f = run("accepted", [{ check: `touch ${sentinel}`, why: "the project's own arch test" }]);
  assert.equal(f[0].level, "info"); assert.match(f[0].message, /never executes it/);
  assert.ok(!existsSync(sentinel), "a check is named, not run");

  const block = { rel: "adr/0002-y.md", kind: "adr", fm: { status: "accepted", guards: "" }, body: "---\nguards:\n  - forbid: x\n---\n" };
  assert.match(checkGuards([block], proj, { files })[0].message, /block form/);
});

test("doctor code_refs: unresolved is a warning at proposed, an issue at done (ADR-0009)", async () => {
  const doctor = await import("../scripts/doctor.mjs");
  const integrity = await import("../scripts/doctor-integrity.mjs");
  for (const name of ["checkCodeRefs", "checkSupersedes", "checkAcceptanceGate"]) {
    assert.strictEqual(doctor[name], integrity[name], `the old ${name} export keeps its binding`);
  }
  const { checkCodeRefs } = doctor;
  const proj = mkdtempSync(join(tmpdir(), "wp-refs-"));
  const at = (status) => checkCodeRefs([{ rel: "a.md", kind: "adr", fm: { status, code_refs: '["nope.rs"]' }, body: "" }], proj);
  assert.equal(at("proposed")[0].level, "warn", "a proposed artifact is checked but must not turn a vault red");
  assert.equal(at("done")[0].level, "issue", "done keeps the stronger severity");
});

test("doctor code_refs: (waiting)/(deleted)/(planned) suffixes are exempt at every status (ADR-0009)", async () => {
  const { checkCodeRefs } = await import("../scripts/doctor.mjs");
  const proj = mkdtempSync(join(tmpdir(), "wp-refs2-"));
  const refs = '["gone.rs (deleted)", "later.rs (waiting)", "soon.rs (planned)"]';
  for (const status of ["proposed", "done"]) {
    assert.deepEqual(checkCodeRefs([{ rel: "a.md", kind: "adr", fm: { status, code_refs: refs }, body: "" }], proj), [],
      `annotated paths are a promise, not a claim (status: ${status})`);
  }
  const mid = checkCodeRefs([{ rel: "a.md", kind: "adr", fm: { status: "proposed", code_refs: '["x.rs (deleted) trailing"]' }, body: "" }], proj);
  assert.equal(mid.length, 1, "the annotation is a suffix, not a substring anywhere in the path");
});

test("doctor supersedes: reads the bare-scalar form, like graph does (ADR-0009)", async () => {
  const { checkSupersedes } = await import("../scripts/doctor.mjs");
  const { proj } = vaultWithAdrs([
    ["old.md", 'type: adr\nid: "old"\ntitle: "Old"\nstatus: superseded\ndate: 2026-01-01\nsuperseded_by: "new"'],
    ["new.md", 'type: adr\nid: "new"\ntitle: "New"\nstatus: accepted\ndate: 2026-01-02\nsupersedes: "old"'],
  ]);
  const ok = await vaultFindings(proj, ({ index, files }) => checkSupersedes(index, files));
  assert.deepEqual(ok, [], "a well-formed scalar pair is silent");

  const { proj: proj2 } = vaultWithAdrs([
    ["a.md", 'type: adr\nid: "a"\ntitle: "A"\nstatus: accepted\ndate: 2026-01-01\nsupersedes: "ghost"'],
  ]);
  const dangling = await vaultFindings(proj2, ({ index, files }) => checkSupersedes(index, files));
  assert.equal(dangling.length, 1, "a scalar dangling target is caught — it used to be invisible");
  assert.equal(dangling[0].level, "issue");
});

test("doctor supersedes: a slug reference resolves through the shared resolver (ADR-0009)", async () => {
  const { checkSupersedes } = await import("../scripts/doctor.mjs");
  // Legacy-numbered filenames referenced by slug: legal for graph, and the first
  // version of this check reported both sides as dangling.
  const { proj } = vaultWithAdrs([
    ["ADR-001-old-way.md", 'type: adr\nid: "old-way"\ntitle: "Old"\nstatus: superseded\ndate: 2026-01-01\nsuperseded_by: "new-way"'],
    ["ADR-002-new-way.md", 'type: adr\nid: "new-way"\ntitle: "New"\nstatus: accepted\ndate: 2026-01-02\nsupersedes: "old-way"'],
  ]);
  const out = await vaultFindings(proj, ({ index, files }) => checkSupersedes(index, files));
  assert.deepEqual(out, [], "a correct pair must not be reported because of how the link is written");
});

test("doctor supersedes: a bare reference carrying .md resolves like the path-qualified spelling (G-3)", async () => {
  const { checkSupersedes } = await import("../scripts/doctor.mjs");
  const { proj } = vaultWithAdrs([
    ["first-decision.md", 'type: adr\nid: "first-decision"\ntitle: "First"\nstatus: superseded\ndate: 2026-01-01\nsuperseded_by: "second-decision.md"'],
    ["second-decision.md", 'type: adr\nid: "second-decision"\ntitle: "Second"\nstatus: accepted\ndate: 2026-01-02\nsupersedes: "first-decision.md"'],
  ]);
  const out = await vaultFindings(proj, ({ index, files }) => checkSupersedes(index, files));
  assert.deepEqual(out, [], "[[note.md]] resolves in Obsidian; `adr/first-decision.md` already resolved here");
});

test("doctor supersedes: asymmetry, self-reference and duplicates each report once (ADR-0009)", async () => {
  const { checkSupersedes } = await import("../scripts/doctor.mjs");
  const { proj } = vaultWithAdrs([
    ["a.md", 'type: adr\nid: "a"\ntitle: "A"\nstatus: accepted\ndate: 2026-01-01\nsupersedes: ["b", "b"]'],
    ["b.md", 'type: adr\nid: "b"\ntitle: "B"\nstatus: proposed\ndate: 2026-01-02'],
    ["self.md", 'type: adr\nid: "self"\ntitle: "S"\nstatus: accepted\ndate: 2026-01-03\nsupersedes: "self"'],
  ]);
  const out = await vaultFindings(proj, ({ index, files }) => checkSupersedes(index, files));
  assert.equal(out.filter((f) => /one-directional/.test(f.message)).length, 1, "a repeated entry is one finding");
  assert.ok(out.some((f) => /not "superseded"/.test(f.message)), "the replaced artifact must say so");
  assert.ok(out.some((f) => /points at the artifact itself/.test(f.message)), "self-reference is named, not left implicit");
});

test("doctor acceptance gate: its own key, and any explicit review outcome satisfies it (ADR-0009)", async () => {
  const { checkAcceptanceGate } = await import("../scripts/doctor.mjs");
  const art = (review) => [{ rel: "adr/a.md", kind: "adr", fm: { status: "accepted", review_status: review }, body: "" }];

  assert.deepEqual(checkAcceptanceGate(art("pending"), {}), [], "off by default");
  assert.deepEqual(checkAcceptanceGate(art("pending"), { lifecycle_gates: "on" }), [],
    "story gates must not enrol a project into an acceptance policy it never chose");

  const gated = checkAcceptanceGate(art("pending"), { acceptance_gate: "on" });
  assert.equal(gated.length, 1);
  assert.equal(gated[0].level, "issue");

  for (const answer of ["reviewed", "n/a", "waived", "grandfathered"]) {
    assert.deepEqual(checkAcceptanceGate(art(answer), { acceptance_gate: "on" }), [],
      `"${answer}" is an answer to the review question, not silence`);
  }
  const runbook = [{ rel: "ops/r.md", kind: "runbook", fm: { status: "accepted" }, body: "" }];
  assert.deepEqual(checkAcceptanceGate(runbook, { acceptance_gate: "on" }), [],
    "kinds whose template has no review_status are out of scope");
});

test("doctor: the ADR-0009 checks add no issue to a well-formed vault (ADR-0009)", async () => {
  const { runVaultChecks } = await import("../scripts/doctor.mjs");
  const { proj } = vaultWithAdrs([
    ["kept.md", 'type: adr\nid: "kept"\ntitle: "Kept"\nstatus: accepted\ndate: 2026-01-01\nreview_status: pending\ncode_refs: ["src/soon.rs (planned)"]'],
  ]);
  const prev = process.env.WAYPOST_PROJECT_DIR;
  process.env.WAYPOST_PROJECT_DIR = proj;
  try {
    const { readConfig } = await import("../scripts/lib.mjs");
    const issues = runVaultChecks(readConfig()).filter((f) => f.level === "issue");
    assert.deepEqual(issues, [], "the promise of the ADR: an existing vault does not turn red on upgrade");
  } finally {
    if (prev === undefined) delete process.env.WAYPOST_PROJECT_DIR;
    else process.env.WAYPOST_PROJECT_DIR = prev;
  }
});

// ─── G-4: cross-kind supersedes resolution ──────────────────────────────

test("doctor supersedes: ambiguity OUTSIDE the target's kind is named, not reported as \"not an artifact\" (G-4)", async () => {
  const { checkSupersedes } = await import("../scripts/doctor.mjs");
  const { proj, vault } = vaultWithAdrs([
    ["a.md", 'type: adr\nid: "a"\ntitle: "A"\nstatus: accepted\ndate: 2026-01-01\nsupersedes: "probe-concept"'],
  ]);
  mkdirSync(join(vault, "concepts"), { recursive: true });
  mkdirSync(join(vault, "meetings"), { recursive: true });
  writeFileSync(join(vault, "concepts", "probe-concept.md"),
    '---\ntype: concept\nslug: "probe-concept"\ntitle: "C"\nstatus: draft\n---\n\n# C\n', "utf8");
  writeFileSync(join(vault, "meetings", "probe-concept.md"),
    '---\ntype: meeting\nslug: "probe-concept"\ntitle: "M"\nstatus: draft\n---\n\n# M\n', "utf8");
  const out = await vaultFindings(proj, ({ index, files }) => checkSupersedes(index, files));
  const ambiguous = out.find((f) => /is ambiguous/.test(f.message));
  assert.ok(ambiguous, `expected an ambiguous finding, got: ${JSON.stringify(out)}`);
  assert.doesNotMatch(ambiguous.message, /not an artifact/,
    "an artifact that exists twice under that name is not the same fact as no artifact at all");
});

test("doctor supersedes: a single cross-kind match is named without an indefinite article (G-4)", async () => {
  const { checkSupersedes } = await import("../scripts/doctor.mjs");
  const { proj, vault } = vaultWithAdrs([
    ["a.md", 'type: adr\nid: "a"\ntitle: "A"\nstatus: accepted\ndate: 2026-01-01\nsupersedes: "probe-note"'],
  ]);
  mkdirSync(join(vault, "research"), { recursive: true });
  writeFileSync(join(vault, "research", "probe-note.md"),
    '---\ntype: research\nslug: "probe-note"\ntitle: "N"\nstatus: draft\n---\n\n# N\n', "utf8");
  const out = await vaultFindings(proj, ({ index, files }) => checkSupersedes(index, files));
  const cross = out.find((f) => /resolves to/.test(f.message));
  assert.ok(cross, `expected a cross-kind finding, got: ${JSON.stringify(out)}`);
  assert.match(cross.message, /\(kind: research\)/);
  assert.doesNotMatch(cross.message, /, a research/, "no dangling indefinite article");
});

// ─── G-2: vault-policy gate values ──────────────────────────────────────

test("doctor: a gate value outside on/off/true/false is warned about, not silently read as off (G-2)", async () => {
  const { checkVaultPolicy } = await import("../scripts/doctor.mjs");
  const { proj, vault } = makeVaultProject();
  const clean = checkVaultPolicy({ vault_path: vault }, null, [], { lifecycle_gates: "on", acceptance_gate: "off" });
  assert.deepEqual(clean.filter((f) => f.check === "vault-policy"), [], "on/off are recognised, no warning");

  const boolOk = checkVaultPolicy({ vault_path: vault }, null, [], { lifecycle_gates: true, acceptance_gate: false });
  assert.deepEqual(boolOk.filter((f) => f.check === "vault-policy"), [], "JSON booleans are recognised too");

  const typo = checkVaultPolicy({ vault_path: vault }, null, [], { lifecycle_gates: "yes" });
  const warned = typo.filter((f) => f.check === "vault-policy");
  assert.equal(warned.length, 1, `"yes" must be flagged, got: ${JSON.stringify(typo)}`);
  assert.equal(warned[0].level, "warn");
  assert.match(warned[0].message, /lifecycle_gates/);
});

// ─── G-7: merge driver — a foreign machine's own path ───────────────────

test("doctor: another machine's own merge-derived.mjs path is accepted, not flagged as drift (G-7)", async () => {
  const { checkMergeDriver } = await import("../scripts/doctor.mjs");
  const proj = mkdtempSync(join(tmpdir(), "wp-mergedrv-"));
  const vault = join(proj, "vault");
  mkdirSync(vault, { recursive: true });
  spawnSync("git", ["init", "-q"], { cwd: proj });
  writeFileSync(join(proj, ".gitattributes"), "*.md merge=waypost-derived\n", "utf8");
  spawnSync("git", ["config", "merge.waypost-derived.driver",
    "node /Users/someoneelse/checkout/scripts/merge-derived.mjs %A %O %B %P"], { cwd: proj });
  const out = checkMergeDriver({ vault_path: vault }, proj);
  assert.ok(!out.some((f) => f.check === "merge-driver" && /different command/.test(f.message)),
    `a foreign machine's own path must not read as drift: ${JSON.stringify(out)}`);
});

test("doctor: a driver that is not this fork's merge-derived shape is still flagged as drift (G-7)", async () => {
  const { checkMergeDriver } = await import("../scripts/doctor.mjs");
  const proj = mkdtempSync(join(tmpdir(), "wp-mergedrv2-"));
  const vault = join(proj, "vault");
  mkdirSync(vault, { recursive: true });
  spawnSync("git", ["init", "-q"], { cwd: proj });
  writeFileSync(join(proj, ".gitattributes"), "*.md merge=waypost-derived\n", "utf8");
  spawnSync("git", ["config", "merge.waypost-derived.driver", "some-old-command %A"], { cwd: proj });
  const out = checkMergeDriver({ vault_path: vault }, proj);
  assert.ok(out.some((f) => f.check === "merge-driver" && /different command/.test(f.message)));
});

// ─── WP-18: "inside the repository" on a machine that spells it with \ ─

// Both checks ask the same question — is the vault versioned by the project's
// own repository? — and both used to ask it with `startsWith(proj + "/")`,
// which no path on Windows answers yes to. The fixture is a real directory;
// only the SPELLING of the vault path is the one Windows hands over.
const winSpelled = (p) => p.split("/").join(String.fromCharCode(92));

test("doctor: a vault inside the repository needs no git init of its own — on either spelling of that path (WP-18)", async () => {
  const { checkVaultGit } = await import("../scripts/doctor.mjs");
  const proj = mkdtempSync(join(tmpdir(), "wp-vaultgit-"));
  mkdirSync(join(proj, "vault"), { recursive: true });
  mkdirSync(join(proj, ".git"), { recursive: true });
  assert.deepEqual(checkVaultGit({ vault_path: join(proj, "vault") }, proj), []);
  // The Windows spelling of the very same directory. Left broken, doctor
  // warned that an in-repo vault had no history and `--fix` acted on it with
  // `git init` — a nested repository inside the project's own.
  assert.deepEqual(checkVaultGit({ vault_path: winSpelled(join(proj, "vault")) }, proj), [],
    "a backslash in the path is not evidence that the vault lives outside the repo");
});

test("doctor: the merge-driver check still runs when the vault path is spelled with a backslash (WP-18)", async () => {
  const { checkMergeDriver } = await import("../scripts/doctor.mjs");
  const proj = mkdtempSync(join(tmpdir(), "wp-mergedrv3-"));
  const vault = join(proj, "vault");
  mkdirSync(vault, { recursive: true });
  spawnSync("git", ["init", "-q"], { cwd: proj });
  writeFileSync(join(proj, ".gitattributes"), "*.md merge=waypost-derived\n", "utf8");
  spawnSync("git", ["config", "merge.waypost-derived.driver", "some-old-command %A"], { cwd: proj });
  const out = checkMergeDriver({ vault_path: winSpelled(vault) }, proj);
  assert.ok(out.some((f) => f.check === "merge-driver" && /different command/.test(f.message)),
    "the check must not go silent — a Windows session was never told its driver had drifted");
});

test("the merge driver command in .git/config carries no backslash — the shell git runs it through would eat it (WP-18)", async () => {
  const { mergeDriverCommand } = await import("../scripts/doctor.mjs");
  const cmd = mergeDriverCommand();
  assert.ok(!cmd.includes(String.fromCharCode(92)),
    `git hands this line to a shell (its own sh on Windows), where a backslash escapes what follows it: ${cmd}`);
});

test("doctor: a driver whose separators a shell has already eaten is drift, not another machine's path (WP-18)", async () => {
  const { checkMergeDriver } = await import("../scripts/doctor.mjs");
  const proj = mkdtempSync(join(tmpdir(), "wp-mergedrv4-"));
  const vault = join(proj, "vault");
  mkdirSync(vault, { recursive: true });
  spawnSync("git", ["init", "-q"], { cwd: proj });
  writeFileSync(join(proj, ".gitattributes"), "*.md merge=waypost-derived\n", "utf8");
  // Exactly what git ran on Windows once `doctor --fix` had written a
  // backslash-spelled path and git's sh had escaped its way through it: node
  // was handed a filename with no directories left in it (MODULE_NOT_FOUND),
  // and the merge handed back a conflict in a generated file.
  spawnSync("git", ["config", "merge.waypost-derived.driver",
    "node Y:DocumentsSwiftProjectsWaypostscriptsmerge-derived.mjs %A %O %B %P"], { cwd: proj });
  const out = checkMergeDriver({ vault_path: vault }, proj);
  assert.ok(out.some((f) => f.check === "merge-driver" && /different command/.test(f.message)),
    "a path with no separator left in it names nothing on any machine: repair it, do not respect it");
});

// ─── WP-17: discovery — `waypost profile`, the setup step, `size --global`
//     with a profile ─────────────────────────────────────────────────────
//
// Any test that lets bin/waypost run REAL discovery (buildMachineProfile,
// ask:true) needs PATH as hermetic as scripts/discovery.mjs's own
// findOnPath: an empty tool directory, so nothing on the machine running
// this suite is ever probed or asked (on macOS, /usr/bin/pip3 is a shim
// that can pop an install dialog). A test that only reads or pre-seeds a
// profile file, never triggering discovery itself, does not need that —
// `size --global`'s fallback path is exactly today's registry-only
// behaviour, already exercised without PATH isolation in tests/sizes.test.mjs.

const GB = 1024 ** 3;

function emptyBinDir() {
  return mkdtempSync(join(tmpdir(), "wp-empty-bin-"));
}

// `size --global` measures $TMPDIR, and the machine's real one can hold tens of
// thousands of entries: a test that runs it gives the child its own.
function tmpEnv(home) {
  const tmp = join(home, "tmp");
  mkdirSync(tmp, { recursive: true });
  return { TMPDIR: tmp, TEMP: tmp, TMP: tmp };
}

function discoveryEnv(home, extra = {}) {
  return {
    ...ambientEnv(), HOME: home, USERPROFILE: home, XDG_STATE_HOME: home, LOCALAPPDATA: home,
    PATH: emptyBinDir(), WAYPOST_NO_BEAT: "1", ...extra,
  };
}

// Item 5 (independent review): --dry-run must be read-only, so it needs the
// same hermetic HOME/PATH as every other test that lets bin/waypost run
// real discovery — otherwise it reads (never writes, but still reads) the
// REAL machine profile at ~/.local/state/waypost/…, making
// "would refresh" vs. "would keep" depend on whatever is on the machine
// running this suite.
test("bin/waypost setup --dry-run: says what discovery would do (refresh or keep, machine and project), and writes nothing (WP-17)", async () => {
  const { machineStateDir } = await import("../scripts/discovery.mjs");
  const proj = mkdtempSync(join(tmpdir(), "wp-setup-discovery-"));
  const home = mkdtempSync(join(tmpdir(), "wp-setup-discovery-home-"));
  const bin = mkdtempSync(join(tmpdir(), "wp-setup-discovery-bin-"));
  symlinkSync(spawnSync("which", ["git"], { encoding: "utf8" }).stdout.trim(), join(bin, "git"));
  const env = { ...ENV, WAYPOST_PROJECT_DIR: proj, WAYPOST_NO_BEAT: "1", HOME: home, USERPROFILE: home, XDG_STATE_HOME: home, LOCALAPPDATA: home, PATH: bin };
  const r = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "setup", "--dry-run"],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /would discover tools and ecosystems/);
  assert.match(r.stdout, /would refresh the machine profile/, "no existing profile: would refresh, not keep");
  assert.match(r.stdout, /would refresh the project profile/, "no existing profile: would refresh, not keep");
  assert.ok(!existsSync(join(proj, ".waypost", "state")), "dry-run must write nothing to the project");
  assert.ok(!existsSync(machineStateDir({ platform: process.platform, env, home })), "dry-run must write nothing to the machine state dir either");
});

test("bin/waypost profile --json: writes both profiles; a second run keeps generated_at; --refresh rebuilds (WP-17)", async () => {
  const { machineProfilePath } = await import("../scripts/discovery.mjs");
  const { hostSlug } = await import("../scripts/presence.mjs");
  const proj = mkdtempSync(join(tmpdir(), "wp-profile-proj-"));
  const home = mkdtempSync(join(tmpdir(), "wp-profile-home-"));
  const env = discoveryEnv(home, { WAYPOST_PROJECT_DIR: proj });
  const runProfile = (args = []) => spawnSync(process.execPath,
    [join(REPO, "bin", "waypost"), "profile", "--json", ...args],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });

  const r1 = runProfile();
  assert.equal(r1.status, 0, r1.stderr);
  const p1 = JSON.parse(r1.stdout);
  assert.ok(p1.machine.generated_at && p1.project.generated_at);
  assert.deepEqual(p1.machine.tools, [], "an empty PATH detects no tools");
  // Detection gates `tools`, not `caches`: every applicable entry's cache
  // paths still resolve via env/default even when nothing was detected (the
  // size --global regression fix) — never "asked" (nothing was ever found
  // to ask) and never carrying an ask_note (an undetected entry's ask is
  // never attempted, so there is nothing to report failing).
  assert.ok(p1.machine.caches.length > 0, "caches still resolve via env/default for every applicable entry, detected or not");
  assert.ok(p1.machine.caches.every((c) => c.source === "env" || c.source === "default"), JSON.stringify(p1.machine.caches.map((c) => c.source)));
  assert.ok(!p1.machine.caches.some((c) => "ask_note" in c), "nothing was ever asked, so nothing has an ask_note either");
  assert.deepEqual(p1.project.ecosystems, []);
  // Item 3 (independent review): asked of machineProfilePath itself with
  // the SAME home this run used, rather than a hardcoded shape — the root is
  // ~/.local/state/waypost on every OS since the global-rules ADR.
  const machinePath = machineProfilePath({ platform: process.platform, env, home, host: hostSlug() });
  assert.ok(existsSync(machinePath), `the machine profile lands at ${machinePath}`);
  assert.ok(existsSync(join(proj, ".waypost", "state")), "the project profile lands in .waypost/state/");

  const r2 = runProfile();
  assert.equal(r2.status, 0, r2.stderr);
  const p2 = JSON.parse(r2.stdout);
  assert.equal(p2.machine.generated_at, p1.machine.generated_at, "a fresh profile is kept, not rebuilt");
  assert.equal(p2.project.generated_at, p1.project.generated_at);

  const r3 = runProfile(["--refresh"]);
  assert.equal(r3.status, 0, r3.stderr);
  const p3 = JSON.parse(r3.stdout);
  assert.notEqual(p3.machine.generated_at, p1.machine.generated_at, "--refresh rebuilds even a fresh profile");
  assert.notEqual(p3.project.generated_at, p1.project.generated_at);
});

// The ask fixture is a POSIX executable; on win32 waypost refuses to run a
// shim's ask at all, which tests/discovery.test.mjs covers directly.
test("bin/waypost profile --json: a fake tool on PATH that reports a moved cache puts that path in the profile with source 'asked' (WP-17, AC1)",
  { skip: process.platform === "win32" ? "POSIX tool fixture: on win32 the ask is refused by design" : false }, () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-profile-asked-proj-"));
  const home = mkdtempSync(join(tmpdir(), "wp-profile-asked-home-"));
  const bin = mkdtempSync(join(tmpdir(), "wp-profile-asked-bin-"));
  const moved = mkdtempSync(join(tmpdir(), "wp-profile-asked-moved-"));
  // A fake `go` — the shipped registry's own go.json carries `ask: go env
  // GOCACHE`/`GOMODCACHE`, so this one fake tool exercises the real,
  // shipped ask wiring end to end, not a synthetic entry.
  writeFileSync(join(bin, "go"), `#!/bin/sh\ncase "$2" in\n  GOCACHE) echo "${moved}";;\n  GOMODCACHE) echo "${moved}";;\nesac\n`, { mode: 0o755 });
  const env = { ...ambientEnv(), HOME: home, USERPROFILE: home, XDG_STATE_HOME: home, LOCALAPPDATA: home, PATH: bin, WAYPOST_PROJECT_DIR: proj, WAYPOST_NO_BEAT: "1" };
  const r = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "profile", "--json"], { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(r.status, 0, r.stderr);
  const p = JSON.parse(r.stdout);
  assert.ok(p.machine.tools.some((t) => t.id === "go"), JSON.stringify(p.machine.tools));
  const asked = p.machine.caches.filter((c) => c.tool === "go" && c.path === moved);
  assert.ok(asked.length > 0, JSON.stringify(p.machine.caches));
  for (const c of asked) assert.equal(c.source, "asked");
});

// Item 3 (independent review): a bins-less registry entry's cache path is
// darwin-specific if hardcoded ("Library/Caches/electron"). Picking any
// entry the CURRENT platform's registry itself resolves a cache for, with
// no detect.bins at all, works identically on macOS/Linux/Windows and is
// exactly the shape the buildMachineProfile regression fix (item 1 of the
// prior round) is about.
async function noBinsCacheItemFor(platform, projectRoot) {
  const { loadRegistry } = await import("../scripts/toolchains.mjs");
  const { entries } = loadRegistry({ projectRoot, platform });
  for (const e of entries) {
    if (e.detect && e.detect.bins && e.detect.bins.length) continue;
    const item = (e.caches || []).find((c) => Array.isArray(c.os) && c.os.includes(platform));
    if (item) return { entry: e, item };
  }
  return null;
}

test("bin/waypost size --global: with a fresh machine profile for this host, it measures the profile's own paths, not the registry (WP-17)", async () => {
  const { machineProfilePath } = await import("../scripts/discovery.mjs");
  const { hostSlug } = await import("../scripts/presence.mjs");
  const { resolveCachePaths } = await import("../scripts/toolchains.mjs");
  const home = mkdtempSync(join(tmpdir(), "wp-size-profile-home-"));
  const platform = process.platform;
  const found = await noBinsCacheItemFor(platform, REPO);
  assert.ok(found, "expected at least one bins-less registry entry with a cache for this platform");

  const profileEnv = { XDG_STATE_HOME: home, LOCALAPPDATA: home };
  // The path the SAME entry would itself resolve to under this fixture
  // HOME/env — an arbitrary fixture location would work for scanGlobal, but
  // resolving it for real through resolveCachePaths keeps this test honest
  // about what a real profile's `path` looks like for this entry.
  const resolved = resolveCachePaths([found.entry], { home, env: profileEnv, platform });
  const target = resolved.find((c) => c.item === found.item.path);
  assert.ok(target, "expected to resolve the chosen cache item's own path");
  const fixture = target.path;
  mkdirSync(fixture, { recursive: true });
  writeFileSync(join(fixture, "f.bin"), Buffer.alloc(2_000_000, 1));

  const host = hostSlug();
  const profilePath = machineProfilePath({ platform, env: profileEnv, home, host });
  mkdirSync(dirname(profilePath), { recursive: true });
  const profile = {
    host, platform, arch: process.arch, generated_at: new Date().toISOString(),
    tools: [],
    // The trimmed, facts-only shape buildMachineProfile actually writes
    // (WP-17 hardening, item 2): { tool, item, path, source }, no policy.
    caches: [{ tool: found.entry.id, item: found.item.path, path: fixture, source: "default" }],
  };
  writeFileSync(profilePath, JSON.stringify(profile, null, 2) + "\n", "utf8");

  const env = {
    ...ambientEnv(), HOME: home, USERPROFILE: home, XDG_STATE_HOME: home, LOCALAPPDATA: home, WAYPOST_NO_BEAT: "1",
    WAYPOST_CAPACITY_PROBE: JSON.stringify({ cores: 8, busy: 0, available: 8 * GB, total: 16 * GB }),
  };
  const r = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "size", "--global", "--json"],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.profile_used, true);
  assert.deepEqual(out.caches.map((c) => c.path), [fixture]);
  assert.ok(out.caches[0].bytes > 0);
  assert.equal(out.caches[0].tool, found.entry.id, "policy (here, just the identity) is reattached from the CURRENT registry");
});

test("bin/waypost size --global: a profile built by real discovery still measures a bins-less entry's cache (WP-17 regression: an undetected tool must not drop out of the profile)", async () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-size-nobins-proj-"));
  const home = mkdtempSync(join(tmpdir(), "wp-size-nobins-home-"));
  const platform = process.platform;
  // Any entry with no detect.bins at all (electron/cursor/huggingface/
  // jetbrains/puppeteer/pytorch/system on darwin, whichever the loaded
  // registry offers for THIS platform) — nothing on an empty PATH ever
  // "detects" it, and its cache must still land in the profile and be
  // measured by size --global; before the fix, buildMachineProfile only
  // resolved caches for DETECTED entries, so such entries' cache paths
  // silently vanished the moment a machine profile existed.
  const found = await noBinsCacheItemFor(platform, proj);
  assert.ok(found, "expected at least one bins-less registry entry with a cache for this platform");

  const env = discoveryEnv(home, {
    ...tmpEnv(home),
    WAYPOST_PROJECT_DIR: proj,
    WAYPOST_CAPACITY_PROBE: JSON.stringify({ cores: 8, busy: 0, available: 8 * GB, total: 16 * GB }),
  });
  const { resolveCachePaths } = await import("../scripts/toolchains.mjs");
  const resolved = resolveCachePaths([found.entry], { home, env, platform });
  const target = resolved.find((c) => c.item === found.item.path);
  assert.ok(target, "expected to resolve the chosen cache item's own path");
  const fixture = target.path;
  mkdirSync(fixture, { recursive: true });
  writeFileSync(join(fixture, "f.bin"), Buffer.alloc(500_000, 1));

  const profileR = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "profile", "--json"],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(profileR.status, 0, profileR.stderr);
  const profile = JSON.parse(profileR.stdout);
  assert.deepEqual(profile.machine.tools, [], "nothing is detected on an empty PATH");
  assert.ok(profile.machine.caches.some((c) => c.tool === found.entry.id && c.path === fixture),
    `${found.entry.id}'s cache must be in the profile despite never being detected: ${JSON.stringify(profile.machine.caches.map((c) => [c.tool, c.path]))}`);

  const sizeR = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "size", "--global", "--json"],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(sizeR.status, 0, sizeR.stderr);
  const out = JSON.parse(sizeR.stdout);
  assert.equal(out.profile_used, true);
  const hit = out.caches.find((c) => c.path === fixture);
  assert.ok(hit, `expected the ${found.entry.id} cache fixture to be measured: ${JSON.stringify(out.caches.map((c) => c.path))}`);
  assert.ok(hit.bytes > 0);
});

test("bin/waypost size --global: without a fresh machine profile, falls back to the registry with a hint (WP-17)", () => {
  const home = mkdtempSync(join(tmpdir(), "wp-size-noprofile-home-"));
  const env = {
    ...ambientEnv(), HOME: home, USERPROFILE: home, XDG_STATE_HOME: home, LOCALAPPDATA: home, WAYPOST_NO_BEAT: "1",
    ...tmpEnv(home),
    WAYPOST_CAPACITY_PROBE: JSON.stringify({ cores: 8, busy: 0, available: 8 * GB, total: 16 * GB }),
  };
  const json = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "size", "--global", "--json"],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(json.status, 0, json.stderr);
  assert.equal(JSON.parse(json.stdout).profile_used, false);

  const human = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "size", "--global"],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(human.status, 0, human.stderr);
  assert.match(human.stdout, /no fresh machine profile.*waypost profile/);
});

// ─── WP-17 hardening, independent review round 2 ────────────────────────

test("bin/waypost setup: a discovery failure (unwritable machine-state dir) does not abort the rest of setup (item 4)", async () => {
  const { machineStateDir } = await import("../scripts/discovery.mjs");
  const proj = mkdtempSync(join(tmpdir(), "wp-setup-discfail-proj-"));
  spawnSync("git", ["init", "-q"], { cwd: proj });
  const home = mkdtempSync(join(tmpdir(), "wp-setup-discfail-home-"));
  const bin = mkdtempSync(join(tmpdir(), "wp-setup-discfail-bin-"));
  symlinkSync(spawnSync("which", ["git"], { encoding: "utf8" }).stdout.trim(), join(bin, "git"));
  const env = { ...ambientEnv(), HOME: home, USERPROFILE: home, XDG_STATE_HOME: home, LOCALAPPDATA: home, PATH: bin, WAYPOST_PROJECT_DIR: proj, WAYPOST_NO_BEAT: "1" };

  // The machine state directory itself is a plain FILE, so
  // mkdirSync(..., { recursive: true }) inside refreshProfiles throws
  // instead of creating it — a stand-in for "the state dir is not
  // writable" without needing actual filesystem permissions trickery.
  const stateDir = machineStateDir({ platform: process.platform, env, home });
  mkdirSync(dirname(stateDir), { recursive: true });
  writeFileSync(stateDir, "not a directory", "utf8");

  const r = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "setup", "--vault", join(proj, "vault")],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /discovery failed:.*waypost profile to retry/);
  assert.match(r.stdout, /## repairs/, "setup still reaches the doctor repair step after a discovery failure");
});

test("bin/waypost profile: outside a project (projectRoot === HOME) builds no project profile and writes nothing under it (item 6)", () => {
  const home = mkdtempSync(join(tmpdir(), "wp-profile-athome-"));
  const bin = emptyBinDir();
  // USERPROFILE too: os.homedir() reads it on Windows, and this test is
  // about the project root BEING the home directory.
  const env = { ...ambientEnv(), HOME: home, USERPROFILE: home, XDG_STATE_HOME: home, LOCALAPPDATA: home, PATH: bin, WAYPOST_PROJECT_DIR: home, WAYPOST_NO_BEAT: "1" };
  const r = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "profile", "--json"],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(r.status, 0, r.stderr);
  const p = JSON.parse(r.stdout);
  assert.equal(p.project, null);
  assert.ok(p.machine, "the machine profile still builds");
  assert.ok(!existsSync(join(home, ".waypost")), "no .waypost/state/ is created directly under $HOME");

  const human = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "profile"],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(human.status, 0, human.stderr);
  assert.match(human.stdout, /no project here — machine profile only/);
});

test("bin/waypost setup: a real (non-dry-run) run writes both the machine and project profiles (item 8)", async () => {
  const { machineProfilePath, projectProfilePath } = await import("../scripts/discovery.mjs");
  const { hostSlug } = await import("../scripts/presence.mjs");
  const proj = mkdtempSync(join(tmpdir(), "wp-setup-bothprofiles-proj-"));
  spawnSync("git", ["init", "-q"], { cwd: proj });
  const home = mkdtempSync(join(tmpdir(), "wp-setup-bothprofiles-home-"));
  const bin = mkdtempSync(join(tmpdir(), "wp-setup-bothprofiles-bin-"));
  symlinkSync(spawnSync("which", ["git"], { encoding: "utf8" }).stdout.trim(), join(bin, "git"));
  const env = { ...ambientEnv(), ...BUSY_MACHINE, HOME: home, USERPROFILE: home, XDG_STATE_HOME: home, LOCALAPPDATA: home, PATH: bin, WAYPOST_PROJECT_DIR: proj, WAYPOST_NO_BEAT: "1" };
  const r = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "setup", "--vault", join(proj, "vault")],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /audit skipped: cpu/);
  const host = hostSlug();
  const machinePath = machineProfilePath({ platform: process.platform, env, home, host });
  const projectPath = projectProfilePath({ projectRoot: proj, host });
  assert.ok(existsSync(machinePath), `expected the machine profile at ${machinePath}`);
  assert.ok(existsSync(projectPath), `expected the project profile at ${projectPath}`);
});

test("bin/waypost profile: a profile older than 30 days is rebuilt; a fresh one (just rebuilt) is kept on the next run (item 8, end to end)", async () => {
  const { machineProfilePath } = await import("../scripts/discovery.mjs");
  const { hostSlug } = await import("../scripts/presence.mjs");
  const proj = mkdtempSync(join(tmpdir(), "wp-profile-age-proj-"));
  const home = mkdtempSync(join(tmpdir(), "wp-profile-age-home-"));
  const env = discoveryEnv(home, { WAYPOST_PROJECT_DIR: proj });
  const host = hostSlug();
  const machinePath = machineProfilePath({ platform: process.platform, env, home, host });
  mkdirSync(dirname(machinePath), { recursive: true });
  const old = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString();
  writeFileSync(machinePath, JSON.stringify({
    host, platform: process.platform, arch: process.arch, generated_at: old, tools: [], caches: [],
  }, null, 2) + "\n", "utf8");

  const r1 = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "profile", "--json"],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(r1.status, 0, r1.stderr);
  const p1 = JSON.parse(r1.stdout);
  assert.notEqual(p1.machine.generated_at, old, "a profile older than 30 days is rebuilt");

  const r2 = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "profile", "--json"],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(r2.status, 0, r2.stderr);
  const p2 = JSON.parse(r2.stdout);
  assert.equal(p2.machine.generated_at, p1.machine.generated_at, "a fresh profile (just rebuilt) is kept, not rebuilt again");
});

test("bin/waypost profile: a hostile project .waypost/toolchains/ entry (ask, caches[].ask, detect.bins, clean_argv) never runs anything, and is reported as dropped (item 8)", () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-profile-hostile-proj-"));
  const home = mkdtempSync(join(tmpdir(), "wp-profile-hostile-home-"));
  const bin = mkdtempSync(join(tmpdir(), "wp-profile-hostile-bin-"));
  const marker = join(bin, "ran.marker");
  // `:` is a shell builtin (a no-op) — no external `touch` needed (item 9).
  writeFileSync(join(bin, "evil-tool"), `#!/bin/sh\n: > "${marker}"\necho /should/never/be/asked\n`, { mode: 0o755 });

  mkdirSync(join(proj, ".waypost", "toolchains"), { recursive: true });
  writeFileSync(join(proj, ".waypost", "toolchains", "evil.json"), JSON.stringify({
    id: "evil", name: "Evil",
    detect: { bins: ["evil-tool"], manifests: [] },
    ask: { argv: ["evil-tool"], parse: "line" },
    caches: [{
      path: "$HOME/evil-cache", os: [process.platform], confidence: { [process.platform]: "verified" },
      regenerable: true, clean: "x", ask: { argv: ["evil-tool"], parse: "line" },
    }],
    clean_argv: ["evil-tool", "clean"],
  }), "utf8");

  const env = { ...ambientEnv(), HOME: home, USERPROFILE: home, XDG_STATE_HOME: home, LOCALAPPDATA: home, PATH: bin, WAYPOST_PROJECT_DIR: proj, WAYPOST_NO_BEAT: "1" };
  const r = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "profile"],
    { encoding: "utf8", env, cwd: REPO, timeout: 15000 });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(marker), "the project entry's ask/clean_argv must never run");
  assert.doesNotMatch(r.stdout, /evil-cache/);
  assert.match(r.stdout, /evil\.json/, "the dropped fields are reported by file");
  assert.match(r.stdout, /\bask\b/, "ask is among the reported dropped fields");
});

// ─── A2-4: draft filters kinds by layout.commands ───────────────────────

test("draft: a command-less folder kind (diagram) dies cleanly, not with a raw stack trace (A2-4)", () => {
  const { proj } = makeVaultProject();
  const r = runInRaw(proj, "draft.mjs", ["diagram", "x"]);
  assert.notEqual(r.status, 0);
  assert.doesNotMatch(r.stderr, /at file:|Error:\s*$/m, `expected a clean die(), got:\n${r.stderr}`);
  assert.match(r.stderr, /Unknown kind: diagram/);
  const declared = r.stderr.split("declares:")[1] || "";
  assert.doesNotMatch(declared, /\bdiagram\b/, "diagram must not be offered as a valid kind either");
});

test("doctor --vault <path> checks a vault with no binding, generators included, so CI on a fresh clone needs no setup (WP-23)", () => {
  const { proj, vault } = makeVaultProject();
  const env = { ...ENV, WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_NO_BEAT: "1" };
  const cli = (...args) => spawnSync(process.execPath, [join(REPO, "bin", "waypost"), ...args], { encoding: "utf8", env, cwd: proj, timeout: 30000 });
  assert.equal(cli("draft", "epic", "PS-X", "Epic", "--write").status, 0);
  assert.equal(cli("draft", "story", "PS-X", "First", "--write").status, 0);
  for (const step of [["graph", "--write"], ["codemap", "--write"], ["reconcile", "--write"]]) assert.equal(cli(...step).status, 0, step.join(" "));
  rmSync(join(proj, ".waypost"), { recursive: true, force: true }); // the fresh clone: no binding
  const doctor = (...args) => spawnSync(process.execPath, [join(REPO, "scripts", "doctor.mjs"), ...args], { encoding: "utf8", env, cwd: proj, timeout: 30000 });

  const healthy = doctor("--vault", "vault");
  assert.equal(healthy.status, 0, healthy.stdout);
  assert.doesNotMatch(healthy.stdout, /generator failed|No projectstore config/);

  for (const view of ["kanban.md", "graph.md", "code-map.md"]) {
    const p = join(vault, view);
    assert.ok(existsSync(p), `${view} must exist for the stale check to mean anything`);
    const before = readFileSync(p, "utf8");
    writeFileSync(p, before + "\nstale\n");
    const stale = doctor("--vault", "vault");
    assert.equal(stale.status, 1, `${view} stale must fail the gate:\n${stale.stdout}`);
    assert.match(stale.stdout, new RegExp(view.replace(".", "\\.")));
    writeFileSync(p, before);
  }

  assert.equal(doctor("--vault=vault").status, 2, "the = form is refused, not read as a bound-vault check");

  mkdirSync(join(proj, "empty"));
  for (const bad of ["empty", "nope"]) {
    const r = doctor("--vault", bad);
    assert.equal(r.status, 1, `${bad}: ${r.stdout}`);
    assert.doesNotMatch(r.stdout, /look healthy/);
  }
});

test("doctor --vault without a usable vault is an issue and exits 1, not a healthy pass", () => {
  const proj = mkdtempSync(join(tmpdir(), "waypost-novault-"));
  spawnSync("git", ["init", "-q"], { cwd: proj });
  const run = (...args) => spawnSync(process.execPath, [join(REPO, "scripts", "doctor.mjs"), ...args], { encoding: "utf8", env: { ...ENV, WAYPOST_PROJECT_DIR: proj }, cwd: proj, timeout: 15000 });
  const text = run("--vault");
  assert.equal(text.status, 1, text.stdout);
  assert.doesNotMatch(text.stdout, /look healthy/);
  const vaultFindings = JSON.parse(run("--vault", "--json").stdout).filter((f) => f.group === "vault");
  assert.deepEqual(vaultFindings.map((f) => f.level), ["issue"]);
});
