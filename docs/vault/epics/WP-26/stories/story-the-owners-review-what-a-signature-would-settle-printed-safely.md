---
type: story
id: "story-the-owners-review-what-a-signature-would-settle-printed-safely"
epic: "WP-26"
title: "The owner's review: what a signature would settle, printed safely"
status: in-progress
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-27
updated: 2026-12-28
external_refs: {}
tags: []
code_refs: ["scripts/audit/rule.mjs", "scripts/audit/history.mjs", "scripts/audit/text.mjs", "scripts/audit/zones.mjs", "scripts/audit/reader.mjs", "scripts/scope.mjs", "scripts/commit-scope.mjs", "scripts/story-scope.mjs", "scripts/doctor-scope.mjs", "tests/scope-history.test.mjs", "tests/scope-text.test.mjs", "tests/scope-reader.test.mjs", "tests/scope-cli.test.mjs", "tests/story-scope.test.mjs", "tests/doctor-scope.test.mjs", "tests/helpers/scope-memory.mjs", "tests/helpers/scope-oracle.mjs", "tests/helpers/closure-lint.mjs", "docs/how-it-works.md", "docs/cli-reference.md", "scripts/audit/review.mjs", "scripts/audit/diff.mjs", "scripts/audit/landed.mjs", "scripts/audit/scope-audit.mjs", "tests/scope-review.test.mjs", "tests/helpers/scope-review-lines.mjs", "tests/scope-review-output.test.mjs", "tests/helpers/scope-repo.mjs", "scripts/audit/fold.mjs", "scripts/audit/frontmatter.mjs", "tests/scope-commit.test.mjs", "tests/scope-history-trees.test.mjs", "tests/scope-merge.test.mjs", "tests/scope-oracle.test.mjs", "tests/scope-rule.test.mjs"]
specs: []
blocked_by: ["WP-26/story-signatures-in-the-scope-audit-key-lines-shared-vectors-and-scope-audit-keys"]
started_at: "2026-12-28T09:04:24.012Z"
closed_at: null
plan_updated_at: "2026-12-28T09:04:24.012Z"
---

# The owner's review: what a signature would settle, printed safely

| Field | Value |
|---|---|
| **Epic** | [WP-26](../epic.md) |
| **Status** | in-progress |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Before the owner signs, they read what the signature would settle: which
zones, whose commits, what a fence opens. This story makes that review and
prints it so that nothing in a file, a name or a message can act on the
owner's terminal, together with the audit's entry point `scope-audit.mjs`,
which the workflow of the next story starts (scope ADR §3 and §4).

## Decomposition

Four commits, and `main` works after each.

- [x] 1. ADR revision 100, text alone: the lines of the review, the reasons
      of `refused`, the line for a file too large to show; then a critic pass
      on it, before any code. The owner approves the text.
- [x] 2. What the review needs of the closure, with no verdict changed.
- [x] 3. The review as a function: what a signature on `h` would settle,
      printed safely, and what has landed already.
- [x] 4. The entry point `scope-audit.mjs`, `waypost scope audit` naming what
      has landed, docs; a critic and a reviewer pass.

## Implementation Plan

The contract is the ADR; no spec covers the story. Work in a git worktree:
the installed `waypost` runs from the main checkout. The planner's pass
(2026-12-28) built a throwaway prototype, about 260 lines; the numbers here
are its own.

