// waypost audit closure — rule.mjs
// The scope rule (scope ADR, §3), as one function over a history. It never reads
// git itself, so an in-memory history can put it beside a reference.
//
// A history gives, for full commit ids:
//   range(b, h)               commits of h not in b, none before one that descends
//                             from it: [{ id, parents, tree, changed, trailers }],
//                             `changed` the paths that differ from the first parent
//                             (from nothing for a root)
//   tree(id)                  Map of path -> "<mode> <object id>"
//   blobs(ids, take)          Map of object id -> take(bytes)
//   isAncestor(x, b)          whether x is a commit's id and b holds that commit
//   changedSince(x, b, paths) Set of the paths that some commit on a path of the
//                             history from x to b holds otherwise than x does
// and, for the review alone, diffs(pairs), folder(id, path) and line(b), as
// history.mjs says.
import { ownerForm, storyOf } from "./forms.mjs";
import { classifyChange } from "./reader.mjs";
import { candidatesOf, isAdrPath, isInForce, viewsOf, zonesOf } from "./zones.mjs";

// The paths whose mode or content differs between two trees.
export function changedPaths(before, after) {
  const paths = new Set();
  for (const [path, entry] of after) if (before.get(path) !== entry) paths.add(path);
  for (const path of before.keys()) if (!after.has(path)) paths.add(path);
  return paths;
}

const union = (sets) => new Set(sets.flatMap((set) => [...set]));

// `base` must be an ancestor of `head`. `signed(id)` tells whether the owner
// signed a commit; with it the run is the required check's and `repository` is
// needed. Without it the trailers' forms alone count. `zones` are the base's own
// unless given: a commit not yet pushed is held to those of several bases.
// Returns the refusals, none when the rule passes:
//   { kind: "zone", path, zones, commits }   no basis; `commits` are those that
//                                            touch the path with no allowed story
//   { kind: "crossing", path }               no valid fence commit holds it
//   { kind: "unreadable", path, error }      no signature settles it
//   { kind: "pin", path, reason, signer }    a signed decision is not kept:
//                                            "incomparable", "stale", "changed"
export const judge = (question) => weigh(question).refusals;

