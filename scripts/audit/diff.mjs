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

// The text of each change, in order.
export function showChanges(history, changes) {
  const none = { size: 0, sum: "0".repeat(64) };
  const facts = history.blobs(changes.flatMap(({ ids }) => ids.filter(Boolean)), (bytes) => ({ size: bytes.length, sum: createHash("sha256").update(bytes).digest("hex") }));
  const sides = changes.map(({ ids }) => ids.map((id) => (id ? facts.get(id) : none)));
  const small = changes.filter((change, i) => change.ids[0] !== change.ids[1] && sides[i].every(({ size }) => size <= SHOWN));
  const hunks = new Map(history.diffs(small.map(({ ids }) => ids)).map((bytes, i) => [small[i], bytes]));
  return changes.map((change, i) => {
    const [was, is] = sides[i], isSame = change.ids[0] === change.ids[1], bytes = hunks.get(change);
    if (hunks.has(change) && !bytes && was.size + is.size > 0) throw new Error(`the change of ${change.name} comes out empty`);
    const lines = isSame ? "" : hunks.has(change) ? linesOf(bytes ?? Buffer.alloc(0)) : null;
    return lines === null ? `unshown ${change.line} ${was.size} ${is.size} ${was.sum} ${is.sum} ${change.name}\n` : `file ${change.line} ${change.name}\n${lines}`;
  });
}
