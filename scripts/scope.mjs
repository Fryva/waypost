#!/usr/bin/env node
// waypost — scope.mjs
// The scope rule outside the required check (the scope ADR, §5): which bases and
// zones a commit not yet pushed is held to, the verdict on it, and the commands
// `waypost scope check` and `waypost scope audit`. The rule itself is judge(), in
// the audit closure, for the local commands and the check alike.
//
// CLI: node scope.mjs check [--story <s>] <path…>
//      node scope.mjs audit --range <base>..<head> [--keys <file> --repository <id>]
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { fold, foldPath, isUnder } from "./audit/fold.mjs";
import { isRepositoryId } from "./audit/forms.mjs";
import { openRepository } from "./audit/git.mjs";
import { gitHistory } from "./audit/history.mjs";
import { classifyChange } from "./audit/reader.mjs";
import { changedPaths, judge } from "./audit/rule.mjs";
import { signatureCheck } from "./audit/signatures.mjs";
import { escapeBytes, escapeText } from "./audit/text.mjs";
import { PIN, candidatesOf, isInForce, viewsOf, zonesOf } from "./audit/zones.mjs";
import { real } from "./doctor-scope.mjs";
import { ignoreEpipe, projectRoot, readConfig, storyPathOf } from "./lib.mjs";
import { claimsOf, sessionId } from "./sessions.mjs";
import { storyRef } from "./story-ref.mjs";
import { readScope } from "./story-scope.mjs";

// The closure carries a path as git's bytes, one character per byte.
const bytesOf = (text) => Buffer.from(text).toString("latin1");
export const shown = (path) => escapeBytes(Buffer.from(path, "latin1"));
const lines = (bytes) => (bytes?.toString("utf8") ?? "").split("\n").filter(Boolean);

// ─── the verdict on a commit not yet pushed ────────────────────────────

// The repository of a directory, each tree read once.
export function openHistory(dir) {
  const git = openRepository(dir), history = gitHistory(git), trees = new Map();
  const tree = (id) => trees.get(id) ?? trees.set(id, history.tree(id)).get(id);
  return { git, history: { ...history, tree } };
}

// The bases of a commit with these parents: where it left the default branch of
// each remote, without those another base holds. With no such branch it is judged
// against its first parent; with no parent there is no base, and no zone.
export function localBases(git, parents) {
  if (!parents.length) return [];
  const names = new Set(lines(git(["remote"])).flatMap((remote) => ["HEAD", "main", "master"].map((name) => `refs/remotes/${remote}/${name}`)));
  const refs = names.size ? lines(git(["for-each-ref", "--format=%(objecttype) %(objectname) %(refname)", ...names])) : [];
  // A pattern also takes what lies under it: `main` takes `main/x`.
  const tips = new Set(refs.map((line) => line.split(" ")).filter(([type, , name]) => type === "commit" && names.has(name)).map(([, id]) => id));
  const bases = new Set([...tips].flatMap((tip) => lines(git(["merge-base", "--all", tip, ...parents], { no: 1 }))));
  if (!bases.size) return [parents[0]];
  return bases.size === 1 ? [...bases] : lines(git(["merge-base", "--independent", ...bases])).sort();
}

// The zones of several trees as one set. A zone that stands in two of them is one
// zone, and it lets a story in when either of them does.
function together(list) {
  const homes = new Map();
  for (const one of list) {
    for (const zone of one.zones) {
      const key = JSON.stringify(zone);
      if (!homes.has(key)) homes.set(key, { zone, from: [] });
      homes.get(key).from.push(one);
    }
  }
  return {
    zones: [...homes.values()].map(({ zone }) => zone),
    views: new Set(list.flatMap(({ views }) => [...views])),
    over: (path) => [...new Set(list.flatMap((one) => one.over(path)).map((zone) => homes.get(JSON.stringify(zone)).zone))],
    admits: (zone, story) => homes.get(JSON.stringify(zone)).from.some((one) => one.admits(zone, story)),
  };
}

// Whether a tree says anything about zones. A repository where none does is not
// judged at all.
export const isZoned = (history, id) => history.tree(id).has(PIN) || candidatesOf(history.tree(id), history.blobs).size > 0;

