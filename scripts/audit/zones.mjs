// waypost audit closure — zones.mjs
// The candidates and the zones of one revision (scope ADR, §2). A tree is a Map
// from a path, carried as git's bytes one character per byte, to "<mode> <id>".
import { fold, foldPath, isUnder } from "./fold.mjs";
import { readFrontmatter, scalarOf } from "./frontmatter.mjs";
import { readCandidate } from "./reader.mjs";

const VIEWS = ["kanban.md", "graph.md", "code-map.md"];
const PIN = ".github/waypost/pin";
const OWN_PATHS = [".github/workflows", ".github/waypost", ".github/dependabot.yml", ".github/dependabot.yaml"];

// `<vault>/adr/<name>.md`, the vault possibly the repository root.
export const isAdrPath = (path) => /(?:^|\/)adr\/[^/]+\.md$/.test(path);
// "" or a path that ends with a slash.
const vaultOf = (adrPath) => adrPath.slice(0, adrPath.lastIndexOf("adr/"));
export const viewsOf = (adrPath) => VIEWS.map((view) => vaultOf(adrPath) + view);

const blobId = (entry) => (entry && !entry.startsWith("160000") ? entry.slice(entry.indexOf(" ") + 1) : null);

// Map of path -> reading, for every file of a tree that holds `protect`.
// `blobs(ids)` gives a Map of id -> bytes.
export function candidatesOf(tree, blobs) {
  const ids = new Map();
  for (const [path, entry] of tree) if (isAdrPath(path) && blobId(entry)) ids.set(path, blobId(entry));
  const bytes = blobs([...new Set(ids.values())]), candidates = new Map();
  for (const [path, id] of ids) {
    const reading = readCandidate(bytes.get(id));
    if (!reading) continue;
    // No review could name such a file to its owner.
    candidates.set(path, foldPath(path) === null ? { error: "its path is not valid UTF-8" } : reading);
  }
  return candidates;
}

// Whether a story of the vault exists in the tree and is still open.
function isOpenStory(tree, blobs, vault, story) {
  const [epic, stem, ...rest] = story.split("/");
  if (!epic || !stem || rest.length) return false;
  const name = Buffer.from(`epics/${epic}/stories/${stem}.md`).toString("latin1");
  const id = blobId(tree.get(vault + name));
  if (!id) return false;
  const entries = readFrontmatter(blobs([id]).get(id))?.entries ?? [];
  return !entries.some(([key, raw]) => key === "status" && String(scalarOf(raw)).toLowerCase() === "done");
}

// The zones in force on a tree: { over(path), admits(zone, story), views }.
// A zone is { adr, paths, allow, why }: `adr` null for the audit's own zone,
// `paths` null for the zone over every path of an unreadable candidate.
export function zonesOf(tree, candidates, blobs) {
  const zones = [];
  for (const [adr, reading] of candidates) {
    if (reading.error) zones.push({ adr, paths: null, allow: [], why: null, error: reading.error });
    else if (reading.active) for (const zone of reading.zones) zones.push({ adr, ...zone });
  }
  if (tree.has(PIN)) zones.push({ adr: null, paths: OWN_PATHS, allow: [], why: null });
  const folded = new Map(zones.map((zone) => [zone, zone.paths?.map(fold)]));
  const views = new Set([...candidates.keys()].flatMap(viewsOf));
  const open = new Map();
  return {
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
