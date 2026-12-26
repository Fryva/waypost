// waypost — the commit protocol for parallel harness sessions (ADR-0006):
// trailers, claims, and the merge driver that keeps derived views out of
// conflict resolution.
//   node --test tests/*.test.mjs

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync as fsMkdtemp, mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync, rmSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { composeMessage, storyRef, detectSessionHarness, leasesOverStaged } from "../scripts/commit.mjs";
import { storyRefOf, storyPathOf } from "../scripts/lib.mjs";
import { processTable, osTag } from "../scripts/presence.mjs";
import { vaultChanges } from "../scripts/brief.mjs";
import { lastCommitMs } from "../scripts/diff-refs.mjs";
import { ambientEnv } from "./env.mjs";

// Every temp dir this file makes goes through here and is removed once its
// tests finish, so a run leaves nothing behind in $TMPDIR (WP-17).
const TMP_DIRS = [];
const mkdtempSync = (prefix) => { const p = fsMkdtemp(prefix); TMP_DIRS.push(p); return p; };
after(() => { for (const p of TMP_DIRS) rmSync(p, { recursive: true, force: true }); });

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const Waypost = join(REPO, "bin", "waypost");

function waypost(proj, args, { harness = "claude", session = null, expectFail = false, env = {} } = {}) {
  const r = spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd: proj, timeout: 40000, maxBuffer: Infinity,
    env: {
      ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO,
      WAYPOST_HARNESS: harness, ...(session ? { WAYPOST_SESSION_ID: session } : {}), ...env,
    },
  });
  if (!expectFail) assert.equal(r.status, 0, `${args.join(" ")}\n${r.stderr}${r.stdout}`);
  return r;
}

function git(proj, args, opts = {}) {
  return spawnSync("git", args, { cwd: proj, encoding: "utf8", ...opts });
}

// A project whose vault is versioned with the code — the only arrangement where
// two sessions can collide inside one repository, and therefore the one the
// protocol is about.
function repo() {
  const proj = mkdtempSync(join(tmpdir(), "waypost-c-"));
  git(proj, ["init", "-q", "-b", "main"]);
  git(proj, ["config", "user.email", "t@example.com"]);
  git(proj, ["config", "user.name", "T"]);
  waypost(proj, ["bind", join(proj, "vault")]);
  waypost(proj, ["draft", "epic", "PS-1", "Epic", "--write"]);
  git(proj, ["add", "-A"]);
  git(proj, ["commit", "-qm", "base"]);
  return proj;
}

// ─── the record ────────────────────────────────────────────────────────

test("the trailer block is a trailer block, by git's own parser", () => {
  const msg = composeMessage("Do the thing", {
    harness: "codex", session: "s1", os: "darwin-27", story: "PS-1/story-x", coauthor: "A <a@example.com>",
  });
  const proj = mkdtempSync(join(tmpdir(), "waypost-t-"));
  const r = git(proj, ["interpret-trailers", "--parse"], { input: msg });
  const parsed = (r.stdout || "").trim().split("\n");
  assert.deepEqual(parsed, [
    "Waypost-Harness: codex",
    "Waypost-Session: s1",
    "Waypost-OS: darwin-27",
    "Waypost-Story: PS-1/story-x",
    "Co-Authored-By: A <a@example.com>",
  ], "git must see five trailers, not prose");
  assert.match(msg, /^Do the thing\n\n/, "the subject keeps its own paragraph");
});

test("each co-author is a trailer of its own", () => {
  const msg = composeMessage("x", { harness: "claude", session: "s", coauthor: "A <a@example.com>\nCo-Authored-By: B <b@example.com>\n" });
  assert.deepEqual(msg.split("\n").slice(-3), ["Co-Authored-By: A <a@example.com>", "Co-Authored-By: B <b@example.com>", ""]);
});

test("a message that already ends in trailers gains ours without breaking the block", () => {
  const msg = composeMessage("Subject\n\nSigned-off-by: X <x@example.com>", {
    harness: "claude", session: "s2",
  });
  const proj = mkdtempSync(join(tmpdir(), "waypost-t2-"));
  const parsed = (git(proj, ["interpret-trailers", "--parse"], { input: msg }).stdout || "").trim().split("\n");
  assert.deepEqual(parsed, ["Signed-off-by: X <x@example.com>", "Waypost-Harness: claude", "Waypost-Session: s2"]);
});

// D-2: git's own rule is "last paragraph, preceded by a blank line, entirely
// trailer lines" — a message whose last line LOOKS like a trailer but has no
// blank line before it (a Claude-style `Body\nCo-Authored-By: …`) is NOT a
// trailer block by that rule, so ours must open a new paragraph rather than
// merging into it, or git drops the whole lot.
test("a multi-line body ending in a trailer-shaped line with no blank line before it still gets a clean trailer block", () => {
  const msg = composeMessage("Fix the thing\nFixes: #123", { harness: "claude", session: "s3" });
  const proj = mkdtempSync(join(tmpdir(), "waypost-t3-"));
  const parsed = (git(proj, ["interpret-trailers", "--parse"], { input: msg }).stdout || "").trim().split("\n");
  assert.deepEqual(parsed, ["Waypost-Harness: claude", "Waypost-Session: s3"],
    "the fake trailer-shaped body line must not swallow ours into one broken paragraph");
});

test("a Claude-style body ending in Co-Authored-By with no blank line before it still gets a clean trailer block", () => {
  const msg = composeMessage("Body\nCo-Authored-By: X <x@e.com>", { harness: "claude", session: "s4" });
  const proj = mkdtempSync(join(tmpdir(), "waypost-t4-"));
  const parsed = (git(proj, ["interpret-trailers", "--parse"], { input: msg }).stdout || "").trim().split("\n");
  assert.deepEqual(parsed, ["Waypost-Harness: claude", "Waypost-Session: s4"],
    "our trailers must land as their own recognised block, not merge into the un-blank-separated line above");
});

test("our trailers are read back whatever the message's last paragraph looks like", () => {
  const proj = mkdtempSync(join(tmpdir(), "waypost-t5-"));
  const ours = ["Waypost-Harness: claude", "Waypost-Session: s5"];
  for (const [subject, before] of [
    ["Fix it\n\n    npm test", []],
    ["Fix it\n\n  Fixes: #1\nRefs: #2", []],
    ["Fix it\n\nRefs: #2\n  and #3", ["Refs: #2 and #3"]],
    ["Fix it\n\nRefs: #2\n\u00a0not a space to git", []],
    ["\n\nRefs: #2", []],
  ]) {
    const clean = git(proj, ["stripspace"], { input: composeMessage(subject, { harness: "claude", session: "s5" }) }).stdout;
    const parsed = git(proj, ["interpret-trailers", "--parse"], { input: clean }).stdout.trim().split("\n");
    assert.deepEqual(parsed, [...before, ...ours], JSON.stringify(subject));
  }
});

test("commit records harness, session and story; log reads them back", () => {
  const proj = repo();
  waypost(proj, ["draft", "story", "PS-1", "First", "--write"]);
  waypost(proj, ["commit", "-m", "Open the first story", "--story", "PS-1/story-first", "--all"],
    { harness: "codex", session: "codex-1" });

  const body = git(proj, ["log", "-1", "--format=%B"]).stdout;
  assert.match(body, /^Waypost-Harness: codex$/m);
  assert.match(body, /^Waypost-Session: codex-1$/m);
  assert.match(body, /^Waypost-Story: PS-1\/story-first$/m);

  const rows = JSON.parse(waypost(proj, ["log", "--json"]).stdout);
  assert.equal(rows[0].harness, "codex");
  assert.equal(rows[0].story, "PS-1/story-first");
  assert.match(waypost(proj, ["log", "--harness", "codex"]).stdout, /Open the first story/);
  assert.match(waypost(proj, ["log", "--harness", "cursor"]).stdout, /no commits match/,
    "a filter that matches nothing says so rather than showing everything");
});

test("osTag is <platform>-<major>; commit writes it, git reads it, log filters and reports it", () => {
  assert.match(osTag(), /^[a-z0-9]+-\d+$/);
  const proj = repo();
  waypost(proj, ["draft", "story", "PS-1", "First", "--write"]);
  waypost(proj, ["commit", "-m", "Tagged change", "--all"], { harness: "codex", session: "codex-1" });
  assert.equal(git(proj, ["log", "-1", "--format=%(trailers:key=Waypost-OS,valueonly)"]).stdout.trim(), osTag());
  assert.match(git(proj, ["interpret-trailers", "--parse"], { input: git(proj, ["log", "-1", "--format=%B"]).stdout }).stdout,
    new RegExp(`^Waypost-OS: ${osTag()}$`, "m"));
  assert.equal(JSON.parse(waypost(proj, ["log", "--json"]).stdout)[0].os, osTag());
  assert.match(waypost(proj, ["log", "--os", osTag().split("-")[0]]).stdout, /Tagged change/);
  assert.match(waypost(proj, ["log", "--os", "win32x"]).stdout, /no commits match/);
  // a hand-made commit with Harness/Session but no OS is still tagged
  writeFileSync(join(proj, "h.txt"), "x\n"); git(proj, ["add", "h.txt"]);
  git(proj, ["commit", "-qm", "Hand\n\nWaypost-Harness: x\nWaypost-Session: y"]);
  const out = waypost(proj, ["log"]).stdout;
  assert.match(out, /Hand/); assert.match(out, /1 of the last 3 commits carry no waypost trailers/);
});

test("a signature git is told to check does not get into what log, brief and diff-refs read", () => {
  const proj = repo();
  const at = "T <t@example.com> 1700000000 +0000", by = "Other <other@example.com> 1700000100 +0000";
  const signed = (who, parent, subject) => git(proj, ["hash-object", "-t", "commit", "-w", "--stdin"], { input: `tree ${git(proj, ["write-tree"]).stdout.trim()}\nparent ${parent}\n`
    + `author ${who}\ncommitter ${who}\ngpgsig -----BEGIN SSH SIGNATURE-----\n AAAA\n -----END SSH SIGNATURE-----\n\n${subject}\n\nWaypost-Harness: h\nWaypost-Session: s\n` }).stdout.trim();
  const mine = signed(at, git(proj, ["rev-parse", "HEAD"]).stdout.trim(), "Mine, signed");
  writeFileSync(join(proj, "vault", "note.md"), "x\n"); git(proj, ["add", "vault/note.md"]);
  git(proj, ["update-ref", "HEAD", signed(by, mine, "Theirs, signed")]);
  git(proj, ["config", "log.showSignature", "true"]);
  assert.match(git(proj, ["log", "-1", "--format=%h"]).stdout, /signature/i, "git prints what it found out before the line asked for");

  assert.deepEqual(JSON.parse(waypost(proj, ["log", "--json", "-n", "2"]).stdout).map((r) => [r.subject, r.harness]), [["Theirs, signed", "h"], ["Mine, signed", "h"]]);
  assert.deepEqual(vaultChanges(join(proj, "vault")).facts, { since: mine, count: 1 });
  assert.equal(lastCommitMs(proj), 1700000100000);
  const changed = JSON.parse(waypost(proj, ["diff-refs", "--since", "2000-01-01", "--json"]).stdout);
  assert.doesNotMatch(JSON.stringify(changed), /signature/i);
});

