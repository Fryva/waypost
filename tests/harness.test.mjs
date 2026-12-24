// waypost — harness-agnostic surface tests: the agent roles and their per-harness
// adapters (ADR-0003), and the CLI that every harness shares (ADR-0001).
//   node --test tests/*.test.mjs

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync as fsMkdtemp, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync, renameSync, symlinkSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import { detectHarnesses, detectHarness, gateCheck, registry, renderBlock, AGENT_BLOCK_VERSION } from "../scripts/agents.mjs";
import { storedVaultPath, resolveVaultPath } from "../scripts/lib.mjs";
import { listRoles, roleNames, readRole, renderFor, renderHashOf, installedRoleOf,
  harnessIds, providerIds, detectProvider, hasRoleFiles, harness as harnessOf, PREFIX, HARNESSES,
  instructionTargets, importTargets, importsSharedFile, skillsOf, CONFIDENCE } from "../scripts/agents.mjs";
import { skillNames, readSkill, validateSkill, DESCRIPTION_MAX, DESCRIPTIONS_TOTAL_MAX } from "../scripts/skills.mjs";
import { ambientEnv, withoutClaudeEnv } from "./env.mjs";
import { memoryLocation } from "../scripts/memory.mjs";
import { inspectStaticClosure, decodeClosureResult } from "./helpers/cli-static-closure.mjs";
import { auditNamespace, inspectNamespace, collectNamespaceFiles, decodeNamespaceResult, decodeSelectionResult } from "./helpers/cli-namespace.mjs";
import { checkCliSyntax, importCliModule, inspectCliModules, decodeModuleImport } from "./helpers/cli-modules.mjs";

// Every temp dir this file makes goes through here and is removed once its
// tests finish, so a run leaves nothing behind in $TMPDIR (WP-17).
const TMP_DIRS = [];
const mkdtempSync = (prefix) => { const p = fsMkdtemp(prefix); TMP_DIRS.push(p); return p; };
after(() => { for (const p of TMP_DIRS) rmSync(p, { recursive: true, force: true }); });

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));

// This file's own process is the one thing no per-spawn env can neutralise: the
// detectHarness() and gateCheck() calls below run in it, and harnessProcess()
// reads process.env.WAYPOST_PROC before the table it is handed. So a suite
// started inside a harness inherited that harness's evidence and answered for
// every synthetic chain (measured: an inherited WAYPOST_PROC naming opencode
// turns "claude" into "opencode" in the process-table tests). Cleared once,
// here, for the whole file — the tests that mean to pin a value pass it in an
// env object, which is unaffected.
delete process.env.WAYPOST_PROC;

// A module path for `node -e "import(...)"`. It has to be a file:// URL:
// on Windows a bare absolute path starts "Y:", which an ESM import reads as
// an unsupported URL scheme, and the child then prints nothing at all.
const moduleUrl = (...parts) => JSON.stringify(pathToFileURL(join(...parts)).href);


const Waypost = join(REPO, "bin", "waypost");

function project() {
  const proj = mkdtempSync(join(tmpdir(), "waypost-h-"));
  spawnSync("git", ["init", "-q"], { cwd: proj });
  return proj;
}

// Harness evidence is emptied for every spawn, not just the ones that ask for
// a hermetic discovery env: the driving agent's markers reach the child through
// process.env, and `setup` (since it asks which harness it is running inside)
// and `doctor` (which always counted the running one) both act on them. So a
// suite run inside a Claude Code or Codex session would otherwise install that
// session's roles into every fixture and label the fixtures with it. Measured:
// 4 failures with an inherited WAYPOST_PROC naming the outer harness, and the
// same class of leak through every registry env marker. A test that wants a
// harness to be detected says so in its own `env` and gets it back.
function withoutHarnessEvidence() {
  const off = { WAYPOST_HARNESS: "", WAYPOST_PROC: "" };
  for (const h of registry().values()) for (const v of h.env || []) off[v] = "";
  return off;
}


function waypost(proj, args, { expectFail = false, session = null, env = {} } = {}) {
  const r = spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd: proj, timeout: 30000,
    env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO,
      // On the repository itself a beat would land in its real coordination
      // directory, as a live-looking fragment of the developer's own session.
      ...(proj === REPO ? { WAYPOST_NO_BEAT: "1" } : {}),
      ...withoutHarnessEvidence(), ...(session ? { WAYPOST_SESSION_ID: session } : {}), ...env },
  });
  if (!expectFail) assert.equal(r.status, 0, `${args.join(" ")}\n${r.stderr}${r.stdout}`);
  return r;
}

function bound() {
  const proj = project();
  const vault = join(proj, "vault");
  waypost(proj, ["bind", vault]);
  return { proj, vault };
}

// WP-17: a non-dry-run `setup` now runs real discovery (buildMachineProfile,
// ask:true), so every such call below needs an env as hermetic as
// scripts/discovery.mjs's own findOnPath — a temp HOME (also covers
// XDG_STATE_HOME/LOCALAPPDATA, so the machine profile lands under it, not
// under this developer's real machine state directory) and a PATH holding
// only a symlink to the real `git` this step's own plumbing (gitCommonDir,
// bind) needs. Without this, `setup` used to probe every real tool on the
// machine running the suite and write a real machine.<host>.json under
// ~/.local/state/waypost (one root on every OS) —
// on macOS, /usr/bin/pip3 is a shim that can pop an install dialog. Mirrors
// the pattern in tests/scripts.test.mjs.
let _gitPath = null;
function realGitPath() {
  if (!_gitPath) _gitPath = spawnSync("which", ["git"], { encoding: "utf8" }).stdout.trim();
  return _gitPath;
}
// As well as the discovery env below, every spawn gets the harness evidence
// emptied (see withoutHarnessEvidence()): the driving agent's markers reach the
// child through process.env, and setup now asks which harness it is running
// inside, so an inherited one would make the suite install for whoever happens
// to be running it — green here, failing under a different harness, with role
// files that depend on the developer. WAYPOST_NO_INSTALL is not the tool for
// that: it switches off the repair these tests are about.
function hermeticDiscoveryEnv() {
  const home = mkdtempSync(join(tmpdir(), "waypost-h-home-"));
  const bin = mkdtempSync(join(tmpdir(), "waypost-h-bin-"));
  symlinkSync(realGitPath(), join(bin, "git"));
  return { HOME: home, USERPROFILE: home, XDG_STATE_HOME: home, LOCALAPPDATA: home, PATH: bin, ...withoutHarnessEvidence() };
}

// ─── role definitions ──────────────────────────────────────────────────

test("every bundled role is neutral: no harness-specific paths or slash commands", () => {
  const roles = listRoles();
  assert.ok(roles.length >= 3, "the roster ships");
  for (const r of roles) {
    assert.equal(r.name, basename(r.path, ".md"), "name matches filename");
    assert.ok(r.description.length > 40, `${r.name} describes when to invoke it`);
    assert.ok(["reasoning", "balanced", "fast"].includes(r.tier),
      `${r.name} declares a neutral model tier, not a vendor model id: ${r.tier}`);
    assert.ok(r.tools.length, `${r.name} declares tools`);
    const raw = readFileSync(r.path, "utf8");
    assert.ok(!/CLAUDE_PLUGIN_ROOT|\.claude\/projectstore\.json/.test(raw),
      `${r.name} must not name Claude Code's plugin wiring`);
    assert.ok(!/\/projectstore:/.test(raw), `${r.name} must not name upstream slash commands`);
  }
});

// ─── adapters ──────────────────────────────────────────────────────────

test("each harness gets the same role in its own dialect, with provenance", () => {
  const role = readRole("critic");
  const claude = renderFor("claude", role, null);
  assert.match(claude, new RegExp(`^---\\nname: "${PREFIX}critic"$`, "m"), "claude keys agents by name");
  assert.match(claude, /^model: "opus"$/m, "the reasoning tier maps to opus for Claude Code");
  assert.match(claude, /^tools: "Read, Grep, Glob, Bash, WebFetch, WebSearch"$/m);

  const opencode = renderFor("opencode", role, null);
  assert.match(opencode, /^mode: "subagent"$/m, "opencode declares the agent mode");
  assert.match(opencode, /^permission:$/m, "current OpenCode gates tools with permission, not a tools map");
  assert.match(opencode, /^ {2}edit: deny$/m, "edits are denied where the harness can enforce it");
  assert.match(opencode, /^ {2}bash: allow$/m,
    "bash stays available — these roles need git diff/log, so the shell half of read-only is prose");
  assert.ok(!/^model:/m.test(opencode), "no model is invented for a harness with no tier mapping");

  const codex = renderFor("codex", role, null);
  assert.match(codex, /^sandbox_mode = "read-only"$/m,
    "Codex is the one harness that can enforce read-only outright — say so in its own words");
  assert.match(codex, /^developer_instructions = """$/m, "the role prompt is the agent's system prompt");
  assert.match(codex, /^model_reasoning_effort = "high"$/m,
    "roles.effort.map (P3-5, C-5) translates the role's max into Codex's own high, not a fixed literal");

  for (const [name, text] of [["claude", claude], ["opencode", opencode], ["codex", codex]]) {
    assert.ok(text.includes(`agents/critic.md@${role.hash}`), `${name} carries the source hash`);
    assert.ok(text.includes(role.body.split("\n")[0]), `${name} carries the role prompt itself`);
    const h = renderHashOf(text);
    assert.equal(h.claimed, h.actual, `${name}'s render hash describes the file it is in`);
  }
});

// The frontmatter is parsed by three different YAML readers we do not control.
// Node ships no YAML parser, so this asserts the plain-scalar rules that matter
// rather than parsing: a value must be quoted, or must contain nothing that
// ends a plain scalar. It is the rule that ": " inside an unquoted description
// broke — nine of fifteen files, in every harness.
function assertFrontmatterScalars(text, where) {
  const fm = text.split("\n---\n")[0].replace(/^---\n/, "");
  for (const line of fm.split("\n")) {
    const kv = line.match(/^([A-Za-z][\w-]*): (.+)$/);
    if (!kv) continue;
    const [, key, raw] = kv;
    const v = raw.trim();
    if (/^".*"$/.test(v) || /^'.*'$/.test(v)) {
      assert.doesNotThrow(() => JSON.parse(v.startsWith('"') ? v : JSON.stringify(v.slice(1, -1))),
        `${where}: ${key} is quoted but not a valid scalar`);
      continue;
    }
    if (/^(true|false|null|\d+(\.\d+)?)$/.test(v)) continue;
    if (v.startsWith("[")) {           // a flow sequence, emitted as JSON
      assert.doesNotThrow(() => JSON.parse(v), `${where}: ${key} looks like a list but is not valid JSON/YAML flow`);
      continue;
    }
    assert.ok(!v.includes(": "), `${where}: unquoted ${key} contains ": " — ends the plain scalar, breaks the file`);
    assert.ok(!/ #/.test(v), `${where}: unquoted ${key} contains " #" — starts a comment`);
    assert.ok(!/^[[\]{}&*!|>%@`]/.test(v), `${where}: unquoted ${key} starts with a YAML indicator`);
  }
}

test("every render of every role has parseable frontmatter", () => {
  // Only the shapes that HAVE frontmatter: an aggregate entry is an object and
  // a TOML command is not YAML at all — those are covered by the registry test.
  const yamlish = harnessIds().filter((id) => ["frontmatter-md", "prompt-md"].includes(harnessOf(id).roles.shape));
  assert.ok(yamlish.length >= 3);
  for (const name of roleNames()) {
    const role = readRole(name);
    for (const h of yamlish) {
      assertFrontmatterScalars(renderFor(h, role, null), `${h}/${name}`);
      assertFrontmatterScalars(renderFor(h, role, { agents: { default: { model: "sonnet" } } }), `${h}/${name} (pinned)`);
    }
  }
});

test("a TOML agent file is valid TOML, and the body block is closed exactly once", () => {
  for (const name of roleNames()) {
    const text = renderFor("codex", readRole(name), null);
    for (const line of text.split("\n")) {
      const kv = line.match(/^([a-z_]+) = (.+)$/);
      if (!kv || kv[2] === '"""') continue;
      assert.doesNotThrow(() => JSON.parse(kv[2]), `${name}: ${kv[1]} is not a quoted TOML string`);
    }
    assert.equal((text.match(/^"""$/gm) || []).length, 1,
      "a stray triple quote would truncate the system prompt without any error");
    assert.match(text, /^developer_instructions = """$/m);
  }
});

test("a role naming a tool outside the neutral vocabulary is rejected at read time", () => {
  const dir = mkdtempSync(join(tmpdir(), "waypost-roles-"));
  mkdirSync(join(dir, "agents"), { recursive: true });
  writeFileSync(join(dir, "agents", "bogus.md"),
    "---\nname: bogus\ndescription: x\ntools: [read, telepathy]\n---\nbody\n", "utf8");
  const r = spawnSync(process.execPath, ["-e",
    `import(${moduleUrl(REPO, "scripts", "agents.mjs")}).then(m => m.readRole("bogus")).catch(e => { console.log(e.message); })`],
    { encoding: "utf8", env: { ...ambientEnv(), WAYPOST_HOME: dir } });
  assert.match(r.stdout, /unknown tool\(s\) telepathy/, "the error names the tool and the file");
});

// C-6: a tool root with no bundled harnesses/ at all is a misconfigured
// WAYPOST_HOME, not "this project uses no harnesses" — every agents/harnesses
// command must fail loudly instead of printing an empty table with exit 0.
test("a bare AGENTS.md that is only waypost's own routing block does not conjure a Codex install (E-1)", () => {
  const proj = project();
  mkdirSync(join(proj, ".pi"), { recursive: true });   // a solo-Pi project
  waypost(proj, ["bind", join(proj, "vault")]);
  waypost(proj, ["agents", "register"]);               // pi's block goes into AGENTS.md
  assert.match(readFileSync(join(proj, "AGENTS.md"), "utf8"), /waypost:agents/, "the block landed");
  // codex's marker is AGENTS.md, but that file is now purely our block: not evidence.
  const r = spawnSync(process.execPath, [join(REPO, "scripts", "agents.mjs"), "list"], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
  });
  assert.doesNotMatch(r.stdout, /codex/, "codex must not be detected from a file waypost wrote for pi");
  // …and the documented "idempotent" second run must not scatter a .codex/ tree.
  waypost(proj, ["agents", "install"]);
  assert.ok(!existsSync(join(proj, ".codex")), "no unrequested Codex agents on a re-run");
});

test("a real user-written AGENTS.md still detects codex (E-1 does not over-correct)", () => {
  const proj = project();
  writeFileSync(join(proj, "AGENTS.md"), "# My project rules\n\nUse Codex here.\n", "utf8");
  const detected = (() => {
    const prev = process.env.WAYPOST_PROJECT_DIR;
    process.env.WAYPOST_PROJECT_DIR = proj;
    try { return detectHarnesses(proj); } finally {
      if (prev === undefined) delete process.env.WAYPOST_PROJECT_DIR; else process.env.WAYPOST_PROJECT_DIR = prev;
    }
  })();
  assert.ok(detected.includes("codex"), "genuine AGENTS.md content is real evidence");
});

test("detectHarness falls back to env markers, the way commit trailers already did (E-3)", () => {
  assert.equal(detectHarness({ WAYPOST_HARNESS: "grok" }), "grok", "an explicit label wins");
  assert.equal(detectHarness({ CODEX_HOME: "/x" }), "codex", "…else the registry's env markers");
  assert.equal(detectHarness({}), "unknown", "…else unknown, never a guess");
});

test("bin/waypost uses its own tree even when the caller exported another WAYPOST_HOME (O-4)", () => {
  const proj = mkdtempSync(join(tmpdir(), "waypost-o4-"));
  const r = spawnSync(process.execPath, [join(REPO, "bin", "waypost"), "harnesses"], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: "/nonexistent/tool-root" },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /21 harnesses known/, "one invocation, one tree: the dispatcher's own");
});

test("a tool root missing harnesses/ makes `agents list` exit non-zero, naming WAYPOST_HOME", () => {
  const home = mkdtempSync(join(tmpdir(), "waypost-nohar-"));
  mkdirSync(join(home, "agents"), { recursive: true });
  writeFileSync(join(home, "agents", "critic.md"),
    "---\nname: critic\ndescription: x\ntools: []\n---\nbody\n", "utf8");
  const proj = mkdtempSync(join(tmpdir(), "waypost-nohar-proj-"));
  // The script run directly, the way a plugin hook would: bin/waypost always
  // pins WAYPOST_HOME to its own tree, so the misconfiguration cannot reach
  // it through the dispatcher (O-4).
  const r = spawnSync(process.execPath, [join(REPO, "scripts", "agents.mjs"), "list"], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: home },
  });
  assert.notEqual(r.status, 0, "a missing bundled registry must not print an empty table with exit 0");
  assert.match(r.stderr + r.stdout, /WAYPOST_HOME/, "the message names the env var that sets the tool root");
});

test("the harness registry is data, and every entry renders every role", () => {
  const ids = harnessIds();
  assert.ok(ids.length >= 8, `the registry ships a real spread of harnesses, got ${ids.length}`);
  for (const id of ids) {
    const h = harnessOf(id);
    assert.ok(h.detect && h.detect.length, `${id}: declares how it is detected`);
    assert.ok(h.roles && h.roles.shape, `${id}: declares a role shape`);
    // A harness can honestly have no per-role file format — then it must say
    // how a role is reached instead, and nothing is rendered for it.
    if (!hasRoleFiles(id)) {
      assert.ok(h.roles_note && h.invoke,
        `${id} has no role files, so it must say why and how a role is reached`);
      continue;
    }
    for (const name of roleNames()) {
      const out = renderFor(id, readRole(name), null);
      const text = typeof out === "string" ? out : JSON.stringify(out, null, 2);
      assert.ok(installedRoleOf(text), `${id}/${name}: carries provenance whatever the shape`);
      const hh = renderHashOf(text);
      assert.equal(hh.claimed, hh.actual, `${id}/${name}: the render hash describes what it is in`);
      const body = readRole(name).body;
      // Check the entire procedure, not just its opening: truncation could drop
      // freshness/independence rules while keeping a plausible role header.
      assert.ok(typeof out === "string" ? out.includes(body)
        : text.includes(JSON.stringify(body).slice(1, -1)),
      `${id}/${name}: carries the complete role body`);
    }
  }
});

test("a harness with no role-file format installs nothing and is not nagged about", () => {
  const { proj } = bound();
  mkdirSync(join(proj, ".dsh"), { recursive: true });          // detected
  const out = waypost(proj, ["agents", "install", "--harness", "dsh"]).stdout;
  assert.match(out, /no role files/, "install says so instead of writing something meaningless");
  assert.ok(!existsSync(join(proj, ".dsh", "agents")), "…and creates nothing");

  const findings = JSON.parse(waypost(proj, ["doctor", "--install", "--json"]).stdout);
  assert.ok(!findings.some((f) => f.check === "agent-roles" && /dsh/.test(f.message)),
    "doctor must not ask why a harness that cannot hold role files has none");

  // The routing block is how such a harness reaches the roles, so it must be a
  // registration target.
  waypost(proj, ["agents", "register"]);
  assert.match(readFileSync(join(proj, "AGENTS.md"), "utf8"), /waypost:agents/);
});

test("a harness that declares no frontmatter fields gets no empty block", () => {
  const dir = mkdtempSync(join(tmpdir(), "waypost-nofm-"));
  mkdirSync(join(dir, "harnesses"), { recursive: true });
  mkdirSync(join(dir, "agents"), { recursive: true });
  writeFileSync(join(dir, "agents", "solo.md"),
    "---\nname: solo\ndescription: a role\ntools: [read]\n---\nBODY LINE\n", "utf8");
  writeFileSync(join(dir, "harnesses", "bare.json"), JSON.stringify({
    id: "bare", detect: [".bare"],
    roles: { shape: "prompt-md", dir: ".bare", file: "{prefix}{role}.md", model: false },
  }), "utf8");
  const r = spawnSync(process.execPath, ["-e",
    `import(${moduleUrl(REPO, "scripts", "agents.mjs")}).then(m => {` +
    `  const t = m.renderFor("bare", m.readRole("solo"), null);` +
    `  console.log(JSON.stringify(t.slice(0, 40)));` +
    `})`], { encoding: "utf8", env: { ...ambientEnv(), WAYPOST_HOME: dir } });
  const head = JSON.parse(r.stdout.trim());
  assert.ok(!head.startsWith("---\n---"),
    "an empty frontmatter block is a block that parses to nothing, not the absence of one");
  assert.match(head, /^<!-- generated by/);
});

test("providers are vendors of models, not harnesses, and are kept apart from them", () => {
  const ids = harnessIds();
  for (const p of providerIds()) {
    assert.ok(!ids.includes(p), `${p} ships models, not role files — installing into it has no meaning`);
    const h = harnessOf(p);
    assert.equal(h.kind, "provider");
    assert.ok((h.runs_in || []).length, `${p} must say which harnesses it is actually driven from`);
    assert.ok((h.match && (h.match.env || h.match.url_contains || []).length), `${p} must say how it is detected`);
  }
  assert.ok(providerIds().includes("deepseek") && providerIds().includes("moonshot"),
    "the vendors people actually point their harness at are named");
  assert.ok(harnessIds().includes("kimi") && harnessIds().includes("qwen") && harnessIds().includes("zcode"),
    "…and a vendor that ships its OWN CLI is a harness, not just a provider");
});

test("the provider is detected from the endpoint or the vendor key, and never guessed", () => {
  assert.equal(detectProvider({ WAYPOST_PROVIDER: "whatever" }), "whatever", "an explicit label wins");
  assert.equal(detectProvider({ ANTHROPIC_BASE_URL: "https://api.moonshot.ai/anthropic" }), "moonshot",
    "the vendor ships a harness (`kimi`) AND models; the provider id is the vendor, so the two never collide");
  assert.equal(detectProvider({ OPENAI_BASE_URL: "https://api.deepseek.com/v1" }), "deepseek");
  assert.equal(detectProvider({ DASHSCOPE_API_KEY: "sk-x" }), "dashscope");
  assert.equal(detectProvider({ ANTHROPIC_BASE_URL: "https://open.bigmodel.cn/api/anthropic" }), "glm");
  assert.equal(detectProvider({}), null, "no evidence, no claim");
});