// What the bases hold: the `zones` in force; those `proposed` ADRs would add,
// which refuse nothing; and the candidates in force.
export function zonesAt(history, bases) {
  const active = [], proposed = [], inForce = new Set();
  for (const base of bases) {
    const tree = history.tree(base), candidates = candidatesOf(tree, history.blobs);
    for (const [path, reading] of candidates) if (isInForce(reading)) inForce.add(path);
    active.push(zonesOf(tree, candidates, history.blobs));
    const drafts = new Map([...candidates].filter(([, { status }]) => status === "proposed").map(([path, reading]) => [path, { ...reading, active: true }]));
    // The audit's own zone comes with this set too, but it is in force: a path in
    // it is protected before anyone looks here.
    proposed.push(zonesOf(tree, drafts, history.blobs));
  }
  return { zones: together(active), proposed: together(proposed), inForce };
}

// The verdict on `head`, whose first parent is `from` (null: none). It passes when
// it passes against any base, so the best one speaks. `refused` is what the commit
// itself touches; `warned` stood without a basis before it. `returned` is what it
// makes as the base has it, where the rule sees no change: { path, zones, isFence },
// a path of a zone, or an ADR (`isFence`) in what only the owner may change.
export function localVerdict({ history, bases, zones, head, from }) {
  const old = from ? history.tree(from) : new Map(), after = history.tree(head), own = changedPaths(old, after);
  const isCrossed = (...change) => ["crossing", "unreadable"].includes(classifyChange(...change));
  const undone = (paths) => {
    const [was, now] = [old, after].map((tree) => candidatesOf(new Map(paths.map((path) => [path, tree.get(path)])), history.blobs));
    const isFence = (path) => isCrossed(was.get(path), now.get(path)) || isCrossed(now.get(path), was.get(path));
    return paths.map((path) => ({ path, zones: zones.over(path), isFence: isFence(path) })).filter((one) => one.zones.length || one.isFence);
  };
  const verdicts = bases.map((base) => {
    const found = judge({ history, base, head, zones }), before = history.tree(base);
    return {
      base,
      refused: found.filter(({ path }) => own.has(path)),
      warned: found.filter(({ path }) => !own.has(path)),
      returned: undone([...own].filter((path) => after.get(path) === before.get(path))),
    };
  });
  verdicts.sort((a, b) => a.refused.length - b.refused.length || a.warned.length - b.warned.length);
  return verdicts[0] ?? { base: null, refused: [], warned: [], returned: [] };
}

// ─── the same in words ─────────────────────────────────────────────────

// Many paths of one zone are one paragraph, and a long list is cut.
const SHOWN = 20;

function zoneInWords({ adr, allow, why, error }) {
  if (adr === null) return "the audit's own zone";
  if (error) return `${shown(adr)}, which cannot be read (${error}) and so is a zone over every path`;
  return `${shown(adr)}, ${why === null ? "no why" : `"${escapeText(why)}"`}; allow: ${allow.length ? allow.map(escapeText).join(", ") : "nobody"}`;
}

const zonesInWords = (zones, path) => (foldPath(path) === null ? "a path not valid UTF-8 lies in every zone" : zones.map(zoneInWords).join("; and "));

const PIN_WORDS = {
  incomparable: () => "two decisions the owner signed, and neither comes after the other",
  stale: (signer) => `what the owner signed in ${signer} was signed on older content`,
  changed: (signer) => `it is not as the owner signed it in ${signer}`,
};

function inWords({ kind, path, zones, commits, error, reason, signer }, nameOf) {
  if (kind === "crossing") return ["", `${shown(path)}: the change loosens, lifts or activates a zone, which only a fence commit signed by the owner may do`];
  if (kind === "unreadable") return ["", `${shown(path)}: ${error}: an ADR whose protect cannot be read; no signature settles it, so repair the file`];
  if (kind === "pin") return ["", `${shown(path)}: ${PIN_WORDS[reason](signer?.slice(0, 12))}`];
  const from = commits.length ? `changed without a story the zone allows in ${commits.map(nameOf).join(", ")}` : "changed by no ordinary commit, only in a merge";
  return [`protected by ${zonesInWords(zones, path)}`, `${shown(path)}: ${from}`];
}

// The refusals of judge(), as lines. `pending` is the commit that is only about to
// be made.
export function explain(refusals, pending = null) {
  const groups = new Map(), nameOf = (id) => (id === pending ? "this commit" : id.slice(0, 12));
  for (const [head, line] of refusals.map((refusal) => inWords(refusal, nameOf))) groups.set(head, [...(groups.get(head) ?? []), line]);
  return [...groups].flatMap(([head, all]) => {
    const cut = all.length > SHOWN ? [...all.slice(0, SHOWN), `and ${all.length - SHOWN} more`] : all;
    return head ? [head, ...cut.map((line) => `  ${line}`)] : cut;
  });
}

