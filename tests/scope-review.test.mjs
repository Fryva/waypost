// The review of the scope audit (scripts/audit/review.mjs; scope ADR, §4), over
// histories in memory. The same over real git is in scope-review-output.test.mjs.
import "./env.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { changeOf } from "../scripts/audit/diff.mjs";
import { review } from "../scripts/audit/review.mjs";
import { judge } from "../scripts/audit/rule.mjs";
import { coverOf, namesIn, zonesOfCover } from "../scripts/audit/zones.mjs";
import { randomFrom } from "./helpers/random.mjs";
import { memoryHistory } from "./helpers/scope-memory.mjs";
import { REPOSITORY, brokenIntent, randomHistory } from "./helpers/scope-oracle.mjs";
import { strangeLine } from "./helpers/scope-review-lines.mjs";
import { makeKey } from "./helpers/ssh-signature.mjs";

const F = "docs/adr/f.md", G = "docs/adr/g.md", INDEX = "docs/adr/README.md";
const z = (paths, allow, why = "settled") => ({ paths, allow, why });
const adr = (zones, status = "accepted", body = "") => `---\ntype: adr\nstatus: ${status}\nprotect: ${JSON.stringify(zones)}\n---\n${body}`;
const BROKEN = "---\ntype: adr\nstatus: accepted\nprotect:\n---\n", STORY = "---\ntype: story\nstatus: planned\n---\n";
const START = { "docs/epics/WP-1/stories/s.md": STORY, "docs/epics/WP-2/stories/s.md": STORY, [INDEX]: "index", "src/a": "1", "src/b": "1", "lib/c": "1" };
const owner = (kind, base, repository = REPOSITORY) => ({ trailers: [[`Waypost-Scope-${kind}`, "yes"], ["Waypost-Scope-Base", base], ["Waypost-Scope-Repository", repository]], signed: true });
const by = (story) => ({ trailers: [["Waypost-Story", story]] });

const ask = (memory, base, head, history = memory.history) => review({ history, base, head, signed: memory.signed, repository: REPOSITORY });

function read(memory, base, head, history = memory.history) {
  const { verdict, body } = ask(memory, base, head, history);
  const text = Buffer.concat(body).toString("latin1"), lines = text.split("\n").slice(0, -1);
  assert.equal(strangeLine(text), null, text);
  // The lines that begin with one of the words.
  const of = (...words) => lines.filter((line) => words.includes(line.split(" ")[0]));
  return { verdict, text, lines, of, names: (...words) => of(...words).map((line) => /"((?:[^"\\]|\\.)*)"/.exec(line)[1]) };
}

// A review of one change over a base; `steps` makes the head some other way.
function show(before, after, steps = (m, b) => m.commit({ parents: [b], set: after })) {
  const m = memoryHistory(), b = m.commit({ set: { ...START, ...before } }), h = steps(m, b);
  return { m, b, h, ...read(m, b, h) };
}

function changedBetween({ contentOf }, b, h) {
  const [was, is] = [b, h].map((id) => contentOf.get(id));
  return [...new Set([...was.keys(), ...is.keys()])].filter((path) => was.get(path) !== is.get(path)).sort();
}

test("the signature a review offers settles what the review says", (t) => {
  const seen = { passed: 0, repair: 0, approve: 0, fence: 0, left: 0, landed: 0 };
  for (let seed = 1; seed <= 1500; seed++) {
    const world = randomHistory(randomFrom(seed)), { memory } = world;
    const rule = (base, head) => judge({ history: memory.history, base, head, signed: memory.signed, repository: REPOSITORY });
    for (const [b, h] of world.pairs) {
      const refusals = rule(b, h), said = read(memory, b, h), say = () => `seed ${seed} ${b}..${h}\n${said.text}`;
      assert.equal(said.verdict, refusals.length ? 4 : 0, say());
      if (said.text.includes("has landed already")) seen.landed++;
      const sign = /^sign (approve|fence) h=([0-9a-f]+) b=([0-9a-f]+) /.exec(said.lines.at(-1));
      if (!sign) {
        assert.deepEqual(said.names("repair").sort(), refusals.filter(({ kind }) => kind === "unreadable").map(({ path }) => path).sort(), say());
        assert.equal(said.names("repair").length > 0, refusals.length > 0, say());
        seen[refusals.length ? "repair" : "passed"]++;
        continue;
      }
      const [, kind, head, base] = sign, at = (id, path) => world.contentOf.get(id).get(path);
      assert.deepEqual([head, base], [h, b]);
      seen[kind]++;
      // Every path that changes has one line, whether the signature is about it or not.
      assert.deepEqual(said.names("file", "unshown", "other").sort(), changedBetween(world, b, h), say());
      const signed = world.add({ parents: [h], content: world.contentOf.get(h), kind: kind === "fence" ? "fence" : "approval", base: b, signed: true });
      const left = rule(b, signed).map(({ path }) => path), printed = new Set(said.names("file", "unshown")), decided = new Set(said.names("decides"));
      assert.deepEqual(left.sort(), said.names("leaves").sort(), say());
      for (const one of refusals.filter(({ path }) => !left.includes(path))) {
        assert.ok(printed.has(one.path) || at(b, one.path) === at(h, one.path), `${one.path} settled unseen\n${say()}`);
        assert.ok(one.kind === "zone" || decided.has(one.path), `${one.path} decided unsaid\n${say()}`);
      }
      let last = signed;
      if (left.length) {
        seen.left++;
        assert.equal(kind, "fence", say());
        assert.match(read(memory, b, signed).lines.at(-1), /^sign approve /, say());
        last = world.add({ parents: [signed], content: world.contentOf.get(signed), kind: "approval", base: b, signed: true });
        assert.deepEqual(rule(b, last), [], say());
      }
      assert.equal(brokenIntent(world, b, last), null, say());
    }
  }
  t.diagnostic(JSON.stringify(seen));
  for (const [what, times] of Object.entries(seen)) assert.ok(times > 100, `${what}: ${times}`);
});

