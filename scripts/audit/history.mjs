// waypost audit closure — history.mjs
// The history rule.mjs reads, from git plumbing alone (scope ADR, §3): no
// porcelain, so no user setting changes an answer. Paths are git's bytes, one
// character per byte. Output that is not what was asked for throws.
import { isUtf8 } from "node:buffer";
import { readTrailers } from "./trailers.mjs";

const DIFF = ["diff-tree", "-r", "-z", "--no-renames", "--ignore-submodules=none", "--name-only", "--root", "--always", "--format=%x00%H", "--stdin"];
// Windows takes 32 767 characters in a command line, macOS and Linux far more.
const COMMAND_LINE = process.platform === "win32" ? 24000 : 100000;

// Git stops reading a directory at the first entry that sorts after an exact
// pathspec, so in one whose entries are out of order it would miss a change.
// Without regard to case it reads them all; what it adds is dropped by bytes.
const PATHSPEC = ":(literal,icase)";
// Output asked for in one go, in bytes.
const READ_BATCH = 64 * 1024 * 1024;

const lines = (ids) => ids.map((id) => `${id}\n`).join("");

// One record per commit: NUL id NUL, then nothing, or LF and NUL-ended paths. A
// path may itself begin with LF, so one is taken off.
function parseDiff(bytes, ids) {
  const tokens = bytes.toString("latin1").split("\0"), changed = new Map(), expected = new Set(ids);
  let i = 0;
  if (tokens.at(-1) !== "") throw new Error("git diff-tree gave a record cut short");
  while (i < tokens.length - 1) {
    const id = tokens[i + 1];
    if (tokens[i] !== "" || !expected.has(id) || changed.has(id)) throw new Error("git diff-tree gave an unexpected record");
    i += 2;
    const paths = [];
    if (tokens[i]?.startsWith("\n")) {
      paths.push(tokens[i++].slice(1));
      while (i < tokens.length && tokens[i] !== "") paths.push(tokens[i++]);
    }
    changed.set(id, paths);
  }
  if (changed.size !== expected.size) throw new Error("git diff-tree left a commit out");
  return changed;
}

function parseObjects(bytes, ids) {
  const objects = new Map();
  let at = 0;
  for (const id of ids) {
    const end = bytes.indexOf(10, at);
    const [name, , size] = bytes.toString("latin1", at, end).split(" ");
    if (end === -1 || name !== id || !/^[0-9]+$/.test(size)) throw new Error(`git has no object ${id}`);
    const from = end + 1, to = from + Number(size);
    if (bytes[to] !== 10) throw new Error(`git gave ${id} cut short`);
    objects.set(id, bytes.subarray(from, to));
    at = to + 1;
  }
  return objects;
}

// Whether a tree object is one git would write: each name once, none holding a
// slash, in git's order (a directory sorts as if its name ended with one).
function isWellFormed(bytes, idBytes) {
  const names = new Set();
  let last = null;
  for (let at = 0; at < bytes.length;) {
    const space = bytes.indexOf(32, at), end = bytes.indexOf(0, space);
    if (space === -1 || end === -1 || end + 1 + idBytes > bytes.length) return false;
    const mode = bytes.toString("latin1", at, space), name = bytes.toString("latin1", space + 1, end);
    const key = /^0?40000$/.test(mode) ? `${name}/` : name;
    if (name === "" || name.includes("/") || names.has(name) || (last !== null && key <= last)) return false;
    names.add(name);
    last = key;
    at = end + 1 + idBytes;
  }
  return true;
}

// The longest leading part of a path that a pathspec carries byte for byte on
// every platform; "" when it has none. Not carried: what is not valid UTF-8, a
// backslash, a first segment that Windows may read as a drive, and the segments
// git normalises.
export function carriedPrefix(path) {
  const segments = path.split("/"), carried = [];
  for (const [i, segment] of segments.entries()) {
    if (segment === "" || segment === "." || segment === ".." || segment.includes("\\")
      || (i === 0 && segment.includes(":")) || !isUtf8(Buffer.from(segment, "latin1"))) break;
    carried.push(segment);
  }
  return carried.join("/");
}

function batches(specs) {
  const out = [];
  let size = Infinity;
  for (const spec of specs) {
    const length = PATHSPEC.length + spec.length + 3;
    if (size + length > COMMAND_LINE) { out.push([]); size = 0; }
    out.at(-1).push(PATHSPEC + Buffer.from(spec, "latin1").toString("utf8"));
    size += length;
  }
  return out;
}

