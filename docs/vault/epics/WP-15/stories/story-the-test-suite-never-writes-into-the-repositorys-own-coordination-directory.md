---
type: story
id: "story-the-test-suite-never-writes-into-the-repositorys-own-coordination-directory"
epic: "WP-15"
title: "The test suite never writes into the repository's own coordination directory"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-11-22
updated: 2026-11-22
external_refs: {}
tags: []
code_refs: ["tests/harness.test.mjs", "tests/launcher.test.mjs", "tests/run-budget.test.mjs", "tests/env.mjs"]
specs: []
started_at: "2026-11-22T02:13:49.313Z"
closed_at: "2026-11-22T02:53:19.135Z"
plan_updated_at: "2026-11-22T02:13:49.313Z"
---

# The test suite never writes into the repository's own coordination directory

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Found while revising the proposed ADR "Session and tree identity"
(2026-11-21): the repository's own `.git/waypost/docs-vault/presence/` held
records with `harness: null`, `proc.comm: node` and a project root in a
throwaway test worktree. Running each of the 145 test files alone in a local
clone with its own `.git` showed one writer: `tests/harness.test.mjs`. Its
"no false positive on this repository" check runs
`waypost(REPO, ["doctor", "--install", "--json"])`, and the `waypost()` helper
leaves the heartbeat on, so every suite run beats into the real vault's
coordination directory under an id derived from the inherited
`CLAUDE_CODE_SESSION_ID` — a fragment of the developer's own session that
other sessions see as a live peer.

The reviewer pass found two more: `tests/launcher.test.mjs` runs
`waypost launcher` in the repository with the developer's full harness
environment (on this Mac, with no git beside node, it beat into the legacy
`<vault>/.projectstore/presence/`, which a per-file scan of `.git/waypost`
missed), and `tests/run-budget.test.mjs` beats into whatever checkout an
inherited `CLAUDE_PROJECT_DIR` names. The `npm test` wrapper's own
`waypost run --heavy` beat is the developer's session running the suite and
stays by design.

## Decomposition

- [x] The `waypost()` helper in `tests/harness.test.mjs` turns the heartbeat off when the project is the repository itself
- [x] The test runs that call under a probe id and asserts no trace of it in the coordination directory or the legacy vault place, with the vault named directly so an unbound checkout (CI) is covered
- [x] `tests/launcher.test.mjs` and `tests/run-budget.test.mjs` turn the heartbeat off; `ambientEnv()` drops `CLAUDE_PROJECT_DIR`
- [x] CHANGELOG: not applicable — test-only change

## Implementation Plan

- `tests/harness.test.mjs` `waypost()`: `WAYPOST_NO_BEAT: "1"` when
  `proj === REPO` (covers later calls on the repository too).
- In the test at the `waypost(REPO, …)` call: snapshot the file names and
  mtimes of `<git common dir>/waypost/*/presence` before and after, assert
  equal.

## Acceptance Criteria

- [x] No test file leaves a file in the repository's own coordination directory or the legacy vault place (full suite in a clone: only the `npm test` wrapper's own beat) — evidence: full `npm test` in a `git clone --local` of 15eb6fe plus this story's four files, binding copied, 2026-11-22: the only file left was `.git/waypost/docs-vault/presence/claude-<session>.json` with `seq 1`, `proc.comm node` (the wrapper's `waypost run --heavy`); none under `docs/vault/.projectstore`
- [x] The new assertion fails without the helper change — evidence: tests/harness.test.mjs#"doctor: instruction-file hygiene — length is a warning, and Claude gets its bridge to AGENTS.md" | clone without the binding and without tests/harness.test.mjs's NO_BEAT line: 1 fail "a check run on this repository leaves its real coordination directory alone", `presence/no-beat-probe-<pid>.json` created; with it, bound and unbound: pass, nothing left
- [x] The full suite passes — evidence: the same clone run: 2657 tests, 2647 pass, 0 fail, 10 skipped

## Final Summary

Three test files beat into the repository's own coordination data:
`tests/harness.test.mjs` (`waypost(REPO, ["doctor", "--install", "--json"])`
through a helper with the heartbeat on), `tests/launcher.test.mjs`
(`waypost launcher` in the repository with the developer's harness
environment — on this Mac into the legacy `<vault>/.projectstore/`, since git
was not on its PATH) and `tests/run-budget.test.mjs` (into whatever checkout
an inherited `CLAUDE_PROJECT_DIR` named). Each left a live-looking fragment of
the developer's own session for other sessions to see.

- `tests/harness.test.mjs`: the `waypost()` helper sets `WAYPOST_NO_BEAT` when
  the project is the repository; the hygiene test runs that call under a probe
  id with the vault named directly and asserts no trace of the probe in
  `<common dir>/waypost` or the legacy vault place (no race with other
  sessions' beats; covers an unbound checkout as in CI).
- `tests/launcher.test.mjs`, `tests/run-budget.test.mjs`: `WAYPOST_NO_BEAT`.
- `tests/env.mjs` `ambientEnv()`: drops `CLAUDE_PROJECT_DIR`.

Found by running each of the 145 test files alone in a local clone with its
own `.git` (one writer), then by a fresh-context reviewer (two more, the
snapshot race and the CI gap), all fixed. Evidence above.

Not changed: the `npm test` wrapper's own `waypost run --heavy` beat — that is
the developer's session running the suite. Old fragments already in this
repository's `.git/waypost` are left for `waypost sessions --prune`. The
reviewer also saw records still arriving in the legacy vault place after the
dual-write removal (cc89531), likely from an older CLI on this machine — not
investigated here.

## Technical Notes

<!-- Implementation hints, constraints, gotchas. -->

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-11-22*
