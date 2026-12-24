---
type: story
id: "story-waypost-lease-refuses-an-unknown-option-and-lease-json-exits-1-when-a-path-is-refused"
epic: "WP-15"
title: "waypost lease refuses an unknown option, and lease --json exits 1 when a path is refused"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-24
updated: 2026-12-24
external_refs: {}
tags: []
code_refs: ["scripts/presence.mjs", "tests/presence.test.mjs"]
specs: []
started_at: "2026-12-24T04:43:42.033Z"
closed_at: "2026-12-24T05:31:40.175Z"
plan_updated_at: "2026-12-24T04:43:42.033Z"
---

# waypost lease refuses an unknown option, and lease --json exits 1 when a path is refused

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Left out of the story "waypost lease reads flags in any position", found by
its review; the owner asked for both on 2026-12-24.

- `waypost lease <path> --json` over a live rival prints `ok: false` and
  exits 0, while the text form exits 1: a script that checks the exit code
  takes the path for leased.
- An option `lease` does not know is ignored and its value is read as a
  path: `waypost lease --harness codex` leases a file `codex`, and
  `waypost lease -f a.ts` leases a file `-f`. `waypost who` refuses unknown
  options.

## Decomposition

- [x] failing tests through the real CLI in `tests/presence.test.mjs`
- [x] the exit code of a refusal is set before the JSON return
- [x] an unknown option is refused before any lease is read or written
- [x] CHANGELOG, Fixed

## Implementation Plan

1. `tests/presence.test.mjs`, beside the tests of the previous story, with
   its `leaseCli` helper.
2. `scripts/presence.mjs` `main`: set `process.exitCode` right after
   `acquire`, before the two forms of output part.
3. The same `main`: a word before `--` that starts with `-` and is not
   `--json`, `--force`, `--id` or the value of `--id` is refused with exit 1,
   the test `who` applies (`bin/cli/who.mjs`). `waypost watch` runs through
   the same `main`, reads no paths and stays as it is.

## Acceptance Criteria

- [x] `waypost lease <path> --json` exits 1 when a path is refused, with the
  same JSON on stdout, and 0 when every path is leased — evidence: tests/presence.test.mjs#"`waypost lease --json` exits 1 when a path is refused, as the text form does"
- [x] `waypost lease` with an unknown option (`--harness codex`, `-f`,
  `--json=true`) exits 1, names the option and leases nothing; `release` and
  `list` refuse it too — evidence: tests/presence.test.mjs#"`waypost lease` refuses an option it does not know instead of leasing its value"
- [x] a path that starts with `-` is leased after a bare `--`, and as
  `./-name` where a shell drops the `--` — evidence: tests/presence.test.mjs#"`waypost lease` refuses an option it does not know instead of leasing its value"
- [x] the full suite passes — evidence: `npm test` on 7002213 with this change, 2026-12-24, macOS: 2903 tests, 2893 pass, 0 fail, 10 skipped

## Final Summary

Both faults were in `main` of `scripts/presence.mjs`: the exit code of a
refusal was set only after the JSON return, and a word starting with `-` was
dropped or taken for a path instead of being checked. The two new tests go
through the real CLI and failed before the fix.

A fresh-context review (`waypost-reviewer`) compared 68 argument forms with
7002213 and found no blocker. Its note on PowerShell, which drops a bare
`--`, changed the advice in the refusal to `./-name`; that change was made
after the review. Not run on Windows.

Left out, older, found by the same review: with an empty variable,
`waypost lease --id $SID --json a.ts` takes `--json` for the session id and
leases `a.ts` to a session of that name (`waypost ask` refuses an id that
starts with `-`).

## Technical Notes

-

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-24*