test("log counts commits without waypost trailers before its filter, so a filtered view still names them", () => {
  const proj = repo();
  waypost(proj, ["draft", "story", "PS-1", "First", "--write"]);
  waypost(proj, ["commit", "-m", "Tagged change", "--all"], { harness: "codex", session: "codex-1" });
  writeFileSync(join(proj, "plain.txt"), "x\n"); git(proj, ["add", "plain.txt"]); git(proj, ["commit", "-qm", "Plain git commit"]);
  const filtered = waypost(proj, ["log", "--harness", "codex"]).stdout;
  assert.match(filtered, /Tagged change/); assert.doesNotMatch(filtered, /Plain git commit/);
  assert.match(filtered, /2 of the last 3 commits carry no waypost trailers/, "the base and the plain commit are untagged");
  assert.match(waypost(proj, ["log", "--harness", "cursor"]).stdout, /no commits match[\s\S]*2 of the last 3 commits carry no waypost trailers/);
});
test("log groups only adjacent raw base metadata and preserves per-commit audit details", () => {
  const proj = repo();
  const base = { date: "2026-01-02", harness: "codex", provider: "openai", os: "linux-6" };
  const rows = [
    { ...base, subject: "First  detailed · change " + "full subject ".repeat(20).trim(), story: "PS-1/story-one", tasks: ["EXT-12", "QA-1"], author: "Ada" },
    { ...base, subject: "Second change", story: "PS-1/story-two", tasks: ["EXT-123", "QA-1"], author: "Boris" },
    { ...base, provider: "other", subject: "Boundary B" },
    { ...base, subject: "Return to A", story: "PS-1/story-three" },
    { ...base, date: "2026-01-03", harness: "date-test", subject: "Date one" },
    { ...base, date: "2026-01-04", harness: "date-test", subject: "Date two" },
    { ...base, date: "2026-01-05", subject: "Harness one" },
    { ...base, date: "2026-01-05", harness: "claude", subject: "Harness two" },
    { ...base, date: "2026-01-06", harness: "qwen", provider: "", subject: "Provider empty" },
    { ...base, date: "2026-01-06", harness: "qwen", subject: "Provider set" },
    { ...base, date: "2026-01-07", harness: "qwen", os: "", subject: "OS empty" },
    { ...base, date: "2026-01-07", harness: "qwen", subject: "OS set" },
    { ...base, date: "2026-01-08", harness: "", subject: "Missing harness" },
    { ...base, date: "2026-01-08", harness: "—", subject: "Rendered harness collision" },
    { ...base, date: "2026-01-09", provider: "a · b", os: "c", subject: "Tuple collision one" },
    { ...base, date: "2026-01-09", provider: "a", os: "b · c", subject: "Tuple collision two" },
  ];
  for (const [i, row] of rows.slice().reverse().entries()) {
    const trailers = [
      ...(row.harness ? [`Waypost-Harness: ${row.harness}`] : []),
      `Waypost-Session: fixture-${i}`,
      ...(row.provider ? [`Waypost-Provider: ${row.provider}`] : []),
      ...(row.os ? [`Waypost-OS: ${row.os}`] : []),
      ...(row.story ? [`Waypost-Story: ${row.story}`] : []),
      ...(row.tasks || []).map(task => `Waypost-Task: ${task}`),
    ];
    const r = git(proj, ["commit", "--allow-empty", "-qm", row.subject + "\n\n" + trailers.join("\n")], {
      env: { ...ambientEnv(), GIT_AUTHOR_NAME: row.author || "T", GIT_AUTHOR_EMAIL: "t@example.com",
        GIT_AUTHOR_DATE: row.date + "T12:00:00+00:00", GIT_COMMITTER_DATE: row.date + "T12:00:00+00:00" },
    });
    assert.equal(r.status, 0, r.stderr);
  }
  const n = String(rows.length);
  const jsonBytes = waypost(proj, ["log", "--json", "-n", n]).stdout;
  const records = JSON.parse(jsonBytes);
  assert.deepEqual(records.map(row => row.subject), rows.map(row => row.subject));
  for (const [i, row] of rows.entries()) {
    const { date, harness, provider, os, story, tasks } = records[i];
    assert.deepEqual({ date, harness, provider, os, story, tasks },
      { date: row.date, harness: row.harness, provider: row.provider, os: row.os, story: row.story || "", tasks: row.tasks || [] });
  }
  assert.deepEqual(records.map(row => row.sha), git(proj, ["log", "-n" + n, "--format=%h"]).stdout.trim().split("\n"));
  assert.equal(records[0].author, "Ada"); assert.equal(records[1].author, "Boris");
  assert.notEqual(records[0].session, records[1].session, "grouping does not assert a shared session/author");
  const legacy = row => `${row.sha}  ${row.date}  ${[row.harness || "—", row.provider || null, row.os || null, row.story || null, ...row.tasks].filter(Boolean).join(" · ").padEnd(44)} ${row.subject}\n`;
  const detail = row => `  ${row.sha}  ${[row.story || null, ...row.tasks].filter(Boolean).join(" · ")} ${row.subject}\n`;
  const heading = "2026-01-02  codex · openai · linux-6 [2 commits]\n";
  const human = waypost(proj, ["log", "-n", n]).stdout;
  assert.equal(human, heading + records.slice(0, 2).map(detail).join("") + records.slice(2).map(legacy).join(""),
    "every row keeps its exact values/order; only the first adjacent pair shares a header");
  assert.ok(human.length < records.map(legacy).join("").length);
  assert.equal(waypost(proj, ["log", "-n", "1"]).stdout, legacy(records[0]), "singleton keeps legacy bytes");
  assert.equal(waypost(proj, ["log", "-n", "2"]).stdout, heading + records.slice(0, 2).map(detail).join(""));
  assert.equal(waypost(proj, ["log", "--provider", "other", "-n", n]).stdout, legacy(records[2]));
  assert.equal(waypost(proj, ["log", "--task", "EXT-12", "-n", n]).stdout, legacy(records[0]), "task match stays exact");
  const selected = [records[0], records[1], records[3]];
  const selectedText = "2026-01-02  codex · openai · linux-6 [3 commits]\n" + selected.map(row => {
    const tag = [row.story || null, ...row.tasks].filter(Boolean).join(" · ");
    return `  ${row.sha}  ${tag ? tag + " " : ""}${row.subject}\n`;
  }).join("");
  assert.equal(waypost(proj, ["log", "--provider", "openai", "--story", "PS-1/story", "-n", n]).stdout, selectedText,
    "adjacency is evaluated after filtering, without sorting");
  assert.equal(waypost(proj, ["log", "--harness", "not-present", "-n", n]).stdout, "no commits match\n");
  assert.equal(waypost(proj, ["log", "--json", "-n", n]).stdout, jsonBytes, "human rendering never changes JSON");
});

test("filtered log pages a pinned history, terminates safely and preserves the audit window", () => {
  const source = readFileSync(join(REPO, "scripts", "commit.mjs"), "utf8");
  const start = source.indexOf("function log(argv) {");
  const body = source.slice(start, source.indexOf("\n}\n", start) + 2);
  assert.ok(body.startsWith("function log(argv) {") && body.endsWith("}"));
  const oid = "a".repeat(40), NL = String.fromCharCode(10), US = String.fromCharCode(31);
  const record = (i, extra = {}) => ({ sha: i.toString(16).padStart(7, "0"), author: "A", date: "2026-01-02",
    subject: "Change " + i, harness: "other", session: "s" + i, story: "PS-1/story-x", provider: "vendor", os: "linux-6", tasks: [], ...extra });
  const encode = rows => rows.map(row => [row.sha, row.author, row.date, row.subject, row.harness, row.session,
    row.story, row.provider, row.os, row.tasks.join(",")].join(US)).join(NL);
  const run = (records, args, settings = {}) => {
    const calls = []; let stdout = "", error = null, head = settings.oid || oid;
    const git = (argv, opts = {}) => {
      calls.push({ argv, opts });
      if (argv[0] === "rev-parse") return settings.pinError || { status: 0, stdout: head + NL };
      assert.equal(argv[0], "log");
      const size = Number(argv.find(value => value.startsWith("-n")).slice(2));
      const skipped = argv.find(value => value.startsWith("--skip="));
      const skip = skipped ? Number(skipped.slice(7)) : 0;
      if (skipped) {
        assert.deepEqual(argv.slice(-2), [settings.oid || oid, "--"], "every page uses the original OID even after HEAD moves");
        assert.ok(Number.isInteger(size) && size >= 1 && size <= 200); assert.equal(opts.maxBuffer, 1024 * 1024);
      } else assert.equal(opts.maxBuffer, undefined, "unfiltered queries keep their existing helper options");
      head = "b".repeat(head.length);
      if (settings.failAt === skip) return settings.failure;
      if (settings.overflowAbove != null && size > settings.overflowAbove
        && (settings.overflowFrom == null || skip >= settings.overflowFrom)) {
        return { status: settings.overflowStatus ?? null, error: { code: "ENOBUFS" },
          stdout: encode([record(999999, { harness: "wanted", subject: "TRUNCATED MATCH" })]) };
      }
      return { status: 0, stdout: encode(records.slice(skip, skip + size)) };
    };
    const die = message => { throw new Error(message); };
    try { Function("git", "die", "process", "return (" + body + ")")(git, die, { stdout: { write: value => { stdout += value; } } })(args); }
    catch (e) { error = e; }
    return { calls, stdout, error, offsets: calls.filter(c => c.argv[0] === "log").map(c => Number((c.argv.find(v => v.startsWith("--skip=")) || "--skip=0").slice(7))) };
  };
  const history = Array.from({ length: 450 }, (_, i) => record(i + 1, i < 2 ? { harness: "", session: "" } : {}));
  history[210] = record(211, { harness: "wanted", tasks: ["EXT-12"] });
  history[405] = record(406, { harness: "wanted", tasks: ["EXT-123"] });
  const found = run(history, ["--harness", "wanted", "-n", "2", "--json"]);
  assert.equal(found.error, null); assert.deepEqual(found.offsets, [0, 200, 400]);
  assert.deepEqual(JSON.parse(found.stdout).map(row => row.sha), [history[210].sha, history[405].sha]);
  assert.equal(found.calls.filter(c => c.argv[0] === "rev-parse").length, 1);
  const human = run(history, ["--harness", "wanted", "-n", "2"]);
  assert.ok(human.stdout.includes("2 of the last 2 commits carry no waypost trailers"), "only the original latest-n window is audited");
  const largerWindow = run(history, ["--harness", "wanted", "-n", "250"]);
  assert.equal(largerWindow.error, null);
  assert.ok(largerWindow.stdout.includes("2 of the last 250 commits"), "audit prefix is collected across page boundaries");
  const exactTask = run(history, ["--task", "EXT-12", "-n", "2", "--json"]);
  assert.deepEqual(JSON.parse(exactTask.stdout).map(row => row.sha), [history[210].sha], "partial result after exhaustion keeps exact task matching");
  const early = run([record(1, { harness: "wanted" }), record(2, { harness: "wanted" }), record(3, { harness: "wanted" }), ...history], ["--harness", "wanted", "-n", "2", "--json"]);
  assert.equal(early.error, null); assert.deepEqual(early.offsets, [0], "enough matches stop further reads");
  assert.equal(JSON.parse(early.stdout).length, 2, "a full page cannot overfill the requested match limit");
  for (const length of [0, 200, 400, 401]) {
    const none = run(history.slice(0, length).map(row => ({ ...row, harness: "other" })), ["--harness", "absent", "-n", "1", "--json"]);
    assert.equal(none.error, null); assert.deepEqual(JSON.parse(none.stdout), []);
    assert.deepEqual(none.offsets, Array.from({ length: Math.floor(length / 200) + 1 }, (_, i) => i * 200));
  }
  for (const failure of [
    { status: 128, stdout: "" }, { status: null, signal: "SIGTERM", stdout: "" },
    { status: null, error: { code: "ETIMEDOUT" }, stdout: "" },
    { status: null, error: { code: "ENOBUFS" }, stdout: "truncated" },
    { status: 0, error: { code: "ENOBUFS" }, stdout: encode(history.slice(200, 201)) },
  ]) {
    const bad = run([record(1, { harness: "wanted" }), ...history], ["--harness", "wanted", "-n", "2", "--json"], { failAt: 200, failure });
    assert.ok(bad.error);
    if (failure.error?.code === "ENOBUFS") {
      const attempts = bad.calls.filter(c => c.argv[0] === "log");
      assert.deepEqual(bad.offsets, [0, ...Array(8).fill(200)]);
      assert.deepEqual(attempts.slice(1).map(c => Number(c.argv[1].slice(2))), [200, 100, 50, 25, 12, 6, 3, 1]);
    } else assert.deepEqual(bad.offsets, [0, 200], "non-buffer errors are not retried");
    assert.equal(bad.stdout, "", "a later-page error cannot publish partial matches");
  }
  for (const overflowStatus of [null, 0]) {
    const smaller = run(history, ["--harness", "wanted", "-n", "2", "--json"], { overflowAbove: 50, overflowStatus });
    assert.equal(smaller.error, null);
    assert.deepEqual(smaller.offsets, [0, 0, 0, 50, 100, 150, 200, 250, 300, 350, 400]);
    assert.deepEqual(JSON.parse(smaller.stdout).map(row => row.sha), [history[210].sha, history[405].sha], "truncated matching output is never parsed");
    const later = run(history, ["--harness", "wanted", "-n", "2", "--json"], { overflowAbove: 50, overflowFrom: 200, overflowStatus });
    assert.equal(later.error, null);
    assert.deepEqual(later.offsets, [0, 200, 200, 200, 250, 300, 350, 400]);
    assert.deepEqual(JSON.parse(later.stdout).map(row => row.sha), [history[210].sha, history[405].sha]);
  }
  const smallWindow = run(history, ["--harness", "wanted", "-n", "250"], { overflowAbove: 50 });
  assert.equal(smallWindow.error, null); assert.ok(smallWindow.stdout.includes("2 of the last 250 commits"));
  const sizeOne = run(history.slice(0, 5), ["--harness", "absent", "-n", "1", "--json"], { overflowAbove: 1 });
  assert.equal(sizeOne.error, null); assert.deepEqual(JSON.parse(sizeOne.stdout), []);
  assert.deepEqual(sizeOne.offsets, [...Array(8).fill(0), 1, 2, 3, 4, 5], "a full size-one page is not exhaustion");
  const tooLarge = run(history, ["--harness", "wanted", "-n", "1", "--json"], { overflowAbove: 0 });
  assert.ok(tooLarge.error); assert.equal(tooLarge.stdout, ""); assert.deepEqual(tooLarge.offsets, Array(8).fill(0));
  const unfilteredOverflow = run(history, ["-n", "200", "--json"], { failAt: 0, failure: { status: null, error: { code: "ENOBUFS" } } });
  assert.ok(unfilteredOverflow.error); assert.equal(unfilteredOverflow.calls.length, 1); assert.equal(unfilteredOverflow.stdout, "");
  const pinBad = run(history, ["--harness", "wanted"], { pinError: { status: 0, stdout: "not-a-commit" } });
  assert.ok(pinBad.error); assert.equal(pinBad.stdout, ""); assert.equal(pinBad.calls.length, 1);
  const sha256 = run(history, ["--harness", "wanted", "-n", "1", "--json"], { oid: "c".repeat(64) });
  assert.equal(sha256.error, null); assert.equal(JSON.parse(sha256.stdout)[0].sha, history[210].sha);
  for (const value of ["-1", "1.5", "NaN", "Infinity", "9007199254740992", "", " "]) {
    const invalid = run(history, ["-n", value, "--harness", "wanted"]);
    assert.ok(invalid.error?.message.includes("non-negative safe integer")); assert.equal(invalid.calls.length, 0);
  }
  assert.ok(run(history, ["-n"]).error);
  for (const args of [["-n", "0", "--json"], ["--harness", "wanted", "-n", "0", "--json"]]) {
    const zero = run(history, args); assert.equal(zero.error, null); assert.deepEqual(JSON.parse(zero.stdout), []);
    assert.equal(zero.calls.length, 1); assert.equal(zero.calls[0].argv[0], "log");
  }
  const unfiltered = run(history, ["-n", "2", "--json"]);
  assert.equal(unfiltered.error, null); assert.equal(unfiltered.calls.length, 1);
  assert.deepEqual(JSON.parse(unfiltered.stdout).map(row => row.sha), history.slice(0, 2).map(row => row.sha));
});

