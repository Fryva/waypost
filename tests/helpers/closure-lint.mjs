// The audit closure's import and construct rules (scope ADR, §3, "the audit
// closure"), as a scan of source text. It reads comments and strings too, so it
// refuses more than the rule asks and needs no parser: a module that wants one
// of these words in a comment says it another way.
import { posix } from "node:path";

const BUILTINS = new Set(["fs", "path", "crypto", "os", "url", "buffer", "child_process"]);
const IMPORT = /^import [^"'`;()/\\]+ from "([^"\n]+)"( with \{ type: "json" \})?;$/gm;
const EXPORT = /\bexport\b(?! (?:async )?(?:function|const) )/;
const RELATIVE = /^\.{1,2}\/[A-Za-z0-9._@+/-]+\.(mjs|json)$/;
const FORBIDDEN = [
  "require", "createRequire", "getBuiltinModule", "register", "Worker", "vm", "inspector",
  "eval", "Function", "constructor", "globalThis", "Reflect", "binding", "dlopen",
];

// files: Map of path inside the closure -> source. Returns one line per finding.
export function lintClosure(files) {
  const findings = [], spawners = [];
  for (const [name, source] of files) {
    const add = (what) => findings.push(`${name}: ${what}`);
    if (name.endsWith(".json")) continue;
    if (!name.endsWith(".mjs")) { add("not a module"); continue; }
    const rest = source.replace(IMPORT, (_, specifier, json) => {
      if (specifier.startsWith("node:")) {
        const builtin = specifier.slice(5);
        if (!BUILTINS.has(builtin)) add(`builtin ${builtin}`);
        if (builtin === "child_process") spawners.push(name);
      } else if (!RELATIVE.test(specifier)) add(`specifier ${specifier}`);
      else {
        const target = posix.join(posix.dirname(name), specifier);
        if (!files.has(target)) add(`import outside the closure ${specifier}`);
        if (specifier.endsWith(".json") !== Boolean(json)) add(`import attributes ${specifier}`);
      }
      return "";
    });
    if (/\bimport\b/.test(rest)) add("import in another form");
    if (EXPORT.test(rest)) add("export in another form");
    for (const word of FORBIDDEN) if (new RegExp(`\\b${word}\\b`).test(rest)) add(`forbidden ${word}`);
    if (/(?<!\\)(?:\\\\)*\\u/.test(source)) add("a \\u escape");
  }
  if (spawners.length > 1) findings.push(`child_process in ${spawners.join(", ")}`);
  return findings;
}
