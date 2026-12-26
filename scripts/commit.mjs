#!/usr/bin/env node
// waypost — commit.mjs
// The commit protocol for work happening in several harnesses at once (ADR-0006).
//
// Three sessions in three harnesses on one repository produce three kinds of
// confusion: history that does not say who did what, derived views that collide
// in every merge, and two agents opening the same story. This command addresses
// the first and refuses to make the third worse; the merge driver
// (`waypost merge-derived`) handles the second.
//
// What a commit records, as git trailers — machine-readable, greppable with
// `git log --grep` or `git interpret-trailers`, and invisible to the prose:
//
//   Waypost-Harness:  claude         which harness the work happened in
//   Waypost-Session:  mbp-42311      which session, so parallel work is separable
//   Waypost-OS:       darwin-27      the operating system it was made on: platform and
//                                kernel major (ADR record-the-operating-system-...)
//   Waypost-Story:    PS-1/story-x   the story it serves, when it serves one
//   Waypost-Task:     PROJ-123       an external tracker's task id (YouTrack, Jira…),
//                                never looked up — the vault story stays the checked
//                                reference (ADR solo-entry-without-a-profile-...)
//   Waypost-Provider: kimi           which model provider produced it, when the
//                                harness is pointed at one (DeepSeek, Kimi,
//                                GLM, MiniMax, DashScope…): the same harness
//                                behaves very differently behind a different
//                                model, and a reviewer six months later has no
//                                other way to know which one wrote this.
//
// Deliberately NOT enforced: the subject line's wording. A convention nobody
// can follow from a fourth harness is worse than none — a human writing the
// commit by hand only has to add the trailer lines.
//
// `--merge <ref>` exists for one reason: `git merge` auto-commits, and the
// merge driver cannot build a current view mid-merge (the merged artifacts are
// not on disk yet), so it keeps our side and the view is stale. Merging with
// --no-commit, reconciling, then committing puts the correct board in the merge
// commit itself instead of in a follow-up nobody remembers to make.
//
// CLI: node commit.mjs -m <msg> [--story <path|id>] [--task <id>]… [--all] [--force]
//                      [--all | --tracked] [--dry-run] [--no-reconcile] [-- <pathspec>…]
//      node commit.mjs --merge <ref> [-m <msg>] [--story <path|id>] [--task <id>]… [--force] [--dry-run]
//      node commit.mjs --log [--story <id>] [--task <id>] [--session <id>] [--harness <id>]
//                            [--provider <id>] [--os <text>] [-n <count>]

import { withTeamCommitGate } from './team-legacy.mjs';
import { existsSync, readFileSync, writeFileSync, mkdtempSync, copyFileSync, rmSync, statSync, utimesSync, realpathSync } from "node:fs";
import { join, relative, isAbsolute, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  readConfig, projectRoot, ignoreEpipe, parseFrontmatter,
  storyPathOf as storyPathOfLib, pathUnder, treesOverlap,
} from "./lib.mjs";
import { detectProvider } from "./agents.mjs";
import { sessionId, claimsOf, CLAIM_WINDOW_MS } from "./sessions.mjs";
import { osTag, readLeases, vaultRel, sharedTree, sharedWith, peers } from "./presence.mjs";
import { leaseKey, sameLease } from "./presence-checkout.mjs";
import { runReconcile } from "./reconcile.mjs";
import { askLines, escapeHidden, holder, shown, whoLines } from "./presence-places.mjs";
import { hostId } from "./presence-host.mjs";
import { openPending } from "./commit-scope.mjs";
import { storyRef } from "./story-ref.mjs";

// The team gate refuses by throwing a coded error; that is an answer, not a
// crash, so it is said in one line instead of a stack trace. Anything else
// thrown under the gate is a bug and keeps its stack.
function gateRefusal(e) {
  const code = e?.code || String(e?.message || "").split(":")[0];
  if (code === "authority-nonlocal") {
    const st = e.storage || {};
    const where = [st.provider, st.kind].filter(Boolean).join(", ") || "not local";
    return `refused: the team authority must live on local storage, and this checkout is on ${where}.\n`
      + "  Commit from the machine whose own disk holds the checkout.";
  }
  if (/^(authority|team)-/.test(code)) return `refused by the team gate: ${e.message}`;
  throw e;
}

const say = (msg) => { process.stderr.write(`waypost commit: ${msg}\n`); };

function die(msg, status = 1) {
  say(msg);
  process.exit(status);
}

// The scope rule is checked here to say early what CI would say late, so where the
// check cannot run (git fails, the history is cut) the commit goes on, not in
// silence. The audit closure throws a plain Error; any other is a bug.
function attempt(check) {
  try { return check(); } catch (e) {
    if (e.constructor !== Error) throw e;
    say(`WARNING: the scope rule was not checked: ${e.message}\n       That does not hold the commit back; the required check in CI decides.`);
    return null;
  }
}

// All of the output: node's own limit, 1 MiB, would cut a long list of names
// short, and the checks would pass over the rest without a word.
function git(args, opts = {}) {
  return spawnSync("git", args, { cwd: projectRoot(), encoding: "utf8", timeout: 20000, maxBuffer: Infinity, ...opts });
}

// Which harness this session is running in. The registry knows the env vars
// each one sets; `WAYPOST_HARNESS` overrides, because detection by environment is
// best-effort by nature and a wrong label in the history is worse than none.
import { detectHarness } from "./agents.mjs";
export { detectHarness as detectSessionHarness, storyRef };

export function storyPathOf(ref, cfg) {
  return storyPathOfLib(ref, cfg && cfg.vault_path);
}

