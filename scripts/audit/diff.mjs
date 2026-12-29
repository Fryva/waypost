// waypost audit closure — diff.mjs
// The changes of a review as lines that act on no screen (scope ADR, §4): each path
// with its modes and ids, then its hunks, or, too long to read, its sizes and
// digests, which the owner's recipe asks about one by one.
import { createHash } from "node:crypto";
import { escapeBytes, escapePath, quoted } from "./text.mjs";

// In bytes: a side of a file, and its hunks once escaped.
const SHOWN = 1024 * 1024;

const isFile = (id, mode) => mode !== "000000" && mode !== "160000";

// One path of two trees: `line` gives its modes and ids as git's raw diff does,
// zeros for a side that has none; `ids` those of its files, null for no file.
export function changeOf(path, before, after) {
  const entries = [before.get(path), after.get(path)], [, some] = (entries[0] ?? entries[1]).split(" ");
  const sides = entries.map((entry) => entry?.split(" ") ?? ["000000", "0".repeat(some.length)]);
  const line = [...sides.map(([mode]) => mode), ...sides.map(([, id]) => id)].join(" ");
  return { path, name: quoted(escapePath(path)), line, ids: sides.map(([mode, id]) => (isFile(id, mode) ? id : null)) };
}

// Hunks as lines, or null when they come out too long.
function linesOf(bytes) {
  let out = "";
  for (let at = 0; at < bytes.length && out.length <= SHOWN;) {
    const end = bytes.indexOf(10, at);
    out += `${escapeBytes(bytes.subarray(at, end))}\n`;
    at = end + 1;
  }
  return out.length <= SHOWN ? out : null;
}

// The text of each change, in order. `known`, a Map the caller keeps, holds what each
// pair of files came to: one file under very many names is read and compared once.
export function showChanges(history, changes, known) {
  const keyOf = ({ ids }) => ids.join(" "), none = { size: 0, sum: "0".repeat(64), type: "blob" };
  const fresh = [...new Map(changes.map((change) => [keyOf(change), change])).values()].filter((change) => !known.has(keyOf(change)));
  const facts = history.blobs(fresh.flatMap(({ ids }) => ids.filter(Boolean)), (bytes, type) => ({ size: bytes.length, sum: createHash("sha256").update(bytes).digest("hex"), type }));
  const sides = new Map(fresh.map((change) => [change, change.ids.map((id) => (id ? facts.get(id) : none))]));
  const isSame = ({ ids }) => ids[0] === ids[1];
  // A base from before the audit may name a folder as a file, which git compares with nothing.
  const small = fresh.filter((change) => !isSame(change) && sides.get(change).every(({ size, type }) => size <= SHOWN && type === "blob"));
  const hunks = new Map(history.diffs(small.map(({ ids }) => ids)).map((bytes, i) => [small[i], bytes]));
  for (const change of fresh) {
    const [was, is] = sides.get(change), bytes = hunks.get(change);
    if (hunks.has(change) && !bytes && was.size + is.size > 0) throw new Error(`the change of ${change.name} comes out empty`);
    const lines = isSame(change) ? "" : hunks.has(change) ? linesOf(bytes ?? Buffer.alloc(0)) : null;
    known.set(keyOf(change), { lines, sizes: `${was.size} ${is.size} ${was.sum} ${is.sum}` });
  }
  return changes.map((change) => {
    const { lines, sizes } = known.get(keyOf(change));
    return lines === null ? `unshown ${change.line} ${sizes} ${change.name}\n` : `file ${change.line} ${change.name}\n${lines}`;
  });
}
