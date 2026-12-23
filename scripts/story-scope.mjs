// waypost — story-scope.mjs
// A story's optional `scope` (the scope ADR, §6): the paths it means to touch
// and why, `scope: {"touches": ["src/a"], "why": "…"}`. It is read by the steps
// of the audit closure, so a path has one shape here and in a zone.
import { prefixProblem } from "./audit/fold.mjs";
import { readFrontmatter, scalarOf } from "./audit/frontmatter.mjs";
import { repeatedKey } from "./audit/reader.mjs";
import { escapeText, isSingleLine } from "./audit/text.mjs";

const WHY_MAX = 160;

// What is wrong with a `why`, a zone's or a scope's, or null.
export function whyProblem(why) {
  if (typeof why !== "string" || !why.trim()) return "no why";
  const characters = [...why];
  if (characters.length > WHY_MAX) return `a why of ${characters.length} characters, over ${WHY_MAX}`;
  const hidden = characters.find((c) => !isSingleLine(c));
  return hidden === undefined ? null : `${escapeText(hidden)} in why, which a screen may hide or act on`;
}

// A story's bytes -> null when it declares no scope; { touches, why }, with
// `why` as written; or { error }, and `foreign` beside it when the field is not
// Waypost's but one the project keeps for itself.
export function readScope(bytes) {
  const front = readFrontmatter(bytes);
  const found = (front?.entries ?? []).filter(([key]) => key === "scope").map(([, raw]) => raw.trim());
  if (!found.length) return null;
  const [raw] = found, isBare = /^(?:(?:null|~)(?=\s|$))?\s*(?:#|$)/.test(raw);
  // The first such line of the file is that entry; what is indented under it, or
  // listed, belongs to it, though the line-based reader sees none of that.
  const [written] = bytes.toString("utf8").match(/^scope:.*(?:\r?\n(?:[ \t]+\S|-[ \t]).*)*/m);
  if (isBare && !written.includes("\n") && found.length === 1) return null;
  const isOurs = (isBare || raw.startsWith("{")) && /\b(?:touches|why)["']?\s*:/.test(written);
  if (!isOurs && found.length === 1) {
    return { error: 'not {"touches": ["<path>"], "why": "<text>"}: taken for a field of the project\'s own', foreign: true };
  }
  if (found.length > 1) return { error: "the key scope twice" };
  const shape = isBare ? "written in block form, which the line-based frontmatter reader sees as empty — write it as a JSON object on one line" : front.problem;
  if (shape) return { error: shape };
  const json = scalarOf(raw);
  let scope;
  try { scope = JSON.parse(json); } catch { return { error: "not a JSON object on one line" }; }
  const twice = repeatedKey(json);
  if (twice !== null) return { error: `the key "${escapeText(twice)}" twice` };
  const { touches, why } = scope;
  if (!Array.isArray(touches) || !touches.length) return { error: "touches is not a non-empty list" };
  for (const path of touches) {
    const problem = prefixProblem(path);
    if (problem) return { error: `${typeof path === "string" ? `"${escapeText(path)}"` : "an entry"} in touches: ${problem}` };
  }
  return { touches, why };
}