// An external task id is not looked up anywhere, so its shape is the whole check:
// an allowlist, which also keeps out the \x1f `log` splits its fields on.
export const TASK_ID = /^[A-Za-z0-9][A-Za-z0-9._#/-]{0,63}$/;

// Every `--task <id>`, in order; a missing value, a flag in its place or an id
// outside TASK_ID is an error rather than a commit that silently lacks it.
export function taskIds(args) {
  const ids = [];
  args.forEach((a, i) => {
    if (a.startsWith("--task=")) throw new Error("--task takes a task id as the next argument: --task PROJ-123");
    if (a !== "--task") return;
    const v = args[i + 1];
    if (v === undefined || v.startsWith("-")) throw new Error("--task takes a task id, e.g. --task PROJ-123");
    if (!TASK_ID.test(v)) throw new Error(`"${v}" is not a task id: letters, digits and . _ # / -, up to 64 characters`);
    if (!ids.includes(v)) ids.push(v);
  });
  return ids;
}

// The trailers of a commit, as [key, value]. A value is one line: the environment
// sets some of them, and a second line would be a trailer of its own.
export function trailersOf({ harness: h, session, os, story, tasks = [], provider, coauthor }) {
  const lines = (value) => String(value).split(/[\r\n]+/).map((line) => line.trim()).filter(Boolean);
  return [
    ["Waypost-Harness", h],
    ["Waypost-Session", session],
    ...(os ? [["Waypost-OS", os]] : []),
    ...(provider ? [["Waypost-Provider", provider]] : []),
    ...(story ? [["Waypost-Story", story]] : []),
    ...tasks.map((id) => ["Waypost-Task", id]),
    // Several co-authors come a line each, the key repeated or not.
    ...lines(coauthor ?? "").map((one) => ["Co-Authored-By", one.replace(/^co-authored-by:\s*/i, "")]),
  ].map(([key, value]) => [key, lines(value).join(" ")]);
}

export function composeMessage(subject, facts) {
  const trailers = trailersOf(facts).map(([key, value]) => `${key}: ${value}`);
  // Blank lines on top go too: git drops them, and would take for the title a
  // paragraph that is the last one here.
  const body = subject.replace(/^\s*\n|\s*$/g, "");
  // git's actual rule (verified with `git interpret-trailers`): the trailer
  // block is the LAST PARAGRAPH, preceded by a blank line, and — for tokens
  // git does not itself recognise, like Waypost-* — consisting ENTIRELY of
  // `Key: value` lines (continuation lines starting with whitespace allowed,
  // but not first: there is nothing for that one to continue).
  // The old "last line looks like a trailer" heuristic missed a bare `-m`
  // whose last paragraph is multi-line (e.g. a Claude-style
  // `Body\nCo-Authored-By: …` with no blank line before it), which merged our
  // trailers into that paragraph and made git drop the lot.
  const TRAILER = /^[A-Za-z0-9-]+: \S/;
  const paras = body.split(/\n[ \t]*\n/);
  const last = paras[paras.length - 1].split("\n");
  const endsInTrailerBlock = paras.length > 1 && last.every((l, i) => TRAILER.test(l) || (i > 0 && /^[ \t]/.test(l)));
  return `${body}\n${endsInTrailerBlock ? "" : "\n"}${trailers.join("\n")}\n`;
}

// Who else is live on this story right now. The session registry lives in the
// vault, so every harness bound to it sees the same answer — that shared file
// IS the coordination channel; there is no server.
export function conflicts(story, cfg, self) {
  if (!story || !cfg || !cfg.vault_path) return [];
  return claimsOf(cfg.vault_path, { windowMs: CLAIM_WINDOW_MS })
    .filter((c) => c.story === story && c.session !== self);
}

// Staged paths are repo-relative; leases are vault-relative. When the vault
// lives inside the repository the two describe the same files, and that is
// exactly the arrangement where two sessions collide.
//
// Each staged path becomes the key a lease on it carries — leaseKey(), the
// function acquire() uses, so the two can never disagree (a vault bound to the
// checkout itself makes every path a vault key). A lease written before
// records had a base matches either spelling, as it always did.
export function leasesOverStaged(staged, cfg, self, leases = null) {
  if (!cfg || !cfg.vault_path) return [];
  const keys = staged.map((f) => [leaseKey(f, cfg.vault_path), f]);
  return (leases || readLeases(cfg.vault_path, { self }))
    .filter((l) => l.live && !l.mine && keys.some(([k, f]) => sameLease(l, k) || (!l.base && sameLease(l, { path: f }))));
}

// What a git command lists with -z.
const names = (args, opts) => (git(args, opts).stdout || "").split("\0").filter(Boolean);

const stagedFiles = (opts = {}, pathspec = []) =>
  names(["diff", "--cached", "--name-only", "--no-renames", "-z", ...(pathspec.length ? ["--", ...pathspec] : [])], opts);

// Names git listed, as pathspecs that mean only themselves. They, and the `:!`
// below, need --no-literal-pathspecs: under GIT_LITERAL_PATHSPECS git would look
// for a file called ":(literal)…".
const exactly = (files) => files.map((f) => `:(literal)${f}`);

// Every commit first stages into a copy of the real index, in a temporary
// directory removed when the process exits (die() included), so a preview or
// a refusal never leaves files staged behind — where a later plain
// `git commit` would take them and a plain `git diff` would no longer show
// them.
function scratchIndex() {
  const dir = mkdtempSync(join(tmpdir(), "waypost-commit-index-"));
  process.on("exit", () => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ } });
  const idx = join(dir, "index");
  const real = gitPath("index");
  if (real && existsSync(real)) {
    copyFileSync(real, idx);
    // Keep the index's own mtime: git trusts a stat-clean entry only when it
    // is older than its index, and a fresh mtime hides real changes.
    const st = statSync(real); utimesSync(idx, st.atime, st.mtime);
  }
  return idx;
}

