// waypost — peer-inbox.mjs
// Messages between the sessions that share one coordination directory (ADR
// "Find and ask", §3): `inbox/<sha-256 of the address>/<id>.json`, and
// `<id>.ack` beside it once the reader is done with it.
//
// Anyone who can write the directory can write a message under any name, so
// everything read here is data: bounded, checked again by the reader, and
// never acted on.
import { createHash, randomInt } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, readFileSync, rmdirSync, unlinkSync, writeSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { bindingInfo, projectRoot, resolveVaultPath, writeFileAtomic } from "./lib.mjs";
import { literal } from "./presence-places.mjs";
import { coordinationDirs, hostSlug, presenceDir } from "./presence-storage.mjs";

export const LIMITS = { text: 2048, file: 8192, paths: 20, perSender: 20, perRecipient: 200 };
export const MESSAGE_ID = /^[0-9a-z]{16}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const bytes = (s) => Buffer.byteLength(String(s), "utf8");
const addressHash = (address) => createHash("sha256").update(String(address)).digest("hex");
const inboxRoot = (vault) => join(coordinationDirs(vault).primary, "inbox");
const stat = (p) => { try { return lstatSync(p); } catch { return null; } };

// The ids in one address's box. One directory listing, no message opened: this
// is all the notice at the end of every command costs. A symlink in place of
// either directory is not followed.
export function box(vault, address) {
  const root = inboxRoot(vault), dir = join(root, addressHash(address));
  const out = { dir, ids: [], acked: new Set(), refused: null };
  for (const d of [root, dir]) {
    const st = stat(d);
    if (!st) return out;
    if (!st.isDirectory()) return { ...out, refused: `${d} is not a plain directory: not read` };
  }
  let names = [];
  try { names = readdirSync(dir); } catch (e) { return { ...out, refused: `${dir}: ${e.code || e.message}` }; }
  for (const n of names) {
    const m = /^([0-9a-z]{16})\.(json|ack)$/.exec(n);
    if (m) m[2] === "json" ? out.ids.push(m[1]) : out.acked.add(m[1]);
  }
  return out;
}

const isText = (v, max = LIMITS.file) => typeof v === "string" && bytes(v) <= max;
const orNull = (v) => v === null || v === undefined || isText(v);

function flaw(m, id) {
  if (!m || typeof m !== "object" || Array.isArray(m) || m.id !== id) return "not a message";
  if (!isText(m.text, LIMITS.text)) return `its text is missing or over ${LIMITS.text} bytes`;
  if (!m.sender || !isText(m.sender.session) || !orNull(m.sender.harness) || !orNull(m.sender.host)) return "it names no sender";
  const a = m.about;
  if (!a || !Array.isArray(a.paths) || a.paths.length > LIMITS.paths || !a.paths.every((p) => isText(p)) || !orNull(a.story)) return "what it is about is malformed";
  if (m.reply_to && !MESSAGE_ID.test(m.reply_to)) return "what it answers is malformed";
  return null;
}

// The checked fields and no others, or { id, unreadable: why }: a key the format
// does not have (`unreadable` itself) must not reach the page. Never throws: a
// bad file is named and can still be acknowledged.
export function readMessage(dir, id) {
  const file = join(dir, `${id}.json`), st = stat(file);
  if (!st) return { id, unreadable: "gone" };
  if (!st.isFile()) return { id, unreadable: "not a regular file" };
  if (st.size > LIMITS.file) return { id, unreadable: `${st.size} bytes, over the ${LIMITS.file} limit` };
  let m;
  try { m = JSON.parse(readFileSync(file, "utf8")); } catch (e) { return { id, unreadable: e.code || "not JSON" }; }
  const why = flaw(m, id);
  if (why) return { id, unreadable: why };
  const { sender, about } = m, str = (v) => (typeof v === "string" ? v : null);
  return { id, to: str(m.to), sender: { session: sender.session, harness: str(sender.harness), host: str(sender.host) }, at: str(m.at),
    release: m.release === true, about: { paths: about.paths, story: str(about.story) }, text: m.text, reply_to: m.reply_to || null };
}

// ─── Writing ───────────────────────────────────────────────────────────

// A sandbox that may read .git but not write it (Codex by default) is the
// expected case, not a crash.
export function writeRefusal(e, dir) {
  return ["EROFS", "EPERM", "EACCES"].includes(e && e.code)
    ? `this session cannot write ${dir} (${e.code}), a sandbox perhaps: from here messages can be read, not sent or acknowledged`
    : `${dir}: ${(e && e.message) || e}`;
}

