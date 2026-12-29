// waypost audit closure — reader.mjs
// The strict reader of an ADR's `protect` and what a change to one means (scope
// ADR, §2). What it cannot read is unreadable, never "no zone": the rule turns
// an unreadable candidate into a zone over every path.
import { frontmatterText, readFrontmatter, scalarOf } from "./frontmatter.mjs";
import { nameProblem, prefixProblem } from "./fold.mjs";
import { escapeText, quoted } from "./text.mjs";

// A review prints no larger file, so its owner could not see what it protects.
const MAX_SIZE = 1024 * 1024;

const quote = (value) => (typeof value === "string" ? quoted(escapeText(value)) : "an entry");

// A key that one object of `json` holds twice, or null: JSON.parse keeps the last
// of the two. `json` has already parsed.
export function repeatedKey(json) {
  const open = [];
  for (const [token, colon] of json.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|[{}[\]]/g)) {
    if (token === "{") open.push(new Set());
    else if (token === "[") open.push(null);
    else if (token === "}" || token === "]") open.pop();
    else if (colon) {
      const key = JSON.parse(token.slice(0, -colon.length)), seen = open.at(-1);
      if (seen.has(key)) return key;
      seen.add(key);
    }
  }
  return null;
}

function readZones(raw) {
  const json = raw.trim().startsWith("[") ? scalarOf(raw) : "";
  let list;
  try { list = JSON.parse(json); } catch { return { error: "protect is not a JSON list on one line" }; }
  const twice = repeatedKey(json);
  if (twice !== null) return { error: `the key ${quote(twice)} twice in one object of protect` };
  const zones = [];
  for (const zone of list) {
    if (zone === null || typeof zone !== "object" || Array.isArray(zone)) return { error: "protect holds something other than an object" };
    const { paths, allow, why } = zone;
    if (!Array.isArray(paths) || !paths.length) return { error: "paths is not a non-empty list" };
    if (!Array.isArray(allow)) return { error: "allow is not a list" };
    for (const [key, values, problemOf] of [["paths", paths, prefixProblem], ["allow", allow, nameProblem]]) {
      for (const value of values) {
        const problem = problemOf(value);
        if (problem) return { error: `${quote(value)} in ${key}: ${problem}` };
      }
    }
    zones.push({ paths, allow, why: typeof why === "string" ? why : null });
  }
  return { zones };
}

// A candidate's bytes -> null when its frontmatter holds no `protect`; otherwise
// { error } when it cannot be read, or { status, active, zones }. A missing or
// too long `why` is left to `doctor`.
export function readCandidate(bytes) {
  // A note may be of any size, and is not taken apart when it has no such line.
  if (!frontmatterText(bytes)?.includes("\nprotect:")) return null;
  const front = readFrontmatter(bytes);
  if (!front || !front.entries.some(([key]) => key === "protect")) return null;
  if (front.problem) return { error: front.problem };
  if (bytes.length > MAX_SIZE) return { error: "it is larger than 1 MiB" };
  const values = new Map();
  for (const [key, raw] of front.entries) {
    if (values.has(key)) return { error: `the key ${key} twice` };
    values.set(key, raw);
  }
  const scalar = (key) => String(scalarOf(values.get(key) ?? "") ?? "").toLowerCase();
  if (scalar("type") !== "adr") return { error: "type is not adr" };
  const { error, zones } = readZones(values.get("protect"));
  if (error) return { error };
  const status = scalar("status");
  return { status, active: status === "accepted", zones };
}

function tightens(before, after) {
  const [olds, news] = [before, after].map(({ zones }) => zones.map(({ paths, allow }) => ({ paths: new Set(paths), allow: new Set(allow) })));
  const holdsAll = (set, some) => { for (const one of some) if (!set.has(one)) return false; return true; };
  return olds.every((old) => news.some((zone) => holdsAll(zone.paths, old.paths) && holdsAll(old.allow, zone.allow)));
}

// What a change of one file means, given both readings (null: no candidate
// there). Call it only when the file changed.
//   "none"        needs nothing
//   "tightening"  needs nothing
//   "crossing"    needs a fence commit
//   "unreadable"  a crossing that no signature settles: repair the file
export function classifyChange(before, after) {
  if (before?.error) return "crossing";
  if (after?.error) return "unreadable";
  if (before?.active) return after?.active && tightens(before, after) ? "tightening" : "crossing";
  return after?.active ? "crossing" : "none";
}