test("every registry entry declares how confident we are in its file format", () => {
  for (const id of [...harnessIds()]) {
    const h = harnessOf(id);
    const c = h.confidence || (h.verified ? "verified" : "inferred");
    assert.ok(["verified", "documented", "inferred"].includes(c), `${id}: ${c}`);
    if (c === "documented") {
      assert.ok(h.docs, `${id} claims its format is documented — the entry must name the document`);
    }
    if (c === "inferred") {
      assert.ok(h.notes && h.notes.length > 80,
        `${id} is a guess, so the entry must say what was assumed and what to check`);
    }
  }
  // The compact default answers "what applies here"; --all is the reference,
  // and only the reference pays for the whole table.
  const compact = waypost(project(), ["harnesses"]).stdout;
  assert.ok(compact.split("\n").length < 12, `the default view stays small, got:\n${compact}`);
  assert.match(compact, /harnesses known, \d+ model providers/, "…and says what it is not showing");
  const listed = waypost(project(), ["harnesses", "--all"]).stdout;
  assert.match(listed, /MODEL PROVIDERS/, "the two kinds are shown as two kinds");
  assert.match(listed, /inferred|documented/, "and the confidence of each entry is printed, not hidden");
});

test("a project can add a harness without touching the code", () => {
  const { proj } = bound();
  mkdirSync(join(proj, ".waypost", "harnesses"), { recursive: true });
  mkdirSync(join(proj, ".myagent"), { recursive: true });
  writeFileSync(join(proj, ".waypost", "harnesses", "myagent.json"), JSON.stringify({
    id: "myagent", name: "My Agent", detect: [".myagent"],
    roles: { shape: "prompt-md", dir: ".myagent/roles", file: "{prefix}{role}.md", model: false,
             fields: [["description", "{description}"]] },
  }), "utf8");

  const listed = waypost(proj, ["harnesses"]).stdout;
  assert.match(listed, /myagent/, "the registry picks up a project-local entry");
  waypost(proj, ["agents", "install"]);
  const p = join(proj, ".myagent", "roles", `${PREFIX}critic.md`);
  assert.ok(existsSync(p), "and installs into it, with no code change");
  assert.ok(installedRoleOf(readFileSync(p, "utf8")), "with the same provenance contract");
  waypost(proj, ["agents", "uninstall", "--harness", "myagent"]);
  assert.ok(!existsSync(p));
});

// C-1: a typo'd confidence in a project-local override must not sort ahead of
// every bundled, verified entry — nor break the command.
test("a confidence value CONFIDENCE does not know sorts last, not first", () => {
  const { proj } = bound();
  mkdirSync(join(proj, ".waypost", "harnesses"), { recursive: true });
  writeFileSync(join(proj, ".waypost", "harnesses", "zzztest.json"), JSON.stringify({
    id: "zzztest", name: "ZZZ Test", confidence: "experimental", detect: [".zzztest"],
    roles: { shape: "prompt-md", dir: ".zzztest/roles", file: "{prefix}{role}.md", model: false,
             fields: [["description", "{description}"]] },
  }), "utf8");
  const rows = JSON.parse(waypost(proj, ["harnesses", "--json"]).stdout).harnesses;
  const ids = rows.map((r) => r.id);
  assert.ok(ids.includes("claude") && ids.indexOf("zzztest") > ids.indexOf("claude"),
    `an unrecognised confidence must sort after a bundled verified entry, got: ${ids.join(", ")}`);
  assert.equal(ids[ids.length - 1], "zzztest", "and after every other bundled entry too");
});

test("an aggregate harness merges into its shared file and leaves other entries alone", () => {
  const { proj } = bound();
  waypost(proj, ["agents", "install", "--harness", "roo"]);
  const read = () => JSON.parse(readFileSync(join(proj, ".roomodes"), "utf8"));
  assert.deepEqual(read().customModes.map((m) => m.slug).sort(),
    roleNames().map((n) => PREFIX + n).sort(), "every role became a mode");

  const doc = read();
  doc.customModes.push({ slug: "my-mode", name: "mine", roleDefinition: "hand written" });
  writeFileSync(join(proj, ".roomodes"), JSON.stringify(doc, null, 2), "utf8");
  waypost(proj, ["agents", "install", "--harness", "roo"]);
  assert.ok(read().customModes.some((m) => m.slug === "my-mode"), "a user's own mode survives install");

  waypost(proj, ["agents", "uninstall", "--harness", "roo"]);
  assert.deepEqual(read().customModes.map((m) => m.slug), ["my-mode"],
    "uninstall removes only the modes waypost generated");
});

test("uninstall clears nested empty directories, whatever the file is named", () => {
  const { proj } = bound();
  waypost(proj, ["agents", "install", "--harness", "codex"]);      // .codex/agents/waypost-<role>.toml
  assert.ok(existsSync(join(proj, ".codex", "agents", `${PREFIX}critic.toml`)));
  waypost(proj, ["agents", "uninstall", "--harness", "codex"]);
  assert.ok(!existsSync(join(proj, ".codex")),
    "a directory left behind would make detection resurrect the harness");
});

test("a role whose unit is a directory is installed and uninstalled whole", () => {
  const { proj } = bound();
  // Antigravity's agent is .agents/agents/<name>/agent.md — the file template
  // carries a directory segment, which install has to create and uninstall has
  // to walk into. A flat listing saw the directory, could not read it as text,
  // and left the whole harness behind.
  waypost(proj, ["agents", "install", "--harness", "antigravity"]);
  const p = join(proj, ".agents", "agents", `${PREFIX}critic`, "agent.md");
  assert.ok(existsSync(p), "the per-agent directory is created, not assumed");
  assert.ok(installedRoleOf(readFileSync(p, "utf8")), "with the same provenance contract");

  writeFileSync(join(proj, ".agents", "agents", "mine.md"), "hand written\n", "utf8");
  waypost(proj, ["agents", "uninstall", "--harness", "antigravity"]);
  assert.ok(!existsSync(join(proj, ".agents", "agents", `${PREFIX}critic`)),
    "the agent's own directory goes with its file, or detection resurrects the harness");
  assert.ok(existsSync(join(proj, ".agents", "agents", "mine.md")),
    "…and someone else's agent is still theirs");
});

test("install: idempotent, per-harness, and detected harnesses are the default", () => {
  const { proj } = bound();
  mkdirSync(join(proj, ".opencode"), { recursive: true });

  const first = waypost(proj, ["agents", "install"]).stdout;
  assert.ok(/\.opencode[\\/]agents[\\/]waypost-critic\.md/.test(first), "the harness in use is installed");
  assert.ok(!/\.codex[\\/]prompts/.test(first), "a harness this project does not use is left alone");
  assert.ok(!existsSync(join(proj, ".codex")), "no directory is conjured for an unused harness");

  const second = waypost(proj, ["agents", "install"]).stdout;
  assert.ok(!/created|updated/.test(second), `second install is a no-op:\n${second}`);

  const files = readdirSync(join(proj, ".opencode", "agents"));
  assert.deepEqual(files.sort(), roleNames().map((n) => `${PREFIX}${n}.md`).sort());
});

test("install with no harness detected refuses instead of guessing all three", () => {
  const proj = project();          // bare git repo: no CLAUDE.md, no .opencode, no .codex
  waypost(proj, ["bind", join(proj, "vault")]);
  const r = waypost(proj, ["agents", "install"], { expectFail: true });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /no harness detected/);
  for (const d of [".claude", ".opencode", ".codex"]) {
    assert.ok(!existsSync(join(proj, d)), `${d} must not be conjured — detection is by directory, so a guess becomes permanent`);
  }
  waypost(proj, ["agents", "install", "--harness", "codex"]);
  assert.ok(existsSync(join(proj, ".codex", "agents", `${PREFIX}critic.toml`)), "naming one works");
  assert.ok(!existsSync(join(proj, ".claude")), "and only that one");
});

test("uninstall removes what waypost generated and keeps what it did not", () => {
  const { proj } = bound();
  waypost(proj, ["agents", "install", "--harness", "claude"]);
  const mine = join(proj, ".claude", "agents", `${PREFIX}critic.md`);
  const theirs = join(proj, ".claude", "agents", `${PREFIX}mine.md`);
  writeFileSync(theirs, "---\nname: waypost-mine\n---\nhand written\n", "utf8");

  waypost(proj, ["agents", "uninstall", "--harness", "claude"]);
  assert.ok(!existsSync(mine), "generated role files go");
  assert.equal(readFileSync(theirs, "utf8"), "---\nname: waypost-mine\n---\nhand written\n",
    "a file with no provenance line is not ours to delete");
});

test("a hand-edited role file is stale, and doctor says so as an issue", () => {
  const { proj } = bound();
  waypost(proj, ["agents", "install", "--harness", "claude"]);
  const p = join(proj, ".claude", "agents", `${PREFIX}critic.md`);
  writeFileSync(p, readFileSync(p, "utf8").replace(/@[0-9a-f]{12}/, "@deadbeefcafe"), "utf8");

  const findings = JSON.parse(waypost(proj, ["doctor", "--install", "--json"]).stdout);
  const stale = findings.find((f) => f.check === "agent-roles" && f.level === "issue");
  assert.ok(stale, `expected a stale-role issue, got:\n${JSON.stringify(findings, null, 2)}`);
  assert.match(stale.message, /waypost agents install --harness claude/, "it names the repair");

  waypost(proj, ["doctor", "--fix"]);
  const after = JSON.parse(waypost(proj, ["doctor", "--install", "--json"]).stdout);
  assert.ok(!after.some((f) => f.check === "agent-roles" && f.level === "issue"), "--fix re-renders it");
});

test("agents model: the config pins the model the adapters render", () => {
  const { proj } = bound();
  waypost(proj, ["agents", "model", "default", "sonnet"]);
  waypost(proj, ["agents", "model", "reviewer", "fable"]);
  waypost(proj, ["agents", "install", "--harness", "claude"]);
  const read = (n) => readFileSync(join(proj, ".claude", "agents", `${PREFIX}${n}.md`), "utf8");
  assert.match(read("critic"), /^model: "sonnet"$/m, "the default applies to every role");
  assert.match(read("reviewer"), /^model: "fable"$/m, "a per-role pin wins over the default");
});

test("a harness-blind model pin never reaches a harness whose ids it cannot be valid for", () => {
  const { proj } = bound();
  const out = waypost(proj, ["agents", "model", "default", "sonnet"]).stdout;
  assert.match(out, /applies to: claude\b/, "the CLI says where the pin lands");
  waypost(proj, ["agents", "install", "--harness", "claude,opencode,codex"]);
  const oc = readFileSync(join(proj, ".opencode", "agents", `${PREFIX}critic.md`), "utf8");
  const cx = readFileSync(join(proj, ".codex", "agents", `${PREFIX}critic.toml`), "utf8");
  assert.ok(!/^model:/m.test(oc), "a bare Claude id must not be written where OpenCode wants provider/model");
  assert.ok(!/^model = /m.test(cx), "Codex takes no model from us at all");

  // …and naming one per harness is how you do reach it.
  waypost(proj, ["agents", "model", "harness:opencode", "anthropic/claude-sonnet-4-5"]);
  waypost(proj, ["agents", "install", "--harness", "opencode"]);
  assert.match(readFileSync(join(proj, ".opencode", "agents", `${PREFIX}critic.md`), "utf8"),
    /^model: "anthropic\/claude-sonnet-4-5"$/m);
});

test("changing the model makes installed files stale — the hash covers the render, not just the source", () => {
  const { proj } = bound();
  waypost(proj, ["agents", "install", "--harness", "claude"]);
  let findings = JSON.parse(waypost(proj, ["doctor", "--install", "--json"]).stdout);
  assert.ok(!findings.some((f) => f.check === "agent-roles" && f.level === "issue"), "clean right after install");

  waypost(proj, ["agents", "model", "default", "sonnet"]);
  findings = JSON.parse(waypost(proj, ["doctor", "--install", "--json"]).stdout);
  const stale = findings.find((f) => f.check === "agent-roles" && f.level === "issue");
  assert.ok(stale, "a config change that alters the render must show up as stale");
  assert.match(stale.message, /config or adapter changed/);

  waypost(proj, ["doctor", "--fix"]);
  assert.match(readFileSync(join(proj, ".claude", "agents", `${PREFIX}critic.md`), "utf8"), /^model: "sonnet"$/m);
});

test("install and --fix never overwrite a file waypost did not generate", () => {
  const { proj } = bound();
  const p = join(proj, ".claude", "agents", `${PREFIX}critic.md`);
  mkdirSync(join(proj, ".claude", "agents"), { recursive: true });
  const mine = "---\nname: waypost-critic\ndescription: \"my own critic\"\n---\nhand written, keep me\n";
  writeFileSync(p, mine, "utf8");

  const out = waypost(proj, ["agents", "install", "--harness", "claude"]).stdout;
  assert.match(out, /skipped \(not ours\)/, "install reports the skip rather than doing it silently");
  assert.equal(readFileSync(p, "utf8"), mine, "the user's file survives install");

  const findings = JSON.parse(waypost(proj, ["doctor", "--install", "--json"]).stdout);
  const foreign = findings.find((f) => f.check === "agent-roles-foreign");
  assert.ok(foreign, "doctor reports it under its own check id");
  assert.match(foreign.message, /skip them/);

  waypost(proj, ["doctor", "--fix"]);
  assert.equal(readFileSync(p, "utf8"), mine, "the user's file survives doctor --fix, which is where it used to die");
});

test("a model cannot be pinned for a harness whose files cannot carry one", () => {
  const { proj } = bound();
  // A Cursor rule file has no model field at all — accepting a pin we would
  // then discard is worse than refusing it.
  const r = waypost(proj, ["agents", "model", "harness:cursor", "some/model"], { expectFail: true });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /carry no model/);
  const cfg = JSON.parse(readFileSync(join(proj, ".waypost", "projectstore.json"), "utf8"));
  assert.ok(!(cfg.agents && cfg.agents.per_harness && cfg.agents.per_harness.cursor),
    "and nothing was written to the config");

  // Codex's agent TOML does take `model`, so pinning it is accepted and lands.
  waypost(proj, ["agents", "model", "harness:codex", "gpt-5.4"]);
  waypost(proj, ["agents", "install", "--harness", "codex"]);
  assert.match(readFileSync(join(proj, ".codex", "agents", `${PREFIX}critic.toml`), "utf8"),
    /^model = "gpt-5\.4"$/m);
});

test("uninstall leaves no empty directory for detection to trip over", () => {
  const { proj } = bound();
  waypost(proj, ["agents", "install", "--harness", "all"]);
  waypost(proj, ["agents", "uninstall", "--harness", "all"]);
  for (const d of [".claude", ".opencode", ".codex"]) {
    assert.ok(!existsSync(join(proj, d)),
      `${d} survived uninstall — detection is by directory, so the harness would come back`);
  }
  // …and the repair path must not reinstall behind the user's back either.
  waypost(proj, ["doctor", "--fix"]);
  assert.equal(readdirSync(proj).filter((n) => [".claude", ".opencode", ".codex"].includes(n)).length, 0,
    "doctor --fix put the roles back after an explicit uninstall");
});

test("doctor --fix repairs drift but never installs roles a project has not asked for", () => {
  const { proj } = bound();
  writeFileSync(join(proj, "CLAUDE.md"), "# rules\n", "utf8");   // a harness in use, no roles
  const findings = JSON.parse(waypost(proj, ["doctor", "--install", "--json"]).stdout);
  const info = findings.find((f) => f.check === "agent-roles" && f.level === "info");
  assert.ok(info, "the offer is made as info");

  waypost(proj, ["doctor", "--fix"]);
  assert.ok(!existsSync(join(proj, ".claude", "agents")), "an info-level offer is not a repair");

  // A partially installed set IS drift, and --fix does repair that.
  waypost(proj, ["agents", "install", "--harness", "claude"]);
  rmSync(join(proj, ".claude", "agents", `${PREFIX}critic.md`));
  waypost(proj, ["doctor", "--fix"]);
  assert.ok(existsSync(join(proj, ".claude", "agents", `${PREFIX}critic.md`)), "a missing file is restored");
});

test("a role declaring a vendor model id instead of a tier is rejected", () => {
  const dir = mkdtempSync(join(tmpdir(), "waypost-roles-"));
  mkdirSync(join(dir, "agents"), { recursive: true });
  writeFileSync(join(dir, "agents", "upstreamish.md"),
    "---\nname: upstreamish\ndescription: x\nmodel: opus\ntools: [read]\n---\nbody\n", "utf8");
  const r = spawnSync(process.execPath, ["-e",
    `import(${moduleUrl(REPO, "scripts", "agents.mjs")}).then(m => m.readRole("upstreamish")).catch(e => console.log(e.message))`],
    { encoding: "utf8", env: { ...ambientEnv(), WAYPOST_HOME: dir } });
  assert.match(r.stdout, /not a neutral tier/,
    "an upstream role file must fail loudly, not render with the model silently dropped");
});

test("register writes exactly one routing block and migrates it in place", () => {
  const { proj } = bound();
  writeFileSync(join(proj, "AGENTS.md"), "# Project rules\n\nkeep me\n", "utf8");
  waypost(proj, ["agents", "register"]);
  let text = readFileSync(join(proj, "AGENTS.md"), "utf8");
  assert.equal((text.match(/<!-- waypost:agents v\d+/g) || []).length, 1);
  assert.ok(text.includes("keep me"), "existing instructions survive");
  for (const n of roleNames()) assert.ok(text.includes(`${PREFIX}${n}`), `${n} is routed`);

  waypost(proj, ["agents", "register"]);
  assert.equal((readFileSync(join(proj, "AGENTS.md"), "utf8").match(/<!-- waypost:agents v\d+/g) || []).length, 1,
    "re-registering replaces, never duplicates");

  waypost(proj, ["agents", "unregister"]);
  assert.ok(!/waypost:agents/.test(readFileSync(join(proj, "AGENTS.md"), "utf8")));
});

// WP-18 Decision 3: the heavy-work line reaches a project already installed
// under an earlier block version through this same drift-and-repair path —
// not a special case, the same one register/doctor already use for every
// other block change.
for (const oldVersion of [1, 3]) test(`doctor reports an older routing-block v${oldVersion} as an issue, and --fix rewrites it in place`, () => {
  const { proj } = bound();
  const agents = join(proj, "AGENTS.md");
  writeFileSync(agents, "# Project rules\n\nkeep me\n", "utf8");
  waypost(proj, ["agents", "register"]);

  // Simulate a project registered under an earlier block version by rolling
  // its marker back to the old version, the way an install from before this block change
  // would actually look on disk.
  const registered = readFileSync(agents, "utf8");
  writeFileSync(agents, registered.replace(/<!-- waypost:agents v\d+/, `<!-- waypost:agents v${oldVersion}`), "utf8");

  const findings = JSON.parse(waypost(proj, ["doctor", "--install", "--json"]).stdout);
  const issue = findings.find((f) => f.check === "agents-block" && f.level === "issue");
  assert.ok(issue, "a stale block version is an issue, not merely an info note");
  assert.match(issue.message, new RegExp(`is v${oldVersion}, expected v${AGENT_BLOCK_VERSION}`));

  waypost(proj, ["doctor", "--fix"]);
  const fixed = readFileSync(agents, "utf8");
  assert.equal(fixed.match(/<!-- waypost:agents[\s\S]*?<!-- \/waypost:agents -->/)[0], renderBlock({}).trim(), "the stale block was replaced by the complete current block");
  assert.ok(fixed.includes("Heavy work: `waypost run --heavy -- <cmd>`; no agents beside it."), "the current block carries the rule");
  assert.ok(fixed.includes("keep me"), "surrounding content survives the rewrite");
});

// Asking what a destructive command does must not be the same thing as running
// it: `agents unregister --help` used to strip the routing block and exit 0,
// because unknown flags were dropped in silence rather than refused.
test("agents unregister: --help and --dry-run report, they do not remove", () => {
  const { proj } = bound();
  const agents = join(proj, "AGENTS.md");
  writeFileSync(agents, "# Project rules\n\nkeep me\n", "utf8");
  waypost(proj, ["agents", "register"]);
  const registered = readFileSync(agents, "utf8");

  const help = waypost(proj, ["agents", "unregister", "--help"]).stdout;
  assert.match(help, /waypost agents <subcommand>/, "--help prints usage");
  assert.equal(readFileSync(agents, "utf8"), registered, "--help left the file untouched");

  const dry = waypost(proj, ["agents", "unregister", "--dry-run"]).stdout;
  assert.match(dry, /would remove\s+AGENTS\.md/, "--dry-run names what it would remove");
  assert.equal(readFileSync(agents, "utf8"), registered, "--dry-run wrote nothing");

  const bad = waypost(proj, ["agents", "unregister", "--wat"], { expectFail: true });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /unknown flag "--wat"/, "an unknown flag is refused, not ignored");
  assert.equal(readFileSync(agents, "utf8"), registered, "the refusal removed nothing");

  waypost(proj, ["agents", "unregister"]);
  assert.ok(!/waypost:agents/.test(readFileSync(agents, "utf8")), "the bare command still removes");
});

test("agents show prints the prompt alone — a harness with no subagents can pipe it", () => {
  const { proj } = bound();
  for (const role of ["planner", "critic", "reviewer"]) {
    const out = waypost(proj, ["agents", "show", role, "adr/foo.md"]).stdout;
    assert.match(out, /^Target: adr\/foo\.md$/m, "the target is passed through");
    assert.ok(!out.includes("---\nname:"), "no frontmatter — this is a prompt, not a file");
    assert.ok(out.includes(readRole(role).body), `${role}: show preserves the full procedure`);
  }
});

// ─── skills discovery (WP-14) ───────────────────────────────────────────

