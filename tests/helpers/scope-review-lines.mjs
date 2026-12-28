// The closed list of the review's lines (scope ADR, §4), written from the ADR's
// words, sharing no code with the closure.
const q = String.raw`"(?:[^"\\]|\\.)*"`, mode = "[0-7]{6}", id = "(?:[0-9a-f]{40}|[0-9a-f]{64})", sum = "[0-9a-f]{64}";
const four = `${mode} ${mode} ${id} ${id}`, bare = `(?:${q}|(?![Nn][Oo][Bb][Oo][Dd][Yy]\\b)[\\w./@+-]+)`;
const state = `(?:${q}|no file|no protect|unreadable, a zone over every path \\(.*\\))`;
const zone = `(?:the audit's own zone|${bare}, which cannot be read \\(.*\\) and so is a zone over every path|${bare}, (?:no why|${q}(?: \\(\\d+ more characters\\))?); allow: (?:nobody|${bare}(?:, ${bare})*))`;
const zones = `(?:a path not valid UTF-8 lies in every zone|${zone}(?:; and ${zone})*)`;
const by = `(?:for no single story|for ${q} \\((?:not )?allowed\\)|by the fence commit ${id}(?: \\(changed since\\))?)`;
const pin = `(?:not as it was signed in ${id}|signed in ${id} before the base changed what it decides|signed twice, neither signature after the other)`;
const classes = "activated|loosened|lifted|repaired|still unreadable|kept or tightened|no zone either side|as the base has it";
const FORMS = [
  [0, "paths \\d+ bytes \\d+"], [1, `other ${four} ${q}`], [2, "warning .+"],
  [3, `file ${four} ${q}`], [3, `unshown ${four} \\d+ \\d+ ${sum} ${sum} ${q}`], [3, "(?:@@ -|[ +\\\\-])[ -~]*"],
  [4, `decides ${q}: (?:${classes}), ${state} -> ${state}(?:; ${pin})?`],
  [4, `entry ${q}: (?:allows|newly protected, allows|unprotected by this ADR)(?: nobody| [+-]?${q}(?: \\(dangling\\))?)*`],
  [4, `leaves ${q}: ${zones}`], [4, `approves ${q}: ${zones}; changed (?:${by}(?:, ${by})*|in a merge alone)`], [4, `repair ${q}: .+`],
  [5, "verdict (?:passed|needs an approval|needs a fence signature(?:, then an approval)?|no signature settles this: repair the file)"],
  [6, "warning .+"], [7, `sign (?:approve|fence) h=${id} b=${id} t=${id} push=(?:yes|no)`],
].map(([place, form]) => [place, new RegExp(`^${form}$`)]);

// What in a body is none of the list, or null.
export function strangeLine(text) {
  if (/[^\n -~]/.test(text) || !text.endsWith("\n")) return "a byte outside ASCII lines";
  if (text === "refused size\n") return null;
  const lines = text.slice(0, -1).split("\n"), seen = [];
  for (const line of lines) {
    const form = FORMS.find(([place, one]) => place >= (seen.at(-1) ?? 0) && one.test(line));
    if (!form) return `after (${seen.at(-1)}): ${line}`;
    seen.push(form[0]);
  }
  const rest = text.length - lines[0].length - 1;
  if (lines[0].split(" ")[3] !== String(rest)) return `${lines[0]}, though ${rest} follow`;
  const isOwners = /^verdict needs/m.test(text), warned = [2, 6].map((place) => lines.filter((_, i) => seen[i] === place).join("\n"));
  if (seen.at(-1) !== (isOwners ? 7 : 5) || seen.filter((place) => place === 7).length > 1) return "the signing line";
  if (isOwners ? warned[0] !== warned[1] : seen.some((place, i) => ![0, 2, 5].includes(place) && !lines[i].startsWith("repair "))) return "a line too many or too few";
  return null;
}
