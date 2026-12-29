// The scope rule on in-memory histories: the cases the scope ADR's Acceptance
// names. In a verdict "zone src/auth/x.js" is a refusal of that kind on that path.
import test from "node:test";
import assert from "node:assert/strict";
import { judge } from "../scripts/audit/rule.mjs";
import { ownerForm, storyOf } from "../scripts/audit/forms.mjs";
import { memoryHistory } from "./helpers/scope-memory.mjs";

const X = "src/auth/x.js", Y = "src/auth/y.js";
const AUTH = "docs/adr/auth.md", NEXT = "docs/adr/next.md", INDEX = "docs/adr/README.md";
const REPO = "12345";
const adr = (status, ...zones) => `---\ntype: adr\nstatus: ${status}\nprotect: ${JSON.stringify(zones)}\n---\n# ADR\n`;
const zone = (paths, allow = [], why = "settled") => ({ paths: [paths].flat(), allow, why });
const story = (status = "planned") => `---\ntype: story\nstatus: ${status}\n---\n`;
const ACCEPTED = adr("accepted", zone("src/auth", ["WP-1"]));

function repository(files = {}) {
  const memory = memoryHistory();
  const { commit, merge } = memory;
  const root = commit({ set: {
    [X]: "x0", [Y]: "y0", "lib/a.js": "a0", [AUTH]: ACCEPTED, [INDEX]: "index 0", "docs/graph.md": "graph 0",
    "docs/epics/WP-1/stories/a.md": story("in-progress"), "docs/epics/WP-1/stories/done.md": story("done"),
    "docs/epics/WP-2/stories/b.md": story(), ...files,
  } });
  // on(parent, changes, story): an agent's commit.
  const on = (parent, set, by = null) => commit({ parents: [parent].flat(), set, trailers: by ? [["Waypost-Story", by]] : [] });
  const owner = (kind) => (parent, base, { set = {}, signed = true, id = REPO, extra = [], ...rest } = {}) => commit({
    parents: [parent].flat(), set, signed, ...rest,
    trailers: [[`Waypost-Scope-${kind}`, "yes"], ["Waypost-Scope-Base", base], ["Waypost-Scope-Repository", id], ...extra],
  });
  const verdict = (base, head, options = { signed: memory.signed, repository: REPO }) =>
    judge({ history: memory.history, base, head, ...options }).map((r) => `${r.kind} ${r.path}`).sort();
  const pass = (base, head, what) => assert.deepEqual(verdict(base, head), [], what);
  const refuse = (base, head, expected, what) => assert.deepEqual(verdict(base, head), [expected].flat().sort(), what);
  return { ...memory, commit, merge, root, on, approve: owner("Approval"), fence: owner("Fence"), verdict, pass, refuse };
}
const A = "WP-1/a";

test("a zone path needs an allowed story, a path outside needs nothing", () => {
  const { root, on, pass, refuse } = repository();
  pass(root, root);
  pass(root, on(root, { "lib/a.js": "a1", "src/authx/a.js": "1", "docs/new.md": "1" }));
  pass(root, on(root, { [X]: "x1" }, A));
  refuse(root, on(root, { [X]: "x1" }), `zone ${X}`);
  refuse(root, on(root, { [X]: "x1" }, "WP-2/b"), `zone ${X}`);
  refuse(root, on(root, { [X]: null }), `zone ${X}`);
  refuse(root, on(root, { "SRC/Auth/new.js": "1" }), "zone SRC/Auth/new.js");
  refuse(root, on(root, { [X]: { mode: "100755", content: "x0" } }), `zone ${X}`, "a mode-only change");
});

test("allow names an epic or one story", () => {
  const { root, on, pass, refuse } = repository({ [AUTH]: adr("accepted", zone("src/auth", ["WP-2/b"])) });
  pass(root, on(root, { [X]: "x1" }, "WP-2/b"));
  refuse(root, on(root, { [X]: "x1" }, A), `zone ${X}`);
});

test("overlapping zones need the allow of each", () => {
  const { root, on, approve, pass, refuse } = repository({
    [NEXT]: adr("accepted", zone(X, ["WP-2", A])),
    "other/adr/o.md": adr("accepted", zone(Y, ["WP-1"])), // WP-1 has no story in that vault
  });
  pass(root, on(root, { [X]: "x1" }, A));
  refuse(root, on(root, { [X]: "x1" }, "WP-2/b"), `zone ${X}`);
  const both = on(root, { [Y]: "y1" }, A);
  refuse(root, both, `zone ${Y}`);
  pass(root, approve(both, root));
});

test("a vault at the repository root, and the views of the base's vaults", () => {
  const { root, on, pass, refuse } = repository({
    "adr/r.md": adr("accepted", zone(["docs", "graph.md", "new"], ["WP-9"])), "epics/WP-9/stories/s.md": story(), "graph.md": "0",
  });
  pass(root, on(root, { "graph.md": "1", "kanban.md": "1", "docs/graph.md": "1", "docs/code-map.md": "1" }));
  refuse(root, on(root, { [INDEX]: "prose" }), `zone ${INDEX}`);
  pass(root, on(root, { [INDEX]: "prose" }, "WP-9/s"));
  refuse(root, on(root, { "new/adr/n.md": adr("proposed"), "new/graph.md": "1" }), ["zone new/adr/n.md", "zone new/graph.md"]);
});