test("filtered log finds old matches across a real paged merge history", () => {
  const proj = repo(), hashes = []; let tick = 0;
  const commit = (message, saveHash = false) => {
    const date = new Date(Date.UTC(2026, 0, 1) + tick++ * 1000).toISOString();
    const r = git(proj, ["commit", "--allow-empty", "-qm", message], {
      env: { ...ambientEnv(), GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
    });
    assert.equal(r.status, 0, r.stderr);
    return saveHash ? git(proj, ["rev-parse", "--short", "HEAD"]).stdout.trim() : undefined;
  };
  hashes.push(commit("Deep oldest\n\nWaypost-Harness: deep\nWaypost-Session: deep-s\nWaypost-Task: EXT-12", true));
  hashes.push(commit("Deep newer\n\nWaypost-Harness: deep\nWaypost-Session: deep-s\nWaypost-Task: EXT-123", true));
  assert.equal(git(proj, ["checkout", "-qb", "side"]).status, 0);
  commit("Side one"); commit("Side two");
  assert.equal(git(proj, ["checkout", "-q", "main"]).status, 0);
  for (let i = 0; i < 205; i++) commit(`Recent ${i}`);
  const merged = git(proj, ["merge", "--no-ff", "-qm", "Merge side", "side"]); assert.equal(merged.status, 0, merged.stderr);
  const native = git(proj, ["log", "--format=%h"]).stdout.trim().split("\n");
  assert.ok(native.indexOf(hashes[1]) >= 200, "both matching commits lie beyond a complete page");
  const rows = JSON.parse(waypost(proj, ["log", "--harness", "deep", "-n", "2", "--json"]).stdout);
  assert.deepEqual(rows.map(row => row.sha), hashes.slice().reverse());
  const partial = JSON.parse(waypost(proj, ["log", "--harness", "deep", "-n", "3", "--json"]).stdout);
  assert.deepEqual(partial.map(row => row.sha), hashes.slice().reverse());
  const exact = JSON.parse(waypost(proj, ["log", "--task", "EXT-12", "-n", "1", "--json"]).stdout);
  assert.deepEqual(exact.map(row => row.sha), [hashes[0]]);
  const human = waypost(proj, ["log", "--harness", "deep", "-n", "2"]).stdout;
  assert.ok(human.includes("2 of the last 2 commits carry no waypost trailers"));
  const none = waypost(proj, ["log", "--harness", "absent", "-n", "2"]).stdout;
  assert.ok(none.startsWith("no commits match\n")); assert.ok(none.includes("2 of the last 2 commits"));
  for (const args of [["-n"], ["-n", "-1"], ["-n", "1.5"], ["-n", "Infinity"]]) {
    const bad = waypost(proj, ["log", ...args], { expectFail: true });
    assert.notEqual(bad.status, 0); assert.ok(bad.stderr.includes("non-negative safe integer")); assert.equal(bad.stdout, "");
  }
});

test("filtered log reduces an oversized page without enlarging the capture buffer", () => {
  const proj = repo();
  const commit = message => {
    const result = git(proj, ["commit", "--allow-empty", "-q", "-F", "-"], { input: message });
    assert.equal(result.status, 0, result.stderr);
  };
  for (let i = 0; i < 2; i++) commit(`Large old subject ${i} ` + "x".repeat(600 * 1024));
  for (let i = 0; i < 19; i++) commit(`Recent small ${i}`);
  commit("Wanted recent change\n\nWaypost-Harness: wanted\nWaypost-Session: overflow-test");
  const expected = git(proj, ["rev-parse", "--short", "HEAD"]).stdout.trim();
  const result = waypost(proj, ["log", "--harness", "wanted", "-n", "1", "--json"]);
  const rows = JSON.parse(result.stdout);
  assert.equal(rows.length, 1); assert.equal(rows[0].sha, expected);
  assert.equal(rows[0].subject, "Wanted recent change");
  assert.equal(result.stderr, "");
  const human = waypost(proj, ["log", "--harness", "wanted", "-n", "1"]).stdout;
  assert.ok(human.includes(expected) && human.includes("Wanted recent change"));
  assert.ok(!human.includes("Large old subject"), "failed-page content never reaches the report");
});

test("a story reference is resolved against the vault, so a typo cannot enter the record", () => {
  const proj = repo();
  waypost(proj, ["draft", "story", "PS-1", "Second", "--write"]);
  const cfg = JSON.parse(readFileSync(join(proj, ".waypost", "projectstore.json"), "utf8"));
  cfg.vault_path = join(proj, cfg.vault_path); // stored relative to the project; readConfig resolves it the same way
  assert.equal(storyRef(join(cfg.vault_path, "epics/PS-1/stories/story-second.md"), cfg), "PS-1/story-second");
  assert.equal(storyRef("story-second", cfg), "PS-1/story-second");

  writeFileSync(join(proj, "x.txt"), "x", "utf8");
  git(proj, ["add", "-A"]);
  const r = waypost(proj, ["commit", "-m", "m", "--story", "PS-9/nope"], { expectFail: true });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /no story matches/);
});

test("an external task id goes in its own Waypost-Task trailer, with or without a vault, and log matches it exactly", () => {
  // No vault: a bare repository is enough for the trailer.
  const bare = mkdtempSync(join(tmpdir(), "waypost-task-"));
  git(bare, ["init", "-q", "-b", "main"]);
  git(bare, ["config", "user.email", "t@example.com"]);
  git(bare, ["config", "user.name", "T"]);
  writeFileSync(join(bare, "a.txt"), "a\n"); git(bare, ["add", "-A"]);
  waypost(bare, ["commit", "-m", "Bare", "--task", "PROJ-123"]);
  assert.match(git(bare, ["log", "-1", "--format=%(trailers:key=Waypost-Task,valueonly)"]).stdout, /^PROJ-123$/m);

  // A bound vault with no such story: the id is not looked up, and repeats stay separate lines.
  const proj = repo();
  writeFileSync(join(proj, "b.txt"), "b\n"); git(proj, ["add", "b.txt"]);
  waypost(proj, ["commit", "-m", "Two tasks", "--task", "PROJ-123", "--task", "OPS-7"]);
  const lines = git(proj, ["log", "-1", "--format=%(trailers:key=Waypost-Task,valueonly)"]).stdout.trim().split("\n");
  assert.deepEqual(lines, ["PROJ-123", "OPS-7"]);

  assert.match(waypost(proj, ["log", "--task", "PROJ-123"]).stdout, /Two tasks/);
  assert.match(waypost(proj, ["log", "--task", "OPS-7"]).stdout, /Two tasks/);
  assert.match(waypost(proj, ["log", "--task", "PROJ-12"]).stdout, /no commits match/, "PROJ-12 is not PROJ-123");

  for (const bad of [["--task", "a b"], ["--task", "X".repeat(65)], ["--task", "A\x1fB"], ["--task"], ["--task", "--all"], ["--task=PROJ-9"]]) {
    writeFileSync(join(proj, "c.txt"), bad.join("|")); git(proj, ["add", "c.txt"]);
    const r = waypost(proj, ["commit", "-m", "bad", ...bad], { expectFail: true });
    assert.notEqual(r.status, 0, `${JSON.stringify(bad)} must be refused`);
    assert.match(r.stderr, /task id/);
  }
});

