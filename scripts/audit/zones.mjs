// waypost audit closure — zones.mjs
// The candidates and the zones of one revision (scope ADR, §2). A tree is a Map
// from a path, carried as git's bytes one character per byte, to "<mode> <id>".
import { fold, foldPath } from "./fold.mjs";
import { readFrontmatter, scalarOf } from "./frontmatter.mjs";
import { readCandidate } from "./reader.mjs";
import { asWord, bytesOf, escapeText, pathAsWord, quoted } from "./text.mjs";

const VIEWS = ["kanban.md", "graph.md", "code-map.md"];
export const PIN = ".github/waypost/pin";
const OWN_PATHS = [".github/workflows", ".github/waypost", ".github/dependabot.yml", ".github/dependabot.yaml"];

// What the audit's own zone holds on a tree: nothing before the pin lands.
export const ownPathsOf = (tree) => (tree.has(PIN) ? OWN_PATHS : []);

// `<vault>/adr/<name>.md`, the vault possibly the repository root.
export const isAdrPath = (path) => /(?:^|\/)adr\/[^/]+\.md$/.test(path);
// "" or a path that ends with a slash.
export const vaultOf = (adrPath) => adrPath.slice(0, adrPath.lastIndexOf("adr/"));
export const viewsOf = (adrPath) => VIEWS.map((view) => vaultOf(adrPath) + view);

export const isInForce = (reading) => Boolean(reading?.error || reading?.active);

const blobId = (entry) => (entry && !entry.startsWith("160000") ? entry.slice(entry.indexOf(" ") + 1) : null);

// Map of path -> reading, for every file of a tree that holds `protect`.
// `blobs(ids, take)` gives a Map of id -> take(bytes).
export function candidatesOf(tree, blobs) {
  const ids = new Map();
  for (const [path, entry] of tree) if (isAdrPath(path) && blobId(entry)) ids.set(path, blobId(entry));
  const candidates = new Map(), readings = blobs([...ids.values()], readCandidate);
  for (const [path, id] of ids) {
    const reading = readings.get(id);
    if (!reading) continue;
    // No review could name such a file to its owner.
    candidates.set(path, foldPath(path) === null ? { error: "its path is not valid UTF-8" } : reading);
  }
  return candidates;
}

// Whether a name that `allow` takes, in bytes as the paths are, is an epic or a
// story of a vault in this tree.
export function namesIn(tree) {
  const paths = [...tree.keys()].sort();
  return (vault, name) => {
    const [epic, stem, ...rest] = name.split("/"), folder = `${vault}epics/${epic}/`;
    if (stem !== undefined) return !rest.length && tree.has(`${folder}stories/${stem}.md`);
    let from = 0, to = paths.length;
    while (from < to) {
      const middle = (from + to) >> 1;
      if (paths[middle] < folder) from = middle + 1; else to = middle;
    }
    return Boolean(paths[from]?.startsWith(folder));
  };
}

// The zones over a folded name; one without `paths` is over every name. Zones and
// their paths may each be very many, and an ADR that is accepted takes more of them
// without a signature. So a set of zones is kept as one more zone, `zone`, on
// another set, `above`, down to the empty one, whose `zone` is null: names under
// the same paths get the same set, and none is copied.
export function coverOf(zones) {
  const setOf = (above, index) => ({ above, index, zone: zones[index] ?? null, next: null });
  const add = (cover, index) => {
    cover.next ??= new Map();
    if (!cover.next.has(index)) cover.next.set(index, setOf(cover, index));
    return cover.next.get(index);
  };
  const folderOf = (cover) => ({ cover, inside: null, own: [] });
  const top = folderOf(zones.reduce((cover, { paths }, i) => (paths ? cover : add(cover, i)), setOf(null, -1)));
  for (const [i, { paths }] of zones.entries()) {
    // The shorter first, since a path under another one of its zone adds nothing.
    for (const path of [...new Set(paths?.map(fold))].sort((a, b) => a.length - b.length)) {
      let at = top;
      for (const name of path.split("/")) {
        if (at.own.at(-1) === i) break;
        at.inside ??= new Map();
        if (!at.inside.has(name)) at.inside.set(name, folderOf(null));
        at = at.inside.get(name);
      }
      if (at.own.at(-1) !== i) at.own.push(i);
    }
  }
  return (path) => {
    let at = top;
    for (const name of path.split("/")) {
      const next = at.inside?.get(name);
      if (!next) break;
      next.cover ??= next.own.reduce(add, at.cover);
      at = next;
    }
    return at.cover;
  };
}