test("the story must be one, open and on the base", () => {
  const { root, on, commit, merge, pass, refuse } = repository();
  const twice = (...keys) => commit({ parents: [root], set: { [X]: "x1" }, trailers: keys.map((key) => [key, A]) });
  pass(root, twice("waypost-story"));
  refuse(root, twice("Waypost-Story", "waypost-story"), `zone ${X}`);
  refuse(root, on(root, { [X]: "x1" }, "WP-1/done"), `zone ${X}`);
  refuse(root, on(root, { [X]: "x1" }, "WP-1/absent"), `zone ${X}`);
  refuse(root, on(root, { [X]: "x1" }, "WP-1"), `zone ${X}`);
  const added = on(root, { "docs/epics/WP-1/stories/new.md": story() });
  const used = on(added, { [X]: "x1" }, "WP-1/new");
  refuse(root, used, `zone ${X}`);
  pass(added, used);
  const closed = on(root, { "docs/epics/WP-1/stories/a.md": story("done") });
  const branch = on(root, { [X]: "x1" }, A);
  refuse(closed, merge(branch, closed), `zone ${X}`);
  // A path is git's bytes, a story's name is text.
  const accented = repository({ [NEXT]: adr("accepted", zone("lib", ["caf\u00e9"])), "docs/epics/caf\u00c3\u00a9/stories/x.md": story() });
  accented.pass(accented.root, accented.on(accented.root, { "lib/a.js": "a1" }, "caf\u00e9/x"));
});

test("every ordinary commit that touches the path counts", () => {
  const { root, on, merge, commit, pass, refuse } = repository();
  const allowed = on(root, { [X]: "x1" }, A);
  refuse(root, on(allowed, { [X]: "x2" }), `zone ${X}`);
  refuse(root, on(on(allowed, { [X]: "x0" }, A), { [X]: "x2" }), `zone ${X}`);
  refuse(root, on(allowed, { [X]: null, "lib/x.js": "x1" }), `zone ${X}`);
  pass(root, on(on(root, { [X]: "x1" }), { [X]: "x0" }), "no net change");
  const other = on(root, { [X]: "x9" });
  refuse(root, commit({ parents: [root, other], tree: other, trailers: [["Waypost-Story", A]] }), `zone ${X}`);
  refuse(root, merge(allowed, other), `zone ${X}`, "a commit discarded by -s ours");
  const orphan = commit({ set: { [Y]: "y1" }, trailers: [["Waypost-Story", "WP-2/b"]] });
  refuse(root, merge(root, orphan, { take: { [Y]: orphan } }), `zone ${Y}`, "a root commit in the range");
  refuse(root, merge(on(root, { [Y]: "y1" }, A), orphan, { take: { [Y]: orphan } }), `zone ${Y}`, "beside an allowed one");
});

test("a merge adds no basis of its own", () => {
  const { root, on, commit, merge, pass, refuse } = repository();
  const moved = on(root, { [X]: "x1", "lib/a.js": "a1" }, A);
  const branch = on(root, { "lib/b.js": "1" });
  refuse(moved, commit({ parents: [branch, moved], take: { "lib/a.js": moved } }), `zone ${X}`, "-s ours revert");
  const once = merge(branch, moved);
  pass(moved, once, "update branch");
  const again = on(moved, { [Y]: "y1" }, A);
  pass(again, merge(once, again), "update branch twice");
});

test("a loosening counts only once it has landed", () => {
  const { root, on, fence, pass, refuse } = repository();
  const loose = fence(root, root, { set: { [AUTH]: adr("accepted", zone("src/auth", ["WP-1", "WP-2"])) } });
  const edit = on(loose, { [X]: "x1" }, "WP-2/b");
  refuse(root, edit, `zone ${X}`);
  pass(loose, edit);
});

test("the audit's own zone holds without an ADR, and no ADR opens it", () => {
  const pin = { ".github/waypost/pin": "url x\n", ".github/workflows/ci.yml": "ci" };
  const { root, on, approve, pass, refuse } = repository({ ...pin, [NEXT]: adr("accepted", zone(".github/workflows", ["WP-1"])) });
  for (const path of [".github/workflows/ci.yml", ".github/Workflows/new.yml", ".github/waypost/allowed_signers", ".github/dependabot.yml", ".github/dependabot.yaml"]) {
    refuse(root, on(root, { [path]: "1" }, A), `zone ${path}`);
  }
  pass(root, on(root, { ".github/agents/a.md": "1" }));
  const removed = on(root, { ".github/waypost/pin": null });
  refuse(root, removed, "zone .github/waypost/pin");
  pass(root, approve(removed, root));
  const adopted = repository();
  adopted.pass(adopted.root, adopted.on(adopted.root, pin), "the first pin is not yet judged by itself");
  const bare = repository({ ...pin, [AUTH]: "# no zone\n" });
  for (const path of [".github/workflows/ci.yml", ".github/waypost/allowed_signers"]) {
    bare.refuse(bare.root, bare.on(bare.root, { [path]: "1" }, A), `zone ${path}`, "with no ADR zone at all");
  }
});

