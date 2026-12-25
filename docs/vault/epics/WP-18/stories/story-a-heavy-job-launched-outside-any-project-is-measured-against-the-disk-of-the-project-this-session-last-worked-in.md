---
type: story
id: "story-a-heavy-job-launched-outside-any-project-is-measured-against-the-disk-of-the-project-this-session-last-worked-in"
epic: "WP-18"
title: "A heavy job launched outside any project is measured against the disk of the project this session last worked in"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-24
updated: 2026-12-24
external_refs: {}
tags: []
code_refs: ["scripts/session-project.mjs", "scripts/capacity-disk.mjs", "scripts/capacity.mjs", "scripts/capacity-admission.mjs", "bin/waypost.mjs", "bin/cli/slots.mjs", "bin/cli/run.mjs", "tests/session-project.test.mjs", "tests/slots.test.mjs", "tests/capacity.test.mjs", "tests/capacity-admission.test.mjs", "tests/env.mjs", "prompts/heavy.md", "docs/cli-reference.md", "docs/how-it-works.md"]
specs: []
started_at: "2026-12-24T00:00:52.096Z"
closed_at: "2026-12-24T06:47:53.157Z"
plan_updated_at: "2026-12-24T00:00:52.096Z"
---

# A heavy job launched outside any project is measured against the disk of the project this session last worked in

