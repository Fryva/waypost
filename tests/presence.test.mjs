import "./host-home.mjs";
// waypost — presence, leases and cross-OS safety on a shared vault (ADR-0007).
// The cases that matter here cannot be produced by running the tool normally:
// a peer whose clock is wrong, a sync client that duplicates a file, a device
// that vanishes. They are constructed on disk directly.
//   node --test tests/*.test.mjs

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync as fsMkdtemp, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, unlinkSync, realpathSync, symlinkSync } from "node:fs";
import { join, dirname, delimiter } from "node:path";
import { tmpdir, hostname, platform } from "node:os";
import { spawnSync, spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  beat, peers, acquire, release, readLeases, winnerOf, storageOf, presenceDir, leaseDir, vaultRel,
  prunePresence, pruneOldPlace, clearPresence, harnessProcess, LIVE_WINDOW_MS, sharedTree, vaultOffset, processGone, processTable, startTicks, coordinationDirs,
} from "../scripts/presence.mjs";
import { claimsOf } from "../scripts/sessions.mjs";
import { leaseRunEnd } from "../scripts/presence-lease-groups.mjs";
import { gitCommonDir } from "../scripts/lib.mjs";
import { checkPortableNames, checkProcessTable } from "../scripts/doctor.mjs";
import { ambientEnv } from "./env.mjs";

// Every temp dir this file makes goes through here and is removed once its
// tests finish, so a run leaves nothing behind in $TMPDIR (WP-17).
const TMP_DIRS = [];
const mkdtempSync = (prefix) => { const p = fsMkdtemp(prefix); TMP_DIRS.push(p); return p; };
after(() => { for (const p of TMP_DIRS) rmSync(p, { recursive: true, force: true }); });

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));

// A path spelled the way POSIX spells it. These assertions are about the
// SHAPE of a path — which directory it ends up in — and Windows spells that
// same shape with a backslash, so the separator is normalised before the
// comparison rather than asserted (WP-18, the Windows pass).
const slashed = (p) => String(p).replace(/[\\]/g, "/");

const Waypost = join(REPO, "bin", "waypost");

function project() {
  const proj = mkdtempSync(join(tmpdir(), "waypost-p-"));
  spawnSync("git", ["init", "-q"], { cwd: proj });
  spawnSync(process.execPath, [Waypost, "bind", join(proj, "vault")], {
    encoding: "utf8", env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
  });
  return { proj, vault: join(proj, "vault") };
}

// A peer on another device, written the way that device would write it. Like
// `beat()`, a rewrite of an existing record keeps its started_at (that is what
// tells "same session, still here" from "same id, new session"); pass
// `started_at` explicitly to write a fresh incarnation.
function peerFile(vault, { session, seq = 1, at = new Date().toISOString(), host = "otherbox", os = "win32-10", harness = "codex", claim = null, started_at = null, project_root = "C:\\work\\proj", vault_rel = null, proc = null, common_dir = null }) {
  mkdirSync(pdir(vault), { recursive: true });
  const file = join(pdir(vault), `${session}.json`);
  let prev = null;
  try { prev = JSON.parse(readFileSync(file, "utf8")); } catch {}
  writeFileSync(file, JSON.stringify({
    session, host, os, harness, seq, at, started_at: started_at || (prev && prev.started_at) || at, project_root, vault_rel, proc, common_dir, claim,
  }, null, 2), "utf8");
}

// A lease as the other device would have written it: its own host, OS and
// harness. Writing it locally would describe THIS machine, which is exactly the
// distinction the protocol is about.
//
// The filename is keyed by session (C-1/G-3: two sessions racing on one path
// must land in two different files, never the same one) — parameterized by
// `session` rather than a fixed "remote" suffix, so two fake remote leases for
// the same path (two different sessions) do not collide with each other on
// disk either.
function leaseFile(vault, { path, session, host = "otherbox", os = "win32", harness = "cursor", acquired_at = new Date().toISOString() }) {
  mkdirSync(ldir(vault), { recursive: true });
  const slug = `${path.replace(/[^\w.-]+/g, "_").slice(0, 80)}.remote.${String(session).replace(/[^\w.-]+/g, "_")}.json`;
  writeFileSync(join(ldir(vault), slug), JSON.stringify({ path, session, host, os, harness, acquired_at }, null, 2), "utf8");
}

// Coordination directories resolve against the PROJECT root (ADR-0010): a test
// that asks for them outside withProject would get the vault-shape fallback.
// Every fixture vault is <proj>/vault, so the project is the vault's parent.
const pdir = (vault) => withProject(dirname(vault), () => presenceDir(vault));
const ldir = (vault) => withProject(dirname(vault), () => leaseDir(vault));

function withProject(proj, fn) {
  const prev = process.env.WAYPOST_PROJECT_DIR;
  process.env.WAYPOST_PROJECT_DIR = proj;
  try { return fn(); } finally {
    if (prev === undefined) delete process.env.WAYPOST_PROJECT_DIR; else process.env.WAYPOST_PROJECT_DIR = prev;
  }
}

// ─── liveness without a shared clock ───────────────────────────────────

test("a peer whose clock is hours off is still judged by OUR clock", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    // First sight: we have no history, so its own timestamp is trusted once —
    // and a timestamp from the future (a device set ahead) must not read as dead.
    peerFile(vault, { session: "ahead", seq: 1, at: new Date(Date.now() + 6 * 3600e3).toISOString() });
    peerFile(vault, { session: "behind", seq: 1, at: new Date(Date.now() - 6 * 3600e3).toISOString() });
    let view = peers(vault, { self: "me" });
    assert.equal(view.peers.find((p) => p.session === "ahead").live, true,
      "a clock set ahead is not evidence of death");
    assert.equal(view.peers.find((p) => p.session === "behind").live, false,
      "…and one far behind is treated as stale on first sight only");

    // From now on, only what WE observe counts: the counter moves, so it is
    // live, no matter what its own timestamps say.
    peerFile(vault, { session: "behind", seq: 2, at: new Date(Date.now() - 6 * 3600e3).toISOString() });
    view = peers(vault, { self: "me" });
    const p = view.peers.find((x) => x.session === "behind");
    assert.equal(p.live, true, "the counter moved while we were watching — that is liveness");
    assert.equal(p.basis, "observed locally");

    // And a counter that stops moving goes quiet by our clock alone.
    view = peers(vault, { self: "me", now: Date.now() + LIVE_WINDOW_MS + 60_000 });
    assert.equal(view.peers.find((x) => x.session === "behind").live, false);
  });
});

test("a heartbeat is one small write that only ever moves its counter forward", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    const a = beat(vault, "s1", { harness: "claude" });
    const b = beat(vault, "s1", { harness: "claude" });
    assert.equal(b.seq, a.seq + 1);
    assert.equal(b.started_at, a.started_at, "the session keeps its start time across beats");
    assert.equal(b.host, hostname().split(".")[0]);
    assert.ok(b.os.includes("-"), "the record says which OS it came from");
  });
});

test("a sync client's conflicted copies are reported, never read as peers", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    beat(vault, "s1", {});
    mkdirSync(pdir(vault), { recursive: true });
    writeFileSync(join(pdir(vault), "s1 2.json"), "{}", "utf8");                        // iCloud
    writeFileSync(join(pdir(vault), "s1 (conflicted copy 2026-09-01).json"), "{}", "utf8"); // Dropbox
    const view = peers(vault, { self: "s1" });
    // `waypost bind` in the fixture beats too, so count only what came from s1:
    // the point is that its duplicates did not become extra sessions.
    assert.deepEqual(view.peers.filter((p) => p.session === "s1").length, 1,
      "duplicates are not extra sessions");
    assert.equal(view.conflicts.length, 2, "…they are evidence that two devices wrote at once");
  });
});

test("prunePresence removes only records that are gone, ours excepted, and quiet past the threshold (P3-1, G-11)", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    beat(vault, "me", {}); // our own record — never reaped, however quiet
    peerFile(vault, { session: "live-remote", seq: 1 });
    peers(vault, { self: "me" }); // seed the observations cache for these two
    peerFile(vault, { session: "gone-recent", seq: 1, at: new Date(Date.now() - 3600e3).toISOString() });
    peerFile(vault, { session: "gone-stale", seq: 1, at: new Date(Date.now() - 25 * 3600e3).toISOString() });
    mkdirSync(pdir(vault), { recursive: true });
    writeFileSync(join(pdir(vault), "gone-stale 2.json"), "{}", "utf8"); // a conflicted copy

    const now = Date.now() + LIVE_WINDOW_MS + 60_000; // past the plain liveness window for everyone but "me"
    const removed = prunePresence(vault, { self: "me", now });
    assert.equal(removed, 1, "only the one record quiet for more than 24h is reaped");

    const remaining = readdirSync(pdir(vault));
    assert.ok(remaining.includes("me.json"), "our own record is never pruned, no matter how quiet");
    assert.ok(remaining.includes("live-remote.json"), "a merely-quiet-for-a-while peer is not stale yet");
    assert.ok(remaining.includes("gone-recent.json"), "quiet less than 24h — not old enough to reap");
    assert.ok(!remaining.includes("gone-stale.json"), "quiet more than 24h and not live — the normal path reaps it");
    assert.ok(remaining.includes("gone-stale 2.json"), "a conflicted copy is never read as a peer, so it is never reaped either");
  });
});

test("`waypost sessions --prune` also prunes stale presence, and the text mode hints at it before anyone asks", () => {
  const { proj, vault } = project();
  const run = (args) => spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "me" },
  });
  mkdirSync(pdir(vault), { recursive: true });
  writeFileSync(join(pdir(vault), "long-gone.json"), JSON.stringify({
    session: "long-gone", host: "otherbox", os: "linux-6", harness: "codex", seq: 1,
    at: new Date(Date.now() - 48 * 3600e3).toISOString(),
    started_at: new Date(Date.now() - 48 * 3600e3).toISOString(), project_root: "/elsewhere",
  }), "utf8");

  const pruned = JSON.parse(run(["sessions", "--prune", "--json"]).stdout);
  assert.equal(pruned.pruned_presence, 1, "a 48h-quiet, first-sight peer is reaped by --prune");
  assert.ok(!readdirSync(pdir(vault)).includes("long-gone.json"));
});

test("`--older-than` lowers the reaping threshold explicitly, and never reaps a session still running here", () => {
  const { proj, vault } = project();
  const me = hostname().split(".")[0];
  const run = (args) => spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "me" },
  });
  const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  withProject(proj, () => {
    const mine = beat(vault, "me", { harness: "claude" });
    peerFile(vault, { session: "seven-h", host: "otherbox", at: ago(7) });
    peerFile(vault, { session: "five-h", host: "otherbox", at: ago(5) });
    if (mine.proc) {
      // 30h quiet on paper, but its harness — ours, for the test — is still running here.
      peerFile(vault, { session: "idle-here", host: me, at: ago(30), proc: mine.proc });
    }
    assert.equal(prunePresence(vault, { self: "me", maxAgeMs: 6 * 3600e3, dryRun: true }), 1);
  });

  // "0s" and "0.0001s": a threshold of nothing is not a threshold.
  for (const [span, why] of [["6x", /not a span of time/], ["6", /no unit/], ["0s", /too short/], ["0.0001s", /too short/]]) {
    const bad = run(["sessions", "--prune", "--older-than", span, "--json"]);
    assert.equal(bad.status, 1, span);
    assert.match(bad.stderr, why);
    assert.match(bad.stderr, /nothing was pruned\n  for example: waypost sessions --prune --older-than 6h$/m);
    assert.ok(readdirSync(pdir(vault)).includes("seven-h.json"), span);
  }
  const alone = run(["sessions", "--older-than", "6h", "--json"]);
  assert.notEqual(alone.status, 0);
  assert.match(alone.stderr, /only means something with --prune/);

  const pruned = JSON.parse(run(["sessions", "--prune", "--older-than", "5h60m", "--json"]).stdout);
  assert.equal(pruned.older_than_ms, 6 * 3600e3);
  assert.equal(pruned.pruned_presence, 1, "seven hours is past six; five is not");
  const left = readdirSync(pdir(vault));
  assert.ok(left.includes("five-h.json"));
  assert.ok(!left.includes("seven-h.json"));
  if (platform() !== "win32") assert.ok(left.includes("idle-here.json"), "a session whose harness still runs here is idle, not gone");
});

// ─── leases ────────────────────────────────────────────────────────────

test("a lease is refused while the holder is live, and taken over once it is not", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    peerFile(vault, { session: "remote", seq: 1 });
    peers(vault, { self: "me" });                       // observe it once: live
    leaseFile(vault, { path: "src/auth.ts", session: "remote" });

    const refused = acquire(vault, ["src/auth.ts"], { sessionId: "me", settleMs: 0 });
    assert.equal(refused.results[0].ok, false);
    assert.equal(refused.results[0].reason, "held");
    assert.equal(refused.results[0].by.host, "otherbox", "the refusal names the device, not just the session");

    // The remote device goes quiet: its lease is advisory, so it must not hold
    // the file hostage forever.
    const later = Date.now() + LIVE_WINDOW_MS + 60_000;
    const taken = acquire(vault, ["src/auth.ts"], { sessionId: "me", settleMs: 0, now: later });
    assert.equal(taken.results[0].ok, true);
    const mine = readLeases(vault, { self: "me", now: later }).find((l) => l.path === "src/auth.ts");
    assert.equal(mine.session, "me");
    assert.equal(mine.taken_over_from.session, "remote", "the takeover is recorded, not silent");
  });
});

