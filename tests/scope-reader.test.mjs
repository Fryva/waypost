import test from "node:test";
import assert from "node:assert/strict";
import { scalarOf } from "../scripts/audit/frontmatter.mjs";
import { classifyChange, readCandidate } from "../scripts/audit/reader.mjs";
import { parseFrontmatter } from "../scripts/lib-frontmatter.mjs";
import { randomFrom } from "./helpers/random.mjs";

const ZONE = { paths: ["src/auth"], allow: ["WP-12"], why: "auth was settled here" };
const adr = ({ protect = JSON.stringify([ZONE]), status = "accepted", type = "type: adr\n", extra = "" } = {}) =>
  `---\n${type}status: ${status}\nprotect: ${protect}\n${extra}---\n\n# Title\n`;
const read = (text) => readCandidate(Buffer.from(text));
const zones = (...list) => read(adr({ protect: JSON.stringify(list) }));
const unreadable = (text, why, label = text) => assert.match(read(text)?.error ?? "readable", why, label);

test("a readable candidate gives its zones", () => {
  assert.deepEqual(read(adr()), { status: "accepted", active: true, zones: [ZONE] });
  assert.deepEqual(read(adr({ protect: "[]" })).zones, []);
  assert.equal(read(adr({ status: "proposed" })).active, false);
  const stories = ["caf\u00e9-cr\u00e8me", "\u8b70\u4e8b\u9332-2024", "WP-30/story-rotate-tokens"];
  assert.deepEqual(zones({ ...ZONE, allow: stories }).zones[0].allow, stories);
});

test("a BOM and CRLF read the same", () => {
  assert.deepEqual(read(`\ufeff${adr()}`), read(adr()));
  assert.deepEqual(read(adr().replaceAll("\n", "\r\n")), read(adr()));
});

test("only a protect key in the frontmatter makes a candidate", () => {
  assert.equal(read("# Title\n\nprotect: []\n"), null);
  assert.equal(read("---\ntype: adr\n---\n\n```yaml\nprotect: [{}]\n```\n"), null);
  assert.equal(read("---\ntype: adr\nguards: []\n---\n"), null);
  assert.equal(read(""), null);
});

test("a note of any size is read as far as its frontmatter goes", () => {
  const from = performance.now(), lines = "\n".repeat(3e7);
  for (const text of [`---\n${lines}`, `---\ntype: adr\n---\n${lines}protect: x\n`, `---\n${lines}---\nprotect: x\n`, `${lines}---\nprotect: x\n`]) assert.equal(readCandidate(Buffer.from(text)), null);
  assert.ok(performance.now() - from < 5000);
  // The second line closes nothing, and neither does one with a CR before its end alone.
  for (const text of ["---\n---\nprotect: x\n---\n", "---\r\ntype: adr\r\nprotect: x\r\n---\r\n", "---\na: b\r---\nprotect: x"]) assert.ok(readCandidate(Buffer.from(text)), JSON.stringify(text));
});

test("the delimiters are whole lines", () => {
  unreadable(adr().replace("---\n", "--- \n"), /opening/);
  unreadable(adr().replace("---\n", "---yaml\n"), /opening/);
  unreadable(adr().replace("\n---\n", "\n--- \n"), /closing/);
  unreadable(adr().replace("\n---\n", "\n----\n"), /closing/);
  unreadable(adr().replace("\n---\n", "\n"), /no closing/);
  // `parseFrontmatter` steps over an immediate closing line, so doctor sees
  // this protect; the audit must not call the file free of zones.
  const stepped = adr().replace("---\n", "---\n---\n");
  assert.ok(parseFrontmatter(stepped).data.protect);
  unreadable(stepped, /empty frontmatter/);
});

