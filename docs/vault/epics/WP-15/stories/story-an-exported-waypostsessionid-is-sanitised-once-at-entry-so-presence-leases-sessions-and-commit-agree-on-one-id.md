---
type: story
id: "story-an-exported-waypostsessionid-is-sanitised-once-at-entry-so-presence-leases-sessions-and-commit-agree-on-one-id"
epic: "WP-15"
title: "An exported WAYPOST_SESSION_ID is sanitised once at entry, so presence, leases, sessions and commit agree on one id"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-22
external_refs: {}
tags: []
code_refs: ["bin/waypost.mjs", "scripts/lib-session-identity.mjs", "tests/presence.test.mjs", "scripts/lib.mjs", "scripts/presence-places.mjs", "tests/lib-session-identity.test.mjs", "tests/who.test.mjs"]
specs: []
started_at: "2026-12-22T20:57:11.625Z"
closed_at: "2026-12-22T23:47:49.965Z"
plan_updated_at: "2026-12-22T20:57:11.625Z"
---

# An exported WAYPOST_SESSION_ID is sanitised once at entry, so presence, leases, sessions and commit agree on one id

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

`bin/waypost.mjs` uses an exported `WAYPOST_SESSION_ID` as it is, while
`sessions` and `commit` sanitise it: with `dev:1`, presence and leases say
`dev:1` and the commit runs as `dev_1`, so the session's own lease refuses its
own commit. An inbox would be split the same way.

## Decomposition

- [x] sanitise the exported id where it is pinned
- [x] test with `dev:1` and a path-like id

## Implementation Plan

1. `bin/waypost.mjs`: pin `idFromFlag || sessionId(process.argv)`; `sessionId()`
   already sanitises the exported id and falls through when nothing is left.
2. The worktree tag is appended after the 64-character cut, and the scripts cut
   again: a long id lost its tag there and split the same way. Cut the id so
   that id and tag fit in 64.
3. `scripts/lib-session-identity.mjs`: `WAYPOST_SESSION_ID` leaves the
   terminal fallback list. It was reached only when it had sanitised to nothing,
   and then came back as the "derived" id.
4. Where the rewriting loses what tells two ids apart (a cut, or letters outside
   ASCII), a 6-digit hash of the original ends the id: added after the review.
5. `tests/presence.test.mjs`: `dev:1`, and a long id in a linked worktree, through
   the CLI; `tests/lib-session-identity.test.mjs`: a path-like id, dots only,
   pairs that must stay two sessions.

## Acceptance Criteria

- [x] with `WAYPOST_SESSION_ID=dev:1`, the presence record, a lease, `waypost sessions` and the commit trailer all say `dev_1`, and the session commits a file it leased itself — evidence: tests/presence.test.mjs#"an exported id the scripts would rewrite is one session: presence, lease, sessions and trailer agree, in a linked worktree too"
- [x] an id that sanitises to nothing falls back to the derived one — evidence: tests/lib-session-identity.test.mjs#"the pinned id survives a second sanitising unchanged, and one that sanitises to nothing is derived"

## Final Summary

`bin/waypost.mjs` pins `pinnedSessionId()`: the id already sanitised, cut so
that the worktree tag fits, and unchanged when a script sanitises it again.
`WAYPOST_SESSION_ID` left the list of fallbacks, where an id that sanitised to
nothing came back. The one-shot mark reads host and harness as the id spells
them.

A fresh-context review found that this alone made two sessions one, where HEAD
refused the second: `Иван` and `Пётр` were both `_`, and two long ids differing
at the end were cut to the same one. Such ids now end in a hash of the original.
Ids of `[A-Za-z0-9_.-]` up to 64 characters (55 in a linked worktree) do not
change; others change once, and a lease taken under the old spelling is a
stranger's until it goes quiet. `dev:1` and `dev/1` are still both `dev_1`.

Tests: the full suite in a clean worktree on 0d85f0d, together with the peer id
and ask/inbox stories, 2836 passed, 0 failed, 10 skipped; the eight affected
files on this change and the peer id alone, 136 passed. Not run on Windows.

Seen, not changed: lease file names keep 40 characters of the id, so with a
longer id `lease --force` in a linked worktree can overwrite the main
checkout's lease; `waypost team create <story> --id <team>` takes the team's id
as the session's too.

## Technical Notes

`sessionId()` already sanitises; `main()` calls it only when the variable is unset. The id itself changes for such sessions once.

## Dependencies

- Blocks stage 2 of the ADR [Find and ask](../../../adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md)

## Attachments

-

---

*Last updated: 2026-12-22*
