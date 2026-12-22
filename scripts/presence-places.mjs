// waypost — presence-places.mjs
// Which working tree a record's session is in, as seen from here, and how what
// it wrote about itself is printed (ADR "Find and ask", §1, §2, §4).
//
// A project root cannot say it: the same checkout is /Users/… on one host and
// \\Mac\… on another. `git_dir` against `common_dir` can — both are git's
// canonical spelling on the writer's own host, so no two hosts' paths are ever
// compared.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { gitDirs, readConfig } from "./lib.mjs";
import { idHost } from "./lib-session-identity.mjs";
import { leaseKey, sameLease, vaultOffset } from "./presence-checkout.mjs";
import { sameHost } from "./presence-host.mjs";
import { coordinationDirs } from "./presence-storage.mjs";

const norm = (p) => String(p || "").replace(/\\/g, "/").replace(/\/+$/, "");

// "main", "worktree <name>", or null for anything else.
export function treeOf(rec) {
  const common = norm(rec && rec.common_dir), git = norm(rec && rec.git_dir);
  if (!common || !git) return null;
  if (git === common) return "main";
  const prefix = `${common}/worktrees/`;
  const name = git.startsWith(prefix) ? git.slice(prefix.length) : "";
  return name && !name.includes("/") && name !== "." && name !== ".." ? `worktree ${name}` : null;
}

// This process's own tree. Null when the records live outside this
// repository's git dir (a moved `coordination_dir`, a vault outside the
// checkout): another repository's or clone's may lie beside ours there.
export function ownTree() {
  const cfg = readConfig(), { common, git } = gitDirs();
  const place = cfg && cfg.vault_path ? norm(coordinationDirs(cfg.vault_path).primary) : "";
  return { common, tree: common && place.startsWith(`${common}/`) ? treeOf({ common_dir: common, git_dir: git }) : null };
}

// A linked worktree nobody can work in any more. Only this host can say its
// path is missing: another host's worktree lives at a path that means nothing
// here.
function removed(rec, name, common) {
  const admin = join(common, "worktrees", name);
  if (!existsSync(admin)) return true;
  if (existsSync(join(admin, "locked")) || !sameHost(rec)) return false;
  try {
    const target = readFileSync(join(admin, "gitdir"), "utf8").trim();
    return Boolean(target) && !existsSync(dirname(resolve(admin, target)));
  } catch { return false; }
}

export function placeOf(rec, own = ownTree()) {
  const tree = treeOf(rec);
  if (!own.tree || !tree) return { kind: "unknown", text: "place unknown" };
  const elsewhere = !sameHost(rec) && rec.host ? shown(rec.host) : null;
  if (tree === own.tree) return { kind: "this-tree", text: elsewhere ? `this tree (via ${elsewhere})` : "this tree" };
  const name = tree === "main" ? null : tree.slice("worktree ".length);
  const label = name ? `worktree ${shown(name)}` : "main";
  if (name && !rec.live && removed(rec, name, own.common)) return { kind: "removed", text: `removed ${label}` };
  return { kind: "sibling", text: elsewhere ? `${label} on ${elsewhere}` : `sibling worktree (${label})` };
}

// ─── Which leases concern a path ───────────────────────────────────────
//
// leaseKey() has two bases, so a lease on `docs` and the vault file
// `docs/vault/adr/x.md` share no prefix. Project-relative, they do.
export function projectPath(key, vault) {
  if (key.base !== "vault") return key.path;
  const off = vaultOffset(vault);
  if (off === null) return key.path ? `${norm(vault)}/${key.path}` : norm(vault);
  return [off === "." ? "" : off, key.path].filter(Boolean).join("/");
}

// "exact", "directory" (the lease is on a directory above the path), "inside"
// (the path is a directory above the lease), or null.
export function leaseRelation(lease, key, vault) {
  const path = projectPath(key, vault);
  // The rule the refusals use, the legacy spelling included (commit.mjs).
  if (sameLease(lease, key) || (!lease.base && sameLease(lease, { path }))) return "exact";
  const above = (dir, p) => {
    if (dir === "") return p !== "";
    const parts = p.split("/"), n = dir.split("/").length;
    return parts.length > n && sameLease({ path: dir }, { path: parts.slice(0, n).join("/") });
  };
  const held = lease.base ? [projectPath(lease, vault)] : [projectPath({ base: "vault", path: lease.path }, vault), lease.path];
  if (held.some((h) => above(h, path))) return "directory";
  return held.some((h) => above(path, h)) ? "inside" : null;
}

// ─── Ids that may not answer ───────────────────────────────────────────

const noTag = (id) => String(id).replace(/-wt[0-9a-f]{6}$/, "");
const noHarness = (id, harness) => {
  const h = String(harness || "").replace(/[^\w.-]+/g, "_"); // as the id was pinned
  return h && id.startsWith(`${h}-`) ? id.slice(h.length + 1) : id;
};