test("storyRefOf understands all three on-disk story shapes, and storyPathOf is its inverse (G-9)", () => {
  const vault = mkdtempSync(join(tmpdir(), "waypost-ref-"));
  const plain = join(vault, "epics", "E1", "stories", "s.md");
  const folderShaped = join(vault, "epics", "E1", "stories", "folder-shaped", "README.md");
  const standalone = join(vault, "epics", "E1", "story-standalone.md");
  mkdirSync(dirname(plain), { recursive: true });
  writeFileSync(plain, "---\ntype: story\n---\n", "utf8");
  mkdirSync(dirname(folderShaped), { recursive: true });
  writeFileSync(folderShaped, "---\ntype: story\n---\n", "utf8");
  writeFileSync(standalone, "---\ntype: story\n---\n", "utf8");

  assert.equal(storyRefOf(plain, vault), "E1/s", "epics/<E>/stories/<s>.md");
  assert.equal(storyRefOf(folderShaped, vault), "E1/folder-shaped", "epics/<E>/stories/<s>/README.md");
  assert.equal(storyRefOf(standalone, vault), "E1/story-standalone", "epics/<E>/story-<s>.md, standalone");

  // An already-shaped reference passes straight through once it is verified
  // to exist against the vault.
  assert.equal(storyRefOf("E1/s", vault), "E1/s");
  assert.equal(storyRefOf("E1/nope", vault), null, "a shape that resolves to nothing is not a reference");

  // …and the inverse recovers exactly the file each ref came from.
  assert.equal(storyPathOf("E1/s", vault), plain);
  assert.equal(storyPathOf("E1/folder-shaped", vault), folderShaped);
  assert.equal(storyPathOf("E1/story-standalone", vault), standalone);
});

test("the harness is taken from the environment the harness itself sets", () => {
  assert.equal(detectSessionHarness({ WAYPOST_HARNESS: "windsurf" }), "windsurf", "an explicit label wins");
  assert.equal(detectSessionHarness({ CLAUDECODE: "1" }), "claude");
  assert.equal(detectSessionHarness({ CURSOR_TRACE_ID: "abc" }), "cursor");
  assert.equal(detectSessionHarness({}), "unknown",
    "an unknown harness is recorded as unknown, never guessed");
});

// ─── claims ────────────────────────────────────────────────────────────

test("a story claimed by another live session blocks the commit until it is forced", () => {
  const proj = repo();
  waypost(proj, ["draft", "story", "PS-1", "Shared", "--write"]);
  waypost(proj, ["sessions", "--claim", "PS-1/story-shared"], { harness: "cursor", session: "cursor-9" });

  writeFileSync(join(proj, "a.txt"), "a", "utf8");
  git(proj, ["add", "-A"]);
  const blocked = waypost(proj, ["commit", "-m", "m", "--story", "PS-1/story-shared"],
    { harness: "claude", session: "claude-1", expectFail: true });
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /claimed by cursor-9 \(cursor/);

  waypost(proj, ["commit", "-m", "m", "--story", "PS-1/story-shared", "--force"],
    { harness: "claude", session: "claude-1" });
  assert.match(git(proj, ["log", "-1", "--format=%B"]).stdout, /Waypost-Story: PS-1\/story-shared/);
});

test("D-3: a claim from a device whose clock is hours behind blocks the commit once its counter has moved", () => {
  const proj = repo();
  waypost(proj, ["draft", "story", "PS-1", "Skewed", "--write"]);
  // The other device wrote its record itself, on its own clock — six hours back.
  const behind = () => new Date(Date.now() - 6 * 3600e3).toISOString();
  const started = behind(); // minted once per presence file, kept across beats — as beat() does
  // Inside a repository presence lives in the git common dir (ADR-0010).
  const presence = join(proj, ".git", "waypost", "vault", "presence");
  mkdirSync(presence, { recursive: true });
  const record = (seq) => writeFileSync(join(presence, "codex-7.json"), JSON.stringify({
    session: "codex-7", host: "otherbox", os: "win32-10", harness: "codex", seq, at: behind(), started_at: started,
    project_root: "C:\\work\\proj", claim: { story: "PS-1/story-skewed", at: behind() },
  }), "utf8");
  record(1);

  writeFileSync(join(proj, "a.txt"), "a", "utf8");
  git(proj, ["add", "-A"]);
  // First sight: a clock six hours behind is indistinguishable from a session
  // gone six hours ago, so this commit goes through — the documented limit.
  waypost(proj, ["commit", "-m", "first"], { harness: "claude", session: "claude-1" });

  // The other device keeps working: its counter moves, its clock stays wrong.
  record(2);
  writeFileSync(join(proj, "b.txt"), "b", "utf8");
  git(proj, ["add", "-A"]);
  const blocked = waypost(proj, ["commit", "-m", "second", "--story", "PS-1/story-skewed"],
    { harness: "claude", session: "claude-1", expectFail: true });
  assert.notEqual(blocked.status, 0, "the commit path itself persisted the first sight, so the moved counter is seen");
  assert.match(blocked.stderr, /claimed by codex-7 \(codex/);
});

test("`commit --all` never stages the machine-local .waypost/ — even in a project that never ran `doctor --fix`", () => {
  const proj = repo();
  // `bind` writes no .gitignore; only setup/doctor --fix do. Make sure nothing ignores it here.
  if (existsSync(join(proj, ".gitignore"))) unlinkSync(join(proj, ".gitignore"));
  waypost(proj, ["draft", "story", "PS-1", "Sweep", "--write"]);
  writeFileSync(join(proj, "a.txt"), "a", "utf8");
  // The commit path itself writes the presence cache (claimsOf, before staging).
  waypost(proj, ["commit", "-m", "sweep", "--all", "--story", "PS-1/story-sweep"], { harness: "claude", session: "claude-1" });
  const committed = git(proj, ["show", "--name-only", "--format=", "HEAD"]).stdout.split("\n").filter(Boolean);
  assert.ok(committed.includes("a.txt"), committed.join("\n"));
  assert.ok(!committed.some((f) => f.startsWith(".waypost/")),
    `one machine's clock stamps and config must not travel to every clone: ${committed.join(", ")}`);
  assert.ok(existsSync(join(proj, ".waypost", "state")), "the cache was written — the exclusion is what kept it out");
});

test("the story gate claims on plan and releases on close", () => {
  const proj = repo();
  waypost(proj, ["draft", "story", "PS-1", "Gated", "--write"]);
  const story = join(proj, "vault", "epics", "PS-1", "stories", "story-gated.md");

  waypost(proj, ["story", "plan", story, "--write"], { session: "claude-2" });
  let state = JSON.parse(waypost(proj, ["sessions", "--json"], { session: "claude-2" }).stdout);
  assert.deepEqual(state.claims.map((c) => c.story), ["PS-1/story-gated"],
    "opening a story announces it to every session on the vault");

  waypost(proj, ["story", "close", story, "--write"], { session: "claude-2" });
  state = JSON.parse(waypost(proj, ["sessions", "--json"], { session: "claude-2" }).stdout);
  assert.deepEqual(state.claims, [], "closing it hands the story back");
});

// Without WAYPOST_SESSION_ID or any terminal env var, bin/waypost falls back to
// deriving one from its own process.ppid — the real parent process here is
// this test file's node process, constant across every spawnSync below, so
// the derivation must land on the same id every time (G-1). Before the fix,
// each script bin/waypost spawned computed its OWN id from ITS OWN parent (bin/waypost
// itself, a different pid every call), so a story opened in one call was
// "claimed by a stranger" by the very next.
const TERMINAL_ENV_VARS = ["WAYPOST_SESSION_ID", "CLAUDE_CODE_SESSION_ID", "CLAUDE_SESSION_ID", "CODEX_SESSION_ID", "CODEX_THREAD_ID",
  "TERM_SESSION_ID", "ITERM_SESSION_ID", "TMUX_PANE", "WT_SESSION", "KITTY_WINDOW_ID", "SSH_TTY"];

function withoutSessionEnv(proj) {
  const env = { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO };
  for (const k of TERMINAL_ENV_VARS) delete env[k];
  return env;
}

test("with no WAYPOST_SESSION_ID and no terminal env, the derived session id is stable, and a story it opened does not block its own commit (G-1)", () => {
  const proj = repo();
  const bare = (args) => spawnSync(process.execPath, [Waypost, ...args], { encoding: "utf8", cwd: proj, env: withoutSessionEnv(proj) });

  const first = JSON.parse(bare(["sessions", "--json"]).stdout).session_id;
  const second = JSON.parse(bare(["sessions", "--json"]).stdout).session_id;
  assert.equal(first, second, "two separate waypost invocations from the same process derive the same id");

  waypost(proj, ["draft", "story", "PS-1", "Bare", "--write"]);
  const story = join(proj, "vault", "epics", "PS-1", "stories", "story-bare.md");
  const planned = bare(["story", "plan", story, "--write"]);
  assert.equal(planned.status, 0, planned.stderr);

  git(proj, ["add", "-A"]);
  const dry = bare(["commit", "-m", "x", "--story", "PS-1/story-bare", "--dry-run"]);
  assert.equal(dry.status, 0, `self-claim must not block its own commit:\n${dry.stderr}`);
  assert.doesNotMatch(dry.stderr || "", /is claimed by/);
});

test("commit --dry-run previews without touching the real index: pathspec, --tracked and --all", () => {
  const proj = repo();
  const staged = () => (git(proj, ["diff", "--cached", "--name-only"]).stdout || "").split("\n").filter(Boolean);
  writeFileSync(join(proj, "t.txt"), "1\n");
  git(proj, ["add", "t.txt"]);
  git(proj, ["commit", "-qm", "t"]);
  writeFileSync(join(proj, "t.txt"), "2\n");          // tracked, modified
  writeFileSync(join(proj, "a.txt"), "new\n");        // untracked
  writeFileSync(join(proj, "b.txt"), "pre-staged\n"); // already in the index before the preview
  git(proj, ["add", "b.txt"]);

  for (const [mode, expected, absent = []] of [
    // Explicit paths are what this session says is its own: b.txt, staged
    // before (by someone else, as far as this command knows), stays out.
    [["--", "a.txt"], ["a.txt"], ["b.txt"]],
    [["--tracked"], ["t.txt", "b.txt"]],
    [["--all"], ["a.txt", "b.txt", "t.txt"]],
  ]) {
    const r = waypost(proj, ["commit", "--dry-run", "-m", "x", ...mode]);
    const listed = (r.stdout.split("--- would commit ---")[1] || "").split("\n").map((l) => l.trim()).filter(Boolean);
    for (const f of expected) assert.ok(listed.includes(f), `${mode.join(" ")}: ${f} missing from ${JSON.stringify(listed)}`);
    for (const f of absent) assert.ok(!listed.includes(f), `${mode.join(" ")}: ${f} must not be listed`);
    assert.deepEqual(staged(), ["b.txt"], `${mode.join(" ")}: the real index must be exactly as it was`);
  }
});

// ─── derived views under merge ─────────────────────────────────────────

test("two branches that both add a story merge without a conflict in the board", () => {
  const proj = repo();
  waypost(proj, ["doctor", "--fix"]);
  assert.match(readFileSync(join(proj, ".gitattributes"), "utf8"), /vault\/kanban\.md merge=waypost-derived/);
  assert.ok(!existsSync(join(proj, "vault", ".git")),
    "a vault inside the repository must not be turned into a nested repository");
  git(proj, ["add", "-A"]);
  git(proj, ["commit", "-qm", "wire the merge driver"]);

  git(proj, ["checkout", "-qb", "a"]);
  waypost(proj, ["draft", "story", "PS-1", "From claude", "--write"]);
  waypost(proj, ["commit", "-m", "story a", "--all"], { harness: "claude", session: "s-a" });

  git(proj, ["checkout", "-q", "main"]);
  git(proj, ["checkout", "-qb", "b"]);
  waypost(proj, ["draft", "story", "PS-1", "From codex", "--write"]);
  waypost(proj, ["commit", "-m", "story b", "--all"], { harness: "codex", session: "s-b" });

  const merged = waypost(proj, ["merge", "a"], { harness: "codex", session: "s-b" });
  assert.match(merged.stdout, /recorded [0-9a-f]+/, "the merge is committed through the protocol");

  const board = git(proj, ["show", "HEAD:vault/kanban.md"]).stdout;
  assert.ok(!board.includes("<<<<<<<"), "a generated file must never reach a human as a conflict");
  assert.match(board, /From claude/);
  assert.match(board, /From codex/, "and the merge commit's board holds BOTH sides' stories");

  const findings = JSON.parse(waypost(proj, ["doctor", "--vault", "--json"]).stdout);
  assert.ok(!findings.some((f) => f.check === "kanban" && f.level === "issue"),
    "…so doctor has nothing to say about the board afterwards");
});

test("merge stages the merge result and the re-derived views, never a stray uncommitted file (G-8)", () => {
  const proj = repo();
  waypost(proj, ["doctor", "--fix"]);
  git(proj, ["add", "-A"]);
  git(proj, ["commit", "-qm", "wire the merge driver"]);

  git(proj, ["checkout", "-qb", "a"]);
  waypost(proj, ["draft", "story", "PS-1", "From claude", "--write"]);
  waypost(proj, ["commit", "-m", "story a", "--all"], { harness: "claude", session: "s-a" });

  git(proj, ["checkout", "-q", "main"]);
  git(proj, ["checkout", "-qb", "b"]);
  waypost(proj, ["draft", "story", "PS-1", "From codex", "--write"]);
  waypost(proj, ["commit", "-m", "story b", "--all"], { harness: "codex", session: "s-b" });

  // Work in progress on branch "b", unrelated to the merge — exactly what a
  // bare `--all` inside merge() used to sweep into the merge commit (G-8).
  writeFileSync(join(proj, "wip.txt"), "not part of the merge\n", "utf8");

  const merged = waypost(proj, ["merge", "a"], { harness: "codex", session: "s-b" });
  assert.match(merged.stdout, /recorded [0-9a-f]+/, merged.stderr);

  assert.match(git(proj, ["status", "--porcelain"]).stdout, /^\?\? wip\.txt$/m,
    "the stray file is still untracked — merge never staged it");
  const committed = git(proj, ["show", "--name-only", "--format=", "HEAD"]).stdout;
  assert.ok(!committed.includes("wip.txt"), "…and it did not enter the merge commit itself");
});

test("doctor reports the merge driver, and repairs a stale one", () => {
  const proj = repo();
  let findings = JSON.parse(waypost(proj, ["doctor", "--install", "--json"]).stdout);
  assert.ok(findings.some((f) => f.check === "merge-driver"), "an unwired repo is reported");

  const fixed = waypost(proj, ["doctor", "--fix"]);
  // B-3/D-4/O-3: spawnSync(cmd, args, { shell: true }) is deprecated on this
  // Node (25.6.1) and prints DEP0190 straight into `waypost setup`'s own
  // output — the first command a new user runs.
  assert.doesNotMatch(fixed.stderr, /DEP0190/, "the args-array-plus-shell deprecation warning must not surface");
  findings = JSON.parse(waypost(proj, ["doctor", "--install", "--json"]).stdout);
  assert.ok(!findings.some((f) => f.check === "merge-driver"), "…and wired once, it stays quiet");

  git(proj, ["config", "merge.waypost-derived.driver", "some-old-command %A"]);
  findings = JSON.parse(waypost(proj, ["doctor", "--install", "--json"]).stdout);
  const drift = findings.find((f) => f.check === "merge-driver");
  assert.ok(drift, "a driver from another version is worse than none — git calls it and it fails");
  assert.match(drift.message, /expected:/);
  waypost(proj, ["doctor", "--fix"]);
  const driver = git(proj, ["config", "--get", "merge.waypost-derived.driver"]).stdout.trim();
  assert.match(driver, /(waypost merge-derived|merge-derived\.mjs) %A %O %B %P/);
  // Never the running interpreter's own path: it pins a version
  // (…/node/25.6.1/bin/node) that the next package upgrade removes, and .git/config
  // outlives it. Same reason the plugin path is only a fallback.
  assert.ok(!driver.includes(process.execPath),
    `the driver must not hard-code this interpreter: ${driver}`);
});

test("the merge driver refuses a file it cannot tell for a derived view", () => {
  const proj = repo();
  const r = spawnSync(process.execPath, [join(REPO, "scripts", "merge-derived.mjs"), join(proj, "README.md")], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
  });
  assert.notEqual(r.status, 0, "a file that is not a derived view leaves the conflict for a human");
  assert.match(r.stderr, /not a derived view/);
});

