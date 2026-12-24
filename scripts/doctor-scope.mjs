// Protected zones and story scopes (the scope ADR, §2, §5 and §6), read as the
// scope rule reads them: what it takes for a zone is what is checked here.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fold, foldPath, isUnder } from "./audit/fold.mjs";
import { openRepository } from "./audit/git.mjs";
import { readCandidate } from "./audit/reader.mjs";
import { escapeBytes, escapeText } from "./audit/text.mjs";
import { PIN, isAdrPath, isInForce, ownPathsOf, vaultOf } from "./audit/zones.mjs";
import { pathUnder, realPath } from "./lib.mjs";
import { readScope, whyProblem } from "./story-scope.mjs";

// The name is escaped in both places: the report prints `file` as it stands
// unless the message begins with it.
function finding(level, check, rel, text) {
  const file = escapeText(rel);
  return { group: "vault", level, check, message: `${file}: ${text}`, file };
}

// Why an `allow` entry lets nobody in, or null. `names` are the vault's files as
// the disk spells them, not what it answers to: one that ignores case would find
// `wp-1` where the rule, on git's paths, finds nothing.
function allowProblem(entry, base, names) {
  const [epic, stem, ...rest] = entry.split("/"), folder = `${base}epics/${epic}/`;
  const isThere = stem === undefined ? [...names].some((name) => name.startsWith(folder))
    : !rest.length && names.has(`${folder}stories/${stem}.md`);
  if (isThere) return null;
  const elsewhere = stem && !rest.length && [stem.startsWith("story-") && `${folder}${stem}.md`, `${folder}stories/${stem}/README.md`]
    .find((name) => names.has(name));
  return elsewhere ? `is filed as ${escapeText(elsewhere)}, and the scope rule knows a story only at epics/<epic>/stories/<stem>.md`
    : "names no epic and no story of its vault — whoever creates one under that name is let in";
}

// The pin lies at the top of the repository, which may be above the project.
function isPinned(dir) {
  return existsSync(join(dir, PIN)) || (dirname(dir) !== dir && isPinned(dirname(dir)));
}

// The top of the repository the project is in, and its index as the closure
// takes a tree: a path as git's bytes, one character per byte, to
// "<mode> <id> <stage>".
function trackedFiles(project) {
  const git = openRepository(project), tree = new Map();
  for (const entry of git(["ls-files", "--stage", "-z"]).toString("latin1").split("\0")) {
    const tab = entry.indexOf("\t");
    if (tab !== -1) tree.set(entry.slice(tab + 1), entry.slice(0, tab));
  }
  return { tree, top: git(["rev-parse", "--show-toplevel"]).toString("utf8").replace(/\r?\n$/, "") };
}

const quoteBytes = (path) => `"${escapeBytes(Buffer.from(path, "latin1"))}"`;