// ─── commands ──────────────────────────────────────────────────────────

const USAGE = `usage: waypost scope check [--story <story>] <path…>
       waypost scope audit --range <base>..<head> [--keys <file> --repository <id>]
`;

class UsageError extends Error {}

function options(args, names) {
  // --id names the session; the entry point has read it.
  const known = Object.fromEntries([...names, "id"].map((name) => [name, { type: "string" }]));
  try { return parseArgs({ args, options: known, allowPositionals: true }); } catch (e) { throw new UsageError(escapeText(e.message)); }
}

// The story this session has claimed, or null.
export function claimedStory(vault) {
  const self = sessionId();
  return (vault && claimsOf(vault).find(({ session }) => session === self)?.story) || null;
}

// The path of a file from the top of the repository, or null when it is not
// there. Only the last name may be missing or a link: what lies behind a linked
// folder is the file an edit would change.
export function repositoryPath(top, file) {
  const rest = [basename(file)];
  let folder = dirname(file);
  while (!existsSync(folder) && dirname(folder) !== folder) { rest.unshift(basename(folder)); folder = dirname(folder); }
  const path = relative(top, join(real(folder), ...rest)).split(sep).join("/");
  return path === ".." || path.startsWith("../") || isAbsolute(path) ? null : path;
}

// The story's scope as the index has it: { ref, touches, own } with `own` the
// paths it always holds, or null when it has none; `note` says why it has none
// though it tries to.
function scopeOf(ref, { git, history, top, vault }) {
  const file = storyPathOf(ref, vault), path = file && repositoryPath(top, file), root = vault && repositoryPath(top, vault);
  const id = path && git(["rev-parse", "--verify", "--quiet", `:0:${path}`], { no: 1 })?.toString("latin1").trim();
  const scope = id ? history.blobs([id], readScope).get(id) : null;
  if (!scope || scope.foreign) return null;
  if (scope.error) return { note: `the scope of ${escapeText(ref)} is not read: ${scope.error}` };
  return { ref, touches: scope.touches.map(fold), own: new Set([path, ...viewsOf(`${root ? `${root}/` : ""}adr/`)].map(fold)) };
}

// What an edit at `path` meets: { verdict, why }. A folder is asked about for what
// lies in it.
function checkPath(path, { zones, proposed, inForce, story, scope }) {
  const name = foldPath(path), holds = (inner) => name !== null && (name === "" || isUnder(fold(inner), name));
  const meets = (set) => [...new Set([...set.over(path), ...set.zones.filter((zone) => zone.paths?.some(holds))])];
  const met = meets(zones), barred = met.filter((zone) => !zones.admits(zone, story));
  const crossed = [...inForce].filter((adr) => name !== null && (name === "" || isUnder(foldPath(adr) ?? "", name)));
  if (barred.length || crossed.length) {
    const why = [...crossed.map((adr) => `candidate, ${shown(adr)}`), ...(barred.length ? [zonesInWords(barred, path)] : [])];
    return { verdict: "protected", why: why.join("; and ") };
  }
  const isOutside = scope && !(name !== null && (scope.own.has(name) || scope.touches.some((prefix) => isUnder(name, prefix))));
  const later = meets(proposed).filter((zone) => !proposed.admits(zone, story));
  const why = [
    ...(isOutside ? ["story scope"] : []),
    ...(met.length ? [`${isOutside ? "allowed by " : ""}${zonesInWords(met, path)}`] : []),
    ...(later.length ? [`protected once accepted: ${zonesInWords(later, path)}`] : []),
  ];
  return { verdict: isOutside ? "outside" : met.length ? "allowed" : "ok", why: why.join("; ") };
}

