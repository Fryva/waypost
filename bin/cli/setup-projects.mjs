// Waypost CLI: setup --projects — the offer to connect existing projects.
import { isHarnessDetected } from "./clean-plan.mjs";
import { ROOT, SCRIPT_URL, fail, flag, opt, positionals, projectRoot, tildeHome } from "./core.mjs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";

// 1-based numbers and ranges ("1,3-5") as indexes; null for anything else, so
// a typo never connects a project.
function parsePick(answer, count) {
  const out = new Set();
  for (const part of answer.split(/[\s,]+/).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    const from = m && Number(m[1]), to = m && Number(m[2] || m[1]);
    if (!m || from < 1 || to > count || from > to) return null;
    for (let i = from; i <= to; i++) out.add(i - 1);
  }
  return out.size ? [...out] : null;
}

// The typed line; null for Ctrl-C or end of input. No timeout: nothing waits on
// this answer, and Enter alone already means "later".
function ask(question) {
  return new Promise((done) => {
    const rl = createInterface({ input: process.stdin, output: process.stderr });
    rl.on("close", () => done(null));
    rl.question(question, (a) => { done(a); rl.close(); });
  });
}

function printList(projects, read, say) {
  say(`${projects.length} project(s) on this computer do not use Waypost:\n`);
  projects.forEach((p, i) => {
    // A folder's own git config may name a program that checks signatures.
    const last = spawnSync("git", ["-c", "log.showSignature=false", "log", "-1", "--format=%cs"], { cwd: p.path, encoding: "utf8", timeout: 5000 });
    const facts = [(last.stdout || "").trim() && `last commit ${last.stdout.trim()}`,
      p.harnesses.length && `used in ${p.harnesses.join(", ")}`,
      p.pending && "setup did not finish", !p.pending && p.carries && "has Waypost files, this checkout is not bound",
      p.declined && "declined earlier"].filter(Boolean);
    say(`  ${String(i + 1).padStart(2)}  ${tildeHome(p.path)}${facts.length ? `  (${facts.join("; ")})` : ""}`);
  });
  say(`\nLooked in: ${read.join(", ") || "no harness's project list could be read"}, and beside the projects named there.`);
  say("Connecting one adds a notes folder, the agent roles and skills, a short block in its instruction file, and lines in .gitignore and .gitattributes (LF line endings); nothing is committed.");
}

