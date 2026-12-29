// A real repository whose objects are written here, byte for byte: git's own
// commands would refuse, normalise or recompose the paths these tests need, and
// a commit's id must be known before the next one names it.
import { execFile, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { ambientEnv } from "../env.mjs";

const WAYPOST = fileURLToPath(new URL("../../bin/waypost.mjs", import.meta.url));
const latin1 = (text) => Buffer.from(text, "latin1");

export function scopeRepo(t, format = "sha1") {
  const dir = mkdtempSync(join(tmpdir(), "waypost-scope-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: dir, encoding: "utf8", env: ambientEnv() });
    if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  git("init", "-q", "-b", "main", `--object-format=${format}`);

  function write(type, body) {
    const bytes = Buffer.concat([latin1(`${type} ${body.length}\0`), body]);
    const id = createHash(format).update(bytes).digest("hex");
    const folder = join(dir, ".git", "objects", id.slice(0, 2)), file = join(folder, id.slice(2));
    if (!existsSync(file)) { mkdirSync(folder, { recursive: true }); writeFileSync(file, deflateSync(bytes, { level: 1 })); }
    return id;
  }

  // files: Map of path (one character per byte) -> { mode, content } or, for a
  // gitlink, { mode: "160000", id }.
  function tree(files) {
    const entries = new Map(), folders = new Map();
    for (const [path, file] of files) {
      const slash = path.indexOf("/");
      if (slash === -1) entries.set(path, { mode: file.mode, id: file.id ?? write("blob", Buffer.from(file.content)) });
      else {
        const name = path.slice(0, slash);
        if (!folders.has(name)) folders.set(name, new Map());
        folders.get(name).set(path.slice(slash + 1), file);
      }
    }
    for (const [name, inside] of folders) entries.set(name, { mode: "40000", id: tree(inside) });
    const key = ([name, { mode }]) => latin1(mode === "40000" ? `${name}/` : name);
    const sorted = [...entries].sort((a, b) => Buffer.compare(key(a), key(b)));
    return write("tree", Buffer.concat(sorted.flatMap(([name, { mode, id }]) => [latin1(`${mode} ${name}\0`), Buffer.from(id, "hex")])));
  }

  let clock = 1700000000;
  function commit(parents, files, message) {
    const who = `A <a@example.com> ${clock++} +0000`;
    const head = [`tree ${tree(files)}`, ...parents.map((p) => `parent ${p}`), `author ${who}`, `committer ${who}`, "", ""].join("\n");
    return write("commit", Buffer.concat([latin1(head), Buffer.from(message)]));
  }

  // A copy of commits of an in-memory history, oldest first -> Map of old id -> new.
  function copy(memory, order) {
    const ids = new Map();
    for (const old of order) {
      const { parents, files, trailers } = memory.raw(old);
      const said = trailers.map(([key, value]) => `${key}: ${ids.get(value) ?? value}\n`).join("");
      ids.set(old, commit(parents.map((p) => ids.get(p)), files, `a change\n\n${said}`));
    }
    return ids;
  }
  return { dir, git, write, tree, commit, copy };
}

export const file = (content, mode = "100644") => ({ mode, content });

// What the tests of the history write: a path as its bytes, an ADR, a tree, a
// verdict in short and an owner's message.
export const bytesOf = (text) => Buffer.from(text).toString("latin1");
export const adr = (paths, allow = [], status = "accepted") =>
  `---\ntype: adr\nstatus: ${status}\nprotect: ${JSON.stringify([{ paths, allow, why: "settled" }])}\n---\n`;
export const files = (entries) => new Map(Object.entries(entries).map(([path, value]) => [path, typeof value === "string" ? file(value) : value]));
export const kinds = (refusals) => refusals.map((r) => `${r.kind} ${r.path}`).sort();
export const owner = (kind, base, id = "12345") => `sign\n\nWaypost-Scope-${kind}: yes\nWaypost-Scope-Base: ${base}\nWaypost-Scope-Repository: ${id}\n`;

// Settings and attributes that would change what porcelain prints, or hide it.
export function hostile({ dir, git }) {
  const settings = {
    "log.showSignature": "true", "core.quotePath": "true", "diff.renames": "copies", "diff.ignoreSubmodules": "all", "diff.relative": "true",
    "diff.noprefix": "true", "diff.external": "false", "diff.submodule": "log", "color.ui": "always", "core.precomposeunicode": "true",
    "trailer.separators": "=", "trailer.ok.key": "Waypost-Scope-Approval", "format.pretty": "oneline", "log.follow": "true",
    "diff.suppressBlankEmpty": "true", "diff.mnemonicPrefix": "true", "diff.orderFile": "/absent", "diff.context": "0", "diff.algorithm": "patience",
    "diff.wsErrorHighlight": "all", "diff.bad.textconv": "false", "diff.bad.command": "false", "diff.bad.binary": "true",
  };
  for (const [key, value] of Object.entries(settings)) git("config", key, value);
  mkdirSync(join(dir, ".git", "info"), { recursive: true });
  for (const at of [".gitattributes", ".git/info/attributes"]) writeFileSync(join(dir, at), "* -diff\n* diff=bad binary eol=crlf\n");
}

// `waypost <args>` in a project -> { status, stdout, stderr }.
export function command(dir, args, env = {}) {
  return new Promise((done) => {
    const all = { ...ambientEnv(), CI: undefined, WAYPOST_PROJECT_DIR: dir, WAYPOST_NO_BEAT: "1", WAYPOST_SESSION_ID: "scope-test", ...env };
    execFile(process.execPath, [WAYPOST, ...args], { cwd: dir, env: all, encoding: "utf8", timeout: 60000 },
      (error, stdout, stderr) => done({ status: error ? error.code : 0, stdout, stderr }));
  });
}