// A file of this working tree's own git dir. `<root>/.git/<name>` is wrong in
// a linked worktree, where `.git` is a file and MERGE_HEAD lives under
// `.git/worktrees/<name>/` of the main checkout.
function gitPath(name) {
  const p = (git(["rev-parse", "--git-path", name]).stdout || "").trim();
  return p ? (isAbsolute(p) ? p : join(projectRoot(), p)) : null;
}

// Who started the merge in progress: `waypost merge` records it next to
// MERGE_HEAD. On the host that wrote it, the record is bound to that very
// MERGE_HEAD file (inode, mtime), so a record that outlived an aborted merge
// never vouches for the next one. Another host sees the file through its own
// mount with other stat data: there a content match still names the starter
// to refuse everyone else, but proves nothing for the starter itself.
const STARTER = "waypost-merge-starter";
const statId = (p) => { const st = statSync(p, { bigint: true }); return `${st.ino} ${st.mtimeNs}`; };
function mergeStarter() {
  try {
    const rec = JSON.parse(readFileSync(gitPath(STARTER), "utf8"));
    const head = gitPath("MERGE_HEAD");
    if (rec.head !== readFileSync(head, "utf8").trim()) return null;
    if (rec.host !== hostId()) return { session: rec.session, proven: false };
    return rec.file === statId(head) ? { session: rec.session, proven: true } : null;
  } catch { return null; }
}

// Operations git leaves in progress in a working tree. The heads are asked of
// git (with reftable, CHERRY_PICK_HEAD is no file); a rebase or `git am`
// stopped on a conflict shows as its directory.
function inProgress() {
  const heads = [["MERGE_HEAD", "a merge"], ["CHERRY_PICK_HEAD", "a cherry-pick"], ["REVERT_HEAD", "a revert"]];
  for (const [n, what] of heads) if (git(["rev-parse", "-q", "--verify", n]).status === 0) return [n, what];
  const dirs = (git(["rev-parse", "--git-path", "rebase-merge", "--git-path", "rebase-apply"]).stdout || "").trim().split("\n");
  return dirs.some((d) => d && existsSync(isAbsolute(d) ? d : join(projectRoot(), d))) ? ["rebase", "a rebase (or git am)"] : null;
}

const realOr = (p) => { try { return realpathSync(p); } catch { return p; } };

// Does a peer's project root lie in THIS working tree? A linked worktree
// nested inside the checkout (`.claude/worktrees/<name>`) has its own index
// and MERGE_HEAD: it is a sibling (ADR-0010), not a sharer. The most specific
// worktree containing the peer's root decides; a root this host cannot see
// (another machine's mount) falls back to plain path overlap.
function sharesThisTree(peerRoot) {
  const mine = realOr(projectRoot());
  const theirs = realOr(peerRoot);
  if (!existsSync(theirs)) return treesOverlap(theirs, mine);
  const trees = (git(["worktree", "list", "--porcelain", "-z"]).stdout || "").split("\0")
    .filter((l) => l.startsWith("worktree ")).map((l) => realOr(l.slice(9)));
  const owner = trees.filter((t) => pathUnder(theirs, t) !== null).sort((a, b) => b.length - a.length)[0];
  return owner ? owner === mine : treesOverlap(theirs, mine);
}

// In a checkout several sessions share, an operation one of them left in
// progress is not the next committer's to finish: its commit would take the
// merge (or land inside the rebase), and staging its own paths first would
// put them into that index. Checked before reconcile and before any `git add`.
// A merge `waypost merge` started belongs to its starter while that session
// still has a record that has not ended; anything else is refused only when
// another live session works in this same working tree. `git merge --abort`
// is never suggested: it also unstages and resets what other sessions staged.
function inProgressRefusal(cfg, self, op = inProgress()) {
  if (!op) return null;
  const [name, what] = op;
  const all = cfg && cfg.vault_path ? peers(cfg.vault_path, { self }).peers : [];
  const starter = name === "MERGE_HEAD" ? mergeStarter() : null;
  if (starter && starter.session === self && starter.proven) return null;
  if (starter && starter.session !== self && all.some((p) => p.session === starter.session && !p.ended)) {
    return `${what} is in progress in this working tree, started by ${shown(starter.session)}.\n`
      + "       It is theirs to resolve and commit; your paths would enter it. Commit after it lands, or from your own worktree.\n"
      + "       Who is live: waypost sessions\n"
      + askLines([{ session: starter.session }], "       ")
      + "       If that session is gone for good: waypost sessions --prune --older-than 1h";
  }
  const here = all.filter((p) => p.live && !p.self && p.project_root && sharesThisTree(p.project_root));
  if (!here.length) return null;
  return `${what} is in progress in this working tree with no recorded starter, and other live sessions work in it: `
    + `${here.map((p) => `${shown(p.session)} (${shown(p.harness || "unknown")})`).join(", ")}.\n`
    + "       Whoever started it finishes it with git; your commit would take it and stage your paths into it.\n"
    + "       Who is live: waypost sessions";
}