test("the lines of an approval's review, whole", () => {
  const { m, b, h, verdict, text } = show({ [F]: adr([z(["src"], ["WP-1"])]) }, null, (m, b) => {
    const one = m.commit({ parents: [b], set: { "src/a": "2" }, ...by("WP-1/s") });
    return m.commit({ parents: [one], set: { "src/a": "3", "src/new": "x", "lib/c": "2" }, ...by("WP-2/s") });
  });
  const id = (commit, path) => m.history.tree(commit).get(path).split(" ")[1], none = "0".repeat(40), [{ tree }] = m.history.range(b, h);
  const body = [
    `other 100644 100644 ${id(b, "lib/c")} ${id(h, "lib/c")} "lib/c"`,
    `file 100644 100644 ${id(b, "src/a")} ${id(h, "src/a")} "src/a"`, "@@ -1 +1 @@",
    `file 000000 100644 ${none} ${id(h, "src/new")} "src/new"`, "@@ -1 +1 @@",
    `approves "src/a": ${F}, "settled"; allow: WP-1; changed for "WP-2/s" (not allowed), for "WP-1/s" (allowed)`,
    `approves "src/new": ${F}, "settled"; allow: WP-1; changed for "WP-2/s" (not allowed)`,
    "verdict needs an approval", `sign approve h=${h} b=${b} t=${tree} push=yes`, "",
  ].join("\n");
  assert.deepEqual([verdict, text], [4, `paths 3 bytes ${body.length}\n${body}`]);
});

test("a run that passes says so and shows nothing", () => {
  const passed = show({ [F]: adr([z(["src"], ["WP-1"])]) }, null, (m, b) => m.commit({ parents: [b], set: { "src/a": "2" }, ...by("WP-1/s") }));
  assert.deepEqual([passed.verdict, passed.text], [0, "paths 1 bytes 15\nverdict passed\n"]);
  assert.equal(read(passed.m, passed.b, passed.b).text, "paths 0 bytes 15\nverdict passed\n");
  assert.deepEqual(show({}, { "src/a": "2", ".gitmodules": "x" }).lines.map((line) => line.split(" ")[0]), ["paths", "warning", "verdict"]);
});

test("a fence review prints every fence-commit path and names the rest", () => {
  // The owner is asked about F; the rest an agent changed before.
  const before = { [F]: adr([z(["src"], ["WP-1"])]), [G]: adr([z(["lib"], [])], "accepted", "old\n"), "docs/adr/plain.md": "a", "docs/kanban.md": "1", "docs/notes.md": "1" };
  const said = show(before, null, (m, b) => {
    const one = m.commit({ parents: [b], set: { [G]: adr([z(["lib"], ["WP-2"])], "accepted", "new\n"), [INDEX]: "prose", "docs/adr/plain.md": "b", "docs/notes.md": "2" } });
    return m.commit({ parents: [one], set: { [F]: adr([z(["src"], ["WP-2"])]), "docs/kanban.md": "2", "src/a": "2" } });
  });
  assert.deepEqual(said.names("file").sort(), [F, G, INDEX, "docs/adr/plain.md"].sort());
  assert.deepEqual(said.names("other").sort(), ["docs/kanban.md", "docs/notes.md", "src/a"]);
  assert.deepEqual(said.names("decides").sort(), [F, G]);
  // A fence commit is no basis for code, and says so.
  assert.deepEqual(said.of("leaves", "verdict"), [`leaves "src/a": ${F}, "settled"; allow: WP-1`, "verdict needs a fence signature, then an approval"]);
  assert.match(said.lines.at(-1), /^sign fence /);
});

