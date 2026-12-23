// Story scopes (the scope ADR, §5 and §6), read as the scope rule reads.
import { readFileSync } from "node:fs";
import { escapeText } from "./audit/text.mjs";
import { readScope, whyProblem } from "./story-scope.mjs";

// The name is escaped in both places: the report prints `file` as it stands
// unless the message begins with it.
function finding(level, check, rel, text) {
  const file = escapeText(rel);
  return { group: "vault", level, check, message: `${file}: ${text}`, file };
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