// The same with what the rule finds on its way, for the review of §4.
export function weigh({ history, base, head, signed = null, repository = null, zones = null }) {
  if (signed && repository === null) throw new Error("a run that checks signatures needs the repository's id");
  const snapshots = new Map();
  const at = (id) => {
    if (!snapshots.has(id)) {
      const tree = history.tree(id);
      snapshots.set(id, { tree, candidates: candidatesOf(tree, history.blobs) });
    }
    return snapshots.get(id);
  };
  const b = at(base), h = at(head);
  zones ??= zonesOf(b.tree, b.candidates, history.blobs);
  const commits = history.range(base, head);

  const approvals = [], fences = new Map();
  for (const commit of commits) {
    const form = ownerForm(commit.trailers, base.length);
    if (!form || (signed && !(form.repository === repository && signed(commit.id) === true))) continue;
    if (!history.isAncestor(form.base, base)) continue;
    if (form.kind === "approval") approvals.push({ id: commit.id, base: form.base });
    else {
      const fence = readFence(commit, form.base);
      if (fence) fences.set(commit.id, fence);
    }
  }

  // A fence commit changes fence-commit paths alone; `net` is what it signs.
  function readFence({ id, changed }, x) {
    const before = at(x), after = at(id);
    const net = changedPaths(before.tree, after.tree);
    const carries = new Set([...net].filter((q) => isInForce(before.candidates.get(q)) || isInForce(after.candidates.get(q))));
    const views = new Set([...zones.views, ...[...carries].flatMap(viewsOf)]);
    const isFencePath = (path) => isAdrPath(path) || views.has(path);
    if (!changed.every(isFencePath)) return null;
    return { id, base: x, carries, net: new Set([...net].filter(isFencePath)) };
  }

  const net = changedPaths(b.tree, h.tree);
  const zoned = [...net].map((path) => ({ path, zones: zones.over(path) })).filter((p) => p.zones.length);
  const pinned = union([...fences.values()].map((fence) => fence.carries));

  // Freshness, asked once for each distinct base.
  const asked = new Map();
  const ask = (x, paths) => asked.set(x, union([asked.get(x) ?? new Set(), paths]));
  for (const approval of approvals) ask(approval.base, zoned.map((p) => p.path));
  for (const fence of fences.values()) ask(fence.base, union([fence.net, pinned]));
  const moved = new Map([...asked].map(([x, paths]) => [x, history.changedSince(x, base, [...paths])]));
  // A path nobody asked about is not fresh.
  const isFresh = (signer, path) => asked.get(signer.base).has(path) && !moved.get(signer.base).has(path);
  const isWhole = (fence) => [...fence.carries].every((q) => isFresh(fence, q));
  const isValid = (fence, q) => isFresh(fence, q) && isWhole(fence);
  const holds = (id, path) => at(id).tree.get(path) === h.tree.get(path);

  const refusals = [];
  for (const path of net) {
    const before = b.candidates.get(path) ?? null, after = h.candidates.get(path) ?? null;
    const change = classifyChange(before, after);
    if (change === "unreadable") refusals.push({ kind: "unreadable", path, error: after.error });
    else if (change === "crossing" && ![...fences.values()].some((fence) => settles(fence, path))) refusals.push({ kind: "crossing", path });
  }

  // A signature speaks only of what it carries: one whose review showed no change
  // of the file says nothing about it, though the file is as it left it.
  function settles(fence, path) {
    return fence.carries.has(path) && holds(fence.id, path) && isValid(fence, path);
  }

  const ancestors = fencesBelow(commits, fences);
  for (const path of pinned) {
    const reason = brokenPin(path);
    if (reason) refusals.push({ kind: "pin", path, ...reason });
  }

  function brokenPin(path) {
    // C(q): the fence commits that carry the path, and every one above them.
    const carriers = [...fences.values()].filter((fence) => fence.carries.has(path)).map((fence) => fence.id);
    const signers = [...fences.keys()].filter((id) => carriers.some((c) => c === id || ancestors.get(id).has(c)));
    const latest = signers.find((id) => signers.every((other) => other === id || ancestors.get(id).has(other)));
    if (latest === undefined) return { reason: "incomparable", signer: null };
    const fence = fences.get(latest), atBase = (q) => b.tree.get(q) === h.tree.get(q);
    const valid = isValid(fence, path);
    if (valid && holds(latest, path)) return null;
    if (atBase(path) && (!fence.carries.has(path) || [...fence.carries].every(atBase))) return null;
    return { reason: valid ? "changed" : "stale", signer: latest };
  }

  // For each path of a zone the commits that change it, in the range's order: an ordinary
  // one with its story, a merge only when it is the owner's fence commit.
  const touched = new Map(zoned.map(({ path }) => [path, []])), stories = new Set(), answers = new Map();
  for (const { id, parents, changed, trailers } of commits) {
    const isFence = fences.has(id), story = isFence ? null : storyOf(trailers);
    if (!isFence && parents.length > 1) continue;
    for (const path of changed) {
      if (!touched.has(path)) continue;
      touched.get(path).push({ id, story, isFence });
      if (story !== null) stories.add(story);
    }
  }
  zones.expect(stories);
  // Whether every zone of a list takes a story, asked once for each.
  function isAllowed(over, story) {
    if (!answers.has(over)) answers.set(over, new Map());
    const said = answers.get(over);
    if (!said.has(story)) said.set(story, over.every((zone) => zones.admits(zone, story)));
    return said.get(story);
  }
  for (const { path, zones: over } of zoned) {
    const touching = touched.get(path).filter(({ isFence }) => !isFence);
    const barred = touching.filter(({ story }) => !isAllowed(over, story));
    if (touching.length && !barred.length) continue;
    if (approvals.some((approval) => isApproved(approval, path))) continue;
    if ([...fences.values()].some((fence) => isFenceBasis(fence, path))) continue;
    refusals.push({ kind: "zone", path, zones: over, commits: barred.map((commit) => commit.id) });
  }

  function isApproved(approval, path) {
    if (!holds(approval.id, path) || !isFresh(approval, path)) return false;
    const x = at(approval.base);
    x.zones ??= zonesOf(x.tree, x.candidates, history.blobs);
    return x.zones.over(path).length > 0;
  }

  function isFenceBasis(fence, path) {
    if (!fence.net.has(path) || !holds(fence.id, path)) return false;
    const isCandidate = at(fence.base).candidates.has(path) || at(fence.id).candidates.has(path);
    return isCandidate ? isValid(fence, path) : isFresh(fence, path);
  }

  return {
    refusals, zones, before: b, after: h, net, commits, touched, zoned, pinned,
    // Whether the head has the path as a commit left it.
    holds,
    isAllowed,
    // Every commit that counts as the owner's.
    counted: new Set([...fences.keys(), ...approvals.map(({ id }) => id)]),
    // What an empty fence commit on the head would sign.
    offered: () => readFence({ id: head, changed: [] }, base),
  };
}

// Map of fence commit id -> Set of the fence commits below it. A path between two
// commits of b..h never leaves it, so the range's own parents are enough.
function fencesBelow(commits, fences) {
  const parents = new Map(commits.map((commit) => [commit.id, commit.parents]));
  const below = new Map();
  for (const id of fences.keys()) {
    const seen = new Set(), queue = [...parents.get(id)];
    while (queue.length) {
      const next = queue.pop();
      if (seen.has(next) || !parents.has(next)) continue;
      seen.add(next);
      for (const parent of parents.get(next)) queue.push(parent);
    }
    below.set(id, new Set([...seen].filter((commit) => fences.has(commit))));
  }
  return below;
}