test("a fence crossing needs a fence commit, a tightening and a draft need nothing", () => {
  const { root, on, fence, approve, pass, refuse } = repository({ [NEXT]: adr("proposed", zone("lib")) });
  const change = (text, path = AUTH) => on(root, { [path]: text });
  pass(root, change(adr("accepted", zone(["src/auth", "lib"], []))));
  pass(root, change(adr("proposed", zone("bin", ["WP-7"])), NEXT));
  pass(root, change(null, NEXT));
  const loose = adr("accepted", zone("src/auth", ["WP-1", "WP-2"]));
  for (const text of [loose, null, adr("superseded", zone("src/auth", ["WP-1"])), "# plain\n"]) {
    refuse(root, change(text), `crossing ${AUTH}`);
    pass(root, fence(change(text), root), "the owner's empty fence commit on top");
    pass(root, fence(root, root, { set: { [AUTH]: text } }), "the owner's own change");
  }
  refuse(root, change(adr("accepted", zone("lib")), NEXT), `crossing ${NEXT}`);
  refuse(root, on(root, { "docs/adr/new.md": ACCEPTED }), "crossing docs/adr/new.md");
  refuse(root, approve(change(loose), root), `crossing ${AUTH}`, "an approval never covers a crossing");
  refuse(root, fence(change(loose), root, { signed: false }), `crossing ${AUTH}`);
});

test("an unreadable candidate is refused, whoever signs, and in the base closes every path", () => {
  const broken = "---\ntype: adr\nstatus: accepted\nprotect:\n---\n";
  const { root, on, fence, approve, pass, refuse } = repository({ [NEXT]: adr("proposed", zone("lib")) });
  refuse(root, on(root, { [NEXT]: broken }), `unreadable ${NEXT}`);
  refuse(root, on(root, { "docs/adr/new.md": broken }), "unreadable docs/adr/new.md");
  refuse(root, fence(root, root, { set: { [AUTH]: broken } }), `unreadable ${AUTH}`);
  const bad = repository({ [NEXT]: broken.replace("accepted", "proposed") });
  bad.refuse(bad.root, bad.on(bad.root, { "lib/a.js": "a1" }, A), "zone lib/a.js");
  bad.pass(bad.root, bad.on(bad.root, { "docs/graph.md": "1" }));
  const repair = { [NEXT]: adr("proposed", zone("lib")) };
  bad.refuse(bad.root, bad.on(bad.root, repair), [`crossing ${NEXT}`, `zone ${NEXT}`]);
  bad.refuse(bad.root, bad.approve(bad.on(bad.root, repair), bad.root), `crossing ${NEXT}`);
  bad.pass(bad.root, bad.fence(bad.root, bad.root, { set: repair }));
});

test("a path that is not valid UTF-8 lies in every zone, and only where there is one", () => {
  const odd = "caf\u00e9", oddAdr = "docs/adr/\u00e9.md";
  const { root, on, approve, pass, refuse } = repository();
  refuse(root, on(root, { [odd]: "1" }), `zone ${odd}`);
  pass(root, on(root, { [odd]: "1" }, A));
  pass(root, approve(on(root, { [odd]: "1" }), root));
  refuse(root, on(root, { [oddAdr]: adr("proposed") }), [`unreadable ${oddAdr}`, `zone ${oddAdr}`]);
  const free = repository({ [AUTH]: "# no zone\n" });
  free.pass(free.root, free.on(free.root, { [odd]: "1", [oddAdr]: "# no zone\n" }));
  // A candidate already in the base: an owner may repair it, an approval may not.
  const planted = repository({ [oddAdr]: adr("proposed", zone("lib")) }), repaired = planted.on(planted.root, { [oddAdr]: null });
  planted.refuse(planted.root, planted.on(planted.root, { "bin/a": "1" }, A), "zone bin/a");
  planted.refuse(planted.root, planted.approve(repaired, planted.root), `crossing ${oddAdr}`);
  planted.pass(planted.root, planted.fence(repaired, planted.root));
});

test("a fence commit supersedes in one decision, the index and the views with it", () => {
  const { root, on, fence, pass, refuse } = repository({ [AUTH]: adr("accepted", zone(["src/auth", "docs/adr"], ["WP-1"])) });
  const change = {
    [AUTH]: adr("superseded", zone(["src/auth", "docs/adr"], ["WP-1"])), [NEXT]: adr("accepted", zone(["src/auth", "docs/adr"], ["WP-1"])),
    [INDEX]: "index 1", "docs/graph.md": "graph 1",
  };
  const signed = fence(root, root, { set: change });
  pass(root, signed);
  pass(root, fence(on(root, change), root), "prepared by an agent, signed whole");
  refuse(root, on(signed, { [NEXT]: null }), `pin ${NEXT}`);
  refuse(root, on(signed, { [NEXT]: adr("accepted", zone("src/auth", ["WP-1", "WP-2"])) }),
    [`crossing ${NEXT}`, `pin ${NEXT}`, `zone ${NEXT}`]);
  refuse(root, on(signed, { [AUTH]: `${change[AUTH]}more\n` }), [`crossing ${AUTH}`, `pin ${AUTH}`, `zone ${AUTH}`]);
  refuse(root, fence(root, root, { set: { ...change, "lib/a.js": "a1" } }),
    [`crossing ${AUTH}`, `crossing ${NEXT}`, `zone ${AUTH}`, `zone ${INDEX}`, `zone ${NEXT}`], "not a fence commit");
});

