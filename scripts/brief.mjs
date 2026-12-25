#!/usr/bin/env node
// waypost — brief.mjs
// The session-start orientation packet, on demand.
//
// Upstream injected this through Claude Code's SessionStart hook. A hook is
// exactly the thing this fork cannot have in three harnesses, so the same
// payload is printed by a command instead: a rule ("run `waypost brief` when you
// start work in this project") reaches Claude Code, Codex and OpenCode alike.
//
// What it prints is a SKELETON, not vault content: where things live, how many
// of each, what is in flight, and the order to read the vault in. It does not
// grow with the vault — descend on demand from here.
//
// CLI: node brief.mjs [--json] [--budget <ms>]

import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { readConfig, gatherVaultFacts, renderVaultSkeleton, ignoreEpipe, readCleanupSetting, readLastAutoCleanup } from "./lib.mjs";
import { noVault } from "./no-vault.mjs";
import { peers, readLeases, sharedTree, sharedWith, SHARED_TREE_ADVICE, hostSlug } from "./presence.mjs";
import { leaseRunEnd } from "./presence-lease-groups.mjs";
import { sessionId } from "./sessions.mjs";
import { formatLimit, formatOutcome } from "./cleanup.mjs";
import { teamOrientation } from "./team-diagnostics.mjs";
import { liveHeavyJobs, heavyJobLine } from "./heavy-jobs.mjs";
import { latestStallLine } from "./stall-record.mjs";

export async function brief(cfg, opts = {}) {
  const facts = await gatherVaultFacts(cfg, opts);
  const full = renderVaultSkeleton(facts, { folderPurposes: !!opts.full, folderList: !opts.full });
  const teams=teamOrientation(cfg.vault_path);
  if(teams.facts.length)facts.teams=teams.facts;
  if(teams.error)facts.team_authority_error=teams.error;
  const changes = vaultChanges(cfg.vault_path);
  if (changes) facts.vault_changes = changes.facts;
  let heavy = [], unread = "";
  try { heavy = (opts.heavyJobs || liveHeavyJobs)(); } catch (e) { facts.heavy_jobs_error = e.message; unread = `\n${e.message}\n`; }
  if (heavy.length) facts.heavy_jobs = heavy.map((h) => ({ id: h.id, command: h.command, host: h.host, since: h.started_at }));
  return { facts, text: (opts.full ? full : condense(full)) + others(cfg, opts) + unread + heavyLine(heavy) + stallBriefLine() + (changes ? changes.text : "") + teams.text + cleanupLine(opts.full) };
}

// The last heavy job the watchdog killed in the past 24 h (ADR "A heavy job
// that stops using CPU is killed…"). Silent when there is none.
function stallBriefLine() {
  try { const l = latestStallLine(hostSlug()); return l ? `\nheavy job killed by the watchdog: ${l} (waypost capacity)\n` : ""; } catch { return ""; }
}

// A live heavy job on this machine (ADR "Memory for heavy work"): the one
// fact that tells a session in any project not to start agents now. Silent
// when there is none, so it costs the standing context nothing.
function heavyLine(jobs) {
  if (!jobs.length) return "";
  return "\n" + jobs.map((h) => `heavy job live: ${heavyJobLine(h)} — no agents beside it (waypost capacity)`).join("\n") + "\n";
}

// The machine-wide cleanup-limit setting (the amended machine-wide-limit
// ADR) — one line, and only when a setting actually exists: an unset
// machine has nothing to say here, and this must never grow the standing
// context on a project that never touched `waypost clean --limit`.
function cleanupLine(full = false) {
  try {
    const host = hostSlug();
    const setting = readCleanupSetting({ host });
    if (!setting) return "";
    const limit = !full && setting.limit?.kind === "free" ? `free:${setting.limit.percent}%` : formatLimit(setting.limit);
    let line = `\ncleanup limit: ${limit} (set ${String(setting.set_at).slice(0, 10)})`;
    const outcome = readLastAutoCleanup({ host });
    if (outcome) {
      const result = formatOutcome(outcome);
      line += ` — ${full ? result : result.replace(/^automatic cleanup: /, "auto: ")}`;
    }
    return line + "\n";
  } catch { return ""; }
}

// What other people changed in the vault since your own last commit — the
// "what happened while I was away" a teammate needs first. The reference point
// is git's own record (your last commit, by user.email), so there is no state
// file and no clock. Silent when you have never committed, when nothing by
// others landed since, or when git is not there.
const SHOWN_CHANGES = 5;
export function vaultChanges(vault) {
  try {
    const git = (args) => {
      const r = spawnSync("git", ["-C", vault, ...args], { encoding: "utf8", timeout: 3000 });
      return r.status === 0 ? r.stdout.trim() : "";
    };
    const email = git(["config", "user.email"]).toLowerCase();
    if (!email) return null;
    const since = git(["log", "--no-show-signature", "-1", "--format=%H", "-F", "-i", `--author=${email}`]);
    if (!since) return null;
    const lines = git(["log", "--no-show-signature", "--no-merges", "--format=%h%x09%ae%x09%an%x09%s", `${since}..HEAD`, "--", "."])
      .split("\n").filter(Boolean).map((l) => l.split("\t"))
      .filter(([, ae]) => ae.toLowerCase() !== email);
    if (!lines.length) return null;
    const L = ["", `## Vault changes by others since your last commit (${since.slice(0, 7)})`, ""];
    for (const [h, , an, subject] of lines.slice(0, SHOWN_CHANGES)) L.push(`- ${h} ${an}: ${subject}`);
    if (lines.length > SHOWN_CHANGES) L.push(`- …and ${lines.length - SHOWN_CHANGES} more: \`git log ${since.slice(0, 7)}..HEAD -- <vault>\``);
    return { facts: { since, count: lines.length }, text: L.join("\n") + "\n" };
  } catch { return null; }
}

