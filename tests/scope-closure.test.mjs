import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, sep } from "node:path";
import { lintClosure } from "./helpers/closure-lint.mjs";

const ROOT = fileURLToPath(new URL("../scripts/audit/", import.meta.url));
const closure = new Map(readdirSync(ROOT, { recursive: true, withFileTypes: true })
  .filter((e) => !e.isDirectory())
  .map((e) => join(e.parentPath ?? e.path, e.name))
  .map((path) => [path.slice(ROOT.length).split(sep).join("/"), readFileSync(path, "utf8")]));

test("the audit closure keeps its import and construct rules", () => {
  assert.ok(closure.has("fold.mjs") && closure.has("text.mjs"));
  assert.deepEqual(lintClosure(closure), []);
});

test("a closure module stays readable in one pass", () => {
  for (const [name, source] of closure) assert.ok(Buffer.byteLength(source) <= 24000, name);
});

test("the closure lint catches each seeded violation", () => {
  const seeds = {
    'import { x } from "../lib.mjs";': /outside the closure/,
    'import { x } from "./absent.mjs";': /outside the closure/,
    'import { x } from "#lib";': /specifier/,
    'import { x } from "./%61.mjs";': /specifier/,
    'import { x } from "fs";': /specifier/,
    'import { x } from "node:net";': /builtin net/,
    'import x from "./data.json";': /import attributes/,
    'import { x } from "./b.mjs" with { type: "json" };': /import attributes/,
    'import "./b.mjs";': /import in another form/,
    'import { x } from \'./b.mjs\';': /import in another form/,
    'const x = await import("./b.mjs");': /import in another form/,
    'const x = import/**/("./b.mjs");': /import in another form/,
    "const x = import.meta.url;": /import in another form/,
    'export { x } from "./b.mjs";': /export in another form/,
    'export * from "node:net";': /export in another form/,
    'const x = process.getBuiltinModule("net");': /getBuiltinModule/,
    'const x = require("net");': /require/,
    'const x = eval("1");': /eval/,
    'const x = new Function("1");': /Function/,
    'const x = [].at.constructor("1");': /constructor/,
    'const x = [].at["constructor"]("1");': /constructor/,
    "const x = globalThis;": /globalThis/,
    "const x = Reflect.ownKeys({});": /Reflect/,
    'const x = process.binding("fs");': /binding/,
    "const x = glob\\u0061lThis;": /u escape/,
  };
  const ok = 'import { y } from "./b.mjs";\nimport d from "./data.json" with { type: "json" };\nexport const z = "\\\\u{61}";\n';
  const files = (a) => new Map([["a.mjs", a], ["b.mjs", "export const y = 1;\n"], ["data.json", "{}"]]);
  assert.deepEqual(lintClosure(files(ok)), []);
  for (const [seed, expected] of Object.entries(seeds)) {
    assert.match(lintClosure(files(`${seed}\n`)).join("\n"), expected, seed);
  }
  const spawn = 'import { spawnSync } from "node:child_process";\n';
  assert.deepEqual(lintClosure(new Map([["a.mjs", spawn]])), []);
  assert.match(lintClosure(new Map([["a.mjs", spawn], ["b.mjs", spawn]])).join("\n"), /child_process in a\.mjs, b\.mjs/);
});