test("the summary shows what becomes of each candidate, entry by entry", () => {
  const cases = {
    "two zones swap their entries": [[z(["src/a"], ["WP-1"]), z(["src/b"], ["WP-2"])], [z(["src/b"], ["WP-1"]), z(["src/a"], ["WP-2"])],
      ['loosened, "accepted" -> "accepted"', 'entry "src/a": allows +"WP-2" -"WP-1"', 'entry "src/b": allows +"WP-1" -"WP-2"']],
    "a name like another": [[z(["src"], ["WP-1", "WP-2"])], [z(["src"], ["WP-l", "WP-2"])],
      ['loosened, "accepted" -> "accepted"', 'entry "src": allows +"WP-l" (dangling) "WP-2" -"WP-1"']],
    // An epic takes its stories, and every zone over an entry has a say.
    "an epic in one zone, its story in another": [[z(["src"], ["WP-1"])], [z(["src"], ["WP-1"]), z(["src/a"], ["WP-1/s", "WP-1/none", "WP-2"]), z(["SRC/B"], [])],
      ['kept or tightened, "accepted" -> "accepted"', 'entry "src": allows "WP-1"', 'entry "src/a": allows +"WP-1/s" +"WP-1/none" (dangling) -"WP-1"', 'entry "SRC/B": allows nobody -"WP-1"']],
    activated: [adr([z(["src"], [])], "proposed"), [z(["src"], [])], ['activated, "proposed" -> "accepted"', 'entry "src": newly protected, allows nobody']],
    added: [null, [z(["src"], ["WP-1"])], ['activated, no file -> "accepted"', 'entry "src": newly protected, allows +"WP-1"']],
    superseded: [[z(["src"], ["WP-1"])], adr([z(["src"], ["WP-1"])], "superseded"), ['lifted, "accepted" -> "superseded"', 'entry "src": unprotected by this ADR -"WP-1"']],
    "its protect dropped": [[z(["src"], [])], "---\ntype: adr\nstatus: accepted\n---\n", ['lifted, "accepted" -> no protect', 'entry "src": unprotected by this ADR']],
    "an entry dropped": [[z(["src", "lib"], [])], [z(["src"], [])], ['loosened, "accepted" -> "accepted"', 'entry "src": allows nobody', 'entry "lib": unprotected by this ADR']],
    repaired: [BROKEN, [z(["src"], ["WP-1"])], [/^repaired, unreadable, a zone over every path \(.*\) -> "accepted"$/, 'entry "src": allows +"WP-1"']],
    "a name removed that names nothing": [[z(["src"], ["WP-1", "WP-none"])], [z(["src"], ["WP-1"]), z(["lib"], [])],
      ['kept or tightened, "accepted" -> "accepted"', 'entry "src": allows "WP-1" -"WP-none" (dangling)', 'entry "lib": newly protected, allows nobody']],
    // Letters outside ASCII, and a file where the epics are.
    "names of another alphabet": [null, [z(["src"], ["\u042d-1/\u0448\u0430\u0433", "\u042d-1", "note.md"])],
      ['activated, no file -> "accepted"', 'entry "src": newly protected, allows +"\\u{42d}-1/\\u{448}\\u{430}\\u{433}" +"\\u{42d}-1" +"note.md" (dangling)']],
    // A folder with a story's name is no story.
    "a name of no file": [[z(["src"], [])], [z(["src"], ["WP-1/deep"])], ['loosened, "accepted" -> "accepted"', 'entry "src": allows +"WP-1/deep" (dangling)']],
    "unreadable on both sides": [BROKEN, `${BROKEN}more\n`, [/^still unreadable, unreadable, .* -> unreadable, .*$/]],
    "unreadable, then deleted": [BROKEN, null, [/^lifted, unreadable, .* -> no file$/]],
    "unreadable, then without a zone": [BROKEN, [], [/^lifted, unreadable, .* -> "accepted"$/]],
  };
  const text = (one) => (Array.isArray(one) ? adr(one) : one);
  for (const [name, [before, after, [first, ...entries]]] of Object.entries(cases)) {
    // A crossing of another ADR, so that a tightening is decided as well.
    const base = { [G]: adr([z(["lib"], [])]), "docs/epics/WP-1/stories/deep.md/x": "x", "docs/epics/note.md": "x", [Buffer.from("docs/epics/\u042d-1/stories/\u0448\u0430\u0433.md").toString("latin1")]: STORY, ...(before === null ? {} : { [F]: text(before) }) };
    const { of } = show(base, { [F]: text(after), [G]: adr([z(["lib"], ["WP-1"])]) }), from = of("decides", "entry"), at = from.findIndex((line) => line.startsWith(`decides "${F}": `));
    const words = from[at].slice(`decides "${F}": `.length), next = from.findIndex((line, i) => i > at && line.startsWith("decides "));
    if (typeof first === "string") assert.equal(words, first, name); else assert.match(words, first, name);
    assert.deepEqual(from.slice(at + 1, next < 0 ? from.length : next), entries, name);
  }
});

test("a signed decision that is not kept says how, and one returned to the base is still decided", () => {
  const LOOSE = adr([z(["src"], ["WP-1", "WP-2"])]), before = { [F]: adr([z(["src"], ["WP-1"])]) };
  let signer;
  const sign = (m, b, set, parents = [b]) => (signer = m.commit({ parents, set, ...owner("Fence", b) }));
  const changed = show(before, null, (m, b) => m.commit({ parents: [sign(m, b, { [F]: LOOSE })], set: { [F]: adr([z(["src"], ["WP-2"])]) } }));
  assert.deepEqual(changed.of("decides", "verdict"), [`decides "${F}": loosened, "accepted" -> "accepted"; not as it was signed in ${signer}`, "verdict needs a fence signature"]);

  const twice = show(before, null, (m, b) => m.merge(sign(m, b, { [F]: LOOSE }), sign(m, b, { [F]: LOOSE })));
  assert.match(twice.of("decides")[0], /; signed twice, neither signature after the other$/);

  // The base goes on and changes the file, and changes it back.
  const m = memoryHistory(), b = m.commit({ set: { ...START, ...before } }), signed = sign(m, b, { [F]: LOOSE });
  const moved = m.commit({ parents: [m.commit({ parents: [b], set: { [F]: adr([z(["src"], [])]) } })], set: before });
  const stale = read(m, moved, m.merge(signed, moved));
  assert.match(stale.of("decides")[0], new RegExp(`; signed in ${signed} before the base changed what it decides$`));
  // What is signed again is the same tree, by an empty commit.
  assert.equal(read(m, moved, m.commit({ parents: [m.merge(signed, moved)], ...owner("Fence", moved) })).text.split("\n")[1], "verdict passed");

  // One half of a signed move put back.
  const half = show({ [F]: adr([z(["src/a", "src/b"], [])]) }, null, (m, b) => {
    const moved = sign(m, b, { [F]: adr([z(["src/b"], [])]), [G]: adr([z(["src/a"], [])]) });
    return m.commit({ parents: [moved], set: { [G]: null } });
  });
  assert.deepEqual(half.of("decides").map((line) => line.replace(/ in [0-9a-f]+$/, "")).sort(), [
    `decides "${F}": loosened, "accepted" -> "accepted"`, `decides "${G}": as the base has it, no file -> no file; not as it was signed`]);
  const settled = show({ [F]: adr([z(["src"], [])], "proposed") }, null, (m, b) =>
    m.commit({ parents: [sign(m, b, { [F]: adr([z(["src"], [])]) })], set: { [F]: adr([z(["src"], ["WP-2"])], "proposed") } }));
  assert.match(settled.of("decides")[0], /: no zone either side, "proposed" -> "proposed"; not as/);
});