test("the first candidate of a vault lands with its views", () => {
  const { root, fence, on, pass, refuse } = repository({ [AUTH]: adr("accepted", zone("fresh")) });
  const set = { "fresh/adr/f.md": ACCEPTED, "fresh/graph.md": "1", "fresh/kanban.md": "1", "fresh/code-map.md": "1" };
  pass(root, fence(root, root, { set }));
  refuse(root, on(root, set), ["crossing fresh/adr/f.md", ...Object.keys(set).map((path) => `zone ${path}`)]);
});

test("the index may follow a fence commit where its zone allows the story", () => {
  const { root, on, fence, merge, pass, refuse } = repository({ [AUTH]: adr("accepted", zone(["src/auth", "docs/adr"], ["WP-1"])) });
  const loose = { [AUTH]: adr("accepted", zone(["src/auth", "docs/adr"], ["WP-1", "WP-2"])), [INDEX]: "index 1" };
  const signed = fence(root, root, { set: loose });
  pass(root, on(signed, { [INDEX]: "index 2" }, A));
  refuse(root, on(signed, { [INDEX]: "index 2" }), `zone ${INDEX}`);
  const main = on(root, { [INDEX]: "index 9" }, A);
  refuse(main, on(merge(signed, main), { [INDEX]: "index 3" }), `zone ${INDEX}`);
  pass(main, on(merge(signed, main), { [INDEX]: "index 3" }, A));
});

test("a fence commit goes stale with a candidate it carries, not with the views", () => {
  const { root, on, fence, merge, pass, refuse } = repository();

  const whole = fence(root, root, { set: { [AUTH]: adr("superseded", zone("src/auth", ["WP-1"])), "docs/graph.md": "graph 1", [INDEX]: "index 1" } });
  pass(root, on(whole, { "docs/graph.md": "graph 2", [INDEX]: "index 2" }), "the views reconciled after it");
  const signed = fence(root, root, { set: { [AUTH]: adr("accepted", zone("src/auth", ["WP-1", "WP-2"])) } });
  const views = on(root, { "docs/graph.md": "graph 9" });
  pass(views, merge(signed, views));
  const tight = on(root, { [AUTH]: adr("accepted", zone("src/auth")) });
  const updated = merge(signed, tight);
  refuse(tight, updated, [`crossing ${AUTH}`, `pin ${AUTH}`]);
  pass(tight, fence(updated, tight), "signed again by an empty fence commit");
});

test("incomparable fence commits wait for one above both", () => {
  const { root, on, fence, merge, pass, refuse } = repository();
  const wide = (...allow) => ({ [AUTH]: adr("accepted", zone("src/auth", ["WP-1", ...allow])) });
  const one = fence(root, root, { set: wide("WP-2") }), two = fence(root, root, { set: wide("WP-3") });
  const both = merge(one, two);
  refuse(root, both, `pin ${AUTH}`);
  refuse(root, on(both, { [AUTH]: ACCEPTED }), `pin ${AUTH}`);
  pass(root, fence(both, root));
  pass(root, fence(one, root, { set: wide("WP-4") }), "a descendant settles it");
});

test("an old fence commit does not roll back what the base changed since", () => {
  const { root, fence, merge, refuse } = repository({ [NEXT]: adr("accepted", zone("docs/adr")) });
  const old = fence(root, root, { set: { [AUTH]: adr("accepted", zone("src/auth", ["WP-1", "WP-2"])), [INDEX]: "old" } });
  const main = fence(root, root, { set: { [INDEX]: "newer" } });
  refuse(main, merge(old, main), [`zone ${INDEX}`]);
});

test("a decision over several candidates is kept whole", () => {
  const F = adr("accepted", zone("src/auth", ["WP-1"]), zone("src/x")), F1 = adr("accepted", zone("src/auth", ["WP-1"]));
  const G = adr("accepted", zone("lib")), G1 = adr("accepted", zone("lib"), zone("src/x"));
  const { root, on, fence, merge, pass, refuse } = repository({ [AUTH]: F, [NEXT]: G });
  const signed = fence(root, root, { set: { [AUTH]: F1, [NEXT]: G1 } });
  pass(root, signed);
  refuse(root, on(signed, { [NEXT]: G }), `pin ${NEXT}`);
  refuse(root, on(signed, { [AUTH]: F }), `pin ${AUTH}`);
  pass(root, on(signed, { [AUTH]: F, [NEXT]: G }), "dropped whole");
  const quiet = on(root, { "bin/q": "1" });
  refuse(quiet, merge(signed, quiet, { take: { [NEXT]: quiet } }), `pin ${NEXT}`, "half of it dropped by the merge itself");
  const tight = on(root, { [NEXT]: adr("accepted", zone("lib"), zone("bin")) });
  const updated = on(merge(signed, tight), { [NEXT]: adr("accepted", zone("lib"), zone("bin")) });
  refuse(tight, updated, [`crossing ${AUTH}`, `pin ${AUTH}`, `pin ${NEXT}`]);
  refuse(tight, merge(signed, tight), [`crossing ${AUTH}`, `crossing ${NEXT}`, `pin ${AUTH}`, `pin ${NEXT}`], "stale until signed again");
});