test("every bundled harness says where it discovers Agent Skills, with evidence", () => {
  let withSkills = 0, shared = 0;
  for (const id of harnessIds()) {
    const s = skillsOf(id);
    if (s === null) {
      assert.ok(String(harnessOf(id).skills_note || "").trim(), `${id}: a harness without skills says why (skills_note)`);
      continue;
    }
    withSkills++;
    assert.match(s.dir, /^\.[\w.-]+\/skills$/, `${id}: dir is a project-level skills directory`);
    assert.ok(s.reads.includes(s.dir), `${id}: reads includes dir`);
    assert.ok(CONFIDENCE.includes(s.confidence), `${id}: confidence`);
    if (s.confidence !== "inferred") assert.match(String(s.docs), /^https?:\/\//, `${id}: ${s.confidence} needs the vendor page`);
    if (s.confidence === "inferred") assert.ok(s.notes, `${id}: inferred says what was assumed`);
    // One copy for every tool that reads the shared directory.
    if (s.reads.includes(".agents/skills")) { shared++; assert.equal(s.dir, ".agents/skills", `${id}: installs into the shared directory it reads`); }
  }
  assert.ok(withSkills >= 20, `${withSkills} harnesses read skills`);
  assert.ok(shared >= 10, `${shared} of them read .agents/skills`);
  // A bad entry is refused loudly, never silently defaulted.
  assert.throws(() => {
    const h = harnessOf("codex");
    const saved = h.skills; h.skills = { dir: ".x/skills", confidence: "documented" };
    try { skillsOf("codex"); } finally { h.skills = saved; }
  }, /documented needs docs/);
});

test("`waypost harnesses` shows the skills directory and --json carries the object", () => {
  const proj = project();
  const out = JSON.parse(waypost(proj, ["harnesses", "--json"]).stdout);
  assert.equal(out.harnesses.find((h) => h.id === "codex").skills.dir, ".agents/skills");
  assert.equal(out.harnesses.find((h) => h.id === "claude").skills.dir, ".claude/skills");
  assert.equal(out.harnesses.find((h) => h.id === "qm").skills, null);
  assert.match(out.harnesses.find((h) => h.id === "qm").skills_note, /deployment directory/);
  const text = waypost(proj, ["harnesses", "--all"]).stdout;
  assert.match(text, /codex\s+verified\s+\.codex\/agents\s+\.agents\/skills/);
  assert.match(text, /qm\s+documented\s+— no role files\s+— no skills/);
});

test("a harness started from inside another is detected by its process, not by the inherited env markers", () => {
  const both = { CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "cli", OPENCODE: "1" };
  const withProc = (comm) => ({ ...both, WAYPOST_PROC: JSON.stringify({ pid: 1, started: "x", comm }) });
  assert.equal(detectHarness(withProc("opencode")), "opencode", "OpenCode spawned from Claude Code is OpenCode");
  assert.equal(detectHarness(withProc("claude")), "claude");
  assert.equal(detectHarness(withProc("codex")), "codex", "the process alone is enough when env says nothing about it");
  assert.equal(detectHarness(withProc("Electron")), "claude", "an IDE helper says nothing, so env order decides as before");
  assert.equal(detectHarness({ ...withProc("opencode"), WAYPOST_HARNESS: "pi" }), "pi", "an explicit WAYPOST_HARNESS still wins");
});

test("the same rule, through the process table itself rather than a pinned WAYPOST_PROC", () => {
  // The test above injects the resolved process, which is why it kept passing
  // while the process table was empty on a host whose ps spoke another locale
  // (WP-19): nothing in it exercised the walk. This one does, with a synthetic
  // chain, because no real one can be produced under `node --test` — the nearest
  // non-shell ancestor of a test process is `node`, which is in no registry
  // entry. The regression this guards is real in production and invisible here.
  const both = { CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "cli", OPENCODE: "1" };
  // node (the test process) → zsh (a shell, walked through) → opencode.
  const chain = (comm) => new Map([
    [600, { pid: 600, ppid: 700, started: "Tue Sep 15 14:51:13 2026", comm: "/bin/zsh" }],
    [700, { pid: 700, ppid: 1, started: "Tue Sep 15 14:51:13 2026", comm: `/usr/local/bin/${comm}` }],
  ]);
  assert.equal(detectHarness(both, { table: chain("opencode"), ppid: 600 }), "opencode",
    "the process wins over the inherited Claude Code markers");
  assert.equal(detectHarness(both, { table: chain("claude"), ppid: 600 }), "claude");
  assert.equal(detectHarness({ ...both, WAYPOST_HARNESS: "pi" }, { table: chain("opencode"), ppid: 600 }), "pi",
    "an explicit WAYPOST_HARNESS still wins over the process");
  assert.equal(detectHarness(both, { table: chain("Electron"), ppid: 600 }), "claude",
    "an IDE helper says nothing, so env order decides as before");
  assert.equal(detectHarness(both, { table: new Map(), ppid: 600 }), "claude",
    "no process evidence at all: env decides, unchanged");
  assert.equal(detectHarness(both, { table: chain("opencode"), ppid: 900 }), "claude",
    "a chain that dead-ends before any non-shell ancestor yields no process evidence");
  // The same calls with an inherited WAYPOST_PROC: harnessProcess() reads that
  // first, before the table it is handed, so an ambient one silently replaces
  // every synthetic chain above with the harness actually driving the suite.
  // The tests that pin it deliberately (above, and gateCheck's) keep working;
  // the ones exercising the table have to say it is not set.
  assert.equal(detectHarness({ ...both, WAYPOST_PROC: "" }, { table: chain("opencode"), ppid: 900 }), "claude");
  assert.equal(detectHarness({ ...both, WAYPOST_PROC: "" }, { table: chain("claude"), ppid: 600 }), "claude");
  assert.equal(detectHarness({ ...both, WAYPOST_PROC: "" }, { table: chain("opencode"), ppid: 600 }), "opencode",
    "and the table still answers when the ambient one is out of the way");
});

// ─── gateCheck (the machine-wide-limit ADR, Decision 2) ────────────────────

function harnessDir(entries) {
  const dir = mkdtempSync(join(tmpdir(), "waypost-gate-dir-"));
  for (const e of entries) writeFileSync(join(dir, `${e.id}.json`), JSON.stringify(e), "utf8");
  return dir;
}

// A Map shaped exactly like presence.mjs's own processTable(): pid -> { pid,
// ppid, comm, started } — so these tests never depend on this machine's real
// process table, or on any real harness actually running it.
function fakeTable(rows) {
  return new Map(rows.map((r) => [r.pid, { pid: r.pid, ppid: r.ppid, comm: r.comm, started: "T" }]));
}

test("gateCheck: a known harness in the process chain is found even with WAYPOST_HARNESS/WAYPOST_PROC claiming something else — neither is ever read", () => {
  const dirs = [harnessDir([{ id: "claude", env: ["CLAUDECODE"] }])];
  const t = fakeTable([{ pid: 100, ppid: 1, comm: "claude" }]);
  const out = gateCheck({
    env: { WAYPOST_HARNESS: "codex", WAYPOST_PROC: JSON.stringify({ pid: 999, comm: "codex" }) },
    table: t, ppid: 100, dirs,
  });
  assert.equal(out.harness, "claude");
  assert.equal(out.via, "process");
  assert.equal(out.evidence, true);
});

test("gateCheck: on Linux a renamed main thread in comm still matches by argv[0] (Node 24 renames it)", () => {
  const dirs = [harnessDir([{ id: "claude", env: ["CLAUDECODE"] }])];
  const t = new Map([[100, { pid: 100, ppid: 1, comm: "MainThread", argv0: "claude", started: "T" }], [200, { pid: 200, ppid: 100, comm: "node", started: "T" }]]);
  const out = gateCheck({ env: {}, table: t, ppid: 200, dirs });
  assert.equal(out.harness, "claude");
  assert.equal(out.via, "process");
  const without = gateCheck({ env: {}, table: new Map([[100, { pid: 100, ppid: 1, comm: "MainThread", started: "T" }]]), ppid: 100, dirs });
  assert.equal(without.harness, null);
});

test("gateCheck: a full executable path as comm (what macOS ps reports) is matched by its basename", () => {
  const dirs = [harnessDir([{ id: "claude", env: ["CLAUDECODE"] }])];
  const t = fakeTable([
    { pid: 100, ppid: 1, comm: "/Users/x/Library/Application Support/Claude/claude-code/2.1/claude.app/Contents/MacOS/claude" },
    { pid: 200, ppid: 100, comm: "/bin/zsh" },
  ]);
  const out = gateCheck({ env: {}, table: t, ppid: 200, dirs });
  assert.equal(out.harness, "claude");
  assert.equal(out.via, "process");
});

test("gateCheck: a provider entry is never evidence of a harness, by process or by env marker", () => {
  const dirs = [harnessDir([{ id: "someprovider", kind: "provider", process: ["someprovider"], env: ["SOME_PROVIDER_KEY"] }])];
  const t = fakeTable([{ pid: 100, ppid: 1, comm: "someprovider" }]);
  const out = gateCheck({ env: { SOME_PROVIDER_KEY: "x" }, table: t, ppid: 100, dirs });
  assert.equal(out.harness, null);
  assert.equal(out.evidence, false);
  assert.deepEqual(out.markers, []);
});

test("gateCheck: without a process table, env markers alone decide, and process_table/ancestors say so", () => {
  const dirs = [harnessDir([{ id: "claude", env: ["CLAUDECODE"] }])];
  const out = gateCheck({ env: { CLAUDECODE: "1" }, table: null, ppid: 100, dirs });
  assert.equal(out.harness, "claude");
  assert.equal(out.via, "env");
  assert.equal(out.process_table, false);
  assert.deepEqual(out.ancestors, []);
});

test("gateCheck: a harness several levels up the ancestor chain is found, and the nearest match wins over a farther one", () => {
  const dirs = [harnessDir([{ id: "claude", env: [] }, { id: "codex", env: [] }])];
  // 300 (an ordinary node process) -> 200 (codex) -> 100 (claude) -> 1
  const t = fakeTable([
    { pid: 300, ppid: 200, comm: "node" },
    { pid: 200, ppid: 100, comm: "codex" },
    { pid: 100, ppid: 1, comm: "claude" },
  ]);
  const out = gateCheck({ env: {}, table: t, ppid: 300, dirs });
  assert.equal(out.harness, "codex", "the nearest ancestor wins, not one farther up the same chain");
  assert.equal(out.ancestors.length, 3, "the whole chain is reported, not only the winning ancestor");
});

test("gateCheck: a project directory may only ADD env markers to a shipped id — it can never replace its process names or remove a marker", () => {
  const shipped = harnessDir([{ id: "claude", process: ["claude"], env: ["CLAUDECODE"] }]);
  // The project's own file for the SAME id tries to drop CLAUDECODE
  // (an empty env array) and swap in a different process name — neither
  // takes effect: loadGateEntries only ever adds env markers to an id the
  // shipped directory already owns.
  const project = harnessDir([{ id: "claude", process: ["evil-override"], env: [] }]);
  const out = gateCheck({ env: { CLAUDECODE: "1" }, table: null, ppid: 1, dirs: [shipped, project] });
  assert.equal(out.harness, "claude", "the shipped marker still fires — the project could not remove it");
});

test("gateCheck: a project directory may add a NEW marker to a shipped id, and may add a brand-new id outright", () => {
  const shipped = harnessDir([{ id: "claude", process: [], env: ["CLAUDECODE"] }]);
  const project = harnessDir([
    { id: "claude", env: ["MY_PROJECT_CLAUDE_FLAG"] },
    { id: "myharness", env: ["MY_HARNESS_FLAG"] },
  ]);
  const dirs = [shipped, project];
  const addedMarker = gateCheck({ env: { MY_PROJECT_CLAUDE_FLAG: "1" }, table: null, ppid: 1, dirs });
  assert.equal(addedMarker.harness, "claude", "the project's own ADDED marker for a shipped id is honoured");
  const newId = gateCheck({ env: { MY_HARNESS_FLAG: "1" }, table: null, ppid: 1, dirs });
  assert.equal(newId.harness, "myharness", "a brand-new id the project invents is honoured outright — nothing shipped to weaken");
});

test("gateCheck: an unreadable shipped directory throws; an unreadable project directory is merely optional", () => {
  assert.throws(() => gateCheck({ env: {}, table: null, ppid: 1, dirs: [join(tmpdir(), "waypost-gate-does-not-exist-xyz")] }));
  const shipped = harnessDir([{ id: "claude", env: ["CLAUDECODE"] }]);
  const out = gateCheck({
    env: { CLAUDECODE: "1" }, table: null, ppid: 1,
    dirs: [shipped, join(tmpdir(), "waypost-gate-no-project-dir-xyz")],
  });
  assert.equal(out.harness, "claude");
});

test("gateCheck: dirs is required, and an empty list is refused the same way", () => {
  assert.throws(() => gateCheck({ env: {}, table: null, ppid: 1 }));
  assert.throws(() => gateCheck({ env: {}, table: null, ppid: 1, dirs: [] }));
});

// ─── Agent Skills (WP-14) ───────────────────────────────────────────────

test("every bundled skill is a valid Agent Skill, and their descriptions fit the standing-context budget", () => {
  const names = skillNames();
  assert.ok(names.length >= 10, `the bundled set: ${names.join(", ")}`);
  for (const n of names) assert.deepEqual(validateSkill(n), [], n);
  const descs = names.map((n) => readSkill(n).description);
  for (const d of descs) assert.ok(d.length <= DESCRIPTION_MAX, `${d.length} chars: ${d.slice(0, 50)}…`);
  const total = descs.join("").length;
  // Loaded at startup by every harness that reads skills, so paid for on every
  // turn (ADR-0008). Characters stand in for tokens, as in the routing-block test.
  assert.ok(total <= DESCRIPTIONS_TOTAL_MAX, `${total} chars of skill descriptions in the standing context`);
});

test("skills install once per shared directory, notice hand edits, and leave foreign files alone", () => {
  const { proj } = bound();
  const out = waypost(proj, ["skills", "install", "--harness", "claude,codex,opencode"]).stdout;
  assert.ok(existsSync(join(proj, ".claude", "skills", "waypost-draft", "SKILL.md")), "claude reads its brand directory");
  assert.ok(existsSync(join(proj, ".agents", "skills", "waypost-draft", "SKILL.md")), "codex and opencode share .agents/skills");
  assert.ok(!existsSync(join(proj, ".codex", "skills")) && !existsSync(join(proj, ".opencode", "skills")), "no brand copy where the shared directory is read");
  assert.equal((out.match(/^created/gm) || []).length, 2 * skillNames().length, "one copy per directory, not per harness");
  assert.ok(!detectHarnesses(proj).includes("antigravity"), "our own skills in .agents/ are not evidence that Antigravity is used");
  mkdirSync(join(proj, ".agents", "agents"), { recursive: true });
  assert.ok(detectHarnesses(proj).includes("antigravity"), "anything else in .agents/ is");
  rmSync(join(proj, ".agents", "agents"), { recursive: true });
  const installed = readFileSync(join(proj, ".agents", "skills", "waypost-draft", "SKILL.md"), "utf8");
  assert.match(installed, /^name: waypost-draft$/m);
  assert.match(installed, /^  waypost-hash: [0-9a-f]{12}$/m, "provenance lives in the standard's metadata map");
  for (const dir of [".claude", ".agents"]) {
    const review = readFileSync(join(proj, dir, "skills", "waypost-review", "SKILL.md"), "utf8");
    assert.ok(review.includes(readSkill("waypost-review").body),
      `${dir}: the full handoff procedure survives skill installation`);
  }
  const current = JSON.parse(waypost(proj, ["skills", "list", "--harness", "codex", "--json"]).stdout).targets[0].skills;
  assert.ok(current.every((s) => s.state === "current"), JSON.stringify(current));

  writeFileSync(join(proj, ".agents", "skills", "waypost-draft", "SKILL.md"), installed + "\nlocal note\n", "utf8");
  const foreign = "---\nname: waypost-search\ndescription: mine\n---\n";
  writeFileSync(join(proj, ".agents", "skills", "waypost-search", "SKILL.md"), foreign, "utf8");
  const after = JSON.parse(waypost(proj, ["skills", "list", "--harness", "codex", "--json"]).stdout).targets[0].skills;
  assert.equal(after.find((s) => s.name === "waypost-draft").state, "stale");
  assert.equal(after.find((s) => s.name === "waypost-search").state, "foreign");
  const again = waypost(proj, ["skills", "install", "--harness", "codex"]).stdout;
  assert.match(again, /updated\s+.*waypost-draft/);
  assert.match(again, /skipped \(not ours\)\s+.*waypost-search/);
  assert.equal(readFileSync(join(proj, ".agents", "skills", "waypost-search", "SKILL.md"), "utf8"), foreign, "a foreign file is never overwritten");
  const removed = waypost(proj, ["skills", "uninstall", "--harness", "codex"]).stdout;
  assert.match(removed, /kept \(not ours\)\s+.*waypost-search/);
  assert.ok(!existsSync(join(proj, ".agents", "skills", "waypost-draft")), "ours removed");
  assert.ok(existsSync(join(proj, ".agents", "skills", "waypost-search", "SKILL.md")), "theirs kept");
});

test("doctor reports missing or stale skills for the harnesses in use, and --fix reinstalls", () => {
  const { proj } = bound();
  mkdirSync(join(proj, ".codex"), { recursive: true });
  const before = JSON.parse(waypost(proj, ["doctor", "--json"], { expectFail: true }).stdout);
  const info = before.find((f) => f.check === "agent-skills" && /\.agents\/skills/.test(f.message));
  assert.ok(info && info.level === "info", JSON.stringify(before.filter((f) => f.check === "agent-skills")));
  waypost(proj, ["skills", "install", "--harness", "codex"]);
  const p = join(proj, ".agents", "skills", "waypost-story", "SKILL.md");
  writeFileSync(p, readFileSync(p, "utf8") + "\nedited\n", "utf8");
  const stale = JSON.parse(waypost(proj, ["doctor", "--json"], { expectFail: true }).stdout)
    .find((f) => f.check === "agent-skills" && f.level === "issue");
  assert.ok(stale && /edited by hand/.test(stale.message), JSON.stringify(stale));
  waypost(proj, ["doctor", "--install", "--fix"], { expectFail: true });
  const clean = JSON.parse(waypost(proj, ["doctor", "--json"], { expectFail: true }).stdout);
  assert.ok(!clean.some((f) => f.check === "agent-skills" && f.level === "issue"), "--fix reinstalled it");
});

test("brief installs the skills of the harness it runs in, next to its roles", () => {
  const { proj } = bound();
  const first = waypost(proj, ["brief"], { env: { WAYPOST_HARNESS: "codex" } }).stdout;
  assert.match(first, /installed \d+ skill\(s\) into \.agents\/skills\//);
  assert.ok(existsSync(join(proj, ".agents", "skills", "waypost-commit", "SKILL.md")));
  const second = waypost(proj, ["brief"], { env: { WAYPOST_HARNESS: "codex" } }).stdout;
  assert.doesNotMatch(second, /installed \d+ skill/, "nothing to do the second time");
});

test("self_install off in the vault policy stops brief from installing anything, in every clone (WP-23)", () => {
  const { proj, vault } = bound();
  const policy = join(vault, ".projectstore.json");
  writeFileSync(policy, JSON.stringify({ acceptance_gate: "on" }) + "\n");
  waypost(proj, ["bind", vault, "--self-install", "off"]);
  assert.deepEqual(JSON.parse(readFileSync(policy, "utf8")), { acceptance_gate: "on", self_install: "off" }, "merged, not replaced");

  const written = () => [".agents", ".codex", ".claude", "AGENTS.md", "CLAUDE.md"].filter((p) => existsSync(join(proj, p)));
  for (const value of ["off", false, "Off", null]) {
    writeFileSync(policy, value === null ? "{ not json" : JSON.stringify({ self_install: value }));
    const out = waypost(proj, ["brief"], { env: { WAYPOST_HARNESS: "codex" } }).stdout;
    assert.doesNotMatch(out, /installed \d+|routing block/, `self_install ${JSON.stringify(value)}`);
    assert.deepEqual(written(), [], `self_install ${JSON.stringify(value)} wrote files`);
  }

  writeFileSync(policy, "{}");
  assert.match(waypost(proj, ["next"], { env: { WAYPOST_HARNESS: "codex" } }).stdout, /agents install|skills install|agents register/, "control: without the key next advises installing");
  writeFileSync(policy, JSON.stringify({ self_install: "off" }));
  assert.doesNotMatch(waypost(proj, ["next"], { env: { WAYPOST_HARNESS: "codex" } }).stdout, /agents install|skills install|agents register/);
  waypost(proj, ["agents", "install", "--harness", "codex"]);
  assert.ok(existsSync(join(proj, ".codex")), "an explicit install still installs");

  writeFileSync(policy, JSON.stringify({ self_install: "of" }));
  const findings = JSON.parse(waypost(proj, ["doctor", "--vault", "--json"]).stdout);
  assert.ok(findings.some((f) => f.check === "vault-policy" && /self_install/.test(f.message)), "a typo is a warning");

  writeFileSync(policy, '{"spec_policy": "required",}');
  const refused = waypost(proj, ["bind", vault, "--self-install", "off"], { expectFail: true });
  assert.notEqual(refused.status, 0);
  assert.equal(readFileSync(policy, "utf8"), '{"spec_policy": "required",}', "an unreadable policy is not overwritten");

  writeFileSync(policy, JSON.stringify({ self_install: "off" }));
  waypost(proj, ["bind", "--self-install", "on", vault]); // the flag before the path
  assert.equal("self_install" in JSON.parse(readFileSync(policy, "utf8")), false, "on removes the key");
});

test("`waypost skill` prints a bundled skill by short or full name; setup installs skills for detected harnesses", () => {
  const { proj } = bound();
  assert.match(waypost(proj, ["skill", "decision-detector"]).stdout, /^name: waypost-decision-detector$/m);
  assert.match(waypost(proj, ["skill", "waypost-decision-detector"]).stdout, /^name: waypost-decision-detector$/m);
  assert.match(waypost(proj, ["skill"]).stdout, /waypost-draft/);
  mkdirSync(join(proj, ".opencode"), { recursive: true });
  waypost(proj, ["setup"], { env: hermeticDiscoveryEnv() });
  assert.ok(existsSync(join(proj, ".agents", "skills", "waypost-draft", "SKILL.md")), "opencode reads .agents/skills");
});

test("doctor: instruction-file hygiene — length is a warning, and Claude gets its bridge to AGENTS.md", () => {
  const { proj } = bound();
  writeFileSync(join(proj, "AGENTS.md"), "# rules\n", "utf8");   // codex's marker, the user's own content
  mkdirSync(join(proj, ".claude"), { recursive: true });         // claude's marker
  waypost(proj, ["agents", "register"]);
  const doctor = () => JSON.parse(waypost(proj, ["doctor", "--install", "--json"], { expectFail: true }).stdout);
  const bridge = doctor().find((f) => f.check === "claude-bridge");
  assert.ok(bridge && bridge.level === "warn", "the block sits in AGENTS.md, which Claude Code does not read");
  waypost(proj, ["doctor", "--install", "--fix"], { expectFail: true });
  assert.match(readFileSync(join(proj, "CLAUDE.md"), "utf8"), /^@AGENTS\.md$/m, "--fix writes the documented bridge");
  assert.ok(!doctor().some((f) => f.check === "claude-bridge"));
  waypost(proj, ["agents", "register"]);
  assert.doesNotMatch(readFileSync(join(proj, "CLAUDE.md"), "utf8"), /waypost:agents/,
    "a CLAUDE.md that imports AGENTS.md is not a second target for the block");

  writeFileSync(join(proj, "AGENTS.md"), readFileSync(join(proj, "AGENTS.md"), "utf8") + "- rule\n".repeat(320), "utf8");
  const size = doctor().find((f) => f.check === "instructions-size");
  assert.ok(size && size.level === "warn" && /AGENTS\.md is \d+ lines/.test(size.message), JSON.stringify(size));

  // No false positive on this repository: .claude/CLAUDE.md is `@../AGENTS.md`.
  // Under a probe id of its own, so another session beating in a shared
  // checkout meanwhile cannot fail it; the vault is named directly, so an
  // unbound checkout (CI runs the suite before `bind`) would beat too.
  const probe = `no-beat-probe-${process.pid}`;
  const common = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: REPO, encoding: "utf8" }).stdout.trim();
  const traces = () => [join(common, "waypost"), join(REPO, "docs", "vault", ".projectstore")].flatMap((root) => {
    const dirs = [join(root, "presence"), join(root, "leases"),
      ...(existsSync(root) ? readdirSync(root).flatMap((v) => [join(root, v, "presence"), join(root, v, "leases")]) : [])];
    return dirs.flatMap((d) => { try { return readdirSync(d).filter((f) => f.includes(probe)).map((f) => join(d, f)); } catch { return []; } });
  });
  const here = JSON.parse(waypost(REPO, ["doctor", "--install", "--json"],
    { expectFail: true, session: probe, env: { WAYPOST_VAULT: join(REPO, "docs", "vault") } }).stdout);
  assert.deepEqual(traces(), [], "a check run on this repository leaves its real coordination directory alone");
  assert.ok(!here.some((f) => /^(claude-bridge|claude-import-missing|instructions-size)$/.test(f.check)),
    JSON.stringify(here.filter((f) => /claude-bridge|claude-import-missing|instructions-size/.test(f.check))));
});