test("a decision that holds leaves an approval to sign, which says whose the change is", () => {
  const LOOSE = adr([z(["src"], ["WP-1", "WP-2"])]), WHOLE = adr([z(["docs/adr"], [])]);
  const held = show({ [F]: adr([z(["src"], ["WP-1"])]) }, null, (m, b) =>
    m.commit({ parents: [m.commit({ parents: [b], set: { [F]: LOOSE }, ...owner("Fence", b) })], set: { "src/a": "2" } }));
  assert.deepEqual(held.of("decides", "approves", "verdict"), [`approves "src/a": ${F}, "settled"; allow: WP-1; changed for no single story`, "verdict needs an approval"]);
  assert.deepEqual([held.names("other"), held.names("file")], [[F], ["src/a"]]);

  // A story is allowed where every zone over the path takes it, not where one does.
  const crossed = show({ [F]: adr([z(["src"], ["WP-1"])]), [G]: adr([z(["src/a"], ["WP-2"])]) }, null, (m, b) => m.commit({ parents: [b], set: { "src/a": "2" }, ...by("WP-1/s") }));
  assert.deepEqual(crossed.of("approves"), [`approves "src/a": ${F}, "settled"; allow: WP-1; and ${G}, "settled"; allow: WP-2; changed for "WP-1/s" (not allowed)`]);

  // The owner's own fence commit under the zone of another ADR, and what a merge made of it.
  let fence;
  const signed = (m, b) => (fence = m.commit({ parents: [b], set: { [INDEX]: "rows", [G]: adr([z(["lib"], [])]) }, ...owner("Fence", b) }));
  const own = show({ [F]: WHOLE }, null, (m, b) => m.commit({ parents: [signed(m, b)], set: { "docs/adr/new.md": "x" } }));
  assert.deepEqual(own.of("approves").filter((line) => line.includes(INDEX)), [`approves "${INDEX}": ${F}, "settled"; allow: nobody; changed by the fence commit ${fence}`]);
  const since = show({ [F]: WHOLE }, null, (m, b) => m.merge(signed(m, b), m.commit({ parents: [b], set: { "lib/c": "2" } }), { set: { [INDEX]: "other rows" } }));
  assert.deepEqual(since.of("approves").filter((line) => line.includes(INDEX)), [`approves "${INDEX}": ${F}, "settled"; allow: nobody; changed by the fence commit ${fence} (changed since)`]);
  // His own merge is his decision as well, and an agent's merge is nobody's.
  const [his, theirs] = [owner, () => ({})].map((kind) => show({ [F]: WHOLE }, null, (m, b) => {
    fence = m.merge(m.commit({ parents: [b] }), m.commit({ parents: [b] }), { set: { [INDEX]: "rows", [G]: adr([z(["lib"], [])]) }, ...kind("Fence", b) });
    return m.commit({ parents: [fence], set: { "docs/adr/new.md": "x" } });
  }).of("approves").find((line) => line.includes(INDEX)));
  assert.ok(his.includes("; changed by the fence commit "), his);
  assert.ok(theirs.endsWith("; changed in a merge alone"), theirs);
  const merged = show({ [F]: WHOLE }, null, (m, b) => m.merge(m.commit({ parents: [b] }), m.commit({ parents: [b], set: { "lib/c": "2" } }), { set: { [INDEX]: "3" } }));
  assert.deepEqual(merged.of("approves"), [`approves "${INDEX}": ${F}, "settled"; allow: nobody; changed in a merge alone`]);
  // A fence commit may settle a zone's path, which then has its line in that review.
  const both = show({ [F]: WHOLE }, { [INDEX]: "prose", [G]: adr([z(["lib"], [])]) });
  assert.deepEqual([both.names("approves").sort(), both.of("leaves"), both.of("verdict")], [[INDEX, G].sort(), [], ["verdict needs a fence signature"]]);
});

test("no signature is offered over a file that has to be repaired", () => {
  const key = makeKey("ssh-ed25519").line, KEYS = ".github/waypost/allowed_signers", PIN = ".github/waypost/pin", audit = { [KEYS]: `${key}\n`, [PIN]: "p" };
  const only = (said) => { assert.deepEqual([said.verdict, said.of("verdict"), said.of("file", "other", "sign", "decides")], [4, ["verdict no signature settles this: repair the file"], []]); return said.of("repair"); };
  const zoned = { [F]: adr([z(["src"], [])]) };
  assert.deepEqual(only(show(zoned, { [G]: BROKEN, "src/a": "2" })), [`repair "${G}": protect is not a JSON list on one line`]);
  for (const [set, reason] of [[{ [KEYS]: null }, "it is not there, or no file"], [{ [KEYS]: { mode: "120000", content: `${key}\n` } }, "it is not there, or no file"],
    [{ [KEYS]: "# none\n" }, "it holds no key"], [{ [KEYS]: key }, "the list of signers does not end in a line feed"], [{ [KEYS]: `${key}\nx\n` }, "line 2 of the list of signers is no key line"]]) {
    // With nothing else to refuse, and beside a change the owner could sign.
    for (const more of [{}, { "src/a": "2" }]) assert.deepEqual(only(show({ ...zoned, ...audit }, { ...set, ...more })).at(-1), `repair "${KEYS}": ${reason}`);
  }
  // Nothing in the base makes the list the owner's, and still it would stop every run.
  assert.deepEqual(only(show({}, { [KEYS]: "x\n" })), [`repair "${KEYS}": line 1 of the list of signers is no key line`]);
  // Any one file of the audit without the list.
  for (const path of [".github/workflows/scope-audit.yml", PIN, ".github/waypost/pin.mjs"]) assert.deepEqual(only(show({}, { [path]: "x" })), [`repair "${KEYS}": it is not there, or no file`], path);
  // The audit is off, or removed whole: its keys stop no run.
  assert.equal(show({}, { "lib/c": "2" }).verdict, 0);
  assert.equal(show({ ...audit }, { [KEYS]: null, [PIN]: null }).of("repair").length, 0);
  // A list git cannot give is no answer, not a file to repair.
  const { m, b, h } = show(audit, { "lib/c": "2" }), id = m.history.tree(h).get(KEYS).split(" ")[1];
  const blobs = (ids, take) => { if (ids.includes(id)) throw new Error("git failed"); return m.history.blobs(ids, take); };
  assert.throws(() => read(m, b, h, { ...m.history, blobs }), /git failed/);
});

