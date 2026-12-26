---
type: story
id: "story-the-scope-rule-its-closure-waypost-commit-and-scope-check"
epic: "WP-26"
title: "waypost commit, merge and scope check refuse on the scope rule"
status: in-progress
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-24
external_refs: {}
tags: []
code_refs: ["scripts/scope.mjs", "scripts/commit-scope.mjs", "scripts/story-ref.mjs", "scripts/commit.mjs", "scripts/audit/rule.mjs", "scripts/audit/zones.mjs", "scripts/audit/trailers.mjs", "scripts/doctor-scope.mjs", "bin/waypost.mjs", "bin/cli/help.mjs", "agents/reviewer.md", "docs/cli-reference.md", "docs/how-it-works.md", "tests/scope-cli.test.mjs", "tests/scope-commit.test.mjs", "tests/scope-merge.test.mjs", "tests/helpers/scope-checkout.mjs", "tests/commits.test.mjs", "scripts/brief.mjs", "scripts/diff-refs.mjs"]
specs: []
blocked_by: ["WP-26/story-the-scope-rule-in-its-audit-closure-checked-by-an-oracle-over-random-histories", "WP-26/story-doctor-checks-zones-and-story-scopes-and-waypost-story-scope-add-writes-one"]
started_at: "2026-12-24T15:55:18.222Z"
closed_at: null
plan_updated_at: "2026-12-24T15:55:18.222Z"
---

# waypost commit, merge and scope check refuse on the scope rule

| Field | Value |
|---|---|
| **Epic** | [WP-26](../epic.md) |
| **Status** | in-progress |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

An agent working in a repository with protected zones is told before it
edits a zone path, and `waypost commit` and `waypost merge` refuse to
commit one without a basis. This story puts the closure's rule behind the
local commands, as the scope ADR decides in §4 (the message) and §5
(entry points).

Split on 2026-12-22 from a larger story: the rule is in "The scope rule in its audit closure, checked by an oracle over random histories", `doctor` and
`story scope add` in "Doctor checks zones and story scopes, and waypost story scope add writes one". Out of it too, in "The audit
workflow and the signing recipes as code, with a test per invariant":
`scope-audit.yml`, `pin.mjs`, the owner's review, signatures and the
recipes; and in later stories the hook and recovery. Without a required
check the local refusal is a guard against a wandering agent, not a
guarantee.

## Decomposition

Each step is a commit with its tests, and `main` works after each.

- [x] 1. `waypost scope check` and `waypost scope audit --range`, over the
      local bases and the local verdict (§5). `commit` is not touched.
- [x] 2. `scripts/commit.mjs` made ready: the changes below that hold with
      and without zones.
- [x] 3. `waypost commit` with zones: judged before `git commit`, checked
      after it. From here this repository is judged.
- [x] 4. `waypost merge` with zones: a refusal that leaves the merge in
      progress and prints the restore command. Lands together with step 3,
      after the owner and the live sessions are told.
- [ ] 5. `agents/reviewer.md` and its rendered copies, the docs, the ADR
      aligned with the code; a critic and a reviewer pass.

## Implementation Plan

From a `waypost-planner` pass at 2ca91c7, checked against the code and in
throwaway repositories.

**One rule.** The commit to come is written as a commit object no ref
names (`write-tree`, then `commit-tree` with the real parents and the
assembled message), and the closure's `judge` reads it as it reads any
other. There is no local copy of the rule, and git's own cleanup removes
the object.

**Three modules.** `scripts/scope.mjs`: the bases, the zones over them, the
verdict, the words of a refusal, and the two `scope` commands.
`scripts/commit-scope.mjs`: what only `commit` and `merge` need. It gets
`git` passed in and does not import `commit.mjs`. `scripts/story-ref.mjs`:
`storyRef`, out of `commit.mjs`, since `scope check` needs it and
`commit.mjs` now imports `scope.mjs`; a circle there hangs `scope check`.

