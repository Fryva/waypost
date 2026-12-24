// waypost — the environment a test hands to the CLI and scripts it spawns.
//
// process.env without WAYPOST_* and CLAUDE_PROJECT_DIR: a child gets the WAYPOST_* its call sets and
// none it would inherit. The suite itself may run under some —
// `WAYPOST_NO_BEAT=1 waypost run --heavy -- node --test …` turned off every
// heartbeat the presence tests count on, and an exported WAYPOST_PROC stands in
// for the harness process a call is meant to derive.
export const ambientEnv = () => ({
  // CLAUDE_PROJECT_DIR too: projectRoot() prefers it, so a child inheriting a
  // Claude session's value would work in — and beat into — that checkout.
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("WAYPOST_") && k !== "CLAUDE_PROJECT_DIR")),
  WAYPOST_NO_STATE_MIGRATION: "1",
  // Otherwise the output of `waypost` and `brief` depends on which projects the
  // developer's own harnesses know.
  WAYPOST_NO_OFFER: "1",
  // Otherwise a child writes its fixture into the record of the developer's own
  // live session (scripts/session-project.mjs).
  WAYPOST_NO_SESSION_PROJECT: "1",
});

// Importing this module is enough for children spawned from `process.env` too:
// none of them moves a developer's real machine state (bin/waypost
// migrateStateIfNeeded). A test of the move itself sets it back to "".
process.env.WAYPOST_NO_STATE_MIGRATION = "1";
process.env.WAYPOST_NO_OFFER = "1";
process.env.WAYPOST_NO_SESSION_PROJECT = "1";

// ambientEnv() minus every CLAUDE_* variable, for tests of what Claude Code
// would do: a Claude desktop child inherits CLAUDE_CODE_* and CLAUDE_CONFIG_DIR,
// and a test must set the ones it means.
export const withoutClaudeEnv = () => Object.fromEntries(
  Object.entries(ambientEnv()).filter(([k]) => !k.startsWith("CLAUDE_") && k !== "CLAUDECODE"));
