// waypost audit closure — history.mjs
// The history rule.mjs reads, from git plumbing alone (scope ADR, §3): no
// porcelain, so no user setting changes an answer. Paths are git's bytes, one
// character per byte. Output that is not what was asked for throws.
import { isUtf8 } from "node:buffer";
import { readTrailers } from "./trailers.mjs";

const DIFF = ["diff-tree", "-r", "-z", "--no-renames", "--ignore-submodules=none", "--name-only", "--root", "--always", "--format=%x00%H", "--stdin"];
// Windows takes 32 767 characters in a command line, macOS and Linux far more.
const COMMAND_LINE = process.platform === "win32" ? 24000 : 100000;

const lines = (ids) => ids.map((id) => `${id}\n`).join("");

// One record per commit: NUL id NUL, then nothing, or LF and NUL-ended paths. A
// path may itself begin with LF, so one is taken off.
function parseDiff(bytes, ids) {
  const tokens = bytes.toString("latin1").split("\0"), changed = new Map(), expected = new Set(ids);
  let i = 0;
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
    const [name, type, size] = bytes.toString("latin1", at, end).split(" ");
    if (end === -1 || name !== id || !/^[0-9]+$/.test(size)) throw new Error(`git has no object ${id}`);
    const from = end + 1, to = from + Number(size);
    if (bytes[to] !== 10) throw new Error(`git gave ${id} cut short`);
    objects.set(id, { type, bytes: bytes.subarray(from, to) });
    at = to + 1;
  }
  return objects;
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
    if (size + spec.length + 3 > COMMAND_LINE) { out.push([]); size = 0; }
    out.at(-1).push(Buffer.from(spec, "latin1").toString("utf8"));
    size += spec.length + 3;
  }
  return out;
}

// `git` comes from openRepository().
export function gitHistory(git) {
  const cache = new Map();

  function read(ids) {
    const missing = [...new Set(ids)].filter((id) => !cache.has(id));
    if (missing.length) {
      for (const [id, object] of parseObjects(git(["cat-file", "--batch"], { input: lines(missing) }), missing)) cache.set(id, object);
    }
    return ids.map((id) => cache.get(id));
  }

  // The bytes after the first blank line.
  function messageOf({ bytes }) {
    const blank = bytes.indexOf("\n\n");
    return blank === -1 ? Buffer.alloc(0) : bytes.subarray(blank + 2);
  }

  return {
    range(b, h) {
      const listed = git(["rev-list", "--parents", "--end-of-options", h, `^${b}`]).toString("latin1").split("\n").filter(Boolean)
        .map((line) => line.split(" "));
      if (!listed.length) return [];
      const ids = listed.map(([id]) => id);
      const changed = parseDiff(git(DIFF, { input: lines(listed.map(([id, first]) => (first ? `${id} ${first}` : id))) }), ids);
      const trailers = readTrailers(read(ids).map(messageOf));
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

    blobs: (ids) => new Map(read(ids).map(({ bytes }, i) => [ids[i], bytes])),

    // A tag's id is not a commit's, though git would follow it.
    isAncestor(x, b) {
      const [, type] = git(["cat-file", "--batch-check"], { input: lines([x]) }).toString("latin1").trim().split(" ");
      return type === "commit" && git(["merge-base", "--is-ancestor", x, b], { no: 1 }) !== null;
    },

    changedSince(x, b, paths) {
      const moved = new Set();
      if (!paths.length || x === b) return moved;
      const ids = git(["rev-list", "--ancestry-path", "--end-of-options", b, `^${x}`]).toString("latin1").split("\n").filter(Boolean);
      if (!ids.length) return moved;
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
