---
type: story
id: "story-the-live-runbook-of-the-scope-audit-on-github-macos-linux-and-windows"
epic: "WP-26"
title: "The live runbook of the scope audit on GitHub, macOS, Linux and Windows"
status: planned
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-27
updated: 2026-12-27
external_refs: {}
tags: []
code_refs: []
specs: []
blocked_by: ["WP-26/story-the-audit-workflow-and-the-signing-recipes-as-code-with-a-test-per-invariant", "WP-26/story-the-owners-signing-recipes-with-a-test-per-invariant-s1-to-s12"]
started_at: null
closed_at: null
plan_updated_at: null
---

# The live runbook of the scope audit on GitHub, macOS, Linux and Windows

| Field | Value |
|---|---|
| **Epic** | [WP-26](../epic.md) |
| **Status** | planned |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

What no test can show: the workflow, the rulesets and the recipes together on
GitHub, and the recipes on macOS, Linux and the Windows VM, by hand and once,
as a runbook with its results (the Live item of the scope ADR's Acceptance,
and the epic's Expected Results).

It also takes the items the ADR marks "on Windows" that "waypost commit,
merge and scope check refuse on the scope rule" left unchecked.

## Decomposition

- [ ] 1. The runbook in `docs/vault/ops/`, a line per item, each with its
      command and the expected answer.
- [ ] 2. GitHub, with an App of the agent's on the throwaway repository.
- [ ] 3. macOS, with the owner's security key.
- [ ] 4. Linux, on the VM's git.
- [ ] 5. Windows, on the VM: `waypost commit`, `merge` and `scope check` with
      zones, then the recipe.
- [ ] 6. A critic pass on the results.

## Implementation Plan

<!-- Written at the work-start gate (waypost story plan), AFTER studying the
     codebase. When a spec covers this story, this is a thin route through the
     spec's contracts: which contracts, in what order, which files. -->

## Acceptance Criteria

- [ ] The live runbook passes on macOS, Linux and the Windows VM with every
      item of the epic's Expected Results, its results recorded.
- [ ] The ADR's open question 2 is answered in full, or what stays open is
      named with what it blocks.
- [ ] A critic pass on the runbook results.

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

- The runbook pushes one more commit to the scratch repository beside those
  the epic lists: one with a committer date from 2^63. Whether GitHub takes
  it is unverified; a local `receive.fsckObjects` refuses it
  (`badDateOverflow`).
- Not verified by any critic pass, so the first things to try on the VM:
  PowerShell and Windows as a whole, `sk-` keys, a real OpenSSH 8.6.

## Dependencies

- Blocked by "The audit workflow as a file under test, with pin.mjs and
  the pin-upgrade review" and "The owner's
  signing recipes, with a test per invariant S1 to S12".
- The owner in person: administrator rights, a security key, the Windows VM,
  and an App and an OS user for the agent.
- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) (ADR, proposed).

## Attachments

- None.

---

*Last updated: 2026-12-27*
