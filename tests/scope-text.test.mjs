import test from "node:test";
import assert from "node:assert/strict";
import { asWord, escapeBytes, escapeText, isSingleLine, quoted } from "../scripts/audit/text.mjs";
import { decompose, fold, foldPath, isUnder, prefixProblem } from "../scripts/audit/fold.mjs";
import { randomFrom } from "./helpers/random.mjs";

const CODE_POINTS = 0x110000;
const isSurrogate = (cp) => cp >= 0xd800 && cp <= 0xdfff;
const under = (path, prefix) => isUnder(fold(path), fold(prefix));

test("the single-line set takes names in any script and nothing that hides", () => {
  for (const ok of ["auth was settled here", "caf\u00e9-cr\u00e8me", "\u8b70\u4e8b\u9332-2024", "a\u0301", "$ `x` #", ""]) {
    assert.ok(isSingleLine(ok), JSON.stringify(ok));
  }
  const hidden = [0x00, 0x09, 0x0a, 0x0d, 0x1b, 0x7f, 0x85, 0xa0, 0xad, 0x34f, 0x115f, 0x1160, 0x200b, 0x200d, 0x2028,
    0x2029, 0x202e, 0x2066, 0x2800, 0x3000, 0x3164, 0xe000, 0xfe0f, 0xfeff, 0xffa0, 0xffff, 0x16fe4, 0x1d159, 0xe0041, 0xe0100];
  for (const cp of hidden) assert.ok(!isSingleLine(`a${String.fromCodePoint(cp)}b`), cp.toString(16));
  assert.ok(!isSingleLine("a\ud800b"));
});

test("the escaper prints ASCII alone, and different text differently", () => {
  assert.equal(escapeText("a\\b\tc\u001b[2K\u00e9\n"), "a\\\\b\\tc\\u{1b}[2K\\u{e9}\\u{a}");
  assert.equal(escapeText("\\u{200b}"), "\\\\u{200b}");
  assert.equal(escapeText("\ud800"), "\\u{d800}");
  const seen = new Set();
  for (let cp = 0; cp < CODE_POINTS; cp++) {
    const out = escapeText(String.fromCodePoint(cp));
    assert.ok(/^[ -~]+$/.test(out) && !seen.has(out), cp.toString(16));
    seen.add(out);
  }
});

test("the escaper marks each byte outside valid UTF-8", () => {
  const cases = [
    [[0x63, 0xc3, 0xa9], "c\\u{e9}"],
    [[0x63, 0xe9], "c\\x{e9}"],
    [[0xc3, 0x41], "\\x{c3}A"],
    [[0xc0, 0x80], "\\x{c0}\\x{80}"],
    [[0xed, 0xa0, 0x80], "\\x{ed}\\x{a0}\\x{80}"],
    [[0xf0, 0x9f, 0x98, 0x80, 0xf0, 0x9f], "\\u{1f600}\\x{f0}\\x{9f}"],
    [[0xff, 0x00], "\\x{ff}\\u{0}"],
    [[0xef, 0xbb, 0xbf, 0x61], "\\u{feff}a"],
  ];
  for (const [bytes, expected] of cases) assert.equal(escapeBytes(Buffer.from(bytes)), expected);
  // One byte that is no UTF-8 changes how nothing beside it prints.
  for (let cp = 0; cp < CODE_POINTS; cp += 7) {
    if (isSurrogate(cp)) continue;
    const text = `${String.fromCodePoint(cp)}a`;
    assert.equal(escapeBytes(Buffer.concat([Buffer.from(text), Buffer.from([0xff])])), `${escapeText(text)}\\x{ff}`, cp.toString(16));
  }
});

test("nothing between quotes ends them, and a name stands bare only as a name", () => {
  for (const text of ['x"; allow: WP-1', "\\", '\\"', '"', "", 'a\\\\"b', "\u001b\""]) {
    const out = quoted(escapeText(text));
    assert.match(out, /^"(?:[^"\\]|\\.)*"$/, JSON.stringify(text));
    assert.equal(out.slice(1, -1).replaceAll('\\"', '"'), escapeText(text));
  }
  for (const name of ["WP-1/story-a", "docs/adr/0001-x.md", "a+b@c_d", "nobody-else"]) assert.equal(asWord(name), name);
  for (const name of ["", "a b", "WP-1;", "a,b", "a:b", "(x)", "a\\\\b", "nobody", "Nobody", "WP-1\n"]) assert.equal(asWord(name), `"${name}"`);
});

