---
type: story
id: "story-every-command-refuses-id-without-a-session-so-an-empty-variable-never-acts-as-this-session-or-under-the-name-of-a-flag"
epic: "WP-15"
title: "Every command refuses --id without a session, so an empty variable never acts as this session or under the name of a flag"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-24
updated: 2026-12-24
external_refs: {}
tags: []
code_refs: ["bin/waypost.mjs", "bin/cli/core.mjs", "scripts/presence.mjs", "scripts/commit.mjs", "tests/presence.test.mjs"]
specs: []
started_at: "2026-12-24T13:57:33.350Z"
closed_at: "2026-12-24T14:38:08.663Z"
plan_updated_at: "2026-12-24T13:57:33.350Z"
---

# Every command refuses --id without a session, so an empty variable never acts as this session or under the name of a flag

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

`--id` is read in `bin/waypost.mjs` for every command, before any of them
checks its arguments. With `SID` empty:

- `waypost sessions --release --id $SID` drops the caller's own claim, and
  `--end --id $SID` ends the caller's own session. So does `--id=foo`, which
  nothing reads.
- `waypost sessions --release --id $SID --json` records a live session named
  `--json`, and so does `waypost lease --id $SID --json a.ts`, which refuses
  only afterwards.

Left out of the story "waypost lease refuses an option where --id expects a
session"; the owner asked for it on 2026-12-24.

## Decomposition

- [x] a failing test through the real CLI in `tests/presence.test.mjs`
- [x] one check in `bin/cli/core.mjs`, called by `bin/waypost.mjs` before
  anything is recorded
- [x] the check in `scripts/presence.mjs` and the `--id=` exception in
  `scripts/commit.mjs` go: the shared check replaces them
- [x] CHANGELOG, Fixed

## Implementation Plan

1. `tests/presence.test.mjs`: a session with a claim runs the refused forms;
   the claim and the only presence record stay.
2. `bin/cli/core.mjs`: the rule of the `waypost lease` check, on the words
   before a bare `--`.
3. `bin/waypost.mjs`: call it right after help, before the state migration,
   the pinned session id and the heartbeat.

`sessionIdFlag` stays as it is: it answers which session, not whether the
command line is sound. The hint says `--id <id>`, because for
`waypost team create` the value names a team.

## Acceptance Criteria

- [x] `--id` with no value, an empty one, an option after it, or written
  `--id=<value>` is refused by any command, names the form `--id <id>`, and
  leaves the caller's claim, session and leases as they were; exit 1, for
  `ask` and `inbox` 2, as their ADR says — evidence: tests/presence.test.mjs#"every command refuses `--id` without an id, before it records or releases anything"
- [x] the refused command records no session — evidence: tests/presence.test.mjs#"every command refuses `--id` without an id, before it records or releases anything"
- [x] after a bare `--`, and in a message, `--id` stays plain text — evidence: tests/presence.test.mjs#"every command refuses `--id` without an id, before it records or releases anything"
- [x] the full suite passes — evidence: `npm test` on ce53a7f with this change, 2026-12-24, macOS, in two halves: 2909 tests, 2899 pass, 0 fail, 10 skipped

## Final Summary

`refuseLostId` in `bin/cli/core.mjs`, called by `bin/waypost.mjs` before the
state migration, the pinned session id and the heartbeat; the check it
replaces in `scripts/presence.mjs` is gone. The new test failed before it.

A fresh-context review (`waypost-reviewer`) ran 43 commands in 5 refused
forms and found one gap, fixed after it: `--id="my session"` was let through
as if it were a message, and `waypost watch` had lost its guard against it.
Its nits taken: a blank id, exit 2 for `ask` and `inbox`. The fix itself was
not reviewed again; the cases it adds failed before it. 28 forms with a real
id or with `--id` as plain text were compared with ce53a7f before the review:
all the same, except the text of one refusal.

A message that is exactly `--id` is refused (`waypost commit -m --id`): the
word is read as the option. Not run on Windows.

Left out, older:

- `waypost team create <story> --id <team>`, the form in README, takes the
  team's name for the session id as well: it refuses the lead's own claimed
  story with `foreign-story-claim-requires-handoff` and records a live session
  named after the team. With `--` before `--id` it works.
- `waypost sessions` ignores an option it does not know:
  `waypost sessions --release --session foo` drops the caller's own claim.

Not detectable: `waypost lease --id $SID a.ts` with `SID` empty and unquoted
takes `a.ts` for the session.

## Technical Notes

<!-- Implementation hints, constraints, gotchas. -->

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-24*