// `git` comes from openRepository().
export function gitHistory(git) {
  // Map of id -> take(bytes). It reads by batches and keeps no bytes itself, so
  // large files that landed one pull request at a time do not add up.
  function read(ids, take) {
    const asked = [...new Set(ids)], taken = new Map();
    if (!asked.length) return taken;
    const sizes = git(["cat-file", "--batch-check"], { input: lines(asked) }).toString("latin1").split("\n");
    let batch = [], total = 0;
    const flush = () => {
      if (batch.length) for (const [id, bytes] of parseObjects(git(["cat-file", "--batch"], { input: lines(batch) }), batch)) taken.set(id, take(bytes));
      batch = [];
      total = 0;
    };
    for (const [i, id] of asked.entries()) {
      const [name, , size] = sizes[i].split(" ");
      if (name !== id || !/^[0-9]+$/.test(size)) throw new Error(`git has no object ${id}`);
      if (total + Number(size) > READ_BATCH) flush();
      batch.push(id);
      total += Number(size);
    }
    flush();
    return taken;
  }

  // The parents a commit itself names, and the bytes after the first blank line.
  function readCommit(bytes) {
    const blank = bytes.indexOf("\n\n"), header = bytes.toString("latin1", 0, blank === -1 ? bytes.length : blank + 1);
    const [, parents] = /^tree [0-9a-f]+\n((?:parent [0-9a-f]+\n)*)/.exec(header) ?? [null, ""];
    return { parents: parents.split("\n").filter(Boolean).map((line) => line.slice(7)), message: blank === -1 ? Buffer.alloc(0) : bytes.subarray(blank + 2) };
  }

  const isShallow = () => git(["rev-parse", "--is-shallow-repository"]).toString("latin1").trim() !== "false";
  const cutShort = () => new Error("this clone holds only a part of the history; run: git fetch --unshallow");

  // Git's own commands read a malformed tree each in its own way, so one hides a
  // change that another shows. Refused in the range that brings it, none lands.
  function requireWellFormedTrees(b, h, commits) {
    const objects = git(["rev-list", "--objects", "--no-object-names", "--filter=blob:none", "--end-of-options", h, `^${b}`]);
    const trees = objects.toString("latin1").split("\n").filter((id) => id && !commits.has(id));
    for (const [id, good] of read(trees, (bytes) => isWellFormed(bytes, h.length / 2))) {
      if (!good) throw new Error(`the tree ${id} is malformed: a name twice, out of order or holding a slash`);
    }
  }

  return {
    range(b, h) {
      const listed = git(["rev-list", "--parents", "--end-of-options", h, `^${b}`]).toString("latin1").split("\n").filter(Boolean)
        .map((line) => line.split(" "));
      if (!listed.length) return [];
      const ids = listed.map(([id]) => id);
      const commits = read(ids, readCommit);
      for (const [id, ...parents] of listed) if (commits.get(id).parents.join() !== parents.join()) throw cutShort();
      requireWellFormedTrees(b, h, commits);
      const changed = parseDiff(git(DIFF, { input: lines(listed.map(([id, first]) => (first ? `${id} ${first}` : id))) }), ids);
      const trailers = readTrailers(ids.map((id) => commits.get(id).message));
      return listed.map(([id, ...parents], i) => ({ id, parents, changed: changed.get(id), trailers: trailers[i] }));
    },

    tree(id) {
      const tree = new Map();
      for (const record of git(["ls-tree", "-r", "-z", "--full-tree", id]).toString("latin1").split("\0")) {
        if (!record) continue;
        const tab = record.indexOf("\t"), path = record.slice(tab + 1);
        const [mode, , object] = record.slice(0, tab).split(" ");
        if (tree.has(path)) throw new Error(`the tree of ${id} holds one path twice`);
        tree.set(path, `${mode} ${object}`);
      }
      return tree;
    },

    blobs: read,

    // A tag's id is not a commit's, though git would follow it.
    isAncestor(x, b) {
      const [, type] = git(["cat-file", "--batch-check"], { input: lines([x]) }).toString("latin1").trim().split(" ");
      return type === "commit" && git(["merge-base", "--is-ancestor", x, b], { no: 1 }) !== null;
    },

    changedSince(x, b, paths) {
      const moved = new Set();
      if (!paths.length || x === b) return moved;
      if (isShallow()) throw cutShort();
      const ids = git(["rev-list", "--ancestry-path", "--end-of-options", b, `^${x}`]).toString("latin1").split("\n").filter(Boolean);
      if (!ids.length) throw new Error(`${x} is not in the history of ${b}`);
      const asked = new Set(paths), specs = new Set(paths.map(carriedPrefix));
      const input = lines(ids.map((id) => `${id} ${x}`));
      // A path no pathspec carries at all takes the whole diff, which holds the rest.
      for (const batch of specs.has("") ? [[]] : batches(specs)) {
        for (const changed of parseDiff(git([...DIFF, "--", ...batch], { input }), ids).values()) {
          for (const path of changed) if (asked.has(path)) moved.add(path);
        }
      }
      return moved;
    },
  };
}
