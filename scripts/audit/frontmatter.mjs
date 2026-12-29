// waypost audit closure — frontmatter.mjs
// One reading of a frontmatter line for `doctor` and the audit, so the two
// never disagree on a status (scope ADR, §2 and §6).
import { isUtf8 } from "node:buffer";

const KEY_LINE = /^(\w+):\s*([^]*)$/;

// Where the bracket that opens `text` closes, JSON strings skipped; -1 when it
// does not.
function closingBracket(text) {
  const open = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const string = text.slice(i).match(/^"(?:[^"\\]|\\.)*"/);
      if (!string) return -1;
      i += string[0].length - 1;
    } else if (c === "[" || c === "{") open.push(c === "[" ? "]" : "}");
    else if (c === "]" || c === "}") {
      if (open.pop() !== c) return -1;
      if (!open.length) return i;
    }
  }
  return -1;
}

// The value of a `key: value` line: null, or a string without its quotes and
// its trailing comment.
export function scalarOf(raw) {
  const v = raw.trim();
  if (v === "null" || v === "~") return null;
  if (v.startsWith('"')) {
    // Only the quoted span, so a comment after it is dropped and a # inside it
    // is kept. An unterminated quote stays as written.
    const quoted = v.match(/^"(?:[^"\\]|\\.)*"/);
    if (!quoted) return v;
    try { return JSON.parse(quoted[0]); } catch { return quoted[0].slice(1, -1); }
  }
  // YAML single quotes: '' inside them is one '.
  if (v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  if (v.startsWith("[") || v.startsWith("{")) {
    const end = closingBracket(v);
    if (end !== -1 && /^(?:\s+#.*)?$/.test(v.slice(end + 1))) return v.slice(0, end + 1);
  }
  // A comment needs a space before its #: `C# and F#` is a whole value.
  const hash = v.match(/\s#/);
  return hash ? v.slice(0, hash.index).trimEnd() : v;
}

// The bytes of a file from its start through the line that closes its frontmatter,
// or to its end when none does, one character per byte; null when it does not begin
// with ---.
export function frontmatterText(bytes) {
  const text = bytes.toString("latin1").replace(/^\xef\xbb\xbf/, "");
  if (!text.startsWith("---")) return null;
  // The first two lines close nothing.
  const first = text.indexOf("\n"), second = first === -1 ? -1 : text.indexOf("\n", first + 1);
  const closing = second === -1 ? -1 : text.indexOf("\n---", second), end = closing === -1 ? -1 : text.indexOf("\n", closing + 1);
  return end === -1 ? text : text.slice(0, end + 1);
}

// The frontmatter of a file's bytes for a strict reader: its `key: value` lines
// as [key, raw value] pairs, and the first thing wrong with its shape. Null when
// the file does not begin with ---. The region is never smaller than the one
// `parseFrontmatter` takes, so a key that one sees is seen here.
export function readFrontmatter(bytes) {
  const text = frontmatterText(bytes);
  if (text === null) return null;
  const lines = text.split(/\r?\n/);
  let problem = lines[0] === "---" ? null : "the opening --- is not a whole line";
  const fail = (what) => { problem ??= what; };
  let end = lines.findIndex((line, i) => i > 1 && line.startsWith("---"));
  if (end === -1) { end = lines.length; fail("no closing ---"); }
  else if (lines[end] !== "---") fail("the closing --- is not a whole line");
  if (end > 1 && lines[1].startsWith("---")) fail("an empty frontmatter before another ---");
  const entries = [];
  for (const line of lines.slice(1, end)) {
    const raw = Buffer.from(line, "latin1");
    if (!isUtf8(raw)) fail("a line that is not valid UTF-8");
    const text = raw.toString("utf8");
    // `parseFrontmatter` skips such a line whole, and a zone with it.
    if (/[\r\p{Zl}\p{Zp}]/u.test(text)) fail("a line separator inside a line");
    const pair = text.match(KEY_LINE);
    if (pair) entries.push([pair[1], pair[2]]);
  }
  return { entries, problem };
}
