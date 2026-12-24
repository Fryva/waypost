---
type: story
id: "story-doctor-checks-zones-and-story-scopes-and-waypost-story-scope-add-writes-one"
epic: "WP-26"
title: "Doctor checks zones and story scopes, and waypost story scope add writes one"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-24
external_refs: {}
tags: []
code_refs: ["scripts/doctor-scope.mjs", "scripts/story-scope.mjs", "scripts/doctor.mjs", "scripts/audit/reader.mjs", "scripts/audit/zones.mjs", "scripts/lib-vault-files.mjs", "bin/cli/artifacts.mjs", "bin/cli/help.mjs", "bin/cli/status.mjs", "docs/cli-reference.md", "docs/how-it-works.md", ".github/workflows/ci.yml", ".github/workflows/release.yml", "tests/doctor-scope.test.mjs", "tests/story-scope.test.mjs", "tests/team-cli.test.mjs", "tests/no-vault.test.mjs"]
specs: []
blocked_by: ["WP-26/story-the-scope-rule-in-its-audit-closure-checked-by-an-oracle-over-random-histories"]
started_at: "2026-12-23T02:36:16.918Z"
closed_at: "2026-12-24T15:02:24.752Z"
plan_updated_at: "2026-12-23T02:36:16.918Z"
---

# Doctor checks zones and story scopes, and waypost story scope add writes one

