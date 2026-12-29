// Protected zones and story scopes (the scope ADR, §2, §5 and §6), read as the
// scope rule reads them: what it takes for a zone is what is checked here.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fold, foldPath, isUnder } from "./audit/fold.mjs";
import { openRepository } from "./audit/git.mjs";
import { readCandidate } from "./audit/reader.mjs";
import { asWord, escapePath, escapeText, quoted } from "./audit/text.mjs";
import { PIN, isAdrPath, isInForce, ownPathsOf, vaultOf } from "./audit/zones.mjs";
import { pathUnder } from "./lib.mjs";
import { readScope, whyProblem } from "./story-scope.mjs";

// The name is escaped in both places: the report prints `file` as it stands
// unless the message begins with it.
function finding(level, check, rel, text) {
  const file = escapeText(rel);
  return { group: "vault", level, check, message: `${file}: ${text}`, file };
}

// Why an `allow` entry lets nobody in, or null. `names` are the vault's files as
// git spells them, or the disk one git does not track: asking the disk would find
// `wp-1` where the rule, on git's paths, finds nothing.
function allowProblem(entry, base, names) {
  const [epic, stem, ...rest] = entry.split("/"), folder = `${base}epics/${epic}/`;
  const isThere = stem === undefined ? [...names].some((name) => name.startsWith(folder))
    : !rest.length && names.has(`${folder}stories/${stem}.md`);
  if (isThere) return null;
  const elsewhere = stem && !rest.length && [stem.startsWith("story-") && `${folder}${stem}.md`, `${folder}stories/${stem}/README.md`]
    .find((name) => names.has(name));
  return elsewhere ? `is filed as ${asWord(escapeText(elsewhere))}, and the scope rule knows a story only at epics/<epic>/stories/<stem>.md`
    : "names no epic and no story of its vault — whoever creates one under that name is let in";
}

// The pin lies at the top of the repository, which may be above the project.
function isPinned(dir) {
  return existsSync(join(dir, PIN)) || (dirname(dir) !== dir && isPinned(dirname(dir)));
}

// On Windows a mapped drive is one place with two names, and git answers with
// the other: only the system's own call gives the same one for both.
export const real = (path) => { try { return realpathSync.native(path); } catch { return resolve(path); } };

const quoteBytes = (path) => quoted(escapePath(path));
const isLink = (entry) => entry.startsWith("160000");

// The index of the project's repository: `own`, what the audit's own zone holds
// there; `paths`, each path as the closure takes it, git's bytes one character
// per byte, with its folded name and its entry "<mode> <id> <stage>"; `inVault`,
// the folded path of each file in the vault -> its paths as git spells them.
function trackedFiles(vault, project) {
  const git = openRepository(project), tree = new Map();
  for (const entry of git(["ls-files", "--stage", "-z"]).toString("latin1").split("\0")) {
    const tab = entry.indexOf("\t");
    if (tab !== -1) tree.set(entry.slice(tab + 1), entry.slice(0, tab));
  }
  const paths = [...tree].map(([path, entry]) => ({ path, name: foldPath(path), entry }));
  const top = git(["rev-parse", "--show-toplevel"]).toString("utf8").replace(/\r?\n$/, "");
  const at = pathUnder(fold(real(vault)), fold(real(top))), base = at ? `${at}/` : "", inVault = new Map();
  for (const { path, name, entry } of at === null ? [] : paths) {
    if (name === null || !name.startsWith(base)) continue;
    const spelled = Buffer.from(path, "latin1").toString("utf8").split("/").slice(base.split("/").length - 1).join("/");
    const key = name.slice(base.length);
    inVault.set(key, [...(inVault.get(key) ?? []), { spelled, isFile: entry.startsWith("100") }]);
  }
  return { own: ownPathsOf(tree), paths, inVault };
}

// What the ADRs that hold `protect` say, by themselves. `names` as above, and
// `spelled(rel)` is the path of a file of the vault as git has it.
function checkReadings(candidates, names, spelled) {
  const out = [];
  for (const { rel, reading } of candidates) {
    const add = (level, text) => out.push(finding(level, "adr-zone", rel, text));
    if (reading.error) add("issue", `protect cannot be read: ${reading.error} — the scope rule takes such an ADR for a zone over every path.`);
    (reading.zones ?? []).forEach(({ allow, why }, i) => {
      const problem = whyProblem(why), zone = `protect, zone ${i + 1}`;
      if (problem) add("issue", `${zone}: ${problem}.`);
      for (const entry of allow) {
        const nobody = allowProblem(entry, vaultOf(spelled(rel)), names);
        if (nobody) add(reading.active ? "issue" : "info", `${zone}: ${quoted(escapeText(entry))} in allow ${nobody}.`);
      }
    });
  }
  return out;
}

