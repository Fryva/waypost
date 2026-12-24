// Waypost CLI: artifacts.
import { isInsideVault, pathUnder, realPath, storyPathOf, storyRefOf, writeFileAtomic } from "../../scripts/lib.mjs";
import { noVault } from "../../scripts/no-vault.mjs";
import { ROOT, SCRIPT, SCRIPT_URL, fail, flag, opt, positionals, readConfig, runJson } from "./core.mjs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

// ─── draft ─────────────────────────────────────────────────────────────

function handleDraft(args) {
  const pos = positionals(args);
  const [kind, ...rest] = pos;
  if (!kind || !rest.length) {
    fail('draft <adr|spec|epic|story|research|concept|meeting|runbook> "<title>" [--write] [--lang <code>]\n' +
         '       draft epic <EPIC-ID> "<title>"   |   draft story <EPIC-ID> "<title>"');
  }
  const lang = opt(args, "--lang");
  const out = runJson("draft", [kind, ...rest, ...(lang ? ["--lang", lang] : [])]);
  if (!flag(args, "--write")) {
    if (flag(args, "--json")) { process.stdout.write(JSON.stringify(out, null, 2) + "\n"); return; }
    // A preview used to print the whole rendered artifact — several hundred
    // tokens of template the reader is about to see on disk anyway. What a
    // decision needs is: where it lands, what the index row says, what is wrong.
    process.stdout.write(`would create ${out.path}\n`);
    if (out.index && out.index.line) process.stdout.write(`index row     ${out.index.line}\n`);
    if (out.collision) process.stdout.write(`⚠️  collision  "${out.collision.identity || ""}" already exists as ${out.collision.with}\n`);
    for (const w of out.warnings || []) process.stdout.write(`⚠️  ${w}\n`);
    const head = String(out.content).split("\n").slice(0, 8).join("\n");
    process.stdout.write(`\n${head}\n…\n\n--write to create it · --json for the full payload\n`);
    return;
  }
  if (out.collision) {
    fail(`topic collision: "${out.collision.identity || kind}" already exists as ${out.collision.with}. ` +
         "Extend that artifact, or pick a different title.");
  }
  if (existsSync(out.path)) fail(`refusing to overwrite ${out.path}`);
  mkdirSync(dirname(out.path), { recursive: true });
  // sweep:false — this directory is not reconcile's own regeneration loop,
  // so there is no reason to pay for scanning it for orphaned temps here.
  writeFileAtomic(out.path, out.content, { sweep: false });
  process.stdout.write(`created ${out.path}\n`);
  for (const w of out.warnings || []) process.stdout.write(`⚠️  ${w}\n`);
  // The index row and the board are derived views: regenerate rather than
  // patch, so a hand-edit can never leave them permanently out of step. The
  // artifact is already on disk at this point, so a reconcile failure must be
  // reported against it rather than exiting as if the write had not happened.
  reconcileAfterWrite();
}

function reconcileAfterWrite() {
  const r = spawnSync(process.execPath, [SCRIPT("reconcile"), "--write"], {
    encoding: "utf8", env: { ...process.env, WAYPOST_HOME: ROOT },
  });
  let failed = [];
  let did = null;
  try {
    const out = JSON.parse(r.stdout || "{}");
    failed = [out.kanban, out.codemap, out.graph, ...(out.indexes || [])]
      .filter((t) => t && t.error).map((t) => `${t.path || t.target || "?"}: ${t.error}`);
    // Name only the views that were actually (re)written: the message used to
    // claim "code-map, graph" even on a fresh vault where both are skipped by
    // design, one line above doctor's own "No graph.md yet" (E-2).
    const wrote = [];
    if ((out.indexes || []).some((t) => t && t.written)) wrote.push("indexes");
    for (const k of ["kanban", "codemap", "graph"]) if (out[k] && out[k].written) wrote.push(k === "codemap" ? "code-map" : k);
    did = wrote;
  } catch { /* fall through to the exit code */ }
  if (r.status === 0 && !failed.length) {
    process.stdout.write(did && did.length
      ? `derived views reconciled (${did.join(", ")})\n`
      : did ? "derived views already up to date\n"
      : "derived views reconciled\n");
    return;
  }
  process.stderr.write("waypost: the artifact was written, but reconciling the derived views failed:\n"
    + (failed.length ? failed.map((f) => `  ${f}\n`).join("") : `  ${(r.stderr || "").trim()}\n`)
    + "  fix the cause, then run `waypost reconcile --write`.\n");
  process.exitCode = 1;
}