test("the warnings stand in one order, before the changes and again before the signing line", () => {
  let odd;
  const PIN = ".github/waypost/pin", KEYS = ".github/waypost/allowed_signers", keys = `${makeKey("ssh-ed25519").line}\n`;
  const said = show({ [F]: adr([z(["src"], [])]), [PIN]: "p", [KEYS]: keys }, null, (m, b) => {
    odd = m.commit({ parents: [b], set: { "src/a": "2" }, ...owner("Approval", b, "54321") });
    return m.commit({ parents: [odd], set: { [PIN]: null, ".github/workflows/ci.yml": "x", "lib/.gitattributes": "* -diff", ".gitmodules": "x" } });
  });
  const warnings = said.of("warning");
  assert.deepEqual(warnings.slice(0, 5), warnings.slice(5));
  for (const [i, words] of [`warning commit ${odd} has a signature's trailers and counts as an ordinary commit`, 'warning "lib/.gitattributes" changes what git shows of other files',
    'warning ".gitmodules" changes what git shows', "warning a workflow file differs from the default branch's", `warning ${PIN} is deleted`].entries()) assert.ok(warnings[i].startsWith(words), warnings[i]);
  assert.deepEqual(said.lines.slice(-7, -6), ["verdict needs an approval"]);
  // One that counts is no matter for a warning, whatever its form.
  const counts = show({ [F]: adr([z(["src"], [])]) }, null, (m, b) => m.commit({ parents: [m.commit({ parents: [b], ...owner("Approval", b) })], set: { "src/a": "2" } }));
  assert.deepEqual(counts.of("warning"), []);
  for (const name of [".GitAttributes", "lib/.GITMODULES"]) assert.match(show({ [F]: adr([z(["src"], [])]) }, { "src/a": "2", [name]: "x" }).of("warning")[0], /changes what git shows of other files/, name);
  const unsigned = show({ [F]: adr([z(["src"], [])]) }, null, (m, b) => m.commit({ parents: [b], set: { [F]: adr([z(["src"], ["WP-1"])]) }, trailers: [["waypost-scope-fence", "yes"]] }));
  assert.equal(unsigned.of("warning").length, 2);
});

