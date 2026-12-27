---
type: story
id: "story-the-scope-rule-its-closure-waypost-commit-and-scope-check"
epic: "WP-26"
title: "waypost commit, merge and scope check refuse on the scope rule"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-26
external_refs: {}
tags: []
code_refs: ["scripts/scope.mjs", "scripts/commit-scope.mjs", "scripts/story-ref.mjs", "scripts/commit.mjs", "scripts/audit/rule.mjs", "scripts/audit/zones.mjs", "scripts/audit/history.mjs", "scripts/doctor-scope.mjs", "scripts/team-legacy.mjs", "bin/waypost.mjs", "bin/cli/help.mjs", "agents/reviewer.md", "docs/cli-reference.md", "docs/how-it-works.md", "tests/scope-cli.test.mjs", "tests/scope-commit.test.mjs", "tests/scope-merge.test.mjs", "tests/scope-history.test.mjs", "tests/helpers/scope-checkout.mjs", "tests/helpers/scope-repo.mjs", "tests/commits.test.mjs", "tests/team-cli.test.mjs", "scripts/brief.mjs", "scripts/diff-refs.mjs"]
specs: []
blocked_by: ["WP-26/story-the-scope-rule-in-its-audit-closure-checked-by-an-oracle-over-random-histories", "WP-26/story-doctor-checks-zones-and-story-scopes-and-waypost-story-scope-add-writes-one"]
started_at: "2026-12-24T15:55:18.222Z"
closed_at: "2026-12-26T09:38:01.974Z"
plan_updated_at: "2026-12-24T15:55:18.222Z"
---

# waypost commit, merge and scope check refuse on the scope rule

| Field | Value |
|---|---|
| **Epic** | [WP-26](../epic.md) |
| **Status** | done |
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
- [x] 5. `agents/reviewer.md` and its rendered copies, the docs, the ADR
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
   - The tree: with paths, a new index from `read-tree HEAD` and the
     entries of the scratch index for the staged list (`update-index
     --index-info`: over the working tree it stops at a path behind a folder
     that became a link, and left the whole commit unjudged); in every other mode, a merge, cherry-pick, revert or rebase in
     progress included, `write-tree` of the scratch index. An index with
     unmerged entries is not judged: `git commit` refuses it in its own
     words.
   - No candidate and no pin in the bases or the tree: today's code runs as
     it is.
   - The story is `--story`, else the session's own live claim. A claim on
     a story that is done in the base, that a team works on (the team gate
     refuses an ordinary commit naming it) or that the vault does not have is
     left out, with a note.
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
     signed, since putting it back would undo the owner's decision, nor what
     lies in a folder that the base has as a file: one path git cannot find
     makes it restore none. A path that no parent of the merge changed may be
     what another session staged meanwhile: it gets a command that unstages it
     and leaves its text.
   - What puts a path back to the base passes the rule, so a commit or a merge
     that undoes a zone change of this side, not on a remote yet, says whose;
     the same for an ADR, where undoing or redoing the change is a fence crossing.
   - A merge that stops, for whatever reason, ends with the command that
     finishes it, its `--story` and `--task` included.
   - A merge that leaves our side as it was is committed, in every
     repository: after the restore that can be all that is left, and
     `commit` ended in "nothing staged" with the merge in progress.
   - `--dry-run`, which `merge` ignored and merged for real, makes the merge
     out of objects alone (`git merge-tree`, git 2.38) and asks `git read-tree
     -n` whether the checkout would let it in; then the same checks as for the
     real one run over a scratch index. An option `merge` does not take is
     refused, and `--force` is forwarded: the claim it passes before the merge
     would otherwise stop the commit after it.
5. **The reviewer role** asks `scope check` about every path of the diff and
   `scope audit` about commits already made; its report names the zones
   touched. **The ADR**, still `proposed`, is aligned where it says two things or
   nothing (its revision 98): "cached" discovery is dropped (reading a tree's candidates
   takes under 0.1 s here); a commit under another first parent is judged, not refused
   unread; an amended commit is judged against the local bases; the exit
   code of `--dry-run`; an evaluation that cannot run; the flags of `merge`.

**When the check itself cannot run** (git fails, the history is cut):
a loud warning, and the commit goes on. The ADR says so for a missing blob;
there is no local override, and a refusal would send the agent to plain git,
past the leases and the trailers as well. CI decides.

**Cost.** 44 git processes on a refusal and 53 on a pass, the same for 1 and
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

- [x] **No zones**: `waypost commit` and `waypost merge` give the same
      commits, trailers, hooks and index as before. — evidence: tests/scope-commit.test.mjs#"without a zone a commit is as it was: no story from the claim, no word on the message"; tests/scope-merge.test.mjs#"the story and the tasks of a merge are recorded"; tests/scope-merge.test.mjs#"a merge that leaves our side as it was is made"; the reviewer pass compared 24 scenarios with the CLI at 2ca91c7
