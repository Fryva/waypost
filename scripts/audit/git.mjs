// waypost audit closure — git.mjs
// The one module that starts another program, always git and always with an
// environment of its own: constants, and the few variables below by name (scope
// ADR, §3), so nothing the caller exported can point git at another repository,
// index or configuration.
import { spawnSync } from "node:child_process";
import { escapeText } from "./text.mjs";

const PASSED = [
  "PATH", "HOME", "XDG_CONFIG_HOME", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "SystemRoot",
  "TMPDIR", "TEMP", "TMP", "GIT_CONFIG_NOSYSTEM", "GIT_CONFIG_GLOBAL",
];
const MAX_OUTPUT = 1024 * 1024 * 1024;
// Git for Windows takes this name too, and refuses "NUL" and os.devNull.
const NOWHERE = "/dev/null";

function start(cwd, args, { input, env }) {
  const passed = PASSED.filter((name) => process.env[name] !== undefined).map((name) => [name, process.env[name]]);
  const result = spawnSync("git", args, {
    cwd, input, maxBuffer: MAX_OUTPUT, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
    env: { ...Object.fromEntries(passed), LC_ALL: "C", ...env },
  });
  // A git that fails before it has read its input breaks the pipe, which is an error
  // here too; it did run, and its status and its words say why it failed.
  if (result.error && !result.status) throw new Error(`git did not run: ${escapeText(result.error.message)}`);
  return result;
}

function output(result, args) {
  if (result.status === 0) return result.stdout;
  const [said] = result.stderr.toString("utf8").split("\n");
  throw new Error(`git ${args.find((arg) => /^[a-z]+(?:-[a-z]+)*$/.test(arg))} failed: ${escapeText(said)}`);
}

// Git without any repository or configuration, in a directory whose parent git
// will not search either.
export function plainGit(cwd, parent, args) {
  const env = { GIT_CEILING_DIRECTORIES: parent, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: NOWHERE };
  return output(start(cwd, args, { env }), args);
}

// The repository that holds `dir`, as a function (args, { input, no }) -> stdout.
// It runs from the top level, so no pathspec is read against a subdirectory. A
// status equal to `no` is an answer and gives null; any other failure throws.
// Parents are read from the commits alone: no replacement, no graft, no
// commit-graph file.
export function openRepository(dir) {
  const env = { GIT_NO_REPLACE_OBJECTS: "1", GIT_GRAFT_FILE: NOWHERE, GIT_NO_LAZY_FETCH: "1" };
  const find = ["rev-parse", "--show-toplevel"];
  const top = output(start(dir, find, { env }), find).toString("utf8").replace(/\r?\n$/, "");
  return (args, { input, no = null } = {}) => {
    const result = start(top, ["-c", "core.precomposeunicode=false", "-c", "core.commitGraph=false", "-c", "advice.graftFileDeprecated=false", ...args], { input, env });
    return no !== null && result.status === no ? null : output(result, args);
  };
}
