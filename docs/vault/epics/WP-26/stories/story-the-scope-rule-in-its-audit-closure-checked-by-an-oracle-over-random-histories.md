---
type: story
id: "story-the-scope-rule-in-its-audit-closure-checked-by-an-oracle-over-random-histories"
epic: "WP-26"
title: "The scope rule in its audit closure, checked by an oracle over random histories"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-23
external_refs: {}
tags: []
code_refs: ["scripts/audit", "scripts/lib-frontmatter.mjs", "tests/scope-text.test.mjs", "tests/scope-closure.test.mjs", "tests/scope-reader.test.mjs", "tests/scope-rule.test.mjs", "tests/scope-oracle.test.mjs", "tests/scope-history.test.mjs", "tests/scope-history-trees.test.mjs", "tests/scope-history-oracle.test.mjs", "tests/lib-frontmatter.test.mjs", "tests/lib-node-index.test.mjs", "tests/lib-vault-facts.test.mjs", "tests/helpers/scope-repo.mjs", "tests/helpers/closure-lint.mjs", "tests/helpers/random.mjs", "tests/helpers/scope-memory.mjs", "tests/helpers/scope-oracle.mjs"]
specs: []
started_at: "2026-12-21T22:59:29.268Z"
closed_at: "2026-12-23T01:04:42.690Z"
plan_updated_at: "2026-12-21T22:59:29.268Z"
---

# The scope rule in its audit closure, checked by an oracle over random histories

| Field | Value |
|---|---|
| **Epic** | [WP-26](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

The scope rule as one function in the audit closure `scripts/audit/`,
with everything it reads by: the fold, the strict reader of `protect`,
the candidates and zones of a revision, the isolated trailer parser and
the git plumbing (scope ADR §2, §3 and the parser of §4). An oracle — a
brute-force reference stated as intent — judges random small histories
beside it before any command uses the rule.

No command changes here. "Doctor checks zones and story scopes, and waypost story scope add writes one" and "waypost commit, merge and scope check refuse on the scope rule"
build on it; signatures, `pin.mjs` and the review belong to "The audit
workflow and the signing recipes as code, with a test per invariant".

## Decomposition

- [x] `text.mjs` and `fold.mjs`, with the closure lint from the first file.
- [x] `frontmatter.mjs` and `reader.mjs`: the scalar step with the
      bracket-aware cut, the strict reader, tightening or crossing.
- [x] `forms.mjs`, `zones.mjs` and `rule.mjs`, on in-memory histories.
- [x] The oracle, with deliberately broken rules it must catch.
- [x] `git.mjs`, `trailers.mjs` and `history.mjs`: the same histories
      through real git.
- [x] `scripts/lib-frontmatter.mjs` imports the scalar step; the test that
      no copy of the rule exists outside the closure.

## Implementation Plan

Contracts: the scope ADR's §2, §3 ("The rule", "The freshness check", "the
audit closure") and §4 ("One trailer parser", "The single-line set",
"Escaping of diff lines"). Imports run one way, and nothing here imports
from outside `scripts/audit/`:

| `scripts/audit/` | Holds | Imports |
|---|---|---|
| `text.mjs` | the single-line set, the escaper | - |
| `fold.mjs` | the fold, a path's text, the prefix match and shape | text |
| `frontmatter.mjs` | the scalar step with the bracket-aware cut, the frontmatter region | - |
| `reader.mjs` | the strict reader, tightening or crossing | text, fold, frontmatter |
| `forms.mjs` | the story a commit names, the forms of the owner's trailers | - |
| `zones.mjs` | candidates, zones, the audit's own zone, exempt paths, stories | fold, frontmatter, reader |
| `rule.mjs` | the rule over a history object, with a seam for signatures | forms, reader, zones |
| `git.mjs` | the one `child_process` module | text |
| `trailers.mjs` | the isolated parser in batches | git |
| `history.mjs` | the history object read from git | trailers |

