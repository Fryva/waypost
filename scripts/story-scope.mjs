// waypost — story-scope.mjs
// A story's optional `scope` (the scope ADR, §6): the paths it means to touch
// and why, `scope: {"touches": ["src/a"], "why": "…"}`. It is read by the steps
// of the audit closure, so a path has one shape here and in a zone.
import { prefixProblem } from "./audit/fold.mjs";
import { readFrontmatter, scalarOf } from "./audit/frontmatter.mjs";
import { repeatedKey } from "./audit/reader.mjs";
import { escapeText, isSingleLine, quoted } from "./audit/text.mjs";
import { WHY_MAX } from "./audit/zones.mjs";

// What is wrong with a `why`, a zone's or a scope's, or null.
export function whyProblem(why) {
  if (typeof why !== "string" || !why.trim()) return "no why";
  const characters = [...why];
  if (characters.length > WHY_MAX) return `a why of ${characters.length} characters, over ${WHY_MAX}`;
  const hidden = characters.find((c) => !isSingleLine(c));
  return hidden === undefined ? null : `${escapeText(hidden)} in why, which a screen may hide or act on`;
}

function touchesProblem(touches) {
  if (!Array.isArray(touches) || !touches.length) return "touches is not a non-empty list";
  for (const path of touches) {
    const problem = prefixProblem(path);
    if (problem) return `${typeof path === "string" ? quoted(escapeText(path)) : "an entry"} in touches: ${problem}`;
  }
  return null;
}

export const scopeProblem = ({ touches, why }) => touchesProblem(touches) ?? whyProblem(why);

// What belongs to the first `scope:` line besides itself, though the line-based
// reader sees none of it: lines indented under it or listed, across blank ones
// and comments.
function linesUnder(bytes) {
  const lines = bytes.toString("utf8").split("\n"), under = [];
  for (const line of lines.slice(lines.findIndex((l) => l.startsWith("scope:")) + 1)) {
    if (/^\s*(?:#|$)/.test(line)) continue;
    if (!/^(?:\s|-(?:\s|$))/.test(line)) break;
    under.push(line);
  }
  return under;
}

// An object as written, without what its strings and the lists and objects inside
// it hold: the keys left are its own.
function ownLevel(text) {
  let depth = 0, out = "";
  for (const [token, string, colon] of text.matchAll(/("(?:[^"\\]|\\[^])*(?:"|$)|'[^']*')(\s*:)?|[^]/g)) {
    if (token === "}" || token === "]") depth--;
    if (depth < 2) out += string && !colon ? "0" : token;
    if (token === "{" || token === "[") depth++;
  }
  return out;
}

// A story's bytes -> null when it declares no scope; { touches, why }, with
// `why` as written; or { error }, and `foreign` beside it when the field is not
// Waypost's but one the project keeps for itself.
export function readScope(bytes) {
  const front = readFrontmatter(bytes);
  const found = (front?.entries ?? []).filter(([key]) => key === "scope").map(([, raw]) => raw.trim());
  if (!found.length) return null;
  if (found.length > 1) return { error: "the key scope twice" };
  const [raw] = found, isBare = /^(?:(?:null|~)(?=\s|$))?\s*(?:#|$)/.test(raw), under = linesUnder(bytes);
  if (isBare && !under.length) return null;
  const [indent] = isBare ? under[0].match(/^\s*/) : [""];
  const value = (isBare ? under.map((line) => line.replace(indent, "")) : [raw, ...under]).join("\n");
  // Waypost's own is an object with `touches`: without it nothing is scoped.
  const isOurs = value.startsWith("{") ? /[{,]\s*["']?touches["']?\s*:/.test(ownLevel(value))
    : isBare && /^["']?touches["']?\s*:/m.test(value);
  if (!isOurs) {
    return { error: 'not {"touches": ["<path>"], "why": "<text>"}: taken for a field of the project\'s own', foreign: true };
  }
  const shape = isBare ? "written in block form, which the line-based frontmatter reader sees as empty — write it as a JSON object on one line" : front.problem;
  if (shape) return { error: shape };
  const json = scalarOf(raw);
  let scope;
  try { scope = JSON.parse(json); } catch { return { error: "not a JSON object on one line" }; }
  const twice = repeatedKey(json);
  if (twice !== null) return { error: `the key ${quoted(escapeText(twice))} twice` };
  const { touches, why } = scope;
  const problem = touchesProblem(touches);
  return problem ? { error: problem } : { touches, why };
}

// A story's bytes with `touches` joined to its scope and `why` in place of the
// old one -> { bytes, before, after }, the two being the line as it was (null:
// there was none) and as it is; or { error }. No other byte changes, and none at
// all when the scope says this already. The scope given has no `scopeProblem`.
export function withScope(bytes, { touches, why }) {
  const front = readFrontmatter(bytes), old = readScope(bytes);
  const error = old?.error ?? (front ? front.problem : "the file has no frontmatter");
  if (error) return { error };
  const paths = [...new Set([...(old?.touches ?? []), ...touches])];
  if (old?.why === why && paths.length === old.touches.length) return { bytes };
  const value = `scope: {"touches": [${paths.map((path) => JSON.stringify(path)).join(", ")}], "why": ${JSON.stringify(why)}}`;
  // One character per byte, so what is not touched is written back as it was.
  const lines = bytes.toString("latin1").split(/(?<=\n)/);
  const end = lines.findIndex((line, i) => i > 0 && line.startsWith("---"));
  const at = lines.findIndex((line, i) => i < end && line.startsWith("scope:"));
  if (at === -1 && lines.slice(0, end).some((line) => /^(?:"scope"|'scope'|scope)\s*:/.test(line))) {
    return { error: "its key is in quotes or has a space before the colon, which the line-based frontmatter reader does not see — write it as scope:" };
  }
  const [ending] = lines[at === -1 ? end - 1 : at].match(/\r?\n$/);
  let before = null, after = value;
  if (at !== -1) {
    before = Buffer.from(lines[at], "latin1").toString("utf8").trimEnd();
    const raw = before.slice("scope:".length).trim();
    const json = old ? scalarOf(raw) : raw.match(/^(?:null|~)?/)[0];
    if (old && Object.keys(JSON.parse(json)).some((key) => key !== "touches" && key !== "why")) return { error: "it holds a key besides touches and why, which this would drop" };
    const comment = raw.slice(json.length).trim();
    if (comment) after += ` ${comment}`;
  }
  lines.splice(at === -1 ? end : at, at === -1 ? 0 : 1, Buffer.from(after + ending).toString("latin1"));
  return { bytes: Buffer.from(lines.join(""), "latin1"), before, after };
}