**In the closure**, a few lines: `changedPaths` is exported; `judge` takes
the `zones` of several bases, since §5 wants their union, and `zonesOf`
names its zones, of which the union is made.

1. **`scope check`, `scope audit`.** `localBases(git, parents)`: the remote
   default refs, their merge bases with the parents, the maximal ones; the
   first parent when there is none. `zonesAt(history, bases)`: the union,
   each zone's `allow` asked of the base it came from, and the zones of
   `proposed` ADRs apart, for the notes. `localVerdict(…)`: `judge` against
   each base, the best one kept, refusals split into what the commit touches
   and what it does not. A directory above a zone is `protected`: an edit
   under it may be one of the zone. `--keys` is exit 2 until signatures are
   checked. In `bin/waypost.mjs`, 18 bytes under its ceiling, the lines that
   only pass their arguments on become one.
2. **`commit.mjs` made ready.** `stage()` asks git once about names already
   staged as deletions, not four times for each (30 deletions took 137
   processes): `ls-files --error-unmatch --with-tree=HEAD` says whether every
   name is known, and a listing gives the files left to add. The `:!` and
   `:(literal)` pathspecs go with `--no-literal-pathspecs`:
   `GIT_LITERAL_PATHSPECS` made `--all` and `--only` fail, and it still says
   how the caller's own paths are read. `git()` reads all of the output: node
   cuts it at 1 MiB, and the lease check would pass over the rest. `waypost
   log`, `brief` and `diff-refs` ask `git log` for `--no-show-signature`:
   signed commits become usual with fence commits. `composeMessage` starts a
   new paragraph after one that begins indented and drops blank lines on top:
   git read none of the trailers there, in any repository. A status for
   `die` comes with step 3, its first user.
3. **`commit` with zones**, between the lease check and the team gate, since
   an exit inside the gate would keep its lock.
   - The tree: with paths, a new index from `read-tree HEAD` and
     `update-index --add --remove --replace -z --stdin` over the staged
     list; in every other mode, a merge, cherry-pick, revert or rebase in
     progress included, `write-tree` of the scratch index. An index with
     unmerged entries is not judged: `git commit` refuses it in its own
     words.
   - No candidate and no pin in the bases or the tree: today's code runs as
     it is.
   - The story is `--story`, else the session's own live claim. A claim on
     a story that is done in the base is left out, with a note.
   - The message is refused when its `Waypost-*` trailers are not exactly
     the composed ones, or an author's line begins with `Waypost-Scope-…:`.
   - A refusal exits 4, `--dry-run` as well; the real index is as it was.
     `--force` is for claims and leases and opens no zone.
   - Afterwards, by the id git printed: equal tree, first parent and
     trailers pass; anything else is judged again, and a refusal exits 4
     with the id and leaves the commit in place. Git names the branch `HEAD`
     is on after the hooks, so a hook that switches it ends as a summary
     that does not match: exit 4.
4. **`merge` with zones.** `--story` and `--task` are resolved before `git
   merge` and forwarded, in every repository: today they are dropped without
   a word. A story it does not know, or one another live session claims, is
   refused before there is a merge.
   - The merged commits are named by what `MERGE_HEAD` peels to: it holds an
     annotated tag's own id, over which `commit-tree` failed and the check
     would have warned and let the merge through.
   - The restore file lists the refused paths, but not one a fence commit
     signed: putting it back would undo the owner's decision. The rest
     differ from the base, so the base or the index holds each: one path in
     neither would make git restore none.
   - A merge that leaves our side as it was is committed, in every
     repository: after the restore that can be all that is left, and
     `commit` ended in "nothing staged" with the merge in progress.
   - `--dry-run`, which `merge` ignored and merged for real, makes the merge
     out of objects alone (`git merge-tree`, git 2.38) and asks `git read-tree
     -n` whether the checkout would let it in; then the same checks as for the
     real one run over a scratch index. An option `merge` does not take is
     refused, and `--force` is forwarded: the claim it passes before the merge
     would otherwise stop the commit after it.