test("an agent's supersede signed by an empty fence commit is pinned", () => {
  const { root, on, fence, refuse, pass } = repository();
  const signed = fence(on(root, { [AUTH]: adr("superseded", zone("src/auth", ["WP-1"])), [NEXT]: ACCEPTED }), root);
  pass(root, signed);
  refuse(root, on(signed, { [NEXT]: null }), `pin ${NEXT}`);
  refuse(root, on(signed, { [NEXT]: adr("proposed", zone("src/auth", ["WP-1"])) }), `pin ${NEXT}`);
});

test("the latest signature decides", () => {
  const draft = adr("proposed", zone("lib")), on1 = adr("accepted", zone("lib")), wide = adr("proposed", zone("lib", ["WP-2"]));
  const { root, on, fence, merge, pass, refuse } = repository({ [NEXT]: draft });
  const l1 = fence(root, root, { set: { [NEXT]: on1 } });
  const back = on(l1, { [NEXT]: wide });
  refuse(root, back, `pin ${NEXT}`);
  const l2 = fence(back, root);
  pass(root, l2);
  pass(root, on(back, { [NEXT]: draft }), "the base's content instead");
  refuse(root, on(l2, { [NEXT]: on1 }), [`pin ${NEXT}`], "as the first signature left it");

  const loose = adr("accepted", zone("src/auth", ["WP-1", "WP-2"]));
  const s1 = fence(root, root, { set: { [AUTH]: loose } });
  const s2 = fence(on(s1, { [AUTH]: ACCEPTED }), root);
  const reapplied = on(s2, { [AUTH]: loose });
  pass(root, s2);
  refuse(root, reapplied, `pin ${AUTH}`);
  const carrying = fence(on(s1, { [AUTH]: ACCEPTED }), root, { set: { [NEXT]: on1 } });
  const main = on(root, { [NEXT]: adr("proposed", zone("bin")) });
  refuse(main, on(merge(carrying, main), { [AUTH]: loose }), [`crossing ${NEXT}`, `pin ${AUTH}`, `pin ${NEXT}`]);
});

test("a decision returned to the base may only stay there", () => {
  const F = adr("accepted", zone(["src/auth", "src/x"], ["WP-1"])), F1 = adr("accepted", zone("src/auth", ["WP-1"]));
  const P = adr("proposed", zone("src/x")), P1 = adr("accepted", zone("src/x"));
  const { root, on, fence, merge, pass, refuse } = repository({ [AUTH]: F, [NEXT]: P });
  const l1 = fence(root, root, { set: { [AUTH]: F1, [NEXT]: P1 } });
  refuse(root, on(l1, { [NEXT]: P }), `pin ${NEXT}`);
  const half = on(l1, { [AUTH]: F });
  const e = fence(half, root);
  pass(root, e);
  refuse(root, on(e, { [NEXT]: P, [AUTH]: F1 }), `pin ${AUTH}`);
  const dropped = on(l1, { [AUTH]: F, [NEXT]: P });
  const main = on(root, { [AUTH]: adr("accepted", zone(["src/auth", "src/x"], ["WP-1"], "another why")) });
  pass(main, merge(dropped, main), "no signature needed again");
});

test("fence commits stand outside the ordinary basis", () => {
  const { root, on, fence, commit, merge, refuse, pass } = repository({ [NEXT]: adr("accepted", zone(INDEX)) });
  const signed = fence(root, root, { set: { [INDEX]: "row" } });
  pass(root, signed);
  const other = on(root, { "lib/b.js": "1" });
  refuse(root, merge(signed, other, { set: { [INDEX]: "rewritten" } }), `zone ${INDEX}`);
  const trailers = (...list) => commit({ parents: [root], set: { [INDEX]: "row" }, signed: true, trailers: list });
  const F = ["Waypost-Scope-Fence", "yes"], B = ["Waypost-Scope-Base", root], R = ["Waypost-Scope-Repository", REPO];
  pass(root, trailers(F, B, R));
  for (const list of [[F, B, B, R], [F, B, R, R], [F, F, B, R], [F, B, R, ["waypost-scope-approval", "yes"]], [F, R], [F, B],
    [F, ["Waypost-Scope-Base", root.toUpperCase()], R], [F, ["Waypost-Scope-Base", root.slice(0, 39)], R], [F, ["Waypost-Scope-Base", "0".repeat(40)], R],
    [F, B, ["Waypost-Scope-Repository", "012345"]], [F, B, ["Waypost-Scope-Repository", "9"]], [F, B, ["Waypost-Scope-Repository", "1".repeat(19)]]]) {
    refuse(root, trailers(...list), `zone ${INDEX}`, JSON.stringify(list));
  }
  refuse(root, fence(root, other, { set: { [INDEX]: "row" } }), `zone ${INDEX}`, "a base off the branch");
});