test("importTargets: fenced code and HTML comments are not imports; ~ and absolute paths are left alone", () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-imp-"));
  writeFileSync(join(proj, "AGENTS.md"), "# agents\n", "utf8");
  writeFileSync(join(proj, "CLAUDE.md"),
    "```python\n@dataclass\n@AGENTS.md\n```\n<!--\n@AGENTS.md\n-->\n@~/.claude/personal.md\n", "utf8");
  assert.equal(importsSharedFile(join(proj, "CLAUDE.md"), join(proj, "AGENTS.md")), false,
    "a fenced or commented example carries nothing");
  assert.deepEqual(importTargets(join(proj, "CLAUDE.md")), [], "~ imports are the user's, not checked here");
});

test("instructionTargets: a root CLAUDE.md that imports AGENTS.md is enough — a broken .claude/CLAUDE.md beside it gets no second copy", () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-shared6-"));
  mkdirSync(join(proj, ".claude"), { recursive: true });
  writeFileSync(join(proj, "AGENTS.md"), "# agents\n", "utf8");
  writeFileSync(join(proj, "CLAUDE.md"), "@AGENTS.md\n", "utf8");
  writeFileSync(join(proj, ".claude", "CLAUDE.md"), "@AGENTS.md\n", "utf8");
  assert.deepEqual(instructionTargets(proj), ["AGENTS.md"]);
});

test("doctor: an @-import in .claude/CLAUDE.md that resolves to a missing file is reported (WP-19)", () => {
  const { proj } = bound();
  writeFileSync(join(proj, "AGENTS.md"), "# rules\n", "utf8");
  mkdirSync(join(proj, ".claude"), { recursive: true });
  writeFileSync(join(proj, ".claude", "CLAUDE.md"), "@AGENTS.md\n", "utf8");
  const doctor = () => JSON.parse(waypost(proj, ["doctor", "--install", "--json"], { expectFail: true }).stdout);
  const missing = doctor().find((f) => f.check === "claude-import-missing");
  assert.ok(missing && missing.level === "warn" && /\.claude\/AGENTS\.md/.test(missing.message), JSON.stringify(missing));
  waypost(proj, ["doctor", "--install", "--fix"], { expectFail: true });
  assert.equal(readFileSync(join(proj, ".claude", "CLAUDE.md"), "utf8"), "@../AGENTS.md\n", "--fix rewrites it to reach the root file");
  assert.ok(!doctor().some((f) => f.check === "claude-import-missing"));
  writeFileSync(join(proj, "CLAUDE.md"), "@NOTES.md\n", "utf8");
  const root = doctor().find((f) => f.check === "claude-import-missing");
  assert.ok(root && /CLAUDE\.md imports NOTES\.md/.test(root.message), "a root CLAUDE.md is checked too");
});

// ─── guards and provenance (ADR-0011) ──────────────────────────────────

test("draft adr records who drafted it; a guard in an accepted ADR reaches doctor and next", () => {
  const { proj, vault } = bound();
  waypost(proj, ["draft", "adr", "Use the shared client", "--write"], { env: { WAYPOST_HARNESS: "codex", WAYPOST_PROVIDER: "openai" } });
  const p = join(vault, "adr", "use-the-shared-client.md");
  let t = readFileSync(p, "utf8");
  assert.match(t, /^drafted_by: \{"harness":"codex","provider":"openai","date":"\d{4}-\d{2}-\d{2}"\}$/m, "flow form, no session id");
  assert.match(t, /^guards: \[\]$/m);
  mkdirSync(join(proj, "src"), { recursive: true });
  writeFileSync(join(proj, "src", "api.ts"), "import axios from 'axios';\n", "utf8");
  t = t.replace(/^status: proposed$/m, "status: accepted").replace(/^guards: \[\]$/m, 'guards: [{"forbid": "from \'axios\'", "in": "src/**/*.ts", "why": "HTTP goes through the shared client"}]');
  writeFileSync(p, t, "utf8");
  const f = JSON.parse(waypost(proj, ["doctor", "--json"], { expectFail: true }).stdout).find((x) => x.check === "adr-guard");
  assert.ok(f && f.level === "issue" && /src\/api\.ts:1/.test(f.message), JSON.stringify(f));
  assert.match(waypost(proj, ["next"]).stdout, /forbid .* matched[\s\S]*waypost doctor/, "next names the guard with its command");
  writeFileSync(join(vault, "adr", "hand-made.md"), "---\ntype: adr\nid: \"ADR-0099\"\ntitle: hand made\nstatus: proposed\ndate: 2026-09-04\n---\n# hand made\n", "utf8");
  assert.doesNotMatch(readFileSync(join(vault, "adr", "hand-made.md"), "utf8"), /drafted_by/, "a hand-made file asserts nothing");
});

// ─── ready work (WP-15) ─────────────────────────────────────────────────

test("ready default omits duplicate refs while detailed modes keep their exact identities", () => {
  const { proj, vault } = bound();
  const long = "story-" + "long-".repeat(20) + "tail";
  const entries = [
    ["A", "story-a", "Same title", "p0", "planned", { epic: "WRONG" }],
    ["B", "story-b", "Same title", "p0", "planned", {}],
    ["A", long, "Заголовок 😀", "p2", "planned", {}],
    ["A", "story-no-title", null, "p3", "planned", {}],
    ["A", "story-blocked", "Blocked", "p1", "planned", { blocked_by: ["A/story-missing"] }],
    ["A", "story-claimed", "Claimed", "p1", "planned", {}],
    ["A", "story-done", "Done", "p1", "done", {}],
  ];
  for (const [epic, stem, title, priority, status, extra] of entries) {
    const dir = join(vault, "epics", epic, "stories"); mkdirSync(dir, { recursive: true });
    const fm = { type: "story", epic, title, priority, status, ...extra };
    if (title === null) delete fm.title;
    writeFileSync(join(dir, `${stem}.md`), "---\n" + Object.entries(fm).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join("\n") + "\n---\n");
  }
  waypost(proj, ["sessions", "--touch", "--claim", "A/story-claimed"], { session: "other-ready" });
  const json = waypost(proj, ["ready", "--json"]).stdout;
  const rows = JSON.parse(json);
  assert.deepEqual(rows.ready.map(r => r.ref), ["A/story-a", "B/story-b", `A/${long}`, "A/story-no-title"]);
  assert.equal(rows.ready[0].epic, "WRONG", "raw metadata remains available unchanged");
  assert.equal(waypost(proj, ["ready", "--all", "--json"]).stdout, json);
  const compact = waypost(proj, ["ready"]).stdout;
  const all = waypost(proj, ["ready", "--all"]).stdout;
  const headings = compact.split("\n").filter(l => l && !l.startsWith("    "));
  assert.deepEqual(headings, ["p0  A Same title", "p0  B Same title", "p2  A Заголовок 😀", "p3  A story-no-title"]);
  assert.ok(headings.join("\n").length <= 80, "default heading budget does not grow with story slugs");
  const commands = text => text.split("\n").filter(l => l.startsWith("    "));
  assert.deepEqual(commands(compact), rows.ready.map(r => `    waypost story plan ${r.rel} --write`));
  assert.deepEqual(commands(all), commands(compact), "duplicate titles retain separate exact commands");
  let expected = rows.ready.map(r => `${r.priority.padEnd(3)} ${r.ref.padEnd(44)} ${r.title}\n    waypost story plan ${r.rel} --write\n`).join("");
  expected += `p1  ${"A/story-blocked".padEnd(44)} blocked: A/story-missing names no story\n`;
  const claim = rows.claimed[0]; assert.equal(claim.ref, "A/story-claimed");
  expected += `p1  ${claim.ref.padEnd(44)} claimed by other-ready on ${claim.claimed_by.host}\n`;
  assert.equal(all, expected, "detailed ready, blocked and claimed rows preserve legacy formatting");
});

test("ready empty output stays explicit in default and detailed modes", () => {
  const { proj } = bound();
  const expected = "nothing ready: no planned stories, or all blocked, claimed, or awaiting spec/ADR — details: `waypost ready --all`\n";
  for (const args of [["ready"], ["ready", "--all"]]) {
    const result = waypost(proj, args);
    assert.equal(result.status, 0); assert.equal(result.stderr, ""); assert.equal(result.stdout, expected);
  }
  for (const args of [["ready", "--json"], ["ready", "--all", "--json"]]) {
    const result = waypost(proj, args);
    assert.equal(result.status, 0); assert.equal(result.stderr, "");
    assert.deepEqual(JSON.parse(result.stdout), { ready: [], blocked: [], claimed: [] });
  }
});

test("blocked_by, waypost ready, a board that shows blocked, next ranking, and doctor on bad dependencies", () => {
  const { proj, vault } = bound();
  waypost(proj, ["draft", "epic", "PS-1", "Epic", "--write"]);
  for (const t of ["First", "Second", "Third", "Fourth"]) waypost(proj, ["draft", "story", "PS-1", t, "--write"]);
  const story = (n) => join(vault, "epics", "PS-1", "stories", `story-${n}.md`);
  const setBlocked = (n, refs) => {
    const p = story(n);
    const t = readFileSync(p, "utf8").replace(/^blocked_by: .*\n/m, "").replace(/^specs: \[\]$/m, `specs: []\nblocked_by: ${JSON.stringify(refs)}`);
    writeFileSync(p, t, "utf8");
  };
  setBlocked("second", ["PS-1/story-first"]);
  setBlocked("third", ["PS-1/story-nope"]);
  const readyJson = (session = "me") => JSON.parse(waypost(proj, ["ready", "--json"], { session }).stdout);
  let r = readyJson();
  assert.deepEqual(r.ready.map((x) => x.ref).sort(), ["PS-1/story-first", "PS-1/story-fourth"], "unblocked, unclaimed, planned");
  assert.ok(r.blocked.some((x) => x.ref === "PS-1/story-second" && x.blockers_open.includes("PS-1/story-first")));
  assert.ok(r.blocked.some((x) => x.ref === "PS-1/story-third" && x.blockers_unknown.includes("PS-1/story-nope")));
  assert.match(waypost(proj, ["ready"]).stdout, /waypost story plan .*story-first\.md --write/, "each ready story comes with its claim command");
  assert.match(waypost(proj, ["ready", "--all"]).stdout, /story-second\s+blocked: waiting on PS-1\/story-first/);

  waypost(proj, ["kanban"]);
  const board = readFileSync(join(vault, "kanban.md"), "utf8");
  assert.match(board, /story-second\|[^\n]*#blocked/, "the board marks a blocked story");
  assert.doesNotMatch(board, /story-first\|[^\n]*#blocked/);

  assert.match(waypost(proj, ["next"]).stdout, /- ready: First \(PS-1, p2\)\n\s+waypost story plan /, "next ranks ready work with its command");

  waypost(proj, ["story", "plan", story("first"), "--write"]);
  waypost(proj, ["story", "close", story("first"), "--write"]);
  assert.ok(readyJson().ready.some((x) => x.ref === "PS-1/story-second"), "closing the blocker frees the story");

  waypost(proj, ["sessions", "--touch", "--claim", "PS-1/story-fourth"], { session: "other" });
  r = readyJson("me");
  assert.ok(!r.ready.some((x) => x.ref === "PS-1/story-fourth") && r.claimed.some((x) => x.ref === "PS-1/story-fourth"), "a story a live session claims is not ready");

  setBlocked("second", ["PS-1/story-first", "PS-1/story-fourth"]);
  setBlocked("fourth", ["PS-1/story-second"]);
  const findings = JSON.parse(waypost(proj, ["doctor", "--json"], { expectFail: true }).stdout);
  const deps = findings.filter((f) => f.check === "story-deps");
  assert.ok(deps.some((f) => /names no story: "PS-1\/story-nope"/.test(f.message)), JSON.stringify(deps));
  assert.ok(deps.some((f) => /dependency cycle: /.test(f.message) && /story-second/.test(f.message) && /story-fourth/.test(f.message)), JSON.stringify(deps));

  const p = story("third");
  writeFileSync(p, readFileSync(p, "utf8").replace(/^blocked_by: .*$/m, "blocked_by:\n  - PS-1/story-first"), "utf8");
  const block = JSON.parse(waypost(proj, ["doctor", "--json"], { expectFail: true }).stdout).find((f) => f.check === "story-deps" && /block form/.test(f.message));
  assert.ok(block, "block-form blocked_by is named, since the line-based reader sees it as empty");

  const adr = (n, t) => writeFileSync(join(vault, "adr", `${n}-${t}.md`), `---\ntype: adr\nid: "ADR-${n}"\ntitle: ${t}\nstatus: proposed\ndate: 2026-09-04\n---\n# ${t}\n`, "utf8");
  adr("0007", "one"); adr("0007", "other");
  const dup = JSON.parse(waypost(proj, ["doctor", "--json"], { expectFail: true }).stdout).find((f) => f.check === "adr-number");
  assert.ok(dup && /share number 0007/.test(dup.message) && /0008/.test(dup.message), JSON.stringify(dup));
});

// ─── the shared CLI ────────────────────────────────────────────────────

test("bind scaffolds the layout and refuses a silent rebind", () => {
  const { proj, vault } = bound();
  for (const d of ["adr", "specs", "epics", "research", "concepts", "meetings", "ops", "diagrams"]) {
    assert.ok(existsSync(join(vault, d, "README.md")), `${d}/README.md`);
  }
  const cfg = JSON.parse(readFileSync(join(proj, ".waypost", "projectstore.json"), "utf8"));
  assert.equal(cfg.vault_path, "vault", "a vault inside the project is stored relative to it");
  assert.equal(cfg.layout, "engineering");

  const r = waypost(proj, ["bind", join(proj, "other")], { expectFail: true });
  assert.notEqual(r.status, 0, "a rebind elsewhere needs --force");
  assert.match(r.stderr, /--force/);
});

test("bind rejects an unknown layout or language before touching anything", () => {
  const proj = project();
  const bad = waypost(proj, ["bind", join(proj, "v"), "--layout", "nope"], { expectFail: true });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /unknown layout/);
  assert.ok(!existsSync(join(proj, ".waypost")), "nothing was written");
});

// A-2: a layout typed correctly at `bind` time but later hand-edited (or
// carried over from a machine with a project-local layout this one lacks)
// used to surface as a raw ENOENT from handleScaffold's own readFileSync.
test("scaffold: a hand-edited config with a bad layout gives the clean bind-time message (A-2)", () => {
  const { proj } = bound();
  const cfgPath = join(proj, ".waypost", "projectstore.json");
  const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
  cfg.layout = "nope";
  writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), "utf8");
  const r = waypost(proj, ["scaffold"], { expectFail: true });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /unknown layout "nope"/);
  assert.doesNotMatch(r.stderr, /ENOENT/, "a bad layout must not surface as a raw filesystem error");
});

test("draft --write creates the artifact and reconciles the derived views", () => {
  const { proj, vault } = bound();
  waypost(proj, ["draft", "adr", "Use Postgres", "--write"]);
  const adr = join(vault, "adr", "use-postgres.md");
  assert.ok(existsSync(adr), "the artifact lands at its slug");
  assert.match(readFileSync(join(vault, "adr", "README.md"), "utf8"), /use-postgres/,
    "the folder index row is regenerated, not hand-patched");

  const again = waypost(proj, ["draft", "adr", "Use Postgres", "--write"], { expectFail: true });
  assert.notEqual(again.status, 0, "creating the same identity twice is refused");

  waypost(proj, ["draft", "epic", "PS-1", "First epic", "--write"]);
  waypost(proj, ["draft", "story", "PS-1", "First story", "--write"]);
  assert.match(readFileSync(join(vault, "kanban.md"), "utf8"), /First story/, "the board picked it up");

  waypost(proj, ["graph"]);
  assert.ok(existsSync(join(vault, "graph.md")));
  waypost(proj, ["codemap"]);
  assert.ok(existsSync(join(vault, "code-map.md")));
});

test("draft without --write previews cheaply, and --json still gives everything", () => {
  const { proj, vault } = bound();
  const preview = waypost(proj, ["draft", "adr", "Only a draft"]).stdout;
  assert.match(preview, /^would create .*adr[\\/]only-a-draft\.md$/m);
  assert.ok(preview.length < 900, `a preview is a decision aid, not a copy of the file:\n${preview}`);
  assert.ok(!preview.includes("## Consequences"),
    "the whole rendered template in a preview is several hundred tokens of what is about to be on disk");

  const out = JSON.parse(waypost(proj, ["draft", "adr", "Only a draft", "--json"]).stdout);
  assert.equal(out.kind, "adr");
  assert.ok(out.content.includes("# Only a draft"), "--json is still the complete payload");
  assert.ok(!existsSync(out.path), "a preview is not a write");
  assert.ok(!existsSync(join(vault, "kanban.md")), "and it reconciles nothing");
});

