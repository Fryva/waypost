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
  "eval", "Function", "constructor", "globalThis", "global", "Reflect", "binding", "dlopen",
  "execve", "shell", "fetch", "WebSocket", "EventSource", "setEngine",
];
// All a module may ask of `process`: the environment one variable at a time.
const PROCESS = /\bprocess\b(?!\.(?:env[[.]|(?:platform|versions|argv|exitCode|stdout|stderr)\b))/;
// Every `-c` a git call may carry.
const SETTINGS = new Set([
  "core.precomposeunicode=false", "core.commitGraph=false", "advice.graftFileDeprecated=false", "diff.suppressBlankEmpty=false",
  "trailer.separators=:",
  "gpg.format=ssh", "gpg.openpgp.program=${absent}", "gpg.x509.program=${absent}", "gpg.ssh.allowedSignersFile=${signers}",
  "gpg.ssh.program=ssh-keygen", "gpg.minTrustLevel=undefined", "gpg.ssh.revocationFile=${absent}",
]);
// Every variable of git's own the closure may name.
const VARIABLES = new Set([
  "GIT_CONFIG_NOSYSTEM", "GIT_CONFIG_GLOBAL", "GIT_CEILING_DIRECTORIES", "GIT_NO_REPLACE_OBJECTS", "GIT_GRAFT_FILE", "GIT_NO_LAZY_FETCH",
]);
// An escape that spells a letter, a digit, an underscore or a hyphen hides a word.
const HIDDEN = /(?<!\\)(?:\\\\)*\\x(?:3[0-9]|4[1-9a-f]|5[0-9af]|6[1-9a-f]|7[0-9a]|2d)/i;
const SPAWN = /\bspawnSync\("git", \w+, \{[^;]*?\bstdio: \["pipe", "pipe", "pipe"\][^;]*?\}\);/g;

// The modules a module reaches by its imports, itself included.
function reachable(files, from, seen = new Set()) {
  if (seen.has(from) || !files.has(from)) return seen;
  seen.add(from);
  for (const [, specifier] of files.get(from).matchAll(IMPORT)) {
    if (!specifier.startsWith("node:")) reachable(files, posix.join(posix.dirname(from), specifier), seen);
  }
  return seen;
}

// files: Map of path inside the closure -> source. Returns one line per finding.
export function lintClosure(files) {
  const findings = [], spawners = [];
  for (const [name, source] of files) {
    const add = (what) => findings.push(`${name}: ${what}`);
    if (name.endsWith(".json") && !name.startsWith("recipes/")) continue;
    if (/^recipes\/[a-z.-]+\.(?:sh|ps1|txt)$/.test(name)) {
      if (!/^[\n\x20-\x7e]*\n$/.test(source)) add("a recipe that is not ASCII lines");
      continue;
    }
    if (!name.endsWith(".mjs") || name.includes("recipes/")) { add("not a module"); continue; }
    const rest = source.replace(IMPORT, (statement, specifier, json) => {
      if (specifier.startsWith("node:")) {
        const builtin = specifier.slice(5);
        if (!BUILTINS.has(builtin)) add(`builtin ${builtin}`);
        if (builtin === "child_process") {
          spawners.push(name);
          if (statement !== 'import { spawnSync } from "node:child_process";') add("child_process beyond spawnSync");
        }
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
    for (const word of FORBIDDEN) if (new RegExp(`(?<!git )\\b${word}\\b`).test(rest)) add(`forbidden ${word}`);
    if (/(?<!\\)(?:\\\\)*\\u/.test(source)) add("a \\u escape");
    if (HIDDEN.test(source)) add("a \\x escape");
    if (PROCESS.test(rest)) add("process in another form");
    if (/\bspawnSync\b/.test(rest.replace(SPAWN, ""))) add("a spawn that is not git with piped stdio");
    if (/config-env/.test(rest)) add("a git setting by --config-env");
    for (const [name] of rest.matchAll(/\bGIT_[A-Z_]*/g)) if (!VARIABLES.has(name)) add(`git variable ${name}`);
    for (const [, setting] of rest.matchAll(/["'`]-c(?:["'`],\s*["'`])?([^"'`]*)/g)) {
      if (!SETTINGS.has(setting)) add(`git setting ${setting}`);
    }
  }
  // The CLI runs on a Node that reads import attributes as a syntax error.
  for (const root of ["rule.mjs", "frontmatter.mjs", "history.mjs", "git.mjs", "signatures.mjs"]) {
    for (const name of reachable(files, root)) if (name.endsWith(".json")) findings.push(`${root}: reaches ${name}`);
  }
  if (spawners.length > 1) findings.push(`child_process in ${spawners.join(", ")}`);
  return findings;
}
