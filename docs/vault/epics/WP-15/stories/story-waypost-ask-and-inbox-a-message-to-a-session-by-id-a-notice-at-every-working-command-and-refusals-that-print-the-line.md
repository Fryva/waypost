---
type: story
id: "story-waypost-ask-and-inbox-a-message-to-a-session-by-id-a-notice-at-every-working-command-and-refusals-that-print-the-line"
epic: "WP-15"
title: "waypost ask and inbox: a message to a session by id, a notice at every working command, and refusals that print the line"
status: in-progress
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-22
external_refs: {}
tags: []
code_refs: ["bin/cli/inbox.mjs", "scripts/peer-inbox.mjs", "scripts/presence-places.mjs", "bin/waypost.mjs", "scripts/commit.mjs", "scripts/presence.mjs", "scripts/sessions.mjs", "tests/inbox.test.mjs", "scripts/brief.mjs", "bin/cli/help.mjs", "docs/cli-reference.md", "skills/waypost-commit/SKILL.md", "tests/who.test.mjs"]
specs: []
blocked_by: ["WP-15/story-waypost-who-names-who-holds-a-path-and-in-which-tree-and-refusals-point-to-it", "WP-15/story-an-exported-waypostsessionid-is-sanitised-once-at-entry-so-presence-leases-sessions-and-commit-agree-on-one-id", "WP-20/story-a-native-team-peer-gets-a-session-id-of-its-own-instead-of-the-lead-id-its-environment-derives"]
started_at: "2026-12-22T23:28:11.265Z"
closed_at: null
plan_updated_at: "2026-12-22T23:28:11.265Z"
---

# waypost ask and inbox: a message to a session by id, a notice at every working command, and refusals that print the line

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | in-progress |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Stage 2 of the ADR [Find and ask](../../../adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md), §3 and the `ask` lines of §4: a
session that cannot commit leaves the holder a message, the holder sees a
notice at its next working command, and answers.

## Decomposition

- [ ] the message store, its limits and cleanup
- [ ] `waypost ask` and `waypost inbox` with their own grammar
- [ ] the notice at the exit of working commands
- [ ] the `ask` lines in refusals
- [ ] `npm pack` check on Windows and the live run

## Implementation Plan

1. `scripts/peer-inbox.mjs`: the store (box, limits, write, acknowledge,
   first-seen order, cleanup, prune) and the notice. In `scripts/`, because
   `sessions --prune` needs it as well as the CLI.
2. `bin/cli/inbox.mjs`: `ask` and `inbox` with a parser of their own.
3. `bin/waypost.mjs`: the notice as an `exit` handler, so a refusal that calls
   `process.exit` prints it too; `WAYPOST_NO_NOTICE` is read and dropped first.
   Waypost's own nested runs (`team-host`, `team-mcp`, `handoff-*`,
   `setup --projects`) pass it.
4. `scripts/presence-places.mjs`: `askLines()` beside `whoLines()`; used by
   `lease`, `commit` (lease, claim, merge) and named by `brief`.
5. `tests/inbox.test.mjs` follows the ADR's list; then Windows, the live run
   and the notice's cost.

## Acceptance Criteria

- [ ] the tests listed in the ADR under "Stage 2" pass
- [ ] an `ask` line pasted in `powershell.exe` 5.1 and `pwsh` 7 from an `npm pack` build reaches its recipient intact; recorded here
- [ ] the live run of the ADR in Claude Code, Codex and OpenCode is recorded here
- [ ] the notice's cost at exit with 0 and 200 messages, here and on a mount, is recorded; a p95 over 50 ms on a mount went to the owner

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

The team MCP server has a tool `waypost_inbox` for another inbox; the notice says "in the shell".

## Dependencies

- ADR [Find and ask](../../../adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md)

## Attachments

-

---

*Last updated: 2026-12-22*