// ─── WP-18: the vault path as Windows spells it ────────────────────────

// The fixtures are real directories; what changes is only how the vault path
// is spelled — with `/` as POSIX hands it over, and with `\` as Windows does.
const winSpelled = (p) => p.split("/").join(String.fromCharCode(92));

function withProject(proj, fn) {
  const prev = process.env.WAYPOST_PROJECT_DIR;
  process.env.WAYPOST_PROJECT_DIR = proj;
  try { return fn(); } finally {
    if (prev === undefined) delete process.env.WAYPOST_PROJECT_DIR; else process.env.WAYPOST_PROJECT_DIR = prev;
  }
}

test("a lease another session holds is found over a staged vault file, on either spelling of the vault path (WP-18)", () => {
  const proj = repo();
  const vault = join(proj, "vault");
  waypost(proj, ["lease", join(vault, "epics", "PS-1", "epic.md")], { harness: "codex", session: "other" });
  // Staged paths come from `git diff --cached --name-only`: repo-relative,
  // always with "/". Leases are vault-relative. Mapping one onto the other is
  // what the vault's own prefix is for — and on Windows that prefix never
  // matched, so `waypost commit` stopped seeing any collision at all.
  const staged = ["vault/epics/PS-1/epic.md"];
  withProject(proj, () => {
    for (const vault_path of [vault, winSpelled(vault)]) {
      const hits = leasesOverStaged(staged, { vault_path }, "me");
      assert.equal(hits.length, 1, `a live lease from another session must surface for ${vault_path}`);
      assert.equal(hits[0].session, "other");
    }
  });
});

function driver(proj, view, files) {
  const tmp = mkdtempSync(join(tmpdir(), "waypost-md-"));
  for (const [f, text] of Object.entries(files)) writeFileSync(join(tmp, f), text, "utf8");
  const r = spawnSync(process.execPath,
    [join(REPO, "scripts", "merge-derived.mjs"), join(tmp, "A"), join(tmp, "O"), join(tmp, "B"), join("vault", view)],
    { encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO } });
  return { r, result: readFileSync(join(tmp, "A"), "utf8"), leftovers: readdirSync(tmp).filter((f) => !["A", "O", "B"].includes(f)) };
}

test("the merge driver keeps our side of a whole generated view and writes nothing else (WP-15)", () => {
  const proj = repo();
  for (const view of ["kanban.md", "graph.md", "code-map.md"]) {
    const before = existsSync(join(proj, "vault", view)) ? readFileSync(join(proj, "vault", view), "utf8") : null;
    const { r, result } = driver(proj, view, { A: "ours\n", O: "base\n", B: "theirs\n" });
    assert.equal(r.status, 0, `${view}: ${r.stderr}${r.stdout}`);
    assert.match(r.stderr, /kept our/);
    assert.equal(result, "ours\n", `${view}: the result is our side, untouched`);
    const after = existsSync(join(proj, "vault", view)) ? readFileSync(join(proj, "vault", view), "utf8") : null;
    assert.equal(after, before, `${view}: the worktree file is never written`);
  }
});

const INDEX = (prose, rows, tail = "") => `# ADRs\n\n${prose}\n\n## Index\n\n| File | Title | Status | Date |\n|------|-------|--------|------|\n${rows.map((r) => `| [${r}](./${r}.md) | ${r} | proposed | 2026-11-06 |`).join("\n")}${rows.length ? "\n" : ""}\n${tail}footer\n`;

