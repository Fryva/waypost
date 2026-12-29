// waypost audit closure — fold.mjs
// When two paths are one name (scope ADR, §2). The fold joins every pair that
// APFS, exFAT/NTFS or HFS+ treats as one name, and some they keep apart: a zone
// may refuse too much, never too little.
import { isUtf8 } from "node:buffer";
import { isSingleLine } from "./text.mjs";

const MKHEDRULI = 0x10d0;
// Asomtavruli and Nuskhuri: each block has 38 letters in a row and two apart,
// at the same offsets as in Mkhedruli.
const GEORGIAN_BLOCKS = [0x10a0, 0x2d00];
const isGeorgianOffset = (o) => (o >= 0 && o <= 0x25) || o === 0x27 || o === 0x2d;

// The code points HFS+ ignores in a name.
const isIgnored = (cp) => (cp >= 0x200c && cp <= 0x200f) || (cp >= 0x202a && cp <= 0x202e)
  || (cp >= 0x206a && cp <= 0x206f) || cp === 0xfeff;

// Whether the canonical order puts `b` before `a`, so that `ab` becomes `ba`.
const isMoved = (a, b) => (a + b).normalize("NFD") !== a + b;
// Whether this order moves a character at all: before a mark of a late class, or
// after one of the first.
const [LATE, FIRST] = [0x315, 0x334].map((cp) => String.fromCodePoint(cp));
const isOrdered = (mark) => isMoved(LATE, mark) || isMoved(mark, FIRST);

// Marks in the canonical order: by their classes, those of one class as they stood.
function inOrder(marks) {
  const kinds = [...new Set(marks)].sort((a, b) => isMoved(a, b) - isMoved(b, a)), rank = new Map();
  for (const [i, mark] of kinds.entries()) rank.set(mark, i && !isMoved(mark, kinds[i - 1]) ? rank.get(kinds[i - 1]) : i);
  return marks.sort((a, b) => rank.get(a) - rank.get(b));
}

// NFD. `normalize` takes the square of the length of a run of marks, and one long
// name in a zone would then stop every later run, so a long run is ordered here.
export function decompose(text) {
  if (!/\p{M}{100}/u.test(text)) return text.normalize("NFD");
  const out = [], known = new Map();
  let marks = [];
  for (const c of text) for (const one of c.normalize("NFD")) {
    if (!known.has(one)) known.set(one, isOrdered(one));
    if (known.get(one)) { marks.push(one); continue; }
    for (const mark of inOrder(marks)) out.push(mark);
    marks = [];
    out.push(one);
  }
  return out.join("") + inOrder(marks).join("");
}

function prepare(text) {
  let out = "";
  for (const c of text) {
    const cp = c.codePointAt(0);
    if (isIgnored(cp)) continue;
    const block = GEORGIAN_BLOCKS.find((b) => isGeorgianOffset(cp - b));
    out += block === undefined ? c : String.fromCodePoint(cp - block + MKHEDRULI);
  }
  return out;
}

export function fold(text) {
  let out = "";
  // One code point at a time: a whole-string toLowerCase() reads the context
  // of a final sigma.
  for (const c of decompose(prepare(text))) {
    out += c.toLowerCase().toUpperCase().toLowerCase();
  }
  return decompose(out);
}

// A path is carried as git's bytes, one character per byte ("latin1"). Its
// folded text, or null when the bytes are not valid UTF-8: such a path lies in
// every active zone.
export function foldPath(path) {
  const bytes = Buffer.from(path, "latin1");
  return isUtf8(bytes) ? fold(bytes.toString("utf8")) : null;
}

// Both already folded.
export function isUnder(path, prefix) {
  return path === prefix || path.startsWith(`${prefix}/`);
}

// Why a string cannot name a path or a story, or null when it can.
export function nameProblem(name) {
  if (typeof name !== "string") return "not a string";
  if (!isSingleLine(name)) return "a character outside the single-line set";
  if (name.split("/").some((s) => s.startsWith(" ") || s.endsWith(" "))) return "a segment with a leading or trailing space";
  return null;
}

// The same for a literal path prefix. Zone `paths` and a story's `touches`
// share this shape.
export function prefixProblem(prefix) {
  const problem = nameProblem(prefix);
  if (problem) return problem;
  if (/[*?[]/.test(prefix)) return "a glob character: a path prefix is literal";
  const segments = prefix.split("/");
  if (segments.includes("")) return "an empty segment (a leading, trailing or doubled /)";
  if (segments.includes(".") || segments.includes("..")) return "a . or .. segment";
  return null;
}