// The skeleton explains itself in full every session. Most of that explanation
// is standing knowledge the routing block and the docs already carry, and it is
// re-read on every turn once it is in the context — so the default keeps the
// FACTS (what is where, how much, what is in flight) and drops the tutorial.
// `--full` restores it for a first session in an unfamiliar vault.
function condense(text) {
  const keep = [];
  let section = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("## ")) section = line.slice(3).trim();
    if (section === "How to work with this vault" || section === "Derived views") continue;
    keep.push(line);
  }
  return keep.join("\n").replace(/\n{3,}/g, "\n\n").replace(/\s*$/, "\n")
    + "\nRegenerated from frontmatter: `kanban.md`, `code-map.md`, `graph.md`."
    + " Query: `waypost graph --for <path>` (vault-relative path); never read graph whole."
    + " Descent: `waypost brief --full`.\n";
}

// Who else is working on this vault right now — the first thing that matters
// when the same project is open in another harness, on another machine, in
// another OS. Never fails the brief: presence is advisory, and a vault that has
// never been shared has nothing to say here.
function others(cfg, opts = {}) {
  try {
    const self = opts.sessionId || sessionId();
    const view = peers(cfg.vault_path, { self });
    const live = view.peers.filter((p) => p.live && !p.self);
    const leases = readLeases(cfg.vault_path, { self }).filter((l) => l.live && !l.mine);
    if (!live.length && !leases.length && view.storage.kind === "local") return "";
    const L = ["", "## Who else is working here", ""];
    if (view.storage.kind !== "local") {
      L.push(`Vault is on ${view.storage.provider} (${view.storage.kind}) — another device's presence can be up to ~${Math.round(view.storage.lag_ms / 1000)}s behind this list.`, "");
    }
    if (!live.length) L.push("- nobody else is live right now");
    for (const p of live) {
      L.push(`- **${p.session}** — ${p.harness || "unknown harness"} on ${p.host} (${p.os})`
        + `${p.claim && p.claim.story ? `, working on \`${p.claim.story}\`` : ""}`);
    }
    if (leases.length) {
      L.push("", "Files another session is editing right now — do not touch them without asking (`waypost ask --path <path> -m \"<text>\"`; `waypost who <path>`: who and where):");
      if (opts.full) {
      for (const l of leases) L.push(`- \`${l.path}\` (${l.session} on ${l.host})`);
      } else {
        const legacy = l => `- \`${l.path}\` (${l.session} on ${l.host})`;
        for (let i = 0; i < leases.length;) {
          const l = leases[i];
          const end = leaseRunEnd(leases, i);
          if (end - i === 1) { L.push(legacy(l)); i++; continue; }
          const group = leases.slice(i, end);
          const full = group.map(legacy).join("\n");
          const compact = `- (${l.session} on ${l.host}) [${group.length} leases]\n` +
            group.map(row => `  - \`${row.path}\``).join("\n");
          L.push(compact.length < full.length ? compact : full);
          i = end;
        }
      }
    }
    // A shared checkout, not just a shared vault: the one case where "commit
    // it now" is the whole advice, because git cannot be asked to wait.
    const shared = sharedTree(cfg.vault_path, { self, view });
    if (shared.shared) {
      L.push("", `⚠️ **This checkout is shared** with ${sharedWith(shared)} — ${SHARED_TREE_ADVICE}`);
    }
    if (shared.siblings.length) {
      L.push("", `Sibling worktrees of this repository: ${shared.siblings.map((p) => `**${p.session}** in \`${p.project_root}\`${p.harness ? ` (${p.harness})` : ""}`).join("; ")} — a lease of theirs on a path you edit is a merge conflict on its way.`);
    }
    if (view.conflicts.length) {
      L.push("", `⚠️ the sync client left conflicted copies in the presence directory (${view.conflicts.join(", ")}) — two devices wrote at once.`);
    }
    return L.join("\n") + "\n";
  } catch { return ""; }
}

async function main() {
  ignoreEpipe();
  const args = process.argv.slice(2);
  const cfg = readConfig();
  if (!cfg || !cfg.vault_path) {
    process.stderr.write(`waypost brief: ${noVault()}\n`);
    process.exit(1);
  }
  const i = args.indexOf("--budget");
  let budgetMs = 400;
  if (i !== -1) {
    budgetMs = Number(args[i + 1]);
    if (!Number.isFinite(budgetMs) || budgetMs <= 0) {
      process.stderr.write(`waypost brief: --budget takes a positive number of milliseconds, got "${args[i + 1]}"\n`);
      process.exit(1);
    }
  }
  const { facts, text } = await brief(cfg, { budgetMs, full: args.includes("--full") });
  process.stdout.write(args.includes("--json") ? JSON.stringify(facts, null, 2) + "\n" : text);
}

if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    process.stderr.write(`waypost brief: ${e.message}\n`);
    process.exit(1);
  });
}
