---
type: story
id: "story-an-exported-waypostsessionid-is-sanitised-once-at-entry-so-presence-leases-sessions-and-commit-agree-on-one-id"
epic: "WP-15"
title: "An exported WAYPOST_SESSION_ID is sanitised once at entry, so presence, leases, sessions and commit agree on one id"
status: planned
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-21
external_refs: {}
tags: []
code_refs: ["bin/waypost.mjs", "scripts/lib-session-identity.mjs", "tests/presence.test.mjs"]
specs: []
started_at: null
closed_at: null
plan_updated_at: null
---

# An exported WAYPOST_SESSION_ID is sanitised once at entry, so presence, leases, sessions and commit agree on one id

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | planned |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

`bin/waypost.mjs` uses an exported `WAYPOST_SESSION_ID` as it is, while
`sessions` and `commit` sanitise it: with `dev:1`, presence and leases say
`dev:1` and the commit runs as `dev_1`, so the session's own lease refuses its
own commit. An inbox would be split the same way.

## Decomposition

- [ ] sanitise the exported id where it is pinned
- [ ] test with `dev:1` and a path-like id

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

## Acceptance Criteria

- [ ] with `WAYPOST_SESSION_ID=dev:1`, the presence record, a lease, `waypost sessions` and the commit trailer all say `dev_1`, and the session commits a file it leased itself
- [ ] an id that sanitises to nothing falls back to the derived one

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

`sessionId()` already sanitises; `main()` calls it only when the variable is unset. The id itself changes for such sessions once.

## Dependencies

- Blocks stage 2 of the ADR [Find and ask](../../../adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md)

## Attachments

-

---

*Last updated: 2026-12-21*