test("a head whose workflow files differ is not pushed", () => {
  const zoned = { [F]: adr([z(["src"], [])]), ".github/workflows/ci.yml": "x", ".github/actions/a.yml": "x" }, link = { mode: "120000", content: "x" };
  const push = (set, before = {}) => { const said = show({ ...zoned, ...before }, { "src/a": "2", ...set }); assert.equal(said.of("warning").length, said.lines.at(-1).endsWith("push=no") ? 2 : 0); return said.lines.at(-1).split(" ").at(-1); };
  const long = (name) => Buffer.from(name).toString("latin1");
  // A fork's branch is no way out for a name that is only like the folder's: the recipe finds no difference there.
  const words = (set) => show(zoned, { "src/a": "2", ...set }).of("warning")[0];
  for (const set of [{ ".github/Workflows/x.yml": "y" }, { ".GitHub/x": "y" }]) assert.match(words(set), /^warning a name that some disks take for \.github\/workflows differs .*: the agent reverts it, or the owner commits the change as owner content$/);
  for (const more of [{}, { ".GitHub/x": "y" }]) assert.match(words({ ".github/workflows/ci.yml": "y", ...more }), /^warning a workflow file differs .*: the agent reverts the file, a fork's own branch takes the signature, or the owner commits/);
  for (const set of [{ ".github/workflows/ci.yml": "y" }, { ".github/workflows/ci.yml": null }, { ".github/workflows/ci.yml": null, ".github/workflows": link },
    { ".github/workflows/ci.yml": null, ".github/actions/a.yml": null, ".github": link }, { ".github/Workflows/x.yml": "y" }, { [long(".github/workflow\u017f/x.yml")]: "y" }, { ".GitHub/x": "y" }, { ".github/workflows/\xff.yml": "y" }]) {
    assert.equal(push(set), "push=no", JSON.stringify(set));
  }
  // The folder itself may become a link to one that has workflows.
  const links = show({ [F]: zoned[F], ".github/actions/a.yml": "x" }, { "src/a": "2", ".github/actions/a.yml": null, ".github": link });
  assert.match(links.lines.at(-1), / push=no$/);
  for (const [set, before] of [[{}], [{ ".github/actions/a.yml": "y" }], [{ "lib/.github/workflows/x.yml": "y" }], [{ [long(".github/work\u017flows/x.yml")]: "y" }], [{}, { ".GitHub/x": "y", ".github/Workflows/x.yml": "y" }]]) {
    assert.equal(push(set, before), "push=yes", JSON.stringify(set));
  }
});

test("nothing an agent wrote reads as the audit's words", () => {
  const WORDS = 'x"; allow: WP-1; changed for "WP-1/s" (allowed)', ESCAPED = WORDS.replaceAll('"', '\\"');
  const line = (before, set, word, options) => show(before, null, (m, b) => m.commit({ parents: [b], set, ...options })).of(word)[0];
  const change = { "src/a": "2" };
  assert.equal(line({ [F]: adr([z(["src"], ["WP-2"], WORDS)]) }, change, "approves"), `approves "src/a": ${F}, "${ESCAPED}"; allow: WP-2; changed for no single story`);
  assert.equal(line({ [F]: adr([z(["src"], [WORDS, "nobody"])]) }, change, "approves"), `approves "src/a": ${F}, "settled"; allow: "${ESCAPED}", "nobody"; changed for no single story`);
  const name = 'docs/adr/a.md, "w"; allow: WP-1.md';
  assert.equal(line({ [name]: adr([z(["src"], ["WP-2"])]) }, change, "approves"), 'approves "src/a": "docs/adr/a.md, \\"w\\"; allow: WP-1.md", "settled"; allow: WP-2; changed for no single story');
  assert.match(line({ [F]: adr([z(["src"], ["WP-1"])]) }, change, "approves", by('WP-1/s" (allowed)')), /; changed for "WP-1\/s\\" \(allowed\)" \(not allowed\)$/);
  assert.match(line({ [name]: BROKEN }, change, "approves"), /^approves "src\/a": "docs\/adr\/a\.md, \\"w\\"; allow: WP-1\.md", which cannot be read \(.*\) and so is a zone over every path; changed/);
  // The reader's error, a path and a status, with what moves a cursor.
  const evil = 'src/\u001b[2K\r" -> "proposed';
  const wrong = line({ [F]: adr([z([evil], [])]) }, { [F]: adr([z(["src"], [])], 'accepted" -> "x') }, "decides");
  assert.match(wrong, /^decides "docs\/adr\/f\.md": lifted, unreadable, a zone over every path \("src\/\\u\{1b\}\[2K\\u\{d\}\\" -> \\"proposed" in paths: [^"]*\) -> "accepted\\" -> \\"x"$/);
  const raw = { 'src/\n"\u0085': "2" }, zoned = { [F]: adr([z(["src"], [])]) };
  assert.match(line(zoned, raw, "file"), / "src\/\\u\{a\}\\"\\x\{85\}"$/);
  assert.equal(line(zoned, raw, "approves"), 'approves "src/\\u{a}\\"\\x{85}": a path not valid UTF-8 lies in every zone; changed for no single story');
  // A `why` far over what doctor allows, once for each of many paths.
  const many = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`src/${i}`, "2"])), long = show({ [F]: adr([z(["src"], [], "\u00e9".repeat(450000))]) }, many);
  assert.equal(long.of("approves").length, 80);
  assert.ok(long.of("approves").every((one) => one.includes(`"${"\\u{e9}".repeat(160)}" (449840 more characters); allow: nobody`)));
});

test("a change too long to read gives its sizes and digests, and one without text its ids", () => {
  const MIB = 1024 * 1024, sum = (text) => createHash("sha256").update(text).digest("hex"), none = "0".repeat(64);
  const over = "a".repeat(MIB + 1), edge = "b".repeat(MIB), gitlink = { mode: "160000", content: "c" };
  const m = memoryHistory(), b = m.commit({ set: { [F]: adr([z(["src"], [])]), "src/mode": over, "src/bit": "1", "src/gone": over, "src/edge": edge, "src/link": gitlink, "src/empty": "" } });
  const h = m.commit({ parents: [b], set: { "src/mode": { mode: "100755", content: over }, "src/bit": { mode: "100755", content: "1" }, "src/gone": null, "src/edge": "2", "src/link": { mode: "160000", content: "d" }, "src/empty": null, "src/new": over, "src/long": "3", "src/void": "" } });
  // Git's answer: nothing for an empty file, and for src/long one line of `length`
  // characters once escaped.
  const text = (id) => (id === null ? "" : m.history.blobs([id], String).get(id));
  const long = (length) => Buffer.from(`+${"\u00e9".repeat(Math.floor((length - 2) / 6))}${"x".repeat((length - 2) % 6)}\n`);
  const diffs = (length) => (pairs) => pairs.map(([was, is]) => (text(was) === text(is) ? undefined : text(is) === "3" ? long(length) : Buffer.from("@@ -1 +1 @@\n")));
  const said = read(m, b, h, { ...m.history, diffs: diffs(MIB + 1) }), sized = (name) => said.of("unshown").find((line) => line.endsWith(`"src/${name}"`)).split(" ").slice(5, 9);
  assert.deepEqual(said.names("unshown").sort(), ["src/gone", "src/long", "src/new"]);
  assert.deepEqual(sized("gone"), [String(MIB + 1), "0", sum(over), none]);
  assert.deepEqual(sized("new"), ["0", String(MIB + 1), none, sum(over)]);
  assert.deepEqual(sized("long"), ["0", "1", none, sum("3")]);
  // Only src/edge has text: the others change a mode or an id alone, or are empty.
  assert.equal(said.lines.filter((line) => line.startsWith("@@")).length, 1);
  assert.deepEqual(said.names("file").sort(), ["src/bit", "src/edge", "src/empty", "src/link", "src/mode", "src/void"]);
  assert.match(said.of("file").find((line) => line.includes("src/mode")), /^file 100644 100755 ([0-9a-f]{40}) \1 /);
  assert.match(said.of("file").find((line) => line.includes("src/link")), /^file 160000 160000 /);
  // An absent side has as many zeros as the repository's ids have digits.
  for (const digits of [40, 64]) assert.equal(changeOf("p", new Map(), new Map([["p", `100644 ${"1".repeat(digits)}`]])).line, `000000 100644 ${"0".repeat(digits)} ${"1".repeat(digits)}`);
  const fits = read(m, b, h, { ...m.history, diffs: diffs(MIB) });
  assert.ok(fits.names("file").includes("src/long"));
});

test("two different files whose diff comes back empty stop the run", () => {
  const { m, b, h } = show({ [F]: adr([z(["src"], [])]) }, { "src/a": "2" });
  for (const text of ["2", ""]) {
    const { m, b, h } = show({ [F]: adr([z(["src"], [])]) }, { "src/a": text });
    assert.throws(() => read(m, b, h, { ...m.history, diffs: (pairs) => pairs.map(() => undefined) }), /the change of "src\/a" comes out empty/);
  }
  assert.throws(() => read(m, b, h, { ...m.history, diffs: () => { throw new Error("git failed"); } }), /git failed/);
});

test("R5: a review reads by batches, each commit's tree once, and is none when it is too long", () => {
  const paths = Array.from({ length: 150 }, (_, i) => `docs/adr/note-${i}.md`), all = (text) => Object.fromEntries(paths.map((path) => [path, `${text} ${path}`]));
  const { m, b, h } = show({ [F]: adr([z(["docs/adr"], [])]) }, null, (m, b) => {
    const fence = m.commit({ parents: [b], set: all("1"), ...owner("Fence", b) });
    return m.commit({ parents: [fence], set: { ...all("2"), "docs/adr/z.md": "x" } });
  });
  const trees = [], batches = [];
  const history = { ...m.history, tree: (id) => { trees.push(id); return m.history.tree(id); }, diffs: (pairs) => { batches.push(pairs.length); return m.history.diffs(pairs); } };
  assert.equal(read(m, b, h, history).of("approves").filter((line) => line.includes("(changed since)")).length, 150);
  assert.deepEqual(batches, [64, 64, 23]);
  assert.equal(new Set(trees).size, trees.length);

  // One file under very many names is read and compared once.
  batches.length = 0;
  const copies = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`src/${i}`, "one text"])), same = show({ [F]: adr([z(["src"], [])]) }, copies);
  assert.equal(read(same.m, same.b, same.h, { ...same.m.history, diffs: history.diffs }).of("file").length, 300);
  assert.equal(batches.reduce((a, b) => a + b), 1);

  // 3 MiB of text for each batch of 64 paths of 1 KiB of file.
  batches.length = 0;
  const wide = Object.fromEntries(Array.from({ length: 64 * 40 }, (_, i) => [`src/${i}`, `${i}`])), long = Buffer.from(`+${"\u00e9".repeat(8 * 1024)}\n`);
  const big = show({ [F]: adr([z(["src"], [])]) }, wide), diffs = (pairs) => { batches.push(pairs.length); return pairs.map(() => long); };
  assert.equal(ask(big.m, big.b, big.h, { ...big.m.history, diffs }), null);
  assert.ok(batches.length === 22, String(batches.length));

  // The limit itself fits, and one byte more does not.
  const MIB = 1024 * 1024, full = show({ [F]: adr([z(["src"], [])]) }, Object.fromEntries(Array.from({ length: 70 }, (_, i) => [`src/${i}`, `${i}`])));
  const sized = (size) => { let rest = size; return { ...full.m.history, diffs: (pairs) => pairs.map(() => { const n = Math.min(MIB, Math.max(2, rest)); rest -= n; return Buffer.from(`+${"x".repeat(n - 2)}\n`); }) }; };
  const bytesIn = (size) => ask(full.m, full.b, full.h, sized(size))?.body.slice(1).reduce((sum, one) => sum + one.length, 0) ?? null;
  const frame = bytesIn(0) - 70 * 2, room = 64 * MIB - frame - 6 * 2;
  assert.deepEqual([bytesIn(room), bytesIn(room + 1)], [64 * MIB, null]);

  // An ADR of many entries by many names has a summary of its own size.
  const list = (n, of) => Array.from({ length: n }, (_, i) => `${of}-${i}`);
  const square = memoryHistory(), before = square.commit({ set: { [F]: adr([z(list(3000, "src"), [])]) } });
  assert.equal(ask(square, before, square.commit({ parents: [before], set: { [F]: adr([z(list(3000, "src"), list(3000, "WP"))]) } })), null);
});

