// waypost audit closure — zones.mjs
// The candidates and the zones of one revision (scope ADR, §2). A tree is a Map
// from a path, carried as git's bytes one character per byte, to "<mode> <id>".
import { fold, foldPath, isUnder } from "./fold.mjs";
import { readFrontmatter, scalarOf } from "./frontmatter.mjs";
import { readCandidate } from "./reader.mjs";
import { asWord, bytesOf, escapePath, escapeText, quoted } from "./text.mjs";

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

// What an `allow` entry of the vault can name in a tree: its epics and stories, in
// bytes as the paths are.
export function namesIn(tree, vault) {
  const names = new Set(), folder = `${vault}epics/`;
  for (const path of tree.keys()) {
    if (!path.startsWith(folder)) continue;
    const [epic, inside, file, ...rest] = path.slice(folder.length).split("/");
    if (inside !== undefined) names.add(epic);
    if (inside === "stories" && !rest.length && file?.endsWith(".md")) names.add(`${epic}/${file.slice(0, -3)}`);
  }
  return names;
}

// Whether a story of the vault exists in the tree and is still open.
function isOpenStory(tree, blobs, vault, story) {
  const [epic, stem, ...rest] = story.split("/");
  if (!epic || !stem || rest.length) return false;
  const id = blobId(tree.get(vault + bytesOf(`epics/${epic}/stories/${stem}.md`)));
  if (!id) return false;
  const isDone = ([key, raw]) => key === "status" && String(scalarOf(raw)).toLowerCase() === "done";
  return blobs([id], (bytes) => !readFrontmatter(bytes)?.entries.some(isDone)).get(id);
}

// The zones in force on a tree: { zones, over(path), admits(zone, story), views }.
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
  const folded = new Map(zones.map((zone) => [zone, zone.paths?.map(fold)]));
  // Free of every zone, and free for a fence commit, only in a vault with a
  // candidate in force: a draft, which anyone may land, must not free a file that
  // a zone names.
  const views = new Set([...candidates].filter(([, reading]) => isInForce(reading)).flatMap(([adr]) => viewsOf(adr))
    .filter((path) => foldPath(path) !== null));
  const open = new Map();
  return {
    zones,
    views,
    over(path) {
      if (!zones.length || views.has(path)) return [];
      const name = foldPath(path);
      return zones.filter((zone) => name === null || !zone.paths || folded.get(zone).some((prefix) => isUnder(name, prefix)));
    },
    admits(zone, story) {
      if (story === null || !(zone.allow.includes(story) || zone.allow.includes(story.split("/")[0]))) return false;
      const key = `${vaultOf(zone.adr)}\n${story}`;
      if (!open.has(key)) open.set(key, isOpenStory(tree, blobs, vaultOf(zone.adr), story));
      return open.get(key);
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

function zoneInWords({ adr, allow, why, error }) {
  if (adr === null) return "the audit's own zone";
  if (error) return `${asWord(escapePath(adr))}, which cannot be read (${error}) and so is a zone over every path`;
  return `${asWord(escapePath(adr))}, ${whyInWords(why)}; allow: ${allow.length ? allow.map((name) => asWord(escapeText(name))).join(", ") : "nobody"}`;
}

// The zones over a path, as zonesOf() gives them.
export const zonesInWords = (zones, path) => (foldPath(path) === null ? "a path not valid UTF-8 lies in every zone" : zones.map(zoneInWords).join("; and "));
