---
type: story
id: "story-a-beat-from-another-process-under-the-same-id-never-ends-a-live-holders-presence"
epic: "WP-15"
title: "A beat from another process under the same id never ends a live holder's presence"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-11-22
updated: 2026-11-22
external_refs: {}
tags: []
code_refs: ["scripts/presence.mjs", "scripts/presence-process.mjs", "tests/presence.test.mjs"]
specs: []
started_at: "2026-11-22T00:56:25.521Z"
closed_at: "2026-11-22T01:35:26.229Z"
plan_updated_at: "2026-11-22T00:56:25.521Z"
---

# A beat from another process under the same id never ends a live holder's presence

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Found by critic passes 2 and 3 on the proposed ADR "Session and tree
identity" (2026-11-21) and reproduced on current code. `beat()`
(`scripts/presence.mjs`) rewrites the whole presence record, including
`proc`, with the process of whoever beat last under that id. Liveness on this
host is judged by that one `proc` (`processGone`, `presence-liveness.mjs`).
So one `waypost` command under a live session's id from a short-lived process
— a wrapper (`make`, `npm`, a git hook), a child CLI that inherited the
session variable, `waypost run --heavy -- <cli>` — leaves the record pointing
at a process that exits a moment later. The holder is then `ended` while its
harness is running: its claim disappears from `claimsOf`, a third session's
`acquire` deletes its lease, and `sessions --prune` reaps the record.

## Decomposition

- [x] `beat()` keeps the earlier processes of the record that are still alive on this host beside its own (`procs`, oldest first, bounded); `proc` stays the oldest live one for older readers
- [x] `processGone()` reads `procs`: gone only when every recorded process is gone, alive when any is
- [x] No extra process-table read when the record already names only this process
- [x] Tests; CHANGELOG

## Implementation Plan

- `scripts/presence-process.mjs`: `processGone(rec, table)` takes the record's
  `procs` when present (else `[proc]`): `true` only when every entry is gone,
  `false` when any is alive, `null` when none is decidable. All readers
  (liveness, the legacy sweep) get it without change.
- `scripts/presence.mjs` `beat()`: `mine = harnessProcess()`; earlier entries
  of `prev` on this host that are not `mine` are kept only if a process table
  shows them alive (one table read, only when such entries exist); `procs` =
  kept (oldest first, at most 3) + `mine`; `proc` = `procs[0]`. No table:
  `[mine]` as today.
- `tests/presence.test.mjs`: injected tables for the child/wrapper case, the
  all-gone case and the no-table case.

## Acceptance Criteria

- [x] After a beat under the holder's id from a process that then exits, the holder's record is still live, its claim is still seen and its lease still refuses a third session — evidence: tests/presence.test.mjs#"a beat under the same id from a process that exits never ends the live holder; once every process is gone, it ends"
- [x] When every recorded process is gone the record is ended as before — evidence: tests/presence.test.mjs#"a beat under the same id from a process that exits never ends the live holder; once every process is gone, it ends" | tests/presence.test.mjs#"a beat records the harness process; on this host a gone process ends the session at once"
- [x] Without a process table (Windows) behaviour is unchanged — evidence: scripts/presence.mjs procsAfterBeat (`if (!table) return [mine]`) | tests/presence.test.mjs#"a beat under the same id from a process that exits never ends the live holder; once every process is gone, it ends" (`processGone(…, null)` is null)
- [x] Existing presence, lease and sessions tests pass — evidence: full `npm test` on HEAD a3e3f80 plus this story's three files in a detached worktree, 2026-11-22: 2657 tests, 2647 pass, 0 fail, 10 skipped

## Final Summary

`beat()` used to record only the process of whoever beat last under an id, so
a short-lived wrapper or child beating under a live session's id left the
record pointing at a process that then exited: the holder read as ended, its
claim vanished and a third session's `acquire` deleted its lease (reproduced
by critic passes 2 and 3 on the proposed "Session and tree identity" ADR).

- `scripts/presence.mjs` `procsAfterBeat`: the record keeps earlier processes
  still alive on this host, in first-recorded order (a re-beating holder
  keeps its place, so `proc` — all an older reader sees — stays the oldest),
  at most 4, dropping the newest other one over the cap. `ps` runs only when
  the record names another process; without a table, as before.
- `scripts/presence-process.mjs` `processGone`: over `procs`, alive when any
  is, gone when all are provably gone, otherwise undecided.

Tests: the new presence test (holder live, claim seen, not pruned after
48 h, lease refuses a third session; holder keeps its place; `procs` verdicts
alive/gone/undecided; all gone ends); both reviewer mutations (no `procs`
branch, holder moved to the end) fail it. Affected files 147/149 (2 skipped);
full `npm test` green (above). One fresh-context reviewer pass; its findings
(order, untested branch, mixed verdict, claim check) were fixed.

Risks and follow-ups: a long-lived non-harness process that once beat under
an id (a terminal after a manual `--id`, a long `run --heavy` job) keeps the
record `process_alive` while it lives, so `sessions --prune` does not reap it
— `live` still needs a moving counter. `sessions --end` or `watch` stop from a
child under the parent's id still ends the parent (not in scope).

## Technical Notes

<!-- Implementation hints, constraints, gotchas. -->

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-11-22*