function check(args) {
  const { values, positionals } = options(args, ["story"]);
  if (!positionals.length) throw new UsageError("name the paths you mean to edit");
  const dir = projectRoot(), { git, history } = openHistory(dir), vault = readConfig()?.vault_path;
  const top = real(lines(git(["rev-parse", "--show-toplevel"]))[0]);
  const paths = positionals.map((arg) => {
    const path = repositoryPath(top, resolve(real(dir), arg));
    if (path === null) throw new UsageError(`${escapeText(arg)} is not in this repository`);
    // Node reads a byte that is not UTF-8 as this character; with it no path is.
    return bytesOf(path).replaceAll(bytesOf("\ufffd"), "\xff");
  });
  let story = claimedStory(vault);
  if (values.story !== undefined) {
    story = storyRef(values.story, { vault_path: vault });
    if (!story) throw new UsageError(`no story matches "${escapeText(values.story)}"`);
  }
  const head = lines(git(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"], { no: 1 }));
  const bases = localBases(git, head), found = zonesAt(history, bases);
  const scope = story && vault ? scopeOf(story, { git, history, top, vault }) : null;
  const results = paths.map((path) => ({ path, ...checkPath(path, { ...found, story, scope: scope?.touches ? scope : null }) }));
  process.stdout.write(results.map(({ path, verdict, why }) => `${shown(path) || "."}: ${verdict}${why ? ` (${why})` : ""}\n`).join(""));
  if (scope?.note) process.stderr.write(`waypost scope: ${scope.note}\n`);
  const verdicts = new Set(results.map(({ verdict }) => verdict));
  if (verdicts.has("outside")) process.stdout.write(`To widen the scope: waypost story scope add ${escapeText(story)} --touches <path> --why "<text>" --write\n`);
  if (verdicts.has("protected")) {
    process.stdout.write(`Protected: leave it as it is${story ? "" : ", name the story you work on with --story"}, or ask the owner to approve.\n`);
    return 4;
  }
  return verdicts.has("outside") ? 3 : 0;
}

// The check of signatures under the keys of a file. A file that is no list of
// signers is the caller's mistake.
function signedUnder(file, git) {
  try { return signatureCheck(git, readFileSync(file)); } catch (e) {
    if (e.constructor !== Error) throw e;
    throw new UsageError(`--keys: ${escapeText(e.message)}`);
  }
}

function audit(args) {
  const { values: { range = "", keys, repository }, positionals } = options(args, ["range", "keys", "repository"]);
  if (positionals.length) throw new UsageError(`unexpected "${escapeText(positionals[0])}"`);
  const ends = range.split("..");
  if (ends.length !== 2 || ends.some((end) => !end || end.startsWith("."))) throw new UsageError("--range takes both ends, <base>..<head>");
  if (keys === undefined && repository !== undefined) throw new UsageError("--repository goes with --keys");
  if (keys === undefined && process.env.CI && process.env.CI !== "false") throw new UsageError("in CI the audit needs --keys and --repository");
  if (keys !== undefined && !isRepositoryId(repository)) throw new UsageError("--keys needs --repository <id>, the repository's number on GitHub");
  const { git, history } = openHistory(projectRoot()), signed = keys === undefined ? null : signedUnder(keys, git);
  const [base, head] = ends.map((end) => {
    let found = null;
    try { found = git(["rev-parse", "--verify", "--quiet", "--end-of-options", `${end}^{commit}`], { no: 1 }); } catch { /* no such revision either */ }
    if (!found) throw new UsageError(`no commit "${escapeText(end)}"`);
    return lines(found)[0];
  });
  if (!history.isAncestor(base, head)) throw new UsageError(`${escapeText(ends[0])} is not an ancestor of ${escapeText(ends[1])}`);
  const refusals = judge({ history, base, head, signed, repository }), name = `${base.slice(0, 12)}..${head.slice(0, 12)}`;
  process.stdout.write(refusals.length ? `refused ${name}\n${explain(refusals).map((line) => `  ${line}\n`).join("")}` : `passed ${name}\n`);
  if (!signed) process.stdout.write("Signatures were not checked: an approval counts here by its form alone.\n");
  return refusals.length ? 4 : 0;
}

function main([verb, ...args]) {
  ignoreEpipe();
  try {
    if (verb !== "check" && verb !== "audit") throw new UsageError(verb ? `unknown "${escapeText(verb)}"` : "say what to do: check or audit");
    process.exitCode = (verb === "check" ? check : audit)(args);
  } catch (e) {
    // The closure throws a plain Error; any other is a bug and keeps its stack.
    if (!(e instanceof UsageError) && e.constructor !== Error) throw e;
    process.stderr.write(`waypost scope: ${e.message}\n${e instanceof UsageError ? USAGE : ""}`);
    process.exitCode = e instanceof UsageError ? 2 : 1;
  }
}

if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