| Field | Value |
|---|---|
| **Epic** | [WP-18](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

The disk admission story of 2026-12-23 reads the disk of a project root the
environment names. Claude Code names none in the agent's shell, so the case
seen on the Windows VM is still open: `cd C:\Users\frost`, then `waypost run
--heavy`, and the full or unreadable `Y:` the project lives on is not looked
at. Measured on the VM on 2026-12-23: the job starts.

The owner decided on 2026-12-24 to close it with a record of the session's
project root (open question 6 of the rule-compliance ADR). The rules are in
the disk-space ADR, Decision 1, "The session's project".

Still out of reach, stated there: Waypost cannot prove where a job writes, so
a job launched from inside another project is measured against that project.

## Decomposition

- [x] 1. The record: written by a harness session's commands run in a project, read by session id, 24 h.
- [x] 2. `readDisks` reads the recorded root when the environment names none and the launch directory is in no project.
- [x] 3. The refusal names the project as this session's.
- [x] 4. A test holds `claimSlot` to reading the disk before the machine-wide lock (left open by the previous story).
- [x] 5. Docs, and the check on the Windows VM with no variable set.

## Implementation Plan

1. `scripts/session-project.mjs`: `projectOf` (the nearest `.git` or binding,
   the home directory excluded), `recordSessionProject`, `sessionProject`.
2. `bin/waypost.mjs` `main()`: record right after the session id is pinned, with
   the id as it was before the worktree tag, for lookups too.
3. `readDisks` (`scripts/capacity-disk.mjs`): the recorded root in the place of
   the named one, required in the same way; `diskReason` knows its role.
4. Tests keep off the developer's own record: `WAYPOST_NO_SESSION_PROJECT` in
   `tests/env.mjs`, internal like `WAYPOST_NO_STATE_MIGRATION`.
5. The lock-order test in `tests/slots.test.mjs`; docs; the Windows VM.

## Acceptance Criteria

- [x] After any Waypost command in a project, a launch of the same harness session from a directory in no project reads that project's disk, and a full or unreadable one refuses
  — evidence: tests/session-project.test.mjs#"CLI: a lookup in the project is enough, and a later command elsewhere still finds it" | tests/session-project.test.mjs#"measure: the refusal names the session's project and says not to launch from elsewhere"
- [x] No record is used when the environment names a root, when the launch directory is in a project, when the record is older than 24 h or another session's; a recorded root that no longer exists gives way to its main worktree and never refuses
  — evidence: tests/session-project.test.mjs#"no record is used inside a project, after 24 hours, for a project that is gone, or when it cannot be read" | tests/session-project.test.mjs#"a removed linked worktree gives way to its main one; a project that may not be read is still the project" | tests/session-project.test.mjs#"readDisks: the session's project is read like a named one, and only when none is named"
- [x] The owner's disk setting refuses for the project's disk from outside the project as it does from inside
  — evidence: tests/capacity-admission.test.mjs#"disk: the owner's setting and a raised share hold for the project's disk from any launch directory" | tests/capacity.test.mjs#"readDisks: the project root is read even on network storage, once per filesystem"
- [x] A command outside a harness session, inside a heavy job, without a session id of its own, or with `WAYPOST_NO_BEAT` writes no record; a failed write never fails the command
  — evidence: tests/session-project.test.mjs#"nothing is written outside a harness, inside a heavy job, under WAYPOST_NO_BEAT, or for an id made of the parent pid; a failed write is silent"
- [x] `claimSlot` reads the disk before it takes the lock
  — evidence: tests/slots.test.mjs#"claimSlot: the disk is read before the machine-wide lock, so a hung mount never holds it"
- [x] On the Windows VM, with no variable set, a launch from `C:\Users\frost` after a command in the project on `Y:` measures `Y:`
  — evidence: `waypost capacity` and `waypost run --heavy --wait 20s -- cmd /c echo JOB-STARTED` from C:\Users\frost (Windows 11 VM, 2026-12-24: 145.1 of 460.4 GB free read at Y: as "this session's project"; with WAYPOST_DISK_SHARE_GB=200 refused, exit 75, the project named)

## Final Summary

Waypost remembers, per harness session, the project of its last command
(`scripts/session-project.mjs`, one small file in the machine state directory,
24 hours). When the environment names no project root and the launch directory
is in no project, `waypost capacity` and `run --heavy` read that project's disk
too, and refuse when it is full or cannot be read. The owner's `capacity --disk`
setting and `WAYPOST_DISK_SHARE_GB` now hold for the project's disk from any
launch directory. A waiting job keeps the record it started with and asks each
time whether its root still exists.

Reviews: `waypost-critic` on the decision (revise; six findings, all taken),
`waypost-reviewer` twice (do not close: a worktree removed during `--wait`
refused the job; then close). Tests and the Windows check are under Technical
Notes; there is no fully green full run on the final code, for the two
failures named there; the merged tree then ran green (2910 pass, 0 fail).

Left open, in the disk-space ADR's Known limits: an unrelated job started from
outside any project is refused while the last project's disk is full; a made-up
id or a command in another project lifts the check. The ADR stays `proposed`
until the owner accepts it. Not run on Linux for this change.

## Technical Notes

Windows 11 VM, 2026-12-24, no project variable set, project on `Y:` (145 GB
free), `C:` with 410 GB free, launches from `C:\Users\frost`. The harness
and the session ids were set by hand (`WAYPOST_HARNESS`,
`CLAUDE_CODE_SESSION_ID`): no harness ran there.

| Before the launch | Read | Result |
|---|---|---|
| no command in the project yet | `C:` | can start |
| `capacity` in the project | `Y:` as "this session's project", and `C:` | `run --heavy` starts |
| the same, `WAYPOST_DISK_SHARE_GB=200` | `Y:` is short, `C:` is not | refused (exit 75) with the project named; from `C:\` that was the first answer, the deadline's was cpu |
| the same, another session id | `C:` | starts |
| `--project \\Mac\frost\…` once | the share path, unreadable | refused, the path named |
| a recorded root on an unmapped drive, or removed (`ENOENT`) | `C:` | can start |
| a recorded root on a share that does not answer (`UNKNOWN`) | the share path | refused, the path named |

Tests there, on the final code: `session-project` 9, `capacity-admission` 15,
`slots` 77 pass (10 skipped), `capacity` 73 of 74. The failure is the 1000 ms
limit of "waypost capacity --json: real run, shape and speed" (1228 ms, with a
full test run on the host beside it). Before the review fixes, timed alone,
`capacity --json` took a median of 987 ms here and 1101 ms on `main` (8 runs
each): the limit is tight on that VM for both. Then, too, two runs of
`capacity.test.mjs` alone had one failure each, one on that limit and one on a test whose name was
not kept; four more runs of each version passed 74 of 74.

macOS, full `npm test`: 2894 pass, 0 fail, 10 skipped before the review fixes;
on the final code 2892 pass, 2 fail, 10 skipped. The two are team-host tests
this story does not touch (`native-protocol-multi-work-host`,
`native-protocol-publication-host`), which took 69 s and 59 s instead of 11 s
and 6 s because the Mac, on battery, fell asleep in the middle of the run: for
53, 99 and 56 s at 10:06:16, 10:08:18 and 10:10:06 (`pmset -g log`; the run was
09:54–10:20). This note first blamed another session's build; corrected
2026-12-24. Their two files alone then passed 22 of 22 three times, at the usual speed.

- `bin/waypost.mjs` has a ceiling of 14000 bytes; it is at 13982.

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-24*
