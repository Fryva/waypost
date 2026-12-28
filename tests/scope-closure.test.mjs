import "./env.mjs";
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
  for (const [name, source] of closure) assert.ok(Buffer.byteLength(source) <= (name.startsWith("recipes/") ? 64000 : 24000), name);
});

// Code lines of a module long enough to be nobody's by chance.
const codeLines = (source) => source.split("\n").map((line) => line.trim())
  .filter((line) => line.length >= 40 && !line.startsWith("//") && !line.startsWith("import "));

// What of the closure `source` holds a second time: a top-level function under
// the same name, or a line as it stands.
function copied(source) {
  const lines = new Set(codeLines(source)), found = [];
  for (const [name, text] of closure) {
    for (const [, fn] of text.matchAll(/^export (?:function|const) (\w+)/gm)) {
      if (new RegExp(`^(?:export )?(?:function|const|let) ${fn}\\b`, "m").test(source)) found.push(`${name}: ${fn}`);
    }
    for (const line of codeLines(text)) if (lines.has(line)) found.push(`${name}: ${line}`);
  }
  return found;
}

test("no copy of the rule stands outside the closure", () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const outside = ["scripts", "bin"].flatMap((dir) => readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.[cm]?js$/.test(e.name)).map((e) => join(e.parentPath ?? e.path, e.name)))
    .filter((path) => !path.startsWith(ROOT));
  assert.ok(outside.length > 100);
  for (const path of outside) assert.deepEqual(copied(readFileSync(path, "utf8")), [], path);
  assert.ok(copied(`const x = 1;\n${closure.get("fold.mjs")}`).length > 5);
  assert.deepEqual(copied("const judge = () => [];"), ["rule.mjs: judge"]);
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
    'const x = [].at["\\x63onstructor"]("1");': /x escape/,
    'const x = createRequire("/");': /createRequire/,
    'register("./hook.mjs");': /register/,
    'new Worker("./b.mjs");': /Worker/,
    'vm.runInThisContext("1");': /vm/,
    "inspector.open();": /inspector/,
    'dlopen("x.node");': /dlopen/,
    "const x = global.y;": /global/,
    'execve("/bin/sh", []);': /execve/,
    'fetch("https://example.com");': /fetch/,
    'new WebSocket("wss://example.com");': /WebSocket/,
    'new EventSource("https://example.com");': /EventSource/,
    'setEngine("x");': /setEngine/,
    "const { env } = process;": /process in another form/,
    "const x = { ...process.env };": /process in another form/,
    'const x = process["env"];': /process in another form/,
    'const args = ["-c", "core.sshCommand=x"];': /git setting core\.sshCommand=x/,
    'const args = ["-ccore.pager=x"];': /git setting core\.pager=x/,
    'const args = ["-c", `${x}=1`];': /git setting/,
    'const args = ["-c", `gpg.ssh.program=${x}`];': /git setting gpg\.ssh\.program/,
    'const x = { GIT_CONFIG_COUNT: "1" };': /git variable GIT_CONFIG_COUNT/,
    "const x = { [`GIT_${y}`]: 1 };": /git variable GIT_/,
    'const args = ["\\x2dc", "core.pager=x"];': /x escape/,
    'const args = ["--config-env=core.pager=X"];': /config-env/,
  };
  const ok = 'import { y } from "./b.mjs";\nimport d from "./data.json" with { type: "json" };\nexport const z = "\\\\u{61}";\n';
  const honest = 'const a = process.env.HOME ?? process.versions.node;\nconst b = /[\\x20\\x21\\x23-\\x7E]/;\nconst c = ["-c",\n  "trailer.separators=:"];\n';
  const files = (a) => new Map([["a.mjs", a], ["b.mjs", "export const y = 1;\n"], ["data.json", "{}"]]);
  assert.deepEqual(lintClosure(files(ok)), []);
  assert.deepEqual(lintClosure(files(honest)), []);
  for (const [seed, expected] of Object.entries(seeds)) {
    assert.match(lintClosure(files(`${seed}\n`)).join("\n"), expected, seed);
  }
  // What the owner reads and runs as text, no module among it and none importing it.
  assert.deepEqual(lintClosure(new Map([["recipes/sign.sh", "printf '%b' \"$x\"\n"], ["recipes/vectors.txt", "list a 0\n"]])), []);
  for (const text of ["a\r\n", "caf\u00e9\n", "\ta\n", "a"]) assert.match(lintClosure(new Map([["recipes/a.txt", text]])).join("\n"), /not ASCII lines/);
  for (const name of ["recipes/a.mjs", "recipes/a.js", "recipes/a.json", "a.txt", "recipes/x/a.txt"]) assert.match(lintClosure(new Map([[name, "x\n"]])).join("\n"), /not a module/, name);
  const spawn = 'import { spawnSync } from "node:child_process";\n';
  const call = 'const r = spawnSync("git", args, {\n  cwd, stdio: ["pipe", "pipe", "pipe"],\n});\n';
  assert.deepEqual(lintClosure(new Map([["a.mjs", spawn + call]])), []);
  for (const other of [call.replace('"git"', '"sh"'), call.replace('"pipe", "pipe"]', '"pipe", "inherit"]'), call.replace("  cwd, stdio: [\"pipe\", \"pipe\", \"pipe\"],\n", ""),
    `${call}const run = spawnSync;\n`]) {
    assert.match(lintClosure(new Map([["a.mjs", spawn + other]])).join("\n"), /not git with piped stdio/, other);
  }
  assert.match(lintClosure(new Map([["a.mjs", 'import { execSync } from "node:child_process";\n']])).join("\n"), /beyond spawnSync/);
  const table = 'import t from "./t.json" with { type: "json" };\nexport const a = 1;\n';
  assert.match(lintClosure(new Map([["a.mjs", spawn + call.replace("cwd,", "cwd, shell: true,")]])).join("\n"), /forbidden shell/);
  for (const root of ["history.mjs", "git.mjs", "signatures.mjs"]) assert.match(lintClosure(new Map([[root, table], ["t.json", "{}"]])).join("\n"), /reaches t\.json/);
  assert.match(lintClosure(new Map([["rule.mjs", 'import { a } from "./a.mjs";\n'], ["a.mjs", table], ["t.json", "{}"]])).join("\n"), /rule\.mjs: reaches t\.json/);
  assert.deepEqual(lintClosure(new Map([["a.mjs", spawn]])), []);
  assert.match(lintClosure(new Map([["a.mjs", spawn], ["b.mjs", spawn]])).join("\n"), /child_process in a\.mjs, b\.mjs/);
});