// ─── story gates ───────────────────────────────────────────────────────

const SCOPE_USAGE = `usage: waypost story scope add <story> --touches <path> [--touches <path>]… --why "<text>" [--write]
       <story> is a path or <epic>/<stem>; a --touches path counts from the repository root
`;

function refuseScope(why) {
  process.stderr.write(`waypost story scope: ${why}; nothing written\n${SCOPE_USAGE}`);
  process.exit(2);
}

// Read strictly, not by opt() and positionals(): they pass over a word they do
// not know, and here that word is a path the scope would silently leave out.
function parseScopeAdd([verb, story, ...rest], shown) {
  if (verb !== "add") refuseScope(verb ? `unknown "${shown(verb)}"` : "say what to do: add");
  if (!story || story.startsWith("--")) refuseScope("the story comes first");
  const out = { story, touches: [], why: null, write: false };
  for (let i = 0; i < rest.length; i++) {
    const [, name, inline] = rest[i].match(/^(--[\w-]+)(?:=([^]*))?$/) ?? [];
    if (rest[i] === "--write") { out.write = true; continue; }
    if (!name) refuseScope(`unexpected "${shown(rest[i])}": each path takes its own --touches, and a why of several words its quotes`);
    if (name !== "--touches" && name !== "--why") refuseScope(`unknown option ${shown(rest[i])}`);
    const value = inline ?? rest[++i];
    if (value === undefined || (inline === undefined && value.startsWith("--"))) refuseScope(`${name} needs a value`);
    if (name === "--touches") out.touches.push(process.platform === "win32" ? value.replaceAll("\\", "/") : value);
    else if (out.why === null) out.why = value;
    else refuseScope("--why twice");
  }
  if (!out.touches.length) refuseScope("no --touches");
  return out;
}

async function scopeAdd(args) {
  const [{ scopeProblem, withScope }, { escapeText }] = await Promise.all([import(SCRIPT_URL("story-scope")), import(SCRIPT_URL("audit/text"))]);
  const { story, write, ...scope } = parseScopeAdd(args, escapeText);
  const problem = scopeProblem(scope);
  if (problem) refuseScope(problem);
  const vault = readConfig()?.vault_path;
  if (!vault) fail(noVault());
  const ref = storyRefOf(story, vault);
  // A path stays the file it names: two story shapes may share one reference.
  const path = ref && (ref === story ? storyPathOf(ref, vault) : resolve(story));
  if (!path) fail(`no story "${escapeText(story)}" in the vault; nothing written`);
  const read = readFileSync(path), shown = escapeText(pathUnder(path, vault) ?? pathUnder(realPath(path), realPath(vault)));
  const { error, bytes, before, after } = withScope(read, scope);
  if (error) fail(`${shown}: scope: ${error}; nothing written`);
  if (bytes.equals(read)) { process.stdout.write(`unchanged ${shown}\n`); return; }
  const change = `${before === null ? "" : `  - ${escapeText(before)}\n`}  + ${escapeText(after)}\n`;
  if (!write) {
    process.stdout.write(`would write ${shown}\n${change}(preview only — re-run with --write to apply)\n`);
    return;
  }
  const { withTeamArtifactGate } = await import(SCRIPT_URL("team-legacy"));
  withTeamArtifactGate(vault, path, "scope", () => {
    if (!readFileSync(path).equals(read)) throw new Error(`${shown} changed since it was read — re-run; nothing written`);
    writeFileAtomic(path, bytes, { sweep: false });
  });
  process.stdout.write(`scope  ${shown}\n${change}`);
  // A [[link]] in the why is an edge of the graph.
  reconcileAfterWrite();
}

