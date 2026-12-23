---
type: story
id: "story-disk-admission-measures-the-projects-own-disk-and-reads-network-drives-so-no-launch-directory-bypasses-a-refusal"
epic: "WP-18"
title: "Disk admission measures the disk of a known project root, network drives included, from any launch directory"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-11-16
updated: 2026-12-23
external_refs: {}
tags: []
code_refs: ["scripts/capacity-disk.mjs", "scripts/capacity.mjs", "scripts/test.mjs", "bin/cli/capacity.mjs", "bin/cli/help.mjs", "prompts/heavy.md", "docs/cli-reference.md", "docs/how-it-works.md", "tests/capacity.test.mjs", "tests/capacity-admission.test.mjs"]
specs: []
started_at: "2026-11-16T21:15:47.232Z"
closed_at: "2026-12-23T11:05:25.855Z"
plan_updated_at: "2026-11-16T21:15:47.232Z"
---

# Disk admission measures the disk of a known project root, network drives included, from any launch directory

| Field | Value |
|---|---|
| **Epic** | [WP-18](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

On the Windows VM a Claude session saw `can start 0 - disk: free space unknown` for a project on the network drive `Y:`, then ran `waypost run --heavy` from `C:\Users\frost`. Admission read `C:` (the launch directory is the primary disk, `scripts/capacity.mjs` `readDisks`) while the build wrote to `Y:`: the refusal was bypassed without being resolved. Two causes: (1) free space on `Y:` cannot be read, so the refusal pushed the agent toward a workaround; (2) the project's own disk is measured only when it happens to be the launch directory. Limit, stated in the rule-compliance ADR: Waypost cannot prove where an arbitrary job writes; this closes the known paths, it does not make a bypass impossible. **Known gap (reviewer, 2026-11-16):** the project root comes only from `WAYPOST_PROJECT_DIR` / `CLAUDE_PROJECT_DIR`. Claude Code does not export either to the agent's shell (it sets `CLAUDE_PROJECT_DIR` for hooks and the servers it starts), so the incident scenario (`cd C:\Users\frost`, then `waypost run --heavy`) is closed only when the variable is set, or with the global `waypost --project <dir> run --heavy`. Closing it needs a record of the session's project root that `run --heavy` reads when the environment is empty; that is a follow-up needing the owner's decision, not part of this story.

## Decomposition

<!-- Granular checklist of concrete tasks. Each item should be small enough to complete in a session. -->

- [x] Windows: when `statfs` fails for a path, read free/total through `System.IO.DriveInfo` (PowerShell), which works for mapped and shared drives; unreadable stays NaN, never a pass.
- [x] Add the project root (`WAYPOST_PROJECT_DIR`, then `CLAUDE_PROJECT_DIR`) to the disks read by `readDisks`; unreadable means cannot start, a network or shared drive that can be read is measured, not skipped.
- [x] The refusal text for `free space unknown`, an unreadable project root and a full project disk names the path and says: do not launch from another directory, report to the owner — 2026-11-16, `diskReason` in scripts/capacity.mjs.
- [x] Docs: `prompts/heavy.md`, `docs/cli-reference.md`, `waypost help`, the disk-space ADR (still proposed).
- [x] Windows reports device number 0 for every network drive, so a launch from `X:` hid a project on `Y:`; there the drive letter tells filesystems apart — 2026-12-23, `fsOf` in scripts/capacity-disk.mjs.
- [x] A path behind a link from a local drive to a share (`C:\Mac\Home\…`) is unknown, never the free space of its drive letter — 2026-12-23, found by the review; `driveInfo` in scripts/capacity-disk.mjs.
- [x] Live check on the Windows VM with the project on `Y:` — 2026-11-16, `prlctl exec "Windows 11" --current-user` (plain `exec` runs as SYSTEM and has no `Y:`): native `fs.statfsSync(Y:)` fails with EINVAL; `readDisk` falls back and reads 140.6 of 494.4 GB; `waypost capacity` from `C:\Users\frost` with `WAYPOST_PROJECT_DIR` on `Y:` reports the project root as the tightest filesystem.

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

## Acceptance Criteria

<!-- How do we know we're done? Each criterion testable. Checked only with
     evidence at close: - [x] <criterion> — evidence: <path>#"<test title>" | <command> | <file>:<line> -->

- [x] When `WAYPOST_PROJECT_DIR` or `CLAUDE_PROJECT_DIR` is set, a project root on a different filesystem than the launch directory is measured and can refuse (full disk and unreadable) — evidence: tests/capacity.test.mjs#"readDisks: WAYPOST_PROJECT_DIR names the project root, then CLAUDE_PROJECT_DIR" | tests/capacity.test.mjs#"readDisks: the project root is read even on network storage, once per filesystem" | tests/capacity.test.mjs#"measure: a full project disk refuses and says not to launch from another directory" | tests/capacity.test.mjs#"measure: an unreadable project root refuses whatever directory the job is launched from, with no detour allowed" | tests/capacity.test.mjs#"readDisks: on win32 a path behind a link to a share is unknown, never the free space of its drive letter"
- [x] An unreadable or missing project root refuses with its path in the reason and is never read at an ancestor; a slot/cpu/memory limit keeps its own reason — evidence: tests/capacity.test.mjs#"readDisks: a required project root that cannot be read or is missing is reported as required, never lifted to an ancestor" | tests/capacity.test.mjs#"measure: a slot, cpu or memory limit keeps its own reason when the project root is unreadable"
- [x] On win32 a failed statfs falls back to DriveInfo; a failed fallback stays unknown (injected probes) — evidence: tests/capacity.test.mjs#"readDisk: on win32 a failed statfs falls back to DriveInfo; a failed fallback stays unknown"
- [x] Verified on the Windows VM with the project on `Y:`, launched from `C:\Users\frost`, with and without the variable, the actual behaviour recorded in Technical Notes — evidence: `waypost capacity`, `waypost run --heavy -- cmd /c echo JOB-STARTED` (Windows 11 VM, 2026-12-23: with the variable 152.4 of 460.4 GB at `Y:`, the job started 5 of 5; without it only `C:` is read)

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

`waypost capacity` and `run --heavy` read the disk of a known project root
(`WAYPOST_PROJECT_DIR`, `CLAUDE_PROJECT_DIR`, `--project`) from any launch
directory, network drives included; one that is missing or cannot be read
refuses, and every refusal for the project's or the launch directory's disk
says not to launch from elsewhere. On Windows a drive whose `statfs` fails is
read through `DriveInfo`; network drives are told apart by letter, and a link
to a share is never taken for the drive it sits on. The readers moved to
`scripts/capacity-disk.mjs`.

Tests, 2026-12-23: full `npm test` 2872 pass, 0 fail, 10 skipped (after it only
documents and one test assertion changed; the admission tests were run again);
91 of 91 admission tests on the Windows VM. Two passes of `waypost-reviewer`:
the first found the link read as `C:`, the second passed the story.

Follow-ups, the owner's decision: with no variable set the project's disk is
not measured; closing that needs a record of the session's project root. No
test holds `claimSlot` to reading the disk before the machine-wide lock.

## Technical Notes

<!-- Implementation hints, constraints, gotchas. -->

**Windows 11 VM, 2026-12-23** (node 24.19.0; the project on `Y:` =
`\\Mac\frost`; launched from `C:\Users\frost` unless said otherwise), on the
final code:

| Project root given by | Disk read | Answer |
|---|---|---|
| nothing | `C:`, 409.6 GB free | `Y:` is not measured (the known gap): this time refused for cpu; on an earlier state of the code, the same day, the job **started** |
| `WAYPOST_PROJECT_DIR` | `Y:`, 152.4 of 460.4 GB | can start 1, "project root, tightest of 2 filesystems"; `run --heavy` started the job 5 times out of 5 |
| the same, launched from `X:` | `Y:` | "tightest of 3 filesystems", can start 1 |
| `CLAUDE_PROJECT_DIR`, `--project` | `Y:` | the same reading |
| `WAYPOST_PROJECT_DIR` as `\\Mac\frost\…` | none | refused, "free space unknown at …: unreadable" |
| `C:\Mac\Home\…`, a symbolic link to `\\Mac\Home`, as the project root or the launch directory | none | refused, "free space unknown at …" |
| a missing `Q:\gone\proj` | none | refused, "unreadable (not found)"; `run --heavy` exits 75 |

`statfs` fails with EINVAL and `stat` gives device 0 on every shared path:
`Y:\`, `X:\`, the network path and `C:\Mac\Home`; `C:\` has a number of its
own, which is how a link is told from the drive it sits on. `waypost
capacity` takes 1.8–3.3 s with a network drive to read (up to 6.9 s with the
host under load), one timed reading took 2.7 s, so its limit is 15 s. The three
admission test files pass there, 91 of 91.

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-12-23*
