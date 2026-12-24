---
type: story
id: "story-waypost-lease-refuses-an-option-where-id-expects-a-session-so-an-empty-variable-never-leases-under-the-name-of-a-flag"
epic: "WP-15"
title: "waypost lease refuses an option where --id expects a session, so an empty variable never leases under the name of a flag"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-24
updated: 2026-12-24
external_refs: {}
tags: []
code_refs: ["scripts/presence.mjs", "tests/presence.test.mjs"]
specs: []
started_at: "2026-12-24T09:24:16.783Z"
closed_at: "2026-12-24T10:26:53.639Z"
plan_updated_at: "2026-12-24T09:24:16.783Z"
---

# waypost lease refuses an option where --id expects a session, so an empty variable never leases under the name of a flag

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

With an empty variable the shell turns `waypost lease --id $SID --json a.ts`
into `waypost lease --id --json a.ts`. `--json` was taken for the session id:
the command exited 0 and leased `a.ts` to a session named `--json`, so the
caller's own commit was then refused by that lease. `--id --force` also
forced the lease. Left out of the story "waypost lease refuses an unknown
option", found by its review; the owner asked for it on 2026-12-24.

## Decomposition

- [x] a failing test through the real CLI in `tests/presence.test.mjs`
- [x] the `--id` check in `scripts/presence.mjs` also refuses a value that
  starts with `-`
- [x] CHANGELOG, Fixed

## Implementation Plan

1. `tests/presence.test.mjs`: more cases in the loop that already covers
   `--id ""`, `--id` and `--id=foo`.
2. `scripts/presence.mjs` `main`: one more condition in the existing check,
   the rule `waypost ask` applies.

The shared `sessionIdFlag` stays as it is: its answer to a missing value is
the caller's own session, so refusing a flag there would make
`waypost sessions --release --id $SID --json` release the caller's own claim.

## Acceptance Criteria

- [x] `waypost lease --id --json a.ts` and `--id --force a.ts` exit 1, name
  the form `--id <session>` and lease nothing; `release` and `list` too — evidence: tests/presence.test.mjs#"the value of `--id` is a session, not a path, for `waypost lease` and `waypost lease release`"
- [x] the full suite passes — evidence: `npm test` on 4449989 with this change, 2026-12-24, macOS: 2908 tests, 2898 pass, 0 fail, 10 skipped; the run before it had one failure, `buildMachineProfile: a fake tool that reports a moved cache is asked`, at the 3 s limit of `ASK_TIMEOUT_MS`, which passes on its own

## Final Summary

One more condition in the `--id` check of `scripts/presence.mjs`, the rule
`waypost ask` applies; the new cases failed before it. A fresh-context review
(`waypost-reviewer`) compared 27 forms with a real id against 4449989 and
found no regression. A session id that starts with `-` is refused now. Not run
on Windows.

Left out, older, found by the same review; both come from `--id` being read
in `bin/waypost.mjs` before any command checks it:

- the refused `waypost lease --id --json a.ts` still records a live session
  `--json` for 150 s, because the heartbeat runs first.
- `waypost sessions --release --id $SID` with `SID` empty releases the
  caller's own claim.

Not detectable: `waypost lease --id $SID a.ts b.ts` with `SID` empty takes
`a.ts` for the session. Quoted, `--id "$SID"` is refused.

## Technical Notes

-

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-24*