// The zones against what git tracks. `candidates` are { rel, reading }.
function checkTracked(vault, project, candidates) {
  const out = [], strict = candidates.some(({ reading }) => isInForce(reading));
  const say = (level, text) => out.push({ group: "vault", level, check: "adr-zone", message: text });
  let tracked;
  try { tracked = trackedFiles(project); } catch (e) {
    say(strict ? "warn" : "info", `protected zones are not held against the tracked files: ${e.message}.`);
    return out;
  }
  const own = ownPathsOf(tracked.tree);
  const paths = [...tracked.tree].map(([path, entry]) => ({ path, name: foldPath(path), isLink: entry.startsWith("160000") }));
  const names = paths.map(({ name }) => name).filter((name) => name !== null);

  const at = pathUnder(fold(realPath(vault)), fold(realPath(tracked.top)));
  // A submodule's own entry is no file of the vault inside it.
  const applies = at !== null && paths.some(({ name, isLink }) => name !== null && !isLink && (at === "" || isUnder(name, at)));
  if (!applies && candidates.length) {
    say(strict ? "warn" : "info", "protected zones do not apply — the project's repository tracks no file of this vault, and the scope rule reads zones from there only.");
  }
  const zones = [];
  if (own.length) zones.push({ level: "warn", covers: own.map(fold), add: (text) => say("warn", `the audit's own zone: ${text}`) });
  for (const { rel, reading } of applies ? candidates : []) {
    (reading.zones ?? []).forEach((zone, i) => {
      const level = reading.active ? "warn" : "info";
      const add = (text) => out.push(finding(level, "adr-zone", rel, `protect, zone ${i + 1}: ${text}`));
      const covers = zone.paths.map(fold);
      zones.push({ level, covers, add });
      covers.forEach((prefix, n) => {
        const entry = `"${escapeText(zone.paths[n])}"`;
        const link = paths.find(({ name, isLink }) => isLink && name !== null && name !== prefix && isUnder(prefix, name));
        if (link) add(`${entry} in paths lies inside the submodule ${quoteBytes(link.path)} — this repository tracks no file there, so name the submodule itself.`);
        else if (!names.some((name) => isUnder(name, prefix))) add(`${entry} in paths covers no tracked file.`);
        const held = zone.allow.length ? own.filter((path) => isUnder(fold(path), prefix) || isUnder(prefix, fold(path))) : [];
        if (held.length) add(`allow has no effect on ${entry} where the audit's own zone holds ${held.join(", ")} — only the owner's approval passes there.`);
      });
    });
  }

  const first = new Map();
  for (const { path, name } of paths) {
    if (name === null) continue;
    if (!first.has(name)) { first.set(name, path); continue; }
    const over = zones.filter(({ covers }) => covers.some((prefix) => isUnder(name, prefix)));
    const zone = over.find(({ level }) => level === "warn") ?? over[0];
    zone?.add(`${quoteBytes(first.get(name))} and ${quoteBytes(path)} are one name to a disk that ignores case — there one hides the other, and the checkout shows a change inside the zone.`);
  }
  const unnamed = paths.filter(({ name }) => name === null);
  if (unnamed.length && (own.length || (applies && strict))) {
    say("warn", `${quoteBytes(unnamed[0].path)}${unnamed.length > 1 ? ` and ${unnamed.length - 1} more` : ""}: a path not valid UTF-8 lies in every zone — a change to one needs every zone's leave.`);
  }
  return out;
}

// `files` is what the walk of the vault found.
export function checkZones(vault, files, project) {
  const out = [], candidates = [], names = new Set(files.map(({ rel }) => rel));
  for (const rel of names) {
    if (!isAdrPath(rel)) continue;
    const bytes = readFileSync(join(vault, rel));
    const reading = bytes.includes("\nprotect:") ? readCandidate(bytes) : null;
    if (!reading || reading.status === "superseded") continue;
    candidates.push({ rel, reading });
    const add = (level, text) => out.push(finding(level, "adr-zone", rel, text));
    if (reading.error) {
      add("issue", `protect cannot be read: ${reading.error} — the scope rule takes such an ADR for a zone over every path.`);
      continue;
    }
    reading.zones.forEach(({ allow, why }, i) => {
      const problem = whyProblem(why), zone = `protect, zone ${i + 1}`;
      if (problem) add("issue", `${zone}: ${problem}.`);
      for (const entry of allow) {
        const nobody = allowProblem(entry, vaultOf(rel), names);
        if (nobody) add(reading.active ? "issue" : "info", `${zone}: "${escapeText(entry)}" in allow ${nobody}.`);
      }
    });
  }
  // Without a zone git is not started: most projects have none.
  return candidates.length || isPinned(project) ? out.concat(checkTracked(vault, project, candidates)) : out;
}

export function checkStoryScopes(artifacts) {
  const out = [];
  for (const { kind, abs, rel, body } of artifacts) {
    if (kind !== "story" || !/^scope:/m.test(body)) continue;
    // The bytes again: `body` is decoded, and has lost what is not UTF-8.
    const scope = readScope(readFileSync(abs));
    const problem = scope && (scope.error ?? whyProblem(scope.why));
    if (problem) out.push(finding(scope.foreign ? "info" : "issue", "story-scope", rel, `scope: ${problem}.`));
  }
  return out;
}