// `<host>-<parent pid>` (lib-session-identity.mjs) names the harness session
// only when that parent IS the harness; from a passing shell the next command
// gets another id. Host and harness come from the record's own fields: a host
// name may end in digits itself.
export function oneShot(rec) {
  if (!rec || !rec.host) return false;
  const id = noHarness(noTag(rec.session), rec.harness);
  const host = idHost(rec.host);
  if (!id.startsWith(`${host}-`)) return false;
  const pid = id.slice(host.length + 1);
  if (!/^\d+$/.test(pid)) return false;
  const procs = [rec.proc, ...(Array.isArray(rec.procs) ? rec.procs : [])].filter((p) => p && p.pid);
  return procs.length ? !procs.some((p) => String(p.pid) === pid) : Number(rec.seq) === 1;
}

export function possiblySelf(rec, self, harness) {
  if (!self || rec.session === self) return false;
  return noHarness(noTag(rec.session), rec.harness) === noHarness(noTag(self), harness || rec.harness);
}

// ─── Printing ──────────────────────────────────────────────────────────

// Fields a session wrote about itself: bare when plain, otherwise a JSON
// literal with every control, format and separator character and variation
// selector escaped, so none of them can hide text or drive a terminal.
const MAX_SHOWN = 300;
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\p{Variation_Selector}]|(?! )\p{Zs}/gu;
const units = (s) => Array.from({ length: s.length }, (_, i) => `\\u${s.charCodeAt(i).toString(16).padStart(4, "0")}`).join("");
export const escapeHidden = (json) => json.replace(HIDDEN, units);

// Always a literal, cut so that what is printed stays within `max` bytes.
export function literal(v, max = Infinity, more = "--all") {
  const s = String(v);
  let out = "", size = 2, left = 0;
  for (const ch of s) {
    const e = escapeHidden(JSON.stringify(ch).slice(1, -1));
    if (left || (size += Buffer.byteLength(e)) > max) left++; else out += e;
  }
  return `"${out}"${left ? ` (${left} more characters: ${more})` : ""}`;
}

export function shown(v) {
  const s = String(v);
  if (/^[\w.@+/:-]{1,300}$/.test(s)) return s;
  const cut = [...s].slice(0, MAX_SHOWN).join("");
  return escapeHidden(JSON.stringify(cut)) + (cut.length < s.length ? "…" : "");
}

export const holder = (r) => `${shown(r.session)} on ${shown(r.host)} (${r.harness ? shown(r.harness) : "?"})`;

export const listed = (items, limit) => items.slice(0, limit).join(", ")
  + (items.length > limit ? `, ${items.length - limit} more: --all` : "");

// A path as it can be pasted into sh, zsh, PowerShell or cmd without quotes,
// or null. `./` rescues a first character that only means something there
// (`-x`, `.5`, `@types`, `=x`); anything else needs the reader's own quoting.
export function barePath(path) {
  const p = String(path);
  if (/^[A-Za-z_][A-Za-z0-9._/+-]*$/.test(p)) return p;
  return /^[-.@=~#+0-9][A-Za-z0-9._/+-]*$/.test(p) ? `./${p}` : null;
}

// The next step a refusal prints for these project-relative paths.
export function whoLines(paths, indent = "") {
  const unique = [...new Set(paths)], all = unique.slice(0, 20);
  const bare = all.map(barePath);
  const safe = bare.filter(Boolean);
  const lines = safe.length ? [`${indent}Who and where: waypost who ${safe.join(" ")}`] : [];
  all.forEach((p, i) => { if (!bare[i]) lines.push(`${indent}Who and where: waypost who <path>, the path being ${shown(p)} (quote it for your shell)`); });
  if (unique.length > all.length) lines.push(`${indent}(${unique.length - all.length} more path(s) not named here)`);
  return lines.map((l) => l + "\n").join("");
}

// One `waypost ask` per holder a refusal names: [{ session, paths, story, release }].
export function askLines(asks, indent = "") {
  const by = new Map();
  for (const a of asks) {
    const had = by.get(a.session);
    if (had) had.paths = [...new Set([...had.paths, ...(a.paths || [])])];
    else by.set(a.session, { ...a, paths: [...new Set(a.paths || [])] });
  }
  const plain = (v) => /^[A-Za-z_][A-Za-z0-9._/+-]*$/.test(String(v));
  return [...by.values()].map((a) => {
    const beside = [], paths = a.paths.slice(0, 20), odd = paths.filter((p) => !barePath(p));
    const id = plain(a.session) ? a.session : (beside.push(`<session> is ${shown(a.session)}`), "<session>");
    const story = !a.story ? "" : ` --story ${plain(a.story) ? a.story : (beside.push(`<story> is ${shown(a.story)}`), "<story>")}`;
    if (odd.length) beside.push(`<path> is ${odd.map(shown).join(", then ")}`);
    return `${indent}Ask: waypost ask ${id}${paths.map((p) => ` --path ${barePath(p) || "<path>"}`).join("")}${story}${a.release ? " --release" : ""} -m "<text>"`
      + (beside.length ? `   (${beside.join("; ")}: quote it for your shell)` : "") + "\n";
  }).join("");
}

// The project-relative spelling of an argument, for whoLines() and askLines().
export const spelled = (arg, vault) => projectPath(leaseKey(arg, vault), vault);