`rule.mjs` never imports git: the oracle judges thousands of in-memory
histories, and a sample of about 100-150 goes through real git (about
0.15 s each). A path is carried as its bytes, one character per byte.

Steps, one commit each:

1. `text.mjs`, `fold.mjs`; `tests/scope-text.test.mjs`,
   `tests/scope-closure.test.mjs` with the lint in
   `tests/helpers/closure-lint.mjs`.
2. `frontmatter.mjs`, `reader.mjs`; `tests/scope-reader.test.mjs`.
3. `forms.mjs`, `zones.mjs`, `rule.mjs`; `tests/scope-rule.test.mjs`, the
   ADR's named cases on the in-memory histories of
   `tests/helpers/scope-memory.mjs`.
4. `tests/scope-oracle.test.mjs`: the brute-force reference, fixed seeds,
   broken rules it must catch, a floor on histories that pass.
5. `git.mjs`, `trailers.mjs`, `history.mjs`; `tests/helpers/scope-repo.mjs`,
   `tests/scope-history.test.mjs`: Plumbing, byte paths, the parser's
   isolation, Scale; `tests/scope-history-oracle.test.mjs`, a file of its
   own because it is slow: 100 of the oracle's histories through git.
6. `scripts/lib-frontmatter.mjs` imports the scalar step; the three purity
   allowlists and the test against a second copy.

A module stays under 16 KB, 24 KB at most (the source-size rule of WP-21).

## Acceptance Criteria

Each names items of the ADR's Acceptance, which stays the contract. What
needs a signature or the rendered review belongs to the audit workflow's
story.

- [x] **Reader** (both items), **Fold**, **Classification** and **Parser**
      hold. — evidence: tests/scope-reader.test.mjs#"the reader and doctor's parser read one status"
- [x] **Rule (i)**, **Rule against merges**, **Fences**, **After a fence
      commit**, **Decisions over several candidates**, **Fence commits and
      (i)**, **Signers `C(q)`**, **Decisions whole** and **Plumbing** hold,
      on the forms of the trailers alone. — evidence: tests/scope-rule.test.mjs#"a decision over several candidates is kept whole"
- [x] **Approvals** hold except where a signature or `--repository`
      decides, and the freshness check agrees with the step-by-step check
      on random histories. — evidence: tests/scope-history-trees.test.mjs#"freshness through git is freshness step by step"
- [x] The rule's half of **Zones**, **Story**, **Trailer keys**, **The
      audit's own zone** and **Scale** holds. — evidence: tests/scope-rule.test.mjs#"the audit's own zone holds without an ADR, and no ADR opens it"
- [x] **Invariant oracle**: no random history passes the rule against the
      brute-force reference, and each deliberately broken rule is caught. — evidence: tests/scope-oracle.test.mjs#"whenever the rule passes, the owner's intent holds"
- [x] The closure lint passes on every file of `scripts/audit/` and fails
      on each seeded violation; a test fails on a second copy of the rule. — evidence: tests/scope-closure.test.mjs#"the closure lint catches each seeded violation"
- [x] `npm test` passes on Node 20, 22 and 24 — evidence: https://github.com/Fryva/waypost/actions/runs/51178889434
- [x] A critic pass on the code. — evidence: four, in the Technical Notes

## Final Summary

**What changed.**
- `scripts/audit/` holds the scope rule as one function, `judge`, with all
  it reads by: the fold, the strict reader of `protect`, the zones, git's
  trailer parser and the history read from git. It imports nothing outside
  itself, and a lint in the tests keeps it so.
- `scripts/lib-frontmatter.mjs` takes a scalar's meaning from the closure,
  so `doctor` and the rule read one status.
- Nothing calls the rule yet: `waypost commit`, `waypost merge` and
  `doctor` get it in this epic's next stories, so no project is judged.