test("a repeated key and a wrong type are unreadable", () => {
  unreadable(adr({ extra: "status: proposed\n" }), /status twice/);
  unreadable(adr({ extra: "protect: []\n" }), /protect twice/);
  unreadable(adr({ type: "" }), /type/);
  unreadable(adr({ type: "type: spec\n" }), /type/);
  unreadable(adr({ type: "type: null\n" }), /type/);
  assert.ok(read(adr({ type: 'type: "ADR" # note\n' })).active);
  unreadable(adr({ protect: '[{"paths":["a"],"paths":["b"],"allow":[]}]' }), /"paths" twice/);
  unreadable(adr({ protect: '[{"paths":["a\\" ok *"],"allow":[]}]' }), /^"a\\" ok \*" in paths: a glob/);
  unreadable(adr({ protect: '[{"allow":["x"],"paths":["a"],"\\u0061llow" : []}]' }), /"allow" twice/);
  assert.ok(read(adr({ protect: '[{"paths":["a"],"allow":["paths:","paths:"]},{"paths":["b"],"allow":[]}]' })).active);
});

test("protect is a JSON list of whole zones on one line", () => {
  for (const protect of ["", "null", "{}", '"[]"', "[src/auth]", '["src/auth"]', "[null]", "[[]]", "[{}]", '[{"paths":["a"]}]',
    '[{"paths":[],"allow":[]}]', '[{"paths":"a","allow":[]}]', '[{"paths":["a"],"allow":"WP-1"}]', '[{"paths":["a"],"allow":[1]}]',
    '[{"paths":[1],"allow":[]}]', '[{"paths":["a"],"allow":[]}] x', "[{", "# []",
    '\n  - paths: ["a"]\n    allow: []']) {
    unreadable(adr({ protect }), /protect|paths|allow/, protect);
  }
  assert.deepEqual(read(adr({ protect: `${JSON.stringify([ZONE])} # a note` })).zones, [ZONE]);
  const why = "see #12 and # this ] too";
  assert.equal(read(adr({ protect: JSON.stringify([{ ...ZONE, why }]) })).zones[0].why, why);
});

test("an entry that could protect nothing in silence is unreadable", () => {
  for (const path of ["src/*", "src/?", "app/[id]", "src/../a", "./a", "/src", "src/auth/", "src//a", "", "src/auth ",
    "src/a\u034futh", "src/\u2800", "src/\u00a0a", "a\nb"]) {
    assert.ok(zones({ ...ZONE, paths: ["ok", path] }).error, JSON.stringify(path));
  }
  assert.ok(zones({ ...ZONE, allow: ["WP-1\u200b2"] }).error);
  assert.ok(zones({ ...ZONE, allow: ["WP-12 "] }).error);
  const escaped = zones({ ...ZONE, paths: ["a\u001b[2K"] }).error;
  assert.match(escaped, /^[ -~]+$/);
  assert.match(escaped, /"a\\u\{1b\}\[2K" in paths/);
});

test("bytes that are not UTF-8 in the frontmatter are unreadable, in the body they are not", () => {
  const at = (text) => Buffer.from(text.replace("@", "\u00e9"), "latin1");
  assert.match(readCandidate(at(adr({ protect: '[{"paths":["src/@"],"allow":[]}]' }))).error, /UTF-8/);
  assert.ok(readCandidate(at(`${adr()}caf@\n`)).active);
});

test("a missing why is doctor's matter", () => {
  const { why, ...rest } = ZONE;
  assert.deepEqual(zones(rest), { status: "accepted", active: true, zones: [{ ...rest, why: null }] });
  assert.equal(zones({ ...ZONE, why: 3 }).active, true);
});

test("the reader and doctor's parser read one status", () => {
  for (const status of ["accepted", "accepted # note", "accepted\t# note", '"accepted"', '"accepted" x', "'accepted'", "'accepted' # x",
    "Accepted", "accepted#x", "null", "~", "", '"acc', "[accepted] # x", "superseded"]) {
    const text = adr({ status });
    assert.equal(read(text).status, String(parseFrontmatter(text).data.status ?? "").toLowerCase(), status);
  }
});

test("a # inside brackets is kept, and other values read as before", () => {
  const cases = {
    '[{"why": "see # 12"}]': '[{"why": "see # 12"}]',
    '{"why": "a # b"} # note': '{"why": "a # b"}',
    '["a\\" # ]"] # note': '["a\\" # ]"]',
    "[a, b] # note": "[a, b]",
    "[WIP] x": "[WIP] x",
    "[WIP] x # note": "[WIP] x",
    "[a, b]# x": "[a, b]# x",
    '["open # x': '["open',
    "[a} # x": "[a}",
    "[]": "[]",
  };
  for (const [raw, value] of Object.entries(cases)) {
    assert.equal(scalarOf(raw), value, raw);
    assert.equal(parseFrontmatter(`---\nkey: ${raw}\n---\n`).data.key, value, `parseFrontmatter: ${raw}`);
  }
});

test("tightening needs nothing", () => {
  const wide = { paths: ["src/a", "src/b"], allow: ["WP-1", "WP-2"], why: "x" };
  const other = { paths: ["src/c"], allow: [], why: "y" };
  const from = zones(wide, other);
  const tight = {
    "a path added": zones({ ...wide, paths: ["src/z", "src/b", "src/a"] }, other),
    "an allow entry removed": zones({ ...wide, allow: ["WP-2"] }, other),
    "why changed": zones({ ...wide, why: "z" }, other),
    "zones reordered": zones(other, wide),
    "a zone added": zones(wide, other, { paths: ["lib"], allow: [], why: "n" }),
  };
  for (const [what, to] of Object.entries(tight)) assert.equal(classifyChange(from, to), "tightening", what);
});

test("a path or a name given very many times is looked at once", () => {
  const zones = (path, name) => ({ active: true, zones: [{ paths: Array(200000).fill(path).concat("src"), allow: Array(200000).fill(name).concat("WP-1") }] }), from = performance.now();
  assert.equal(classifyChange(zones("a", "WP-2"), zones("a", "WP-2")), "tightening");
  assert.equal(classifyChange(zones("a", "WP-2"), zones("b", "WP-2")), "crossing");
  assert.equal(classifyChange(zones("a", "WP-2"), zones("a", "WP-3")), "crossing");
  const many = { active: true, zones: [{ paths: Array.from({ length: 100000 }, (_, i) => `a/${i}`), allow: [] }] };
  assert.equal(classifyChange(many, structuredClone(many)), "tightening");
  assert.ok(performance.now() - from < 5000);
});

test("a fence crossing", () => {
  const wide = { paths: ["src/a", "src/b"], allow: ["WP-1"], why: "x" };
  const from = zones(wide);
  const as = (status) => read(adr({ protect: JSON.stringify([wide]), status }));
  const crossing = {
    "proposed accepted": [as("proposed"), from],
    "a new accepted candidate": [null, from],
    "a path entry changed": [from, zones({ ...wide, paths: ["src/a", "src/B"] })],
    "a path entry removed": [from, zones({ ...wide, paths: ["src/a"] })],
    "a zone split": [from, zones({ ...wide, paths: ["src/a"] }, { ...wide, paths: ["src/b"] })],
    "an allow entry added": [from, zones({ ...wide, allow: ["WP-1", "WP-2"] })],
    "superseded": [from, as("superseded")],
    "deleted, moved out of adr/ or without protect": [from, null],
    "emptied": [from, zones()],
    "repaired": [{ error: "x" }, from],
    "unreadable and deleted": [{ error: "x" }, null],
    "unreadable in another way": [{ error: "x" }, { error: "y" }],
  };
  for (const [what, [a, b]] of Object.entries(crossing)) assert.equal(classifyChange(a, b), "crossing", what);
});

test("a file that becomes unreadable is refused whatever it was", () => {
  const to = read(adr({ type: "type: spec\n" }));
  for (const from of [zones(ZONE), read(adr({ status: "proposed" })), null]) assert.equal(classifyChange(from, to), "unreadable");
});

test("a candidate inactive on both sides needs nothing", () => {
  const draft = read(adr({ status: "proposed" }));
  assert.equal(classifyChange(draft, null), "none");
  assert.equal(classifyChange(null, draft), "none");
  assert.equal(classifyChange(draft, read(adr({ status: "rejected", protect: "[]" }))), "none");
});

test("a line separator inside the protect line does not hide the zone", () => {
  for (const c of ["\r", "\u2028", "\u2029"]) {
    unreadable(adr({ protect: JSON.stringify([{ ...ZONE, why: "a@b" }]).replace("@", c) }), /line separator/, JSON.stringify(c));
  }
});

test("on random files the reader never misses a protect doctor sees, and what it reads doctor reads", () => {
  const next = randomFrom(2);
  const pieces = ["---", "---", "--- ", "----", "type: adr", "type: adr", "status: accepted", "status: 'accepted' # x", "protect: []",
    `protect: ${JSON.stringify([ZONE])}`, "protect:", " protect: []", "text", "", "status:\u2028accepted", "status:\raccepted"];
  let readable = 0, missed = 0;
  for (let i = 0; i < 40000; i++) {
    const lines = next(8) ? ["---"] : [];
    for (let n = next(5); n > 0; n--) lines.push(pieces[next(pieces.length)]);
    // Half the files start from a whole candidate, or few would be readable.
    if (next(2)) lines.push("type: adr", pieces[8 + next(2)], pieces[next(pieces.length)], "---");
    const text = (next(8) ? "" : "\ufeff") + lines.join(next(4) ? "\n" : "\r\n");
    const { data } = parseFrontmatter(text), got = read(text);
    if ("protect" in data) assert.ok(got, JSON.stringify(text));
    if (!got) missed++;
    if (!got || got.error) continue;
    readable++;
    assert.equal(data.type, "adr");
    assert.equal(got.status, String(data.status ?? "").toLowerCase(), JSON.stringify(text));
    assert.deepEqual(got.zones, JSON.parse(data.protect), JSON.stringify(text));
  }
  assert.ok(readable > 1000 && missed > 1000, `${readable} readable, ${missed} without protect`);
});