test("acquire --force overrides a live rival, marks the result forced, and leaves the rival's own record on disk (P3-8)", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    peerFile(vault, { session: "remote", seq: 1 });
    peers(vault, { self: "me" });                       // observe it once: live
    leaseFile(vault, { path: "src/auth.ts", session: "remote" });

    const forced = acquire(vault, ["src/auth.ts"], { sessionId: "me", settleMs: 0, force: true });
    assert.equal(forced.results[0].ok, true);
    assert.equal(forced.results[0].forced, true, "forcing over a LIVE rival must read differently from an uncontested acquire");
    assert.equal(forced.results[0].over, "remote");

    const rows = readLeases(vault, { self: "me" });
    assert.ok(rows.some((l) => l.session === "me" && l.path === "src/auth.ts"), "our own lease is written");
    assert.ok(rows.some((l) => l.session === "remote" && l.path === "src/auth.ts"),
      "the live rival's own record survives — force overrides it, it does not destroy someone else's file (only a STALE rival is removed)");
  });
});

test("sessions whose ids share their first 40 characters keep separate lease files; an id of 40 or fewer keeps its file name", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    const head = "opencode-" + "x".repeat(31), one = `${head}-one`, two = `${head}-two`;
    assert.equal(head.length, 40);
    const take = (sessionId, path, force = false) => acquire(vault, [path], { sessionId, settleMs: 0, force }).results[0];
    const holders = (path) => readLeases(vault).filter((l) => l.path === path).map((l) => l.session).sort();
    for (const session of [one, two]) peerFile(vault, { session });

    assert.equal(take(one, "a.ts").ok, true);
    assert.equal(take(two, "a.ts", true).over, one);
    assert.deepEqual(holders("a.ts"), [one, two], "the forced lease leaves the other session's record on disk");
    assert.deepEqual(release(vault, { sessionId: two }), ["a.ts"]);
    assert.deepEqual(holders("a.ts"), [one]);

    // The names written before long ids got a hash: existing leases stay the same files.
    for (const id of ["me", head]) {
      take(id, "b.ts");
      const names = readdirSync(ldir(vault));
      assert.ok(names.includes(`b.ts.dcwkfh.${id}.json`), names.join(", "));
    }

    // A long id's lease from before, under the cut name: another session's force leaves it, its own session
    // releases it with the new one, and a stale one is taken over.
    const old = (path, hash, session) => writeFileSync(join(ldir(vault), `${path}.${hash}.${head}.json`),
      JSON.stringify({ path, base: "project", session, host: "otherbox", acquired_at: new Date().toISOString() }));
    old("c.ts", "dcxc5q", one);
    take(two, "c.ts", true);
    assert.deepEqual(holders("c.ts"), [one, two]);
    take(one, "c.ts", true);
    release(vault, { sessionId: one });
    assert.deepEqual(holders("c.ts"), [two]);
    old("d.ts", "dcy3vz", `${head}-gone`);
    take(two, "d.ts");
    assert.deepEqual(holders("d.ts"), [two], "a stale one is taken over, its file with it");
  });
});

test("`waypost lease --force` reports the override in its own words (P3-8)", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    peerFile(vault, { session: "remote", seq: 1 });
    peers(vault, { self: "me" });
    leaseFile(vault, { path: "src/auth.ts", session: "remote" });
  });
  const r = spawnSync(process.execPath, [Waypost, "lease", "src/auth.ts", "--force"], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "me" },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^leased\s+src\/auth\.ts {2}\(forced over remote\)$/m);
});

test("two devices that acquire at once converge on one owner, both computing the same winner", () => {
  const a = { path: "src/x.ts", session: "alpha", acquired_at: "2026-09-01T10:00:00.000Z" };
  const b = { path: "src/x.ts", session: "beta", acquired_at: "2026-09-01T10:00:00.000Z" };
  assert.equal(winnerOf(a, b), a, "same instant: the session id breaks the tie");
  assert.equal(winnerOf(b, a), a, "…and the rule is symmetric, so both sides agree");
  const earlier = { ...b, acquired_at: "2026-09-01T09:59:59.000Z" };
  assert.equal(winnerOf(a, earlier), earlier, "otherwise the earlier acquisition wins");
});

test("two live sessions racing to acquire the same path converge on exactly one file, and agree on the winner (C-1/G-3)", async () => {
  const vault = mkdtempSync(join(tmpdir(), "waypost-race-"));
  const barrier = join(vault, ".race-go");
  const presenceUrl = new URL("../scripts/presence.mjs", import.meta.url).href;
  // Two REAL, separate node processes — not two calls in this process — so the
  // race is genuine: both pass their own "no live rival yet" check and both
  // write before either settles and re-reads, which is exactly the interleaving
  // that used to let both sides believe they held the lease.
  const race = (sid) => `
    import { acquire, beat } from ${JSON.stringify(presenceUrl)};
    import { existsSync } from "node:fs";
    beat(${JSON.stringify(vault)}, ${JSON.stringify(sid)}, { harness: "test" });
    while (!existsSync(${JSON.stringify(barrier)})) { /* spin for the barrier */ }
    const out = acquire(${JSON.stringify(vault)}, ["race/file.ts"], { sessionId: ${JSON.stringify(sid)}, settleMs: 150 });
    process.stdout.write(JSON.stringify(out.results[0]));
  `;
  const worker = (sid) => new Promise((res, rej) => {
    // The workers' project root is the temp vault, not this process's cwd:
    // readLeases persists what it saw, and a run that wrote alpha/beta at seq 1
    // into the repo's own cache made every later run judge them by that
    // stale history (F2) — both "stale", both "won".
    const child = spawn(process.execPath, ["--input-type=module", "-e", race(sid)],
      { stdio: ["ignore", "pipe", "inherit"], env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: vault } });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.on("close", (code) => (code === 0 ? res(JSON.parse(out)) : rej(new Error(`race worker ${sid} exited ${code}`))));
  });
  const pAlpha = worker("alpha");
  const pBeta = worker("beta");
  // Let both processes start node and reach the busy-wait, then drop the
  // barrier so they race as close to simultaneously as possible.
  await new Promise((r) => setTimeout(r, 300));
  writeFileSync(barrier, "go", "utf8");
  const [a, b] = await Promise.all([pAlpha, pBeta]);

  const aOwns = a.ok === true;
  const bOwns = b.ok === true;
  assert.notEqual(aOwns, bOwns, "exactly one side keeps the lease once the race settles — never both, never neither");
  const files = readdirSync(ldir(vault)).filter((n) => n.endsWith(".json"));
  assert.equal(files.length, 1, "the loser removes only its own file, never the winner's");
  const rec = JSON.parse(readFileSync(join(ldir(vault), files[0]), "utf8"));
  assert.equal(rec.session, aOwns ? "alpha" : "beta", "the file left on disk belongs to whichever side believes it won");

  // The winner can re-acquire cleanly afterwards: no live rival left to contest.
  const again = withProject(vault, () => acquire(vault, ["race/file.ts"], { sessionId: rec.session, settleMs: 0 }));
  assert.equal(again.results[0].ok, true);
  assert.equal(again.results[0].contested, false);
});

// Observations are keyed by the session's incarnation, evicted with its file,
// and kept per observing host.

test("a reused session id with a fresh presence file is first sight again, not a continuation of the old entry's history (F1)", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    const t0 = Date.now();
    const iso = (ms) => new Date(ms).toISOString();
    // Incarnation 1: one command, then gone (`sessions --end` in the same terminal tab).
    peerFile(vault, { session: "tab-7", seq: 1, at: iso(t0) });
    assert.equal(peers(vault, { self: "me", now: t0 }).peers.find((p) => p.session === "tab-7").live, true);
    const later = t0 + 40 * 60_000;
    assert.equal(peers(vault, { self: "me", now: later }).peers.find((p) => p.session === "tab-7").live, false,
      "forty minutes of silence: gone");
    // Incarnation 2 reuses the id: a fresh file, counter back at 1, new started_at.
    peerFile(vault, { session: "tab-7", seq: 1, at: iso(later), started_at: iso(later), claim: { story: "E1/story-z", at: iso(later) } });
    const fresh = peers(vault, { self: "me", now: later + 5000 }).peers.find((p) => p.session === "tab-7");
    assert.equal(fresh.live, true, "same id, same seq, but a new session — five seconds old, live");
    assert.match(fresh.basis, /first sight/);
    assert.ok(claimsOf(vault, { now: later + 5000 }).some((c) => c.session === "tab-7" && c.story === "E1/story-z"),
      "and the gates see its claim");
  });
});

test("an observation whose presence file is gone is dropped on the next read, and the cache is per observing host", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    peerFile(vault, { session: "ephemeral", seq: 1 });
    peerFile(vault, { session: "staying", seq: 1 });
    peers(vault, { self: "me" });
    const stateDir = join(proj, ".waypost", "state");
    const files = readdirSync(stateDir).filter((n) => /^peers\..+\.json$/.test(n));
    assert.equal(files.length, 1, `one cache file, named for this host: ${JSON.stringify(readdirSync(stateDir))}`);
    assert.ok(files[0].includes(hostname().split(".")[0].replace(/[^\w.-]+/g, "_")));
    let cache = JSON.parse(readFileSync(join(stateDir, files[0]), "utf8"));
    assert.ok("ephemeral" in cache && "staying" in cache);

    unlinkSync(join(pdir(vault), "ephemeral.json"));
    peers(vault, { self: "me" });
    cache = JSON.parse(readFileSync(join(stateDir, files[0]), "utf8"));
    assert.ok(!("ephemeral" in cache), "no file, no entry — the cache does not grow with every session that ever existed");
    assert.ok("staying" in cache);
  });
});

test("a presence file that is unreadable for one read keeps its observation — a torn sync write is not first sight again", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    const behind = new Date(Date.now() - 6 * 3600e3).toISOString(); // clock six hours back
    peerFile(vault, { session: "torn", seq: 1, at: behind });
    peers(vault, { self: "me" });                                    // first sight: stale, by its own timestamp
    peerFile(vault, { session: "torn", seq: 2, at: behind });
    assert.equal(peers(vault, { self: "me" }).peers.find((p) => p.session === "torn").live, true, "counter moved: live");
    writeFileSync(join(pdir(vault), "torn.json"), "{\"session\": \"torn\", \"seq\": 3", "utf8"); // half a write
    assert.ok(!peers(vault, { self: "me" }).peers.some((p) => p.session === "torn"), "unreadable this read");
    peerFile(vault, { session: "torn", seq: 3, at: behind, started_at: behind });
    const back = peers(vault, { self: "me" }).peers.find((p) => p.session === "torn");
    assert.equal(back.live, true, "the full file lands: counter moved since what we last knew, not first sight from a six-hour-old stamp");
    assert.equal(back.basis, "observed locally");
  });
});

test("a record whose timestamp cannot be read is live on first sight — the fail-safe side — and dead once the window passes", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    peerFile(vault, { session: "garbled", seq: 1, at: "not-a-date" });
    assert.equal(peers(vault, { self: "me" }).peers.find((p) => p.session === "garbled").live, true,
      "a spurious \"someone is live\" costs a refusal; a spurious \"dead\" costs a collision");
    assert.equal(peers(vault, { self: "me", now: Date.now() + LIVE_WINDOW_MS + 60_000 }).peers.find((p) => p.session === "garbled").live, false);
  });
});

test("`waypost lease <path>` and `waypost lease --json` both work in the documented form (G-2)", () => {
  const { proj } = project();
  const run = (args) => spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "me" },
  });

  // AGENTS.md, README and help() all document `waypost lease <path…>` — a bare
  // path was previously read as an unknown subcommand of presence.mjs.
  const leased = run(["lease", "adr/x.md"]);
  assert.equal(leased.status, 0, leased.stderr);
  assert.match(leased.stdout, /^leased\s+adr\/x\.md/m);

  // A bare flag with no path has nothing to lease — it lists this session's
  // own leases instead of failing as "usage: waypost lease <path…>".
  const asJson = run(["lease", "--json"]);
  assert.equal(asJson.status, 0, asJson.stderr);
  const rows = JSON.parse(asJson.stdout);
  assert.ok(Array.isArray(rows) && rows.some((r) => r.path === "adr/x.md" && r.mine));
});

// A project, its CLI run as session "me", and what is leased as `session path`.
function leaseCli() {
  const { proj, vault } = project();
  const cli = (args, status) => {
    const r = spawnSync(process.execPath, [Waypost, "lease", ...args], {
      encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "me" },
    });
    assert.equal(r.status, status, r.stdout + r.stderr);
    return r;
  };
  const run = (...args) => cli(args, 0).stdout;
  const refused = (...args) => cli(args, 1).stderr;
  const held = () => JSON.parse(run("list", "--json")).map((l) => `${l.session} ${l.path}`).sort();
  return { proj, vault, cli, run, refused, held };
}

