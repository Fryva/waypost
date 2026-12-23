---
type: story
id: "story-waypost-lease-reads-flags-in-any-position-a-path-after-a-flag-is-leased-and-the-value-of-id-is-not-a-path"
epic: "WP-15"
title: "waypost lease reads flags in any position: a path after a flag is leased, and the value of --id is not a path"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-23
updated: 2026-12-23
external_refs: {}
tags: []
code_refs: ["bin/waypost.mjs", "scripts/presence.mjs", "tests/presence.test.mjs"]
specs: []
started_at: "2026-12-23T05:23:53.867Z"
closed_at: "2026-12-23T06:02:01.626Z"
plan_updated_at: "2026-12-23T05:23:53.867Z"
---

# waypost lease reads flags in any position: a path after a flag is leased, and the value of --id is not a path

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

`waypost lease` announces the files a session edits. A caller that believes
a path is leased when it is not edits it unprotected. Two readings of the
arguments did that, both older than the lease file name fix (681d0f5) and
reproduced on 835b884 by its reviewer:

- `waypost lease --force <path>`, a flag before the path, ran `lease list`
  and exited 0: `leaseArgs` in `bin/waypost.mjs` answered `list` for any
  first word that starts with `--`.
- `waypost lease a.ts --id foo` also leased a file named `foo`: `main` in
  `scripts/presence.mjs` took every word without `--` for a path, the value
  of `--id` included.

Found on the way, the same two causes:

- `waypost lease release --id foo` looked for a lease on a file `foo`, so
  it released nothing of that session's.
- `waypost lease -- <path>` listed, and a path after `--` that starts with
  `--` was dropped or read as a flag, against what `waypost help` promises.

## Decomposition

- [x] failing tests through the real CLI in `tests/presence.test.mjs`
- [x] `leaseArgs`: the subcommand is the first word that is neither a flag
  nor the value of `--id`; `list` only when there is no path at all
- [x] `main` in `scripts/presence.mjs`: flags are read before `--` only, the
  value of `--id` is not a path, everything after `--` is
- [x] CHANGELOG, Fixed

## Implementation Plan

1. `tests/presence.test.mjs`, beside the G-2 test: one test per defect,
   through `bin/waypost`, checked against `lease list --json`.
2. `bin/waypost.mjs` `leaseArgs`: split at `--` with the existing
   `splitAtTerminator`, find the first word before it that is not a flag and
   not the value of `--id`. A subcommand moves to the front (`--json list`
   keeps listing); any other word, or a path after `--`, means `lease`;
   nothing means `list`.
3. `scripts/presence.mjs` `main`: the same split for `--json`, `--force` and
   the paths. `release` takes the same `paths`, so it needs no change of its
   own.
4. After the review: `--id` without a session id is refused.

`--id` is the only option of `lease` that takes a value, so no general
option table is added.

## Acceptance Criteria

- [x] `waypost lease --force <path>` leases the path, over a live rival too — evidence: tests/presence.test.mjs#"`waypost lease --force <path>` leases the path: a flag before it does not turn the command into a list"
- [x] `waypost lease <path> --id foo` leases only `<path>`, as session `foo` — evidence: tests/presence.test.mjs#"the value of `--id` is a session, not a path, for `waypost lease` and `waypost lease release`"
- [x] `waypost lease release --id foo` releases the leases of `foo` — evidence: tests/presence.test.mjs#"the value of `--id` is a session, not a path, for `waypost lease` and `waypost lease release`"
- [x] `--id` without a session id is refused, so `release --id ""` never
  releases the caller's own leases — evidence: tests/presence.test.mjs#"the value of `--id` is a session, not a path, for `waypost lease` and `waypost lease release`"
- [x] `waypost lease --json` with no path still lists, and so does a
  subcommand written after a flag (`waypost lease --json list`) — evidence: tests/presence.test.mjs#"`waypost lease <path>` and `waypost lease --json` both work in the documented form (G-2)" | tests/presence.test.mjs#"`waypost lease --force <path>` leases the path: a flag before it does not turn the command into a list"
- [x] a path after a bare `--` is literal: `-- --force` and `-- list` lease
  files of those names — evidence: tests/presence.test.mjs#"paths after a bare `--` are literal for `waypost lease`, whatever they look like"
- [x] the full suite passes — evidence: `npm test` on 5e9abcb with this change, 2026-12-23, macOS: 2860 tests, 2850 pass, 0 fail, 10 skipped

## Final Summary

`waypost lease` now finds its subcommand and its paths wherever the flags
stand, in the two places that read them: `leaseArgs` (`bin/waypost.mjs`) and
`main` (`scripts/presence.mjs`). The three new tests go through the real CLI
and failed before the fix.

A fresh-context review (`waypost-reviewer`) found two things this change had
caused, both fixed after it: `bin/waypost.mjs` was over its 14000-byte
ceiling, and `release --id ""` released the caller's own leases. The second
got its own failing assertion first. The review was not repeated after these
two fixes. Not run on Windows.

Left out, found by the same review:

- `waypost lease <path> --json` over a live rival prints `ok: false` and
  exits 0; the text form exits 1. Older than this story.
- an unknown option is ignored and its value read as a path
  (`waypost lease --harness codex` leases a file `codex`; `waypost who`
  refuses unknown options).

## Technical Notes

-

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-23*
