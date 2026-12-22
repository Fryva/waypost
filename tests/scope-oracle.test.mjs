// The scope rule beside a brute-force reference over random small histories.
import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { judge } from "../scripts/audit/rule.mjs";
import { randomFrom } from "./helpers/random.mjs";
import { REPOSITORY, brokenIntent, isPlainlyAllowed, isUntouched, randomHistory } from "./helpers/scope-oracle.mjs";

const HISTORIES = 6000;
const CLOSURE = fileURLToPath(new URL("../scripts/audit/", import.meta.url));
const passes = (rule, { memory }, b, h) =>
  rule({ history: memory.history, base: b, head: h, signed: memory.signed, repository: REPOSITORY }).length === 0;

const story = (world, b, h) => JSON.stringify({ b, h, commits: world.order.map((id) =>
  ({ id, parents: world.parentsOf.get(id), ...world.facts.get(id), content: [...world.contentOf.get(id)].slice(0, 6) })) }, null, 1);

test("whenever the rule passes, the owner's intent holds", () => {
  const seen = { pairs: 0, passed: 0, signed: 0, dropped: 0, plain: 0 };
  for (let seed = 1; seed <= HISTORIES; seed++) {
    const world = randomHistory(randomFrom(seed));
    for (const [b, h] of world.pairs) {
      seen.pairs++;
      const passed = passes(judge, world, b, h);
      if (isPlainlyAllowed(world, b, h)) {
        seen.plain++;
        assert.ok(passed, `seed ${seed}: refused what is allowed\n${story(world, b, h)}`);
      }
      const broken = brokenIntent(world, b, h);
      // The reference finds a fault in every range the rule refuses, so the rule
      // refuses nothing for no reason.
      if (!passed) { assert.ok(broken, `seed ${seed}: refused with no fault\n${story(world, b, h)}`); continue; }
      assert.equal(broken, null, `seed ${seed}: ${broken}\n${story(world, b, h)}`);
      seen.passed++;
      const range = world.order.filter((id) => world.below.get(h).has(id) && !world.below.get(b).has(id));
      if (range.some((id) => world.facts.get(id).kind === "fence" && world.facts.get(id).signed)) seen.signed++;
    }
  }
  // A reference that is never asked proves nothing.
  assert.ok(seen.passed > 20000 && seen.signed > 3000 && seen.plain > 3000, JSON.stringify(seen));
});

test("freshness against the approval's base is freshness step by step", () => {
  const seen = { fresh: 0, moved: 0 };
  for (let seed = 1; seed <= 1500; seed++) {
    const world = randomHistory(randomFrom(seed));
    for (const [x, b] of world.pairs) {
      const paths = ["src/a", "src/b", "docs/adr/f.md"];
      const moved = world.memory.history.changedSince(x, b, paths);
      for (const path of paths) {
        assert.equal(!moved.has(path), isUntouched(world, x, b, path), `seed ${seed} ${path}`);
        if (moved.has(path)) { seen.moved++; continue; }
        seen.fresh++;
        assert.equal(world.contentOf.get(x).get(path), world.contentOf.get(b).get(path));
      }
    }
  }
  assert.ok(seen.fresh > 5000 && seen.moved > 5000, JSON.stringify(seen));
});

// Each is one safeguard taken out of the rule.
// Two are absent because the pins repeat them: with the pins in place, a crossing
// taken from a stale signature or with another content changes no verdict.
const BROKEN_RULES = {
  "a fence commit off the base's history": ["rule.mjs", "if (!history.isAncestor(form.base, base)) continue;", ""],
  "an unsigned commit": ["rule.mjs", " && signed(commit.id) === true", ""],
  "a fence commit that changes code": ["rule.mjs", "if (!changed.every(isFencePath)) return null;", ""],
  "a fence signature over the agent's code": ["rule.mjs", "net: new Set([...net].filter(isFencePath))", "net"],
  "a stale approval": ["rule.mjs", " || !isFresh(approval, path)", ""],
  "an approval of another content": ["rule.mjs", "!holds(approval.id, path) || ", ""],
  "a signature that never showed the file": ["rule.mjs",
    "fence.carries.has(path) && holds(fence.id, path) && isValid(fence, path);", "holds(fence.id, path) && !moved.get(fence.base).has(path) && isWhole(fence);"],
  "a decision stale in part": ["rule.mjs", " && isWhole(fence)", ""],
  "one allowed commit among others": ["rule.mjs", "touching.length && !barred.length", "touching.length > barred.length"],
  "a zone path no commit explains": ["rule.mjs", "touching.length && !barred.length", "!barred.length"],
  "one zone of two": ["rule.mjs", "over.every((zone)", "over.some((zone)"],
  "signers above a carrier": ["rule.mjs", "c === id || ancestors.get(id).has(c)", "c === id"],
  "any signature as the latest": ["rule.mjs", "other === id || ancestors.get(id).has(other)", "true"],
  "a decision dropped in half": ["rule.mjs", " && (!fence.carries.has(path) || [...fence.carries].every(atBase))", ""],
  "a stale pin": ["rule.mjs", "if (valid && holds(latest, path)) return null;", "if (holds(latest, path)) return null;"],
  "no pins": ["rule.mjs", "for (const path of pinned) {", "for (const path of []) {"],
  "the head's zones": ["rule.mjs", "zonesOf(b.tree, b.candidates", "zonesOf(h.tree, h.candidates"],
  "an unreadable head": ["reader.mjs", 'if (after?.error) return "unreadable";', 'if (after?.error) return "none";'],
  "an unreadable base": ["zones.mjs", "!zone.paths || ", "zone.paths && "],
  "a free activation": ["reader.mjs", 'return after?.active ? "crossing" : "none";', 'return "none";'],
  "a free loosening": ["reader.mjs", " && zone.allow.every((story) => old.allow.includes(story))", ""],
};

test("the reference catches each broken rule", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "waypost-oracle-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const survived = [];
  for (const [index, [name, [file, from, to]]] of Object.entries(BROKEN_RULES).entries()) {
    const copy = join(dir, String(index));
    cpSync(CLOSURE, copy, { recursive: true });
    const source = readFileSync(join(copy, file), "utf8");
    assert.equal(source.split(from).length, 2, `${name}: the line it breaks is gone`);
    writeFileSync(join(copy, file), source.replace(from, () => to));
    const { judge: broken } = await import(pathToFileURL(join(copy, "rule.mjs")).href);
    let caught = null;
    for (let seed = 1; seed <= HISTORIES && !caught; seed++) {
      const world = randomHistory(randomFrom(seed));
      if (world.pairs.some(([b, h]) => passes(broken, world, b, h) && brokenIntent(world, b, h))) caught = seed;
    }
    if (caught) t.diagnostic(`${name}: seed ${caught}`); else survived.push(name);
  }
  assert.deepEqual(survived, []);
});