test("a folder index README: the humans' prose is merged three-way, the table is ours (WP-15)", () => {
  const proj = repo();
  const { r, result, leftovers } = driver(proj, join("adr", "README.md"), {
    O: INDEX("Process step one.", ["a"]),
    A: INDEX("Process step one.", ["a", "ours-adr"]),
    B: INDEX("Process step one, reworded.", ["a", "theirs-adr"], "A note at the end.\n"),
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(result, /Process step one, reworded\./, "their prose edit survives");
  assert.match(result, /A note at the end\./, "their prose after the table survives");
  assert.match(result, /ours-adr/, "the table is ours…");
  assert.doesNotMatch(result, /theirs-adr/, "…not a merge of two tables (reconcile rebuilds it)");
  assert.deepEqual(leftovers, [], "no temp files left beside %A");
});

test("a folder index README that starts with its table round-trips byte for byte (WP-15)", () => {
  const proj = repo();
  const t = "| File | Title | Status | Date |\n|------|-------|--------|------|\n| [a](./a.md) | a | proposed | 2026-11-06 |\n";
  const { r, result } = driver(proj, join("adr", "README.md"), { O: t + "x\n", A: t + "x\n", B: t + "y\n" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(result, t + "y\n");
});

test("a folder index README whose prose conflicts is left to a human with markers (WP-15)", () => {
  const proj = repo();
  const { r, result } = driver(proj, join("adr", "README.md"), {
    O: INDEX("Step.", ["a"]), A: INDEX("Our step.", ["a"]), B: INDEX("Their step.", ["a"]),
  });
  assert.equal(r.status, 1);
  assert.match(result, /<<<<<<< ours[\s\S]*Our step\.[\s\S]*Their step\.[\s\S]*>>>>>>> theirs/);
});

test("a README that is not a layout folder's index is merged as plain text, never one side (WP-15)", () => {
  const proj = repo();
  const view = join("research", "topic", "README.md");
  let { r, result } = driver(proj, view, { O: "one\ntwo\nthree\n", A: "ONE\ntwo\nthree\n", B: "one\ntwo\nTHREE\n" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(result, "ONE\ntwo\nTHREE\n", "both edits kept, as git would");
  ({ r, result } = driver(proj, view, { O: "x\n", A: "ours\n", B: "theirs\n" }));
  assert.equal(r.status, 1);
  assert.match(result, /<<<<<<< ours/, "a conflict carries markers, not our side silently");
});

// WP-15, seen 2026-09-23: the driver regenerated into the worktree in the
// middle of a sequence, and the third commit of a cherry-pick was refused as a
// "local change". Every sequencer git has: cherry-pick, rebase, merge.
function diverged() {
  const proj = repo();
  waypost(proj, ["doctor", "--fix"]);
  // This checkout's driver, not whatever `waypost` is on PATH.
  git(proj, ["config", "merge.waypost-derived.driver", `"${process.execPath}" "${join(REPO, "scripts", "merge-derived.mjs")}" %A %O %B %P`]);
  git(proj, ["add", "-A"]);
  git(proj, ["commit", "-qm", "wire the merge driver"]);
  const base = git(proj, ["rev-parse", "HEAD"]).stdout.trim();
  git(proj, ["checkout", "-qb", "b"]);
  for (const t of ["Alpha", "Beta", "Gamma"]) {
    waypost(proj, ["draft", "story", "PS-1", t, "--write"]);
    git(proj, ["add", "-A"]);
    git(proj, ["commit", "-qm", `story ${t}`]);
  }
  git(proj, ["checkout", "-q", "main"]);
  waypost(proj, ["draft", "story", "PS-1", "Main", "--write"]);
  git(proj, ["add", "-A"]);
  git(proj, ["commit", "-qm", "story Main"]);
  return { proj, base };
}

// git as a user runs it: no WAYPOST_* from the suite's own environment.
const userGit = (proj, args) => git(proj, args, { env: ambientEnv() });
for (const [how, run] of [
  ["cherry-pick of a range", (proj) => userGit(proj, ["cherry-pick", "main..b"])],
  ["rebase", (proj) => { userGit(proj, ["checkout", "-q", "b"]); return userGit(proj, ["rebase", "main"]); }],
  ["merge", (proj) => userGit(proj, ["merge", "--no-edit", "b"])],
]) {
  test(`a ${how} whose commits regenerate the board completes with the driver on, and the worktree is clean (WP-15)`, () => {
    const { proj } = diverged();
    const r = run(proj);
    assert.equal(r.status, 0, `${how}: ${r.stderr}${r.stdout}`);
    assert.match(r.stderr, /merge-derived: kept our kanban\.md/, `${how}: the driver really ran`);
    assert.equal(git(proj, ["status", "--porcelain"]).stdout, "", `${how}: nothing left behind in the worktree`);
    const stories = git(proj, ["ls-tree", "-r", "--name-only", "HEAD", "vault/epics/PS-1/stories"]).stdout;
    for (const t of ["alpha", "beta", "gamma", "main"]) assert.match(stories, new RegExp(`story-${t}\\.md`), `${how}: story ${t} landed`);
    // The board kept one side, so it is stale — and says so, rather than
    // passing a view built from the pre-merge vault off as current.
    const findings = JSON.parse(waypost(proj, ["doctor", "--vault", "--json"], { expectFail: true }).stdout);
    assert.ok(findings.some((f) => f.check === "kanban" && f.level === "issue"), `${how}: doctor reports the stale board`);
    waypost(proj, ["reconcile", "--write"]);
    const board = readFileSync(join(proj, "vault", "kanban.md"), "utf8");
    for (const t of ["Alpha", "Beta", "Gamma", "Main"]) assert.match(board, new RegExp(t), `${how}: reconcile puts ${t} back`);
  });
}

test("after a plain cherry-pick, `waypost commit -- <paths>` says the view it rewrote is not staged (WP-15)", () => {
  const { proj } = diverged();
  assert.equal(userGit(proj, ["cherry-pick", "main..b"]).status, 0);
  writeFileSync(join(proj, "notes.txt"), "n\n");
  const r = waypost(proj, ["commit", "-m", "notes", "--", "notes.txt"], { session: "s-notes" });
  assert.match(r.stderr, /reconcile rewrote .*kanban\.md.*not staged/);
  const all = waypost(proj, ["commit", "-m", "views", "--", "vault"], { session: "s-notes" });
  assert.doesNotMatch(all.stderr, /not staged/);
  assert.match(git(proj, ["show", "HEAD:vault/kanban.md"]).stdout, /Gamma/, "the views commit carries the current board");
});

test("a commit that changed only the views becomes empty in a cherry-pick, and --skip goes on (WP-15)", () => {
  const { proj } = diverged();
  git(proj, ["checkout", "-q", "b"]);
  writeFileSync(join(proj, "vault", "kanban.md"), readFileSync(join(proj, "vault", "kanban.md"), "utf8") + "\n");
  git(proj, ["commit", "-qam", "regenerate the views"]);
  git(proj, ["checkout", "-q", "main"]);
  const r = userGit(proj, ["cherry-pick", "main..b"]);
  assert.notEqual(r.status, 0, "git stops on the commit the driver emptied");
  assert.match(`${r.stderr}${r.stdout}`, /empty|nothing to commit/i, r.stderr);
  assert.equal(userGit(proj, ["cherry-pick", "--skip"]).status, 0);
  assert.equal(git(proj, ["status", "--porcelain"]).stdout, "");
  assert.match(git(proj, ["ls-tree", "-r", "--name-only", "HEAD"]).stdout, /story-gamma\.md/);
});

test("Codex thread preserves claims and leases across distinct command parents", () => {
  const proj = repo();
  // Each wrapper stays alive while its child runs, like the harness's shell tool.
  // Unlike spawning waypost directly, these calls really have different ppids.
  const wrapper = 'const {spawnSync}=require("node:child_process"); const r=spawnSync(process.execPath,process.argv.slice(1),{encoding:"utf8"}); process.stdout.write(r.stdout||""); process.stderr.write(r.stderr||""); process.exit(r.status??1);';
  // Keep liveness anchored to this test, not the short-lived wrapper.
  const owner = processTable()?.get(process.pid);
  const call = (args, thread = "thread-one") => {
    const env = { ...withoutSessionEnv(proj), WAYPOST_HARNESS: "codex", CODEX_THREAD_ID: thread, WAYPOST_PROC: owner ? JSON.stringify(owner) : "" };
    const r = spawnSync(process.execPath, ["-e", wrapper, Waypost, ...args], { cwd: proj, env, encoding: "utf8", timeout: 30000 });
    assert.equal(r.status, 0, r.stderr);
    return r;
  };
  const first = JSON.parse(call(["sessions", "--json"]).stdout).session_id;
  assert.equal(first, "codex-thread-one");
  assert.equal(JSON.parse(call(["sessions", "--json"]).stdout).session_id, first);
  assert.notEqual(JSON.parse(call(["sessions", "--json"], "thread-two").stdout).session_id, first);
  call(["draft", "story", "PS-1", "Thread identity", "--write"]);
  const story = join(proj, "vault", "epics", "PS-1", "stories", "story-thread-identity.md");
  call(["story", "plan", story, "--write"]);
  writeFileSync(join(proj, "README.md"), "# Thread identity\n");
  const dry = call(["commit", "-m", "thread", "--story", "PS-1/story-thread-identity", "--dry-run", "--", "README.md"]);
  assert.doesNotMatch(dry.stderr, /is claimed by/);
  call(["lease", "README.md"]);
  assert.ok(JSON.parse(call(["sessions", "--json"]).stdout).leases.some((l) => l.path === "README.md" && l.mine));
  call(["lease", "release"]);
  assert.equal(JSON.parse(call(["sessions", "--json"]).stdout).leases.length, 0);
});


test("story gate reports failed coordination after writing the story", () => {
  const proj = repo();
  waypost(proj, ["draft", "story", "PS-1", "Coordination failure", "--write"]);
  // A file where a presence directory belongs fails portably, including Windows.
  const dir = join(proj, ".git", "waypost", "vault", "presence");
  rmSync(dir, { recursive: true, force: true });
  writeFileSync(dir, "not a directory\n");
  const story = join(proj, "vault", "epics", "PS-1", "stories", "story-coordination-failure.md");
  const result = waypost(proj, ["story", "plan", story, "--write"]);
  assert.match(readFileSync(story, "utf8"), /status: in-progress/);
  assert.match(result.stderr, /story updated, but claim failed; coordination is incomplete/);
  assert.match(result.stderr, /Retry the story command with write access/);
  const closed = waypost(proj, ["story", "close", story, "--write"]);
  assert.match(closed.stderr, /story updated, but release failed/);
  assert.match(closed.stderr, /Retry with `waypost sessions --release`/);
});

test("a commit the team gate refuses for non-local storage says so in one line, with no stack trace and no commit", () => {
  // A Dropbox directory in the path is what storageOf() reads as cloud storage,
  // the same stand-in tests/team-store.test.mjs uses for authority-nonlocal.
  const proj = join(mkdtempSync(join(tmpdir(), "waypost-c-")), "Dropbox", "p");
  mkdirSync(proj, { recursive: true });
  git(proj, ["init", "-q", "-b", "main"]);
  git(proj, ["config", "user.email", "t@example.com"]);
  git(proj, ["config", "user.name", "T"]);
  waypost(proj, ["bind", join(proj, "vault")]);
  // Refused only where an authority already exists: one made from a machine on
  // which this disk is local, read back from one on which it is not.
  mkdirSync(join(proj, ".git", "waypost", "vault", "teams", "authority"), { recursive: true });
  writeFileSync(join(proj, ".git", "waypost", "vault", "teams", "authority", "identity.json"), "{}\n");
  writeFileSync(join(proj, "a.txt"), "a\n");
  git(proj, ["add", "a.txt"]);
  const r = waypost(proj, ["commit", "-m", "add a"], { expectFail: true });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^waypost commit: refused: the team authority must live on local storage, and this checkout is on Dropbox, cloud\./);
  assert.doesNotMatch(r.stderr, /\n\s+at /, "no stack trace");
  assert.notEqual(git(proj, ["rev-parse", "--verify", "-q", "HEAD"]).status, 0, "nothing was committed");
});

test("an EMPTY team authority on non-local storage does not block a commit — no team there to protect (WP-19)", () => {
  // The same checkout seen over a share from a second machine: the first one
  // created the authority directory on its local disk and nothing more.
  const proj = join(mkdtempSync(join(tmpdir(), "waypost-c-")), "Dropbox", "p");
  mkdirSync(proj, { recursive: true });
  git(proj, ["init", "-q", "-b", "main"]);
  git(proj, ["config", "user.email", "t@example.com"]);
  git(proj, ["config", "user.name", "T"]);
  waypost(proj, ["bind", join(proj, "vault")]);
  const authority = join(proj, ".git", "waypost", "vault", "teams", "authority");
  mkdirSync(authority, { recursive: true });
  writeFileSync(join(proj, "a.txt"), "a\n");
  git(proj, ["add", "a.txt"]);
  const r = waypost(proj, ["commit", "-m", "add a"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(git(proj, ["rev-parse", "--verify", "-q", "HEAD"]).status, 0, "committed");
  assert.deepEqual(readdirSync(authority), [], "and nothing was written into it");
});

// ─── a checkout several sessions share ────────────────────────────────

test("explicit paths commit only those paths; what is staged besides stays staged and is named", () => {
  const proj = repo();
  writeFileSync(join(proj, "a.txt"), "a\n");
  writeFileSync(join(proj, "b.txt"), "another session's staged edit\n");
  git(proj, ["add", "b.txt"]);
  const r = waypost(proj, ["commit", "-m", "a only", "--", "a.txt"], { session: "s-a" });
  assert.deepEqual(git(proj, ["show", "--name-only", "--format=", "HEAD"]).stdout.trim().split("\n"), ["a.txt"]);
  assert.deepEqual(git(proj, ["diff", "--cached", "--name-only"]).stdout.trim().split("\n"), ["b.txt"], "b.txt is still staged");
  assert.match(r.stderr, /left staged, not in this commit: b\.txt/);
});

test("a path or an unknown flag before -- (a shell ate it) refuses and commits nothing, not the whole index", () => {
  const proj = repo();
  writeFileSync(join(proj, "a.txt"), "a\n");
  writeFileSync(join(proj, "b.txt"), "another session's staged edit\n");
  git(proj, ["add", "b.txt"]);
  const head = git(proj, ["rev-parse", "-q", "--verify", "HEAD"]).stdout;
  const tree = git(proj, ["write-tree"]).stdout;
  for (const [argv, named] of [
    [["-m", "lost", "a.txt"], "'a.txt'"],
    [["-m", "before", "a.txt", "--", "b.txt"], "'a.txt'"],
    [["--story", "PS-1/x", "--message", "s", "a.txt"], "'a.txt'"],
    [["-a", "-m", "git habit"], "'-a'"],
    [["-m", "x", "-weird.txt"], "'-weird.txt'"],
  ]) {
    const r = waypost(proj, ["commit", ...argv], { session: "s-a", expectFail: true });
    assert.notEqual(r.status, 0, argv.join(" "));
    assert.ok(r.stderr.includes(`${named}: not an option of waypost commit, and paths are taken only after "--"`), r.stderr);
    assert.match(r.stderr, /PowerShell drops a bare -- .*quote it: '--'/);
  }
  assert.equal(git(proj, ["rev-parse", "-q", "--verify", "HEAD"]).stdout, head, "nothing was committed");
  assert.equal(git(proj, ["write-tree"]).stdout, tree, "the index is as it was");
  // Values of the valued flags are not paths.
  const ok = waypost(proj, ["commit", "-m", "a", "--task", "PROJ-1", "--id", "s-a", "--", "a.txt"], { session: "s-a" });
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(git(proj, ["show", "--name-only", "--format=", "HEAD"]).stdout.trim().split("\n"), ["a.txt"]);
});

// Two branches that change one line differently: merging them stops on a
// conflict, which is how a merge stays in progress in a shared tree.
function conflicting(proj) {
  writeFileSync(join(proj, "c.txt"), "base\n"); git(proj, ["add", "c.txt"]); git(proj, ["commit", "-qm", "c"]);
  git(proj, ["checkout", "-qb", "x"]);
  writeFileSync(join(proj, "c.txt"), "from x\n"); git(proj, ["commit", "-qam", "x"]);
  git(proj, ["checkout", "-q", "main"]);
  writeFileSync(join(proj, "c.txt"), "from main\n"); git(proj, ["commit", "-qam", "main"]);
}

for (const where of ["main checkout", "linked worktree"]) {
  test(`a merge one session left in conflict is not completed by another session's commit (${where})`, () => {
    const proj = repo();
    conflicting(proj);
    let tree = proj;
    if (where === "linked worktree") {
      tree = join(proj, "..", `${proj.split("/").pop()}-wt`); TMP_DIRS.push(tree);
      assert.equal(git(proj, ["worktree", "add", "-q", "-b", "w", tree, "main"]).status, 0);
    }
    const started = waypost(tree, ["merge", "x"], { session: "s-a", expectFail: true });
    assert.match(started.stderr, /still conflict/);

    writeFileSync(join(tree, "d.txt"), "b's own work\n");
    const refused = waypost(tree, ["commit", "-m", "d", "--", "d.txt"], { session: "s-b", expectFail: true });
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /a merge is in progress in this working tree, started by s-a/);
    assert.ok(!git(tree, ["diff", "--cached", "--name-only"]).stdout.includes("d.txt"), "nothing of b's entered the merge's index");

    writeFileSync(join(tree, "c.txt"), "resolved\n"); git(tree, ["add", "c.txt"]);
    waypost(tree, ["commit", "-m", "merge x"], { session: "s-a" });
    assert.equal(git(tree, ["rev-list", "--parents", "-n1", "HEAD"]).stdout.trim().split(" ").length, 3, "a merge commit");
    assert.match(git(tree, ["log", "-1", "--format=%B"]).stdout, /Waypost-Session: s-a/);
    assert.match(git(tree, ["status", "--porcelain"]).stdout, /^\?\? d\.txt$/m, "b's file is untouched and still its own");
  });
}

test("a plain git merge in progress is refused while another live session shares the checkout, and commits when none does", () => {
  const proj = repo();
  conflicting(proj);
  assert.notEqual(git(proj, ["merge", "x"]).status, 0);
  writeFileSync(join(proj, "c.txt"), "resolved\n"); git(proj, ["add", "c.txt"]);
  waypost(proj, ["lease", "z.txt"], { harness: "codex", session: "s-other" });
  const refused = waypost(proj, ["commit", "-m", "merge x"], { expectFail: true });
  assert.match(refused.stderr, /a merge is in progress in this working tree with no recorded starter.*s-other/s);
  waypost(proj, ["sessions", "--end"], { harness: "codex", session: "s-other" });
  waypost(proj, ["commit", "-m", "merge x"]);
  assert.equal(git(proj, ["rev-list", "--parents", "-n1", "HEAD"]).stdout.trim().split(" ").length, 3);
});

test("a rebase stopped on a conflict takes no commit from another session's explicit paths", () => {
  const proj = repo();
  conflicting(proj);
  git(proj, ["checkout", "-q", "x"]);
  assert.notEqual(git(proj, ["rebase", "main"]).status, 0, "the rebase stops on c.txt");
  waypost(proj, ["lease", "z.txt"], { harness: "codex", session: "s-a" });
  writeFileSync(join(proj, "d.txt"), "b's own work\n");
  const refused = waypost(proj, ["commit", "-m", "d", "--", "d.txt"], { session: "s-b", expectFail: true });
  assert.match(refused.stderr, /a rebase \(or git am\) is in progress in this working tree with no recorded starter.*s-a/s);
  assert.ok(!git(proj, ["diff", "--cached", "--name-only"]).stdout.includes("d.txt"));
});

test("a starter record does not outlive its merge, and a starter that ended no longer holds the merge", () => {
  const proj = repo();
  conflicting(proj);
  waypost(proj, ["merge", "x"], { session: "s-a", expectFail: true });
  git(proj, ["merge", "--abort"]);
  assert.notEqual(git(proj, ["merge", "x"]).status, 0, "a plain merge of the same commit");
  const stale = waypost(proj, ["commit", "-m", "m"], { session: "s-b", expectFail: true });
  assert.match(stale.stderr, /no recorded starter/, "the old record does not vouch for s-a");

  git(proj, ["merge", "--abort"]);
  waypost(proj, ["merge", "x"], { session: "s-a", expectFail: true });
  waypost(proj, ["sessions", "--end"], { session: "s-a" });
  waypost(proj, ["sessions", "--end"], { session: "s-b" });
  writeFileSync(join(proj, "c.txt"), "resolved\n"); git(proj, ["add", "c.txt"]);
  waypost(proj, ["commit", "-m", "merge x"]);
  assert.equal(git(proj, ["rev-list", "--parents", "-n1", "HEAD"]).stdout.trim().split(" ").length, 3);
  assert.ok(!existsSync(join(proj, ".git", "waypost-merge-starter")), "the record goes with the merge");
});

test("a rename is committed whole or not at all, and merging a branch already merged commits nothing", () => {
  const proj = repo();
  writeFileSync(join(proj, "old.txt"), "o\n"); git(proj, ["add", "old.txt"]); git(proj, ["commit", "-qm", "old"]);
  git(proj, ["mv", "old.txt", "new.txt"]);
  const half = waypost(proj, ["commit", "-m", "half", "--", "new.txt"], { expectFail: true });
  assert.match(half.stderr, /new\.txt was renamed from old\.txt: name both paths/);
  waypost(proj, ["commit", "-m", "whole", "--", "old.txt", "new.txt"]);
  assert.equal(git(proj, ["ls-tree", "--name-only", "HEAD", "old.txt"]).stdout, "");

  git(proj, ["branch", "done"]);
  writeFileSync(join(proj, "other.txt"), "another session's\n"); git(proj, ["add", "other.txt"]);
  const head = git(proj, ["rev-parse", "HEAD"]).stdout;
  waypost(proj, ["merge", "done"]);
  assert.equal(git(proj, ["rev-parse", "HEAD"]).stdout, head, "no commit");
  assert.match(git(proj, ["diff", "--cached", "--name-only"]).stdout, /^other\.txt$/m, "still staged, still theirs");
});

test("a lease names its base: a vault file and a root file of one name never collide; case follows core.ignorecase", () => {
  const proj = repo();
  const leaseDir = () => join(proj, ".git", "waypost", "vault", "leases");
  writeFileSync(join(proj, "vault", "notes.md"), "vault notes\n");
  writeFileSync(join(proj, "notes.md"), "root notes\n");
  writeFileSync(join(proj, "other.md"), "root other\n");
  writeFileSync(join(proj, "vault", "other.md"), "vault other\n");
  waypost(proj, ["lease", "vault/notes.md", "other.md"], { harness: "codex", session: "s-a" });
  const rec = readdirSync(leaseDir()).map((n) => JSON.parse(readFileSync(join(leaseDir(), n), "utf8"))).find((r) => r.path === "notes.md");
  assert.equal(rec.base, "vault");

  // The vault's notes.md is leased; the root's is not, and the reverse for other.md.
  assert.match(waypost(proj, ["lease", "notes.md"], { session: "s-b" }).stdout, /notes\.md/);
  waypost(proj, ["lease", "release"], { session: "s-b" });
  waypost(proj, ["commit", "-m", "root notes", "--", "notes.md"], { session: "s-b" });
  waypost(proj, ["commit", "-m", "vault other", "--", "vault/other.md"], { session: "s-b" });
  const refused = waypost(proj, ["commit", "-m", "vault notes", "--", "vault/notes.md"], { session: "s-b", expectFail: true });
  assert.match(refused.stderr, /notes\.md — s-a/);

  // A root lease does not refuse a lease of the vault file of that name.
  assert.equal(waypost(proj, ["lease", "vault/other.md"], { session: "s-b" }).status, 0);
  waypost(proj, ["lease", "release"], { session: "s-b" });

  // One session may hold both: two records; each file refused to others;
  // releasing one leaves the other.
  writeFileSync(join(proj, "both.md"), "root\n"); writeFileSync(join(proj, "vault", "both.md"), "vault\n");
  waypost(proj, ["lease", "vault/both.md", "both.md"], { harness: "codex", session: "s-a" });
  assert.equal(readdirSync(leaseDir()).filter((n) => n.startsWith("both.md.") && n.endsWith(".s-a.json")).length, 2);
  for (const f of ["both.md", "vault/both.md"]) {
    assert.match(waypost(proj, ["commit", "-m", f, "--", f], { session: "s-b", expectFail: true }).stderr, /both\.md — s-a/);
  }
  waypost(proj, ["lease", "release", "vault/both.md"], { harness: "codex", session: "s-a" });
  waypost(proj, ["commit", "-m", "vault both", "--", "vault/both.md"], { session: "s-b" });
  assert.match(waypost(proj, ["commit", "-m", "root both", "--", "both.md"], { session: "s-b", expectFail: true }).stderr, /both\.md — s-a/);

  // A record written before leases had a base refuses either spelling, and a
  // new lease, as before.
  const legacy = { ...rec, path: "legacy.md" }; delete legacy.base;
  writeFileSync(join(leaseDir(), "legacy.md.x.s-a.json"), JSON.stringify(legacy));
  writeFileSync(join(proj, "legacy.md"), "root\n"); writeFileSync(join(proj, "vault", "legacy.md"), "vault\n");
  for (const f of ["legacy.md", "vault/legacy.md"]) {
    assert.match(waypost(proj, ["commit", "-m", f, "--", f], { session: "s-b", expectFail: true }).stderr, /legacy\.md — s-a/);
  }
  assert.notEqual(waypost(proj, ["lease", "legacy.md"], { session: "s-b", expectFail: true }).status, 0);

  // Case: one file where git says the filesystem ignores case, two where it does not.
  writeFileSync(join(proj, "README.md"), "r\n");
  waypost(proj, ["lease", "readme.md"], { harness: "codex", session: "s-a" });
  git(proj, ["config", "core.ignorecase", "true"]);
  assert.match(waypost(proj, ["commit", "-m", "readme", "--", "README.md"], { session: "s-b", expectFail: true }).stderr, /readme\.md — s-a/);
  const r = waypost(proj, ["lease", "README.md"], { session: "s-b", expectFail: true });
  assert.match(r.stdout + r.stderr, /REFUSED\s+README\.md\s+— held: s-a/);
  git(proj, ["config", "core.ignorecase", "false"]);
  assert.equal(waypost(proj, ["lease", "README.md"], { session: "s-b" }).status, 0, "two files where case matters");
  waypost(proj, ["lease", "release"], { session: "s-b" });
  waypost(proj, ["commit", "-m", "readme", "--", "README.md"], { session: "s-b" });
});

test("with the vault bound to the checkout itself, a lease still refuses a commit", () => {
  const proj = mkdtempSync(join(tmpdir(), "waypost-c-"));
  git(proj, ["init", "-q", "-b", "main"]); git(proj, ["config", "user.email", "t@example.com"]); git(proj, ["config", "user.name", "T"]);
  waypost(proj, ["bind", proj]);
  writeFileSync(join(proj, "x.md"), "x\n"); git(proj, ["add", "-A"]); git(proj, ["commit", "-qm", "base"]);
  writeFileSync(join(proj, "x.md"), "x2\n");
  waypost(proj, ["lease", "x.md"], { harness: "codex", session: "s-a" });
  assert.match(waypost(proj, ["commit", "-m", "over", "--", "x.md"], { session: "s-b", expectFail: true }).stderr, /x\.md — s-a/);
});

test("a refused commit leaves the shared index exactly as it found it", () => {
  const proj = repo();
  writeFileSync(join(proj, "old.txt"), "o\n"); writeFileSync(join(proj, "a.txt"), "a\n");
  git(proj, ["add", "old.txt", "a.txt"]); git(proj, ["commit", "-qm", "files"]);
  writeFileSync(join(proj, "theirs.txt"), "another session's\n"); git(proj, ["add", "theirs.txt"]);
  const index = () => git(proj, ["ls-files", "--stage"]).stdout + git(proj, ["diff", "--cached", "--name-status"]).stdout;
  const bytes = () => readFileSync(join(proj, ".git", "index")).toString("base64");

  // A live foreign lease on a path we name.
  waypost(proj, ["lease", "a.txt"], { harness: "codex", session: "s-holder" });
  writeFileSync(join(proj, "a.txt"), "a, half-done\n");
  writeFileSync(join(proj, "mine.txt"), "ours\n");
  const before = index(), raw = bytes();
  const named = waypost(proj, ["commit", "-m", "over a lease", "--", "a.txt", "mine.txt"], { session: "s-me", expectFail: true });
  assert.match(named.stderr, /leased by another live session/);
  assert.equal(index(), before, "nothing this run staged is left in the index");
  assert.equal(bytes(), raw, "byte for byte");

  // The team gate's refusal (an authority lock still held) comes after every
  // waypost check: the real index is staged only inside it.
  waypost(proj, ["lease", "release"], { harness: "codex", session: "s-holder" });
  const coord = join(proj, ".git", "waypost");
  const lock = join(coord, readdirSync(coord)[0], "teams", "authority", "lock");
  mkdirSync(lock, { recursive: true });
  const gated = waypost(proj, ["commit", "-m", "gated", "--", "mine.txt"], { session: "s-me", expectFail: true });
  assert.match(gated.stderr, /authority-locked/);
  assert.equal(index(), before, "the gate's refusal leaves the index alone too");
  rmSync(lock, { recursive: true, force: true });

  // A one-sided rename, refused after staging.
  git(proj, ["mv", "old.txt", "new.txt"]);
  assert.doesNotMatch(git(proj, ["diff", "--cached", "--name-only"]).stdout, /mine\.txt/);
  const renamed = index();
  const half = waypost(proj, ["commit", "-m", "half", "--", "new.txt", "mine.txt"], { session: "s-me", expectFail: true });
  assert.match(half.stderr, /name both paths, or neither/);
  assert.equal(index(), renamed, "mine.txt is not left staged by the refused run");

  // What passes stages and records as before.
  waypost(proj, ["commit", "-m", "mine", "--", "mine.txt"], { session: "s-me" });
  assert.deepEqual(git(proj, ["show", "--name-only", "--format=", "HEAD"]).stdout.trim().split("\n"), ["mine.txt"]);
  assert.match(git(proj, ["diff", "--cached", "--name-only"]).stdout, /^theirs\.txt$/m, "still staged, still theirs");

  // A sweep the real index refuses (a lock another git holds) is a refusal,
  // not a commit of whatever the index happened to hold.
  writeFileSync(join(proj, "later.txt"), "later\n");
  const head = git(proj, ["rev-parse", "HEAD"]).stdout;
  writeFileSync(join(proj, ".git", "index.lock"), "");
  const locked = waypost(proj, ["commit", "-m", "sweep", "--all", "--force"], { session: "s-me", expectFail: true });
  rmSync(join(proj, ".git", "index.lock"), { force: true });
  assert.match(locked.stderr, /git add refused/);
  assert.equal(git(proj, ["rev-parse", "HEAD"]).stdout, head, "nothing committed");
});

test("a session in a linked worktree nested in the checkout does not share the checkout's merge", () => {
  const proj = repo();
  conflicting(proj);
  const nested = join(proj, ".claude", "worktrees", "feature");
  assert.equal(git(proj, ["worktree", "add", "-q", "-b", "f", nested, "main"]).status, 0);
  waypost(nested, ["lease", "y.txt"], { harness: "codex", session: "s-wt" });
  assert.notEqual(git(proj, ["merge", "x"]).status, 0);
  writeFileSync(join(proj, "c.txt"), "resolved\n"); git(proj, ["add", "c.txt"]);
  waypost(proj, ["commit", "-m", "merge x"]);
  assert.equal(git(proj, ["rev-list", "--parents", "-n1", "HEAD"]).stdout.trim().split(" ").length, 3);
});

test("a rename named by its old side alone is refused; a deletion named beside other paths commits them all; an ignored path stops", () => {
  const proj = repo();
  writeFileSync(join(proj, "old.txt"), "o\n"); writeFileSync(join(proj, "a.txt"), "a\n");
  git(proj, ["add", "old.txt", "a.txt"]); git(proj, ["commit", "-qm", "files"]);
  git(proj, ["mv", "old.txt", "new.txt"]);
  const half = waypost(proj, ["commit", "-m", "half", "--", "old.txt"], { expectFail: true });
  assert.match(half.stderr, /new\.txt was renamed from old\.txt: name both paths, or neither/);
  writeFileSync(join(proj, "a.txt"), "a2\n");
  waypost(proj, ["commit", "-m", "all three", "--", "a.txt", "old.txt", "new.txt"]);
  assert.deepEqual(git(proj, ["show", "--name-only", "--format=", "-M", "HEAD"]).stdout.trim().split("\n").sort(), ["a.txt", "new.txt"]);

  writeFileSync(join(proj, ".gitignore"), "*.log\n"); git(proj, ["add", ".gitignore"]); git(proj, ["commit", "-qm", "ignore"]);
  writeFileSync(join(proj, "b.txt"), "b\n"); writeFileSync(join(proj, "x.log"), "l\n");
  const ignored = waypost(proj, ["commit", "-m", "x", "--", "b.txt", "x.log"], { expectFail: true });
  assert.match(ignored.stderr, /git add refused/);
  assert.equal(git(proj, ["diff", "--cached", "--name-only"]).stdout, "", "b.txt, which git staged beside the ignored name, is not left in the index");
});

test("deletions already staged are committed with the other names, in as many git processes for many as for one", () => {
  const proj = repo(), put = (path, text) => { mkdirSync(dirname(join(proj, path)), { recursive: true }); writeFileSync(join(proj, path), text); };
  const many = Array.from({ length: 12 }, (_, i) => `many/f${i}.txt`);
  for (const path of [...many, "one.txt", "two.txt", "folder/x.txt", "folder/y.txt", "stay.txt", "off.txt", "src/a.txt", "src/skip.txt", "[x].txt", "x.txt"]) put(path, "1\n");
  put(".gitignore", "*.log\n");
  git(proj, ["add", "-A"]); git(proj, ["commit", "-qm", "files"]);
  const changes = () => git(proj, ["show", "--no-renames", "--name-status", "--format=", "HEAD"]).stdout.trim().split("\n").sort();
  const processes = (paths) => {
    git(proj, ["rm", "-q", "--", ...paths]);
    const trace = join(proj, ".git", `trace-${paths.length}`);
    waypost(proj, ["commit", "--no-reconcile", "-m", "gone", "--", "stay.txt", ...paths], { env: { GIT_TRACE2_EVENT: trace } });
    assert.deepEqual(changes(), paths.map((path) => `D\t${path}`).sort());
    return readFileSync(trace, "utf8").split("\n").filter((line) => line.includes('"event":"start"')).length;
  };
  assert.equal(processes(["one.txt"]), processes(many));

  // Beside them: a folder and a pattern of deletions, a file only gone from the disk,
  // edits, new files, one named by a pattern, and one the names leave out.
  git(proj, ["rm", "-q", "-r", "two.txt", "folder", "[[]x].txt"]);
  unlinkSync(join(proj, "off.txt"));
  put("src/a.txt", "2\n"); put("src/skip.txt", "2\n"); put("src/new.txt", "n\n"); put("fresh1.txt", "n\n"); put("stay.txt", "2\n"); put("x.txt", "2\n"); put("no.log", "l\n"); put("src/no.log", "l\n");
  const names = ["two.txt", "folder/*.txt", "off.txt", "src", ":!src/skip.txt", "fresh*.txt"];
  const head = git(proj, ["rev-parse", "HEAD"]).stdout, staged = git(proj, ["diff", "--cached", "--name-only"]).stdout;
  for (const [bad, said] of [["typo.txt", /git add refused: .*did not match/], ["no.log", /git add refused: .*ignored/]]) {
    assert.match(waypost(proj, ["commit", "-m", "x", "--", ...names, bad], { expectFail: true }).stderr, said);
    assert.equal(git(proj, ["rev-parse", "HEAD"]).stdout, head);
    assert.equal(git(proj, ["diff", "--cached", "--name-only"]).stdout, staged, "the index is as it was");
  }
  waypost(proj, ["commit", "--no-reconcile", "-m", "mixed", "--", ...names]);
  assert.deepEqual(changes(), ["A\tfresh1.txt", "A\tsrc/new.txt", "D\tfolder/x.txt", "D\tfolder/y.txt", "D\toff.txt", "D\ttwo.txt", "M\tsrc/a.txt"]);

  // GIT_LITERAL_PATHSPECS says how the user's own names are read, not ours.
  const env = { GIT_LITERAL_PATHSPECS: "1" };
  put("[s]tay.txt", "n\n");
  waypost(proj, ["commit", "--no-reconcile", "-m", "literal", "--", "[s]tay.txt", "[x].txt"], { env });
  assert.deepEqual(changes(), ["A\t[s]tay.txt", "D\t[x].txt"], "neither stay.txt nor x.txt, which the patterns would also take");
  waypost(proj, ["commit", "--no-reconcile", "-m", "all", "--all"], { env });
  assert.deepEqual(changes(), ["M\tsrc/skip.txt", "M\tstay.txt", "M\tx.txt"], "all but .waypost/");
});

test("a list of staged names longer than node's default buffer is read to its end, and a blank message is refused", () => {
  const proj = repo(), blob = git(proj, ["hash-object", "-w", "--stdin"], { input: "x" }).stdout.trim();
  // In the index alone, where a path may be this long.
  const paths = Array.from({ length: 300 }, (_, i) => `${"d".repeat(3990)}/${1000 + i}`);
  git(proj, ["update-index", "--index-info"], { input: paths.map((path) => `100644 ${blob}\t${path}\n`).join("") });
  const { stdout } = waypost(proj, ["commit", "--dry-run", "--no-reconcile", "-m", "long"]);
  assert.equal(stdout.split("\n").filter((line) => line.startsWith("  d")).length, paths.length);
  assert.match(waypost(proj, ["commit", "-m", " \n "], { expectFail: true }).stderr, /a message is required/);
});
