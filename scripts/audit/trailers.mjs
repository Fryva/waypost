// waypost audit closure — trailers.mjs
// The one trailer parser (scope ADR, §4): git's own, outside every repository
// and configuration, so no `trailer.*` key can add, rename or hide one.
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { plainGit } from "./git.mjs";

const BATCH = 2000;
const PARSE = ["-c", "trailer.separators=:", "interpret-trailers", "--parse", "--no-divider", "--in-place"];

function pairsOf(parsed) {
  return parsed.split("\n").filter((line) => line.includes(":")).map((line) => {
    const colon = line.indexOf(":");
    // Git has trimmed the value; a no-break space, which it keeps, stays.
    return [line.slice(0, colon).trim(), line.slice(colon + 1).replace(/^ /, "")];
  });
}

// Git takes the first paragraph for the subject, never for trailers, and skips
// the blank lines before it; interpret-trailers would not.
function fromSubject(bytes) {
  const [blank] = bytes.toString("latin1").match(/^(?:[ \t\r]*\n)*/);
  return bytes.subarray(blank.length);
}

// messages: a list of byte buffers -> for each, its trailers as [key, value]
// pairs. A message that nowhere says "waypost-" has none that matter and gives
// an empty list without being parsed.
export function readTrailers(messages) {
  const trailers = messages.map(() => []);
  const asked = messages.flatMap((bytes, i) => (/waypost-/i.test(bytes.toString("latin1")) ? [i] : []));
  if (!asked.length) return trailers;
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "waypost-trailers-")));
  try {
    for (let from = 0; from < asked.length; from += BATCH) {
      const batch = asked.slice(from, from + BATCH);
      for (const i of batch) writeFileSync(join(dir, String(i)), fromSubject(messages[i]));
      plainGit(dir, dirname(dir), [...PARSE, ...batch.map(String)]);
      for (const i of batch) trailers[i] = pairsOf(readFileSync(join(dir, String(i)), "utf8"));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
  return trailers;
}