test("`waypost lease --force <path>` leases the path: a flag before it does not turn the command into a list", () => {
  const { proj, vault, run, held } = leaseCli();
  withProject(proj, () => {
    peerFile(vault, { session: "remote", seq: 1 });
    peers(vault, { self: "me" });
    leaseFile(vault, { path: "a.ts", session: "remote" });
  });
  assert.match(run("--force", "a.ts"), /^leased\s+a\.ts {2}\(forced over remote\)$/m);
  assert.equal(JSON.parse(run("--json", "b.ts")).results[0].path, "b.ts");
  assert.deepEqual(held(), ["me a.ts", "me b.ts", "remote a.ts"]);

  // A subcommand after a flag is still that subcommand, not a file of its name.
  assert.equal(JSON.parse(run("--json", "list")).length, 3);
  assert.match(run("--id", "me", "release", "b.ts"), /^released\s+b\.ts$/m);
  assert.deepEqual(held(), ["me a.ts", "remote a.ts"]);
});

test("the value of `--id` is a session, not a path, for `waypost lease` and `waypost lease release`", () => {
  const { run, refused, held } = leaseCli();
  run("a.ts", "--id", "foo");
  run("--id", "foo", "b.ts");
  run("c.ts");
  assert.deepEqual(held(), ["foo a.ts", "foo b.ts", "me c.ts"]);
  assert.deepEqual(JSON.parse(run("--id", "foo", "--json")).filter((l) => l.mine).map((l) => l.path), ["a.ts", "b.ts"],
    "an id and no path: a list, as that session");

  // An empty variable is not "no id": it must not release this session's own.
  for (const id of [["--id", ""], ["--id"], ["--id=foo"]]) assert.match(refused("release", ...id), /--id <id>/);
  // Unquoted, it leaves the next option in its place: `--id $SID --json d.ts`.
  for (const args of [["--id", "--json", "d.ts"], ["d.ts", "--id", "--force"], ["release", "--id", "--json"], ["list", "--id", "--json"]]) {
    assert.match(refused(...args), /--id <id>/, args.join(" "));
  }
  assert.deepEqual(held(), ["foo a.ts", "foo b.ts", "me c.ts"]);

  assert.match(run("release", "a.ts", "--id", "foo"), /^released\s+a\.ts$/m);
  assert.deepEqual(held(), ["foo b.ts", "me c.ts"]);
  assert.match(run("release", "--id", "foo"), /^released\s+b\.ts$/m);
  assert.deepEqual(held(), ["me c.ts"]);
});

// `--id $SID` with SID empty. The id is read before any command checks its
// arguments, so this used to act as the caller, or as a session named `--json`.
test("every command refuses `--id` without an id, before it records or releases anything", () => {
  const { proj, vault } = project();
  const cli = (...args) => spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd: proj, timeout: 20_000, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "me" },
  });
  assert.equal(cli("sessions", "--claim", "WP-1/story-a").status, 0);
  const mine = () => JSON.parse(readFileSync(join(pdir(vault), "me.json"), "utf8")).claim?.story;
  assert.equal(mine(), "WP-1/story-a");
  for (const args of [["sessions", "--release", "--id"], ["sessions", "--release", "--id", ""], ["sessions", "--release", "--id", "--json"],
    ["sessions", "--release", "--id=foo"], ["sessions", "--release", "--id="], ["sessions", "--end", "--id"],
    ["sessions", "--release", "--id=my session"], ["sessions", "--release", "--id", " "], ["watch", "--id=my session"],
    ["sessions", "--id", "foo", "--release", "--id"], ["lease", "--id", "--json", "a.ts"], ["commit", "-m", "x", "--id", "--all"],
    ["inbox", "--id", "--ack-all"], ["team", "create", "t.md", "--id", "--policy", "p"], ["--id", "--json"]]) {
    const r = cli(...args);
    // `ask` and `inbox` exit 2 on anything outside their grammar (ADR "Find and ask").
    assert.equal(r.status, args[0] === "inbox" ? 2 : 1, args.join(" ") + "\n" + r.stdout + r.stderr);
    assert.match(r.stderr, /--id <id>/, args.join(" "));
    assert.equal(mine(), "WP-1/story-a", args.join(" "));
    assert.deepEqual(readdirSync(pdir(vault)), ["me.json"], args.join(" "));
  }
  // The same word as plain text is not the option.
  for (const args of [["search", "--", "--id"], ["commit", "-m", "--id=foo"], ["commit", "-m", "x --id"]]) {
    assert.doesNotMatch(cli(...args).stderr, /--id <id>/, args.join(" "));
  }
  assert.equal(cli("sessions", "--release").status, 0);
  assert.equal(mine(), undefined);
});

test("`waypost sessions` refuses what it does not know instead of acting on the caller's own session", () => {
  const { proj, vault } = project();
  const cli = (...args) => spawnSync(process.execPath, [Waypost, "sessions", ...args], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "me" },
  });
  const mine = () => JSON.parse(readFileSync(join(pdir(vault), "me.json"), "utf8")).claim?.story;
  assert.equal(cli("--claim", "WP-1/story-a").status, 0);
  for (const [stray, ...args] of [["--session", "--release", "--session", "foo"], ["--session", "--end", "--session", "foo"],
    ["WP-1/story-b", "--release", "WP-1/story-b"], ["--older-than=6h", "--prune", "--older-than=6h"], ["-r", "-r"],
    ["--claim=WP-1/story-b", "--claim=WP-1/story-b"], ["WP-1/story-c", "--claim", "WP-1/story-b", "WP-1/story-c"], ["--", "--release", "--"],
    ["-r", "--claim", "-r"], ["--session", "--release", "--older-than", "--session"]]) {
    const r = cli(...args);
    assert.equal(r.status, 1, args.join(" ") + "\n" + r.stdout + r.stderr);
    assert.ok(r.stderr.includes(`"${stray}"`), args.join(" ") + "\n" + r.stderr);
    assert.match(r.stderr, /^usage: waypost sessions /m);
    assert.equal(mine(), "WP-1/story-a", args.join(" "));
  }
  // Not "release that story", nor "drop mine and take that": it left no claim at all.
  for (const drop of ["--release", "--end"]) {
    assert.equal(cli(drop, "--claim", "WP-1/story-b").status, 1);
    assert.equal(mine(), "WP-1/story-a", drop);
  }
  for (const args of [[], ["--json"], ["--touch"], ["--id", "me", "--json"], ["--prune", "--older-than", "6h"]]) {
    assert.equal(cli(...args).status, 0, args.join(" "));
    assert.equal(mine(), "WP-1/story-a", args.join(" "));
  }
  assert.equal(cli("--claim", "WP-1/story-b", "--json").status, 0);
  assert.equal(mine(), "WP-1/story-b");
  assert.equal(cli("--release").status, 0);
  assert.equal(mine(), undefined);
  assert.equal(cli("--end").status, 0);
});

test("paths after a bare `--` are literal for `waypost lease`, whatever they look like", () => {
  const { run, held } = leaseCli();
  run("--", "--force", "list", "--id", "x.ts");
  assert.deepEqual(held(), ["me --force", "me --id", "me list", "me x.ts"]);
  run("release", "--", "--force");
  assert.deepEqual(held(), ["me --id", "me list", "me x.ts"]);
});

test("`waypost lease --json` exits 1 when a path is refused, as the text form does", () => {
  const { proj, vault, run, cli, held } = leaseCli();
  withProject(proj, () => {
    peerFile(vault, { session: "remote", seq: 1 });
    peers(vault, { self: "me" });
    leaseFile(vault, { path: "a.ts", session: "remote" });
  });
  cli(["a.ts"], 1);
  const { results } = JSON.parse(cli(["a.ts", "b.ts", "--json"], 1).stdout);
  assert.deepEqual(results.map((r) => [r.path, r.ok]).sort(), [["a.ts", false], ["b.ts", true]]);
  assert.equal(JSON.parse(run("b.ts", "--json")).results[0].ok, true);
  assert.deepEqual(held(), ["me b.ts", "remote a.ts"]);
});

test("`waypost lease` refuses an option it does not know instead of leasing its value", () => {
  const { run, refused, held } = leaseCli();
  run("mine.ts");
  for (const args of [["--harness", "codex"], ["a.ts", "--harness", "codex"], ["-f", "a.ts"], ["a.ts", "--json=true"],
    ["release", "--all"], ["list", "--mine"]]) {
    const option = args.find((a) => a.startsWith("-"));
    assert.ok(refused(...args).includes(`unknown option ${option}`), args.join(" "));
  }
  assert.deepEqual(held(), ["me mine.ts"]);
  // Both spellings of such a path: PowerShell drops a bare `--` on the way.
  run("--", "-f");
  assert.match(refused("-g"), /\.\/-g\)/);
  run("./-g");
  assert.deepEqual(held(), ["me -f", "me -g", "me mine.ts"]);
});

test("lease list groups adjacent owners without losing flags, duplicates or singleton rows", () => {
  const { proj, vault } = project();
  const owner = "codex-owner-with-a-long-session-identity";
  peerFile(vault, { session: owner, host: "remote-workstation", at: new Date(Date.now() + 3600000).toISOString() });
  leaseFile(vault, { path: "aa.md", session: owner, host: "remote-workstation", harness: "codex" });
  leaseFile(vault, { path: "bb-Путь with spaces.md", session: owner, host: "remote-workstation", harness: "codex" });
  const dir = ldir(vault);
  const original = readdirSync(dir).find(n => n.startsWith("aa.md.remote."));
  writeFileSync(join(dir, "ab.conflicted copy.json"), readFileSync(join(dir, original)));
  leaseFile(vault, { path: "cc.md", session: "other", host: "otherbox", harness: "cursor" });
  leaseFile(vault, { path: "zz.md", session: owner, host: "remote-workstation", harness: "codex" });
  const run = args => spawnSync(process.execPath, [Waypost, "lease", "list", ...args], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: owner, WAYPOST_NO_BEAT: "1" },
  });
  const json = run(["--json"]);
  assert.equal(json.status, 0, json.stderr);
  const rows = JSON.parse(json.stdout);
  assert.deepEqual(rows.map(r => r.path), ["aa.md", "aa.md", "bb-Путь with spaces.md", "cc.md", "zz.md"]);
  assert.ok(rows.some(r => r.conflicted_copy));
  assert.ok(rows.slice(0, 3).every(r => r.mine && r.live));
  const human = run([]);
  assert.equal(human.status, 0, human.stderr);
  const legacy = r => `${r.mine ? "*" : " "} ${r.live ? "live " : "stale"} ${r.path.padEnd(40)} ${r.session} on ${r.host} (${r.harness || "?"})\n`;
  const expected = `${owner} on remote-workstation (codex) [3 leases]\n` +
    rows.slice(0, 3).map(r => `  * live  ${r.path}\n`).join("") + rows.slice(3).map(legacy).join("");
  assert.equal(human.stdout, expected);
  const repeated = run(["--json"]);
  assert.equal(repeated.status, 0, repeated.stderr);
  assert.equal(repeated.stdout, json.stdout, "formatting leaves complete JSON records unchanged");
});

test("lease list keeps the legacy prefix before a malformed path and JSON still returns records", () => {
  const { proj, vault } = project();
  const dir = ldir(vault);
  mkdirSync(dir, { recursive: true });
  const owner = { session: "owner", host: "remote", harness: "codex" };
  writeFileSync(join(dir, "001.json"), JSON.stringify({ ...owner, path: "first.md" }));
  writeFileSync(join(dir, "002.json"), JSON.stringify({ ...owner, path: 7 }));
  writeFileSync(join(dir, "003.json"), JSON.stringify({ ...owner, path: "never.md" }));
  const run = args => spawnSync(process.execPath, [Waypost, "lease", "list", ...args], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "self", WAYPOST_NO_BEAT: "1" },
  });
  const human = run([]);
  assert.notEqual(human.status, 0);
  assert.equal(human.stdout, `  stale ${"first.md".padEnd(40)} owner on remote (codex)\n`);
  assert.match(human.stderr, /padEnd is not a function/);
  const json = run(["--json"]);
  assert.equal(json.status, 0, json.stderr);
  assert.deepEqual(JSON.parse(json.stdout).map(r => r.path), ["first.md", 7, "never.md"]);
});