// The options main() reads before "--" (bin/waypost.mjs leaves `--id` in argv).
const VALUED_FLAGS = ["-m", "--message", "--story", "--task", "--id"];
const BOOLEAN_FLAGS = ["--all", "--tracked", "--force", "--dry-run", "--no-reconcile", "--no-legacy-config"];
const MERGE_FLAGS = ["--force", "--dry-run", "--no-legacy-config"];

// What is neither one of the `booleans`, nor an option with a value, nor that value.
const strayIn = (args, booleans) => args.filter((a, i) => !(VALUED_FLAGS.includes(args[i - 1]) || VALUED_FLAGS.includes(a)
  || booleans.includes(a) || a.startsWith("--task="))).map((s) => `'${s}'`).join(" ");

// The story and the tasks the caller names.
function named(args, cfg, self) {
  const i = args.indexOf("--story"), given = i === -1 ? null : args[i + 1];
  const story = storyRef(given, cfg);
  if (given && !story) die(`no story matches "${given}" in the vault — pass its path, or <epic>/<story-stem>`);
  let tasks;
  try { tasks = taskIds(args); } catch (e) { die(e.message); }

  // Another live session on the same story is the multi-harness failure this
  // command exists to surface: two agents closing one story from two places.
  const others = conflicts(story, cfg, self);
  if (others.length && !args.includes("--force")) {
    die(`story ${story} is claimed by ${others.map((o) => `${shown(o.session)} (${shown(o.harness || "unknown")}, last seen ${shown(o.at)})`).join(", ")}.\n`
      + "       Who is live: waypost sessions\n"
      + askLines(others.map((o) => ({ session: o.session, story, release: true })), "       ")
      + "       Coordinate, or re-run with --force if you know they are done.");
  }
  return { story, tasks };
}

// The last checks on what is to be committed, and the message it gets. `staged` are
// its files, `pending` is what openPending() takes besides git.
function checked({ subject, story, tasks, isForced, cfg, self, staged, pending }) {
  // A lease says another session is editing that file RIGHT NOW, possibly on
  // another device and another OS. Committing over it is how one agent's work
  // silently lands on top of another's half-finished change.
  const leased = leasesOverStaged(staged, cfg, self);
  if (leased.length && !isForced) {
    die("these files are leased by another live session:\n"
      + leased.map((l) => `       ${l.path} — ${holder(l)}\n`).join("")
      + whoLines(staged.filter((f) => leasesOverStaged([f], cfg, self, leased).length), "       ")
      + askLines(staged.flatMap((f) => leasesOverStaged([f], cfg, self, leased).map((l) => ({ session: l.session, paths: [f], release: true }))), "       ")
      + "       Wait for them, or re-run with --force if you know they stopped.");
  }

  // Where an ADR protects paths, the commit is judged before it is made (the scope
  // ADR, §5). It names a story then even when --story does not, since the story is
  // what lets it into a zone.
  const scoped = attempt(() => openPending({ git, ...pending }));
  if (scoped && !story) {
    const claim = attempt(() => scoped.claim(cfg?.vault_path));
    if (claim?.note) say(claim.note);
    story = claim?.story ?? null;
  }
  const facts = {
    harness: detectHarness(), session: self, os: osTag(), story, tasks, provider: detectProvider(),
    coauthor: (cfg && cfg.commit && cfg.commit.coauthor) || process.env.WAYPOST_COAUTHOR || null,
  };
  const message = composeMessage(subject, facts), trailers = trailersOf(facts);
  if (scoped) {
    const problem = attempt(() => scoped.messageProblem(subject, message, trailers));
    if (problem) die(`${problem} Nothing was committed.`, 4);
    const verdict = attempt(() => scoped.judge(message, story));
    if (verdict?.refused) die(`a protected path has no basis, and nothing was committed:${verdict.refused}${scoped.waysOut(verdict)}${verdict.about}`, 4);
    if (verdict?.warned) say(`warning: earlier commits of this branch touch protected paths without a basis, and CI will refuse them:${verdict.warned}`);
    if (verdict?.undone) say(`warning: this takes back a change of a protected path:${verdict.undone}`);
    if (verdict?.noted) say(`note: this would be refused once the ADR is accepted:${verdict.noted}`);
  }
  return { scoped, story, message, trailers };
}

// The story and the tasks as options, for a command that is to be typed.
const flagsOf = (story, tasks) => [...(story ? ["--story", story] : []), ...tasks.flatMap((id) => ["--task", id])].map((word) => ` ${word}`).join("");

// A commit that stops leaves a merge in progress, and the one that finishes it
// needs the same names.
let isReminded = false; // `waypost merge` goes on as a commit
function remind(flags) {
  const head = gitPath("MERGE_HEAD");
  if (flags && !isReminded) process.once("exit", (code) => { if (code && existsSync(head)) say(`the merge is still in progress; finish it with waypost commit -m "…"${flags}`); });
  isReminded = true;
}

const indented = (files) => files.map((f) => `\n  ${escapeHidden(f)}`).join("");
const preview = (message, files) => { process.stdout.write(`${message}\n--- would commit ---${indented(files)}\n`); };

