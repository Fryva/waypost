// waypost audit closure — review.mjs
// What the owner reads before signing (scope ADR, §4): what an approval or a fence
// commit on the head would settle. A line that begins with a lower-case letter is
// the audit's, any other one a diff's, so no file can write a line of ours.
import { changeOf, showChanges } from "./diff.mjs";
import { fold, foldPath } from "./fold.mjs";
import { readSigners } from "./keys.mjs";
import { landedIn } from "./landed.mjs";
import { classifyChange } from "./reader.mjs";
import { weigh } from "./rule.mjs";
import { bytesOf, escapePath, escapeText, quoted } from "./text.mjs";
import { PIN, coverOf, namesIn, vaultOf, zonesInWords } from "./zones.mjs";

const MAX_SIZE = 64 * 1024 * 1024;
// Files read and compared in one go, so a review too long stops early.
const BATCH = 64;
const KEYS = ".github/waypost/allowed_signers";
const AUDIT = [".github/workflows/scope-audit.yml", PIN, ".github/waypost/pin.mjs", KEYS];

const named = (path) => quoted(escapePath(path));

// Why the head's own list of keys would stop every run once it lands, or null.
function keysProblem(tree, blobs) {
  if (!AUDIT.some((path) => tree.has(path))) return null;
  const [mode, id] = tree.get(KEYS)?.split(" ") ?? [];
  if (!mode?.startsWith("100")) return "it is not there, or no file";
  // What cannot be read is no answer; only what is read can be a wrong list.
  return blobs([id], (bytes) => {
    try { return readSigners(bytes).size ? null : "it holds no key"; } catch (e) { return escapeText(e.message); }
  }).get(id);
}

// What may hold a workflow for GitHub, in a commit: `.github/workflows`, whether
// `.github` is a folder, and each other name that some disk takes for one of the two.
function workflowsOf(history, id) {
  const top = history.folder(id, ""), inside = history.folder(id, ".github");
  const like = (entries, name) => [...entries].filter(([one]) => one !== name && foldPath(one) === name).map(String).join("\n");
  return { own: `${top.get(".github")?.split(" ")[0]} ${inside.get("workflows")}`, like: `${like(top, ".github")}\n\n${like(inside, "workflows")}` };
}

// Why a tree with this head's files is not pushed to the base repository, where a
// workflow of the agent's would run; null when it is.
function noPushOf(history, base, head) {
  const [was, is] = [base, head].map((id) => workflowsOf(history, id)), ending = "or the owner commits the change as owner content";
  const kept = "so no signature on this tree is pushed to the base repository: the agent";
  if (was.own !== is.own) return `a workflow file differs from the default branch's, ${kept} reverts the file, a fork's own branch takes the signature, ${ending}`;
  // The owner's recipe does not look for these, so it would find a fork's branch without need.
  return was.like === is.like ? null : `a name that some disks take for .github/workflows differs from the default branch's, ${kept} reverts it, ${ending}`;
}

// The one an agent can repeat stands first.
function warningsOf({ history, base, before, after, net, commits, counted, refusals, noPush }) {
  const out = [];
  for (const { id, trailers } of commits) if (!counted.has(id) && trailers.some(([key]) => /^waypost-scope-(?:approval|fence)$/i.test(key))) out.push(`commit ${id} has a signature's trailers and counts as an ordinary commit`);
  for (const path of net) if (/(?:^|\/)\.git(?:attributes|modules)$/i.test(path)) out.push(`${named(path)} changes what git shows of other files; this review does not follow it`);
  const landed = refusals.length && landedIn(history, commits, base);
  if (landed) out.push(`the changes this review shows are not in the base, though commit ${landed}`);
  if (noPush) out.push(noPush);
  if (before.tree.has(PIN) && !after.tree.has(PIN)) out.push(`${PIN} is deleted: once this lands the audit and its own zone are off`);
  return out.map((text) => `warning ${text}\n`).join("");
}