**1. ADR revision 100** (§4, "What the review holds" and "The owner-safe
form"; Acceptance). Every line of the body is one of a closed list, in one
order for both kinds: `paths`, `other`, `warning`, `file` with its hunks or
`unshown`, `decides` with `entry`, `approves`, `leaves`, `verdict`, the
warnings again, `sign`; `repair` where nothing can be signed; or `refused
<reason>` alone. A line of ours begins with a lower-case letter, a line of a
diff never does. It is written and has had two
critic passes, and the owner approved the text (2026-12-28). The owner's two
answers go in: a file over 1 MiB, or a change that long once escaped, is an
`unshown` line and one `[y/N]` of its own; `scope show` is not built.

**2. The closure.** `rule.mjs`: `weigh()` is `judge()` with its body as it
is, giving back what it finds on its way, the fence commits included;
`judge` stays as its refusals, so the oracle's test stands unedited.
`text.mjs`: quoting, and a faster escaper. `zones.mjs`: the words on a zone,
moved from `scripts/scope.mjs`, with quotes that hold and a `why` cut at 160
characters; `waypost commit`, `scope check`, `doctor` and the reader of a
story's `scope` gain the quotes too. `history.mjs`: a commit's tree.

**3. The review.** `review.mjs` gives a verdict and the lines, `diff.mjs` the
changes of files by blob id, `landed.mjs` the commit a squash has landed
already. The property test: over 1,500 of the oracle's random histories the
offered signature is added as a real commit, and what is left must be what
the review said, and every line one of the ADR's list, in its order
(`scope-review-lines.mjs`, which the tests over real git use too). A review
stops as soon as it passes 64 MiB (R5).

**4. The entry.** `scope-audit.mjs --base --head --keys --repository`: exit
0, 2 or 4 with the body on stdout; any other exit with none, the reason on
stderr. Then the docs, the changelog and both passes.

**The border.** The workflow story writes the header, `end` and the verdict
file, and has R2, R4 and R6, and the warning about a changed `url` in the
pin, which needs the pin's reader. The recipes read `sign`, `unshown` and `refused`
(S2, S4, S8). The live runbook has GitHub, Windows and `doctor` on the
approval pull request. The ADR's Acceptance marks the clauses that move.

**Left out, with the reason in the ADR:** the classes "moved" and
"superseded", which the statuses and the entries show; diffs in a run that
passed or that nobody can sign.

## Acceptance Criteria

Each names items of the ADR's Acceptance, which stays the contract.

- [ ] **What a fence review shows**, **Summary**, **Owner-safe output**,
      **Output**, **Squash follow-up**, **Audit** and the printed half of
      **Text** hold, the parts of **Approvals** that a pull request decides,
      and of **Scale** the review's line for a path that is not valid UTF-8.
- [ ] A property test: over the oracle's random histories, adding the
      signature the review offers settles what the review says it settles.
- [ ] R5 holds, by a test named by its number.
- [ ] `npm test` passes on Node 20, 22 and 24.
- [ ] A critic pass on the grammar and on the code.

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

- The owner decided on 2026-12-28: a file over 1 MiB gets a "not shown" line
  and a `[y/N]` of its own in place of typing its name, which the agent
  chooses and a terminal may not take whole; `scope show` is dropped.
- The prototype settled as offered on 42,470 pairs of 3,000 random histories;
  2,006 of them needed an approval after the fence.
- A line of the audit's cannot be forged, a row of a screen can: `less`
  folds a long line and an agent pads it. The recipe answers that with
  numbered rows (S8); the body does not wrap its lines.
- The plumbing `diff-tree` reads one setting of the user's,
  `diff.suppressBlankEmpty`; it is set by `-c`, and the lint's list of git
  settings gains it. `git diff` stops on a missing `diff.orderFile`, so it is
  not used.
- Split a patch at the bytes of LF: `^` with the flag `m` also matches after
  CR and U+2028. Write the body as UTF-8: as latin1, U+010A becomes LF.
- A signature that gives no answer is outside the `try` that turns a bad file
  of keys into exit 2.
- Two kinds of cost. What a push costs its own run is the author's own loss,
  and the limit on a run's time is the workflow's. What has landed costs every
  later run, and a limit would only turn that into a lock, so nothing that
  lands without a signature may take more than work in proportion to its size.
  An accepted ADR takes more zones, paths and names that way. The critic
  landed four such things: folders without a file, a few trees naming one
  another, which gave every later run over 500 MB of names and no answer; a
  long run of combining marks in a path, of which `normalize` takes the
  square; thousands of zones on one another; a note of 20 MB under `adr/`.
- So the base's folders are read once each by their ids; a long run of marks is
  ordered by our own code, the same as NFD; a set of zones is one more zone on
  another set, never a copy; a zone is asked about a story once; the stories
  are read at once; and a pair of files is compared once however many names it
  has. A tree over 2,048 folders deep ends the run that brings it.
- The body is written by `writeSync` until all of it is out: `process.stdout`
  does not notice a file that takes only a part, and the exit status said
  "passed" over a cut review.
- `.github/workflows` is compared by its id, as the ADR says, not by the
  files that change: an empty folder in it changes the id alone.
- Two vaults one in another may make one file a derived view of the inner and
  an ADR of the outer. Such a decision is shown by `decides` and `entry`, and
  the file itself by an `other` line, as the ADR has it for a view.
- `scope-audit.mjs` has no guard for being imported, since `import.meta` is
  forbidden in the closure: its tests start it as a program.
- Every letter outside ASCII prints as `\u{…}` (decided in the ADR), so the
  body of an ADR in Russian cannot be read in the review.

## Dependencies

- Blocked by "Signatures in the scope audit: key lines, shared vectors and
  scope audit --keys".
- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) (ADR, proposed).

## Attachments

- None.

---

*Last updated: 2026-12-28*
