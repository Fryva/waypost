// A history in memory with the interface scripts/audit/rule.mjs reads, so the
// rule is tested without a git process per question. Written from the interface's
// words, sharing no code with the closure.
import { createHash } from "node:crypto";

const sha1 = (text) => createHash("sha1").update(text).digest("hex");

export function memoryHistory() {
  const commits = new Map(), objects = new Map(), below = new Map();

  function entryOf(value) {
    const { mode = "100644", content } = typeof value === "string" ? { content: value } : value;
    const id = sha1(`blob ${content}`);
    if (mode !== "160000") objects.set(id, Buffer.from(content));
    return `${mode} ${id}`;
  }
  const changed = (a, c) => [...new Set([...a.keys(), ...c.keys()])].filter((path) => a.get(path) !== c.get(path));
  const treeOf = (id) => (id ? commits.get(id).tree : new Map());
  // Whether b holds x, x itself included.
  const has = (b, x) => b === x || below.get(b)?.has(x) === true;

  // A commit on its first parent's tree, or on that of `tree`, with `set`: path ->
  // content, { mode, content }, or null to delete. `take`: path -> the commit
  // whose version it gets.
  function commit({ parents = [], tree = parents[0], set = {}, take = {}, trailers = [], signed = false } = {}) {
    const files = new Map(treeOf(tree));
    const put = (path, entry) => (entry ? files.set(path, entry) : files.delete(path));
    for (const [path, from] of Object.entries(take)) put(path, treeOf(from).get(path));
    for (const [path, value] of Object.entries(set)) put(path, value === null ? null : entryOf(value));
    const id = sha1(`commit ${commits.size}`);
    commits.set(id, { id, parents, tree: files, trailers, signed });
    below.set(id, new Set(parents.flatMap((p) => [p, ...below.get(p)])));
    return id;
  }

  // A clean merge of `theirs` into `ours`; on a path both changed, `ours` wins.
  function merge(ours, theirs, options = {}) {
    const common = [...commits.keys()].filter((id) => has(ours, id) && has(theirs, id));
    const base = common.sort((a, c) => below.get(c).size - below.get(a).size)[0];
    const take = {};
    for (const path of changed(treeOf(base), treeOf(theirs))) {
      if (treeOf(ours).get(path) === treeOf(base).get(path)) take[path] = theirs;
    }
    return commit({ parents: [ours, theirs], ...options, take: { ...take, ...options.take } });
  }

  const treeId = (tree) => sha1(`tree ${[...tree].sort().join("\n")}`);
  const history = {
    range: (b, h) => [...commits.values()].filter(({ id }) => has(h, id) && !has(b, id))
      .map(({ id, parents, tree, trailers }) => ({ id, parents, tree: treeId(tree), trailers, changed: changed(treeOf(parents[0]), tree) })).reverse(),
    tree: (id) => new Map(treeOf(id)),
    blobs: (ids, take) => new Map(ids.map((id) => {
      if (!objects.has(id)) throw new Error(`no blob ${id}`);
      return [id, take(objects.get(id), "blob")];
    })),
    isAncestor: (x, b) => commits.has(x) && has(b, x),
    diffs: (pairs) => pairs.map(() => Buffer.from("@@ -1 +1 @@\n")),
    folder(id, path) {
      const inside = new Map(), prefix = path && `${path}/`;
      for (const [name, entry] of treeOf(id)) {
        if (!name.startsWith(prefix)) continue;
        const [first, ...rest] = name.slice(prefix.length).split("/");
        inside.set(first, [...inside.get(first) ?? [], [rest.join("/"), entry]]);
      }
      return new Map([...inside].map(([name, held]) => [name, held[0][0] === "" ? held[0][1] : `040000 ${treeId(new Map(held))}`]));
    },
    line: (b) => (b ? [[b, treeId(treeOf(b))], ...history.line(commits.get(b).parents[0])] : []),
    changedSince: (x, b, paths) => new Set(paths.filter((path) => [...commits.values()]
      .some(({ id, tree }) => id !== x && has(id, x) && has(b, id) && tree.get(path) !== treeOf(x).get(path)))),
  };
  // The commit as made, for a copy in a real repository.
  const raw = (id) => ({ ...commits.get(id), files: new Map([...treeOf(id)].map(([path, entry]) => {
    const [mode, object] = entry.split(" ");
    return [path, { mode, content: objects.get(object) }];
  })) });
  return { commit, merge, history, raw, signed: (id) => commits.get(id).signed };
}