test("brief editing length guard and fallback keep exact legacy rows", () => {
  const source = readFileSync(join(REPO, "scripts", "brief.mjs"), "utf8");
  const body = source.slice(source.indexOf("function others("), source.indexOf("\nasync function main()"));
  const render = (rows, full = false) => Function("peers", "readLeases", "sharedTree", "sessionId", "leaseRunEnd", "rows", "full",
    `return (${body})({vault_path: "/owned/vault"}, {sessionId: "self", full});`)(
    () => ({peers: [], storage: {kind: "local"}, conflicts: []}), () => rows,
    () => ({shared: false, siblings: []}), () => "self", leaseRunEnd, rows, full);
  const row = (path, session = "s", harness = "codex") => ({path, session, host: "h", harness, live: true, mine: false});
  const legacy = rows => rows.map(r => `- \`${r.path}\` (${r.session} on ${r.host})`).join("\n");
  for (const length of [1, 8, 9, 10]) {
    const rows = [row("a.md", "s".repeat(length)), row("b.md", "s".repeat(length))];
    const full = render(rows, true), compact = render(rows);
    assert.ok(full.includes(legacy(rows)));
    if (length <= 9) assert.equal(compact, full);
    else { assert.ok(compact.includes("[2 leases]\n  - `a.md`\n  - `b.md`")); assert.equal(full.length - compact.length, 1); }
  }
  for (const rows of [[row(7), row("a.md")], [row("line\nbreak"), row("b.md")],
    [row("a.md", "owner-long", null), row("b.md", "owner-long", "")],
    [row("a.md", "owner-long", null), {...row("b.md", "owner-long"), harness: undefined}]]) {
    assert.equal(render(rows), render(rows, true));
  }
});

test("brief groups adjacent editing owners only in default text", () => {
  const { proj, vault } = project();
  const owner = "codex-foreign-long-session-identity";
  const future = "2035-01-01T00:00:00.000Z";
  peerFile(vault, { session: owner, host: "remote-workstation", harness: "codex", at: future, project_root: proj });
  peerFile(vault, { session: "other", host: "otherbox", harness: "cursor", at: future });
  peerFile(vault, { session: "self", host: "selfbox", harness: "codex", at: future });
  peerFile(vault, { session: "sleeping", at: "2010-01-01T00:00:00.000Z" });
  leaseFile(vault, { path: "aa.md", session: owner, host: "remote-workstation", harness: "codex" });
  leaseFile(vault, { path: "ab-owned.md", session: "self", host: "selfbox", harness: "codex" });
  leaseFile(vault, { path: "bb-Путь with spaces.md", session: owner, host: "remote-workstation", harness: "codex" });
  const dir = ldir(vault);
  const original = readdirSync(dir).find(n => n.startsWith("aa.md.remote."));
  writeFileSync(join(dir, "ac.conflicted copy.json"), readFileSync(join(dir, original)));
  leaseFile(vault, { path: "cc.md", session: "other", host: "otherbox", harness: "cursor" });
  leaseFile(vault, { path: "yy-stale.md", session: "sleeping" });
  leaseFile(vault, { path: "zz.md", session: owner, host: "remote-workstation", harness: "codex" });
  const clock = join(proj, "fixed-clock.mjs");
  writeFileSync(clock, 'const NativeDate=Date;globalThis.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:["2026-10-30T12:00:00.000Z"]))}static now(){return NativeDate.parse("2026-10-30T12:00:00.000Z")}};');
  const run = args => spawnSync(process.execPath, [Waypost, "brief", "--no-install", ...args], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "self", WAYPOST_NO_BEAT: "1", NODE_OPTIONS: `--import=${pathToFileURL(clock).href}` },
  });
  const warm = run(["--json"]);
  assert.equal(warm.status, 0, warm.stderr);
  const json = run(["--json"]);
  assert.equal(json.status, 0, json.stderr);
  const leaseSnapshot = spawnSync(process.execPath, [Waypost, "sessions", "--json"], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO,
      WAYPOST_SESSION_ID: "self", WAYPOST_NO_BEAT: "1", NODE_OPTIONS: `--import=${pathToFileURL(clock).href}` },
  });
  assert.equal(leaseSnapshot.status, 0, leaseSnapshot.stderr);
  const visible = JSON.parse(leaseSnapshot.stdout).leases.filter(r => !r.mine);
  assert.deepEqual(visible.map(r => r.path), ["aa.md", "aa.md", "bb-Путь with spaces.md", "cc.md", "zz.md"]);
  const legacy = r => `- \`${r.path}\` (${r.session} on ${r.host})`;
  const expanded = visible.map(legacy).join("\n");
  const compact = `- (${owner} on remote-workstation) [3 leases]\n` +
    visible.slice(0, 3).map(r => `  - \`${r.path}\``).join("\n") + "\n" + visible.slice(3).map(legacy).join("\n");
  const human = run([]), full = run(["--full"]);
  for (const result of [human, full]) {
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /This checkout is shared/);
    assert.match(result.stdout, /same project root/);
    assert.ok(!result.stdout.includes("ab-owned.md"));
    assert.ok(!result.stdout.includes("yy-stale.md"));
  }
  assert.ok(human.stdout.includes(compact));
  assert.ok(full.stdout.includes(expanded));
  assert.ok(!full.stdout.includes("[3 leases]"));
  assert.ok(human.stdout.indexOf("This checkout is shared") > human.stdout.indexOf(compact));
  assert.equal(run(["--json"]).stdout, json.stdout);
  assert.equal(run(["--full", "--json"]).stdout, json.stdout);
});

test("sessions groups adjacent editing owners while preserving own/stale filters, JSON and shared-checkout warning", () => {
  const { proj, vault } = project();
  const owner = "codex-foreign-long-session-identity";
  const future = "2035-01-01T00:00:00.000Z";
  peerFile(vault, { session: owner, host: "remote-workstation", harness: "codex", at: future, project_root: proj });
  peerFile(vault, { session: "other", host: "otherbox", harness: "cursor", at: future });
  peerFile(vault, { session: "self", host: "selfbox", harness: "codex", at: future });
  peerFile(vault, { session: "sleeping", at: "2010-01-01T00:00:00.000Z" });
  leaseFile(vault, { path: "aa.md", session: owner, host: "remote-workstation", harness: "codex" });
  leaseFile(vault, { path: "ab-owned.md", session: "self", host: "selfbox", harness: "codex" });
  leaseFile(vault, { path: "bb-Путь with spaces.md", session: owner, host: "remote-workstation", harness: "codex" });
  const dir = ldir(vault);
  const original = readdirSync(dir).find(n => n.startsWith("aa.md.remote."));
  writeFileSync(join(dir, "ac.conflicted copy.json"), readFileSync(join(dir, original)));
  leaseFile(vault, { path: "cc.md", session: "other", host: "otherbox", harness: "cursor" });
  leaseFile(vault, { path: "yy-stale.md", session: "sleeping" });
  leaseFile(vault, { path: "zz.md", session: owner, host: "remote-workstation", harness: "codex" });
  const clock = join(proj, "fixed-clock.mjs");
  writeFileSync(clock, 'const NativeDate=Date;globalThis.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:["2026-10-30T12:00:00.000Z"]))}static now(){return NativeDate.parse("2026-10-30T12:00:00.000Z")}};');
  const run = args => spawnSync(process.execPath, [Waypost, "sessions", ...args], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "self", WAYPOST_NO_BEAT: "1", NODE_OPTIONS: `--import=${pathToFileURL(clock).href}` },
  });
  const warm = run(["--json"]);
  assert.equal(warm.status, 0, warm.stderr);
  const json = run(["--json"]);
  assert.equal(json.status, 0, json.stderr);
  const out = JSON.parse(json.stdout);
  assert.ok(out.leases.some(r => r.mine && r.path === "ab-owned.md"));
  assert.ok(out.leases.every(r => r.path !== "yy-stale.md"));
  const visible = out.leases.filter(r => !r.mine);
  assert.deepEqual(visible.map(r => r.path), ["aa.md", "aa.md", "bb-Путь with spaces.md", "cc.md", "zz.md"]);
  const expected = `  editing: (${owner} on remote-workstation) [3 leases]\n` +
    visible.slice(0, 3).map(r => `    ${r.path}\n`).join("") +
    visible.slice(3).map(r => `  editing: ${r.path}  (${r.session} on ${r.host})\n`).join("");
  const human = run([]);
  assert.equal(human.status, 0, human.stderr);
  assert.ok(human.stdout.includes(expected));
  assert.ok(!human.stdout.includes("editing: ab-owned.md"));
  assert.ok(human.stdout.indexOf("shared checkout:") > human.stdout.indexOf(expected));
  assert.match(human.stdout, /same project root/);
  const repeated = run(["--json"]);
  assert.equal(repeated.status, 0, repeated.stderr);
  assert.equal(repeated.stdout, json.stdout, "displaying editing groups preserves the full JSON snapshot");
});

test("sessions editing retains numeric path interpolation without lease-list padEnd behavior", () => {
  const { proj, vault } = project();
  peerFile(vault, { session: "owner", host: "remote", at: "2035-01-01T00:00:00.000Z" });
  const dir = ldir(vault);
  mkdirSync(dir, { recursive: true });
  for (const [i, path] of ["first.md", 7, "last.md"].entries()) writeFileSync(join(dir, `${i}.json`), JSON.stringify({ session: "owner", host: "remote", harness: "codex", path }));
  const r = spawnSync(process.execPath, [Waypost, "sessions"], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "self", WAYPOST_NO_BEAT: "1" },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("  editing: first.md  (owner on remote)\n  editing: 7  (owner on remote)\n  editing: last.md  (owner on remote)\n"));
});

test("a claim survives 10 minutes of silence — live in claimsOf's 30-minute window, stale in plain presence (C-2)", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    beat(vault, "s1", { claim: { story: "E1/story-x", at: new Date().toISOString() } });
    const tenMinutesLater = Date.now() + 10 * 60_000; // well past LIVE_WINDOW_MS (2.5 min)

    const claims = claimsOf(vault, { now: tenMinutesLater });
    assert.ok(claims.some((c) => c.session === "s1" && c.story === "E1/story-x"),
      "ADR-0006 promises a claim survives 30 minutes of an agent's own silence");

    const view = peers(vault, { self: "me", now: tenMinutesLater });
    assert.equal(view.peers.find((p) => p.session === "s1").live, false,
      "the SAME session is stale under plain presence's shorter window (ADR-0007) — one counter, two policies");
    assert.equal(view.peers.find((p) => p.session === "s1").basis, "observed locally",
      "claimsOf persisted what it saw, and the shorter window still reads it as stale: the seed is the timestamp, not \"now\"");
  });
});

test("D-3: a peer whose clock is behind by more than the window becomes visible to claimsOf once its counter moves — with nothing but claimsOf ever reading", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    const behind = () => new Date(Date.now() - 6 * 3600e3).toISOString(); // its clock, six hours back
    peerFile(vault, { session: "skewed", seq: 1, at: behind(), claim: { story: "E1/story-x", at: behind() } });
    assert.equal(claimsOf(vault).length, 0,
      "first sight: nothing distinguishes a clock six hours behind from a session gone six hours ago");
    // Same reader, same verdict, no other command in between — the observation was persisted.
    assert.equal(claimsOf(vault).length, 0);
    // It beats: the counter moves while we are watching. Its timestamp is still six hours back.
    peerFile(vault, { session: "skewed", seq: 2, at: behind(), claim: { story: "E1/story-x", at: behind() } });
    const claims = claimsOf(vault);
    assert.ok(claims.some((c) => c.session === "skewed" && c.story === "E1/story-x"),
      "the counter moved — that is liveness, whatever its clock says");
  });
});

test("a record first seen stale is not resurrected for one window by the act of looking", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 3600e3).toISOString();
    peerFile(vault, { session: "ghost", seq: 7, at: threeDaysAgo, claim: { story: "E1/story-y", at: threeDaysAgo } });
    assert.equal(peers(vault, { self: "me" }).peers.find((p) => p.session === "ghost").live, false);
    // The old rule stamped "changed now" on first sight, so the very next look
    // called it live for a whole window — and its leftover claim blocked commits
    // for the full claim window. The seed is its own timestamp now.
    const second = peers(vault, { self: "me", now: Date.now() + 1000 }).peers.find((p) => p.session === "ghost");
    assert.equal(second.live, false, "still stale one second later");
    assert.equal(second.basis, "observed locally");
    assert.equal(claimsOf(vault, { now: Date.now() + 1000 }).length, 0, "and its claim blocks nobody");
  });
});

test("releasing frees only this session's leases", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    peerFile(vault, { session: "remote", seq: 1 });
    peers(vault, { self: "me" });
    leaseFile(vault, { path: "a.ts", session: "remote" });
    acquire(vault, ["b.ts"], { sessionId: "me", settleMs: 0 });
    const freed = release(vault, { sessionId: "me" });
    assert.deepEqual(freed, ["b.ts"]);
    assert.deepEqual(readLeases(vault, { self: "me" }).map((l) => l.path), ["a.ts"]);
  });
});

// D-1: closing a story releases the CLAIM, not this session's leases — a lease
// on a file unrelated to the story must survive `sessions --release`.
test("`sessions --release` frees the story claim but leaves this session's leases alone", () => {
  const { proj, vault } = project();
  const run = (args) => spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd: proj,
    env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "me" },
  });
  assert.equal(run(["lease", "unrelated.txt"]).status, 0);
  assert.equal(run(["sessions", "--claim", "some/story"]).status, 0);
  const claimedBefore = JSON.parse(run(["sessions", "--json"]).stdout);
  assert.ok(claimedBefore.active.some((s) => s.id === "me" && s.claim === "some/story"));

  const released = run(["sessions", "--release"]);
  assert.equal(released.status, 0, released.stderr);

  assert.deepEqual(withProject(proj, () => readLeases(vault, { self: "me" })).map((l) => l.path), ["unrelated.txt"],
    "the lease is still listed — closing a story must not silently drop an unrelated collision warning");
  const after = JSON.parse(run(["sessions", "--json"]).stdout);
  assert.ok(!after.active.some((s) => s.id === "me" && s.claim), "the claim itself is gone");
});