async function handleStory(args) {
  // Not a lifecycle gate: it leaves the session's claim as it is.
  if (args[0] === "scope") return scopeAdd(args.slice(1));
  const [mode, storyPath] = positionals(args);
  if (!["plan", "close"].includes(mode) || !storyPath) {
    fail("story <plan|close> <story-path> [--write]   |   story scope add <story> --touches <path> --why \"<text>\"");
  }
  const out = runJson("story-section", [mode, storyPath]);
  if (!flag(args, "--write")) {
    process.stdout.write(JSON.stringify({ ...out, content: undefined }, null, 2) + "\n");
    process.stdout.write("(preview only — re-run with --write to apply)\n");
    return;
  }
  // story-section.mjs will transform any file with a frontmatter block, not
  // only a real vault story — refuse to write anywhere outside the bound
  // vault rather than trust a positional path the caller supplied.
  const cfg = readConfig();
  if (!cfg || !cfg.vault_path || !isInsideVault(resolve(out.path), cfg.vault_path)) {
    fail(`refusing to write outside the vault: ${out.path}`);
  }
  if (!out.changed) { process.stdout.write(`unchanged ${out.path}\n`); return; }
  // Re-check against the file story-section actually read: between that read
  // and this write another session (or a hand edit) may have changed it, and
  // `content` was computed from the OLD bytes — writing it now would silently
  // discard the concurrent edit.
  let current;
  try { current = readFileSync(out.path, "utf8"); } catch (e) { fail(`${out.path}: ${e.message}`); }
  if (createHash("sha256").update(current, "utf8").digest("hex") !== out.original_sha256) {
    fail(`${out.path} changed since it was read — re-run`);
  }
  // sweep:false — same reasoning as handleDraft's write.
  // Loaded here, not at the top: this is its only caller, and a static import
  // linked the whole team graph into every command. No try/catch — if the
  // team code cannot load, the gate must refuse, not be skipped.
  const { withTeamArtifactGate } = await import(SCRIPT_URL("team-legacy"));
  withTeamArtifactGate(cfg.vault_path,out.path,mode,()=>{
    const latest=readFileSync(out.path,'utf8');
    if(createHash('sha256').update(latest,'utf8').digest('hex')!==out.original_sha256)throw new Error('story-changed-before-write');
    writeFileAtomic(out.path, out.content, { sweep: false });
  });
  process.stdout.write(`${mode}  ${out.path}\n  ${(out.notes || []).join("\n  ")}\n`);
  // Opening a story claims it for this session; closing it releases the claim.
  // Other harnesses on the same vault read that registry, so the gate is also
  // the announcement — nobody has to remember a separate command.
  claimForStory(mode === "plan" ? out.path : null, cfg.vault_path);
  reconcileAfterWrite();
}

function claimForStory(storyPath, vault) {
  // Warn, do not refuse: re-planning a story someone else opened changes the
  // file idempotently, and the moment that actually needs a gate is the commit.
  // But the session that is about to duplicate work should hear about it here.
  if (storyPath) {
    const r = spawnSync(process.execPath, [SCRIPT("sessions"), "--json"], {
      encoding: "utf8", env: { ...process.env, WAYPOST_HOME: ROOT },
    });
    try {
      const { claims = [], session_id: self } = JSON.parse(r.stdout || "{}");
      const ref = storyRefOf(storyPath, vault);
      const others = ref ? claims.filter((c) => c.story === ref && c.session !== self) : [];
      if (others.length) {
        process.stderr.write(`⚠️  ${ref} is already claimed by ${others.map((o) => `${o.session} (${o.harness || "?"})`).join(", ")}`
          + " — two sessions on one story is how the same work gets done twice.\n");
      }
    } catch { /* the registry is advisory; never block the gate on it */ }
  }
  const args = storyPath ? ["--claim", storyPath] : ["--release"];
  const r = spawnSync(process.execPath, [SCRIPT("sessions"), ...args], {
    encoding: "utf8", env: { ...process.env, WAYPOST_HOME: ROOT },
  });
  if (r.error || r.status !== 0) {
    const reason = r.error?.message || (r.stderr || "").split("\n").find((l) => /^(Error:|waypost)/.test(l)) || `exit ${r.status}`;
    process.stderr.write(`waypost story: story updated, but ${storyPath ? "claim" : "release"} failed; coordination is incomplete.\n`
      + (storyPath ? "Retry the story command" : "Retry with `waypost sessions --release`")
      + " with write access to the coordination directory (normally .git/waypost).\n"
      + `${reason}\n`);
  }
  const line = (r.stdout || "").split("\n").find((l) => l.startsWith("claimed") || l.startsWith("released"));
  if (line) process.stdout.write(`  ${line.trim()}  (visible to other sessions via \`waypost sessions\`)\n`);
}

export { handleDraft, reconcileAfterWrite, handleStory, claimForStory };