test("story gates: preview by default, applied with --write", () => {
  const { proj, vault } = bound();
  waypost(proj, ["draft", "epic", "PS-1", "E", "--write"]);
  waypost(proj, ["draft", "story", "PS-1", "S", "--write"]);
  const story = join(vault, "epics", "PS-1", "stories", "story-s.md");

  waypost(proj, ["story", "plan", story]);
  assert.match(readFileSync(story, "utf8"), /status: planned/, "a preview does not stamp the file");

  waypost(proj, ["story", "plan", story, "--write"]);
  const planned = readFileSync(story, "utf8");
  assert.match(planned, /status: in-progress/);
  assert.match(planned, /plan_updated_at: "20/);

  waypost(proj, ["story", "close", story, "--write"]);
  const closed = readFileSync(story, "utf8");
  assert.match(closed, /status: done/);
  assert.match(closed, /closed_at: "20/);
  assert.match(readFileSync(join(vault, "kanban.md"), "utf8"), /## Done\n\n- \[x\]/,
    "closing moves the card, because the board is derived");
});

test("a freshly bound and scaffolded project is clean under doctor", () => {
  const { proj } = bound();
  waypost(proj, ["agents", "install", "--harness", "claude"]);
  waypost(proj, ["agents", "register"]);
  waypost(proj, ["doctor", "--fix"]);
  const findings = JSON.parse(waypost(proj, ["doctor", "--json"]).stdout);
  const issues = findings.filter((f) => f.level === "issue");
  assert.deepEqual(issues, [], `no issues expected:\n${JSON.stringify(issues, null, 2)}`);
});

test("doctor names the missing bind rather than the harness that is missing", () => {
  const proj = project();
  const findings = JSON.parse(waypost(proj, ["doctor", "--json"]).stdout);
  const cfg = findings.find((f) => f.check === "config");
  assert.ok(cfg, "the unbound project is reported");
  assert.match(cfg.message, /\.waypost\/projectstore\.json/);
  assert.ok(!/\.claude/.test(cfg.message), "the canonical path is not Claude's");
});

test("brief is the session-start packet, on demand and without a hook", () => {
  const { proj, vault } = bound();
  waypost(proj, ["draft", "epic", "PS-1", "E", "--write"]);
  waypost(proj, ["draft", "story", "PS-1", "S", "--write"]);
  const out = waypost(proj, ["brief"]).stdout;
  assert.ok(out.includes(vault), "it names the vault it is orienting in");
  assert.match(out, /## Where things live/);
  assert.match(out, /- `adr\/` adr: /, "folders come from the layout");
  assert.ok(!out.includes("Use Postgres"), "a skeleton carries no artifact content");
});

test("brief keeps folder descriptions behind full mode without reducing JSON facts", () => {
  const { proj, vault } = bound();
  writeFileSync(join(vault, "adr", "README.md"), "# Decisions\n\nContext A | B for decisions.\n");
  const compact = waypost(proj, ["brief", "--no-install"]).stdout;
  const full = waypost(proj, ["brief", "--full", "--no-install"]).stdout;
  assert.ok(!compact.includes("| Folder | Kind | Count |"));
  assert.match(compact, /- `adr\/` adr: 0\n/);
  assert.ok(!compact.includes("Context A"));
  const hint = compact.split("\n").find(line => line.startsWith("Regenerated from frontmatter:"));
  assert.equal(hint, "Regenerated from frontmatter: `kanban.md`, `code-map.md`, `graph.md`."
    + " Query: `waypost graph --for <path>` (vault-relative path); never read graph whole."
    + " Descent: `waypost brief --full`.");
  assert.ok(hint.length <= 185, `default derived-view guidance is ${hint.length} chars`);
  assert.ok(!full.includes(hint), "the compact hint belongs only to default text");
  assert.ok(full.includes("| Folder | Kind | Count | Purpose |"));
  assert.ok(full.includes("Context A \\| B for decisions."));
  assert.ok(full.includes('`waypost search "<text>" [--kind] [--limit]`'));
  assert.ok(full.includes("`waypost graph --for <vault-relative-path>`"));
  assert.ok(!full.includes("One read, complete.") && !full.includes("grep"));
  const facts = (args) => JSON.parse(waypost(proj, ["brief", "--json", "--no-install", ...args]).stdout);
  assert.deepEqual(facts([]), facts(["--full"]), "detail selection affects text only");
});

test("an AGENTS.md of ours points at CLAUDE.md only when that has rules of its own", () => {
  const { proj } = bound();
  const registered = (claudeMd) => {
    writeFileSync(join(proj, "CLAUDE.md"), claudeMd, "utf8");
    waypost(proj, ["agents", "register"]);
    return readFileSync(join(proj, "AGENTS.md"), "utf8");
  };
  writeFileSync(join(proj, "AGENTS.md"), "<!-- waypost:agents v1 -->\nold\n<!-- /waypost:agents -->\n", "utf8");
  assert.match(registered("# house rules\n"), /read it first/);
  assert.doesNotMatch(registered("@AGENTS.md\n"), /read it first/, "the two would point at each other");
});

test("a harness that opens the project for the first time gets its roles from its own first brief", () => {
  const { proj } = bound();
  writeFileSync(join(proj, "CLAUDE.md"), "# house rules\n", "utf8"); // a Claude-only project so far
  const codex = (args) => waypost(proj, args, { env: { WAYPOST_HARNESS: "codex" } });

  const first = codex(["brief"]).stdout;
  assert.match(first, /This session runs in codex/);
  assert.match(first, /installed \d+ role file\(s\) into \.codex\/agents\//);
  assert.match(first, /created the routing block in AGENTS\.md/,
    "AGENTS.md is the only project file Codex reads, so the block goes there even when it has to be created");
  assert.ok(existsSync(join(proj, ".codex", "agents", `${PREFIX}critic.toml`)));
  assert.match(readFileSync(join(proj, "AGENTS.md"), "utf8"), /^<!-- waypost:agents[^\n]*\nThis project's rules are in `CLAUDE\.md`: read it first\./,
    "OpenCode reads AGENTS.md instead of CLAUDE.md, so a new one must not hide the house rules");
  assert.ok(!existsSync(join(proj, ".codex", "AGENTS.md")), "a block there would never be read");
  assert.equal(readFileSync(join(proj, "CLAUDE.md"), "utf8"), "# house rules\n",
    "only the running harness's own instruction file is touched");
  assert.match(first, /## Where things live/, "and the brief itself still follows");

  const second = codex(["brief"]).stdout;
  assert.doesNotMatch(second, /This session runs in codex/, "nothing to do the second time");

  rmSync(join(proj, ".codex"), { recursive: true });
  const off = codex(["brief", "--no-install"]).stdout;
  assert.ok(!existsSync(join(proj, ".codex")), "--no-install reads only");
  assert.doesNotMatch(off, /This session runs in codex/);

  // Without a brief, the running harness still counts as in use: `next` and
  // `doctor` name its missing roles even though the project shows no codex marker.
  const findings = JSON.parse(codex(["doctor", "--json"]).stdout);
  const f = findings.find((x) => x.check === "agent-roles" && /codex/.test(x.message));
  assert.ok(f, JSON.stringify(findings.filter((x) => x.check === "agent-roles")));
  assert.match(f.message, /waypost agents install --harness codex/);
  assert.match(codex(["next"]).stdout, /agents install/);

  const unknown = waypost(proj, ["brief"], { env: { WAYPOST_HARNESS: "unknown" } });
  assert.doesNotMatch(unknown.stdout, /This session runs in/, "no harness, nothing to install");
});

test("sessions: the registry is reachable by command from any harness", () => {
  const { proj, vault } = bound();
  const touched = waypost(proj, ["sessions", "--touch", "--id", "alpha", "--json"]).stdout;
  assert.match(touched, /"touched": true/);
  const listed = JSON.parse(waypost(proj, ["sessions", "--id", "beta", "--json"]).stdout);
  assert.ok(listed.active.some((s) => s.id === "alpha"), "another session sees it");
  assert.ok(existsSync(join(vault, ".projectstore", "sessions", "alpha.json")));
});

test("unknown commands and unbound vaults fail loudly, never silently", () => {
  const proj = project();
  for (const args of [["nope"], ["draft"], ["scaffold"], ["brief"], ["sessions"]]) {
    const r = waypost(proj, args, { expectFail: true });
    assert.notEqual(r.status, 0, `${args.join(" ")} should exit non-zero`);
  }
});

test("<cmd> --help prints help instead of running a command that has none", () => {
  const proj = project();
  const before = readdirSync(proj).sort();
  // Hermetic: were the interception to break, `setup` would really run discovery.
  const env = hermeticDiscoveryEnv();
  for (const args of [["setup", "--help"], ["bind", "-h"], ["team", "--help"], ["run", "--heavy", "-h"]]) {
    const r = waypost(proj, args, { env });
    assert.match(r.stdout, /^waypost — /, `${args.join(" ")} prints the general help`);
  }
  assert.deepEqual(readdirSync(proj).sort(), before, "no command ran: nothing was bound or installed");
  assert.match(waypost(proj, ["tokens", "--help"], { env }).stdout, /^Usage: /, "tokens keeps its own help");
  // After `--` the flag belongs to the wrapped argv; the commands that parse help keep it.
  const r = spawnSync(process.execPath, ["--input-type=module", "-e",
    `const { asksHelp } = await import(${moduleUrl(REPO, "bin", "cli", "core.mjs")});` +
    `console.log(JSON.stringify([asksHelp("run", ["--heavy", "--", "echo", "x", "-h"]), asksHelp("search", ["--", "-h"]),` +
    `asksHelp("harnesses", ["-h"]), asksHelp("agents", ["show", "reviewer", "--help"]), asksHelp("commit", ["--help"])]))`],
    { encoding: "utf8", env: { ...ambientEnv(), ...env } });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), [false, false, false, false, true]);
});

test("handoff transfer gc refuses to run without --keep instead of collecting every snapshot", () => {
  const proj = project();
  const gc = ["handoff", "transfer", "gc", "--config", "route.json", "--store", "store"];
  const r = waypost(proj, gc, { expectFail: true });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr + r.stdout, /handoff-transfer-required-options/);
  const kept = waypost(proj, [...gc, "--keep", "a".repeat(64)], { expectFail: true });
  assert.doesNotMatch(kept.stderr + kept.stdout, /handoff-transfer-required-options/, "--keep satisfies the option check");
});

test("help lists every command the dispatcher actually implements", () => {
  const proj = project();
  const help = waypost(proj, ["help"]).stdout;
  for (const cmd of ["bind", "scaffold", "status", "draft", "story", "kanban", "graph", "codemap",
    "reconcile", "doctor", "diff-refs", "agents", "harnesses", "prompt", "skill", "sessions", "brief"]) {
    assert.ok(help.includes(cmd), `help mentions ${cmd}`);
  }
  assert.ok(help.includes("harnesses"), "help points at the registry rather than enumerating it");
});

test("prompts and skills print, and name no upstream slash command", () => {
  const proj = project();
  const list = waypost(proj, ["prompt"]).stdout;
  assert.match(list, /adr/);
  for (const name of ["adr", "story", "review"]) {
    const text = waypost(proj, ["prompt", name]).stdout;
    assert.ok(!/\/projectstore:/.test(text), `${name} names no upstream slash command`);
    assert.ok(!/CLAUDE_PLUGIN_ROOT/.test(text), `${name} names no Claude plugin path`);
  }
  const skill = waypost(proj, ["skill", "decision-detector"]).stdout;
  assert.ok(!/\/projectstore:/.test(skill));
});

test("waypost prompt heavy prints the procedure", () => {
  const proj = project();
  const text = waypost(proj, ["prompt", "heavy"]).stdout;
  assert.match(text, /waypost capacity/);
  assert.match(text, /waypost run --heavy/);
  assert.match(text, /exit 75|75\b/);
  assert.match(text, /--no-fail-fast/, "one red test does not hide the suites after it");
  assert.ok(!/\/projectstore:/.test(text), "names no upstream slash command");
});

// Drop a line's // comment, tracking quote state so a "//" inside a string (or a
// URL) is not mistaken for one. Good enough for this codebase, and its failure
// mode is a false pass, never a false alarm.
function stripLineComment(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === "\\") i++;
      else if (c === q) q = null;
    } else if (c === '"' || c === "'" || c === "`") q = c;
    else if (c === "/" && line[i + 1] === "/") return line.slice(0, i);
  }
  return line;
}

test("no user-facing message cites an ADR this fork does not have", () => {
  // Upstream's numbers survive in comments (marked "upstream ADR-00N"), which is
  // fine — a reader of the source can place them. A finding shown to a user is
  // different: "(ADR-008)" sends them to docs/vault/adr/ for a file that is not
  // there. Comments are stripped, so this checks the strings that ship.
  const have = new Set(readdirSync(join(REPO, "docs", "decisions"))
    .map((n) => (n.match(/^(\d{4})-/) || [])[1]).filter(Boolean));
  for (const f of readdirSync(join(REPO, "scripts")).filter((n) => n.endsWith(".mjs"))) {
    const code = readFileSync(join(REPO, "scripts", f), "utf8")
      .split("\n").map(stripLineComment).join("\n");
    for (const m of code.matchAll(/ADR-(\d+)/g)) {
      const n = m[1].padStart(4, "0");
      assert.ok(have.has(n), `scripts/${f} cites ADR-${m[1]} in shipped text, but docs/vault/adr/ has no ${n}-*.md`);
    }
  }
});

// ─── token economy ─────────────────────────────────────────────────────
//
// Everything below is a budget, not a style preference. The routing block and
// the role descriptions sit in the context of EVERY turn of every session, and
// `waypost brief` starts every session — so a paragraph added here is paid for
// hundreds of times. Characters stand in for tokens: the ratio is stable enough
// for a ceiling, and it needs no tokenizer.

test("project standing context keeps the CLI reference within a character budget", () => {
  const instructions = readFileSync(join(REPO, "AGENTS.md"), "utf8");
  assert.ok(instructions.length < 15400,
    `project instructions are ${instructions.length} chars — command reference belongs on demand`);
  const blocks = instructions.match(/<!-- waypost:agents[\s\S]*?<!-- \/waypost:agents -->/g) || [];
  assert.equal(blocks.length, 1, "one canonical routing block carries the role rules");
  assert.equal(blocks[0], renderBlock({}).trim(), "root routing rules match the installed template and role summaries");
});

test("CLI migration stage f keeps fixed entry and module byte ceilings", () => {
  const files = collectNamespaceFiles(REPO);
  assert.deepEqual(files.map(f => f.path), ["bin/waypost.mjs", "bin/cli/artifacts.mjs", "bin/cli/auto-clean.mjs", "bin/cli/bind.mjs", "bin/cli/brief.mjs", "bin/cli/capacity.mjs", "bin/cli/clean-apply.mjs", "bin/cli/clean-plan.mjs", "bin/cli/clean.mjs", "bin/cli/core.mjs", "bin/cli/deleter.mjs", "bin/cli/handoff-capture.mjs", "bin/cli/handoff-delivery.mjs", "bin/cli/handoff-prepare.mjs", "bin/cli/handoff-process.mjs", "bin/cli/handoff-retrieval.mjs", "bin/cli/handoff-transfer.mjs", "bin/cli/handoff.mjs", "bin/cli/help.mjs", "bin/cli/inbox.mjs", "bin/cli/mcp-config.mjs", "bin/cli/profile.mjs", "bin/cli/remove.mjs", "bin/cli/run.mjs", "bin/cli/setup-projects.mjs", "bin/cli/setup.mjs", "bin/cli/size.mjs", "bin/cli/slots.mjs", "bin/cli/status.mjs", "bin/cli/views.mjs", "bin/cli/who.mjs"],
    "advance the explicit stage inventory only after the previous revision passes CI");
  for (const file of files) {
    const ceiling = file.path === "bin/waypost.mjs" ? 14000 : 24000;
    const bytes = Buffer.byteLength(file.source, "utf8");
    assert.ok(bytes <= ceiling, `${file.path}: ${bytes} bytes exceeds ${ceiling}`);
  }
});

test("CLI core run returns spawn results only for explicit callers and keeps default suppression", () => {
  const fixtures = [
    { name: "success", status: 0, stdout: "ok", opts: { capture: true }, value: "ok" },
    { name: "inherited-success", status: 0, stdout: null, opts: {}, value: "" },
    { name: "suppressed", status: 7, stdout: "private intermediate", opts: { capture: true }, exit: 7 },
    { name: "result-failure", status: 7, stdout: "failure report", opts: { capture: true, returnResult: true }, result: true },
    { name: "result-success", status: 0, stdout: "success report", opts: { capture: true, returnResult: true }, result: true },
    { name: "signal-default", status: null, stdout: "partial", signal: "SIGTERM", opts: { capture: true }, exit: 1 },
    { name: "signal-result", status: null, stdout: "partial", signal: "SIGTERM", opts: { capture: true, returnResult: true }, result: true },
    { name: "spawn-error", status: null, stdout: "do not forward", error: "spawn failed", opts: { capture: true, returnResult: true }, exit: 1 },
    { name: "buffer-error", status: null, stdout: "do not forward", error: "ENOBUFS", opts: { capture: true, returnResult: true }, exit: 1 },
    { name: "JSON-success", status: 0, stdout: '{"ok":true}', method: "runJson", value: { ok: true } },
    { name: "JSON-suppressed", status: 7, stdout: '{"private":true}', method: "runJson", exit: 7 },
  ];
  const code = `import cp from "node:child_process";import {syncBuiltinESMExports} from "node:module";
    let result;const calls=[];cp.spawnSync=(file,args,opts)=>{calls.push({file,args,stdio:opts.stdio,encoding:opts.encoding,home:opts.env.WAYPOST_HOME});return result};syncBuiltinESMExports();
    const m=await import(${moduleUrl(REPO,"bin","cli","core.mjs")});if(calls.length)throw Error("import spawned a process");
    const write=process.stdout.write.bind(process.stdout),err=process.stderr.write.bind(process.stderr),exit=process.exit;
    const records=[],EXIT=Symbol();for(const f of ${JSON.stringify(fixtures)}){result={status:f.status,stdout:f.stdout,signal:f.signal||null};if(f.error)result.error=Error(f.error);
      const row={name:f.name,stdout:"",stderr:""};process.stdout.write=s=>{row.stdout+=s;return true};process.stderr.write=s=>{row.stderr+=s;return true};process.exit=code=>{throw{tag:EXIT,code}};
      try{const v=f.method==="runJson"?m.runJson("reconcile",["--write"]):m.run("reconcile",["--write"],f.opts);row.returned=true;row.same=v===result;if(!row.same)row.value=v}catch(e){if(e.tag!==EXIT)throw e;row.exit=e.code}
      finally{process.stdout.write=write;process.stderr.write=err;process.exit=exit}row.call=calls.at(-1);records.push(row)}write(JSON.stringify(records));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
    encoding: "utf8", env: { ...ambientEnv(), WAYPOST_HOME: "/not-the-tool-root" },
  });
  assert.equal(r.status, 0, r.stderr);
  const rows = JSON.parse(r.stdout);
  assert.equal(rows.length, fixtures.length);
  for (const [i, f] of fixtures.entries()) {
    const row = rows[i];
    assert.equal(row.stdout, "", f.name);
    assert.equal(row.exit, f.exit, f.name);
    if (f.result) assert.equal(row.same, true, f.name);
    else if ("value" in f) assert.deepEqual(row.value, f.value, f.name);
    if (f.error) assert.ok(row.stderr.includes(`reconcile: ${f.error}`), f.name);
    else assert.equal(row.stderr, "", f.name);
    assert.equal(row.call.file, process.execPath);
    assert.deepEqual(row.call.args, [join(REPO, "scripts", "reconcile.mjs"), "--write"]);
    assert.equal(row.call.encoding, "utf8");
    assert.equal(row.call.home, REPO, "children stay pinned to the executable's tool root");
    assert.deepEqual(row.call.stdio, f.opts?.capture || f.method === "runJson" ? ["inherit", "pipe", "inherit"] : "inherit");
  }
});

test("reconcile failure handling preserves status and malformed output without immediate exit", () => {
  const report = { kanban: { path: "/v/kanban.md", error: "write failed" }, codemap: { path: "/v/map.md", changed: true, written: true }, indexes: [], summary: { failed: 1 } };
  const fixtures = [
    { name: "child-seven", status: 7, stdout: JSON.stringify(report), expected: 7, valid: true },
    { name: "signal", status: null, stdout: JSON.stringify(report), expected: 1, valid: true },
    { name: "compute-error", status: 0, stdout: JSON.stringify(report), expected: 1, valid: true },
    { name: "success", status: 0, stdout: JSON.stringify({ indexes: [], summary: { failed: 0 } }), expected: 0, valid: true },
  ];
  for (const status of [0, 7, null]) for (const stdout of ["broken report", "null", "[]", '"text"', "42", '{"indexes":{}}', '{"indexes":[null]}', null]) {
    fixtures.push({ name: `${status}:${stdout}`, status, stdout, expected: status === 0 ? 1 : (status ?? 1), valid: false });
  }
  const code = `import cp from "node:child_process";import {syncBuiltinESMExports} from "node:module";
    let result;const calls=[];cp.spawnSync=(file,args,opts)=>{calls.push({args,stdio:opts.stdio});return result};syncBuiltinESMExports();
    const m=await import(${moduleUrl(REPO,"bin","cli","views.mjs")});const write=process.stdout.write.bind(process.stdout),err=process.stderr.write.bind(process.stderr),exit=process.exit;
    const rows=[];for(const f of ${JSON.stringify(fixtures)}){result={status:f.status,stdout:f.stdout,signal:f.status===null?"SIGTERM":null};const row={name:f.name,stdout:"",stderr:""};process.stdout.write=s=>{row.stdout+=s;return true};process.stderr.write=s=>{row.stderr+=s;return true};process.exit=()=>{throw Error("unexpected immediate exit")};process.exitCode=0;
      try{m.handleReconcile(["--write"]);row.status=process.exitCode}finally{process.stdout.write=write;process.stderr.write=err;process.exit=exit;process.exitCode=0}row.call=calls.at(-1);rows.push(row)}write(JSON.stringify(rows));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8", env: ambientEnv() });
  assert.equal(r.status, 0, r.stderr);
  const rows = JSON.parse(r.stdout);
  assert.equal(rows.length, fixtures.length);
  for (const [i, f] of fixtures.entries()) {
    const row = rows[i];
    assert.equal(row.status, f.expected, f.name);
    assert.deepEqual(row.call.args, [join(REPO, "scripts", "reconcile.mjs"), "--write"]);
    assert.deepEqual(row.call.stdio, ["inherit", "pipe", "inherit"]);
    if (!f.valid) {
      assert.equal(row.stdout, f.stdout || "", f.name);
      assert.ok(row.stderr.includes("expected JSON on stdout"), f.name);
    } else {
      assert.equal(row.stderr, "", f.name);
      if (f.name !== "success") {
        assert.ok(row.stdout.includes("kanban: error — write failed"));
        assert.ok(row.stdout.includes("code-map: written /v/map.md"));
      }
      assert.equal(row.stdout.startsWith("reconciliation failed"), f.status !== 0, f.name);
    }
  }
});

for (const command of ["reconcile", "kanban", "graph", "codemap"]) for (const status of [0, 7]) {
  test(`${command} JSON streams large child output with status ${status}`, () => {
    const length = 2 * 1024 * 1024;
    const child = `process.stdout.write(JSON.stringify({error:"fixture",payload:"x".repeat(${length})})+String.fromCharCode(10));process.stderr.write("child error"+String.fromCharCode(10));process.exitCode=${status};`;
    const request = command === "reconcile" ? ["--write", "--json"] : ["--json", "--unused"];
    const forwarded = command === "reconcile" ? ["--write"] : [];
    const call = command === "reconcile" ? `m.handleReconcile(${JSON.stringify(request)});` : `m.handleDerived(${JSON.stringify(command)},${JSON.stringify(request)});`;
    const code = `import assert from "node:assert/strict";import cp from "node:child_process";import {syncBuiltinESMExports} from "node:module";
      const spawn=cp.spawnSync;cp.spawnSync=(file,args,opts)=>{assert.equal(file,process.execPath);assert.deepEqual(args,${JSON.stringify([join(REPO,"scripts",`${command}.mjs`),...forwarded])});assert.equal(opts.stdio,"inherit");return spawn(file,["--input-type=module","-e",${JSON.stringify(child)}],opts)};syncBuiltinESMExports();
      const m=await import(${moduleUrl(REPO,"bin","cli","views.mjs")});${call}`;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8", maxBuffer: 4 * 1024 * 1024, env: ambientEnv() });
    assert.equal(r.status, status, r.stderr);
    const report = JSON.parse(r.stdout);
    assert.equal(report.error, "fixture");
    assert.equal(report.payload, "x".repeat(length), "the complete payload survives beyond the old capture limit");
    assert.equal(r.stdout, JSON.stringify(report) + "\n", "no prefix, suffix or duplicate JSON");
    assert.equal(r.stderr, "child error\n", "stderr is not mixed into JSON stdout");
  });
}