test("commit refuses to write over a file another live session is editing", () => {
  const { proj, vault } = project();
  const run = (args, env = {}) => spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, ...env },
  });
  spawnSync("git", ["config", "user.email", "t@e.com"], { cwd: proj });
  spawnSync("git", ["config", "user.name", "T"], { cwd: proj });
  writeFileSync(join(proj, "app.ts"), "// mine\n", "utf8");
  spawnSync("git", ["add", "-A"], { cwd: proj });

  withProject(proj, () => {
    peerFile(vault, { session: "remote", seq: 1, harness: "cursor" });
    peers(vault, { self: "me" });
    leaseFile(vault, { path: "app.ts", session: "remote" });
  });

  const blocked = run(["commit", "-m", "touch it"], { WAYPOST_SESSION_ID: "me" });
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /leased by another live session/);
  assert.match(blocked.stderr, /app\.ts — remote on otherbox \(cursor\)/);

  const forced = run(["commit", "-m", "touch it", "--force"], { WAYPOST_SESSION_ID: "me" });
  assert.equal(forced.status, 0, forced.stderr);
});

test("an exported id the scripts would rewrite is one session: presence, lease, sessions and trailer agree, in a linked worktree too", () => {
  const { proj, vault } = project();
  const g = (...args) => spawnSync("git", args, { cwd: proj, encoding: "utf8" });
  g("config", "user.email", "t@e.com"); g("config", "user.name", "T");
  writeFileSync(join(proj, ".gitignore"), ".waypost/\n", "utf8");
  g("add", "-A"); g("commit", "-qm", "vault");
  const wt = proj + "-wt";
  TMP_DIRS.push(wt);
  g("worktree", "add", "-q", wt, "-b", "wt");
  for (const [cwd, file, raw, want] of [[proj, "a.ts", "dev:1", /^dev_1$/], [wt, "b.ts", "x".repeat(70), /^x{48}-[0-9a-f]{6}-wt[0-9a-f]{6}$/]]) {
    const run = (...args) => spawnSync(process.execPath, [Waypost, ...args], {
      encoding: "utf8", cwd, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: cwd, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: raw },
    });
    writeFileSync(join(cwd, file), `// ${raw}\n`, "utf8");
    assert.equal(run("lease", file).status, 0);
    const seen = JSON.parse(run("sessions", "--json").stdout);
    const id = seen.session_id;
    assert.match(id, want);
    assert.ok(seen.active.some((s) => s.id === id), "the beat is this session");
    assert.ok(withProject(proj, () => readLeases(vault, { self: id })).some((l) => l.session === id && l.mine), "the lease is its own");
    const c = run("commit", "-m", "my own file", "--", file);
    assert.equal(c.status, 0, c.stderr);
    assert.match(spawnSync("git", ["log", "-1", "--format=%B"], { cwd, encoding: "utf8" }).stdout, new RegExp(`^Waypost-Session: ${id}$`, "m"));
  }
});

// ─── coordination follows the repository (ADR-0010) ────────────────────

test("inside a repository presence and leases live only in the git common dir; prune sweeps the old place (ADR-0010 addendum)", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    const c = coordinationDirs(vault);
    assert.ok(slashed(c.primary).endsWith("/.git/waypost/vault"), c.primary);
    assert.ok(slashed(c.legacy).endsWith("/vault/.projectstore"), c.legacy);
    beat(vault, "me", {});
    acquire(vault, ["src/a.ts"], { sessionId: "me", settleMs: 0 });
    assert.ok(existsSync(join(c.primary, "presence", "me.json")));
    assert.equal(readdirSync(join(c.primary, "leases")).filter((n) => n.endsWith(".json")).length, 1);
    assert.ok(!existsSync(join(c.legacy, "presence")), "no dual write of presence");
    assert.ok(!existsSync(join(c.legacy, "leases")), "no dual write of leases");

    // What the dual-write window left behind: a copy of our own record, an
    // ended peer, a fresh record of an older-version peer, a stale lease, and
    // the legacy session registry that must survive (ADR-0004).
    const now = Date.now();
    const old = new Date(now - 48 * 3600e3).toISOString();
    const fresh = new Date(now - 60e3).toISOString();
    const rec = (session, at) => JSON.stringify({ session, host: "otherbox", os: "linux", harness: "codex", seq: 1, at, started_at: at, project_root: "/x" });
    mkdirSync(join(c.legacy, "presence"), { recursive: true });
    mkdirSync(join(c.legacy, "leases"), { recursive: true });
    mkdirSync(join(c.legacy, "sessions"), { recursive: true });
    writeFileSync(join(c.legacy, "presence", "me.json"), rec("me", fresh));
    writeFileSync(join(c.legacy, "presence", "old-timer.json"), rec("old-timer", old));
    writeFileSync(join(c.legacy, "presence", "still-old-version.json"), rec("still-old-version", fresh));
    writeFileSync(join(c.legacy, "leases", "x.json"), JSON.stringify({ path: "src/x.ts", session: "old-timer", host: "otherbox", acquired_at: old }));
    writeFileSync(join(c.legacy, "sessions", "keep.json"), "{}");

    assert.ok(!peers(vault, { self: "me" }).peers.some((p) => p.session === "old-timer"), "the old place is not read");
    assert.ok(!readLeases(vault, { self: "me" }).some((l) => l.path === "src/x.ts"), "nor are its leases");
    assert.equal(prunePresence(vault, { self: "me" }), 0, "prunePresence looks at the primary place only");

    assert.equal(pruneOldPlace(vault, { now, dryRun: true }), 3, "a dry run counts the copy, the old record and the old lease");
    assert.ok(existsSync(join(c.legacy, "presence", "old-timer.json")), "and removes nothing");
    assert.equal(pruneOldPlace(vault, { now }), 3);
    assert.deepEqual(readdirSync(join(c.legacy, "presence")), ["still-old-version.json"], "a fresh record waits for the threshold");
    assert.ok(!existsSync(join(c.legacy, "leases")), "an emptied directory is removed");
    assert.ok(existsSync(join(c.legacy, "sessions", "keep.json")), "the legacy session registry is never touched");
    assert.equal(pruneOldPlace(vault, { now, maxAgeMs: 30e3 }), 1, "a lowered threshold takes it");
    assert.ok(!existsSync(join(c.legacy, "presence")));

    // Our own dual-write copies still go with --end and lease release.
    mkdirSync(join(c.legacy, "presence"), { recursive: true });
    mkdirSync(join(c.legacy, "leases"), { recursive: true });
    writeFileSync(join(c.legacy, "presence", "me.json"), rec("me", fresh));
    const leaseFile = readdirSync(join(c.primary, "leases")).find((n) => n.endsWith(".json"));
    writeFileSync(join(c.legacy, "leases", leaseFile), "{}");
    assert.deepEqual(release(vault, { sessionId: "me" }), ["src/a.ts"]);
    assert.ok(!existsSync(join(c.legacy, "leases", leaseFile)), "release removes our own old copy");
    assert.equal(clearPresence(vault, "me"), true);
    assert.ok(!existsSync(join(c.legacy, "presence", "me.json")), "ending removes our own old copy");
  });
});

test("the old-place sweep keeps a live process's record and its lease, and never runs when the two places are one directory", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    const c = coordinationDirs(vault);
    const now = Date.now();
    const old = new Date(now - 48 * 3600e3).toISOString();
    mkdirSync(join(c.legacy, "presence"), { recursive: true });
    mkdirSync(join(c.legacy, "leases"), { recursive: true });
    const proc = harnessProcess(undefined, process.pid);
    const here = hostname().split(".")[0];
    if (proc) {
      writeFileSync(join(c.legacy, "presence", "alive.json"), JSON.stringify({ session: "alive", host: here, seq: 1, at: old, started_at: old, proc }));
      writeFileSync(join(c.legacy, "leases", "alive-lease.json"), JSON.stringify({ path: "src/a.ts", session: "alive", host: here, acquired_at: old }));
    }
    writeFileSync(join(c.legacy, "leases", "gone-lease.json"), JSON.stringify({ path: "src/b.ts", session: "gone", host: "otherbox", acquired_at: old }));
    assert.equal(pruneOldPlace(vault, { now }), 1, "only the lease of a session with no kept record goes");
    if (proc) {
      assert.ok(existsSync(join(c.legacy, "presence", "alive.json")), "a record whose harness process still runs here is kept whatever its age");
      assert.ok(existsSync(join(c.legacy, "leases", "alive-lease.json")), "and so is its session's lease");
    }
  });

  // coordination_dir naming the vault's own .projectstore by another spelling:
  // a string comparison sees two places, the real paths see one.
  const p2 = project();
  symlinkSync(join(p2.vault, ".projectstore"), join(p2.proj, "coord-link"));
  mkdirSync(join(p2.vault, ".projectstore"), { recursive: true });
  const cfgPath = join(p2.proj, ".waypost", "projectstore.json");
  writeFileSync(cfgPath, JSON.stringify({ ...JSON.parse(readFileSync(cfgPath, "utf8")), coordination_dir: "coord-link" }));
  withProject(p2.proj, () => {
    const c = coordinationDirs(p2.vault);
    assert.ok(c.legacy, "the two spellings differ as strings");
    beat(p2.vault, "me", {});
    acquire(p2.vault, ["src/a.ts"], { sessionId: "me", settleMs: 0 });
    assert.equal(pruneOldPlace(p2.vault, { dryRun: true }), 0);
    assert.equal(pruneOldPlace(p2.vault), 0, "nothing is taken for its own duplicate");
    assert.ok(existsSync(join(c.primary, "presence", "me.json")));
    assert.equal(readLeases(p2.vault, { self: "me" }).length, 1);
  });
});

test("a vault outside any repository, or a project without git, keeps the ADR-0007 place", () => {
  const away = mkdtempSync(join(tmpdir(), "waypost-away-"));
  const proj = join(away, "proj"); mkdirSync(proj);
  const vault = join(away, "vault"); mkdirSync(vault);
  withProject(proj, () => {
    const c = coordinationDirs(vault);
    assert.ok(slashed(c.primary).endsWith("/vault/.projectstore"), c.primary);
    assert.equal(c.legacy, null, "one place only, nothing to migrate");
    assert.equal(c.common, null);
  });
});