// Lists every unconnected project and connects only the ones named: on the
// command line, or at the question a terminal gets. A harness gets no question:
// its agent asks the owner and comes back with who agreed and when, the same
// `--yes --reason` that `clean --apply` takes.
async function handleSetupProjects(args) {
  const say = (l) => process.stdout.write(l + "\n");
  const P = await import(SCRIPT_URL("projects"));
  const A = await import(SCRIPT_URL("agents"));
  const words = positionals(args);
  let word = ["all", "none"].includes(words[0]) ? words.shift() : null;
  // As the list prints them, so `~/My App` in quotes works too.
  const paths = words.map((w) => resolve(projectRoot(), w.replace(/^~(?=$|[\\/])/, homedir())));
  if (word === "all" && paths.length) fail("setup --projects: all, or the paths — not both; nothing was changed");
  const { projects, read, notes } = await P.unboundProjects({ also: [projectRoot(), ...paths] });
  for (const n of notes) process.stderr.write(`waypost setup: ${n}\n`);
  // A no needs only a project; a yes, one that is not connected yet.
  let picked = [...new Map(paths.map((p, i) => {
    const root = P.offerable(p);
    const found = projects.find((x) => x.path === root) || (word === "none" && root && { path: root });
    return [root, found || fail(`setup --projects: ${words[i]} is not a git project left to connect — waypost setup --projects lists them; nothing was changed`)];
  })).values()];
  if (!projects.length && !picked.length) {
    say(`no unconnected project found — looked in: ${read.join(", ") || "no harness's project list could be read on this computer; run waypost setup in a project to connect it"}`);
    return;
  }

  const terminal = process.stdin.isTTY && !(await isHarnessDetected());
  const dry = flag(args, "--dry-run");
  const reason = (opt(args, "--reason") || "").trim() || null;
  if (!word && !picked.length) {
    printList(projects, read, say);
    if (!terminal) {
      say("Nothing was changed. Show the owner this list and ask which to connect; never choose for them. Then:");
      say('  waypost setup --projects all|<path>… --yes --reason "<who agreed, when>"');
      say("  waypost setup --projects none [<path>…]     not offered again");
      return;
    }
    const answer = ((await ask("Connect which? all, numbers (1,3-5) or none [Enter: decide later]: ")) || "").trim().toLowerCase();
    if (!answer) { say("nothing changed — waypost setup --projects when you are ready"); return; }
    if (["all", "none"].includes(answer)) word = answer;
    else picked = (parsePick(answer, projects.length)
      || fail(`not all, none or numbers from 1 to ${projects.length}: ${answer} — nothing changed`)).map((i) => projects[i]);
  }

  if (word === "none") {
    const no = picked.length ? picked : projects;
    if (dry) { for (const p of no) say(`would stop offering ${tildeHome(p.path)}`); return; }
    const err = P.recordAnswer({ decline: no.map((p) => p.path), reason });
    if (err) fail(`the answer was not saved, so the offer will come back: ${err}`);
    say(`none connected — ${no.length} project(s) will not be offered again`);
    return;
  }
  if (word === "all") {
    picked = projects.filter((p) => !p.declined); // an earlier no stands until that project is named
    if (!picked.length) { say("nothing changed — every one of them was declined earlier; name a path to connect it"); return; }
  }
  if (!terminal && !dry && !(flag(args, "--yes") && reason)) {
    fail('setup --projects: connecting needs the owner\'s yes — ask, then add --yes --reason "<who agreed, when>"; nothing was changed');
  }

  if (!dry) {
    const err = P.recordAnswer({ connect: picked.map((p) => p.path), reason });
    if (err) fail(`nothing was connected — the owner's answer cannot be saved: ${err}`);
  }
  const shipped = P.shippedHarnesses(); // not registry(): that one adds entries of the project this runs in
  const failed = [];
  for (const p of picked) {
    // Its own files and the lists that name it; a project neither says anything
    // about gets the harnesses used beside it.
    const own = new Set([...A.detectHarnesses(p.path, shipped), ...p.harnesses]);
    const ids = own.size ? [...own] : p.beside;
    // Not the harness running this command: being asked here says nothing about
    // that project, and this is no session of its own there.
    const env = { ...process.env, WAYPOST_PROJECT_DIR: p.path, WAYPOST_HARNESS: "unknown", WAYPOST_NO_BEAT: "1", WAYPOST_NO_NOTICE: "1" };
    for (const k of ["CLAUDE_PROJECT_DIR", "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) delete env[k];
    const r = spawnSync(process.execPath, [join(ROOT, "bin", "waypost.mjs"), "setup", "--no-audit",
      ...(ids.length ? ["--harness", ids.join(",")] : []), ...(dry ? ["--dry-run"] : [])], { cwd: p.path, encoding: "utf8", env });
    const ok = r.status === 0;
    if (!ok) failed.push(p);
    if (dry || !ok) say(`\n${r.stdout || ""}${r.stderr || ""}`.trimEnd());
    if (!dry) say(`${ok ? "connected" : "NOT FINISHED"}  ${tildeHome(p.path)}  ${ids.length ? `for ${ids.join(", ")}` : "no harness known: only AGENTS.md — `waypost brief` in it adds the roles"}`);
  }
  if (dry) return;
  const left = projects.filter((p) => !p.declined && !picked.includes(p)).length;
  if (picked.length > failed.length) say(`\nreview and commit the new files in each${left ? `; ${left} more stay on offer (waypost setup --projects none [<path>…] stops that)` : ""}`);
  if (failed.length) fail(`setup did not finish in ${failed.length} project(s), they stay on the list. A harness may be kept from writing outside its own project; from a terminal: waypost setup --projects ${failed.map((p) => JSON.stringify(p.path)).join(" ")}`);
}

export { handleSetupProjects, parsePick };
