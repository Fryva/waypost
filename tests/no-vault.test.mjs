// "No bound vault" in a worktree git refuses over its owner: git's reason, not
// "bind". GIT_TEST_ASSUME_DIFFERENT_OWNER is git's own switch for that refusal.
import "./host-home.mjs";
import { ambientEnv } from "./env.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const WAYPOST = join(dirname(dirname(fileURLToPath(import.meta.url))), "bin", "waypost.mjs");
// One per place that advises `bind` or `setup`, and no arguments at all.
const COMMANDS = [["who", "a.md"], ["lease", "a.md"], ["sessions"], ["ready"], ["brief", "--no-install"], ["search", "x"],
  ["graph", "--for", "x"], ["scaffold"], ["skills", "install"], ["agents", "model", "default", "m"], ["draft", "story", "E-1", "t"],
  ["story", "plan", "a.md"], ["story", "scope", "add", "E-1/a", "--touches", "x", "--why", "y"], ["reconcile"], ["graph"], ["graph", "--json"], ["kanban"], ["kanban", "--json"], ["codemap"], ["codemap", "--json"],
  ["team", "status"], ["handoff", "prepare", "--packet", "x.json"], ["handoff", "transfer", "gc", "--config", "x", "--store", "x", "--keep", "x"],
  ["doctor"], ["doctor", "--vault"], ["next"], ["status"], []];

function fixture(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "wp-novault-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const env = { ...ambientEnv(), WAYPOST_HARNESS: "claude", WAYPOST_SESSION_ID: "claude-t", WAYPOST_NO_BEAT: "1", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(base, "none") };
  for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "WAYPOST_VAULT"]) delete env[k];
  const root = join(base, "main"), wt = join(base, "wt");
  mkdirSync(join(root, ".waypost"), { recursive: true });
  mkdirSync(join(root, "docs", "vault"), { recursive: true });
  writeFileSync(join(root, "docs", "vault", "a.md"), "a\n");
  writeFileSync(join(root, ".gitignore"), ".waypost/\n");
  const git = (cwd, ...args) => {
    const r = spawnSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=T", ...args], { cwd, encoding: "utf8", env });
    assert.equal(r.status, 0, r.stderr);
  };
  git(root, "init", "-q"); git(root, "add", "-A"); git(root, "commit", "-qm", "init"); git(root, "worktree", "add", "-q", wt);
  const run = (cwd, args, extra = {}) => {
    const r = spawnSync(process.execPath, [WAYPOST, ...args], { cwd, encoding: "utf8", timeout: 60_000, env: { ...env, WAYPOST_PROJECT_DIR: cwd, ...extra } });
    return `${r.stdout}${r.stderr}exit ${r.status}\n`;
  };
  const bind = () => writeFileSync(join(root, ".waypost", "projectstore.json"), JSON.stringify({ vault_path: "docs/vault", layout: "engineering" }));
  return { root, wt, run, bind };
}

test("a worktree git refuses over its owner is told git's reason and git's own fix", (t) => {
  const { wt, run, bind } = fixture(t);
  bind();
  assert.match(run(wt, ["who", "a.md"]), /No lease recorded/, "the fixture inherits its binding when git answers");
  for (const args of COMMANDS) {
    const out = run(wt, args, { GIT_TEST_ASSUME_DIFFERENT_OWNER: "1" });
    const name = args.join(" ") || "(no arguments)";
    assert.match(out, /git refuses this directory \(dubious ownership\)/, `${name}\n${out}`);
    assert.match(out, /git config --global --add safe\.directory .*\/wt\n/, name);
    assert.doesNotMatch(out, /(run|with) `?waypost (bind|setup)|bind-a-vault/i, name);
  }
});

test("bind and setup write nothing where git refuses the directory, and work again once it does not", (t) => {
  const { root, wt, run, bind } = fixture(t);
  bind();
  const refuse = { GIT_TEST_ASSUME_DIFFERENT_OWNER: "1" };
  for (const args of [["bind", "docs/vault"], ["bind", "docs/other", "--force"], ["setup"], ["setup", "--dry-run"]]) {
    assert.match(run(wt, args, refuse), /(bind|setup): nothing written — .*git refuses this directory \(dubious ownership\)[^]*^exit 1$/m, args.join(" "));
    for (const p of [".waypost", ".claude", ".agents", "AGENTS.md", "docs/other"]) assert.ok(!existsSync(join(wt, p)), `${args.join(" ")} left ${p}`);
  }
  assert.match(run(wt, ["status"]), /inherited from the main worktree/);
  assert.match(run(root, ["bind", "docs/vault"], refuse), /^bound /m, "a project with its own binding is not affected");
});

test("an unbound project git reads normally is still told to bind", (t) => {
  const { root, run } = fixture(t);
  assert.match(run(root, ["who", "a.md"]), /^waypost: who: no bound vault — run `waypost bind <vault-path>` first$/m);
  assert.match(run(root, ["next"]), /^not bound to a vault yet — run `waypost setup`$/m);
  assert.match(run(root, ["reconcile"]), /No projectstore config\. Run waypost bind first\./);
  assert.match(run(root, []), /not set up in .*\n\n  waypost setup /);
  assert.match(run(root, ["bind", "docs/vault"]), /^bound /m);
});
