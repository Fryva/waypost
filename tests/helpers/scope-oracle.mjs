// Random small histories and a reference that says what a pass must mean (scope
// ADR, Acceptance, "Invariant oracle"). The reference states intent, not the
// rule: it shares no code with scripts/audit, takes the meaning of an ADR's text
// from a table instead of parsing it, and walks the history commit by commit.
import { memoryHistory } from "./scope-memory.mjs";

export const REPOSITORY = "12345";
const F = "docs/adr/f.md", G = "docs/adr/g.md", INDEX = "docs/adr/README.md";
const CODE = ["src/a", "src/b", "lib/c"];
const PATHS = [...CODE, F, G, INDEX];
const STORIES = ["WP-1/s", "WP-2/s"];

const text = (status, zones, why = "settled") => `---\ntype: adr\nstatus: ${status}\nprotect: ${
  JSON.stringify(zones.map(([paths, allow]) => ({ paths, allow, why })))}\n---\n`;
// What each text does while it is on the base: path -> the stories it admits.
const guards = (paths, ...stories) => new Map(paths.map((path) => [path, stories]));
const ALL_ADR = [F, G, INDEX];
const MEANINGS = new Map([
  [text("proposed", [[["src"], []]]), new Map()],
  [text("superseded", [[["src"], ["WP-1"]]]), new Map()],
  [text("accepted", [[["src"], ["WP-1"]]]), guards(["src/a", "src/b"], "WP-1/s")],
  [text("accepted", [[["src"], ["WP-1"]]], "another why"), guards(["src/a", "src/b"], "WP-1/s")],
  [text("accepted", [[["src"], ["WP-1", "WP-2/s"]]]), guards(["src/a", "src/b"], ...STORIES)],
  [text("accepted", [[["src"], []]]), guards(["src/a", "src/b"])],
  [text("accepted", [[["src/b", "lib"], ["WP-2"]]]), guards(["src/b", "lib/c"], "WP-2/s")],
  [text("accepted", [[["src"], ["WP-1"]], [["docs/adr"], ["WP-2"]]]),
    new Map([...guards(["src/a", "src/b"], "WP-1/s"), ...guards(ALL_ADR, "WP-2/s")])],
  [text("accepted", [[["docs/adr"], []]]), guards(ALL_ADR)],
]);
const BROKEN = "---\ntype: adr\nstatus: accepted\nprotect:\n---\n";
const TEXTS = [...MEANINGS.keys()];

