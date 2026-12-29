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
// Git reads no tree with more folders in a row either (core.maxTreeDepth).
const DEEPEST = 2048;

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

// The hunks of each file in a patch over the trees of diffs(): Map of its number
// -> bytes. Git ends a line at LF alone, and only a file's own header begins with "d".
function parsePatch(bytes) {
  const found = new Map(), start = "diff --git a/";
  for (let at = 0; at < bytes.length;) {
    const next = bytes.indexOf(`\n${start}`, at), end = next === -1 ? bytes.length : next + 1;
    const [, number] = /^diff --git a\/([0-9]+) b\/\1\n/.exec(bytes.toString("latin1", at, at + 80)) ?? [];
    if (!number) throw new Error("git diff-tree gave an unexpected patch");
    const hunks = bytes.indexOf("\n@@ ", at);
    if (hunks !== -1 && hunks < end) found.set(Number(number), bytes.subarray(hunks + 1, end));
    at = end;
  }
  return found;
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

// A tree object's entries, { kind, id }, or null when git would not write it: each
// name stands once, none holds a slash, and they are in git's order (a directory
// sorts as if its name ended with a slash).
function entriesOf(bytes, idBytes) {
  const names = new Set(), entries = [];
  let last = null;
  for (let at = 0; at < bytes.length;) {
    const space = bytes.indexOf(32, at), end = bytes.indexOf(0, space), next = end + 1 + idBytes;
    if (space === -1 || end === -1 || next > bytes.length) return null;
    const mode = bytes.toString("latin1", at, space), name = bytes.toString("latin1", space + 1, end);
    if (!/^[0-7]{5,7}$/.test(mode)) return null;
    // Git reads the type from these bits, however old tools spelled the mode.
    const type = parseInt(mode, 8) & 0o170000, kind = type === 0o40000 ? "tree" : type === 0o160000 ? "commit" : "blob";
    const key = kind === "tree" ? `${name}/` : name;
    if (name === "" || name.includes("/") || names.has(name) || (last !== null && key <= last)) return null;
    names.add(name);
    last = key;
    entries.push({ kind, id: bytes.toString("hex", end + 1, next) });
    at = next;
  }
  return entries;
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
  // For each id its type and size, null for an object git does not have.
  function describe(ids) {
    const answers = ids.length ? git(["cat-file", "--batch-check"], { input: lines(ids) }).toString("latin1").split("\n") : [];
    return ids.map((id, i) => {
      const [name, type, size] = answers[i].split(" ");
      if (name !== id || !(type === "missing" || /^[0-9]+$/.test(size))) throw new Error(`git gave no answer for ${id}`);
      return type === "missing" ? null : { type, size: Number(size) };
    });
  }

  // Map of id -> take(bytes, type). It reads by batches and keeps no bytes itself,
  // so large files that landed one pull request at a time do not add up.
  function read(ids, take) {
    const asked = [...new Set(ids)], taken = new Map(), found = describe(asked);
    const types = new Map();
    let batch = [], total = 0;
    const flush = () => {
      if (batch.length) for (const [id, bytes] of parseObjects(git(["cat-file", "--batch"], { input: lines(batch) }), batch)) taken.set(id, take(bytes, types.get(id)));
      batch = [];
      total = 0;
    };
    for (const [i, id] of asked.entries()) {
      if (!found[i]) throw new Error(`git has no object ${id}; a partial clone fetches it with: git cat-file -p ${id}`);
      const { type, size } = found[i];
      if (total + size > READ_BATCH) flush();
      types.set(id, type);
      batch.push(id);
      total += size;
    }
    flush();
    return taken;
  }

  // A commit's tree and the bytes after the first blank line.
  function readCommit(bytes) {
    const blank = bytes.indexOf("\n\n"), [, tree] = /^tree ([0-9a-f]+)\n/.exec(bytes.toString("latin1", 0, 100)) ?? [];
    if (!tree) throw new Error("a commit of the range names no tree");
    return { tree, message: blank === -1 ? Buffer.alloc(0) : bytes.subarray(blank + 2) };
  }

  const isShallow = () => git(["rev-parse", "--is-shallow-repository"]).toString("latin1").trim() !== "false";
  const cutShort = () => new Error("this clone holds only a part of the history; run: git fetch --unshallow");

  // The commits of h that b does not hold, as [id, ...parents], none before one that
  // descends from it, whatever their dates. When dates run ahead `rev-list` also
  // lists some that b holds, and a story on one of those would explain a change of
  // this range. What b holds it holds with all its
  // ancestors, so then a commit with no listed parent is among them.
  function listRange(b, h) {
    const listed = git(["rev-list", "--topo-order", "--parents", "--end-of-options", h, `^${b}`]).toString("latin1").split("\n").filter(Boolean)
      .map((line) => line.split(" "));
    const ids = new Set(listed.map(([id]) => id));
    const lowest = listed.filter(([, ...parents]) => !parents.some((p) => ids.has(p))).map(([id]) => id);
    const size = Math.floor(COMMAND_LINE / (h.length + 3)) - 1;
    for (let from = 0; from < lowest.length; from += size) {
      const some = lowest.slice(from, from + size);
      const apart = new Set(git(["merge-base", "--independent", b, ...some]).toString("latin1").split("\n"));
      if (some.every((id) => apart.has(id))) continue;
      const held = new Set(git(["rev-list", "--end-of-options", b]).toString("latin1").split("\n"));
      return listed.filter(([id]) => !held.has(id));
    }
    return listed;
  }

  // Where history is cut, b may hold a listed commit unseen, and a commit may
  // have lost its parents; not one that descends from b.
  function requireWhole(b, listed) {
    const above = new Set([b]);
    let isApart = false;
    // From the oldest, so a commit's parents come before it.
    for (const [id, ...parents] of [...listed].reverse()) if (parents.some((p) => above.has(p))) above.add(id); else isApart = true;
    if (isApart && isShallow()) throw cutShort();
  }

  // Git's own commands read a malformed tree each in its own way, so one hides a
  // change that another shows, or fails on it. Refused in the range that brings
  // it, none lands: every tree of the range's commits is read but those b has.
  function requireWellFormedTrees(b, commits) {
    // Each folder once, by its id: a few trees that name one another can hold folders
    // without a file by the million, which no change of a file shows as they land.
    const { tree: top } = commits.get(b), known = { tree: new Set(), blob: new Set() }, files = new Set();
    for (const id of git(["rev-list", "--objects", "--no-object-names", "--filter=blob:none", "--end-of-options", top]).toString("latin1").split("\n").filter(Boolean)) known.tree.add(id);
    for (const record of git(["ls-tree", "-r", "-z", "--full-tree", b]).toString("latin1").split("\0").filter(Boolean)) {
      const [, kind, id] = record.slice(0, record.indexOf("\t")).split(" ");
      if (kind === "blob") known.blob.add(id);
    }
    let level = new Set([...commits.values()].map(({ tree }) => tree).filter((id) => !known.tree.has(id)));
    for (let depth = 0; level.size; depth++) {
      if (depth > DEEPEST) throw new Error(`a tree of the range is more than ${DEEPEST} folders deep`);
      const next = new Set();
      for (const id of level) known.tree.add(id);
      for (const [id, entries] of read([...level], (bytes, type) => (type === "tree" ? entriesOf(bytes, b.length / 2) : null))) {
        if (!entries) throw new Error(`the tree ${id} is malformed: a name twice, out of order or holding a slash`);
        for (const { kind, id: named } of entries) {
          if (kind === "tree" && !known.tree.has(named)) next.add(named);
          else if (kind === "blob" && !known.blob.has(named)) files.add(named);
        }
      }
      level = next;
    }
    // A partial clone may lack a file; one that is there must be a file.
    const wrong = describe([...files]).findIndex((object) => object && object.type !== "blob");
    if (wrong !== -1) throw new Error(`a file entry names ${[...files][wrong]}, which is no file`);
  }

  return {
    range(b, h) {
      const listed = listRange(b, h);
      if (!listed.length) return [];
      const ids = listed.map(([id]) => id);
      const commits = read([b, ...ids], readCommit);
      requireWhole(b, listed);
      requireWellFormedTrees(b, commits);
      const changed = parseDiff(git(DIFF, { input: lines(listed.map(([id, first]) => (first ? `${id} ${first}` : id))) }), ids);
      const trailers = readTrailers(ids.map((id) => commits.get(id).message));
      return listed.map(([id, ...parents], i) => ({ id, parents, tree: commits.get(id).tree, changed: changed.get(id), trailers: trailers[i] }));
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

    // What stands in one folder of a commit's tree, "" for the top, folders too: Map
    // of name -> "<mode> <object id>".
    folder(id, path) {
      const folder = path && `${path}/`, entries = new Map();
      for (const record of git(["ls-tree", "-z", "--full-tree", id, ...(path ? ["--", folder] : [])]).toString("latin1").split("\0").filter(Boolean)) {
        const tab = record.indexOf("\t"), name = record.slice(tab + 1), [mode, , object] = record.slice(0, tab).split(" ");
        // Of a submodule git names the submodule itself.
        if (name.startsWith(folder)) entries.set(name.slice(folder.length), `${mode} ${object}`);
      }
      return entries;
    },

    // For each pair of file ids, null for no file, the hunks of the change, or
    // undefined when there are none. The pairs go into two trees under numbers for
    // names, so one git compares them all and no path has a say; an attribute has one in
    // the words git puts after `@@` alone.
    diffs(pairs) {
      if (!pairs.length) return [];
      const [was, is] = [0, 1].map((side) => git(["mktree", "-z"], { input: pairs.map((pair, i) => (pair[side] ? `100644 blob ${pair[side]}\t${i}\0` : "")).join("") }).toString("latin1").trim());
      const found = parsePatch(git(["-c", "diff.suppressBlankEmpty=false", "diff-tree", "-p", "--text", "--no-textconv", "--no-ext-diff", "--no-color", "--no-renames", "--src-prefix=a/", "--dst-prefix=b/", was, is]));
      return pairs.map((_, i) => found.get(i));
    },

    // b and its first parents, the newest first, as [id, tree].
    line(b) {
      const said = git(["rev-list", "--first-parent", "--format=%T", "--end-of-options", b]).toString("latin1");
      return [...said.matchAll(/^commit ([0-9a-f]+)\n([0-9a-f]+)$/gm)].map(([, id, tree]) => [id, tree]);
    },

    // A tag's id is not a commit's, though git would follow it.
    isAncestor(x, b) {
      const [, type] = git(["cat-file", "--batch-check"], { input: lines([x]) }).toString("latin1").trim().split(" ");
      return type === "commit" && git(["merge-base", "--is-ancestor", x, b], { no: 1 }) !== null;
    },

    // Whether the head of a run holds its base. A clone cut short cannot say no.
    isWithin(base, head) {
      if (this.isAncestor(base, head)) return true;
      if (isShallow()) throw cutShort();
      return false;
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