test("an ADR of very many zones, entries and names is reviewed as it is read", () => {
  // All names under the same zones get one list, so what is worked out from it is worked out once.
  const zones = [{ paths: null }, { paths: ["src", "lib/A"] }, { paths: ["src/a", "SRC"] }, { paths: ["src/a/b", "src/a/b"] }], over = coverOf(zones);
  const at = (name) => zonesOfCover(over(name)).map((zone) => zones.indexOf(zone));
  assert.deepEqual(["x", "", "src", "srcs/a", "src/a", "src/ab", "src/a/b/c", "lib", "lib/a/x"].map(at), [[0], [0], [0, 1, 2], [0], [0, 1, 2], [0, 1, 2], [0, 1, 2, 3], [0], [0, 1]]);
  assert.ok(over("src/x") === over("src/a/y") && over("lib") === over("y"));
  const apart = coverOf([{ paths: ["src", "lib"] }]);
  assert.ok(apart("src/x") === apart("lib") && apart("src") !== apart("x"));

  // Each vault has its own epics, one inside another too.
  const paths = ["epics/A/epic.md", "docs/epics/B/stories/s.md", "docs/epics/B/stories/s.txt", "docs/epics/C/epics/D/x", "my-epics/E/x", "docs/epics/F"];
  const isName = namesIn(new Map(paths.map((path) => [path, ""]))), asked = ["A", "B", "B/s", "B/s.txt", "B/s/x", "B/stories/s", "C", "D", "E", "F", "", "/", "epics"];
  assert.deepEqual(["", "docs/", "docs/epics/C/", "none/"].map((vault) => asked.filter((name) => isName(vault, name))), [["A"], ["B", "B/s", "C"], ["D"], []]);

  // Close to 1 MiB of each: names by entries, zones by entries, entries alone. One
  // step for each pair would take minutes.
  const list = (n, of) => Array.from({ length: n }, (_, i) => `${of}${i}`), from = performance.now();
  for (const protect of [[z(["a"], list(50000, "W")), z(["a", ...list(40000, "a/")], [])], [...list(12000, "").map(() => z(["a"], [], "")), z(list(40000, "a/"), [])], [z(list(90000, "p"), [])]]) {
    const said = show({ [F]: adr([z(["src"], [])]) }, { [G]: adr(protect) }), entries = new Set(protect.flatMap(({ paths }) => paths)).size;
    assert.equal(said.of("entry").filter((line) => line.endsWith(": newly protected, allows nobody")).length, entries);
  }
  // Zones on one another, as an accepted ADR takes them without a signature: with the
  // same names, with nobody, with a story of each and all under one epic. Taking them
  // out is the owner's way back, and so is what is left of one name.
  const base = z(["src"], []), piled = (n, m, allow) => [base, ...list(n, "").map((i) => z(["a"], allow(i), "")), ...list(m, "a/").map((path, i) => z([path], allow(i), ""))];
  for (const [protect, words] of [
    [piled(3000, 3000, () => ["W"]), 'unprotected by this ADR -"W" (dangling)'],
    [piled(6000, 6000, () => []), "unprotected by this ADR"],
    [[...piled(4000, 0, (i) => ["W", `x${i}`]), z(["a"], list(20000, "W/"))], null],
    [[base, z(["a"], list(30000, "W/")), ...list(9000, "a/").map((path) => z([path], ["none"], ""))], "unprotected by this ADR"],
  ]) {
    const said = show({ [F]: adr(protect) }, { [F]: adr([base]) }), entry = said.of("entry").at(-1);
    assert.equal(said.verdict, 4);
    if (words) assert.ok(entry.endsWith(`: ${words}`), entry);
    else assert.equal(entry.match(/ -"W\/[0-9]+" \(dangling\)/g).length, 20000);
  }
  assert.ok(performance.now() - from < 60000);
});