// `next(n)` gives an integer in [0, n).
export function randomHistory(next) {
  const memory = memoryHistory(), order = [];
  const pick = (list) => list[next(list.length)];
  const chance = (n) => next(n) === 0;
  const contentOf = new Map(); // commit -> Map of path -> text
  const below = new Map(); // commit -> Set of its ancestors, itself included
  const parentsOf = new Map(), facts = new Map();

  function add({ parents, content, kind = "ordinary", story = null, base = null, signed = false }) {
    const trailers = [];
    if (story) trailers.push(["Waypost-Story", story]);
    if (kind !== "ordinary") {
      trailers.push([`Waypost-Scope-${kind === "fence" ? "Fence" : "Approval"}`, "yes"],
        ["Waypost-Scope-Base", base], ["Waypost-Scope-Repository", REPOSITORY]);
    }
    const before = contentOf.get(parents[0]) ?? new Map(), set = {};
    for (const path of new Set([...before.keys(), ...content.keys()])) {
      if (before.get(path) !== content.get(path)) set[path] = content.get(path) ?? null;
    }
    const id = memory.commit({ parents, set, trailers, signed });
    order.push(id);
    contentOf.set(id, content);
    parentsOf.set(id, parents);
    below.set(id, new Set([id, ...parents.flatMap((p) => [...below.get(p)])]));
    facts.set(id, { kind, story, base, signed });
    return id;
  }

  const story = "---\ntype: story\nstatus: planned\n---\n";
  add({ parents: [], content: new Map([
    ["src/a", "0"], ["src/b", "0"], ["lib/c", "0"], [INDEX, "0"],
    [F, chance(12) ? BROKEN : pick(TEXTS)], [G, chance(12) ? BROKEN : pick(TEXTS)],
    ["docs/epics/WP-1/stories/s.md", story], ["docs/epics/WP-2/stories/s.md", story],
  ]) });

  function edit(content, paths) {
    for (let n = 1 + next(2); n > 0; n--) {
      const path = pick(paths), isAdr = path === F || path === G;
      if (chance(3)) { // a version the history has seen
        const old = contentOf.get(pick(order)).get(path);
        if (old === undefined) content.delete(path); else content.set(path, old);
      } else if (chance(8)) content.delete(path);
      else content.set(path, isAdr ? (chance(14) ? BROKEN : pick(TEXTS)) : String(next(3)));
    }
  }

  for (let n = 3 + next(7); n > 0; n--) {
    // Mostly the newest commits, so that chains grow and signatures stack.
    const parent = chance(3) ? pick(order) : order.at(-1);
    const content = new Map(contentOf.get(parent));
    const what = next(10);
    if (what < 2) {
      const other = pick(order);
      if (below.get(parent).has(other) && !chance(4)) continue;
      const shared = order.filter((id) => below.get(parent).has(id) && below.get(other).has(id)).at(-1);
      for (const path of PATHS) {
        const theirs = contentOf.get(other).get(path);
        const clean = content.get(path) === contentOf.get(shared).get(path);
        if (chance(10) ? chance(2) : clean) { if (theirs === undefined) content.delete(path); else content.set(path, theirs); }
      }
      if (chance(6)) edit(content, PATHS);
      add({ parents: [parent, other], content, story: chance(2) ? pick(STORIES) : null });
    } else if (what < 6) {
      const kind = chance(3) ? "approval" : "fence";
      if (chance(2)) edit(content, kind === "fence" && !chance(8) ? ALL_ADR : PATHS);
      const base = chance(8) ? pick(order) : pick([...below.get(parent)]);
      add({ parents: [parent], content, kind, base, signed: !chance(8), story: chance(4) ? pick(STORIES) : null });
    } else {
      edit(content, PATHS);
      add({ parents: [parent], content, story: chance(5) ? null : pick(STORIES) });
    }
  }
  const pairs = order.flatMap((h) => [...below.get(h)].filter((b) => b !== h).map((b) => [b, h]));
  return { memory, order, pairs, contentOf, parentsOf, below, facts, add };
}

// Whether no step on a path of the history from x to b changed `path`: each
// commit there against each of its parents there.
export function isUntouched(world, x, b, path) {
  const { below, parentsOf, contentOf } = world;
  const on = [...below.get(b)].filter((id) => below.get(id).has(x));
  return on.every((id) => id === x || parentsOf.get(id).filter((p) => on.includes(p))
    .every((p) => contentOf.get(p).get(path) === contentOf.get(id).get(path)));
}

const BLOCKED = new Map(PATHS.map((path) => [path, []]));
const meaningOf = (value) => (value === BROKEN ? BLOCKED : MEANINGS.get(value) ?? new Map());
const inForce = (value) => value === BROKEN || meaningOf(value).size > 0;

