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
  for (const c of prepare(text).normalize("NFD")) {
    out += c.toLowerCase().toUpperCase().toLowerCase();
  }
  return out.normalize("NFD");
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

// Why a string cannot be a literal path prefix, or null when it can. Zone
// `paths` and a story's `touches` share this shape.
export function prefixProblem(prefix) {
  if (typeof prefix !== "string") return "not a string";
  if (!isSingleLine(prefix)) return "a character outside the single-line set";
  if (/[*?[]/.test(prefix)) return "a glob character: a path prefix is literal";
  for (const segment of prefix.split("/")) {
    if (segment === "") return "an empty segment (a leading, trailing or doubled /)";
    if (segment === "." || segment === "..") return "a . or .. segment";
    if (segment.startsWith(" ") || segment.endsWith(" ")) return "a segment with a leading or trailing space";
  }
  return null;
}