// The zones against what git tracks.
function checkTracked(candidates, { own, paths, inVault }) {
  const out = [], strict = candidates.some(({ reading }) => isInForce(reading));
  const say = (level, text) => out.push({ group: "vault", level, check: "adr-zone", message: text });
  const names = paths.map(({ name }) => name).filter((name) => name !== null);
  if (!inVault.size && candidates.length) {
    say(strict ? "warn" : "info", "protected zones do not apply — the project's checkout tracks no file of this vault, and the scope rule reads zones from there only.");
  }
  const zones = [];
  if (own.length) zones.push({ level: "warn", covers: own.map(fold), add: (text) => say("warn", `the audit's own zone: ${text}`) });
  for (const { rel, reading } of inVault.size ? candidates : []) {
    const level = isInForce(reading) ? "warn" : "info";
    if (!inVault.get(fold(rel))?.some(({ spelled, isFile }) => isFile && isAdrPath(spelled))) {
      out.push(finding(level, "adr-zone", rel, "git tracks no such file, so its protect does not apply — the scope rule reads an ADR from git."));
    }
    (reading.zones ?? []).forEach((zone, i) => {
      const add = (text) => out.push(finding(level, "adr-zone", rel, `protect, zone ${i + 1}: ${text}`));
      const covers = zone.paths.map(fold);
      zones.push({ level, covers, add });
      covers.forEach((prefix, n) => {
        const entry = quoted(escapeText(zone.paths[n]));
        const link = paths.find((file) => isLink(file.entry) && file.name !== null && file.name !== prefix && isUnder(prefix, file.name));
        if (link) add(`${entry} in paths lies inside the submodule ${quoteBytes(link.path)} — this repository tracks no file there, so name the submodule itself.`);
        else if (!names.some((name) => isUnder(name, prefix))) add(`${entry} in paths covers no tracked file.`);
        const held = zone.allow.length ? own.filter((path) => isUnder(fold(path), prefix) || isUnder(prefix, fold(path))) : [];
        if (held.length) add(`allow has no effect on ${entry} where the audit's own zone holds ${held.join(", ")} — only the owner's approval passes there.`);
      });
    });
  }

  const first = new Map(), pairs = new Map();
  for (const { path, name } of paths) {
    if (name === null) continue;
    if (!first.has(name)) { first.set(name, path); continue; }
    const over = zones.filter(({ covers }) => covers.some((prefix) => isUnder(name, prefix)));
    const zone = over.find(({ level }) => level === "warn") ?? over[0];
    if (!zone) continue;
    if (!pairs.has(zone)) pairs.set(zone, []);
    pairs.get(zone).push(`${quoteBytes(first.get(name))} and ${quoteBytes(path)}`);
  }
  for (const [zone, [pair, ...more]] of pairs) {
    zone.add(`${pair}${more.length ? `, and ${more.length} more like them,` : ""} are one name to a disk that ignores case — there one hides the other, and the checkout shows a change inside the zone.`);
  }
  const unnamed = paths.filter(({ name }) => name === null);
  if (unnamed.length && (own.length || (inVault.size && strict))) {
    say("warn", `${quoteBytes(unnamed[0].path)}${unnamed.length > 1 ? ` and ${unnamed.length - 1} more` : ""}: a path not valid UTF-8 lies in every zone — a change to one needs every zone's leave.`);
  }
  return out;
}

// `files` is what the walk of the vault found.
export function checkZones(vault, files, project) {
  const out = [], candidates = [];
  for (const rel of new Set(files.map((file) => file.rel))) {
    if (!isAdrPath(rel)) continue;
    let bytes;
    try { bytes = readFileSync(join(vault, rel)); } catch (e) {
      out.push(finding("warn", "adr-zone", rel, `not read (${escapeText(e.code ?? e.message)}), so a zone it may hold is not checked.`));
      continue;
    }
    const reading = bytes.includes("\nprotect:") ? readCandidate(bytes) : null;
    if (reading && reading.status !== "superseded") candidates.push({ rel, reading });
  }
  // Without a zone git is not started: most projects have none.
  if (!candidates.length && !isPinned(resolve(project))) return out;
  let tracked = null, failure;
  try { tracked = trackedFiles(vault, project); } catch (e) { failure = e.message; }
  const inVault = tracked?.inVault ?? new Map();
  const names = new Set([...inVault.values()].flat().map((file) => file.spelled));
  for (const { rel } of files) if (!inVault.has(fold(rel))) names.add(rel);
  out.push(...checkReadings(candidates, names, (rel) => inVault.get(fold(rel))?.map((file) => file.spelled).find(isAdrPath) ?? rel));
  if (tracked) return out.concat(checkTracked(candidates, tracked));
  const level = candidates.some(({ reading }) => isInForce(reading)) ? "warn" : "info";
  out.push({ group: "vault", level, check: "adr-zone", message: `protected zones are not held against the tracked files, and outside git none applies: ${failure}.` });
  return out;
}

export function checkStoryScopes(artifacts) {
  const out = [], own = [];
  for (const { kind, abs, rel, body } of artifacts) {
    if (kind !== "story" || !/^scope:/m.test(body)) continue;
    // The bytes again: `body` is decoded, and has lost what is not UTF-8.
    const scope = readScope(readFileSync(abs));
    const problem = scope && (scope.error ?? whyProblem(scope.why));
    if (scope?.foreign) own.push({ rel, problem });
    else if (problem) out.push(finding("issue", "story-scope", rel, `scope: ${problem}.`));
  }
  // One note for all of them: such a project has the field in every story.
  if (own.length) out.push(finding("info", "story-scope", own[0].rel, `scope: ${own[0].problem}${own.length > 1 ? `, as in ${own.length - 1} more` : ""}.`));
  return out;
}