test("the fold joins the names a filesystem joins", () => {
  assert.ok(under("src/acce\u1e9e/a", "src/access"));
  assert.ok(under("\u017frc/a", "src"));
  assert.ok(under("src/\u212ait/a", "src/kit"));
  assert.ok(under("src/\u017f\u0301wiat/a", "src/\u015bwiat"));
  assert.ok(under("SRC/Auth", "src/auth"));
  assert.ok(under("src/\u0131n", "src/in"));
  assert.equal(fold("caf\u00e9"), fold("cafe\u0301"));
  assert.equal(fold("cafe\u200c\u0301"), fold("caf\u00e9"));
  assert.equal(fold("\ufb00\ufb06"), fold("FFst"));
  assert.equal(fold("\u03a3\u03c3\u03c2"), "\u03c3\u03c3\u03c3");
  assert.ok(!under("src/authx", "src/auth"));
  assert.ok(!under("src", "src/auth"));
});

test("the fold joins the Georgian alphabets", () => {
  const offsets = [...Array(0x26).keys(), 0x27, 0x2d];
  for (const o of offsets) {
    const mkhedruli = fold(String.fromCodePoint(0x10d0 + o));
    for (const block of [0x10a0, 0x2d00, 0x1c90]) {
      assert.equal(fold(String.fromCodePoint(block + o)), mkhedruli, (block + o).toString(16));
    }
  }
});

test("the fold is idempotent and neither makes nor removes a slash", () => {
  const slashes = (s) => s.split("/").length;
  const check = (s) => {
    const once = fold(s);
    assert.equal(fold(once), once, escapeText(s));
    assert.equal(slashes(once), slashes(s), escapeText(s));
  };
  for (let cp = 0; cp < CODE_POINTS; cp++) if (!isSurrogate(cp)) check(String.fromCodePoint(cp));
  const next = randomFrom(26);
  // Blocks where case, composition or an ignored code point is at work.
  const blocks = [0x40, 0xc0, 0x130, 0x1f0, 0x300, 0x340, 0x390, 0x3c0, 0x10a0, 0x10c0, 0x1c90, 0x1e90, 0x1f80, 0x1fb0, 0x2000, 0x2d00, 0xac00, 0xfb00];
  for (let i = 0; i < 20000; i++) {
    let s = "";
    for (let n = 1 + next(6); n > 0; n--) s += next(8) === 0 ? "/" : String.fromCodePoint(blocks[next(blocks.length)] + next(64));
    check(s);
  }
});

test("a long run of marks is put in order as NFD does, and in time that grows with it", () => {
  // Marks of many classes, two that decompose, one of no class, and what stands between.
  const marks = [0x300, 0x301, 0x315, 0x327, 0x334, 0x344, 0x345, 0x5b0, 0x93c, 0x94d, 0x903, 0xf71, 0xf73, 0x1dce, 0x20dd, 0x3099, 0x1d165, 0x1d16e], others = [0x61, 0xe9, 0x1d5, 0x958, 0x212b, 0x1100, 0x1161, 0xac01, 0xfb2c];
  const next = randomFrom(5), one = (list) => String.fromCodePoint(list[next(list.length)]);
  for (let i = 0; i < 400; i++) {
    let text = "";
    for (let runs = 1 + next(3); runs > 0; runs--) text += one(others) + Array.from({ length: [0, 3, 99, 100, 300][next(5)] }, () => one(marks)).join("");
    assert.equal(decompose(text), text.normalize("NFD"), JSON.stringify(text));
  }
  const from = performance.now();
  assert.equal(fold(`A${"\u0315\u0300".repeat(200000)}`), `a${"\u0300".repeat(200000)}${"\u0315".repeat(200000)}`);
  assert.ok(performance.now() - from < 10000);
});

test("a path that is not valid UTF-8 has no folded text", () => {
  assert.equal(foldPath("caf\u00e9"), null);
  assert.equal(foldPath("src/\u008f"), null);
  assert.equal(foldPath(Buffer.from("src/Caf\u00e9").toString("latin1")), fold("src/cafe\u0301"));
  assert.equal(foldPath("src/auth"), "src/auth");
});

test("a path prefix is literal, whole and visible", () => {
  for (const ok of ["src/auth", "a", ".github/workflows", "docs/caf\u00e9 bar", "src/a\\b", "...", "a]"]) {
    assert.equal(prefixProblem(ok), null, ok);
  }
  const bad = ["", "/src", "src/", "src//a", ".", "src/../a", "./src", "src/*", "a?", "app/[id]", " src", "src/auth ", "src /a",
    "src/a\u034futh", "src/\u2800", "src/\u200b", "src\n", 3, null];
  for (const entry of bad) assert.equal(typeof prefixProblem(entry), "string", JSON.stringify(entry));
});

test("every code point HFS+ ignores is ignored", () => {
  const ignored = [[0x200c, 0x200f], [0x202a, 0x202e], [0x206a, 0x206f], [0xfeff, 0xfeff]]
    .flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i));
  assert.equal(ignored.length, 16);
  for (const cp of ignored) assert.equal(fold(`src/au${String.fromCodePoint(cp)}th`), fold("src/auth"), cp.toString(16));
});
