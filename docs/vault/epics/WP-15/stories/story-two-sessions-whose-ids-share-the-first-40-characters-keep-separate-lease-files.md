---
type: story
id: "story-two-sessions-whose-ids-share-the-first-40-characters-keep-separate-lease-files"
epic: "WP-15"
title: "Two sessions whose ids share the first 40 characters keep separate lease files"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-23
updated: 2026-12-23
external_refs: {}
tags: []
code_refs: ["scripts/presence.mjs", "scripts/lib-session-identity.mjs", "tests/presence.test.mjs", "tests/lib-session-identity.test.mjs"]
specs: []
started_at: "2026-12-23T01:59:43.840Z"
closed_at: "2026-12-23T03:09:59.140Z"
plan_updated_at: "2026-12-23T01:59:43.840Z"
---

# Two sessions whose ids share the first 40 characters keep separate lease files

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Noted, not changed, in "An exported WAYPOST_SESSION_ID is sanitised once at
entry…" and raised again by the review of `waypost ask` / `waypost inbox`.
`leaseName` (`scripts/presence.mjs`) builds a lease's file name from the path,
a hash of the key and the session id cut to 40 characters, while an id may be
64 long. Two sessions whose ids share the first 40 characters therefore get
one file for one path, and the later write replaces the other session's
record: `waypost lease <path> --force`, which must leave a live rival's record
on disk, erased it. The realistic case is an exported id of 41 characters or
more (`claude-` and a whole UUID is 43) used in the main checkout and in a
linked worktree, where only the `-wt` tag at its end tells the two apart.

## Decomposition

- [x] A failing test: two ids equal in their first 40 characters, one path
- [x] The lease file name of an id past 40 characters ends in a hash of the whole id; up to 40 the name is what it was
- [x] A lease already written under the cut name: read, released by its own session, left by another's `--force`, taken over when stale
- [x] CHANGELOG

## Implementation Plan

- `scripts/lib-session-identity.mjs`: export `sanitiseSessionId`, which already
  ends a shortened id in a hash for `pinnedSessionId` and `idHost`.
- `scripts/presence.mjs`: `leaseName` uses `sanitiseSessionId(sid, 40)`.
- Checked, no change needed: `readLeases`, `release`, the takeover of a stale
  lease, `who`, `inbox`, `sessions`, `brief`, `commit`, `clean`, `remove` and
  `doctor` read the record inside the file, never its name. Only
  `pruneOldPlace` and `release` compare names, against the old
  `<vault>/.projectstore/leases/`, which nothing has written since 0.17.0.

## Acceptance Criteria

- [x] Two sessions whose ids are equal in their first 40 characters and differ after keep two lease files for one path; `--force` by one leaves the other's record — evidence: tests/presence.test.mjs#"sessions whose ids share their first 40 characters keep separate lease files; an id of 40 or fewer keeps its file name" (fails on 835b884: "the forced lease leaves the other session's record on disk")
- [x] An id of 40 characters or fewer keeps the exact file name it had — evidence: same test, literal names for `me` and a 40-character id
- [x] A lease already on disk under the cut name is found, released by its own session, left by another session's `--force`, and taken over when stale — evidence: same test
- [x] The full suite passes — evidence: `npm test` in this story's worktree on 835b884 plus the diff, 2026-12-23: 2847 tests, 2837 pass, 0 fail, 10 skipped

## Final Summary

Two sessions whose ids share their first 40 characters wrote one lease file
for one path, so `waypost lease <path> --force` by one erased the other's
record. `leaseName` now shortens an id with `sanitiseSessionId(sid, 40)`, the
function `pinnedSessionId` already uses: past 40 characters the name ends in a
hash of the whole id, up to 40 it is unchanged. Leases are found, released and
taken over by the record inside the file, so those written under the cut name
keep working.

Tests: one new test in `tests/presence.test.mjs` (fails on 835b884), the
identity module's export list (one new export; the facade unchanged). One
fresh-context reviewer pass: no blockers. After it, the takeover of a stale
old-name lease got its assertion, and a line that removed this session's older
record in `acquire` was dropped (see Technical Notes); the full suite ran on
the result.

Seen, not changed: `waypost lease --force <path>`, flag first, lists leases
and exits 0; `waypost lease a.ts --id foo` also leases `foo`. In a focused run
on a loaded machine "filtered log reduces an oversized page…"
(`tests/commits.test.mjs`) hung for ten minutes in `spawnSync` with git
waiting for the end of its stdin; it passed three times alone and in the full
suite. Not checked: Windows, Linux.

## Technical Notes

- A session that lives across the upgrade and leases the same path again has
  two records of its own, the cut name and the new one; `lease list` shows
  both, `release` frees both. Removing the older one in `acquire` was tried and
  dropped after review: records written by 0.17.0 carry no `base`, so
  `sameLease` matches them by path alone, and the removal could silently drop
  this session's lease on another file (`vault/README.md` against a root
  `README.md`).
- The hash is six hex digits, as in `pinnedSessionId`: about one pair in 16.7
  million of ids equal in their first 33 characters would still share a name.
- `node scripts/presence.mjs` run by hand skips `pinnedSessionId`; there an id
  with a leading dot or letters outside ASCII gets another file name than
  before. Nothing in the repository runs it that way.

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-23*
