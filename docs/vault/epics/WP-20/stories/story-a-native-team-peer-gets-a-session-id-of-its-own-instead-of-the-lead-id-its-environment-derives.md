---
type: story
id: "story-a-native-team-peer-gets-a-session-id-of-its-own-instead-of-the-lead-id-its-environment-derives"
epic: "WP-20"
title: "A native team peer gets a session id of its own instead of the lead id its environment derives"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-22
external_refs: {}
tags: []
code_refs: ["scripts/team-transport.mjs", "tests/team-transport.test.mjs"]
specs: []
started_at: "2026-12-22T23:28:09.679Z"
closed_at: "2026-12-22T23:47:51.452Z"
plan_updated_at: "2026-12-22T23:28:09.679Z"
---

# A native team peer gets a session id of its own instead of the lead id its environment derives

| Field | Value |
|---|---|
| **Epic** | [WP-20](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

A native team peer without a tool surface, and the managed OpenCode server,
get the lead's environment. Dropping `WAYPOST_*` is not enough: `sessionId()`
derives the lead's id again from `CLAUDE_CODE_SESSION_ID`, `CODEX_SESSION_ID`
and the like, and `CLAUDECODE` wins harness detection. A `waypost` the peer
runs therefore beats as the lead, and would read the lead's inbox.

## Decomposition

- [x] `processPeer` and `startManagedOpenCodeServer` set `WAYPOST_SESSION_ID=<harness>-peer-<8 random hex digits>` and `WAYPOST_HARNESS=<harness>`, and drop `WAYPOST_PROC`
- [x] tests for both

## Implementation Plan

1. `scripts/team-transport.mjs`: one helper returns `WAYPOST_HARNESS`, a random
   `WAYPOST_SESSION_ID` and an undefined `WAYPOST_PROC` (Node leaves undefined
   values out of a child's environment); `processPeer` without a tool surface
   and `startManagedOpenCodeServer` spread it last. The tool surface already
   starts from an empty environment and is not touched.
2. `tests/team-transport.test.mjs`: capture the environment each factory gives
   its child and run a real `waypost sessions --json` under it.
3. The file carries another session's uncommitted edits: only these lines are
   committed.

## Acceptance Criteria

- [x] a peer started from a lead known only by `CLAUDE_CODE_SESSION_ID` and `CLAUDECODE`, with an empty process table, has its own id — evidence: tests/team-transport.test.mjs#"a waypost run by a native peer or by the managed OpenCode server is a session of its own, not the lead"; the empty process table by the reviewer, by hand, with a PATH without `ps`
- [x] the same from a lead with `WAYPOST_SESSION_ID` and `WAYPOST_PROC` set — evidence: tests/team-transport.test.mjs#"a waypost run by a native peer or by the managed OpenCode server is a session of its own, not the lead"
- [x] the managed OpenCode server likewise — evidence: tests/team-transport.test.mjs#"a waypost run by a native peer or by the managed OpenCode server is a session of its own, not the lead"

## Final Summary

A native peer without a tool surface and the managed OpenCode server start with
`WAYPOST_HARNESS`, a random `WAYPOST_SESSION_ID` (`<harness>-peer-<8 hex>`) and
no `WAYPOST_PROC`, so a `waypost` they run neither beats as the lead nor reads
its inbox.

Tests: the full suite in a clean worktree on 0d85f0d, together with the session
id and ask/inbox stories, 2836 passed, 0 failed, 10 skipped; `team-transport`
alone, 42 passed. A fresh-context review followed; it asked for the
`WAYPOST_PROC` assertion, added. The spawns are mocked, the `waypost` under them
is real: no live Codex, Claude Code or OpenCode peer was started.

Left open: a peer still inherits `WAYPOST_PROJECT_DIR` and `WAYPOST_NO_BEAT`. One
started through the team MCP server therefore leaves no presence record, and
`waypost ask` cannot address it.

## Technical Notes

Moved out of revision 10 of the ADR. `scripts/team-transport.mjs` has uncommitted edits of another session as of 2026-12-22: coordinate first.

## Dependencies

- Blocks stage 2 of the ADR [Find and ask](../../../adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md)

## Attachments

-

---

*Last updated: 2026-12-22*