// Such a set as a list, in the order the zones were given.
export function zonesOfCover(cover) {
  const found = [];
  for (let at = cover; at.zone; at = at.above) found.push(at);
  return found.sort((a, b) => a.index - b.index).map(({ zone }) => zone);
}

// The file of a story in a tree, or null.
function storyFile(tree, vault, story) {
  const [epic, stem, ...rest] = story.split("/");
  return epic && stem && !rest.length ? blobId(tree.get(vault + bytesOf(`epics/${epic}/stories/${stem}.md`))) : null;
}

const isDone = (bytes) => Boolean(readFrontmatter(bytes)?.entries.some(([key, raw]) => key === "status" && String(scalarOf(raw)).toLowerCase() === "done"));

// The zones in force on a tree: { zones, over(path), admits(zone, story),
// expect(stories), views }. Paths under the same zones get one list; `expect` reads
// at once the stories that `admits` will be asked about.
// A zone is { adr, paths, allow, why }: `adr` null for the audit's own zone,
// `paths` null for the zone over every path of an unreadable candidate.
export function zonesOf(tree, candidates, blobs) {
  const zones = [];
  for (const [adr, reading] of candidates) {
    if (reading.error) zones.push({ adr, paths: null, allow: [], why: null, error: reading.error });
    else if (reading.active) for (const zone of reading.zones) zones.push({ adr, ...zone });
  }
  const own = ownPathsOf(tree);
  if (own.length) zones.push({ adr: null, paths: own, allow: [], why: null });
  const cover = coverOf(zones);
  // Free of every zone, and free for a fence commit, only in a vault with a
  // candidate in force: a draft, which anyone may land, must not free a file that
  // a zone names.
  const views = new Set([...candidates].filter(([, reading]) => isInForce(reading)).flatMap(([adr]) => viewsOf(adr))
    .filter((path) => foldPath(path) !== null));
  const lists = new Map(), open = new Map(), vaults = new Set(zones.filter(({ allow }) => allow.length).map(({ adr }) => vaultOf(adr)));
  // For each story the vaults where it is there and still open.
  function expect(stories) {
    const files = [];
    for (const story of stories) {
      if (open.has(story)) continue;
      open.set(story, new Set());
      for (const vault of vaults) files.push({ story, vault, id: storyFile(tree, vault, story) });
    }
    const found = files.filter(({ id }) => id), done = blobs(found.map(({ id }) => id), isDone);
    for (const { story, vault, id } of found) if (!done.get(id)) open.get(story).add(vault);
  }
  return {
    zones,
    views,
    expect,
    over(path) {
      if (!zones.length || views.has(path)) return [];
      const name = foldPath(path);
      if (name === null) return zones;
      const under = cover(name);
      if (!lists.has(under)) lists.set(under, zonesOfCover(under));
      return lists.get(under);
    },
    admits(zone, story) {
      if (story === null || !(zone.allow.includes(story) || zone.allow.includes(story.split("/")[0]))) return false;
      if (!open.has(story)) expect([story]);
      return open.get(story).has(vaultOf(zone.adr));
    },
  };
}

// ─── the same in words ─────────────────────────────────────────────────

// The characters a `why` may have. `doctor` reports a longer one and the reader
// lets it pass, so whoever prints it cuts it there.
export const WHY_MAX = 160;

function whyInWords(why) {
  if (why === null) return "no why";
  const characters = [...why], more = characters.length - WHY_MAX;
  return quoted(escapeText(characters.slice(0, WHY_MAX).join(""))) + (more > 0 ? ` (${more} more characters)` : "");
}

function describe({ adr, allow, why, error }) {
  if (adr === null) return "the audit's own zone";
  if (error) return `${pathAsWord(adr)}, which cannot be read (${error}) and so is a zone over every path`;
  return `${pathAsWord(adr)}, ${whyInWords(why)}; allow: ${allow.length ? allow.map((name) => asWord(escapeText(name))).join(", ") : "nobody"}`;
}

// A long `why` stands beside each of many paths, so a zone is put in words once.
const described = new WeakMap();
function zoneInWords(zone) {
  if (!described.has(zone)) described.set(zone, describe(zone));
  return described.get(zone);
}

// The zones over a path, as zonesOf() gives them.
export const zonesInWords = (zones, path) => (foldPath(path) === null ? "a path not valid UTF-8 lies in every zone" : zones.map(zoneInWords).join("; and "));
