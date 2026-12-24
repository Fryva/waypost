---
type: story
id: "story-waypost-team-create-id-names-the-team-not-the-session-that-runs-it"
epic: "WP-15"
title: "waypost team create --id names the team, not the session that runs it"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-24
updated: 2026-12-24
external_refs: {}
tags: []
code_refs: ["bin/waypost.mjs", "bin/cli/core.mjs", "scripts/team-cli.mjs", "tests/team-cli.test.mjs"]
specs: []
started_at: "2026-12-24T16:33:17.235Z"
closed_at: "2026-12-24T17:44:26.160Z"
plan_updated_at: "2026-12-24T16:33:17.235Z"
---

# waypost team create --id names the team, not the session that runs it

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

`waypost team create <story.md> --id <team>`, the form in README, names the
team. Every other command reads `--id` as the session, and `team create` did
so too, in `bin/waypost.mjs` and in `scripts/team-cli.mjs`:

- the lead's own claim on the story read as another session's, so the command
  refused with `foreign-story-claim-requires-handoff`;
- a live session named after the team was recorded;
- a team named like the session that holds the claim passed that refusal.

With a bare `--` before `--id` it worked, which is how the tests wrote it.
Found while fixing the story "Every command refuses --id without a session";
the owner asked for it on 2026-12-24.

## Decomposition

- [x] a failing test through the real CLI in `tests/team-cli.test.mjs`
- [x] the entry reads no session from `--id` of `team create`
- [x] nor does `scripts/team-cli.mjs` when it looks for a foreign claim
- [x] CHANGELOG, Fixed

## Implementation Plan

1. `bin/cli/core.mjs`: `sessionArgs`, the words `--id` may name a session in:
   none for `team create`, all of them for anything else.
2. `bin/waypost.mjs`: pin the session id from those words.
3. `scripts/team-cli.mjs`: the two claim checks of `create` take the pinned
   id. `join` keeps `--id` as the session: it names no team there.

## Acceptance Criteria

- [x] `waypost team create <story> --id <team>` creates the team on a story the
  caller has claimed, and records no session named after the team — evidence: tests/team-cli.test.mjs#"`team create --id` names the team: the caller keeps its own session and claim"
- [x] a story claimed by another session is still refused, whatever the team
  is called — evidence: tests/team-cli.test.mjs#"`team create --id` names the team: the caller keeps its own session and claim"
- [x] the full suite passes — evidence: `npm test` on aad8d94 with this change, 2026-12-24, macOS, in two halves: 2922 tests, 2912 pass, 0 fail, 10 skipped

## Final Summary

`sessionArgs` in `bin/cli/core.mjs` leaves `--id` of `team create` out of the
session id, and the two claim checks of `create` in `scripts/team-cli.mjs`
take the pinned id. The new test failed before it, first on the refusal that
a team named after the holder passed.

A fresh-context review (`waypost-reviewer`) found nothing wrong in the code:
the session id of every other command is the one it was, over 918750 generated
command lines. Taken from it, in the test only: the caller's environment is
cleaned of `WAYPOST_NO_BEAT`, and `team join --id` is held to the session,
which fails when the exception covers every `team` command.

Left out: `waypost help` shows `team create <task>` without `--id <team>`.
Not run on Windows.

## Technical Notes

<!-- Implementation hints, constraints, gotchas. -->

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-24*