// Why this message may not go to this address, or null.
export function overLimit(vault, address, message) {
  if (bytes(message.text) > LIMITS.text) return `the text is ${bytes(message.text)} bytes, ${LIMITS.text} at most: put the details in a file and name it`;
  if (message.about.paths.length > LIMITS.paths) return `${message.about.paths.length} paths, ${LIMITS.paths} at most`;
  if (bytes(encode(message)) > LIMITS.file) return `the message takes ${bytes(encode(message))} bytes, ${LIMITS.file} at most`;
  const b = box(vault, address);
  if (b.refused) return b.refused;
  const open = b.ids.filter((id) => !b.acked.has(id));
  if (open.length >= LIMITS.perRecipient) return `${open.length} messages already wait there unacknowledged: it must acknowledge some first (waypost inbox --ack-all)`;
  if (open.length < LIMITS.perSender) return null; // no message opened for the usual box
  const mine = open.filter((id) => { const m = readMessage(b.dir, id); return !m.unreadable && m.sender.session === message.sender.session; }).length;
  return mine >= LIMITS.perSender ? `${mine} messages of this session already wait there unacknowledged: it must acknowledge some first` : null;
}

const encode = (m) => JSON.stringify(m, null, 2) + "\n";
export const newId = () => Array.from({ length: 16 }, () => randomInt(36).toString(36)).join("");

export function send(vault, message) {
  const { dir } = box(vault, message.to);
  mkdirSync(dir, { recursive: true });
  writeFileAtomic(join(dir, `${message.id}.json`), encode(message), { sweep: false });
}

export function acknowledge(b, id) {
  writeFileAtomic(join(b.dir, `${id}.ack`), "", { sweep: false });
  b.acked.add(id);
}

// ─── Reading order ─────────────────────────────────────────────────────

// Senders' clocks disagree, so messages stand in the order this host first saw
// them; those first seen together, by the file's own time. The record sits
// beside the liveness observations and is a cache: without it only the order
// among old messages is lost. Entries of other addresses are kept.
const seenPath = () => join(projectRoot(), ".waypost", "state", `inbox.${hostSlug()}.json`);

export function inOrder(address, b) {
  const file = seenPath(), key = addressHash(address);
  let all = {};
  try { all = JSON.parse(readFileSync(file, "utf8")) || {}; } catch { /* first time, or lost */ }
  const known = (all[key] && typeof all[key] === "object" && all[key]) || {};
  let next = Math.max(0, ...Object.values(known).map(Number).filter(Number.isFinite));
  const rank = Object.fromEntries(b.ids.filter((id) => Number.isFinite(known[id])).map((id) => [id, known[id]]));
  const fresh = b.ids.filter((id) => !Number.isFinite(known[id])).map((id) => ({ id, at: stat(join(b.dir, `${id}.json`))?.mtimeMs || 0 }));
  for (const f of fresh.sort((x, y) => x.at - y.at || x.id.localeCompare(y.id))) rank[f.id] = ++next;
  if (fresh.length || Object.keys(known).length !== b.ids.length) {
    if (b.ids.length) all[key] = rank; else delete all[key];
    try { mkdirSync(dirname(file), { recursive: true }); writeFileAtomic(file, JSON.stringify(all) + "\n", { sweep: false }); } catch { /* a cache */ }
  }
  return [...b.ids].sort((x, y) => rank[x] - rank[y]);
}

// ─── Showing one ───────────────────────────────────────────────────────