function main() {
  ignoreEpipe();
  const argv = process.argv.slice(2);
  if (argv.includes("--log")) return log(argv);

  const mi = argv.indexOf("--merge");
  if (mi !== -1) return merge(argv, mi);

  const cfg = readConfig();
  const at = argv.indexOf("--");
  const pathspec = at === -1 ? [] : argv.slice(at + 1);
  const args = at === -1 ? argv : argv.slice(0, at);
  const opt = (name) => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1]; };
  const has = (name) => args.includes(name);

  if (!existsSync(join(projectRoot(), ".git"))) die("not a git repository");
  const subject = opt("-m") || opt("--message");
  if (!subject?.trim()) die('a message is required: waypost commit -m "<what changed>" [--story <id>]');
  // Paths count only after `--`. One before it would be ignored and the commit
  // would take the whole index — what happens when a shell eats the `--`
  // (PowerShell calling the npm .ps1 shim), so refuse instead of guessing.
  // An unknown flag is refused for the same reason: `-a` out of git habit, or a
  // path that starts with "-", would otherwise also commit the whole index.
  const stray = strayIn(args, BOOLEAN_FLAGS);
  if (stray) {
    die(`${stray}: not an option of waypost commit, and paths are taken only after "--"; nothing was committed.\n`
      + `       waypost commit -m "<what>" [--story <id>] [--all] -- <paths>. A message with spaces needs quotes.\n`
      + `       If you typed "--" and it was lost (PowerShell drops a bare -- when it calls the npm shim), quote it: '--'.`);
  }

  const self = sessionId();
  const op = inProgress();
  const busy = inProgressRefusal(cfg, self, op);
  if (busy) die(busy);
  const busyOp = !!op;
  const { story: givenStory, tasks } = named(args, cfg, self);
  if (op?.[0] === "MERGE_HEAD") remind(flagsOf(givenStory, tasks));

  // Derived views belong in the commit that caused them, not in a later
  // "regenerate" commit nobody can attribute.
  let rewrote = [];
  if (cfg && cfg.vault_path && !has("--no-reconcile")) {
    const r = spawnSync(process.execPath, [join(pluginDir(), "reconcile.mjs"), "--write"], {
      encoding: "utf8", env: process.env,
    });
    if (r.status !== 0) {
      die(`reconcile failed, so the derived views would land stale:\n${(r.stderr || r.stdout || "").trim()}`);
    }
    try {
      const out = JSON.parse(r.stdout || "{}");
      rewrote = [out.kanban, out.codemap, out.graph, ...(out.indexes || [])]
        .filter((t) => t && t.written && t.path && pathUnder(t.path, projectRoot())).map((t) => t.path);
    } catch { /* an older reconcile's output: no hint */ }
  }

  // `--all` means everything not ignored, not `git commit -a` semantics: this
  // flow CREATES files (a drafted ADR, a new story), and a "commit everything"
  // that silently skips exactly those is a trap. `--tracked` is the narrow one.
  // `.waypost/` is machine-local by contract (ADR-0004) and is excluded here
  // regardless of .gitignore: this very command writes the presence cache
  // before staging, and a project that never ran `doctor --fix` would
  // otherwise ship one machine's clock stamps to every clone.
  // A shared checkout (ADR-0007 addendum): another live session works in this
  // very working copy, so "everything modified" includes their half-finished
  // edits — which --all/--tracked would stage under OUR trailers. Explicit
  // paths say what is ours; --force says we know.
  const sweep = has("--all") ? "--all" : has("--tracked") ? "--tracked" : null;
  if (sweep && cfg && cfg.vault_path && !has("--force")) {
    const shared = sharedTree(cfg.vault_path, { self });
    if (shared.shared) {
      die(`this checkout is shared with ${sharedWith(shared)}:\n`
        + `       ${sweep} would stage their uncommitted edits under your trailers.\n`
        + '       Stage explicit paths (waypost commit -m "…" -- <paths>), or re-run with --force.');
    }
  }
  // Everything is staged first into a copy of the index and checked there;
  // the real index — shared by every session in this checkout — is written
  // only once every waypost check has passed, and then under the team gate,
  // so the gate's own refusal (a held authority lock) leaves it untouched too.
  // A refusal after a real `git add` left the paths staged, for another
  // session's plain `git commit` to take while this one waited out a lease.
  // A git hook that refuses the commit itself still leaves them staged, as
  // plain git would. stage() returns git's refusal instead of exiting: under
  // the gate an exit would skip the lock's release.
  const io = { env: { ...process.env, GIT_INDEX_FILE: scratchIndex() } };
  const stage = (io) => {
    const sweeps = [has("--all") && ["--no-literal-pathspecs", "add", "-A", "--", ".", ":!.waypost"], has("--tracked") && ["add", "-u"]].filter(Boolean);
    // A sweep's exit 1 is git noting an ignored path it skipped (`.waypost/`
    // in a linked worktree); only a fatal error (a held index.lock) refuses.
    for (const s of sweeps) { const a = git(s, io); if (a.status !== 0 && a.status !== 1) return a; }
    if (pathspec.length) {
      // `git add` exits 1 for an ignored path (having staged the other names)
      // and 128 for a name that matches nothing (having staged none). A name
      // already staged as a deletion (the old side of a `git mv`, a `git rm`)
      // matches nothing on disk yet is a fair part of the commit: git is asked
      // once whether HEAD, the index or a new file answers to every name that is
      // not on disk (a pattern is one too), and then for the files left to add.
      // Anything else stops here.
      const files = ["--others", "--exclude-standard"];
      let a = git(["add", "--", ...pathspec], io);
      const missing = pathspec.filter((p) => !existsSync(resolve(projectRoot(), p)));
      if (a.status === 128 && missing.length && git(["ls-files", "--error-unmatch", "--with-tree=HEAD", "--cached", ...files, "--", ...missing], io).status === 0) {
        a = git(["add", "--dry-run", "--ignore-missing", "--", ...pathspec], io); // an ignored path still refuses
        if (a.status === 0) a = git(["ls-files", "-z", "--modified", ...files, "--", ...pathspec], io);
        if (a.status === 0 && a.stdout) a = git(["--no-literal-pathspecs", "add", "--", ...exactly(a.stdout.split("\0").filter(Boolean))], io);
      }
      if (a.status !== 0) return a;
    }
    return null;
  };
  const refusedAdd = (a) => `git add refused: ${(a.stderr || "").trim()}`;
  { const a = stage(io); if (a) die(refusedAdd(a)); }
  // Explicit paths alone say what this session's commit is: whatever else sits
  // in the index (another session's `git add`, in a shared checkout) stays
  // staged and out of it. Inside one's own merge git refuses a partial commit,
  // so there the paths only stage and the whole merge index is committed.
  const only = pathspec.length > 0 && !sweep && !busyOp;
  const staged = stagedFiles(io, only ? pathspec : []);
  if (only) {
    // A rename with one side named would land half: a lone deletion, or both
    // files, the other side left staged.
    const mineSet = new Set(staged);
    const ns = names(["diff", "--cached", "-M", "--name-status", "-z"], io);
    for (let i = 0; i < ns.length;) {
      if (ns[i].startsWith("R")) {
        if (mineSet.has(ns[i + 1]) !== mineSet.has(ns[i + 2])) die(`${ns[i + 2]} was renamed from ${ns[i + 1]}: name both paths, or neither.`);
        i += 3;
      } else i += 2;
    }
    const rest = stagedFiles(io).filter((f) => !mineSet.has(f));
    if (rest.length) process.stderr.write(`waypost commit: left staged, not in this commit: ${rest.slice(0, 5).join(", ")}${rest.length > 5 ? ` (+${rest.length - 5})` : ""}\n`);
  }
  // With explicit paths, a view reconcile just rewrote (after a plain git
  // merge/cherry-pick/rebase left it stale — the merge driver keeps one side)
  // is not staged unless named: say so, rather than leave it to drift.
  if (rewrote.length) {
    const left = (git(["diff", "--name-only", "--", ...rewrote], io).stdout || "").split("\n").filter(Boolean);
    if (left.length) {
      process.stderr.write(`waypost commit: reconcile rewrote ${left.join(", ")}, not staged — add them (-- <paths>) to put the current views in this commit\n`);
    }
  }
  // A merge may leave our side as it was, and is a merge all the same.
  if (!staged.length && op?.[0] !== "MERGE_HEAD") {
    die("nothing staged. Stage the change, or pass --all (everything not ignored, minus .waypost/) or -- <paths>.");
  }

  const { scoped, story, message, trailers } = checked({
    subject, story: givenStory, tasks, isForced: has("--force"), cfg, self, staged,
    pending: { io, only: only ? staged : null, mergeHead: op?.[0] === "MERGE_HEAD" ? gitPath("MERGE_HEAD") : null },
  });
  if (has("--dry-run")) return preview(message, staged);

  // The literal staged list, not the user's pathspec: what the gate and the
  // lease check saw is exactly what is committed.
  // The real index is staged here, inside the gate (see stage()).
  const commit=()=>{ const a = stage({}); if (a) return { status: a.status || 1, stdout: "", stderr: refusedAdd(a) + "\n" };
    return git(['--no-literal-pathspecs','commit','-F','-',...(only?['--only','--',...exactly(staged)]:[])],{input:message,...(scoped?{timeout:0}:{})}); };
  let r;
  try { r = cfg?.vault_path ? withTeamCommitGate(cfg.vault_path,()=>staged,commit,{ artifactPath: story ? join(cfg.vault_path,'epics',story.split('/')[0],'stories',story.split('/').slice(1).join('/')+'.md') : undefined }) : commit(); }
  catch (e) { die(gateRefusal(e)); }
  process.stdout.write(r.stdout || "");
  if (r.status !== 0) {
    process.stderr.write(r.stderr || "");
    process.exit(r.status || 1);
  }
  if (busyOp) { const p = gitPath(STARTER); if (p) rmSync(p, { force: true }); }
  const made = scoped && attempt(() => ({ id: scoped.reported(r.stdout) }));
  const sha = (git(["rev-parse", "--short", made?.id ?? "HEAD"]).stdout || "").trim();
  const prov = detectProvider();
  process.stdout.write(`recorded ${sha}  harness=${detectHarness()}${prov ? ` provider=${prov}` : ""} session=${self}`
    + `${story ? ` story=${escapeHidden(story)}` : ""}${tasks.length ? ` task=${tasks.join(",")}` : ""}\n`);
  if (!made) return;
  if (!made.id) die("the commit is made, but git's answer does not name it, so what was made was not compared with what was judged.", 4);
  const found = attempt(() => scoped.recheck(made.id, trailers));
  if (found?.refused) die(`${sha} is made and stays, but a hook or another session made it other than what was judged:${found.refused}`, 4);
}

