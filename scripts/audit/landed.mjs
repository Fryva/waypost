// waypost audit closure — landed.mjs
// A branch that goes on after its pull request was squashed (scope ADR,
// Consequences): its old commits count again, so a refusal says what has landed.

// The first commit in the range's order whose whole tree is that of a step of the base's
// first-parent line above the oldest one the range grew from, and the way on
// without it, in words; null when there is none. It decides nothing.
export function landedIn(history, commits, base) {
  // The head holds the base, so the base itself is one of the roots.
  const range = new Map(commits.map((commit) => [commit.id, commit])), steps = history.line(base);
  const roots = new Set(commits.flatMap(({ parents }) => parents.filter((id) => !range.has(id))));
  const above = new Map(steps.slice(0, steps.findLastIndex(([id]) => roots.has(id))).map(([id, tree]) => [tree, id]));
  const landed = commits.find(({ tree }) => above.has(tree));
  if (!landed) return null;
  const below = new Set(), queue = [landed.id];
  while (queue.length) {
    const id = queue.pop();
    if (below.has(id) || !range.has(id)) continue;
    below.add(id);
    // One by one: a call takes only so many arguments.
    for (const parent of range.get(id).parents) queue.push(parent);
  }
  // A signature signs one tree, so none is carried over; an empty commit stops a cherry-pick.
  const isKept = ({ id, parents, changed, trailers }) => !below.has(id) && parents.length < 2 && changed.length && !trailers.some(([key]) => /^waypost-scope-/i.test(key));
  const kept = commits.filter(isKept).map(({ id }) => id).reverse();
  return `${landed.id} has landed already, as ${above.get(landed.tree)}; to go on without it: git switch -c <new> ${base}${kept.length ? ` && git cherry-pick --empty=drop ${kept.join(" ")}` : ""}`;
}