const epicOf = (name) => name.split("/")[0];
const takes = (names, one) => names.has(one) || names.has(epicOf(one));

// The names that two sets both take, an epic taking its stories. It walks the smaller
// one, and of the other only what the answer holds.
function common(a, b, storiesOf) {
  const [few, many] = a.size < b.size ? [a, b] : [b, a], both = new Set();
  for (const name of few) {
    if (takes(many, name)) both.add(name);
    for (const story of storiesOf(many).get(name) ?? []) both.add(story);
  }
  return both.size === many.size && [...both].every((name) => many.has(name)) ? many : both;
}

// Who may change what lies under a path entry, as far as one ADR says: the names
// all its zones there take, as a Set, or null when none of them is there. An
// unreadable one closes every path. Each set of zones is worked out from the one it
// stands on, since zones of an accepted ADR pile up without a signature.
function allowedBy(reading) {
  if (reading?.error) return () => new Set();
  const cover = coverOf((reading?.active ? reading.zones : []).map(({ paths, allow }) => ({ paths, allow: new Set(allow) }))), known = new Map(), epics = new WeakMap();
  const storiesOf = (names) => {
    if (!epics.has(names)) {
      const stories = new Map();
      for (const name of names) {
        const epic = epicOf(name);
        if (epic === name) continue;
        if (stories.has(epic)) stories.get(epic).push(name); else stories.set(epic, [name]);
      }
      epics.set(names, stories);
    }
    return epics.get(names);
  };
  return (entry) => {
    const asked = cover(fold(entry)), missing = [];
    for (let at = asked; at.zone && !known.has(at); at = at.above) missing.push(at);
    for (const at of missing.reverse()) known.set(at, at.above.zone ? common(known.get(at.above), at.zone.allow, storiesOf) : at.zone.allow);
    return known.get(asked) ?? null;
  };
}

const PIN_WORDS = {
  incomparable: () => "signed twice, neither signature after the other",
  stale: (id) => `signed in ${id} before the base changed what it decides`,
  changed: (id) => `not as it was signed in ${id}`,
};

function classOf(was, is, isSame) {
  if (isSame) return "as the base has it";
  if (was?.error) return is?.error ? "still unreadable" : is?.active && is.zones.length ? "repaired" : "lifted";
  const change = classifyChange(was, is);
  if (change !== "crossing") return change === "none" ? "no zone either side" : "kept or tightened";
  return !was?.active ? "activated" : is?.active ? "loosened" : "lifted";
}

// A candidate the signature decides, and what each of its path entries lets in.
function* decision(path, { before, after }, pin, isName) {
  const [was, is] = [before, after].map(({ candidates }) => candidates.get(path) ?? null);
  const states = [before, after].map(({ tree, candidates }) => {
    const reading = candidates.get(path);
    if (reading) return reading.error ? `unreadable, a zone over every path (${reading.error})` : quoted(escapeText(reading.status));
    return tree.has(path) ? "no protect" : "no file";
  });
  yield `decides ${named(path)}: ${classOf(was, is, before.tree.get(path) === after.tree.get(path))}, ${states.join(" -> ")}${pin ? `; ${PIN_WORDS[pin.reason](pin.signer)}` : ""}\n`;
  const entries = new Set([was, is].flatMap((reading) => (reading?.active ? reading.zones.flatMap(({ paths }) => paths) : [])));
  const [oldOf, nowOf] = [was, is].map(allowedBy);
  const words = new Map(), name = (one) => {
    if (!words.has(one)) words.set(one, `${quoted(escapeText(one))}${isName(vaultOf(path), bytesOf(one)) ? "" : " (dangling)"}`);
    return words.get(one);
  };
  for (const entry of entries) {
    const old = oldOf(entry), now = nowOf(entry);
    const kept = [...now ?? []].map((one) => `${old?.has(one) ? "" : "+"}${name(one)}`);
    const gone = [...old ?? []].filter((one) => !now?.has(one)).map((one) => `-${name(one)}`);
    const said = [old ? (now ? "allows" : "unprotected by this ADR") : "newly protected, allows", ...(now && !kept.length ? ["nobody"] : []), ...kept, ...gone];
    yield `entry ${quoted(escapeText(entry))}: ${said.join(" ")}\n`;
  }
}

