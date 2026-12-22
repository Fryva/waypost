// What to say when no vault is bound. A linked worktree takes its binding from
// the main one, which only git can name; when git refuses the directory over
// its owner (a repository on a network share, seen from Windows), "bind" is
// the wrong advice and git's reason has to be shown instead.
import { spawnSync } from "node:child_process";
import { projectRoot } from "./lib.mjs";

export function noVault(advice = "no bound vault — run `waypost bind <vault-path>` first") {
  const r = spawnSync("git", ["rev-parse", "--git-dir"], { cwd: projectRoot(), encoding: "utf8", timeout: 5000 });
  // The command is the one part of the refusal git neither rewords between
  // versions nor translates.
  const fix = /git config --global --add safe\.directory .+/.exec(r.stderr || "");
  if (!fix) return advice;
  return "no bound vault here, and git refuses this directory (dubious ownership), so a binding in the main worktree cannot be found\n"
    + `  if you trust this repository: ${fix[0].trim()}\n`
    + "  then check `waypost status`; `waypost bind` only if it still shows no vault";
}
