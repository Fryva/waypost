// waypost audit closure — text.mjs
// The single-line set and the escaper of the scope ADR, §4. What an agent
// wrote reaches a screen only through the escaper, so it cannot move a cursor,
// hide a character or make two different lines look the same.
import { isUtf8 } from "node:buffer";

const VISIBLE = /^[\p{L}\p{M}\p{N}\p{P}\p{S} ]$/u;
const HIDDEN = /^[\p{Default_Ignorable_Code_Point}\p{Variation_Selector}]$/u;
// Letters and symbols by category that fonts draw as nothing. The list changes
// only with a release.
const BLANK = new Set([0x115f, 0x1160, 0x2800, 0x3164, 0xffa0, 0x16fe4, 0x1d159]);

// The set a `why`, an ADR id, a story id and a zone path may hold.
export function isSingleLine(text) {
  for (const c of text) {
    if (!VISIBLE.test(c) || HIDDEN.test(c) || BLANK.has(c.codePointAt(0))) return false;
  }
  return true;
}

function escapeCodePoint(cp) {
  if (cp === 0x5c) return "\\\\";
  if (cp === 0x09) return "\\t";
  if (cp >= 0x20 && cp <= 0x7e) return String.fromCodePoint(cp);
  return `\\u{${cp.toString(16)}}`;
}

// One line, without its ending: an LF inside it is escaped like any other
// code point. A lone surrogate prints as the code unit it is.
export function escapeText(text) {
  let out = "";
  for (const c of text) out += escapeCodePoint(c.codePointAt(0));
  return out;
}

function sequenceLength(lead) {
  if (lead < 0x80) return 1;
  if (lead < 0xe0) return 2;
  return lead < 0xf0 ? 3 : 4;
}

// The same for raw bytes; each byte that is not part of valid UTF-8 prints
// as \x{..}.
export function escapeBytes(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length;) {
    const n = sequenceLength(bytes[i]);
    const part = bytes.subarray(i, i + n);
    if (part.length === n && isUtf8(part)) {
      out += escapeText(part.toString("utf8"));
      i += n;
    } else {
      out += `\\x{${bytes[i].toString(16).padStart(2, "0")}}`;
      i += 1;
    }
  }
  return out;
}