**Tests.**
- A brute-force reference over 6,000 random histories, in both directions,
  catches each of 21 broken rules; 100 histories get one verdict in memory
  and through git.
- `npm test` and `doctor --vault` on Node 20, 22 and 24 on Linux (CI on
  f55fc5f), the full suite on Node 25 on macOS (828f348), and the audit's
  own tests on the Windows VM on Node 24.

**Reviews.** Four critic passes on the code and one reviewer pass against
the criteria. The Windows run found the last fault: git there refuses `NUL`
as a configuration file.

**Risks and follow-ups.**
- Not run: the full suite on Windows, and Node 20 and 22 there.
- The limits of time and memory on very large ranges are in the Technical
  Notes, with what the next stories must know of `judge`.

## Technical Notes

- The CLI will import `rule.mjs`, never the entry `scope-audit.mjs`: with
  `import.meta` forbidden the entry has no main guard, so importing it
  would run it.
- No JSON import attributes in what the CLI imports: `engines` is
  `>=20`, and Node 20.9 reads them as a syntax error.
- The last step touches three purity allowlists
  (`tests/lib-frontmatter.test.mjs`, `tests/lib-node-index.test.mjs`,
  `tests/lib-vault-facts.test.mjs`). The planner saw them fail on Node 22
  and 24 while passing on 25: run them on 22 or 24. The "waypost who names
  who holds a path…" story edits the first too, so that step waits for its
  commit or goes through a worktree.
- 2026-12-22, the oracle's first finding: a signature whose base was older
  than a zone's acceptance could lift that zone, because the rule never
  asked for the freshness of a file the signature does not carry and read
  the silence as fresh. Now a signature settles only what it carries, and
  what was not asked is stale.
- 2026-12-22, four critic passes on the code, the last two on fixes:
  *accept with fixes*, all taken, with a test each; the ADR's revision 97
  holds what changed in it. Left as they are: the time of a freshness
  check grows with commits times judged paths (8 s for 200 commits and
  1,900 paths). A run holds the trees of the base and the head, so a pull
  request adding hundreds of thousands of paths from a few shared subtrees
  may exhaust a later run's memory; the pull request that removes them
  still passes. The walk over a range's trees holds one level at a time:
  505 MB for a flat folder of 2,000 files changed by 1,000 commits.
- 2026-12-23, a reviewer pass against the criteria at 828f348: no wrong
  verdict in the code. Eight sentences of the Acceptance were held by no
  test; each has one now, seen to fail on its broken rule. The check that
  a clone is complete took time quadratic in the range (2 s for 10,000
  commits), now linear.
- 2026-12-23, CI on 0d85f0d (Linux): `npm test` passes on Node 20 (2818),
  22 and 24 (2822 each), 0 failed. The run itself was red on its next step,
  `doctor --vault`: the code map lacked this story's last `code_refs`, and
  an ADR that two links name was not committed. f3c2ff1 brings both.
- 2026-12-23, the Windows VM (Node 24.19, git 2.55, NTFS, `core.autocrlf`
  on), a clone of f55fc5f: every range with a trailer failed, because git
  for Windows refuses `NUL` as a configuration file. With `/dev/null` on
  every system the audit's eight test files and the three `lib-*` pass
  there. The full `npm test` was not run on Windows.
- For the next stories: `recipes/` and a `pin.mjs` that starts git itself
  need words of their own in the closure lint, which today takes modules
  alone and one spawner; `judge` trusts its caller that `base` is an
  ancestor of `head`, and takes the zones of one base, while §5 "Local
  base" wants the union over several.
- Never commit an `adr/*.md` fixture that holds `protect`: it is a live
  candidate in this repository. Tests build theirs in a temporary one.

## Dependencies

- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) (ADR, proposed). It stays
  `proposed` until this epic's stories are done, so this story names no
  spec.
- Nothing blocks it.

## Attachments

- None.

---

*Last updated: 2026-12-23*