test("a fence commit's base may lie off the first-parent line", () => {
  const { root, on, fence, merge, pass } = repository();
  const side = on(root, { "lib/s.js": "1" });
  const main = merge(on(root, { "lib/m.js": "1" }), side);
  const signed = fence(side, side, { set: { [AUTH]: adr("accepted", zone("src/auth", ["WP-1", "WP-2"])) } });
  pass(main, merge(signed, main));
});

test("an approval holds for the path as approved", () => {
  const { root, on, approve, merge, verdict, pass, refuse } = repository();
  const edit = on(root, { [X]: "x1", [Y]: "y1" });
  const approved = approve(edit, root);
  pass(root, approved);
  refuse(root, on(approved, { [X]: "x2" }, A), `zone ${X}`);
  refuse(root, on(approved, { [X]: { mode: "100755", content: "x1" } }, A), `zone ${X}`, "its mode alone");
  pass(root, approve(on(approved, { [X]: "x2" }, A), root));
  pass(root, on(approved, { [Y]: "y0" }), "approvals are per path");
  refuse(root, approve(edit, root, { signed: false }), [`zone ${X}`, `zone ${Y}`]);
  refuse(root, approve(edit, root, { id: "9" }), [`zone ${X}`, `zone ${Y}`]);
  assert.deepEqual(verdict(root, approve(edit, root, { signed: false, id: "9" }), {}), [], "without keys the form is enough");
  refuse(root, approve(edit, on(root, {})), [`zone ${X}`, `zone ${Y}`]);
  const main = on(root, { "lib/m.js": "1" });
  pass(main, merge(approved, main));
  assert.throws(() => verdict(root, approved, { signed: () => true }), /repository/);
});

test("an approval of a path that was in no zone at its base counts for nothing", () => {
  const { root, on, approve, merge, refuse } = repository();
  const approved = approve(on(root, { "bin/a": "1" }), root);
  const main = on(root, { [AUTH]: adr("accepted", zone(["src/auth", "bin"], ["WP-1"])) });
  refuse(main, merge(approved, main), "zone bin/a");
});

test("an approval is void once the base held the path otherwise", () => {
  const { root, on, approve, merge, commit, pass, refuse } = repository();
  const approved = approve(on(root, { [X]: "x1" }), root);
  const reverted = on(on(root, { [X]: "x1" }, A), { [X]: "x0" }, A);
  refuse(reverted, merge(approved, reverted, { take: { [X]: approved } }), `zone ${X}`, "squash, owner's revert, the old branch");
  const evil = commit({ parents: [root, on(root, { "lib/e.js": "1" })], set: { [X]: "evil" } });
  refuse(evil, merge(approved, evil, { take: { [X]: approved } }), `zone ${X}`, "an evil merge");
  const quiet = merge(root, on(root, { "lib/q.js": "1" }));
  pass(quiet, merge(approved, quiet));
  const undone = merge(on(root, { "lib/u.js": "1" }), on(on(root, { [X]: "x7" }, A), { [X]: "x0" }, A));
  refuse(undone, merge(approved, undone), `zone ${X}`, "changed and undone on a branch forked after it");
});

test("a branch forked before the approval's base voids nothing", () => {
  const { root, on, approve, merge, pass } = repository();
  const old = on(root, { "lib/o.js": "1" });
  const start = on(root, { [X]: "x1" }, A);
  const approved = approve(on(start, { [X]: "x2" }), start);
  for (const main of [merge(start, old), merge(old, start), on(merge(old, start), { "lib/z.js": "1" })]) pass(main, merge(approved, main));
});

test("an older first parent hides no step from the freshness check", () => {
  const { root, on, approve, merge, commit, refuse } = repository();
  const start = on(root, { "lib/s.js": "1" });
  const approved = approve(on(start, { [X]: "x1" }), start);
  const landed = on(start, { [X]: "x5" }, A);
  const main = commit({ parents: [root, start], tree: landed });
  refuse(main, merge(approved, main, { take: { [X]: approved } }), `zone ${X}`);
  const hidden = on(on(start, { [X]: "x5" }, A), { [X]: "x0" }, A);
  const flat = commit({ parents: [start, hidden], tree: hidden });
  refuse(flat, merge(approved, flat), `zone ${X}`, "an empty merge that puts an older parent first");
});

test("an approval and a fence commit each cover their own", () => {
  const { root, on, fence, approve, pass, refuse } = repository();
  const signed = fence(root, root, { set: { [AUTH]: adr("accepted", zone("src/auth", ["WP-1", "WP-2"])) } });
  const edit = on(signed, { [X]: "x1" });
  refuse(root, edit, `zone ${X}`);
  pass(root, approve(edit, root));
  const absent = approve(on(root, { [X]: null }), root);
  pass(root, absent);
  refuse(root, on(absent, { [X]: "" }), `zone ${X}`, "an absent path equals only absent");
});