// Merge without committing, let the driver resolve the derived views, then
// reconcile and commit through the normal path so the trailers are there too.
function merge(argv, mi) {
  const ref = argv[mi + 1] === "-" ? "@{-1}" : argv[mi + 1]; // git merge's short name, unknown to rev-parse
  if (!ref || ref.startsWith("-")) die('name what to merge first: waypost merge <ref> [-m "<what>"]');
  const args = argv.slice(mi + 2), stray = strayIn(args, MERGE_FLAGS);
  if (stray) die(`${stray}: not an option of waypost merge, which takes one ref; nothing was merged.\n       waypost merge <ref> [-m "<what>"] [--story <id>] [--task <id>] [--force] [--dry-run]. A message with spaces needs quotes.`);
  const opt = (name) => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1]; };
  const subject = opt("-m") || opt("--message") || `merge ${ref}`, isForced = args.includes("--force"), self = sessionId();
  const op = inProgress();
  const busy = inProgressRefusal(readConfig(), self, op);
  if (busy) die(busy);
  // A merge already in progress (this session's own, or the check above would
  // have refused): git will decline to start another.
  if (op) die(`${op[1]} is already in progress here — finish it with \`waypost commit -m "…"\` first.`);
  const { story, tasks } = named(args, readConfig(), self); // refused, if at all, before there is a merge
  if (args.includes("--dry-run")) return tryMerge(ref, { subject, story, tasks, isForced, self });
  const head = gitPath("MERGE_HEAD");
  const r = git(["merge", "--no-commit", "--no-ff", ref]);
  process.stdout.write(r.stdout || "");
  if (r.stderr) process.stderr.write(r.stderr);
  // Already up to date: nothing was merged, so nothing is committed — the
  // index may hold another session's staged work.
  if (!(head && existsSync(head))) process.exit(r.status || 0);
  writeFileSync(gitPath(STARTER), JSON.stringify({ session: self, host: hostId(), head: readFileSync(head, "utf8").trim(), file: statId(head) }) + "\n");
  remind(flagsOf(story, tasks));
  const unresolved = (git(["diff", "--name-only", "--diff-filter=U"]).stdout || "").split("\n").filter(Boolean);
  if (unresolved.length) die(`${unresolved.length} file(s) still conflict — resolve them, then run \`waypost commit -m "…"\`:${indented(unresolved)}`);
  // Stage exactly what the merge produced: git's own merge result (already in
  // the index after --no-commit) plus the derived views reconcile had to
  // rewrite so the board matches the FINISHED worktree, not the mid-merge one.
  // Never `git add -A` here: the working tree can hold the user's own
  // uncommitted work in progress, unrelated to this merge, and staging it is
  // none of this command's business (G-8).
  const cfg = readConfig();
  if (cfg && cfg.vault_path) {
    let out;
    try { out = runReconcile({ write: true }); }
    catch (e) { die(`reconcile failed, so the derived views would land stale:\n${e.message}`); }
    const proj = projectRoot();
    const written = [out.kanban, out.codemap, out.graph, ...out.indexes]
      // Only paths inside THIS repo are ours to stage — a vault that lives
      // outside it (leasesOverStaged reasons about the same split) is not.
      .filter((t) => t && t.written && t.path && pathUnder(t.path, proj))
      .map((t) => t.path);
    if (written.length) git(["add", "--", ...written]);
  }
  // Re-enter the normal path for the trailers and the claim/lease checks.
  // --no-reconcile: the derived views are already reconciled and staged above.
  const rest = ["-m", subject, "--no-reconcile", ...(isForced ? ["--force"] : []),
    ...(story ? ["--story", story] : []), ...tasks.flatMap((id) => ["--task", id])];
  process.argv = [process.argv[0], process.argv[1], ...rest];
  main();
}