- [x] **Local base**, **Local verdict**, **`commit` with zones**, **`commit`
      modes**, **`merge`** and **Messages** hold; a refusal exits 4 before
      `git commit` with the real index unchanged. — evidence: tests/scope-cli.test.mjs#"the bases are where a commit left the default branch of each remote"; tests/scope-cli.test.mjs#"the local verdict refuses what the commit touches and warns of the rest"; tests/scope-commit.test.mjs#"a commit is judged where its branch left the remote's"; tests/scope-commit.test.mjs#"a commit into a zone is refused before it is made, and the index stays as it was"; tests/scope-commit.test.mjs#"each hook runs once, and what one adds to the commit is judged after it"; tests/scope-commit.test.mjs#"a check that cannot run warns, and the commit goes on"; tests/scope-commit.test.mjs#"git failing under the check holds no commit back"; tests/scope-commit.test.mjs#"the tree that is judged is the tree that is committed, in every mode"; tests/scope-commit.test.mjs#"what git left in progress is judged as it is committed, and is over then"; tests/scope-commit.test.mjs#"a folder that became a link, a file or a repository hides no change beside it"; tests/scope-merge.test.mjs#"a refused merge stays in progress, and its command puts back the refused paths alone"; tests/scope-merge.test.mjs#"what another session stages during a merge leaves it, and the file stays as it is"; tests/scope-merge.test.mjs#"a folder staged in place of a protected file leaves the merge the same way"; tests/scope-merge.test.mjs#"a path goes back that is a folder now, or lies outside a sparse checkout"; tests/scope-merge.test.mjs#"a merge that takes back what this side did in a zone says whose work goes"; tests/scope-merge.test.mjs#"a dry run refuses what the merge would, and starts none"; tests/commits.test.mjs#"our trailers are read back whatever the message's last paragraph looks like"; tests/scope-history.test.mjs#"trailers are read by git's parser with no repository or configuration"
- [x] The commands' half of **Zones**, **Story** (a missing claim names
      `--story`) and **Trailer keys** holds. — evidence: tests/scope-cli.test.mjs#"scope check without a vault, a commit or a zone, and with the audit's own zone"; tests/scope-commit.test.mjs#"a story the zone allows passes, from --story or from the claim"; tests/scope-commit.test.mjs#"a claimed story the base does not hold yet is named, and opens no zone"; tests/scope-commit.test.mjs#"the message names what Waypost writes, and nothing an owner would"; tests/scope-rule.test.mjs#"overlapping zones need the allow of each"
- [x] **The audit's own zone** holds locally, in `commit` and `scope check`. — evidence: tests/scope-cli.test.mjs#"scope check without a vault, a commit or a zone, and with the audit's own zone"; tests/scope-commit.test.mjs#"without a zone a commit is as it was: no story from the claim, no word on the message"
- [x] A zone of a `proposed` ADR refuses nothing: `commit` and `scope check`
      say what it would refuse, as a note. — evidence: tests/scope-commit.test.mjs#"what a proposed ADR would protect is a note"; tests/scope-cli.test.mjs#"scope check answers before an edit, each path on its line"
- [x] **Text**: printed ids, paths and `why` are escaped. — evidence: tests/scope-cli.test.mjs#"a refusal says which zone, whose commits and what would settle it"; tests/scope-merge.test.mjs#"a merge that takes back what this side did in a zone says whose work goes"
- [x] **CLI**: `scope check` exits 0, 2, 3 and 4 as the ADR says;
      `scope audit --keys` never passes while signatures are not verified. — evidence: tests/scope-cli.test.mjs#"scope check answers before an edit, each path on its line"; tests/scope-cli.test.mjs#"scope check and audit exit 2 on what they cannot take"; tests/scope-cli.test.mjs#"scope audit is the rule over a range, without the signatures"
- [x] **Scale**: the number of git processes a command starts does not grow
      with the number of zone paths; a path that is not valid UTF-8 is
      named in a refusal and in `scope check` once, as "lies in every zone". — evidence: tests/scope-commit.test.mjs#"a commit of many protected paths starts as many git processes as one of a single path"; tests/scope-history.test.mjs#"the number of git processes does not follow the number of zone paths"; tests/scope-rule.test.mjs#"a path that is not valid UTF-8 lies in every zone, and only where there is one"
- [x] `npm test` passes on Node 20, 22 and 24. — evidence: https://github.com/Fryva/waypost/actions/runs/51919217152
- [x] A critic pass on the code. — evidence: docs/vault/adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md, the entry "Revision 98" under Verification

## Final Summary

`waypost commit` and `waypost merge` refuse a change of a protected path
without a story the zone allows, before the commit is made and with the
index as it was. `waypost scope check` answers before an edit, and
`waypost scope audit` runs the same rule over commits already made. A
project with neither `protect` nor the audit's pin commits as before.

- **Code:** `scripts/scope.mjs` and `scripts/commit-scope.mjs` over the
  closure in `scripts/audit/`; `scripts/commit.mjs`, `scripts/story-ref.mjs`
  and `scripts/team-legacy.mjs`; the reviewer role.
- **Tests:** CI at 38c539b is green on Node 20, 22 and 24 (Linux): 3030 to
  3034 pass, 0 fail, 8 or 9 skipped. On macOS with Node 25: 3030 pass, 0
  fail, 10 skipped, on fac13ed with step 5.
- **Reviews:** a critic and a reviewer pass; what they found and what was
  decided stands in the ADR's Verification, "Revision 98".
- **Not checked:** Windows. The items the ADR marks "on Windows" wait for
  the VM and the runbook of the audit workflow's story.
- **Risk:** the Node 20 job of that CI run took 36 of its 40 minutes. The
  next tests need a higher limit or a faster suite first.
- **Next:** no path is refused while the ADR is `proposed`. Signatures, the
  audit workflow and the hook are the epic's later stories.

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

*Last updated: 2026-12-26*