| Field | Value |
|---|---|
| **Epic** | [WP-26](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

`waypost doctor` validates zones and story scopes with the closure's own
reader, and `waypost story scope add` writes a story's `scope` (scope ADR
§5's `doctor` row and §6), so a wrong zone is found before any command
refuses on it.

## Decomposition

Each step is a commit with its tests.

- [x] 1. `doctor` reads story scopes.
- [x] 2. `waypost story scope add`: a preview, then `--write`.
- [x] 3. `doctor` reads zones from the files on disk.
- [x] 4. `doctor` holds zones against the tracked files.
- [x] 5. The previous release's `doctor` on a fixture vault, in CI and in the
      release workflow; a critic and a reviewer pass.

## Implementation Plan

From a `waypost-planner` pass at 835b884, checked against the code.

**Bytes and strings.** The closure takes a path as git's bytes, `doctor`
as text from the disk. `readCandidate` and `readFrontmatter` get
`readFileSync(path)` with no encoding; `foldPath` gets only what `git
ls-files --stage -z` prints, read as latin1; `fold`, `prefixProblem`,
`nameProblem` and `escapeText` get only text. Mixing them gives wrong
text with no error. Without git the checks of file content run, and one
warning quotes git's reason for the rest.

1. **Story scopes.** `scripts/story-scope.mjs`, over the closure alone:
   `whyProblem(why)`, for both kinds of `why`, and `readScope(bytes)` ->
   null, `{ touches, why }` or `{ error, foreign }`.
   `scripts/doctor-scope.mjs`: `checkStoryScopes(artifacts)`, called after
   the guards in `scripts/doctor.mjs` in a `try` of its own, as they are.
   The reader takes `repeatedKey` from the closure. A `scope:` is a project's
   own field unless it is an object, on one line or in block form, with
   `touches` as a key of its own: `why` alone is a word any project may
   use, and scopes nothing. All such fields are one note. Blank lines and comments under `scope:` do not end its block.
   `bin/cli/status.mjs` maps both labels to `waypost doctor`.
2. **`waypost story scope add <story> --touches <path> [--touches <path>]…
   --why "<text>" [--write]`.** `<story>` is a path or `<epic>/<stem>`;
   `--touches` counts from the repository root. It branches off at the top
   of `handleStory`, before `claimForStory`. `withScope(bytes, scope)`
   changes one line of the frontmatter and no other byte (LF, CRLF, BOM).
   New paths join the old ones, a new `why` replaces the old, a comment
   after the value stays; a scope with any other key is refused, since that
   key would be lost. Exit 0 for a
   preview, a write and no change; 1 for no such story, broken
   frontmatter, a `scope` it cannot read, a file changed meanwhile; 2 for
   usage, with `--touches a b` naming `b`. A write reconciles, since a link
   in `why` is a graph edge.
3. **What an ADR says.** `checkZones(vault, files, project)`, `files` from
   the walk `doctor` already does: candidates by `isAdrPath`, behind a test
   for `protect:`. An `allow` resolves among names as git spells them, and
   as the disk does only for a file git does not track, never by
   `existsSync`: a disk that ignores case says yes to `wp-1`, and one that
   keeps NFD misses a name git keeps in NFC. An ADR the disk will not let
   it read is a warning of its own, zone or no zone. An epic is
   there when any file lies under its folder, as the rule has it, with or
   without `epic.md`. A `superseded` ADR is checked for one thing only,
   whether it can be read: when it cannot, the rule does not see its
   status either.
4. **Zones and tracked files.** One `git ls-files --stage -z` serves every
   check: an entry that covers nothing, one inside a submodule, an `allow`
   over the audit's own zone, zones that cannot apply, a folded collision
   under an entry, a path not valid UTF-8. Zones apply when the index holds
   a file of the vault, a submodule's own entry not counted; so an ignored
   vault, one in another repository and one never added read alike; an ADR
   git does not track as a file is told by itself. Both places are resolved
   by the system's own call, since git on Windows answers with the network
   name of a mapped drive. A zone's collisions are one finding, told by the
   strictest zone over them. With no candidate
   and no pin at or above the project git does not start. `zones.mjs`
   exports `vaultOf`, `PIN` and `ownPathsOf(tree)`, which `zonesOf` uses
   too.
5. **The previous release.** `git clone --shared` of this repository at
   `v0.17.0`, named and not computed: the next release knows both keys and
   would prove nothing. Without the tag the test fails in this
   repository's own CI, naming `fetch-depth: 0`, and is skipped elsewhere:
   a fork on GitHub gets no tags. Both workflows run `npm test`, so both
   get `fetch-depth: 0`. It holds this story's findings and the collisions
   against that release, not every finding: the rest may be reworded.

**Levels.**

| Finding | `accepted` | `proposed` |
|---|---|---|
| A candidate the reader cannot read, a bad `why` | issue | issue |
| An `allow` that names nothing, or a story the rule never looks at | issue | info |
| An entry that covers no tracked file or lies in a submodule, an `allow` over the own zone, zones or an ADR that cannot apply, a folded collision | warn | info |
| A tracked path not valid UTF-8 | warn | none |
| A malformed story `scope`, block form included | issue, at any story status | |
| A `scope:` that is a project's own field | info | |

**An upgrade adds nothing** to a project with neither key: every finding
stands behind one of them, behind the pin or behind an ADR that cannot be
read. One test counts the git processes (none), another holds the new
findings against the previous release's on one vault; at 7002213 the two
gave the same findings to the letter. Measured: 5 ms here without git, 50 ms with it, and
0.4 s over 100,000 tracked files and ten entries.

**Where.** In a git worktree: the installed `waypost` runs this checkout,
so a half-saved `doctor.mjs` would break every session.

## Acceptance Criteria

Each names items of the ADR's Acceptance, which stays the contract.

- [x] The `doctor` half of **Zones**, **Reader** and **The audit's own
      zone** holds, and of **Scale**: a tracked path that is not valid
      UTF-8 is a warning.
- [x] **Text**: a `why` with control, bidi, tag or variation characters is a
      `doctor` issue; what `doctor` prints is escaped.
- [x] **CLI**: `--touches a b` reports `b` as an error; `story scope add`
      previews, writes with `--write`, and leaves the session's claim as it
      was.
- [x] A `scope` in block form gets the finding block-form `guards` has.
- [x] **Compatibility**: the previous release's `doctor` on a fixture vault
      with `protect` and `scope` finds no issue, in CI and in the release
      workflow too.
- [x] On a vault without `protect` and `scope`, `doctor` gives the previous
      release's findings and starts no git process of its own for zones; its
      existing collision findings are unchanged.
- [x] An `allow` naming a story in either shape outside
      `stories/<stem>.md` is reported.
- [x] `story scope add` writes nothing when the frontmatter is broken, the
      `scope` cannot be read or the file changed since it was read.
- [x] `npm test` passes on Node 20, 22 and 24.
- [x] A critic pass on the code.

## Final Summary

`waypost doctor` reads zones and story scopes with the scope rule's own
reader, and `waypost story scope add` writes a scope only when it reads
back as one. A wrong zone or scope is therefore found before a command
refuses on it. A project with neither key gets no new finding.

- **Code:** `scripts/doctor-scope.mjs`, `scripts/story-scope.mjs`, the
  `scope add` mode in `bin/cli/artifacts.mjs`, and tags in both workflows.
- **Tests:** CI at 8175ab4 is green on Node 20, 22 and 24, where v0.17.0's
  `doctor` ran on the fixture vault and was not skipped. On macOS: 2896
  pass, 10 skipped. On Windows: the two test files of this story and a
  mapped drive, not the full suite.
- **Reviews:** a critic and a reviewer pass; what they found and what was
  left as it is stands in the Technical Notes.
- **Next:** nothing refuses yet. `waypost commit`, merge and the audit
  workflow are the epic's later stories.

## Technical Notes

- `bin/cli/artifacts.mjs` ends every `story` mode with `claimForStory`,
  which releases the claim for any mode but `plan`: `scope add` must skip
  it.
- **Compatibility** needs the previous release's tag, and CI checks out
  without tags: `fetch-depth: 0`, which the ADR puts in the adoption
  commit, comes forward here.
- This repository already holds a candidate, the scope ADR itself, at
  `proposed`: `doctor` here starts git, and says nothing.
- Only the bound vault is checked, while the rule reads the whole
  repository: a clean `doctor` does not prove there are no zones.
  `docs/how-it-works.md` says so.
- What `doctor` prints of zones is escaped, so a Cyrillic path prints as
  `\u{…}`: the ADR's contract, against look-alike letters.
- The critic pass on the code (2026-12-24) found one blocker, a block-form
  `scope` with a blank line under the key read as none and written over,
  and eight lesser defects. All nine are fixed.
- The mapped drive, run on the Windows 11 VM (2026-12-24, Node 24.19, git
  2.55): git names the repository `//Mac/…`, `realpathSync` keeps the drive
  letter and `realpathSync.native` answers as git does. Through a mapped
  drive and through `subst` 7002213 said that zones do not apply; 4449989
  reads the zone there and by the network name alike. `doctor-scope` and
  `story-scope` tests pass there, 34 of 34.
- The reviewer pass (2026-12-24) found no blocker and two false issues: a
  project's own `scope` object with a nested or quoted `why`, and an ADR in a
  folder git spells other than `adr`. Both are fixed, with a test each. A
  `scope` key in quotes, or with a space before its colon, is refused too: a
  second line under the same name would have shadowed it.
- Left as they are: `story-f.md` beside `story-f/README.md` in one epic, where
  `<epic>/<stem>` names the folder and the preview shows which file; a
  story reached through a symlink, which passes the team gate, for `story
  plan` as well; a `touches` path that covers no file, which a story may be
  about to create; a project's own `scope` written twice in one story, an
  issue, since no reader of YAML takes it either.
- In the ADR, aligned with step 2 and step 5: `story-section.mjs` and
  `core.mjs` need no change, and the previous release is a shared clone,
  not a `git worktree` in the `.git` every session uses.
- A story at `epics/<id>/story-*.md`, outside `stories/`, never satisfies
  an `allow` (§3); `doctor` says so.

## Dependencies

- Blocked by "The scope rule in its audit closure, checked by an oracle over random histories".
- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) (ADR, proposed).

## Attachments

- None.

---

*Last updated: 2026-12-24*