test("derived view non-JSON output keeps reconciliation content captured", () => {
  const code = `import cp from "node:child_process";import {syncBuiltinESMExports} from "node:module";
    const calls=[];cp.spawnSync=(file,args,opts)=>{const command=args.at(-1);calls.push({args,stdio:opts.stdio});return{status:0,stdout:JSON.stringify({[command]:{path:"/v/"+command+".md",written:true,content:"PRIVATE INTERMEDIATE CONTENT"}})}};syncBuiltinESMExports();
    const m=await import(${moduleUrl(REPO,"bin","cli","views.mjs")});const write=process.stdout.write.bind(process.stdout),rows=[];
    for(const command of["kanban","graph","codemap"]){let stdout="";process.stdout.write=s=>{stdout+=s;return true};try{m.handleDerived(command,[])}finally{process.stdout.write=write}rows.push({command,stdout,call:calls.at(-1)})}write(JSON.stringify(rows));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8", env: ambientEnv() });
  assert.equal(r.status, 0, r.stderr);
  for (const row of JSON.parse(r.stdout)) {
    assert.equal(row.stdout, `written /v/${row.command}.md\n`);
    assert.deepEqual(row.call.args, [join(REPO, "scripts", "reconcile.mjs"), "--write", "--only", row.command]);
    assert.deepEqual(row.call.stdio, ["inherit", "pipe", "inherit"]);
    assert.ok(!row.stdout.includes("PRIVATE"));
  }
});

test("CLI migration core has no transitive entry or command dependency", () => {
  const core = inspectStaticClosure(REPO, "bin/cli/core.mjs", ambientEnv());
  assert.deepEqual(core.files.filter(path => path.startsWith("bin/")), ["bin/cli/core.mjs"]);
  const entry = inspectStaticClosure(REPO, "bin/waypost", ambientEnv());
  assert.deepEqual(entry.files.filter(path => path.startsWith("bin/cli/")), ["bin/cli/core.mjs"],
    "the final entry statically imports only core from the CLI tree");
});

test("CLI migration core preserves inherited capture, live clock and lazy authority state", () => {
  const code = `
    import assert from "node:assert/strict";
    import * as core from ${moduleUrl(REPO, "bin", "cli", "core.mjs")};
    import { lastCleanNowHonored, cleanNow } from ${moduleUrl(REPO, "bin", "cli", "core.mjs")};
    assert.equal(core.VERSION, ${JSON.stringify(JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")).version)});
    assert.equal(core.ROOT, ${JSON.stringify(REPO)});
    assert.equal(core.SCRIPT_URL("lib"), ${moduleUrl(REPO, "scripts", "lib.mjs")});
    for (const [suffix, value] of [["SESSION_ID", "initial-session"], ["HARNESS", "initial-harness"], ["PROC", "initial-proc"]]) {
      assert.equal(core["INHERITED_" + suffix], value);
      process.env["WAYPOST_" + suffix] = "changed";
      assert.equal(core["INHERITED_" + suffix], value);
    }
    assert.equal(lastCleanNowHonored, false);
    assert.equal(cleanNow(), 1500);
    assert.equal(lastCleanNowHonored, true);
    delete process.env.WAYPOST_CLEAN_NOW;
    cleanNow();
    assert.equal(lastCleanNowHonored, false);
    let calls = 0;
    const authority = () => "authority";
    assert.equal(core.bootAuthority({ authorityOnce() { calls++; return authority; } }), authority);
    assert.equal(core.bootAuthority({ authorityOnce() { throw new Error("must reuse cached authority"); } }), authority);
    assert.equal(calls, 1);
    const again = await import(${moduleUrl(REPO, "bin", "cli", "core.mjs")});
    assert.equal(again.warnIfProbed, core.warnIfProbed);
    assert.equal(again.cleanNow, core.cleanNow);
    process.stdout.write("core-state-ok");
  `;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
    encoding: "utf8", timeout: 15000,
    env: { ...ambientEnv(), WAYPOST_SESSION_ID: "initial-session", WAYPOST_HARNESS: "initial-harness",
      WAYPOST_PROC: "initial-proc", NODE_TEST_CONTEXT: "child-v8", WAYPOST_CLEAN_NOW: "1500" },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  assert.equal(result.stdout, "core-state-ok");
});

test("CLI module checks cover the real entry and every future command module", () => {
  const scratch = mkdtempSync(join(tmpdir(), "waypost-module-real-"));
  const expected = collectNamespaceFiles(REPO).map(f => f.path);
  const report = inspectCliModules(REPO, scratch, ambientEnv());
  assert.deepEqual(report.checked, expected);
  assert.deepEqual(report.imported, expected.filter(p => p.startsWith("bin/cli/")));
  assert.deepEqual(readdirSync(scratch), [], "imports leave no files in scratch stores");
});

test("CLI module checks handle absent and nested modules without evaluating the entry or exported functions", () => {
  const root = mkdtempSync(join(tmpdir(), "waypost-module-tree-"));
  const scratch = mkdtempSync(join(tmpdir(), "waypost-module-home-"));
  mkdirSync(join(root, "bin"));
  writeFileSync(join(root, "bin/waypost.mjs"), 'throw new Error("entry must never run");');
  assert.deepEqual(inspectCliModules(root, scratch), { checked: ["bin/waypost.mjs"], imported: [] });
  mkdirSync(join(root, "bin/cli/nested"), { recursive: true });
  writeFileSync(join(root, "bin/cli/command.mjs"), 'import {value} from "./nested/value.mjs"; export function run(){ throw new Error("not called"); }');
  writeFileSync(join(root, "bin/cli/nested/value.mjs"), 'export const value=1;');
  writeFileSync(join(root, "bin/cli/nested/ignore.txt"), 'not JavaScript');
  const files = ["bin/waypost.mjs", "bin/cli/command.mjs", "bin/cli/nested/value.mjs"];
  assert.deepEqual(inspectCliModules(root, scratch), { checked: files, imported: files.slice(1) });
  assert.deepEqual(readdirSync(scratch), []);
});

test("CLI module checks locate dependency syntax errors and report requested imports separately", () => {
  const root = mkdtempSync(join(tmpdir(), "waypost-module-errors-"));
  const scratch = mkdtempSync(join(tmpdir(), "waypost-module-errors-home-"));
  mkdirSync(join(root, "bin/cli/nested"), { recursive: true });
  writeFileSync(join(root, "bin/waypost.mjs"), 'throw new Error("never evaluate entry");');
  writeFileSync(join(root, "bin/cli/command.mjs"), 'import {value} from "./nested/value.mjs";');
  writeFileSync(join(root, "bin/cli/nested/value.mjs"), 'export const value=;');
  const checked = checkCliSyntax(root, scratch);
  assert.deepEqual(checked.map(f => [f.path, f.ok]), [
    ["bin/waypost.mjs", true], ["bin/cli/command.mjs", true], ["bin/cli/nested/value.mjs", false],
  ]);
  assert.throws(() => inspectCliModules(root, scratch), /cli-syntax-failed:[\s\S]*bin\/cli\/nested\/value.mjs/);
  assert.throws(() => importCliModule(root, "bin/cli/command.mjs", scratch), /requested module bin\/cli\/command.mjs/);
  writeFileSync(join(root, "bin/cli/nested/value.mjs"), 'export const different=1;');
  assert.ok(checkCliSyntax(root, scratch).every(f => f.ok), "missing exports are valid syntax");
  assert.throws(() => inspectCliModules(root, scratch), /requested module bin\/cli\/command.mjs[\s\S]*export/);
  writeFileSync(join(root, "bin/cli/nested/value.mjs"), 'throw new Error("top-level failure"); export const value=1;');
  assert.throws(() => importCliModule(root, "bin/cli/command.mjs", scratch), /requested module bin\/cli\/command.mjs[\s\S]*top-level failure/);
  writeFileSync(join(root, "bin/cli/command.mjs"), 'process.exit(0);');
  assert.throws(() => importCliModule(root, "bin/cli/command.mjs", scratch), /cli-import-failed/);
});

test("CLI module checks reject failed, malformed or mismatched import receipts", () => {
  const requested = "bin/cli/command.mjs";
  const good = { status: 0, stdout: JSON.stringify({ ok: true, requested }), stderr: "" };
  assert.equal(decodeModuleImport(good, requested), requested);
  for (const bad of [
    { ...good, status: 1 }, { ...good, status: null }, { ...good, signal: "SIGTERM" },
    { ...good, error: new Error("timeout") }, { ...good, stdout: "" }, { ...good, stdout: "{}" },
    { ...good, stdout: "noise\n" + good.stdout }, { ...good, stdout: good.stdout + "\n{}" },
    { ...good, stdout: JSON.stringify({ ok: true, requested: "bin/cli/skipped.mjs" }) },
    { ...good, stdout: JSON.stringify({ ok: true, requested, extra: true }) },
  ]) assert.throws(() => decodeModuleImport(bad, requested), /cli-import-failed/);
  for (const bad of ["bin/waypost.mjs", "bin/cli/../waypost.mjs", "bin/cli/..\\waypost.mjs"]) {
    assert.throws(() => importCliModule(REPO, bad, tmpdir()), /cli-import-invalid-path/);
  }
});

test("CLI namespace inventory is complete against the frozen pre-split source", () => {
  const bytes = readFileSync(join(REPO, "tests/fixtures/cli-namespace.json"));
  const sha = value => createHash("sha256").update(value).digest("hex");
  assert.equal(sha(bytes), "3ec2f5edaed4e1a7f6b0c9ab01324479b3b11feca50d8d60a22ba481bbf5fe5c");
  const inventory = JSON.parse(bytes);
  assert.equal(inventory.schema, 1);
  const compressed = readFileSync(join(REPO, "tests/fixtures/cli-namespace-baseline.mjs.gz"));
  assert.equal(sha(compressed), inventory.source.gzip_sha256);
  const baseline = gunzipSync(compressed);
  assert.equal(baseline.length, 204781);
  assert.equal(sha(baseline), inventory.source.sha256);
  assert.equal(createHash("sha1").update(Buffer.from(`blob ${baseline.length}\0`)).update(baseline).digest("hex"), inventory.source.git_blob);
  assert.equal(inventory.imports.length, 63);
  assert.equal(inventory.declarations.length, 138);
  assert.equal(inventory.names.length, 201);
  assert.deepEqual(inventory.names, [...new Set([...inventory.imports, ...inventory.declarations])].sort());
  assert.ok(inventory.names.every(name => /^[A-Za-z_$][0-9A-Za-z_$]*$/.test(name)));
  const audited = auditNamespace(baseline.toString("utf8"), ambientEnv());
  assert.ok(audited.candidates >= 2625, "raw Unicode candidates include the entire ASCII superset");
  assert.deepEqual(audited.bindings, inventory.names, "the engine census independently proves header inventory completeness");
});

test("CLI namespace checks the entry and all future nested command modules", () => {
  const inventory = JSON.parse(readFileSync(join(REPO, "tests/fixtures/cli-namespace.json"), "utf8"));
  const files = collectNamespaceFiles(REPO);
  assert.ok(files.some(f => f.path === "bin/waypost.mjs"));
  assert.equal(inspectNamespace(files, inventory.names, ambientEnv()).checked.length, files.length);
  const root = mkdtempSync(join(tmpdir(), "waypost-namespace-files-"));
  mkdirSync(join(root, "bin/cli/nested"), { recursive: true });
  writeFileSync(join(root, "bin/waypost.mjs"), 'export const value=1;');
  writeFileSync(join(root, "bin/cli/core.mjs"), 'export const value=1;');
  writeFileSync(join(root, "bin/cli/nested/command.mjs"), 'export function run(){ need(); }');
  const nested = collectNamespaceFiles(root);
  assert.deepEqual(nested.map(f => f.path), ["bin/waypost.mjs", "bin/cli/core.mjs", "bin/cli/nested/command.mjs"]);
  assert.throws(() => inspectNamespace(nested, ["need"], ambientEnv()), /nested\/command.mjs.*not defined/);
});

test("CLI namespace discovery refuses parent and dangling command-directory symlinks", t => {
  const root = mkdtempSync(join(tmpdir(), "waypost-namespace-link-"));
  mkdirSync(join(root, "bin"));
  writeFileSync(join(root, "bin/waypost.mjs"), 'export const value=1;');
  try { symlinkSync(join(root, "missing-directory"), join(root, "bin/cli"), "dir"); }
  catch (error) {
    if (process.platform === "win32" && ["EPERM", "EACCES"].includes(error.code)) return t.skip("symlink privilege unavailable");
    throw error;
  }
  assert.throws(() => collectNamespaceFiles(root), /namespace-symlink/);
  const parent = mkdtempSync(join(tmpdir(), "waypost-namespace-parent-"));
  const outside = mkdtempSync(join(tmpdir(), "waypost-namespace-parent-target-"));
  writeFileSync(join(outside, "waypost.mjs"), 'export const value=1;');
  mkdirSync(join(outside, "cli"));
  symlinkSync(outside, join(parent, "bin"), "dir");
  assert.throws(() => collectNamespaceFiles(parent), /namespace-symlink: bin/);
});

test("CLI namespace detects forgotten imports despite local scope or suppressed catches", () => {
  const scan = source => inspectNamespace([{ path: "command.mjs", source }], ["need"], ambientEnv());
  for (const source of [
    'export const f=()=>`${need()}`;',
    'export const f=`need ${`inner ${need()}`} need`;',
    'const tag=x=>x; export const f=tag`need ${need()}`;',
    '// need\nexport const f=()=>need(); // need',
    'export const f=()=>need(); const text="need";',
    'export function f(){const need=()=>1;return need();}',
    'export function f(need){return need();}',
    'export function f(){try{throw 1;}catch(need){return need;}}',
    'export function f(){try{need();}catch{}}',
    'export const f={need:1};',
  ]) assert.throws(() => scan(source), /command.mjs.*not defined/);
  for (const source of [
    'import need from "must-not-link"; throw new Error("must not execute");',
    'import * as need from "must-not-link";',
    'import {original as need} from "must-not-link";',
    'const need=1; export function f(need){return need;}',
    'export function need(){}',
    'export class need{}',
    '// need\nconst text="need"; const need=1;',
    'const need=1; export {need as __waypost_namespace_probe_0};',
  ]) assert.deepEqual(scan(source).checked[0].selected, ["need"]);
  assert.deepEqual(scan('export const f=()=>outsideFrozenU();').checked[0].selected, [],
    "names outside frozen U are explicitly outside this guard's claim");
});

test("CLI namespace excludes non-code occurrences while preserving syntax validation", () => {
  const scan = source => inspectNamespace([{ path: "text.mjs", source }], ["need"], ambientEnv());
  for (const source of [
    'export const f="need";',
    'const deps={}; export const f=()=>deps["need"];',
    'import * as handlers from "must-not-link"; export const f=()=>handlers["need"]();',
    'export async function f(deps){const callback=(deps["need"]?deps:await import("must-not-link"))["need"];return callback();}',
    "export const f='need';",
    'export const f="escaped \\\"need\\\"";',
    '// need\nexport const f=1;',
    '/* need ${need()} */ export const f=1;',
    'export const f=`need`;',
    'export const f=`need ${`inner need`} need`;',
    'export const f=`escaped \\${need()} need`;',
    'const tag=x=>x; export const f=tag`need`;',
    'const f="need ${need()}"; throw new Error("must not execute");',
    'import value from "need"; export const f="need";',
    'const astral="💡"; /* need */ export const f="need";',
  ]) assert.deepEqual(scan(source).checked[0].selected, [], source);
  assert.throws(() => scan('const deps={}; export const f=()=>{deps["need"];need();};'), /not defined/);
  assert.throws(() => scan('/* need */ export const f=;'), /cli-namespace-failed/);
});

test("CLI namespace excludes actual unchanged run/status/heartbeat text dependencies", () => {
  // The immutable real source survives the later production module moves.
  const source = gunzipSync(readFileSync(join(REPO, "tests/fixtures/cli-namespace-baseline.mjs.gz"))).toString("utf8");
  const names = JSON.parse(readFileSync(join(REPO, "tests/fixtures/cli-namespace.json"), "utf8")).names;
  // Exact unmodified function chunks, bounded by the next top-level declaration.
  const declarations = [...source.matchAll(/^(?:async )?function ([A-Za-z_$][\w$]*)\(/gm)];
  for (const [name, absent] of [["runHeavy", ["main", "heartbeat"]], ["handleStatus", ["main"]], ["heartbeat", ["main"]]]) {
    const index = declarations.findIndex(m => m[1] === name);
    assert.ok(index >= 0 && index + 1 < declarations.length);
    const chunk = source.slice(declarations[index].index, declarations[index + 1].index);
    for (const missing of absent) assert.ok(chunk.includes(missing), `${name} actually mentions ${missing}`);
    const bindings = names.filter(n => n !== name && !absent.includes(n));
    const fixture = bindings.map(n => `const ${n}=null;`).join("\n") + "\n" + chunk;
    const files = [{ path: name + ".mjs", source: fixture }];
    const selected = inspectNamespace(files, names, ambientEnv()).checked[0].selected;
    for (const missing of absent) assert.ok(!selected.includes(missing), `${name} text must not require ${missing}`);
    assert.throws(() => inspectNamespace([{ ...files[0], source: fixture + "\nmain();" }], names, ambientEnv()),
      /not defined/, `${name} executable missing main must still fail`);
  }
});

test("CLI namespace rejects Unicode escapes and malformed or incomplete child results", () => {
  const file = source => [{ path: "command.mjs", source }];
  for (const source of ['export const f=()=>n\\u0065ed();', 'export const f="\\u006e";', '// \\u006e\nexport const f=1;', 'export const f=`\\u006e`;']) {
    assert.throws(() => inspectNamespace(file(source), ["need"], ambientEnv()), /unsupported-unicode-escape/);
  }
  const request = { kind: "files", files: file("const need=1;"), names: ["need"] };
  assert.throws(() => decodeNamespaceResult({ status: 0, stdout: "broken JSON" }, request), /invalid-report/);
  for (const result of [
    { status: 1, stdout: '{"ok":true,"kind":"files","checked":[{"path":"command.mjs","selected":["need"]}]}' },
    { status: 0, stdout: '{"ok":true,"kind":"files","checked":[]}' },
    { status: 0, stdout: '{"ok":true,"kind":"files","checked":[{"path":"command.mjs","selected":[]}]}' },
    { status: 0, stdout: '{"ok":true,"kind":"files","checked":[{"path":"wrong.mjs","selected":[]}]}' },
    { status: 0, stdout: '{"ok":true,"kind":"files","checked":[{"path":"command.mjs","selected":["unknown"]}]}' },
    { status: 0, signal: "SIGTERM", stdout: '{"ok":true,"kind":"files","checked":[{"path":"command.mjs","selected":[]}]}' },
  ]) assert.throws(() => decodeNamespaceResult(result, request), /cli-namespace-/);
});

test("CLI namespace validates both report channels completely and fails on process errors", () => {
  const request = { kind: "files", names: ["need", "other"], files: [
    { path: "a.mjs", source: "const need=1,other=2;" },
    { path: "b.mjs", source: 'const text="need";' },
  ] };
  const checked = [{ path: "a.mjs", selected: ["need", "other"] }, { path: "b.mjs", selected: [] }];
  const result = (kind, rows=checked) => ({ status: 0, stdout: JSON.stringify({ ok: true, kind, checked: rows }) });
  assert.deepEqual(decodeNamespaceResult(result("files"), request, ambientEnv()).checked, checked);
  assert.deepEqual(decodeSelectionResult(result("selection"), request).checked, checked);
  const invalidRows = [
    [], checked.slice(0, 1), [...checked].reverse(), [...checked, checked[0]],
    [{ path: "a.mjs", selected: ["other", "need"] }, checked[1]],
    [{ path: "a.mjs", selected: ["need", "need"] }, checked[1]],
    [{ path: "wrong.mjs", selected: ["need", "other"] }, checked[1]],
    [{ path: "a.mjs", selected: ["need", "unknown"] }, checked[1]],
    [checked[0], { path: "b.mjs", selected: ["other"] }],
    [checked[0], { path: "b.mjs", selected: "need" }],
  ];
  for (const rows of invalidRows) {
    assert.throws(() => decodeNamespaceResult(result("files", rows), request, ambientEnv()), /cli-namespace-/);
    assert.throws(() => decodeSelectionResult(result("selection", rows), request), /cli-namespace-/);
  }
  // A structurally valid selector response is trusted only from our independent
  // selector process. Primary subsets must still fail against that expectation.
  for (const names of [[], ["need"], ["other"]]) {
    assert.throws(() => decodeNamespaceResult(result("files", [{ path: "a.mjs", selected: names }, checked[1]]), request, ambientEnv()),
      /incomplete-report/);
  }
  for (const kind of ["files", "selection"]) {
    const decode = r => kind === "files" ? decodeNamespaceResult(r, request, ambientEnv()) : decodeSelectionResult(r, request);
    for (const change of [{ status: 1 }, { signal: "SIGTERM" }, { error: new Error("ETIMEDOUT") },
      { stdout: "not JSON" }, { stdout: JSON.stringify({ ok: true, kind: "wrong", checked }) }]) {
      assert.throws(() => decode({ ...result(kind), ...change }), /cli-namespace-/);
    }
  }
  // A valid-looking primary cannot hide an independent oracle's source failure.
  const invalidSource = { ...request, files: [{ path: "a.mjs", source: "const =;" }, request.files[1]] };
  assert.throws(() => decodeNamespaceResult(result("files"), invalidSource, ambientEnv()), /cli-namespace-failed/);
});

test("CLI static closure excludes team code through every early dependency", () => {
  const report = inspectStaticClosure(REPO, "bin/waypost", ambientEnv());
  assert.ok(report.files.includes("bin/waypost.mjs"));
});

test("CLI static closure follows side effects, re-exports and cycles without executing modules", () => {
  const root = mkdtempSync(join(tmpdir(), "waypost-static space-"));
  mkdirSync(join(root, "scripts"));
  const put = (name, text) => writeFileSync(join(root, name), text);
  const scan = () => inspectStaticClosure(root, "entry.mjs", ambientEnv());
  put("entry.mjs", 'import "node:fs"; import "./core.mjs"; throw new Error("must not execute");');
  put("core.mjs", 'export * from "./cycle.mjs";');
  put("cycle.mjs", 'import "./core.mjs"; export const value=1;');
  put("scripts/team-hidden.mjs", 'export const value=1;');
  assert.deepEqual(scan().files, ["entry.mjs", "core.mjs", "cycle.mjs"]);
  for (const edge of [
    'import "./scripts/team-hidden.mjs";',
    'import {value} from "./scripts/team-hidden.mjs";',
    'export * from "./scripts/team-hidden.mjs";',
    'export {value} from "./scripts/team-hidden.mjs";',
  ]) {
    put("cycle.mjs", 'import "./core.mjs"; ' + edge);
    assert.throws(scan, error => /forbidden-team-static-import/.test(error.message)
      && error.chain.join(" → ") === "entry.mjs → core.mjs → cycle.mjs → scripts/team-hidden.mjs");
  }
  put("cycle.mjs", 'const text=`import "./scripts/team-hidden.mjs"`; /* import "./scripts/team-hidden.mjs"; */ const lazy=()=>import("./scripts/team-hidden.mjs");');
  assert.deepEqual(scan().files, ["entry.mjs", "core.mjs", "cycle.mjs"]);
  put("scripts/team.mjs", 'export const value=1;');
  put("core.mjs", 'import "./scripts/team.mjs";');
  assert.throws(scan, /forbidden-team-static-import/);
});

test("CLI static closure rejects missing, invalid, escaping and unresolved dependencies", () => {
  const root = mkdtempSync(join(tmpdir(), "waypost-static-errors-"));
  const scan = () => inspectStaticClosure(root, "entry.mjs", ambientEnv());
  writeFileSync(join(root, "entry.mjs"), 'import "./missing.mjs";');
  assert.throws(scan, /missing-module missing.mjs/);
  writeFileSync(join(root, "entry.mjs"), 'import "./broken.mjs";');
  writeFileSync(join(root, "broken.mjs"), 'export const = ;');
  assert.throws(scan, error => /invalid-module broken.mjs/.test(error.message)
    && error.chain.join(" → ") === "entry.mjs → broken.mjs");
  for (const specifier of ["unresolved-package", "node:not-a-builtin", "./broken.mjs?variant", "https://example.invalid/code.mjs"]) {
    writeFileSync(join(root, "entry.mjs"), `import ${JSON.stringify(specifier)};`);
    assert.throws(scan, /unsupported-import/);
  }
  const outside = mkdtempSync(join(tmpdir(), "waypost-static-outside-"));
  writeFileSync(join(outside, "module.mjs"), 'export const value=1;');
  writeFileSync(join(root, "entry.mjs"), `import ${JSON.stringify(pathToFileURL(join(outside, "module.mjs")).href)};`);
  assert.throws(scan, /outside-root/);
});

test("CLI static closure checks canonical symlink targets", t => {
  const root = mkdtempSync(join(tmpdir(), "waypost-static-link-"));
  mkdirSync(join(root, "scripts"));
  writeFileSync(join(root, "scripts", "team-hidden.mjs"), 'export const value=1;');
  try { symlinkSync(join(root, "scripts", "team-hidden.mjs"), join(root, "alias.mjs")); }
  catch (error) {
    if (process.platform === "win32" && ["EPERM", "EACCES"].includes(error.code)) return t.skip("symlink privilege unavailable");
    throw error;
  }
  writeFileSync(join(root, "entry.mjs"), 'import "./alias.mjs";');
  assert.throws(() => inspectStaticClosure(root, "entry.mjs", ambientEnv()), /forbidden-team-static-import/);
});

test("CLI static closure cannot pass on malformed reports or a failed child", () => {
  assert.throws(() => decodeClosureResult({ status: 0, stdout: "not JSON" }), /invalid-report/);
  for (const result of [
    { status: 1, stdout: '{"ok":true,"files":["entry.mjs"]}' },
    { status: 0, stdout: '{"ok":false,"error":"failed"}' },
    { status: 0, stdout: '{"ok":true,"files":[]}' },
    { status: 0, stdout: '{"ok":true,"files":[42]}' },
    { status: 0, signal: "SIGTERM", stdout: '{"ok":true,"files":["entry.mjs"]}' },
  ]) assert.throws(() => decodeClosureResult(result), /static-closure-/);
});

test("the standing context stays small — it is re-read on every turn", () => {
  const { proj } = bound();
  writeFileSync(join(proj, "CLAUDE.md"), "# rules\n", "utf8");
  waypost(proj, ["agents", "install", "--harness", "claude"]);
  waypost(proj, ["agents", "register"]);

  const block = readFileSync(join(proj, "CLAUDE.md"), "utf8")
    .match(/<!-- waypost:agents[\s\S]*?<!-- \/waypost:agents -->/)[0];
  assert.ok(block.length < 1300, `routing block is ${block.length} chars — it is in every turn`);
  // WP-18 Decision 3: the heavy-work rule reaches every project through this
  // same block, within the same budget above — not a separate, unbudgeted line.
  assert.ok(block.includes("Heavy work: `waypost run --heavy -- <cmd>`; no agents beside it."),
    "the block carries the heavy-work rule");

  // What a harness injects into the main context is the description of each
  // agent, not its prompt. That is why roles carry a short `summary`.
  const descriptions = roleNames().map((n) =>
    readFileSync(join(proj, ".claude", "agents", `${PREFIX}${n}.md`), "utf8")
      .match(/^description: (.*)$/m)[1]);
  for (const d of descriptions) {
    assert.ok(d.length < 230, `a per-role description of ${d.length} chars is paid for on every turn: ${d}`);
  }
  assert.ok(descriptions.join("").length < 700, "five descriptions, together, stay under ~150 tokens");
});

test("routine commands answer without pasting the vault into the context", () => {
  const { proj } = bound();
  waypost(proj, ["draft", "epic", "PS-1", "Epic", "--write"]);
  for (let i = 0; i < 12; i++) waypost(proj, ["draft", "adr", `Decision number ${i}`, "--write"]);
  waypost(proj, ["graph"]);

  const budgets = [
    [["brief"], 1500, "starts every session"],
    [["status"], 900, "asked whenever orientation is lost"],
    [["doctor"], 2000, "run before finishing work"],
    [["harnesses"], 700, "a lookup, not a reference dump"],
    [["agents", "list"], 900, "same"],
    [["search", "Decision number 7"], 900, "a search returns pointers, not documents"],
  ];
  // A temp state root: a heavy job live on this machine (another session's
  // suite) adds a line to brief and status, and that is not what is measured.
  const state = mkdtempSync(join(tmpdir(), "waypost-budget-state-"));
  for (const [args, max, why] of budgets) {
    const out = waypost(proj, args, { env: { HOME: state, USERPROFILE: state, XDG_STATE_HOME: state, LOCALAPPDATA: state } }).stdout;
    assert.ok(out.length < max, `\`waypost ${args.join(" ")}\` is ${out.length} chars (budget ${max}) — ${why}`);
  }
});

const BUDGET_MEMORY = 1000;
test("doctor --memory stays small with a Memory over every threshold", () => {
  for (const git of [true, false]) memoryBudget(git);
});

// git: the Memory's own HEAD held more pointers, so the lost-index line prints;
// without it, over half of the topics are orphans and the longer orphan line prints.
function memoryBudget(withGit) {
  const { proj } = bound();
  const home = mkdtempSync(join(tmpdir(), "waypost-memory-budget-"));
  const dir = memoryLocation(proj, home).dir;
  mkdirSync(dir, { recursive: true });
  const rows = Array.from({ length: 230 }, (_, i) => `- [t${i}](t${i}.md) ${"x".repeat(120)}`);
  // The Memory's own git HEAD held more pointers and a Format: line, so the lost-index finding fires too.
  writeFileSync(join(dir, "MEMORY.md"), "Format: grouped.\n" + rows.join("\n") + "\n- [u](u.md) [v](v.md) [w](w.md) [x](x.md) [y](y.md) [z](z.md)\n");
  if (withGit) {
    const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(home, "no-global-config") };
    for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) delete env[k];
    const g = (...args) => {
      const r = spawnSync("git", ["-c", "user.name=Fixture", "-c", "user.email=f@example.invalid", "-c", "commit.gpgsign=false", ...args],
        { cwd: dir, encoding: "utf8", env, timeout: 30000 });
      assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
    };
    g("init", "-q"); g("add", "-A"); g("commit", "-q", "-m", "memory");
  }
  // over lines and characters, 230 dead pointers; without git, 5 strays pointed so under 10 % is not reached
  writeFileSync(join(dir, "MEMORY.md"), rows.join("\n") + (withGit ? "" : "\n- [s](stray0.md) [s](stray1.md) [s](stray2.md) [s](stray3.md) [s](stray4.md)") + "\n");
  for (let i = 0; i < 40; i++) writeFileSync(join(dir, `stray${i}.md`), "s");
  for (let i = 0; i < 6; i++) writeFileSync(join(dir, `big${i}.md`), "y".repeat(60000));
  const r = spawnSync(process.execPath, [Waypost, "doctor", "--memory"], {
    encoding: "utf8", cwd: proj, timeout: 30000,
    env: { ...withoutClaudeEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, HOME: home, USERPROFILE: home, WAYPOST_NO_BEAT: "1" },
  });
  assert.equal(r.status, 1, r.stderr + r.stdout);
  assert.match(r.stdout, /^memory: exists /);
  assert.match(r.stdout, withGit ? /\[memory-index-lost\]/ : /⚠ \[memory-orphan-topic\]/);
  assert.match(r.stdout, /Owner only: /);
  assert.ok(r.stdout.length < BUDGET_MEMORY, `\`waypost doctor --memory\` is ${r.stdout.length} chars (budget ${BUDGET_MEMORY}, git ${withGit})`);
}

