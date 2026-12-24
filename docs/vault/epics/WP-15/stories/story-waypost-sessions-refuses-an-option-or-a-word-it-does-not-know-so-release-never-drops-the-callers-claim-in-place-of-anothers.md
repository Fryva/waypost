---
type: story
id: "story-waypost-sessions-refuses-an-option-or-a-word-it-does-not-know-so-release-never-drops-the-callers-claim-in-place-of-anothers"
epic: "WP-15"
title: "waypost sessions refuses an option or a word it does not know, so --release never drops the caller's claim in place of another's"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-24
updated: 2026-12-24
external_refs: {}
tags: []
code_refs: ["scripts/sessions.mjs", "tests/presence.test.mjs"]
specs: []
started_at: "2026-12-24T18:32:07.034Z"
closed_at: "2026-12-24T19:40:01.224Z"
plan_updated_at: "2026-12-24T18:32:07.034Z"
---

# waypost sessions refuses an option or a word it does not know, so --release never drops the caller's claim in place of another's

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

`waypost sessions` acts on the options it knows and skips the rest in
silence. `waypost sessions --release --session foo` exits 0, prints
`released` and drops the caller's own claim, not the claim of `foo`;
`--end --session foo` ends the caller's own session. A word is skipped the
same way, `--release WP-1/story-b`, and so is `--prune --older-than=6h`,
which prunes at the default 24 h. `--release --claim WP-1/story-b` claims
first and releases after, so it leaves the caller with no claim at all.

Found by the review of the story "Every command refuses --id without a
session"; the owner asked for it on 2026-12-24.

## Decomposition

- [x] a failing test through the real CLI in `tests/presence.test.mjs`
- [x] one check in `scripts/sessions.mjs`, before anything is written
- [x] CHANGELOG, Fixed

## Implementation Plan

1. `tests/presence.test.mjs`: a session with a claim runs the refused forms
   and keeps the claim and its record.
2. `scripts/sessions.mjs` `main`: every word is a known option or the value
   of one; otherwise exit 1 with the usage.

`--claim` together with `--release` or `--end` is refused as well: the usage
the refusal prints would otherwise lead straight to it.

## Acceptance Criteria

- [x] an unknown option, `--option=value` or a stray word exits 1, is named,
  and leaves the caller's claim and session as they were; also where the
  value of an option belongs — evidence: tests/presence.test.mjs#"`waypost sessions` refuses what it does not know instead of acting on the caller's own session"
- [x] `--claim` with `--release` or `--end` does the same — evidence: tests/presence.test.mjs#"`waypost sessions` refuses what it does not know instead of acting on the caller's own session"
- [x] every documented form works as before — evidence: tests/presence.test.mjs#"`waypost sessions` refuses what it does not know instead of acting on the caller's own session"
- [x] the full suite passes — evidence: `npm test` on 868b611 with this change, 2026-12-24, macOS, in two halves: 2933 tests, 2923 pass, 0 fail, 10 skipped

## Final Summary

One check in `scripts/sessions.mjs` before the command writes anything: every
word is a known option or the value of one, and a value does not start with
`-`. `waypost sessions list` is refused too; the list is `waypost sessions`.
The new test failed before it.

A fresh-context review (`waypost-reviewer`) found no documented or internal
form that broke, and two gaps, fixed after it: `--claim` beside `--release` or
`--end`, and an option in the place of a value (`--claim -r` claimed `-r`).
The fixes were not reviewed again.

Left out, older: `--release --older-than 6h` without `--prune`, or with a span
it cannot read, releases the claim before it exits 1; a repeated option is
read once, the first. Not run on Windows.

## Technical Notes

<!-- Implementation hints, constraints, gotchas. -->

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-24*