5. **The ADR**, still `proposed`, is aligned where it says two things or
   nothing: "cached" discovery is dropped (reading a tree's candidates
   takes under 0.1 s here); a commit under another first parent is judged, not refused
   unread; an amended commit is judged against the local bases; the exit
   code of `--dry-run`; an evaluation that cannot run.

**When the check itself cannot run** (git fails, the history is cut):
a loud warning, and the commit goes on. The ADR says so for a missing blob;
there is no local override, and a refusal would send the agent to plain git,
past the leases and the trailers as well. CI decides.

**Cost.** 43 git processes on a refusal and 52 on a pass, the same for 1 and
for 30 zone paths; about 0.75 s more for a commit here, and 0.3 s more in a
repository without zones, where the bases and the candidates of two trees are
read to find that out.

**Tests** share one repository for each file and fake the remotes with
`update-ref`; CI is at 31 of its 40 minutes, and they should add about one.
Git processes are counted by a shim on `PATH`.

**Not built:** amend, `--json`, a discovery cache, an override, signature
checks, the hook.

## Acceptance Criteria

Each names items of the ADR's Acceptance; the list there is the contract
and is not repeated here.

- [ ] **No zones**: `waypost commit` and `waypost merge` give the same
      commits, trailers, hooks and index as before.
- [ ] **Local base**, **Local verdict**, **`commit` with zones**, **`commit`
      modes**, **`merge`** and **Messages** hold; a refusal exits 4 before
      `git commit` with the real index unchanged.
- [ ] The commands' half of **Zones**, **Story** (a missing claim names
      `--story`) and **Trailer keys** holds.
- [ ] **The audit's own zone** holds locally, in `commit` and `scope check`.
- [ ] A zone of a `proposed` ADR refuses nothing: `commit` and `scope check`
      say what it would refuse, as a note.
- [ ] **Text**: printed ids, paths and `why` are escaped.
- [ ] **CLI**: `scope check` exits 0, 2, 3 and 4 as the ADR says;
      `scope audit --keys` never passes while signatures are not verified.
- [ ] **Scale**: the number of git processes a command starts does not grow
      with the number of zone paths; a path that is not valid UTF-8 is
      named in a refusal and in `scope check` once, as "lies in every zone".
- [ ] `npm test` passes on Node 20, 22 and 24.
- [ ] A critic pass on the code.

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

- **This repository is judged from the day this lands.** The scope ADR
  itself holds `protect`, and any candidate, `proposed` or not, puts
  `waypost commit` on the path with zones (§5): the story comes from the
  claim, and `Waypost-*` trailers written by hand in `-m` are refused. No path is
  refused while no zone is active; accepting that ADR is then a fence
  crossing. Tell the owner before it lands.
- The installed `waypost` runs this checkout, so a half-saved edit of
  `scripts/commit.mjs` breaks every session: work in a worktree, and land
  `scripts/scope.mjs` before `commit.mjs` imports it.
- `bin/waypost.mjs` has a 14,000-byte ceiling in `tests/harness.test.mjs`
  and is at 13,666 since step 1.
- `git()` in `scripts/commit.mjs` has a 20-second timeout and `die()` exits
  1; `merge` drops `--story` and `--task`; the last line prints `HEAD`, not
  the commit git reported. All four change where zones apply.
- From step 3 a session's claim puts `Waypost-Story` on each of its commits
  here, `waypost sessions --release` or another `--story` avoiding it, and
  a `waypost commit` that accepts an ADR with `protect` is refused.
- CI runs `ubuntu-latest` only: items the ADR marks "on Windows" wait for
  the Windows VM and the runbook of the audit workflow's story.

## Dependencies

- Blocked by "The scope rule in its audit closure, checked by an oracle over random histories" and
  "Doctor checks zones and story scopes, and waypost story scope add writes one".
- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) (ADR, proposed). It stays
  `proposed` until this epic's stories are done, so this story names no
  spec.

## Attachments

- None.

---

*Last updated: 2026-12-24*
