---
type: story
id: "story-waypost-capacity-team-brief-and-status-say-so-when-the-slot-table-cannot-be-read-instead-of-reading-it-as-free"
epic: "WP-18"
title: "waypost capacity, team, brief and status say so when the slot table cannot be read instead of reading it as free"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-25
updated: 2026-12-25
external_refs: {}
tags: []
code_refs: ["bin/cli/capacity.mjs", "scripts/heavy-jobs.mjs", "scripts/brief.mjs", "bin/cli/status.mjs", "tests/slots.test.mjs", "tests/heavy-job-visibility.test.mjs", "docs/cli-reference.md"]
specs: []
started_at: "2026-12-25T01:48:27.819Z"
closed_at: "2026-12-25T06:09:12.008Z"
plan_updated_at: "2026-12-25T01:48:27.819Z"
---

# waypost capacity, team, brief and status say so when the slot table cannot be read instead of reading it as free

| Field | Value |
|---|---|
| **Epic** | [WP-18](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

`waypost capacity` answered "can start 1 heavy job" beside a live heavy job when
the machine was out of file descriptors. `readHolders` throws `ENFILE`/`EMFILE`
on purpose (abbd908), so that a table that could not be read is not a free one;
`bin/cli/capacity.mjs` caught it and went on with no holders, and did the same
for the `waypost team` peers. `run --heavy` refuses in that state, but agents
decide from `capacity`, before they reach the claim.

`liveHeavyJobs` (`scripts/heavy-jobs.mjs`) turned the same failure into "none":
a `team` peer could start beside a heavy job nobody could read, and `brief` and
`status`, which say nothing when no heavy job is live, said nothing.

Found by a reviewer of the macOS boot identity work (WP-18).

## Decomposition

- [x] `capacity`: 0 and the reason, in text and `--json`, when the holders or
      the peers cannot be read
- [x] `liveHeavyJobs` throws instead of answering "none"; its readers decide
- [x] tests with an injected `ENFILE`; CLI reference; CHANGELOG

## Implementation Plan

1. `scripts/heavy-jobs.mjs`: `unreadReason(e, table)`, the words for a table
   that could not be read; `liveHeavyJobs` throws `heavy-jobs-unread` with them.
2. `bin/cli/capacity.mjs`: a table that cannot be read is `null`, not empty;
   `can_start` is then 0 and `reason` says why. The `^can start` line stays.
3. The readers of `liveHeavyJobs`:
   - `team` (`assertNoHeavyJob`, `registerPeer`): a gate, so it fails closed.
     `WAYPOST_BESIDE_HEAVY=1` does not cover it: that go-ahead names the job.
   - `brief`, `status`: silence there means "no heavy job", so one line, and
     `heavy_jobs_error` in `brief --json`.
   - `bin/cli/auto-clean.mjs` calls `readHolders` itself and lets it throw, so
     nothing is removed: right as it is.
4. `tests/slots.test.mjs`, `tests/heavy-job-visibility.test.mjs`.

## Acceptance Criteria

- [x] with `ENFILE` on the slot directory, on a holder's record or on the peer
      directory, `waypost capacity` prints `can start 0` with the reason and
      `--json` carries `can_start: 0` and the same `reason` — evidence:
      tests/slots.test.mjs "capacity: ENFILE reading …" (three cases, all
      fail on a67126d)
- [x] a home with no slot directory at all still reads as free — evidence:
      tests/slots.test.mjs "capacity: a home with no slot directory at all
      reads as free" (a regression guard: it passed before too)
- [x] in that state no `team` peer starts, and `brief` and `status` say the
      table could not be read — evidence: tests/heavy-job-visibility.test.mjs
      "team: without a readable slot table …", "status and brief say …",
      "status: out of descriptors for good …" (a process held at 256
      descriptors, fails on 672b095)
- [x] focused tests and the full `npm test` pass — evidence: `npm test` on
      the final code: 2940 tests, 2930 pass, 0 fail, 10 skipped

## Final Summary

`waypost capacity` says `can start 0` with the reason when the slot table or
the peer table could not be read, in text and `--json`; what was not read is
`null` there, not 0 or an empty list. `liveHeavyJobs` throws
`heavy-jobs-unread`: `team` peers do not start, `brief` and `status` say it.

A fresh-context waypost-reviewer pass on 672b095 found one gap: out of
descriptors for good, `status` lost its line, because the next import failed
under the same `catch`. Fixed with a test that really runs out of them; its
wording findings are applied too.

Tests: three focused files, then `npm test` (above). An earlier full run had
three `size --global` timeouts under load; that command takes the same 13 s
on a67126d, against a 15 s limit in the tests.

Left as is: `readHolders` still skips `EACCES`, so over a slot directory
without read permission `capacity` says "can start" while `run --heavy` exits
1. A system-wide `ENFILE` and Windows were not tried live. The managed
operation a refused peer start left open was fixed apart (487d6a9, WP-20).

## Technical Notes

<!-- Implementation hints, constraints, gotchas. -->

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-25*
