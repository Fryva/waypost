// A project with a protected zone, checked out: what the tests of `waypost commit`
// and `waypost merge` work in.
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { adr, command, files, scopeRepo } from "./scope-repo.mjs";

export const ZONE = "docs/adr/auth.md", STORY = "docs/epics/WP-1/stories/story-a.md", OTHER = "docs/epics/WP-2/stories/story-c.md";
export const story = (status = "in-progress") => `---\ntype: story\nstatus: ${status}\n---\n`;
export const START = { ".gitignore": ".waypost/\n", [ZONE]: adr(["src/auth"], ["WP-1"]), [STORY]: story(), [OTHER]: story(), "src/auth/a": "1\n", "src/auth/b": "1\n", "src/b": "1\n" };

// A checkout with a zone over src/auth that lets WP-1 in. `commit` runs Waypost,
// `plain` goes past it, `object` only writes one: (parents, files, message) -> id.
export function checkout(t, start = START) {
  const repo = scopeRepo(t), { dir, git } = repo;
  const base = repo.commit([], files(start), "base\n");
  git("config", "user.name", "T");
  git("config", "user.email", "t@example.com");
  git("reset", "-q", "--hard", base);
  mkdirSync(join(dir, ".waypost"));
  writeFileSync(join(dir, ".waypost", "projectstore.json"), JSON.stringify({ vault_path: "docs", layout: "engineering" }));
  const put = (path, content) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), content); };
  const commit = (args, env) => command(dir, ["commit", "--no-reconcile", ...args], env);
  const head = (what = "HEAD") => git("rev-parse", what);
  // A commit made past Waypost.
  const plain = (message, ...paths) => { git("add", "-A", "--", ...paths); git("commit", "-q", "--no-verify", "-m", message, "--", ...paths); return head(); };
  const hook = (name, script) => {
    const file = join(dir, ".git", "hooks", name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `#!/bin/sh\n${script}\n`);
    chmodSync(file, 0o755);
  };
  return { ...repo, object: repo.commit, base, put, commit, head, plain, hook };
}

export const storyLines = (message) => message.split("\n").filter((line) => line.startsWith("Waypost-Story:"));
