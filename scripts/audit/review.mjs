// waypost audit closure — review.mjs
// What the owner reads before signing (scope ADR, §4): what an approval or a fence
// commit on the head would settle. A line that begins with a lower-case letter is
// the audit's, any other one a diff's, so no file can write a line of ours.
import { changeOf, showChanges } from "./diff.mjs";
import { fold, foldPath, isUnder } from "./fold.mjs";
import { readSigners } from "./keys.mjs";
import { landedIn } from "./landed.mjs";
import { classifyChange } from "./reader.mjs";
import { weigh } from "./rule.mjs";
import { bytesOf, escapePath, escapeText, quoted } from "./text.mjs";
import { PIN, namesIn, vaultOf, zonesInWords } from "./zones.mjs";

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

// Whether GitHub may read a workflow at this path. A tree that changes one is not
// pushed to the base repository, where it would run.
function isWorkflow(path) {
  const [top, next] = path.split("/");
  return foldPath(top) === ".github" && (top !== ".github" || next === undefined || foldPath(next) === "workflows");
}

// The one an agent can repeat stands first.
function warningsOf({ history, base, before, after, net, commits, counted, refusals }) {
  const out = [];
  for (const { id, trailers } of commits) if (!counted.has(id) && trailers.some(([key]) => /^waypost-scope-(?:approval|fence)$/i.test(key))) out.push(`commit ${id} has a signature's trailers and counts as an ordinary commit`);
  for (const path of net) if (/(?:^|\/)\.git(?:attributes|modules)$/i.test(path)) out.push(`${named(path)} changes what git shows of other files; this review does not follow it`);
  const landed = refusals.length && landedIn(history, commits, base);
  if (landed) out.push(`the changes this review shows are not in the base, though commit ${landed}`);
  if ([...net].some(isWorkflow)) out.push("a workflow file differs from the default branch's, so no signature on this tree is pushed to the base repository: the agent reverts the file, a fork's own branch takes the signature, or the owner commits the change as owner content");
  if (before.tree.has(PIN) && !after.tree.has(PIN)) out.push(`${PIN} is deleted: once this lands the audit and its own zone are off`);
  return out.map((text) => `warning ${text}\n`).join("");
}

// Who may change what lies under a path entry, as far as one ADR says: the names
// all its zones there take, as a Set, or null when none of them is there. An
// unreadable one closes every path. The lists may be long, so each is folded once.
function allowedBy(reading) {
  if (reading?.error) return () => new Set();
  const zones = (reading?.active ? reading.zones : []).map(({ paths, allow }) => ({ paths: paths.map(fold), allow: new Set(allow) }));
  return (entry) => {
    const name = fold(entry), over = zones.filter(({ paths }) => paths.some((path) => isUnder(name, path)));
    const isTaken = (one) => over.every(({ allow }) => allow.has(one) || allow.has(one.split("/")[0]));
    return over.length ? new Set(over.flatMap(({ allow }) => [...allow]).filter(isTaken)) : null;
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
function* decision(path, { before, after, refusals }) {
  const [was, is] = [before, after].map(({ candidates }) => candidates.get(path) ?? null);
  const states = [before, after].map(({ tree, candidates }) => {
    const reading = candidates.get(path);
    if (reading) return reading.error ? `unreadable, a zone over every path (${reading.error})` : quoted(escapeText(reading.status));
    return tree.has(path) ? "no protect" : "no file";
  });
  const pin = refusals.find((one) => one.kind === "pin" && one.path === path);
  yield `decides ${named(path)}: ${classOf(was, is, before.tree.get(path) === after.tree.get(path))}, ${states.join(" -> ")}${pin ? `; ${PIN_WORDS[pin.reason](pin.signer)}` : ""}\n`;
  const entries = new Set([was, is].flatMap((reading) => (reading?.active ? reading.zones.flatMap(({ paths }) => paths) : [])));
  const [oldOf, nowOf] = [was, is].map(allowedBy), there = namesIn(after.tree, vaultOf(path)), name = (one) => quoted(escapeText(one));
  for (const entry of entries) {
    const old = oldOf(entry), now = nowOf(entry);
    const kept = [...now ?? []].map((one) => `${old?.has(one) ? "" : "+"}${name(one)}${there.has(bytesOf(one)) ? "" : " (dangling)"}`);
    const gone = [...old ?? []].filter((one) => !now?.has(one)).map((one) => `-${name(one)}`);
    const words = [old ? (now ? "allows" : "unprotected by this ADR") : "newly protected, allows", ...(now && !kept.length ? ["nobody"] : []), ...kept, ...gone];
    yield `entry ${name(entry)}: ${words.join(" ")}\n`;
  }
}

function approval({ path, zones: over }, { holds, zones, ordinary, commits, fences }) {
  const stories = new Set(ordinary.filter(({ changed }) => changed.has(path)).map(({ story }) => story));
  const isAllowed = (story) => over.every((zone) => zones.admits(zone, story));
  const by = [...stories].map((story) => (story === null ? "for no single story" : `for ${quoted(escapeText(story))} (${isAllowed(story) ? "" : "not "}allowed)`));
  for (const { id, changed } of commits) if (fences.has(id) && changed.includes(path)) by.push(`by the fence commit ${id}${holds(id, path) ? "" : " (changed since)"}`);
  return `approves ${named(path)}: ${zonesInWords(over, path)}; changed ${by.length ? by.join(", ") : "in a merge alone"}\n`;
}

// { verdict, body }: 0 or 4, and the review's lines as a list of buffers.
export function review({ history, base, head, signed, repository }) {
  const found = weigh({ history, base, head, signed, repository }), { before, after, net, refusals, zones, zoned } = found;
  const keys = keysProblem(after.tree, history.blobs);
  const broken = [...refusals.filter(({ kind }) => kind === "unreadable"), ...(keys === null ? [] : [{ path: KEYS, error: keys }])];
  const isFence = refusals.some(({ kind }) => kind === "crossing" || kind === "pin");

  function* body() {
    const warnings = warningsOf({ ...found, history, base });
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
    const printed = changes.filter(({ path }) => covered.has(path));
    for (let from = 0; from < printed.length; from += BATCH) yield* showChanges(history, printed.slice(from, from + BATCH));
    const left = offer ? refusals.filter(({ kind, path }) => kind === "zone" && !offer.net.has(path)) : [];
    for (const path of offer ? new Set([...offer.carries, ...found.pinned]) : []) yield* decision(path, found);
    for (const one of zoned) if (covered.has(one.path)) yield approval(one, found);
    for (const { path, zones: over } of left) yield `leaves ${named(path)}: ${zonesInWords(over, path)}\n`;
    yield `verdict needs ${offer ? "a fence signature" : "an approval"}${left.length ? ", then an approval" : ""}\n`;
    yield warnings;
    const { tree } = found.commits.find(({ id }) => id === head);
    yield `sign ${offer ? "fence" : "approve"} h=${head} b=${base} t=${tree} push=${[...net].some(isWorkflow) ? "no" : "yes"}\n`;
  }

  const lines = [];
  let size = 0;
  for (const text of body()) {
    lines.push(Buffer.from(text));
    size += lines.at(-1).length;
    if (size > MAX_SIZE) return { verdict: 4, body: [Buffer.from("refused size\n")] };
  }
  return { verdict: refusals.length || broken.length ? 4 : 0, body: [Buffer.from(`paths ${net.size} bytes ${size}\n`), ...lines] };
}