function approval({ path, zones: over }, { holds, isAllowed, touched }) {
  const [own, ordinary] = [true, false].map((isOwners) => touched.get(path).filter(({ isFence }) => isFence === isOwners));
  const stories = new Set(ordinary.map(({ story }) => story));
  const by = [...stories].map((story) => (story === null ? "for no single story" : `for ${quoted(escapeText(story))} (${isAllowed(over, story) ? "" : "not "}allowed)`));
  for (const { id } of own) by.push(`by the fence commit ${id}${holds(id, path) ? "" : " (changed since)"}`);
  return `approves ${named(path)}: ${zonesInWords(over, path)}; changed ${by.length ? by.join(", ") : "in a merge alone"}\n`;
}

// { verdict, body }: 0 or 4, and the review's lines as a list of buffers; null when
// they pass 64 MiB, which nobody would read (R5).
export function review({ history, base, head, signed, repository }) {
  const found = weigh({ history, base, head, signed, repository }), { before, after, net, refusals, zones, zoned } = found;
  const keys = keysProblem(after.tree, history.blobs);
  const broken = [...refusals.filter(({ kind }) => kind === "unreadable"), ...(keys === null ? [] : [{ path: KEYS, error: keys }])];
  const isFence = refusals.some(({ kind }) => kind === "crossing" || kind === "pin");

  function* body() {
    const noPush = noPushOf(history, base, head), warnings = warningsOf({ ...found, history, base, noPush });
    if (broken.length || !refusals.length) {
      yield warnings;
      for (const { path, error } of broken) yield `repair ${named(path)}: ${error}\n`;
      yield broken.length ? "verdict no signature settles this: repair the file\n" : "verdict passed\n";
      return;
    }
    const offer = isFence ? found.offered() : null;
    const covered = new Set(offer ? [...offer.net].filter((path) => !zones.views.has(path)) : zoned.map(({ path }) => path));
    const changes = [...net].map((path) => changeOf(path, before.tree, after.tree));
    for (const { path, line, name } of changes) if (!covered.has(path)) yield `other ${line} ${name}\n`;
    yield warnings;
    const printed = changes.filter(({ path }) => covered.has(path)), known = new Map();
    for (let from = 0; from < printed.length; from += BATCH) yield* showChanges(history, printed.slice(from, from + BATCH), known);
    const left = offer ? refusals.filter(({ kind, path }) => kind === "zone" && !offer.net.has(path)) : [];
    const decided = new Set(offer ? [...offer.carries, ...found.pinned] : []), isName = offer && namesIn(after.tree);
    const pins = new Map(refusals.filter(({ kind }) => kind === "pin").map((one) => [one.path, one]));
    for (const path of decided) yield* decision(path, found, pins.get(path), isName);
    for (const one of zoned) if (covered.has(one.path)) yield approval(one, found);
    for (const { path, zones: over } of left) yield `leaves ${named(path)}: ${zonesInWords(over, path)}\n`;
    yield `verdict needs ${offer ? "a fence signature" : "an approval"}${left.length ? ", then an approval" : ""}\n`;
    yield warnings;
    const { tree } = found.commits.find(({ id }) => id === head);
    yield `sign ${offer ? "fence" : "approve"} h=${head} b=${base} t=${tree} push=${noPush ? "no" : "yes"}\n`;
  }

  const lines = [];
  let size = 0;
  for (const text of body()) {
    lines.push(Buffer.from(text));
    size += lines.at(-1).length;
    if (size > MAX_SIZE) return null;
  }
  return { verdict: refusals.length || broken.length ? 4 : 0, body: [Buffer.from(`paths ${net.size} bytes ${size}\n`), ...lines] };
}