// What is wrong with a pass of b..h, or null.
export function brokenIntent(world, b, h) {
  const { below, parentsOf, contentOf, facts } = world;
  const range = world.order.filter((id) => below.get(h).has(id) && !below.get(b).has(id));
  const at = (id, path) => contentOf.get(id).get(path);
  const changes = (id) => {
    const [first] = parentsOf.get(id);
    return PATHS.filter((path) => (first ? at(first, path) : undefined) !== at(id, path));
  };
  const same = (path, id) => at(h, path) === at(id, path);
  const admitted = (path, story) => [F, G].every((adr) => {
    const stories = meaningOf(at(b, adr)).get(path);
    return !stories || stories.includes(story);
  });
  const isZoned = (id, path) => [F, G].some((adr) => meaningOf(at(id, adr)).has(path));

  // The owner's signatures that speak of a state the base went through.
  const owned = range.filter((id) => facts.get(id).kind !== "ordinary" && facts.get(id).signed && below.get(b).has(facts.get(id).base));
  const approvals = owned.filter((id) => facts.get(id).kind === "approval");
  const fences = owned.filter((id) => facts.get(id).kind === "fence" && changes(id).every((path) => ALL_ADR.includes(path)));
  const holdsStill = (id, path) => isUntouched(world, facts.get(id).base, b, path);
  const decision = (id) => [F, G].filter((q) => at(id, q) !== at(facts.get(id).base, q) && (inForce(at(id, q)) || inForce(at(facts.get(id).base, q))));
  const isFresh = (id, path) => holdsStill(id, path) && decision(id).every((q) => holdsStill(id, q));

  for (const path of PATHS) {
    if (same(path, b) || !isZoned(b, path)) continue;
    const touching = range.filter((id) => parentsOf.get(id).length < 2 && !fences.includes(id) && changes(id).includes(path));
    if (touching.length && touching.every((id) => admitted(path, facts.get(id).story))) continue;
    if (approvals.some((id) => same(path, id) && holdsStill(id, path) && isZoned(facts.get(id).base, path))) continue;
    const isSigned = (id) => ALL_ADR.includes(path) && same(path, id) && (path === INDEX ? holdsStill(id, path) : isFresh(id, path));
    if (fences.some(isSigned)) continue;
    return `${path} changed in a zone with no basis`;
  }

  for (const adr of [F, G]) {
    if (same(adr, b)) continue;
    const before = at(b, adr), after = at(h, adr);
    if (after === BROKEN) return `${adr} became unreadable`;
    const was = meaningOf(before), is = meaningOf(after);
    const opened = [...was].some(([path, stories]) => !is.has(path) || is.get(path).some((story) => !stories.includes(story)));
    const activated = !inForce(before) && inForce(after);
    if ((opened || activated) && !fences.some((id) => same(adr, id) && isFresh(id, adr))) return `${adr} ${opened ? "opened" : "activated"} unsigned`;
  }

  for (const adr of [F, G]) {
    const carriers = fences.filter((id) => decision(id).includes(adr));
    const signers = fences.filter((id) => carriers.some((c) => below.get(id).has(c)));
    if (!signers.length) continue;
    const latest = signers.filter((id) => signers.every((other) => below.get(id).has(other)));
    if (latest.length !== 1) return `${adr} has no latest signature`;
    const [last] = latest, whole = decision(last);
    const kept = whole.includes(adr) ? whole.every((q) => same(q, last)) && isFresh(last, adr) : same(adr, last) && isFresh(last, adr);
    const dropped = whole.includes(adr) ? whole.every((q) => same(q, b)) : same(adr, b);
    if (!kept && !dropped) return `the last decision over ${adr} is split, changed or stale`;
  }
  return null;
}

// Whether a refusal of b..h would be wrong however the owner signs: no signature
// in the range, each zoned change by an admitted story, no candidate changed.
export function isPlainlyAllowed(world, b, h) {
  const { below, parentsOf, contentOf, facts } = world;
  const range = world.order.filter((id) => below.get(h).has(id) && !below.get(b).has(id));
  const at = (id, path) => contentOf.get(id).get(path);
  if (range.some((id) => facts.get(id).kind !== "ordinary" || parentsOf.get(id).length !== 1)) return false;
  if ([F, G].some((adr) => at(b, adr) !== at(h, adr))) return false;
  return range.every((id) => PATHS.every((path) => at(id, path) === at(parentsOf.get(id)[0], path)
    || [F, G].every((adr) => meaningOf(at(b, adr)).get(path)?.includes(facts.get(id).story) ?? true)));
}
