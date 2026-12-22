// Waypost CLI: who.
import { SCRIPT_URL, detectedHarnesses, fail, flag, positionals, readConfig, splitAtTerminator } from "./core.mjs";
import { noVault } from "../../scripts/no-vault.mjs";

// ─── who ───────────────────────────────────────────────────────────────
//
// waypost who <path…> — who holds a path, in which working tree, and who else
// worked here in the last day (ADR "Find and ask", §2). A lookup: it does not
// beat and writes nothing where other sessions read. It refuses nothing.
const HORIZON_MS = 24 * 60 * 60 * 1000;
const CAP = 20;
const USAGE = "waypost who: usage: waypost who <path…> [--all] [--json]\n";

function ago(ms) {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "under a minute";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} h` : `${Math.floor(h / 24)} d`;
}

async function handleWho(args) {
  const { head } = splitAtTerminator(args);
  const stray = head.find((a, i) => a.startsWith("-") && !["--all", "--json", "--id"].includes(a) && head[i - 1] !== "--id");
  const paths = [...new Set(positionals(args))];
  if (stray || !paths.length) {
    process.stderr.write((stray ? `waypost who: unknown option ${stray}\n` : "") + USAGE);
    process.exit(2);
  }
  const cfg = readConfig();
  if (!cfg || !cfg.vault_path) fail(`who: ${noVault()}`);
  const vault = cfg.vault_path, now = Date.now(), self = process.env.WAYPOST_SESSION_ID || null;
  const [P, C, W] = await Promise.all(["presence", "presence-checkout", "presence-places"].map((n) => import(SCRIPT_URL(n))));

  const { peers, storage } = P.peers(vault, { self, now });
  const byId = new Map(peers.map((p) => [p.session, p]));
  const own = W.ownTree();
  const state = (p) => (p ? (p.live || p.self ? "live" : p.ended ? "ended" : "stale") : "unrecorded");
  // The writer's clock is read as peers() reads it: never later than now.
  const since = (at) => { const t = Date.parse(at); return Number.isNaN(t) ? null : Math.max(0, now - t); };

  const leases = P.readLeases(vault, { self, now });
  const RANK = { exact: 0, directory: 1, inside: 2 };
  const asked = paths.map((path) => {
    const key = C.leaseKey(path, vault);
    const found = leases.map((l) => ({ l, relation: W.leaseRelation(l, key, vault) })).filter((x) => x.relation)
      .map(({ l, relation }) => {
        const holder = byId.get(l.session);
        const rec = { ...(l.git_dir ? l : holder || {}), host: l.host, host_id: l.host_id, live: l.live };
        return {
          path: l.base ? W.projectPath(l, vault) : l.path, base: l.base || null, relation, session: l.session, harness: l.harness || null, host: l.host || null,
          mine: l.mine, possibly_you: !l.mine && W.possiblySelf(l, self, process.env.WAYPOST_HARNESS), state: state(holder), age_ms: since(l.acquired_at), place: W.placeOf(rec, own),
          ambiguous_base: !l.base,
        };
      })
      .sort((a, b) => RANK[a.relation] - RANK[b.relation] || (b.state === "live") - (a.state === "live"));
    return { path, leases: found };
  });

  // Presence names no path, so the list stands for every argument that no live
  // lease of this tree already answers.
  const open = asked.filter((a) => !a.leases.some((l) => l.relation !== "inside" && l.state === "live" && l.place.kind === "this-tree"));
  const ORDER = { live: 0, stale: 1, ended: 2 };
  const recent = open.length ? peers.filter((p) => !p.self).map((p) => ({
    session: p.session, harness: p.harness || null, host: p.host || null, state: state(p),
    age_ms: p.quiet_ms != null ? p.quiet_ms : since(p.at) ?? 0,
    place: W.placeOf(p, own), story: (p.claim && p.claim.story) || null,
    possibly_you: W.possiblySelf(p, self, process.env.WAYPOST_HARNESS), one_shot: W.oneShot(p),
  })).filter((p) => p.age_ms < HORIZON_MS).sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.age_ms - b.age_ms) : [];

  const nobody = !recent.length && asked.some((a) => !a.leases.length);
  const blind = ["sessions that never ran a working `waypost` command are not recorded"];
  if ((await detectedHarnesses()).includes("codex")) blind.unshift("Codex in its default sandbox cannot write .git, so it records neither presence nor leases");

  if (storage.kind !== "local") blind.push(`another device's last ~${Math.round(storage.lag_ms / 1000)} s (${storage.provider})`);

  if (flag(args, "--json")) {
    process.stdout.write(JSON.stringify({ paths: asked, recent, nobody_recorded: nobody, blind_spots: blind }, null, 2) + "\n");
    return;
  }
  const s = W.shown, all = flag(args, "--all"), out = [];
  const cap = (rows, indent) => {
    out.push(...(all ? rows : rows.slice(0, CAP)));
    if (!all && rows.length > CAP) out.push(`${indent}${rows.length - CAP} more: --all`);
  };
  const by = (x) => `${s(x.session)}${x.harness ? ` (${s(x.harness)})` : ""} on ${s(x.host || "?")}`;
  for (const a of asked.filter((x) => x.leases.length)) {
    out.push(`${s(a.path)}`);
    cap(a.leases.map((l) => {
      const what = l.relation === "directory" ? `directory lease ${s(l.path)}, advisory (it does not refuse a commit), `
        : l.relation === "inside" ? `${s(l.path)} ` : "";
      return `  ${what}held by ${by(l)}${l.mine ? " — you" : l.possibly_you ? " — possibly you" : ""} — ${l.state === "unrecorded" ? "no presence record" : l.state}, `
        + `${l.place.text}, leased ${l.age_ms == null ? "at an unknown time" : `${ago(l.age_ms)} ago`}`
        + (l.ambiguous_base ? ", ambiguous base" : "");
    }), "  ");
  }
  if (asked.some((a) => a.leases.some((l) => l.ambiguous_base))) out.push("Ambiguous base: an older record that does not say whether it means the vault's file or the project's.");
  const free = asked.filter((a) => !a.leases.length).map((a) => s(a.path));
  if (free.length) out.push(`No lease recorded: ${W.listed(free, all ? free.length : 10)}`);

  if (recent.length) {
    out.push("", `Sessions here in the last 24 h${open.length < asked.length ? `, for ${open.length} of ${asked.length} paths` : ""} (presence names no paths):`);
    // One-shot ids of one host and harness are one agent's passing commands.
    const folded = new Map(), rows = [];
    for (const p of recent) {
      const line = `  ${by(p)} — ${p.state}, ${p.place.text}, last seen ${ago(p.age_ms)} ago${p.story ? `, on ${s(p.story)}` : ""}${p.possibly_you ? ", possibly you" : ""}`;
      if (!p.one_shot) { rows.push(line); continue; }
      const k = `${p.host}\0${p.harness}`, f = folded.get(k);
      if (f) { f.n++; continue; }
      folded.set(k, { n: 1, at: rows.length });
      rows.push(line);
    }
    for (const f of folded.values()) rows[f.at] += f.n > 1 ? `; one-shot id, ${f.n} such here — may not read messages` : "; one-shot id — may not read messages";
    cap(rows, "  ");
  } else if (nobody) {
    out.push("Nobody recorded in the last 24 h: the owner's own edit, a session already pruned, or a tool that never ran waypost. Ask the owner.");
  }
  out.push("", ...blind.map((b) => `Not seen here: ${b}.`));
  for (const line of out) process.stdout.write(line + "\n");
}

export { handleWho };
