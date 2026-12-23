import "./env.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readScope, whyProblem } from "../scripts/story-scope.mjs";

const story = (...lines) => Buffer.from(["---", "type: story", ...lines, "status: planned", "---", "# A story", ""].join("\n"));
const flow = (scope) => story(`scope: ${typeof scope === "string" ? scope : JSON.stringify(scope)}`);
const GOOD = { touches: ["src/billing", "tests/billing"], why: "invoice export only" };

test("a scope is read from one line, whatever the line endings and the comment after it", () => {
  assert.deepEqual(readScope(flow(GOOD)), GOOD);
  assert.deepEqual(readScope(flow(`${JSON.stringify(GOOD)}   # agreed`)), GOOD);
  assert.deepEqual(readScope(Buffer.from(flow(GOOD).toString().replaceAll("\n", "\r\n"))), GOOD);
  assert.deepEqual(readScope(Buffer.concat([Buffer.from("\ufeff"), flow(GOOD)])), GOOD);
  assert.deepEqual(readScope(flow({ touches: ["src/решение # 1"], why: "a # in a string" })), { touches: ["src/решение # 1"], why: "a # in a string" });
});

test("a story without a scope declares none", () => {
  for (const bytes of [story(), story("scope:"), story("scope:   # none yet"), story("scope: null"), story("scope: ~ # later"),
    Buffer.from("no frontmatter\nscope: {\"touches\": [\"a\"]}\n"),
    Buffer.concat([story(), Buffer.from('scope: {"touches": []}\n')])]) {
    assert.equal(readScope(bytes), null, String(bytes));
  }
});

test("a scope that cannot be read says why, and is never taken for none", () => {
  for (const [bytes, error] of [
    [story("scope:", '  touches: ["src/a"]', "  why: x"), /block form/],
    [story("scope: # agreed", "  why: x"), /block form/],
    [Buffer.from(story("scope:", "  touches:", "    - src/a").toString().replaceAll("\n", "\r\n")), /block form/],
    [flow('{touches: ["src/a"], why: "x"}'), /not a JSON object on one line/],
    [flow('{"touches": ["src/a"], "why": "x"'), /not a JSON object on one line/],
    [flow('{"touches": ["src/a"], "why": "x"} and more'), /not a JSON object on one line/],
    [story("scope: {", '  "touches": ["src/a"], "why": "x"}'), /not a JSON object on one line/],
    [flow('{"touches": ["src/a"], "touches": ["src"], "why": "x"}'), /the key "touches" twice/],
    [story(`scope: ${JSON.stringify(GOOD)}`, `scope: ${JSON.stringify(GOOD)}`), /the key scope twice/],
    [story("scope:", `scope: ${JSON.stringify(GOOD)}`), /the key scope twice/],
    [flow({ why: "x" }), /touches is not a non-empty list/],
    [flow({ touches: [], why: "x" }), /touches is not a non-empty list/],
    [flow({ touches: "src/a", why: "x" }), /touches is not a non-empty list/],
    [flow({ touches: [1], why: "x" }), /an entry in touches: not a string/],
    [flow({ touches: ["src/a", "/src"], why: "x" }), /"\/src" in touches: an empty segment/],
    [flow({ touches: ["src/../b"], why: "x" }), /a \. or \.\. segment/],
    [flow({ touches: ["src/*.mjs"], why: "x" }), /a glob character/],
    [flow({ touches: ["src/a\u202e"], why: "x" }), /"src\/a\\u\{202e\}" in touches: a character outside/],
    [Buffer.from(`---\nscope: ${JSON.stringify(GOOD)}\n`), /no closing ---/],
    [Buffer.concat([Buffer.from("---\ntitle: "), Buffer.from([0xff]), Buffer.from(`\nscope: ${JSON.stringify(GOOD)}\n---\n`)]), /not valid UTF-8/],
  ]) {
    const read = readScope(bytes);
    assert.match(read?.error ?? "read", error, String(bytes));
    assert.equal(read.foreign, undefined, String(bytes));
  }
});

test("a field the project keeps for itself is told apart from a broken scope", () => {
  for (const bytes of [flow("backend only"), flow("backend, why: speed"), flow('"touches: the API"'), flow('["src/a"]'), flow("{}"), flow({ team: "a" }),
    story("scope:", "  - backend"), story("scope:", "- backend"), story("scope: |", "  why: all of it")]) {
    assert.equal(readScope(bytes)?.foreign, true, String(bytes));
  }
});

test("a why is there, is short and shows every character it holds", () => {
  for (const why of ["x", "x".repeat(160), "\u{1f600}".repeat(160), "выгрузка счетов"]) assert.equal(whyProblem(why), null, why);
  for (const why of [undefined, null, 1, "", "  "]) assert.equal(whyProblem(why), "no why");
  assert.match(whyProblem("x".repeat(161)), /161 characters, over 160/);
  // A control character, a line end, bidi, a tag, a variation selector, a zero-width space.
  for (const [c, printed] of [["\u0007", "\\u{7}"], ["\n", "\\u{a}"], ["\u202e", "\\u{202e}"], ["\u{e0041}", "\\u{e0041}"], ["\ufe0f", "\\u{fe0f}"], ["\u200b", "\\u{200b}"]]) {
    assert.ok(whyProblem(`a${c}b`)?.startsWith(`${printed} in why`), printed);
  }
});