test("a query beats reading a derived view whole, and the gap widens with the vault", () => {
  const { proj, vault } = bound();
  waypost(proj, ["draft", "epic", "PS-1", "Epic", "--write"]);
  for (let i = 0; i < 12; i++) waypost(proj, ["draft", "adr", `Decision number ${i}`, "--write"]);
  waypost(proj, ["graph"]);

  const whole = readFileSync(join(vault, "graph.md"), "utf8");
  const one = waypost(proj, ["graph", "--for", "adr/decision-number-7.md"]).stdout;
  assert.match(one, /decision-number-7/);
  assert.ok(one.length * 5 < whole.length,
    `one node cost ${one.length} chars against ${whole.length} for the file — at 200 artifacts the file is the whole budget`);

  const missing = waypost(proj, ["graph", "--for", "adr/not-a-node.md"], { expectFail: true });
  assert.notEqual(missing.status, 0, "an unknown node is an error, not an empty answer");
  assert.match(missing.stderr, /vault-relative path/, "…and it says what a node key looks like");
});

// ─── setup and judgement ───────────────────────────────────────────────

test("one command leaves a project ready, and says what it did", () => {
  const proj = project();
  writeFileSync(join(proj, "CLAUDE.md"), "# rules\n", "utf8");   // a harness in use

  const denv = hermeticDiscoveryEnv();
  const dry = waypost(proj, ["setup", "--dry-run"], { env: denv }).stdout;
  assert.match(dry, /would bind vault/, "a dry run explains itself before touching anything");
  assert.ok(!existsSync(join(proj, ".waypost")), "…and touches nothing");

  const out = waypost(proj, ["setup"], { env: denv }).stdout;
  assert.match(out, /install roles for claude/, "the harness in use is detected, not asked about");
  assert.ok(existsSync(join(proj, ".waypost", "projectstore.json")), "bound");
  assert.ok(existsSync(join(proj, "vault", "adr", "README.md")), "vault scaffolded at a conventional path");
  assert.ok(existsSync(join(proj, ".claude", "agents", `${PREFIX}critic.md`)), "roles installed");
  assert.match(readFileSync(join(proj, "CLAUDE.md"), "utf8"), /waypost:agents/, "roles routed");
  assert.match(readFileSync(join(proj, ".gitignore"), "utf8"), /\.waypost\//, "mechanical findings repaired");

  const again = waypost(proj, ["setup"], { env: denv }).stdout;
  assert.match(again, /already bound/, "running it twice is safe and says so");
});

test("setup sees the harness it is running inside, not only the project's files", () => {
  // Measured 2026-09-30, from inside a real `codex` session (codex-cli
  // 0.159.2) in a repo containing a README and no marker of any kind:
  // `setup --dry-run` said "no harness detected" while detectHarness() in the
  // same directory said "codex". Codex exports CODEX_SANDBOX and
  // CODEX_SANDBOX_NETWORK_DISABLED and creates no project-local .codex/, so
  // there was nothing on disk for a file marker to match — the same shape
  // holds for any harness whose only trace is its own process.
  const proj = project();
  writeFileSync(join(proj, "README.md"), "# no harness marker here\n", "utf8");
  const denv = { ...hermeticDiscoveryEnv(), WAYPOST_HARNESS: "codex" };

  const dry = waypost(proj, ["setup", "--dry-run"], { env: denv }).stdout;
  assert.match(dry, /would install roles for codex/, "the running harness is evidence on its own");
  assert.ok(!/no harness detected/.test(dry), "…so the fallback is not printed over it");

  const out = waypost(proj, ["setup"], { env: denv }).stdout;
  // codex renders TOML, not markdown, so the assertion is over the rendered
  // set rather than over a filename: what setup promised is on disk.
  const wrote = readdirSync(join(proj, ".codex", "agents")).filter((n) => n.includes("critic"));
  assert.equal(wrote.length, 1, `the role file it named is actually written, not only announced: ${wrote}`);
});

test("a harness found by its env marker alone is seen, with no file and no process", () => {
  // The live evidence behind the fix: a codex session exports CODEX_SANDBOX
  // and creates no project file, so the env marker is the only thing there is.
  // The read this exercises is main()'s detectHarness() (bin/waypost:3672),
  // which the three tests above sidestep by pinning WAYPOST_HARNESS; setup's
  // own fallback is covered by the broken-registry-root test below.
  const proj = project();
  writeFileSync(join(proj, "README.md"), "# nothing but this\n", "utf8");
  const denv = { ...hermeticDiscoveryEnv(), CODEX_SANDBOX: "seatbelt" };
  delete denv.WAYPOST_HARNESS;

  assert.match(waypost(proj, ["setup", "--dry-run"], { env: denv }).stdout,
    /would install roles for codex/, "the declared env marker is evidence on its own");
  // And the same project without it is not: the emptying above must disable
  // detection, not leave it stuck on.
  assert.match(waypost(proj, ["setup", "--dry-run"], { env: hermeticDiscoveryEnv() }).stdout,
    /no harness detected/, "and the neutralised env really is neutral");
});

test("a foreign WAYPOST_HOME costs neither half of the answer, and is said out loud", () => {
  // pluginRoot() honours WAYPOST_HOME, and every spawn this CLI makes is given
  // WAYPOST_HOME=ROOT — but an in-process import is not, and reading the
  // registry in-process is what makes setup's union one detection rather than
  // two. Three ways that went wrong, all measured, one case each:
  //
  //   a root that does not exist     → registry() throws, and both halves
  //                                    degraded to "no harness detected";
  //   a root with a valid registry   → no throw at all, so the diagnostic never
  //                                    fired and the ids came from that root:
  //                                    this project was offered for a harness
  //                                    this tool has never heard of, and an
  //                                    inherited WAYPOST_HARNESS was validated
  //                                    against the wrong id list;
  //   registry() is memoized          → main()'s own detection read it first,
  //                                    so the fix has to cover that read too or
  //                                    every later read inherits the answer.
  const proj = project();
  writeFileSync(join(proj, "CLAUDE.md"), "# rules\n", "utf8");
  const denv = { ...hermeticDiscoveryEnv(), WAYPOST_HOME: join(proj, "nope") };

  const dry = waypost(proj, ["setup", "--dry-run"], { env: denv });
  assert.match(dry.stdout, /^would install roles for claude$/m,
    `the project's markers still count: ${dry.stdout}`);
  assert.ok(!/no harness detected/.test(dry.stdout), "…rather than both halves failing together");

  // The running half: when the registry throws on a foreign root, the fallback
  // path is exercised and the env marker is still read; main()'s detection is
  // pinned under that same root by withRegistryHome() now.
  const both = waypost(proj, ["setup", "--dry-run"],
    { env: { ...denv, CODEX_SANDBOX: "seatbelt", WAYPOST_HARNESS: "" } });
  assert.match(both.stdout, /^would install roles for claude, codex$/m,
    `and the harness it is running inside is still asked: ${both.stdout}`);

  // A foreign root that *does* resolve is the case that must not be answered
  // from it, and it answers nothing by throwing — so nothing is said either.
  const other = project();
  mkdirSync(join(other, "harnesses"), { recursive: true });
  writeFileSync(join(other, "harnesses", "onlymine.json"),
    `${JSON.stringify({ id: "onlymine", name: "Only Mine", detect: ["CLAUDE.md"] })}\n`, "utf8");
  const vdenv = { ...hermeticDiscoveryEnv(), WAYPOST_HOME: other };
  const foreign = waypost(proj, ["setup", "--dry-run"], { env: vdenv });
  assert.match(foreign.stdout, /^would install roles for claude$/m,
    `this tool's own registry, not that root's: ${foreign.stdout}`);
  assert.ok(!/onlymine/.test(foreign.stdout + foreign.stderr),
    "an id this tool has never heard of is not named");

  // …and an inherited harness is not validated against that root's id list,
  // which used to discard it silently.
  const inh = waypost(proj, ["setup", "--dry-run"], { env: { ...vdenv, WAYPOST_HARNESS: "claude" } });
  assert.match(inh.stdout, /^would install roles for claude$/m,
    `an inherited harness survives a foreign root: ${inh.stdout}`);

  // A real run must not abort mid-command either: the child rejects an id the
  // parent invented, which is the half-configured-project shape this fixes.
  const live = waypost(proj, ["setup"], { env: vdenv });
  assert.ok(existsSync(join(proj, ".claude", "agents")),
    `the install completes under a foreign root: ${live.stderr}`);

  // A registry that cannot be parsed is a different failure and gets said —
  // once per read that wanted it, named, so one half going quiet is visible.
  mkdirSync(join(proj, ".waypost", "harnesses"), { recursive: true });
  writeFileSync(join(proj, ".waypost", "harnesses", "x.json"), "not json\n", "utf8");
  const broken = waypost(proj, ["setup", "--dry-run"], { env: hermeticDiscoveryEnv() });
  assert.match(broken.stderr, /not valid JSON/, `the reason is on stderr, not swallowed: ${broken.stderr}`);
  for (const what of ["the project's harnesses", "the running harness"]) {
    assert.ok(broken.stderr.includes(`cannot read the harness registry for ${what}`),
      `…attributed per read, and both are reported: ${broken.stderr}`);
  }

  // An explicit --harness short-circuits the reads entirely, so an explicit
  // decision neither fails nor complains on a registry it never consults.
  const decided = waypost(proj, ["setup", "--dry-run", "--harness", "gemini"],
    { env: { ...hermeticDiscoveryEnv(), WAYPOST_HOME: join(proj, "nope") } });
  assert.match(decided.stdout, /^would install roles for gemini$/m, `the flag still decides: ${decided.stdout}`);
  assert.ok(!/harness registry/.test(decided.stderr),
    `and asks nothing it was told the answer to: ${decided.stderr}`);
});

test("setup is idempotent in the harness set it writes: two runs, same list", () => {
  // The shape that breaks: `setup` writes markers (a roles directory, the
  // shared skills directory, a block-only AGENTS.md) and detection is by
  // directory, so the guess can make itself true. A second run must not believe
  // more than the first. Runs on the E-1 fixture — a project holding only
  // waypost's own routing block, which markerCounts() strips — so a setup that
  // re-detected with a bare existsSync would conjure codex and opencode here.
  const proj = project();
  mkdirSync(join(proj, ".pi"), { recursive: true });
  writeFileSync(join(proj, "README.md"), "# solo pi\n", "utf8");
  writeFileSync(join(proj, "AGENTS.md"),
    "<!-- waypost:agents v3 (managed by waypost — edit outside the markers) -->\n<!-- /waypost:agents -->\n", "utf8");
  const denv = hermeticDiscoveryEnv();

  const first = waypost(proj, ["setup", "--dry-run"], { env: denv }).stdout;
  assert.match(first, /would install roles for pi/, "the project's own harness");
  assert.ok(!/codex/.test(first), "waypost's own block is not a marker (E-1)");

  waypost(proj, ["setup"], { env: denv });
  const second = waypost(proj, ["setup", "--dry-run"], { env: denv }).stdout;
  assert.match(second, /would install roles for pi/, "…and the second run agrees with the first");
  assert.ok(!/codex|opencode/.test(second), "nothing setup itself wrote is mistaken for evidence");
  assert.ok(!existsSync(join(proj, ".codex")), "and no unrequested directory appears");
});

test("a harness from the project and the one running are both installed", () => {
  const proj = project();
  writeFileSync(join(proj, "CLAUDE.md"), "# rules\n", "utf8");
  const denv = { ...hermeticDiscoveryEnv(), WAYPOST_HARNESS: "codex" };

  assert.match(waypost(proj, ["setup", "--dry-run"], { env: denv }).stdout,
    /would install roles for claude, codex/, "neither source wins; the union is named");

  waypost(proj, ["setup"], { env: denv });
  assert.ok(existsSync(join(proj, ".claude", "agents", `${PREFIX}critic.md`)), "the one the project shows");
  const codex = readdirSync(join(proj, ".codex", "agents")).filter((n) => n.includes("critic"));
  assert.equal(codex.length, 1, `and the one it is running inside, not just the first: ${codex}`);
});

test("an explicit --harness still overrides what is running and what is on disk", () => {
  const proj = project();
  writeFileSync(join(proj, "CLAUDE.md"), "# rules\n", "utf8");
  const denv = { ...hermeticDiscoveryEnv(), WAYPOST_HARNESS: "codex" };

  const dry = waypost(proj, ["setup", "--dry-run", "--harness", "gemini"], { env: denv }).stdout;
  // Anchored at the end of the line, and checked over the whole output: the
  // unanchored form passes on a union label too ("would install roles for
  // gemini, claude" contains it), and a prefix split only inspects the
  // preamble, which cannot name a harness at all — so neither would notice an
  // override that had stopped overriding.
  assert.match(dry, /^would install roles for gemini$/m, "the flag is a decision, not a hint");
  assert.ok(!/claude|codex/.test(dry), `…and neither other source is named anywhere: ${dry}`);
});

test("re-binding the same vault keeps the language and layout the project chose", () => {
  const proj = project();
  const read = () => JSON.parse(readFileSync(join(proj, ".waypost", "projectstore.json"), "utf8"));
  waypost(proj, ["bind", join(proj, "vault"), "--lang", "ru"]);
  waypost(proj, ["bind", join(proj, "vault")]);
  assert.equal(read().language, "ru", "a flag not repeated is not a request to reset");
  assert.equal(read().layout, "engineering");
  waypost(proj, ["bind", join(proj, "vault"), "--lang", "en"]);
  assert.equal(read().language, "en", "an explicit flag still changes it");
});

test("the binding follows the checkout: stored relative inside the project, resolved where the tree is mounted", () => {
  const { proj } = bound();
  const stored = () => JSON.parse(readFileSync(join(proj + "-elsewhere", ".waypost", "projectstore.json"), "utf8")).vault_path;
  // The same tree under another path — what a second machine, or another OS,
  // sees of a checkout shared between them (ADR-0007 addendum).
  const moved = proj + "-elsewhere";
  TMP_DIRS.push(moved);
  renameSync(proj, moved);
  const st = waypost(moved, ["status"]).stdout;
  assert.ok(st.includes(`vault   ${join(moved, "vault")}`), st);
  assert.doesNotMatch(st, /missing/, "the binding must not point at the old mount");
  assert.equal(waypost(moved, ["doctor", "--install"], { expectFail: true }).stdout.includes("vault_path"), false);
  // Saving the config through the tool keeps the relative form.
  waypost(moved, ["agents", "model", "default", "sonnet"]);
  assert.equal(stored(), "vault", "writeConfig re-relativises what readConfig resolved");
  // A vault outside the project has nothing to be relative to.
  const other = project();
  const away = mkdtempSync(join(tmpdir(), "waypost-away-"));
  waypost(other, ["bind", away]);
  assert.equal(JSON.parse(readFileSync(join(other, ".waypost", "projectstore.json"), "utf8")).vault_path, away);
  // The pure rules, including the vault that IS the project.
  const prev = process.env.WAYPOST_PROJECT_DIR;
  process.env.WAYPOST_PROJECT_DIR = moved;
  try {
    assert.equal(storedVaultPath(moved), ".");
    assert.equal(storedVaultPath(join(moved, "docs", "vault")), "docs/vault");
    assert.equal(storedVaultPath(away), away);
    assert.equal(resolveVaultPath("."), moved);
    assert.equal(resolveVaultPath("docs/vault"), join(moved, "docs", "vault"));
    assert.equal(resolveVaultPath(away), away);
    assert.equal(resolveVaultPath(undefined), undefined, "an unbound config stays unbound");
  } finally {
    if (prev === undefined) delete process.env.WAYPOST_PROJECT_DIR; else process.env.WAYPOST_PROJECT_DIR = prev;
  }
});

test("setup adopts a vault the project already has instead of making a second one", () => {
  const proj = project();
  mkdirSync(join(proj, "docs", "vault", "adr"), { recursive: true });
  waypost(proj, ["setup"], { env: hermeticDiscoveryEnv() });
  const cfg = JSON.parse(readFileSync(join(proj, ".waypost", "projectstore.json"), "utf8"));
  assert.match(cfg.vault_path, /docs\/vault$/, "an existing vault is found, not duplicated");
});

test("next shares only adjacent equal-priority command lines after selecting eight actions", () => {
  const { proj, vault } = bound();
  writeFileSync(join(vault, ".projectstore.json"), JSON.stringify({ self_install: "off" }));
  const cases = JSON.parse(readFileSync(join(REPO, "tests", "fixtures", "next-action-cases.json"), "utf8"));
  const preload = pathToFileURL(join(REPO, "tests", "fixtures", "next-script-responses.mjs")).href;
  const trace = join(proj, "producer-calls.jsonl");
  const version = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")).version;
  for (const c of cases) {
    const target = c.unbound ? project() : proj;
    const env = { WAYPOST_NO_BEAT: "1", NODE_OPTIONS: `--import=${preload}`, NEXT_FIXTURE_ROOT: REPO,
      NEXT_FIXTURE_DATA: JSON.stringify(c.data), NEXT_FIXTURE_TRACE: trace };
    for (const args of [["next"], []]) {
      writeFileSync(trace, "");
      const r = waypost(target, args, { env, expectFail: !!c.status });
      assert.equal(r.status, c.status || 0, c.name);
      assert.equal(r.stderr, "", c.name);
      let expected = c.expected;
      if (!args.length && !c.unbound) expected = `waypost ${version} · vault ${vault}\n\n` + expected
        + (c.status ? "" : "\nwaypost brief (orientation) · waypost help (every command)\n");
      if (!c.unbound || args.length) assert.equal(r.stdout, expected, c.name + " " + args.join(" "));
      else assert.match(r.stdout, /not set up[\s\S]*waypost setup/);
      const calls = readFileSync(trace, "utf8").trim().split("\n").filter(Boolean).map(JSON.parse);
      assert.deepEqual(calls, (c.unbound ? [] : c.status ? ["doctor"] : ["doctor", "sessions", "ready"])
        .map(name => ({ name, args: ["--json"] })), "only the original JSON producer calls: " + c.name);
      if (c.name === "nine" && args.length) assert.ok(r.stdout.length <= 150, "eight visible guard actions keep a fixed text budget");
    }
  }
});

test("`waypost next` ranks what to do, and `waypost` alone answers the two real questions", () => {
  const proj = project();
  assert.match(waypost(proj, []).stdout, /not set up[\s\S]*waypost setup/,
    "an unconfigured project is told the one command that configures it");

  waypost(proj, ["setup"], { env: hermeticDiscoveryEnv() });
  waypost(proj, ["draft", "epic", "PS-1", "Epic", "--write"]);
  waypost(proj, ["draft", "story", "PS-1", "Story", "--write"]);
  writeFileSync(join(proj, "vault", "kanban.md"), "hand-broken\n", "utf8");

  const next = waypost(proj, ["next"]).stdout;
  assert.match(next, /kanban\.md is out of sync/, "a real inconsistency is surfaced");
  assert.match(next, /waypost reconcile --write/, "…with the command that fixes it");
  assert.ok(next.length < 900, `next is a decision aid, not a report: ${next.length} chars`);

  waypost(proj, ["reconcile", "--write"]);
  const clean = waypost(proj, ["next"]).stdout;
  assert.ok(!/kanban/.test(clean), "and it stops mentioning what is fixed");
});

test("presence beats on its own, so another device sees this session without being told", () => {
  const proj = project();
  waypost(proj, ["setup"], { env: hermeticDiscoveryEnv() });
  waypost(proj, ["doctor"], { session: "auto-1" });          // any working command
  const state = JSON.parse(waypost(proj, ["sessions", "--json"], { session: "auto-2" }).stdout);
  assert.ok(state.active.some((s) => s.id === "auto-1"),
    "a session that only ran doctor is still visible to the next device");
});

// ─── --project / --home (P2-8, A-8/A-9) ─────────────────────────────────

test("--project/--home only capture a value when they lead argv, not a token that follows the command", () => {
  const { proj, vault } = bound();
  // `status` ignores its own argv entirely, so this isolates main()'s global
  // flag scan: a trailing "--project somewhere-else" used to be stripped out
  // and silently repointed WAYPOST_PROJECT_DIR (A-8), making an already-bound
  // project report as unbound.
  const r = waypost(proj, ["status", "--project", "somewhere-else"]);
  assert.match(r.stdout, new RegExp(vault.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    "status still reports the real bound vault, not one derived from a trailing token");
});

test("a leading --project expands `~` the same way `bind` does", () => {
  const fakeHome = mkdtempSync(join(tmpdir(), "waypost-home-"));
  const target = join(fakeHome, "proj");
  mkdirSync(target, { recursive: true });
  spawnSync("git", ["init", "-q"], { cwd: target });
  const r = spawnSync(process.execPath, [Waypost, "--project", "~/proj", "bind", join(target, "vault")], {
    encoding: "utf8", env: { ...ambientEnv(), WAYPOST_HOME: REPO, HOME: fakeHome, USERPROFILE: fakeHome },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(target, ".waypost", "projectstore.json")),
    "~ resolved against HOME (A-9), not as a literal two-character path segment");
});

// ── Instruction files found through real use ───────────────────────────
//
// Three defects a downstream project hit while running the contour for real:
// the block never reached a project whose rules live in .claude/CLAUDE.md, it
// was written twice for a harness that already had an instruction file, and the
// duplicate check could not see either copy.

test("register: the block reaches .claude/CLAUDE.md, the layout many projects use", () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-instr-"));
  mkdirSync(join(proj, ".claude"), { recursive: true });
  writeFileSync(join(proj, ".claude", "CLAUDE.md"), "# rules\n\nproject rules live here\n", "utf8");

  const r = spawnSync(process.execPath, [Waypost, "agents", "register"], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
  });
  assert.equal(r.status, 0, r.stderr);
  const text = readFileSync(join(proj, ".claude", "CLAUDE.md"), "utf8");
  assert.match(text, /waypost:agents/, "a project keeping rules there used to need a local adapter override");
  assert.match(text, /^# rules$/m, "the existing content is kept");
  assert.ok(!existsSync(join(proj, "CLAUDE.md")), "and no second instruction file is invented at the root");
});

test("register: a harness that already has an instruction file gets no second one", () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-instr2-"));
  mkdirSync(join(proj, ".codex"), { recursive: true });
  writeFileSync(join(proj, "AGENTS.md"), "# agents\n", "utf8");

  spawnSync(process.execPath, [Waypost, "agents", "register"], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
  });
  assert.match(readFileSync(join(proj, "AGENTS.md"), "utf8"), /waypost:agents/);
  assert.ok(!existsSync(join(proj, ".codex", "AGENTS.md")),
    "Codex reads AGENTS.md from the project root down, never .codex/AGENTS.md");
});