test("a linked worktree inherits the binding, shares the records, is named a sibling, and keeps its own identity", () => {
  const { proj, vault } = project();
  const g = (args, cwd = proj) => spawnSync("git", args, { cwd, encoding: "utf8" });
  g(["config", "user.email", "t@e.com"]); g(["config", "user.name", "T"]);
  writeFileSync(join(proj, ".gitignore"), ".waypost/\n", "utf8"); // as `waypost setup` leaves it: the binding is machine-local
  g(["add", "-A"]); g(["commit", "-qm", "vault"]);
  const wt = proj + "-wt";
  TMP_DIRS.push(wt);
  g(["worktree", "add", "-q", wt, "-b", "wt"]);
  const run = (cwd, args, env = {}) => spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: cwd, WAYPOST_HOME: REPO, ...env },
  });
  // Bound without any setup: the main worktree's binding, resolved against this worktree.
  const st = run(wt, ["status"], { WAYPOST_SESSION_ID: "wt-session" });
  assert.equal(st.status, 0, st.stderr);
  assert.match(st.stdout, /inherited from the main worktree/);
  assert.match(st.stdout, new RegExp(`vault   ${join(wt, "vault").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), "the relative vault_path resolves against the linked worktree");
  assert.ok(!existsSync(join(wt, ".waypost", "projectstore.json")), "nothing was written into the worktree to bind it");

  // One set of records for both: a lease taken in the worktree is seen from the main copy, and vice versa.
  assert.equal(run(wt, ["lease", "src/shared.ts"], { WAYPOST_SESSION_ID: "wt-session" }).status, 0);
  const fromMain = JSON.parse(run(proj, ["sessions", "--json"], { WAYPOST_SESSION_ID: "main-session" }).stdout);
  const wtId = fromMain.active.map((s) => s.id).find((id) => id.startsWith("wt-session"));
  assert.ok(wtId, `the worktree session is live from the main copy: ${JSON.stringify(fromMain.active.map((s) => s.id))}`);
  assert.ok(fromMain.leases.some((l) => l.path === "src/shared.ts" && l.session === wtId), "its lease too");
  assert.equal(fromMain.shared_tree.shared, false, "a sibling worktree is not a shared checkout");
  assert.ok(fromMain.shared_tree.siblings.some((p) => p.session === wtId), "it is named a sibling");
  const fromWt = JSON.parse(run(wt, ["sessions", "--json"], { WAYPOST_SESSION_ID: "wt-session" }).stdout);
  assert.ok(fromWt.active.some((s) => s.id === "main-session"), "and the main copy's session is live from the worktree");
  assert.match(run(proj, ["brief", "--no-install"], { WAYPOST_SESSION_ID: "main-session" }).stdout, /Sibling worktrees of this repository/);

  // A constant id from the environment is qualified per linked worktree, so two live worktrees never share one record.
  run(proj, ["sessions"], { WAYPOST_SESSION_ID: "fixed" });
  run(wt, ["sessions"], { WAYPOST_SESSION_ID: "fixed" });
  const ids = JSON.parse(run(proj, ["sessions", "--json"], { WAYPOST_SESSION_ID: "fixed" }).stdout).active.map((s) => s.id);
  assert.ok(ids.includes("fixed") && ids.some((id) => /^fixed-wt[0-9a-f]{6}$/.test(id)), JSON.stringify(ids));

  // Siblings do not trip the shared-checkout gate on commit --all.
  writeFileSync(join(wt, "note.txt"), "from the worktree\n", "utf8");
  const c = run(wt, ["commit", "-m", "from the worktree", "--all"], { WAYPOST_SESSION_ID: "wt-session" });
  assert.equal(c.status, 0, c.stderr);

  // coordination_dir in the main binding wins, and the worktree inherits it.
  const cfgPath = join(proj, ".waypost", "projectstore.json");
  const cfg = JSON.parse(readFileSync(cfgPath, "utf8")); cfg.coordination_dir = "coord"; writeFileSync(cfgPath, JSON.stringify(cfg), "utf8");
  const a = JSON.parse(run(proj, ["storage"]).stdout); const b = JSON.parse(run(wt, ["storage"]).stdout);
  assert.equal(a.coordination.dir, join(realpathSync(proj), "coord"), "relative to the main worktree, as git names it");
  assert.equal(b.coordination.dir, a.coordination.dir, "one repository, one coordination directory");
});

// ─── the git common dir, as ADR-0010 assumes it ────────────────────────

test("the git common dir answers what ADR-0010 assumes, from the root, a subdirectory, a linked worktree and a bare repo", () => {
  // realpath: git answers /private/var/… where macOS mkdtemp says /var/…
  const base = realpathSync(mkdtempSync(join(tmpdir(), "waypost-cd-")));
  const main = join(base, "main");
  const g = (args, cwd) => spawnSync("git", args, { cwd, encoding: "utf8" });
  g(["init", "-q", main], base);
  g(["commit", "-q", "--allow-empty", "-m", "base"], main);
  mkdirSync(join(main, "sub", "deep"), { recursive: true });
  const common = (cwd) => g(["rev-parse", "--path-format=absolute", "--git-common-dir"], cwd).stdout.trim();
  const mainGit = common(main);
  assert.ok(mainGit.endsWith("/main/.git"), mainGit);
  assert.equal(common(join(main, "sub", "deep")), mainGit, "absolute from a subdirectory too");
  assert.equal(g(["rev-parse", "--git-common-dir"], join(main, "sub", "deep")).stdout.trim(), "../../.git",
    "the default form is relative to the caller, which is why the absolute form is the one to use");
  const wt = join(base, "wt");
  g(["worktree", "add", "-q", wt, "-b", "wt"], main);
  assert.equal(common(wt), mainGit, "a linked worktree names the main repository's .git");
  assert.match(readFileSync(join(wt, ".git"), "utf8"), /^gitdir: (\/|[A-Za-z]:\/)/,
    "a linked worktree's .git is a file holding an absolute gitdir — which on Windows starts with a drive letter");
  // git answers with "/" on every OS, including Windows, where join() builds
  // the same path with a backslash: one path, two spellings.
  assert.equal(slashed(dirname(common(wt))), slashed(main),
    "so the main worktree, and its .waypost/ binding, is dirname(common dir)");
  const bare = join(base, "bare.git");
  g(["init", "-q", "--bare", bare], base);
  assert.equal(slashed(common(bare)), slashed(bare), "a bare repository answers its own path, not '.'");
  assert.equal(g(["rev-parse", "--is-bare-repository"], bare).stdout.trim(), "true");
  const outer = join(base, "outer"); const inner = join(outer, "inner");
  g(["init", "-q", outer], base); g(["init", "-q", inner], outer);
  assert.ok(common(inner).endsWith("/outer/inner/.git"), "a nested repository resolves to the inner .git");
  assert.notEqual(g(["rev-parse", "--path-format=absolute", "--git-common-dir"], base).status, 0, "outside a repository git fails, and the ADR-0007 location stays");
});

// ─── a shared checkout ─────────────────────────────────────────────────

test("a lease path is spelled the way a staged path is spelled, wherever it came from", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    assert.equal(vaultRel(join(proj, "src", "x.rs"), vault), "src/x.rs", "absolute, outside the vault: project-relative");
    assert.equal(vaultRel("src/x.rs", vault), "src/x.rs", "relative: taken from the project root");
    assert.equal(vaultRel(join(vault, "adr", "0001.md"), vault), "adr/0001.md", "absolute, inside the vault: vault-relative");
    assert.equal(vaultRel("vault/adr/0001.md", vault), "adr/0001.md", "the vault's own prefix is stripped");
    assert.ok(vaultRel("/elsewhere/y.rs", vault).endsWith("/elsewhere/y.rs"), "under neither: absolute, honestly");
    acquire(vault, [join(proj, "src", "x.rs")], { sessionId: "me", settleMs: 0 });
    assert.deepEqual(readLeases(vault, { self: "me" }).map((l) => l.path), ["src/x.rs"],
      "what `waypost commit` compares against `git diff --cached --name-only`");
  });
});

test("a live peer on another host in this very checkout is shared; a sibling worktree is named, never shared (ADR-0010)", () => {
  const { proj, vault } = project();
  const me = hostname().split(".")[0];
  withProject(proj, () => {
    const common = gitCommonDir(proj);
    assert.ok(common && common.endsWith("/.git"), common);
    peerFile(vault, { session: "second-terminal", host: me, project_root: proj, common_dir: common });
    peerFile(vault, { session: "same-path", host: "otherbox", project_root: proj, common_dir: common });
    peerFile(vault, { session: "other-clone", host: "otherbox", project_root: "/home/x/other-clone", common_dir: "/home/x/other-clone/.git" });
    peerFile(vault, { session: "gone", host: "otherbox", at: new Date(Date.now() - 3600e3).toISOString(), project_root: proj, common_dir: common });
    peerFile(vault, { session: "worktree-here", host: me, project_root: proj + "-wt", common_dir: common });
    peerFile(vault, { session: "worktree-there", host: "linuxbox", project_root: "/mnt/share/proj-wt", common_dir: common });
    peerFile(vault, { session: "via-vault", host: "linuxbox", project_root: "/mnt/share/proj", vault_rel: "vault" });
    const st = sharedTree(vault, { self: "me" });
    assert.equal(st.shared, true);
    assert.deepEqual(st.with.map((p) => [p.session, p.basis]).sort(), [["same-path", "same project root"]],
      "same root on another host is shared; a second terminal here, a separate clone, a stale record, and the retired vault-offset signal are not");
    assert.deepEqual(st.siblings.map((p) => p.session).sort(), ["worktree-here", "worktree-there"],
      "same common dir with a different root is a sibling worktree, on this host or another");
    assert.equal(st.storage.kind, "local");
  });
});

test("on cloud storage a live peer on another host shares the checkout even when its path is spelled differently", () => {
  const proj = join(mkdtempSync(join(tmpdir(), "waypost-d-")), "Dropbox", "proj");
  mkdirSync(proj, { recursive: true });
  spawnSync("git", ["init", "-q"], { cwd: proj });
  spawnSync(process.execPath, [Waypost, "bind", join(proj, "vault")], {
    encoding: "utf8", env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
  });
  const vault = join(proj, "vault");
  withProject(proj, () => {
    peerFile(vault, { session: "winbox", seq: 1, host: "otherbox", project_root: "C:\\Users\\x\\Dropbox\\proj" });
    peerFile(vault, { session: "my-other-clone", seq: 1, host: hostname().split(".")[0], project_root: "/somewhere/else" });
    const st = sharedTree(vault, { self: "me" });
    assert.equal(st.storage.provider, "Dropbox");
    assert.deepEqual(st.with.map((p) => [p.session, p.basis]), [["winbox", "project root on Dropbox"]],
      "another host on the same synced directory counts; another clone on this host does not");
  });
});

test("brief and sessions name a shared checkout, and commit --all refuses to sweep it", () => {
  const { proj, vault } = project();
  const run = (args) => spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd: proj,
    env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "me" },
  });
  spawnSync("git", ["config", "user.email", "t@e.com"], { cwd: proj });
  spawnSync("git", ["config", "user.name", "T"], { cwd: proj });
  writeFileSync(join(proj, "app.ts"), "// mine\n", "utf8");
  writeFileSync(join(proj, "theirs.ts"), "// half-done, not mine\n", "utf8");
  withProject(proj, () => peerFile(vault, { session: "remote", seq: 1, harness: "cursor", project_root: proj }));

  const brief = run(["brief"]);
  assert.equal(brief.status, 0, brief.stderr);
  assert.match(brief.stdout, /This checkout is shared\*\* with remote on otherbox \(cursor\), same project root/);
  assert.match(brief.stdout, /Commit verified work at once/);

  // Before any --touch: a live peer must not hide behind the legacy-registry hint.
  assert.match(run(["sessions"]).stdout, /shared checkout: remote on otherbox \(cursor\), same project root/);
  assert.equal(run(["sessions", "--touch"]).status, 0);
  assert.equal(JSON.parse(readFileSync(join(pdir(vault), "me.json"), "utf8")).vault_rel, "vault",
    "our own record says where the vault sits inside this checkout, for the other OS to compare");
  assert.equal(JSON.parse(run(["sessions", "--json"]).stdout).shared_tree.with[0].session, "remote");

  const swept = run(["commit", "-m", "everything", "--all"]);
  assert.notEqual(swept.status, 0);
  assert.match(swept.stderr, /checkout is shared with remote on otherbox \(cursor\)/);
  assert.match(swept.stderr, /--all would stage their uncommitted edits/);
  assert.equal(spawnSync("git", ["diff", "--cached", "--name-only"], { cwd: proj, encoding: "utf8" }).stdout.trim(), "",
    "refused before staging anything");

  const mine = run(["commit", "-m", "just mine", "--", "app.ts"]);
  assert.equal(mine.status, 0, mine.stderr);
  const files = spawnSync("git", ["show", "--name-only", "--format=", "HEAD"], { cwd: proj, encoding: "utf8" }).stdout;
  assert.match(files, /app\.ts/);
  assert.doesNotMatch(files, /theirs\.ts/, "explicit paths never touch the other session's file");

  const forced = run(["commit", "-m", "all of it", "--all", "--force"]);
  assert.equal(forced.status, 0, forced.stderr);
});

// ─── the harness process, on this host ─────────────────────────────────

// The beat is the second of the three writers of that tick count (the slot
// record is covered in slots.test.mjs) and the one that decides whether a
// session still looks alive to everyone else after the machine has slept.
test("a beat records the tick count beside the string, so a sleeping machine does not end the session", { skip: platform() !== "linux" }, () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    const mine = beat(vault, "ticky", { harness: "claude" });
    assert.ok(mine.proc, "our own ancestor, alive right now");
    assert.equal(typeof mine.proc.ticks, "number", "a beat must record what a sleep cannot move");
    assert.equal(mine.proc.ticks, startTicks(mine.proc.pid));

    // What another session actually reads is the file, not the return value.
    const onDisk = JSON.parse(readFileSync(join(pdir(vault), "ticky.json"), "utf8"));
    assert.equal(onDisk.proc.ticks, mine.proc.ticks);

    const table = processTable();
    const slept = new Map([...table].map(([pid, p]) => [pid, { ...p, started: shiftLstart(p.started, 368) }]));
    assert.equal(processGone(onDisk, slept), false, "the machine slept; the session did not end");
  });
});

test("a beat records the harness process; on this host a gone process ends the session at once", () => {
  const { proj, vault } = project();
  const me = hostname().split(".")[0];
  withProject(proj, () => {
    const mine = beat(vault, "me", { harness: "claude" });
    if (platform() === "win32") { assert.equal(mine.proc, null, "no process table on Windows: the counter rules stay"); return; }
    assert.ok(mine.proc && mine.proc.pid > 0 && mine.proc.started, "our own ancestor, alive right now");
    assert.equal(processGone(mine), false);
    const past = "Thu Sep 3 00:00:00 2026";
    peerFile(vault, { session: "ended", host: me, proc: { pid: 4194000, started: past, comm: "claude" } });
    peerFile(vault, { session: "reused", host: me, proc: { pid: mine.proc.pid, started: past, comm: "claude" } });
    peerFile(vault, { session: "remote", host: "otherbox", proc: { pid: 4194000, started: past, comm: "codex" } });
    peerFile(vault, { session: "legacy", host: me });
    const view = peers(vault, { self: "me" });
    const by = (id) => view.peers.find((p) => p.session === id);
    assert.equal(by("ended").live, false);
    assert.equal(by("ended").ended, true);
    assert.match(by("ended").basis, /process gone on this host/);
    assert.equal(by("reused").live, false, "a live pid with another start time is not the original process");
    assert.equal(by("remote").live, true, "another host's pid is judged by the counter, never by our process table");
    assert.equal(by("legacy").live, true, "a record without process information keeps the counter rules");
    assert.equal(by("me").live, true);
    assert.equal(prunePresence(vault, { self: "me", dryRun: true }), 2, "the ended ones are reaped now, not in 24h");
    assert.equal(prunePresence(vault, { self: "me" }), 2);
    assert.deepEqual(readdirSync(pdir(vault)).sort(), ["legacy.json", "me.json", "remote.json"]);
  });
});

test("a beat under the same id from a process that exits never ends the live holder; once every process is gone, it ends", () => {
  if (platform() === "win32") return; // no process table: the counter rules, unchanged
  const { proj, vault } = project();
  const table = processTable();
  const runner = table.get(process.pid);
  const holder = { pid: runner.pid, started: runner.started, ticks: runner.ticks ?? null, comm: "claude" };
  const past = "Thu Sep 3 00:00:00 2026";
  const child = { pid: 4194001, started: past, ticks: null, comm: "make" };
  const saved = process.env.WAYPOST_PROC;
  const as = (proc) => { process.env.WAYPOST_PROC = JSON.stringify(proc); };
  try {
    withProject(proj, () => {
      as(holder);
      beat(vault, "holder", { harness: "claude", claim: { story: "E1/story-x" } });
      assert.equal(acquire(vault, ["a.md"], { sessionId: "holder", settleMs: 0 }).results[0].ok, true);
      as(child);
      const rec = beat(vault, "holder", { harness: "claude" });
      assert.deepEqual(rec.procs.map((q) => q.pid), [holder.pid, child.pid], "the harness stays recorded beside the wrapper");
      assert.equal(rec.proc.pid, holder.pid, "older readers see the long-lived process");
      const h = peers(vault, { self: "third" }).peers.find((p) => p.session === "holder");
      assert.equal(h.ended, false, "the holder's harness still runs");
      assert.equal(h.live, true);
      assert.equal(acquire(vault, ["a.md"], { sessionId: "third", settleMs: 0 }).results[0].ok, false, "its lease still refuses a third session");
      assert.ok(readLeases(vault).some((l) => l.session === "holder"), "and was not deleted");
      assert.ok(claimsOf(vault).some((c) => c.session === "holder"), "its claim is still seen");
      assert.equal(prunePresence(vault, { self: "third", dryRun: true, now: Date.now() + 48 * 3600 * 1000 }), 0, "and nothing reaps it");

      // The holder beats again while another recorded process is alive: it
      // keeps its place, so `proc` (all an older reader sees) stays the holder.
      const shellRow = table.get(process.ppid);
      const wrapper = { pid: shellRow.pid, started: shellRow.started, ticks: shellRow.ticks ?? null, comm: "make" };
      as(wrapper); beat(vault, "holder", {});
      as(holder);
      const back = beat(vault, "holder", {});
      assert.deepEqual(back.procs.map((q) => q.pid), [holder.pid, wrapper.pid]);
      assert.equal(back.proc.pid, holder.pid);

      // processGone over `procs`: alive when any is, gone when all are,
      // undecided without a table.
      const here = { host: hostname().split(".")[0] };
      const goneA = { ...child, pid: 4194003 };
      assert.equal(processGone({ ...here, proc: goneA, procs: [goneA, holder] }, table), false);
      assert.equal(processGone({ ...here, proc: goneA, procs: [goneA, child] }, table), true);
      assert.equal(processGone({ ...here, proc: goneA, procs: [goneA, holder] }, null), null);
      writeFileSync(join(pdir(vault), "mixed.json"), JSON.stringify({ session: "mixed", ...here, seq: 1, at: new Date().toISOString(), started_at: new Date().toISOString(), proc: goneA, procs: [goneA, holder] }));
      const m = peers(vault, { self: "third" }).peers.find((p) => p.session === "mixed");
      assert.equal(m.ended, false);
      assert.equal(m.process_alive, true);

      // Every recorded process gone: ended, as before.
      as(child);
      writeFileSync(join(pdir(vault), "gone.json"), JSON.stringify({ session: "gone", host: hostname().split(".")[0], seq: 1, at: new Date().toISOString(), started_at: new Date().toISOString(), proc: { ...child, pid: 4194002 }, procs: [{ ...child, pid: 4194002 }, child] }));
      const g = peers(vault, { self: "third" }).peers.find((p) => p.session === "gone");
      assert.equal(g.ended, true);
      // A gone earlier process is dropped, not carried forward.
      const again = beat(vault, "gone", {});
      assert.equal(again.procs, undefined);
      assert.equal(again.proc.pid, child.pid);
    });
  } finally {
    if (saved === undefined) delete process.env.WAYPOST_PROC; else process.env.WAYPOST_PROC = saved;
  }
});

// ─── one session, one id ───────────────────────────────────────────────

test("one session gets one id whether or not the harness was pinned before the id was derived", () => {
  const { proj, vault } = project();
  spawnSync("git", ["config", "user.email", "t@e.com"], { cwd: proj });
  spawnSync("git", ["config", "user.name", "T"], { cwd: proj });
  // Nothing inherited may pre-decide the answer: the harness comes from a
  // registry marker set here, the id from the harness's own session variable.
  const run = (args, env = {}) => spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd: proj,
    env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, CLAUDECODE: "1",
      CLAUDE_CODE_SESSION_ID: "3e3378c8-d5be-4efe-b94e-ef6c665ce008", ...env },
  });
  const me = (r) => JSON.parse(r.stdout).active.find((s) => s.self).id;
  const detected = me(run(["sessions", "--json"]));
  const exported = me(run(["sessions", "--json"], { WAYPOST_HARNESS: "claude" }));
  assert.equal(detected, "claude-e-4efe-b94e-ef6c665ce008", "the harness prefix is there even when nothing exported it");
  assert.equal(exported, detected, "and the same when something did");
  assert.deepEqual(readdirSync(pdir(vault)), [`${detected}.json`], "two invocations, one presence record");

  writeFileSync(join(proj, "a.txt"), "a", "utf8");
  const c = run(["commit", "-m", "one id", "--", "a.txt"]);
  assert.equal(c.status, 0, c.stderr);
  const trailer = spawnSync("git", ["log", "-1", "--format=%(trailers:key=Waypost-Session,valueonly)"], { cwd: proj, encoding: "utf8" }).stdout.trim();
  assert.equal(trailer, detected, "the commit is stamped with the same id presence shows");
});

// ─── storage awareness ─────────────────────────────────────────────────

test("storage kind decides how stale presence may be, and it is stated", () => {
  assert.equal(storageOf("/Users/x/Library/Mobile Documents/com~apple~CloudDocs/vault").kind, "cloud");
  assert.equal(storageOf("/Users/x/Dropbox/vault").provider, "Dropbox");
  assert.equal(storageOf("C:\\Users\\x\\OneDrive\\vault").provider, "OneDrive");
  assert.equal(storageOf("\\\\server\\share\\vault").kind, "network");
  const cloud = storageOf("/Users/x/Dropbox/vault");
  assert.ok(cloud.lag_ms > 0 && cloud.settle_ms > 0,
    "a cloud vault must widen both the liveness window and the settle wait");
});

test("`waypost sessions` says what the vault is stored on when it is not local", () => {
  const { proj } = project();
  const r = spawnSync(process.execPath, [Waypost, "sessions", "--json"], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "s" },
  });
  const out = JSON.parse(r.stdout);
  assert.ok(out.storage && out.storage.kind, "the storage judgement is part of the machine-readable answer");
  assert.ok(Array.isArray(out.leases));
});

// A-1: a traversal --id must not escape the vault-relative presence directory,
// and must not silently write nowhere either (the harm a path-shaped id causes
// in practice: the session becomes invisible to every other one).
test("`waypost sessions --touch --id ../../evil` writes inside presence/, nothing at the vault root", () => {
  const { proj, vault } = project();
  const r = spawnSync(process.execPath, [Waypost, "sessions", "--touch", "--id", "../../evil", "--json"], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
  });
  assert.equal(r.status, 0, r.stderr);
  const names = readdirSync(pdir(vault));
  assert.equal(names.length, 1, `expected exactly one presence record, got: ${JSON.stringify(names)}`);
  assert.equal(names[0].includes("/"), false);
  assert.equal(existsSync(join(proj, "evil.json")), false);
  assert.equal(existsSync(join(vault, "evil.json")), false);
});

// A-1, the other half: under a harness that exports its own WAYPOST_SESSION_ID
// (which this project's own protocol asks for), an explicit --id must still
// name THE session. It used to lose to the inherited variable in main(), so one
// `--touch --id X` registered two live sessions — X, and the ambient one beaten
// on top of it — and the test above went red purely from the ambient env.
test("`sessions --touch --id` outranks an inherited WAYPOST_SESSION_ID: one session, not two", () => {
  const { proj, vault } = project();
  const r = spawnSync(process.execPath, [Waypost, "sessions", "--touch", "--id", "alpha", "--json"], {
    encoding: "utf8",
    env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO, WAYPOST_SESSION_ID: "ambient" },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).session_id, "alpha");
  assert.deepEqual(readdirSync(pdir(vault)), ["alpha.json"]);
});

// ─── sleep and wake (WP-18) ────────────────────────────────────────────
//
// Measured on the Linux VM, not imagined: the host suspended it for 368 s with
// a live holder, the guest did not count that time, and the wall clock was
// corrected forward afterwards. `ps -o lstart` for every live process moved by
// 368 s while nothing had restarted, the slot's holder was dropped under a
// running job, and a second heavy job was let through.

// `ps -o lstart` spelling, moved the way a re-estimated boot time moves it:
// the same fields, a later wall clock.
const LSTART_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LSTART_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function shiftLstart(started, seconds) {
  const d = new Date(started);
  if (Number.isNaN(d.getTime())) return `${started}+${seconds}`;
  d.setSeconds(d.getSeconds() + seconds);
  const p2 = (n) => String(n).padStart(2, "0");
  return `${LSTART_DAYS[d.getDay()]} ${LSTART_MONTHS[d.getMonth()]} ${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())} ${d.getFullYear()}`;
}

test("a live process is not gone because the machine slept: lstart moves, the tick count does not", { skip: platform() !== "linux" }, () => {
  const table = processTable();
  const me = table.get(process.pid);
  assert.ok(me, "this very process must be in its own process table");

  const rec = { host: hostname().split(".")[0], proc: { pid: process.pid, started: me.started, ticks: startTicks(process.pid) } };
  assert.equal(typeof rec.proc.ticks, "number");
  assert.equal(processGone(rec, table), false);

  // The sleep: every wall-clock start time in the table is 368 s later than
  // the records say, and not one process restarted.
  const slept = new Map([...table].map(([pid, p]) => [pid, { ...p, started: shiftLstart(p.started, 368) }]));
  assert.notEqual(slept.get(process.pid).started, me.started, "the shifted table must actually differ");
  assert.equal(processGone(rec, slept), false, "a live process must not read as gone because the machine slept");

  // A pid genuinely handed to another process is still gone: ticks differ.
  const reused = { ...rec, proc: { ...rec.proc, ticks: rec.proc.ticks + 5000 } };
  assert.equal(processGone(reused, slept), true);

  // A record written before this field existed keeps the old evidence — which
  // is right while the clock holds, and is exactly what the sleep breaks.
  const legacy = { host: rec.host, proc: { pid: process.pid, started: me.started } };
  assert.equal(processGone(legacy, table), false);
  assert.equal(processGone(legacy, slept), true);
});

// ─── the locale of `ps` (WP-19) ─────────────────────────────────────────
//
// `lstart` is the one column of `ps axo pid=,ppid=,lstart=,comm=` whose FORMAT
// is locale-defined. On the owner's machine (LANG=ru_RU.UTF-8) ps answers
// "вторник, 15 сентября 2026 г. 14:51:13 2026" and the parser matched 0 of 784
// rows, so processTable() returned null and the whole process layer went quiet
// while `waypost doctor` still reported a healthy vault.
//
// These two cases cannot be produced on an English CI machine, so the locale is
// injected: a fake `ps` on PATH that answers in Russian UNLESS its own
// environment says LC_ALL=C. It has to read its own environment — a ps that
// ignored the locale could not be made to speak English by any fix, so a fake
// printing Russian unconditionally would be permanently red and prove nothing.
const FAKE_PS = `#!/bin/sh
# One row, in the spelling this host's LC_TIME would produce.
if [ "$LC_ALL" = "C" ]; then
  printf '  4242     1 Tue Sep 15 14:51:13 2026 /sbin/launchd\\n'
else
  printf '  4242     1 \\320\\262\\321\\202\\320\\276\\321\\200\\320\\275\\320\\265\\320\\272, 15 \\321\\201\\320\\265\\320\\277\\321\\202\\320\\265\\320\\261\\321\\200\\321\\215 2026 \\320\\263. 14:51:13 /sbin/launchd\\n'
fi
`;

// A `ps` that answers in one spelling whatever it is asked for — the shape a
// widened "and also accept the localized form" regex would have to survive.
const FAKE_PS_STUBBORN = `#!/bin/sh
printf '  4242     1 \\320\\262\\321\\202\\320\\276\\321\\200\\320\\275\\320\\265\\320\\272, 15 \\321\\201\\320\\265\\320\\277\\321\\202\\320\\265\\320\\261\\321\\200\\321\\215 2026 \\320\\263. 14:51:13 /sbin/launchd\\n'
`;

// PATH is process-wide and `node --test` shares one process per file, so the
// rest of this file must find its own `git` and `node` again.
function withFakePs(script, fn) {
  if (platform() === "win32") return null;      // no process table there to fake
  const dir = mkdtempSync(join(tmpdir(), "waypost-ps-"));
  const ps = join(dir, "ps");
  writeFileSync(ps, script, "utf8");
  spawnSync("chmod", ["+x", ps]);
  const prevPath = process.env.PATH;
  const prevAll = process.env.LC_ALL;
  process.env.PATH = dir + delimiter + prevPath;
  process.env.LC_ALL = "ru_RU.UTF-8";            // the default: a localized ps
  try { return fn(); } finally {
    if (prevPath === undefined) delete process.env.PATH; else process.env.PATH = prevPath;
    if (prevAll === undefined) delete process.env.LC_ALL; else process.env.LC_ALL = prevAll;
  }
}

test("the process table exists whatever LC_TIME the user's shell is set to", () => {
  const table = withFakePs(FAKE_PS, () => processTable());
  if (platform() === "win32") { assert.equal(table, null, "no process table on Windows"); return; }
  assert.ok(table, "processTable() returned nothing: a localized ps was parsed as an empty table");
  const row = table.get(4242);
  assert.ok(row, "the C-locale row was not parsed");
  assert.equal(row.ppid, 1);
  assert.equal(row.comm, "/sbin/launchd");
  assert.equal(row.started, "Tue Sep 15 14:51:13 2026");
});

test("a ps that will not speak the C locale yields no table at all, never a partial one", () => {
  const table = withFakePs(FAKE_PS_STUBBORN, () => processTable());
  if (platform() === "win32") return;
  assert.equal(table, null,
    "the parser must never learn a language: an unreadable row is a missing table, not a shorter one");
});

test("a record's liveness is decided by that table, so --prune reaps a gone session without waiting 24h", () => {
  // The end of the chain the two tests above start. `processGone` returning null
  // is what made every liveness reader fall back to the 24h age rule, so this
  // asserts the answer, not just the table: a live record reads live, and a
  // record whose pid is gone is reaped at once on a host that never parses a
  // localized `ps` in the first place.
  if (platform() === "win32") return;
  const table = withFakePs(FAKE_PS, () => processTable());
  assert.ok(table, "the table this case depends on");
  const me = hostname().split(".")[0];
  const live = { pid: 4242, started: "Tue Sep 15 14:51:13 2026", comm: "launchd" };
  assert.equal(processGone({ host: me, proc: live }, table), false);
  assert.equal(processGone({ host: me, proc: { ...live, pid: 4243 } }, table), true,
    "a pid the table does not have is a process that is gone, not an unknown one");
  assert.equal(processGone({ host: me, proc: { ...live, started: "Thu Sep 3 00:00:00 2026" } }, table), true,
    "the same pid with a different start is the pid-reuse case");
  assert.equal(processGone({ host: "otherbox", proc: { pid: 4243 } }, table), null,
    "another device's pid means nothing here");

  // Inside the fake, deliberately: the fake table is what makes 4242 "alive" and
  // 4243 "gone" mean anything. On this host's real table both pids are absent,
  // so the same prune would reap both and prove nothing.
  const { proj, vault } = project();
  withProject(proj, () => withFakePs(FAKE_PS, () => {
    peerFile(vault, { session: "gone", host: me, at: new Date().toISOString(),
      proc: { pid: 4243, started: "Tue Sep 15 14:51:13 2026", comm: "launchd" } });
    peerFile(vault, { session: "alive", host: me, at: new Date().toISOString(), proc: live });
    peerFile(vault, { session: "silent", host: me, at: new Date().toISOString() });
    const removed = prunePresence(vault, { self: "elsewhere" });
    const left = readdirSync(pdir(vault)).sort();
    assert.equal(removed, 1, "only the record whose process is gone, and only just now");
    assert.ok(!left.includes("gone.json"), "a record whose pid is absent is reaped at once, no 24h wait");
    assert.ok(left.includes("alive.json"),
      "a record whose pid the table still holds is idle, not gone — a lowered --older-than does not reap it");
    assert.ok(left.includes("silent.json"),
      "a record that never recorded a process is left to the age rule, not to this one");
  }));
});

test("asking ps in the C locale does not change the caller's own environment", () => {
  const before = { ...process.env };
  withFakePs(FAKE_PS, () => processTable());
  assert.equal(process.env.LC_ALL, before.LC_ALL, "the child's locale is the child's");
  assert.equal(process.env.LANG, before.LANG);
});

test("the caller's locale is the reason this was ever a question: a localized ps really is empty", () => {
  // The negative control for the two tests above, on the real ps of this host:
  // spawn it the way the code used to and confirm the old failure is real here,
  // so the fixture above cannot pass for a reason that has nothing to do with
  // the locale.
  if (platform() === "win32") return;
  const asIs = spawnSync("ps", ["axo", "pid=,ppid=,lstart=,comm="], { encoding: "utf8" });
  const cLocale = spawnSync("ps", ["axo", "pid=,ppid=,lstart=,comm="], {
    encoding: "utf8", env: { ...process.env, LC_ALL: "C" },
  });
  const RE = /^\s*(\d+)\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(.*)$/;
  const rows = (out) => String(out).split("\n").filter((l) => /^\s*\d+\s+\d+\s+\S/.test(l));
  const count = (out) => rows(out).filter((l) => RE.test(l)).length;
  const inherited = count(asIs.stdout);
  const forced = count(cLocale.stdout);
  assert.ok(forced > 0, "the C locale must parse on every host, or the fix does not work here");
  // Processes can start or exit between these snapshots; compare each to its own rows.
  assert.equal(forced, rows(cLocale.stdout).length, "every C-locale row parses");
  assert.ok(inherited === rows(asIs.stdout).length || inherited === 0,
    "an inherited locale either parses all of its own snapshot or not at all");
});


test("names that cannot survive another OS are reported before that OS sees them", () => {
  const findings = checkPortableNames({}, [
    "adr/plain.md",
    'adr/why: it works.md',
    "adr /note.md",
    "adr/con.md",
    "epics/E1/stories/Story-A.md",
    "epics/E1/stories/story-a.md",
  ]);
  const by = (re) => findings.filter((f) => re.test(f.message));
  assert.equal(by(/illegal in a Windows path/).length, 1, "a colon is fine on macOS and fatal on Windows");
  assert.equal(by(/ending in a space or dot/).length, 1, "a directory with a trailing space breaks the checkout too");
  assert.equal(by(/reserved device name/).length, 1);
  assert.equal(by(/differ only in case/).length, 1,
    "two artifacts that collapse on a case-insensitive checkout lose one of themselves");
  assert.ok(findings.every((f) => f.check === "portable-names"));
  assert.equal(findings.filter((f) => f.file === "adr/plain.md").length, 0, "an ordinary name is not reported");
});

test("doctor wires one line-ending policy, so a Windows session cannot rewrite every file", () => {
  const { proj } = project();
  const run = (args) => spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
  });
  const before = JSON.parse(run(["doctor", "--install", "--json"]).stdout);
  assert.ok(before.some((f) => f.check === "line-endings"));
  run(["doctor", "--fix"]);
  // eol= is the load-bearing half: `* text=auto` alone normalises on check-in and
  // leaves checkout to core.eol, which is CRLF on Windows — so a checkout there
  // still rewrites the working tree, invisibly, with `git status` clean.
  assert.match(readFileSync(join(proj, ".gitattributes"), "utf8"), /^\* text=auto eol=lf$/m);
  const after = JSON.parse(run(["doctor", "--install", "--json"]).stdout);
  assert.ok(!after.some((f) => f.check === "line-endings"));
});

test("doctor says so when there is no process table, and says nothing when there is one", () => {
  // The reason this check exists at all: on the host that found WP-19 the table
  // parsed to nothing, and doctor reported clean. Every liveness decision was
  // quietly downgraded and no check mentioned it.
  // Windows has no process table to miss: liveness there never asks for one.
  if (platform() === "win32") { assert.deepEqual(checkProcessTable(null), []); return; }
  const findings = checkProcessTable(null);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].check, "process-table");
  assert.equal(findings[0].level, "warn", "no repair is offered, so it is not an issue");
  assert.equal(findings[0].group, "install");
  assert.match(findings[0].message, /24h/);
  assert.match(findings[0].message, /lstat|age|guess/i);
  // The action a reader can actually take, and the part that would have saved
  // the hours this cost: the C locale is asked for, so a shell's LC_TIME is not
  // the cause and must not be what the message tells them to change.
  assert.match(findings[0].message, /ps axo/);
  assert.match(findings[0].message, /C locale/);
  assert.doesNotMatch(findings[0].message, /LC_ALL=C\n?$/);

  assert.deepEqual(checkProcessTable(new Map([[1, { pid: 1, ppid: 0, started: "x", comm: "init" }]])), [],
    "a table that parsed says nothing, however small");
});

test("doctor: `* text=auto` without eol= is reported and repaired in place", () => {
  const { proj } = project();
  const run = (args) => spawnSync(process.execPath, [Waypost, ...args], {
    encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
  });
  writeFileSync(join(proj, ".gitattributes"), "# mine\n* text=auto\n*.png binary\n", "utf8");

  const before = JSON.parse(run(["doctor", "--install", "--json"]).stdout);
  const f = before.find((x) => x.check === "line-endings");
  assert.ok(f, "half a policy is not a policy");
  assert.match(f.message, /core\.eol/);

  run(["doctor", "--fix"]);
  const attrs = readFileSync(join(proj, ".gitattributes"), "utf8");
  assert.match(attrs, /^\* text=auto eol=lf$/m, "the existing line is completed, not duplicated");
  assert.equal((attrs.match(/text=auto/g) || []).length, 1);
  assert.match(attrs, /^\*\.png binary$/m, "the rest of the file is left alone");
  assert.ok(!JSON.parse(run(["doctor", "--install", "--json"]).stdout).some((x) => x.check === "line-endings"));
});

test("a temp file from another machine is never swept by this one", () => {
  const { proj, vault } = project();
  withProject(proj, () => {
    const dir = join(vault, "adr");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, ".x.md.otherbox.999999.tmp"), "in flight elsewhere", "utf8");
    beat(vault, "s1", {});                     // any atomic write triggers the sweep
    spawnSync(process.execPath, [Waypost, "reconcile", "--write"], {
      encoding: "utf8", cwd: proj, env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
    });
    assert.ok(existsSync(join(dir, ".x.md.otherbox.999999.tmp")),
      "pid liveness is a local fact; sweeping another host's temp destroys a write in progress there");
  });
});

test("brief lists vault commits by others since your own last commit, and nothing else", () => {
  const { proj, vault } = project();
  const g = (args, email) => spawnSync("git", [...(email ? ["-c", `user.email=${email}`, "-c", "user.name=" + email.split("@")[0]] : []), ...args], { cwd: proj, encoding: "utf8" });
  spawnSync("git", ["config", "user.email", "me@example.com"], { cwd: proj });
  spawnSync("git", ["config", "user.name", "me"], { cwd: proj });
  const brief = () => spawnSync(process.execPath, [Waypost, "brief", "--no-install"], {
    encoding: "utf8", env: { ...ambientEnv(), WAYPOST_PROJECT_DIR: proj, WAYPOST_HOME: REPO },
  }).stdout;
  writeFileSync(join(proj, ".gitignore"), ".waypost/\n", "utf8");
  g(["add", "-A"]); g(["commit", "-qm", "mine"]);
  assert.doesNotMatch(brief(), /Vault changes by others/, "nothing by others yet");

  writeFileSync(join(vault, "note-a.md"), "a\n", "utf8");
  g(["add", "-A"]); g(["commit", "-qm", "teammate edits the vault"], "ann@example.com");
  writeFileSync(join(proj, "code.txt"), "x\n", "utf8");
  g(["add", "-A"]); g(["commit", "-qm", "teammate edits code only"], "ann@example.com");
  let out = brief();
  assert.match(out, /Vault changes by others since your last commit/);
  assert.match(out, /ann: teammate edits the vault/);
  assert.doesNotMatch(out, /edits code only/, "a change outside the vault is not listed");

  writeFileSync(join(vault, "note-b.md"), "b\n", "utf8");
  g(["add", "-A"]); g(["commit", "-qm", "my own vault edit"]);
  assert.doesNotMatch(brief(), /Vault changes by others/, "your own commit moves the reference point");
});