test("a refusal names the zones, the commits and the signer", () => {
  const { history, root, on, fence } = repository();
  const barred = on(on(root, { [X]: "x1" }, A), { [X]: "x2" });
  assert.deepEqual(judge({ history, base: root, head: barred }), [
    { kind: "zone", path: X, zones: [{ adr: AUTH, ...zone("src/auth", ["WP-1"]) }], commits: [barred] },
  ]);
  const signed = fence(root, root, { set: { [AUTH]: null } });
  assert.deepEqual(judge({ history, base: root, head: on(signed, { [AUTH]: "# x\n" }) }).filter((r) => r.kind === "pin"),
    [{ kind: "pin", path: AUTH, reason: "changed", signer: signed }]);
});

test("a fence signature is no basis for the agent's other changes under it", () => {
  const { root, on, fence, refuse } = repository();
  const loose = { [AUTH]: adr("accepted", zone("src/auth", ["WP-1", "WP-2"])) };
  refuse(root, fence(on(root, { ...loose, [X]: "x1" }), root), `zone ${X}`);
});

test("a fence commit may bring the views of any vault of the base", () => {
  const { root, fence, pass } = repository({ "other/adr/o.md": adr("accepted", zone("lib")) });
  pass(root, fence(root, root, { set: { [AUTH]: null, "other/kanban.md": "1", "docs/kanban.md": "1" } }));
});

test("the merge of an allowed branch is not judged as a commit", () => {
  const { root, on, merge, pass } = repository();
  pass(root, merge(on(root, { "lib/b.js": "1" }), on(root, { [X]: "x1" }, A)));
});

test("a stale decision dropped whole takes its drafts with it, not its index", () => {
  const both = (allow) => adr("accepted", zone(["src/auth", "docs/adr"], allow));
  const draft = adr("proposed", zone("lib"));
  const { root, on, fence, merge, refuse } = repository({ [AUTH]: both(["WP-1"]), [NEXT]: draft });
  const signed = fence(root, root, { set: { [AUTH]: both(["WP-1", "WP-2"]), [NEXT]: adr("proposed", zone("bin")), [INDEX]: "index 1" } });
  const main = on(root, { [AUTH]: both([]) }, A);
  refuse(main, merge(signed, main, { take: { [AUTH]: main } }), `zone ${NEXT}`);
});

test("under a latest signer that does not carry it, a candidate follows the base alone", () => {
  const { root, on, fence, merge, pass, refuse } = repository({ [NEXT]: adr("proposed", zone("lib")) });
  const l1 = fence(root, root, { set: { [AUTH]: adr("accepted", zone("src/auth", ["WP-1", "WP-2"])) } });
  const l2 = fence(on(l1, { [AUTH]: ACCEPTED }), root, { set: { [NEXT]: adr("accepted", zone("lib")) } });
  pass(root, l2);
  const main = on(root, { [AUTH]: adr("accepted", zone("src/auth")) });
  pass(main, merge(l2, main), "the base's edit needs no signature again");
  refuse(main, merge(l2, main, { take: { [AUTH]: root } }), [`crossing ${AUTH}`, `pin ${AUTH}`], "the base's older version");
});

test("a repair is pinned like any decision", () => {
  const { root, on, fence, refuse } = repository({ [NEXT]: "---\ntype: adr\nprotect:\n---\n" });
  const signed = fence(root, root, { set: { [NEXT]: adr("proposed", zone("lib")) } });
  refuse(root, on(signed, { [NEXT]: adr("proposed", zone("bin")) }), [`crossing ${NEXT}`, `pin ${NEXT}`, `zone ${NEXT}`]);
});

test("the forms of the owner's trailers are exact", () => {
  const id = "a1".repeat(20);
  const form = (base, repository, kind = "Waypost-Scope-Approval", length = 40) =>
    ownerForm([[kind, "yes"], ["waypost-scope-BASE", base], ["Waypost-Scope-Repository", repository]], length);
  assert.deepEqual(form(id, "7"), { kind: "approval", base: id, repository: "7" });
  assert.deepEqual(form(id, "9".repeat(18), "waypost-scope-fence"), { kind: "fence", base: id, repository: "9".repeat(18) });
  assert.ok(form("b2".repeat(32), "7", undefined, 64));
  for (const base of [id.slice(1), id.toUpperCase(), `${id.slice(1)}g`, `${id}\n`, "HEAD", "", "b2".repeat(32)]) assert.equal(form(base, "7"), null, base);
  for (const repository of ["0", "07", "", "0x1f", "1 ", "1\n", "-1", "9".repeat(19)]) assert.equal(form(id, repository), null, repository);
  assert.equal(storyOf([["Waypost-Story", "a"], ["Other", "b"]]), "a");
  assert.equal(storyOf([]), null);
});

test("a signature from before a zone was accepted does not lift it", () => {
  const draft = adr("proposed", zone("lib"));
  const { root, on, fence, refuse } = repository({ [NEXT]: draft });
  const main = on(root, { [NEXT]: adr("accepted", zone("lib")) });
  refuse(main, fence(main, root, { set: { [NEXT]: draft } }), `crossing ${NEXT}`);
  refuse(main, fence(on(main, { [NEXT]: draft }), root), `crossing ${NEXT}`);
});

