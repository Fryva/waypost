// The oracle's histories copied into a real repository: the rule must say of each
// what it says of the one in memory. A file of its own, since it is the slowest
// and test files run side by side.
import "./env.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { openRepository } from "../scripts/audit/git.mjs";
import { gitHistory } from "../scripts/audit/history.mjs";
import { judge } from "../scripts/audit/rule.mjs";
import { randomFrom } from "./helpers/random.mjs";
import { REPOSITORY, randomHistory } from "./helpers/scope-oracle.mjs";
import { scopeRepo } from "./helpers/scope-repo.mjs";

test("the oracle's histories get one verdict in memory and through git", (t) => {
  const repo = scopeRepo(t), next = randomFrom(5);
  const seen = { passed: 0, refused: 0 };
  for (let seed = 1; seen.passed + seen.refused < 100; seed++) {
    const world = randomHistory(randomFrom(seed)), { memory } = world;
    // Pairs whose range holds a signature ask the most of git.
    const pairs = world.pairs.filter(([b, h]) => world.order.some((id) =>
      world.facts.get(id).signed && world.below.get(h).has(id) && !world.below.get(b).has(id)));
    if (!pairs.length) continue;
    const [b, h] = pairs[next(pairs.length)];
    const ids = repo.copy(memory, world.order), old = new Map([...ids].map(([from, to]) => [to, from]));
    const expected = judge({ history: memory.history, base: b, head: h, signed: memory.signed, repository: REPOSITORY });
    const got = judge({ history: gitHistory(openRepository(repo.dir)), base: ids.get(b), head: ids.get(h),
      signed: (id) => memory.signed(old.get(id)), repository: REPOSITORY });
    const plain = (list, map = (id) => id) => list.map((r) => JSON.stringify({ ...r, commits: r.commits?.map(map).sort(), signer: r.signer && map(r.signer),
      zones: r.zones?.map((zone) => JSON.stringify(zone)).sort() })).sort();
    assert.deepEqual(plain(got, (id) => old.get(id)), plain(expected), `seed ${seed}`);
    if (expected.length) seen.refused++; else seen.passed++;
  }
  assert.ok(seen.passed >= 20 && seen.refused >= 20, JSON.stringify(seen));
});