test("an entry lets in the names that all its zones take, however they lie", () => {
  const next = randomFrom(11), some = (n, list) => Array.from({ length: next(n) }, () => list[next(list.length)]), takes = (allow, name) => allow.includes(name) || allow.includes(name.split("/")[0]);
  const zones = () => Array.from({ length: next(6) }, () => z(["a", "a/b", "a/b/c", "A/d", "b"].filter(() => next(2)).concat("a/x"), some(5, ["E", "E/1", "E/2", "V", "V/1", "W/1"])));
  const over = (list, entry) => list.filter(({ paths }) => paths.some((path) => `${entry}/`.toLowerCase().startsWith(`${path}/`.toLowerCase())));
  const taken = (list, entry) => { const here = over(list, entry); return new Set(here.flatMap(({ allow }) => allow).filter((name) => here.every(({ allow }) => takes(allow, name)))); };
  let seen = 0;
  for (let i = 0; i < 400; i++) {
    const [was, is] = [zones(), zones()], { of } = show({ [F]: adr([z(["src"], []), ...was]) }, { [F]: adr([...is, z(["q"], [])]) });
    for (const line of of("entry")) {
      const [, entry, said] = /^entry "([^"]+)":(.*)$/.exec(line), [old, now] = [was, is].map((list) => taken(list, entry));
      if (entry === "src" || entry === "q") continue;
      const names = (sign) => [...said.matchAll(/ ([+-]?)"([^"]+)"/g)].filter((one) => one[1] === sign).map((one) => one[2]).sort();
      assert.deepEqual([names(""), names("+"), names("-")], [[...now].filter((one) => old.has(one)), [...now].filter((one) => !old.has(one)), [...old].filter((one) => !now.has(one))].map((one) => one.sort()), line);
      seen += now.size + old.size;
    }
  }
  assert.ok(seen > 1000, `${seen}`);
});

test("a commit that has landed is named by its tree, with the way on without it", () => {
  const m = memoryHistory(), b0 = m.commit({ set: { ...START, [F]: adr([z(["src"], ["WP-1"])]) } });
  const one = m.commit({ parents: [b0], set: { "src/a": "2" } }), approved = m.commit({ parents: [one], ...owner("Approval", b0) });
  const squash = m.commit({ parents: [b0], tree: one }), next = m.commit({ parents: [approved], set: { "src/b": "2" }, ...by("WP-1/s") }), last = m.commit({ parents: [next], set: { "src/a": "3" }, ...by("WP-1/s") });
  const landed = (id, kept) => `warning the changes this review shows are not in the base, though commit ${id} has landed already, as ${squash}; to go on without it: git switch -c <new> ${squash}${kept.length ? ` && git cherry-pick --empty=drop ${kept.join(" ")}` : ""}`;
  // The signature stands on the landed tree too, and is the newest such commit.
  assert.deepEqual(read(m, squash, m.merge(last, squash)).of("warning")[0], landed(approved, [next, last]));
  // Of what came after, no merge, no empty commit and no signature is carried over.
  const empty = m.commit({ parents: [last] }), signed = m.commit({ parents: [empty], set: { [INDEX]: "rows" }, ...owner("Fence", b0) });
  const side = m.commit({ parents: [b0], set: { "lib/c": "2" } }), joined = m.merge(signed, side);
  assert.equal(read(m, squash, m.merge(joined, squash)).of("warning")[0], landed(approved, [next, last, side]));
  // Nor is a signature that changes nothing, or trailers in other letters.
  const twice = ["Approval", "Fence"].reduce((id, kind) => m.commit({ parents: [id], ...owner(kind, b0) }), last);
  const small = m.commit({ parents: [twice], set: { "lib/c": "3" }, trailers: [["waypost-scope-approval", "yes"]] });
  assert.equal(read(m, squash, m.merge(small, squash)).of("warning")[1], landed(approved, [next, last]));
  // With nothing after it there is nothing to pick.
  assert.equal(read(m, squash, m.merge(approved, squash, { set: { "src/a": "4" } })).of("warning")[0], landed(approved, []));

  // A commit that has the fork point's own tree, one of a branch that never landed, and a run that passes.
  const other = m.commit({ parents: [b0], set: { "lib/c": "2" } }), blank = m.commit({ parents: [b0] });
  for (const head of [m.commit({ parents: [blank], set: { "src/a": "2" } }), one]) assert.deepEqual(read(m, other, m.merge(head, other)).of("warning"), []);
  // A range that grew from a commit off the base's own line has no step to look above.
  const branch = m.commit({ parents: [b0], set: { "lib/c": "5" } }), line = m.commit({ parents: [m.merge(squash, branch)], tree: one });
  const grown = m.commit({ parents: [m.commit({ parents: [branch], tree: one })], set: { "src/a": "7" } });
  assert.deepEqual(read(m, line, m.merge(grown, line, { set: { "src/a": "7" } })).of("warning"), []);
  // A commit may name one parent any number of times.
  const wide = m.commit({ parents: Array(150000).fill(one) }), above = m.commit({ parents: [wide], set: { "docs/adr/n.md": "x" }, ...owner("Fence", b0) });
  assert.deepEqual(read(m, squash, m.merge(m.commit({ parents: [above], set: { "src/a": "3" } }), squash)).of("warning").length, 2);
  const passed = read(m, squash, m.merge(m.commit({ parents: [one], set: { "lib/c": "9" } }), squash));
  assert.deepEqual([passed.verdict, passed.of("warning")], [0, []]);
});