test("a draft frees no view that a zone names", () => {
  const { root, on, fence, pass, refuse } = repository({ "docs/adr/g.md": adr("accepted", zone("src/api/graph.md")), "src/api/graph.md": "g0" });
  const draft = on(root, { "src/api/adr/x.md": adr("proposed") });
  pass(root, draft);
  refuse(draft, on(draft, { "src/api/graph.md": "g1" }), "zone src/api/graph.md");
  // Nor for an owner's signature on something else.
  const loosened = on(draft, { "src/api/graph.md": "g1", [AUTH]: adr("accepted", zone("src/auth", ["WP-1", "WP-2"])) });
  refuse(draft, fence(loosened, draft), "zone src/api/graph.md");
  const inForce = repository({ "docs/adr/g.md": adr("accepted", zone("docs/graph.md")) });
  inForce.pass(inForce.root, inForce.on(inForce.root, { "docs/graph.md": "g1" }), "a vault with a decision in force");
  const broken = repository({ "other/adr/o.md": "---\ntype: adr\nstatus: proposed\nprotect: x\n---\n" });
  broken.pass(broken.root, broken.on(broken.root, { "other/graph.md": "g1" }), "a vault with an unreadable one");
  const bytes = repository({ "src/caf\u00e9/adr/x.md": adr("proposed"), "src/caf\u00e9/graph.md": "g0" });
  bytes.refuse(bytes.root, bytes.on(bytes.root, { "src/caf\u00e9/graph.md": "g1" }), "zone src/caf\u00e9/graph.md");
});

test("a candidate over 1 MiB is unreadable, a file without protect is none at any size", () => {
  const { root, on, pass, refuse } = repository();
  const big = "docs/adr/big.md", LIMIT = 1024 * 1024;
  const at = (size, text = adr("proposed", zone("lib"))) => ({ [big]: text + "p".repeat(size - text.length) });
  pass(root, on(root, at(LIMIT)));
  refuse(root, on(root, at(LIMIT + 1)), `unreadable ${big}`);
  pass(root, on(root, at(LIMIT + 1, "no frontmatter")));
  const planted = repository(at(LIMIT + 1));
  planted.refuse(planted.root, planted.on(planted.root, { "lib/a.js": "a1" }), "zone lib/a.js");
  planted.pass(planted.root, planted.fence(planted.root, planted.root, { set: { [big]: null } }), "its signed removal");
});

test("only a file directly in adr/ is a candidate, and a submodule there is none", () => {
  const { root, on, pass } = repository({ "docs/adr/sub/x.md": adr("accepted", zone("lib")), "docs/notes/x.md": adr("accepted", zone("lib")),
    "docs/adr/module.md": { mode: "160000", content: "a commit" } });
  pass(root, on(root, { "lib/a.js": "a1", "docs/adr/sub/x.md": "gone" }));
});

test("many zones over many paths of many commits are asked about once for each story", () => {
  const m = memoryHistory(), many = (n, of) => Object.fromEntries(Array.from({ length: n }, (_, i) => of(i)));
  const stories = many(40, (i) => [`docs/epics/WP-1/stories/s${i}.md`, "---\ntype: story\nstatus: planned\n---\n"]);
  // An accepted ADR takes one zone more without a signature, any number of times.
  const base = m.commit({ set: { ...stories, "docs/adr/a.md": adr("accepted", ...Array(20000).fill({ paths: ["src"], allow: ["WP-1"], why: "w" })) } });
  const branch = (n) => { let head = base; for (let i = 0; i < n; i++) head = m.commit({ parents: [head], set: many(100, (k) => [`src/${k}`, `${i}`]), trailers: [["Waypost-Story", `WP-1/s${i}`]] }); return head; };
  const asked = (head) => { let calls = 0; assert.deepEqual(judge({ history: { ...m.history, blobs: (...args) => { calls++; return m.history.blobs(...args); } }, base, head }), []); return calls; };
  const from = performance.now();
  // Each reading of files is a git of its own, however many stories it is about.
  assert.equal(asked(branch(40)), asked(branch(1)));
  assert.ok(performance.now() - from < 15000);
});

test("only the answer true is the owner's signature", () => {
  const { root, on, approve, signed, verdict } = repository();
  const head = approve(on(root, { [X]: "x1" }), root);
  assert.deepEqual(verdict(root, head, { signed, repository: REPO }), []);
  for (const answer of [false, undefined, 1, "yes", { ok: false }, Promise.resolve(false)]) {
    assert.deepEqual(verdict(root, head, { signed: () => answer, repository: REPO }), [`zone ${X}`]);
  }
});

test("a signature above one of two carriers is still a signer beside the other", () => {
  const { root, on, fence, commit, verdict } = repository();
  const allow = (...stories) => ({ [AUTH]: adr("accepted", zone("src/auth", stories)) });
  const first = fence(root, root, { set: allow("WP-1", "WP-2") });
  const over = fence(on(first, { [AUTH]: ACCEPTED }), root);
  const second = fence(first, root, { set: allow("WP-1", "WP-3") });
  assert.ok(verdict(root, commit({ parents: [second, over] })).includes(`pin ${AUTH}`));
});