// `waypost merge --dry-run`: git makes the merge out of objects alone, so no file and
// no index of this checkout changes, and what would stop the merge stops this with
// the same words where they are git's.
function tryMerge(ref, { subject, story, tasks, isForced, self }) {
  const refuse = (why) => die(`${why}\n       Nothing was merged.`);
  const found = git(["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`]), id = (found.stdout || "").trim();
  if (!id) refuse((found.stderr || "").trim() || `${ref} is not something git can merge.`);
  if (git(["merge-base", "--is-ancestor", id, "HEAD"]).status === 0) { process.stdout.write("Already up to date.\n"); return; }
  const r = git(["merge-tree", "--write-tree", "-z", "--name-only", "--no-messages", "HEAD", id]);
  // 129 is git's answer to an option it does not know.
  if (r.status === 129) refuse("this git cannot merge without touching the checkout (2.38 and later can), so there is no dry run.");
  const [tree, ...conflicts] = (r.stdout || "").split("\0").filter(Boolean);
  if (!tree || r.status > 1) refuse(`git would not merge ${ref}: ${(r.stderr || r.error?.message || "").trim()}`);
  if (r.stderr) process.stderr.write(r.stderr); // the merge driver's word on the views

  // git starts no merge over a staged change, nor where it would overwrite a file
  // changed or added here and not committed.
  const io = { env: { ...process.env, GIT_INDEX_FILE: scratchIndex() } };
  const held = stagedFiles(io);
  if (held.length) refuse(`git would not start this merge over what is staged:${indented(held)}`);
  git(["update-index", "-q", "--refresh"], io);
  const over = git(["read-tree", "-n", "-m", "-u", "HEAD", tree], io);
  if (over.status !== 0) refuse(`git would not start this merge: ${(over.stderr || over.error?.message || "").trim()}`);
  if (conflicts.length) refuse(`${conflicts.length} file(s) would conflict:${indented(conflicts)}`);

  const cfg = readConfig(), read = git(["read-tree", tree], io);
  if (read.status !== 0) refuse(`git read-tree failed: ${(read.stderr || read.error?.message || "").trim()}`);
  const files = stagedFiles(io);
  const { message } = checked({ subject, story, tasks, isForced, cfg, self, staged: files, pending: { io, only: null, mergeHead: null, trial: [id] } });
  preview(message, files);
  if (cfg?.vault_path) process.stdout.write("  and the derived views, which are rebuilt once the files are merged\n");
}

function pluginDir() {
  return join(fileURLToPath(new URL(".", import.meta.url)));
}

// ─── log ───────────────────────────────────────────────────────────────

function log(argv) {
  const opt = (name) => { const i = argv.indexOf(name); return i === -1 ? null : argv[i + 1]; };
  const nAt = argv.indexOf("-n"), rawN = nAt === -1 ? "20" : argv[nAt + 1];
  const n = Number(rawN);
  if (typeof rawN !== "string" || !rawN.trim() || !Number.isSafeInteger(n) || n < 0) {
    die("-n requires a non-negative safe integer");
  }
  const task = opt("--task");
  const filters = [
    ["Waypost-Story", opt("--story")],
    ["Waypost-Session", opt("--session")],
    ["Waypost-Harness", opt("--harness")],
    ["Waypost-Provider", opt("--provider")],
    ["Waypost-OS", opt("--os")],
  ].filter(([, v]) => v);
  const format = "--format=%h%x1f%an%x1f%ad%x1f%s%x1f%(trailers:key=Waypost-Harness,valueonly,separator=%x2c)"
    + "%x1f%(trailers:key=Waypost-Session,valueonly,separator=%x2c)%x1f%(trailers:key=Waypost-Story,valueonly,separator=%x2c)"
    + "%x1f%(trailers:key=Waypost-Provider,valueonly,separator=%x2c)"
    + "%x1f%(trailers:key=Waypost-OS,valueonly,separator=%x2c)"
    + "%x1f%(trailers:key=Waypost-Task,valueonly,separator=%x2c)";
  const readPage = (size, extra = [], opts = {}, retryOverflow = false) => {
    for (let usedSize = size;;) {
      const r = git(["log", `-n${usedSize}`, format, "--no-show-signature", "--date=short", ...extra], opts);
      if (retryOverflow && usedSize > 1 && r?.error?.code === "ENOBUFS") {
        usedSize = Math.max(1, Math.floor(usedSize / 2));
        continue;
      }
      if (!r || r.error || r.status !== 0) die("git log failed — is this a repository with commits?");
      const rows = (r.stdout || "").split("\n").filter(Boolean).map((line) => {
        const [sha, author, date, subject, harness, session, story, provider, os, tasks] = line.split("\x1f");
        return { sha, author, date, subject, harness: harness.trim(), session: session.trim(),
          story: story.trim(), provider: (provider || "").trim(), os: (os || "").trim(),
          tasks: (tasks || "").split(",").map((s) => s.trim()).filter(Boolean) };
      });
      return { rows, size: usedSize };
    }
  };
  const matches = (row) => filters.every(([k, v]) =>
    (k === "Waypost-Story" ? row.story
      : k === "Waypost-Session" ? row.session
      : k === "Waypost-Provider" ? row.provider : k === "Waypost-OS" ? row.os : row.harness).includes(v))
    // A task id is matched exactly: PROJ-12 is not PROJ-123.
    && (!task || row.tasks.includes(task));
  const rows = [], window = [];
  if ((!filters.length && !task) || n === 0) {
    const { rows: all } = readPage(n);
    rows.push(...all.slice(0, n));
    window.push(...all.slice(0, n));
  } else {
    const head = git(["rev-parse", "--verify", "HEAD^{commit}"]);
    const revision = (head?.stdout || "").trim();
    if (!head || head.error || head.status !== 0 || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(revision)) {
      die("git log failed to resolve HEAD");
    }
    let pageSize = 200;
    for (let skip = 0;;) {
      const result = readPage(pageSize, [`--skip=${skip}`, revision, "--"], { maxBuffer: 1024 * 1024 }, true);
      const page = result.rows;
      pageSize = result.size;
      for (const row of page) {
        if (window.length < n) window.push(row);
        if (rows.length < n && matches(row)) rows.push(row);
      }
      if (rows.length >= n || page.length < pageSize) break;
      skip += page.length;
    }
  }

  if (argv.includes("--json")) { process.stdout.write(JSON.stringify(rows, null, 2) + "\n"); return; }
  if (!rows.length) process.stdout.write("no commits match\n");
  const baseKey = (row) => JSON.stringify([row.date, row.harness, row.provider, row.os]);
  for (let start = 0; start < rows.length;) {
    const row = rows[start], key = baseKey(row);
    let end = start + 1;
    while (end < rows.length && baseKey(rows[end]) === key) end++;
    if (end - start === 1) {
      const tag = [row.harness || "—", row.provider || null, row.os || null, row.story || null, ...row.tasks].filter(Boolean).join(" · ");
      process.stdout.write(`${row.sha}  ${row.date}  ${(tag).padEnd(44)} ${row.subject}\n`);
    } else {
      const base = [row.harness || "—", row.provider || null, row.os || null].filter(Boolean).join(" · ");
      process.stdout.write(`${row.date}  ${base} [${end - start} commits]\n`);
      for (const commit of rows.slice(start, end)) {
        const tag = [commit.story || null, ...commit.tasks].filter(Boolean).join(" · ");
        process.stdout.write(`  ${commit.sha}  ${tag ? tag + " " : ""}${commit.subject}\n`);
      }
    }
    start = end;
  }
  // Counted over the latest commits before any filter: an untagged commit can never match a
  // --story/--harness/--provider filter, so counting the filtered rows always said 0.
  const untagged = window.filter((r2) => !r2.harness && !r2.session).length;
  if (untagged) {
    process.stdout.write(`\n${untagged} of the last ${window.length} commits carry no waypost trailers — committed outside \`waypost commit\`.\n`);
  }
}

if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) main();