export function ago(ms) {
  const m = Math.floor(ms / 60_000);
  return m < 1 ? "under a minute ago" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`;
}

const RELEASE = "If your own rules allow it, commit your verified work on these paths and release the lease (`waypost lease release <path>`) — only if every change in them is yours; "
  + "otherwise answer `not yet: <path> also carries changes that are not mine`.";
const CLAIM = "If your own rules allow it, commit your verified work on this story and release it with `waypost sessions --release` — only if every change you commit is yours; otherwise answer `not yet`.";

export function entry(m, acked, all, field = all ? Infinity : 200) {
  const more = all ? "--json" : "--all";
  const s = (v, max) => (/^[\w.@+/:-]+$/.test(String(v)) && String(v).length <= max ? String(v) : literal(v, max, more));
  if (m.unreadable) return `${m.id}  not shown: ${m.unreadable}${acked ? " [acknowledged]" : ""}\n`;
  const age = Date.now() - Date.parse(m.at), paths = m.about.paths;
  const about = [
    paths.length && `${paths.slice(0, all ? undefined : 5).map((p) => s(p, field)).join(", ")}${!all && paths.length > 5 ? `, ${paths.length - 5} more: --all` : ""}`,
    m.about.story && `story ${s(m.about.story, field)}`,
  ].filter(Boolean).join("; ");
  const when = Number.isNaN(age) ? "at an unknown time" : age < -60_000 ? "dated in the future" : ago(Math.max(0, age));
  const out = `${m.id}  from ${s(m.sender.session, field)} (${s(m.sender.harness || "?", field)}) on ${s(m.sender.host || "?", field)}, `
    + `${when}${acked ? " [acknowledged]" : ""}\n`
    + (m.reply_to ? `  answers ${m.reply_to}\n` : "") + (about ? `  about ${about}\n` : "")
    + `  ${literal(m.text, all ? Infinity : 4096, more)}\n`
    + (m.release ? `  It asks for a release${paths.length || m.about.story ? "" : ", but names no path or story: ask which"}.\n` : "")
    + (m.release && paths.length ? `  ${RELEASE}\n` : "") + (m.release && m.about.story ? `  ${CLAIM}\n` : "");
  // Full fields, unless this message alone would overrun the page of `--all`.
  return field === Infinity && bytes(out) > 30 * 1024 ? entry(m, acked, all, 600) : out;
}

// ─── Cleanup ───────────────────────────────────────────────────────────

const remove = (p) => { try { unlinkSync(p); return true; } catch { return false; } };

// What this address acknowledged more than a week ago. Unacknowledged messages
// are never deleted by reading.
export function dropOld(b, now = Date.now()) {
  for (const id of [...b.acked]) {
    const st = stat(join(b.dir, `${id}.ack`));
    if (!st || now - st.mtimeMs < 7 * DAY_MS) continue;
    const had = b.ids.includes(id);
    if (had && !remove(join(b.dir, `${id}.json`))) continue;
    remove(join(b.dir, `${id}.ack`));
    b.ids = b.ids.filter((x) => x !== id);
    b.acked.delete(id);
  }
}

// Boxes whose address has no presence record (a story claim is part of one),
// once their newest message is a month old. Only this module's own files go; a
// directory holding anything else stays, and counts once.
export function pruneInboxes(vault, { now = Date.now(), dryRun = false } = {}) {
  const root = inboxRoot(vault);
  if (!stat(root)?.isDirectory()) return 0;
  let present = [], boxes = [];
  try { present = readdirSync(presenceDir(vault)); } catch (e) { if (e.code !== "ENOENT") return 0; }
  try { boxes = readdirSync(root); } catch { return 0; }
  const kept = new Set(present.filter((n) => n.endsWith(".json")).map((n) => addressHash(n.slice(0, -5))));
  let removed = 0;
  for (const name of boxes) {
    const dir = join(root, name), st = stat(dir);
    if (!/^[0-9a-f]{64}$/.test(name) || kept.has(name) || !st || !st.isDirectory()) continue;
    let names = [];
    try { names = readdirSync(dir); } catch { continue; }
    const files = names.filter((n) => /^[0-9a-z]{16}\.(json|ack)$/.test(n));
    if (names.length && !files.length) continue;
    const newest = Math.max(...files.filter((n) => n.endsWith(".json")).map((n) => stat(join(dir, n))?.mtimeMs || now), files.length ? 0 : st.mtimeMs);
    if (now - newest < 30 * DAY_MS) continue;
    if (!dryRun) { for (const n of files) remove(join(dir, n)); try { rmdirSync(dir); } catch { /* something else is in it */ } }
    removed++;
  }
  return removed;
}

// ─── The notice ────────────────────────────────────────────────────────

// One fixed line at the end of every working command: a count, never a word of
// a sender's, and plain ASCII, since writeSync() does not convert it for a Windows
// console. Synchronous, for an exit handler, and best-effort: a closed
// stderr must not change the command's exit status, and neither must a broken
// binding, on which readConfig() exits: it is parsed here first.
export function notice() {
  try {
    const self = process.env.WAYPOST_SESSION_ID, direct = process.env.WAYPOST_VAULT;
    const vault = direct ? resolve(direct) : resolveVaultPath(JSON.parse(readFileSync(bindingInfo().path, "utf8")).vault_path);
    if (!vault || !self) return;
    const b = box(vault, self), n = b.ids.filter((id) => !b.acked.has(id)).length;
    if (n) writeSync(2, `waypost: ${n} unacknowledged message${n > 1 ? "s" : ""} from other sessions: run \`waypost inbox\` in the shell\n`);
  } catch { /* advisory */ }
}