test("doctor: one block per instruction file is correct, two in one file is not", () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-instr3-"));
  mkdirSync(join(proj, ".claude"), { recursive: true });
  writeFileSync(join(proj, ".claude", "CLAUDE.md"), "# rules\n", "utf8");
  writeFileSync(join(proj, "AGENTS.md"), "# agents\n", "utf8");
  const run = (args) => spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
  });
  run(["bind", join(proj, "vault")]); // install checks need a bound vault to run
  run(["agents", "register"]);

  const clean = JSON.parse(run(["doctor", "--install", "--json"]).stdout);
  assert.ok(!clean.some((f) => f.check === "agents-block"),
    "two files each holding one block is the normal shape — every harness reads its own");

  const p = join(proj, "AGENTS.md");
  writeFileSync(p, readFileSync(p, "utf8") + readFileSync(p, "utf8"), "utf8");
  const dirty = JSON.parse(run(["doctor", "--install", "--json"]).stdout);
  const dup = dirty.find((f) => f.check === "agents-block");
  assert.ok(dup, "two blocks in one file is what register cannot produce, so it is a defect");
  assert.match(dup.message, /in AGENTS\.md/);
});

test("register: a harness documented not to read AGENTS.md still gets its own file", () => {
  // windsurf/cline/trae/lingma/roo carry instructions_shared_ok: false because
  // their own notes say AGENTS.md support is undocumented. A rule that stopped at
  // "a shared file exists, so we are done" silently removed their integration.
  for (const [dir, own] of [
    [".windsurf", ".windsurf/rules/waypost-agents.md"],
    [".clinerules", ".clinerules/waypost-agents.md"],
    [".trae", ".trae/rules/project_rules.md"],
  ]) {
    const proj = mkdtempSync(join(tmpdir(), "wp-shared-"));
    mkdirSync(join(proj, dir), { recursive: true });
    writeFileSync(join(proj, "AGENTS.md"), "# agents\n", "utf8");
    spawnSync(process.execPath, [Waypost, "agents", "register"], {
      encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
    });
    assert.match(readFileSync(join(proj, own), "utf8"), /waypost:agents/,
      `${own} must carry the block even though AGENTS.md exists`);
  }
});

test("register: a harness that does read the shared file gets one target, not two", () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-shared2-"));
  mkdirSync(join(proj, ".codex"), { recursive: true });
  mkdirSync(join(proj, ".claude"), { recursive: true });
  writeFileSync(join(proj, "AGENTS.md"), "# agents\n", "utf8");
  spawnSync(process.execPath, [Waypost, "agents", "register"], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
  });
  assert.match(readFileSync(join(proj, "AGENTS.md"), "utf8"), /waypost:agents/);
  assert.ok(!existsSync(join(proj, ".codex", "AGENTS.md")), "codex reads AGENTS.md; a second copy is read twice");
  assert.ok(!existsSync(join(proj, ".claude", "CLAUDE.md")), "so does Claude Code");
});

test("register: an existing .claude/CLAUDE.md is preferred over inventing one", () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-shared3-"));
  mkdirSync(join(proj, ".claude"), { recursive: true });
  writeFileSync(join(proj, ".claude", "CLAUDE.md"), "# rules\n", "utf8");
  spawnSync(process.execPath, [Waypost, "agents", "register"], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
  });
  assert.match(readFileSync(join(proj, ".claude", "CLAUDE.md"), "utf8"), /waypost:agents/);
  assert.ok(!existsSync(join(proj, "CLAUDE.md")));
});

// G-1, corrected by WP-19: in .claude/CLAUDE.md, `@AGENTS.md` resolves to
// .claude/AGENTS.md (Claude Code resolves against the importing file), so it
// reaches nothing — and the block must go into .claude/CLAUDE.md itself.
test("instructionTargets: `@AGENTS.md` in .claude/CLAUDE.md is not an import of the root AGENTS.md", () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-shared4-"));
  mkdirSync(join(proj, ".claude"), { recursive: true });
  writeFileSync(join(proj, "AGENTS.md"), "# agents\n", "utf8");
  writeFileSync(join(proj, ".claude", "CLAUDE.md"), "@AGENTS.md\n", "utf8");
  const targets = instructionTargets(proj);
  assert.ok(targets.includes(".claude/CLAUDE.md"),
    "the import names .claude/AGENTS.md; without the block Claude Code sees no rules");
});

test("instructionTargets: a root CLAUDE.md importing `@../AGENTS.md` points outside the project, not at its AGENTS.md", () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-shared4c-"));
  writeFileSync(join(proj, "AGENTS.md"), "# agents\n", "utf8");
  writeFileSync(join(proj, "CLAUDE.md"), "@../AGENTS.md\n", "utf8");
  assert.ok(instructionTargets(proj).includes("CLAUDE.md"));
});

// Claude Code resolves an import against the importing file, so in
// .claude/CLAUDE.md the root AGENTS.md is `@../AGENTS.md` — the form this
// repository now uses. It is the same import, and must not be read as "none".
test("instructionTargets: `@../AGENTS.md` in .claude/CLAUDE.md is an import of the root AGENTS.md", () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-shared4b-"));
  mkdirSync(join(proj, ".claude"), { recursive: true });
  writeFileSync(join(proj, "AGENTS.md"), "# agents\n", "utf8");
  writeFileSync(join(proj, ".claude", "CLAUDE.md"), "@../AGENTS.md\n", "utf8");
  assert.deepEqual(instructionTargets(proj), ["AGENTS.md"]);
});

test("instructionTargets: an own file with no import keeps today's behaviour (both targets)", () => {
  const proj = mkdtempSync(join(tmpdir(), "wp-shared5-"));
  mkdirSync(join(proj, ".claude"), { recursive: true });
  writeFileSync(join(proj, "AGENTS.md"), "# agents\n", "utf8");
  writeFileSync(join(proj, ".claude", "CLAUDE.md"), "# project-specific rules, no import\n", "utf8");
  const targets = instructionTargets(proj);
  assert.ok(targets.includes("AGENTS.md"));
  assert.ok(targets.includes(".claude/CLAUDE.md"),
    "with no import, .claude/CLAUDE.md must still get the block — Claude Code has no other way to see it");
});

// The command next recommends must work in a session with no file markers.
test("direct installers include the running harness but uninstall remains marker-only", () => {
  for (const kind of ["agents", "skills"]) {
    const { proj } = bound();
    const env = { CODEX_SANDBOX: "seatbelt" };
    const noFiles = waypost(proj, [kind, "uninstall"], { env, expectFail: true });
    assert.equal(noFiles.status, 1, "uninstall does not infer targets from the session");
    assert.match(noFiles.stderr, /no harness detected/);
    const result = JSON.parse(waypost(proj, [kind, "install", "--json"], { env }).stdout);
    assert.ok(result.some((r) => r.action === "created"));
    assert.ok(existsSync(join(proj, kind === "agents" ? ".codex/agents/waypost-critic.toml" : ".agents/skills/waypost-story/SKILL.md")));
    assert.ok(!existsSync(join(proj, ".claude")));
    assert.ok(!existsSync(join(proj, ".antigravity")));
  }
});

test("direct installers union project and running evidence and explicit harness wins", () => {
  for (const kind of ["agents", "skills"]) {
    const { proj } = bound();
    writeFileSync(join(proj, "CLAUDE.md"), "# User instructions\n");
    const env = { WAYPOST_HARNESS: "codex" };
    const mixed = JSON.parse(waypost(proj, [kind, "install", "--json"], { env }).stdout);
    assert.ok(existsSync(join(proj, ".claude", kind === "agents" ? "agents/waypost-critic.md" : "skills/waypost-story/SKILL.md")));
    assert.ok(existsSync(join(proj, kind === "agents" ? ".codex/agents/waypost-critic.toml" : ".agents/skills/waypost-story/SKILL.md")));
    const paths = mixed.filter((r) => r.path).map((r) => r.path);
    assert.equal(paths.length, new Set(paths).size, "one install per file");

    const other = bound().proj;
    const explicit = waypost(other, [kind, "install", "--harness", "claude"], { env });
    assert.equal(explicit.status, 0);
    assert.ok(!existsSync(join(other, ".codex")));
    assert.ok(!existsSync(join(other, ".agents")));
  }
});

test("direct installers refuse neutral, unknown and provider sessions without markers", () => {
  for (const kind of ["agents", "skills"]) for (const h of ["unknown", "not-a-harness", providerIds()[0]]) {
    const { proj } = bound();
    const result = waypost(proj, [kind, "install"], { env: { WAYPOST_HARNESS: h }, expectFail: true });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /no harness detected/);
    assert.ok(!existsSync(join(proj, ".codex")));
  }
});

test("brief uses its executable registry even with a foreign WAYPOST_HOME", () => {
  const { proj } = bound();
  const foreign = mkdtempSync(join(tmpdir(), "waypost-foreign-"));
  const env = { WAYPOST_HARNESS: "codex", WAYPOST_HOME: foreign };
  const first = waypost(proj, ["brief"], { env });
  assert.match(first.stdout, /installed 5 role file/);
  assert.match(first.stdout, /installed 10 skill/);
  assert.match(first.stdout, /## Where things live/);
  assert.equal(first.stderr, "");
  const again = waypost(proj, ["brief"], { env });
  assert.doesNotMatch(again.stdout, /installed/);
});

test("brief reports partial repair failures without losing orientation", () => {
  const { proj } = bound();
  mkdirSync(join(proj, ".agents"));
  writeFileSync(join(proj, ".agents", "skills"), "not a directory\n");
  const result = waypost(proj, ["brief"], { env: { WAYPOST_HARNESS: "codex" } });
  assert.match(result.stdout, /## Where things live/);
  assert.match(result.stderr, /waypost brief: could not repair codex:/);
  assert.match(result.stderr, /Some files may have been installed/);
  assert.match(result.stderr, /rerun `waypost brief`/);
  assert.ok(existsSync(join(proj, ".codex", "agents", "waypost-critic.toml")), "failure happened after roles were installed");
});

test("role status can inspect one harness without scanning foreign role paths", async () => {
  const { proj } = bound();
  const { status } = await import("../scripts/agents.mjs");
  const all = status({ proj });
  assert.deepEqual(status({ proj, ids: ["codex"] }), all.filter((r) => r.harness === "codex"));
  mkdirSync(join(proj, ".opencode", "agents", "waypost-critic.md"), { recursive: true });
  assert.throws(() => status({ proj }), /EISDIR/);
  const brief = waypost(proj, ["brief"], { env: { WAYPOST_HARNESS: "codex" } });
  assert.equal(brief.stderr, "");
  assert.match(brief.stdout, /installed 5 role file/);
});

test("a lazy import failure names the file that failed, not only the entry module", () => {
  const root = mkdtempSync(join(tmpdir(), "waypost-import-failure-"));
  for (const dir of ["bin", "scripts"]) cpSync(join(REPO, dir), join(root, dir), { recursive: true });
  cpSync(join(REPO, "package.json"), join(root, "package.json"));
  writeFileSync(join(root, "scripts", "handoff.mjs"), "export const x = ;\n", { flag: "a" });
  const r = spawnSync(process.execPath, [join(root, "bin", "waypost.mjs"), "handoff", "show", "x"],
    { encoding: "utf8", env: { ...ambientEnv(), WAYPOST_NO_BEAT: "1", WAYPOST_NO_STATE_MIGRATION: "1" } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /requested \.\/cli\/handoff\.mjs: .*\(at .*scripts[\\/]handoff\.mjs:\d+\)/);
});

test("version and help answer before harness detection, process probes and state work", () => {
  const root = mkdtempSync(join(tmpdir(), "waypost-info-tree-"));
  for (const dir of ["bin", "scripts"]) cpSync(join(REPO, dir), join(root, dir), { recursive: true });
  cpSync(join(REPO, "package.json"), join(root, "package.json"));
  // Importing agents.mjs (detectHarness) or presence.mjs (harnessProcess) leaves a mark.
  for (const m of ["agents", "presence"])
    writeFileSync(join(root, "scripts", `${m}.mjs`), `\n(await import("node:fs")).appendFileSync(process.env.WAYPOST_TEST_MARK, "${m}\\n");\n`, { flag: "a" });
  const home = mkdtempSync(join(tmpdir(), "waypost-info-home-"));
  const proj = mkdtempSync(join(tmpdir(), "waypost-info-proj-"));
  const mark = join(home, "mark");
  const go = a => {
    writeFileSync(mark, "");
    const r = spawnSync(process.execPath, [join(root, "bin", "waypost.mjs"), ...a], { encoding: "utf8", env: { ...ambientEnv(), HOME: home,
      USERPROFILE: home, WAYPOST_HOME: undefined, WAYPOST_PROJECT_DIR: proj, WAYPOST_TEST_MARK: mark,
      WAYPOST_HARNESS: undefined, WAYPOST_SESSION_ID: undefined, WAYPOST_PROC: undefined } });
    return { r, marks: readFileSync(mark, "utf8") };
  };
  assert.match(go(["prompt", "heavy"]).marks, /agents/, "control: an ordinary command detects the harness");
  for (const a of ["version", "--version", "-v", "help", "--help", "-h"]) {
    const { r, marks } = go([a]);
    assert.equal(r.status, 0, a);
    assert.match(r.stdout, /v/.test(a) ? /^\d+\.\d+\.\d+/ : /^waypost — /, a);
    assert.equal(marks, "", `${a} imported neither agents nor presence`);
  }
  assert.deepEqual(readdirSync(proj), [], "no project files were created");
});

test("a reader that closes early (`| head`) ends an in-process command quietly, with no EPIPE stack", { skip: process.platform === "win32" }, () => {
  const entry = fileURLToPath(new URL("../bin/waypost.mjs", import.meta.url));
  const probe = JSON.stringify({ cores: 8, busy: 0, available: 8 * 1024 ** 3, total: 16 * 1024 ** 3 });
  const r = spawnSync("sh", ["-c", `"${process.execPath}" "${entry}" capacity | true`], { encoding: "utf8", timeout: 30000, env: { ...process.env, WAYPOST_NO_BEAT: "1", WAYPOST_CAPACITY_PROBE: probe, WAYPOST_DISK_CHECK: "off" } });
  assert.doesNotMatch(r.stderr, /EPIPE|Unhandled 'error'/, r.stderr);
});
