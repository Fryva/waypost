---
type: story
id: "story-a-native-team-peer-gets-a-session-id-of-its-own-instead-of-the-lead-id-its-environment-derives"
epic: "WP-20"
title: "A native team peer gets a session id of its own instead of the lead id its environment derives"
status: planned
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-21
external_refs: {}
tags: []
code_refs: ["scripts/team-transport.mjs", "tests/team-transport.test.mjs"]
specs: []
started_at: null
closed_at: null
plan_updated_at: null
---

# A native team peer gets a session id of its own instead of the lead id its environment derives

| Field | Value |
|---|---|
| **Epic** | [WP-20](../epic.md) |
| **Status** | planned |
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

- [ ] `processPeer` and `startManagedOpenCodeServer` set `WAYPOST_SESSION_ID=<harness>-peer-<8 random [0-9a-z]>` and `WAYPOST_HARNESS=<harness>`, and drop `WAYPOST_PROC`
- [ ] tests for both

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

## Acceptance Criteria

- [ ] a peer started from a lead known only by `CLAUDE_CODE_SESSION_ID` and `CLAUDECODE`, with an empty process table, has its own id
- [ ] the same from a lead with `WAYPOST_SESSION_ID` and `WAYPOST_PROC` set
- [ ] the managed OpenCode server likewise

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

Moved out of revision 10 of the ADR. `scripts/team-transport.mjs` has uncommitted edits of another session as of 2026-12-22: coordinate first.

## Dependencies

- Blocks stage 2 of the ADR [Find and ask](../../../adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md)

## Attachments

-

---

*Last updated: 2026-12-21*
