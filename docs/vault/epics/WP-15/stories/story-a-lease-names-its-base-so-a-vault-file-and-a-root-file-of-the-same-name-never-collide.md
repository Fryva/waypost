---
type: story
id: "story-a-lease-names-its-base-so-a-vault-file-and-a-root-file-of-the-same-name-never-collide"
epic: "WP-15"
title: "A lease names its base, so a vault file and a root file of the same name never collide"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-11-22
updated: 2026-11-22
external_refs: {}
tags: []
code_refs: ["scripts/presence-checkout.mjs", "scripts/presence.mjs", "scripts/commit.mjs", "tests/commits.test.mjs", "tests/presence-checkout.test.mjs"]
specs: []
started_at: "2026-11-22T04:46:27.840Z"
closed_at: "2026-11-22T05:37:51.127Z"
plan_updated_at: "2026-11-22T04:46:27.840Z"
---

# A lease names its base, so a vault file and a root file of the same name never collide

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Found by critic pass 2 on the proposed ADR "Find and ask" (revision 2,
2026-11-22) and reproduced there. A lease record stores one `path`
(`vaultRel`, `presence-checkout.mjs`): vault-relative inside the vault,
project-relative outside it, with nothing saying which. So a lease on
`docs/vault/kanban.md` (`"path": "kanban.md"`) refuses another session's
lease and commit of a root `kanban.md` it never touched, and names the wrong
holder. And on a case-insensitive filesystem (macOS by default) a lease on
`readme.md` does not cover a commit of `README.md`, the same file.

## Decomposition

- [x] New lease records carry `base` (`vault`, `project` or `abs`) beside `path`
- [x] One comparison for a lease and a path: base and path when both carry a base, path alone for a record written before (as today); case-folded when the repository's `core.ignorecase` is true
- [x] `acquire` (rivals and tie-break), `release` and `waypost commit`'s lease check use it, and commit builds its keys with the same `leaseKey()` as acquire; a lease file's name includes its base, so one session can hold both a vault file and a root file of one name
- [x] Tests; CHANGELOG

## Implementation Plan

- `scripts/presence-checkout.mjs`: `leaseKey(p, vault)` → `{ base, path }`
  (the logic of `vaultRel`, which stays as `leaseKey(...).path`);
  `sameLease(lease, key)`; case folding read once per project root from
  `git config --bool core.ignorecase`.
- `scripts/presence.mjs`: `acquire` writes `base`, finds rivals and re-reads
  with `sameLease`; `release` matches with it.
- `scripts/commit.mjs` `leasesOverStaged`: each staged path becomes its key
  (vault or project); a lease with `base` matches by `sameLease`, one without
  by the old two-spelling rule, case-folded alike.
- Not changed: cleanup's lease protection (`cleanup.mjs`) — an ambiguous
  match there only keeps an item, the safe side. Directory leases still do
  not refuse at commit (an ADR-0007 change, the owner's call).

## Acceptance Criteria

- [x] A lease on a vault file does not refuse a lease or a commit of a root file with the same relative name, and the reverse — evidence: tests/commits.test.mjs#"a lease names its base: a vault file and a root file of one name never collide; case follows core.ignorecase"
- [x] With `core.ignorecase=true` a lease on `readme.md` refuses a commit and a lease of `README.md`; with it false, it does not — evidence: tests/commits.test.mjs#"a lease names its base: a vault file and a root file of one name never collide; case follows core.ignorecase"
- [x] A lease record written before this change still refuses as it did — evidence: tests/commits.test.mjs#"a lease names its base: a vault file and a root file of one name never collide; case follows core.ignorecase" (both spellings and a new lease)
- [x] With the vault bound to the checkout itself, a lease still refuses a commit — evidence: tests/commits.test.mjs#"with the vault bound to the checkout itself, a lease still refuses a commit"
- [x] The full suite passes — evidence: full `npm test` in a `git clone --local` of ac00501 plus this story's five files, 2026-11-22: 2660 tests, 2650 pass, 0 fail, 10 skipped

## Final Summary

A lease stored one `path`, vault-relative inside the vault and
project-relative outside it, with nothing saying which: `docs/vault/kanban.md`
and a root `kanban.md` were the same lease, so one refused the other and named
a holder who never touched it. And on a case-insensitive filesystem a lease
on `readme.md` did not cover `README.md`.

- `scripts/presence-checkout.mjs`: `leaseKey(p, vault)` → `{ base, path }`
  (`vaultRel` is its path); `sameLease(lease, key)`: base and path when both
  carry a base, path alone for a record written before; case-folded only when
  case alone decides and git says `core.ignorecase` (probed lazily, once per
  project root, 5 s timeout).
- `scripts/presence.mjs`: `acquire` writes `base`, matches rivals and the
  tie-break re-read with `sameLease`; the lease file name hashes the base for
  non-vault keys (vault names unchanged), so one session can hold both files;
  `release` matches with `sameLease`.
- `scripts/commit.mjs` `leasesOverStaged`: keys built by the same
  `leaseKey()` as acquire (the reviewer's patch — the hand-built keys turned
  the check off when the vault is bound to the checkout itself); a legacy
  record also matches the project spelling.

Tests: two commit tests (above), the checkout module's export list (two new
exports; the facade unchanged). One fresh-context reviewer pass found two
blockers (vault = checkout, one session's two leases colliding by file name)
and test gaps; all fixed, both blockers mutation-checked.

Not changed: cleanup's lease protection (an ambiguous match only keeps an
item); directory leases still do not refuse at commit (an ADR-0007 change,
the owner's call); output of `lease list`, `sessions`, `brief` and the
refusal still prints the bare path, so a vault and a root `notes.md` read
alike there; a vault prefix spelled in another case is a project key (as
before). Older Waypost versions read new records by path and refuse on
either spelling — the safe side.

## Technical Notes

<!-- Implementation hints, constraints, gotchas. -->

## Dependencies

-

## Attachments

-

---

*Last updated: 2026-11-22*
