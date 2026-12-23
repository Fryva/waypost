// Protected zones and story scopes (the scope ADR, §2, §5 and §6), read as the
// scope rule reads them: what it takes for a zone is what is checked here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readCandidate } from "./audit/reader.mjs";
import { escapeText } from "./audit/text.mjs";
import { isAdrPath, vaultOf } from "./audit/zones.mjs";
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

// `files` is what the walk of the vault found.
export function checkZones(vault, files) {
  const out = [], names = new Set(files.map(({ rel }) => rel));
  for (const rel of names) {
    if (!isAdrPath(rel)) continue;
    const bytes = readFileSync(join(vault, rel));
    const reading = bytes.includes("\nprotect:") ? readCandidate(bytes) : null;
    if (!reading || reading.status === "superseded") continue;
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
  return out;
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
