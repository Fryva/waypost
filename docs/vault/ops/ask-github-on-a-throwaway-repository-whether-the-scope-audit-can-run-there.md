---
type: runbook
slug: "ask-github-on-a-throwaway-repository-whether-the-scope-audit-can-run-there"
title: "Ask GitHub on a throwaway repository whether the scope audit can run there"
status: active
date: 2026-12-27
authors: ["Ivan Morozov"]
tags: []
---

# Ask GitHub on a throwaway repository whether the scope audit can run there

## Purpose

The scope ADR's required check rests on how GitHub behaves (its open question
2). This runbook asks the part everything else stands on: may
`pull_request_target` run for one workflow alone, does its check guard the
default branch, and does a hold ruleset stop everyone but the owner. Run on
2026-12-27 on the public `Fryva/waypost-scope-probe`, owned by a personal
account, with git over HTTPS and `gh` as the repository's administrator.

## Answers

| Question | Answer on 2026-12-27 |
|---|---|
| `pull_request_target` with no policy | blocked: the run ends in `startup_failure` and leaves **no check run** on the head, so a required check stays "expected" and the merge is refused with 405 |
| An Actions policy on a personal account's repository | created with `POST /repos/<repo>/actions/policies`, answered `active` |
| One policy that allows the event for `scope-audit.yml` alone | **not enough**: the audit runs, and so does every other workflow on the event, since GitHub's default block gives way to any policy that applies |
| A second policy over `~ALL` without that path, allowing every event but this one | the audit runs, the other workflow is blocked again |
| A ruleset that requires `scope-audit` before its first run | accepted, and it blocks at once |
| Where the check attaches, and its name | the pull request's head; a job without `name:` reports its id |
| A pull request that edits `scope-audit.yml` | the default branch's definition runs, not its own |
| A re-run after the default branch moved | the old definition at the original `GITHUB_SHA`, with the old `pull_request.base.sha`; a new event takes the new one |
| `pull_request.base.sha` in a new event of a pull request that is behind | still the old base, not the default branch's tip |
| The strict policy, the head behind | the merge is refused with 405 |
| The owner's direct push to the default branch, no bypass | refused |
| A hold (`update` and `deletion`, the owner as `User` in `pull_request` bypass) against a workflow's `GITHUB_TOKEN` | a merge that passed without the hold is refused with it: "Cannot update this protected ref" |
| The owner under the hold | a direct push is refused, the REST merge with `sha` passes |
| The owner under the hold, the audit's check missing | refused by the audit's ruleset: the hold's bypass does not reach it |
| A ruleset's `updated_at` | moves when `enforcement` changes, not on a `PUT` of the same body; written in the zone of the `Time-Zone` header |
| `branches/<default>/protection` without classic protection | 404, `Branch not protected` |

## What the scope ADR must change

- Precondition 5: two policies, not one; and a blocked run shows as a missing
  check, not as a red one.
- S6 and S8 build the adoption window on a ruleset that cannot require the
  check before the audit's first run. It can.
- The recipe sends `Time-Zone: UTC` before it compares `updated_at`.

## Still open

The rest of open question 2, none of it asked here: everything about an App or
a second account (the agent's own token, who may change a policy, creating a
branch at an old commit, a deployment, a draft or a stack made by it),
auto-merge, a same-named check from another workflow or the API, forks and
approval of their runs, `waypost-approval/**`, tags, private repositories and
organizations, artifacts of several attempts, GitHub Enterprise Server.

## Prerequisites

- [ ] `gh` signed in as the owner of the throwaway repository.
- [ ] A repository with two workflows on `pull_request_target`,
      `scope-audit.yml` and another, each printing its definition's number,
      `GITHUB_SHA` and the head.

## Steps

1. Open a pull request with no policy set: both runs must fail to start.
2. Create the audit's ruleset on `~DEFAULT_BRANCH`: `deletion`,
   `non_fast_forward`, `pull_request` with 0 approvals, and
   `required_status_checks` with `scope-audit`, `integration_id` 15368 and the
   strict policy. Try to merge.
3. Create the two policies and push again. The first alone shows the gap:

```json
{"name": "scope-audit only", "enforcement": "active",
 "conditions": {"workflow_path": {"include": [".github/workflows/scope-audit.yml"], "exclude": []}},
 "rules": [{"type": "restrict_action_events", "parameters": {"allowed_events": ["pull_request_target"]}}]}
```

   The second has `"include": ["~ALL"]`,
   `"exclude": [".github/workflows/scope-audit.yml"]` and, in
   `allowed_events`, every event of the API's list but `pull_request_target`.
4. Change the audit's definition in a second pull request, merge it, then
   re-run the first one's old run and edit its title for a new event.
5. Add a `workflow_dispatch` workflow that merges with `github.token`. Run it
   without the hold, then create the hold and run it again.
6. As the owner under the hold: push to the default branch, merge a green pull
   request by `PUT /pulls/<n>/merge` with `sha`, then one that is behind.

## Verification

- [ ] Every row of the table answers the same, or the row and the ADR change.

## Rollback

Delete the throwaway repository in its settings. Nothing else was changed.

## References

- [A story's scope and protected zones: a reminder at every entry, a refusal
  at commit](../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md)
  (ADR, proposed), open question 2 and preconditions 4–6
- [REST API for Actions policies](https://docs.github.com/en/rest/actions/policies)

---

*Last updated: 2026-12-27*
