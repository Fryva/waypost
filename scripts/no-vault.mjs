// What to say when no vault is bound. A linked worktree takes its binding from
// the main one, which only git can name; when git refuses the directory over
// its owner (a repository on a network share, seen from Windows), "bind" is
// the wrong advice and git's reason has to be shown instead.
import { spawnSync } from "node:child_process";
import { projectRoot } from "./lib.mjs";
import { standing } from "./projects.mjs";

export function noVault(advice = "no bound vault — run `waypost bind <vault-path>` first") {
  const r = spawnSync("git", ["rev-parse", "--git-dir"], { cwd: projectRoot(), encoding: "utf8", timeout: 5000 });
  // The command is the one part of the refusal git neither rewords between
  // versions nor translates.
  const fix = /git config --global --add safe\.directory .+/.exec(r.stderr || "");
  if (!fix) return advice && withOwnersAnswer(advice);
  return "no bound vault here, and git refuses this directory (dubious ownership), so a binding in the main worktree cannot be found\n"
    + `  if you trust this repository: ${fix[0].trim()}\n`
    + "  then check `waypost status`; `waypost bind` only if it still shows no vault";
}

// The advice above is a command that connects the project, and an agent follows
// it. Connecting is the owner's decision (ADR "Existing projects are offered
// Waypost after install"), so say how it stands and which command records it;
// after a no, instead of the advice.
function withOwnersAnswer(advice) {
  const at = standing();
  if (!at) return advice;
  if (at.state === "declined") return "the owner declined Waypost for this project: carry on without it, connect it only if they ask";
  const no = "\n  their no: waypost setup --projects none .";
  if (at.state === "carries") return `${advice}\n  its own files use Waypost, only this checkout is not bound: an agent asks the owner, then \`waypost bind ${at.vault}\` in ${at.root}${no}`;
  return advice + "\n  this project does not use Waypost: an agent offers it to the owner and connects it only after their yes:"
    + ` waypost setup --projects . --yes --reason "<who agreed, when>"${no}`;
}
