---
type: story
id: "story-waypost-ask-and-inbox-a-message-to-a-session-by-id-a-notice-at-every-working-command-and-refusals-that-print-the-line"
epic: "WP-15"
title: "waypost ask and inbox: a message to a session by id, a notice at every working command, and refusals that print the line"
status: in-progress
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-21
updated: 2026-12-22
external_refs: {}
tags: []
code_refs: ["bin/cli/inbox.mjs", "scripts/peer-inbox.mjs", "scripts/presence-places.mjs", "bin/waypost.mjs", "scripts/commit.mjs", "scripts/presence.mjs", "scripts/sessions.mjs", "tests/inbox.test.mjs", "scripts/brief.mjs", "bin/cli/help.mjs", "docs/cli-reference.md", "skills/waypost-commit/SKILL.md", "tests/who.test.mjs"]
specs: []
blocked_by: ["WP-15/story-waypost-who-names-who-holds-a-path-and-in-which-tree-and-refusals-point-to-it", "WP-15/story-an-exported-waypostsessionid-is-sanitised-once-at-entry-so-presence-leases-sessions-and-commit-agree-on-one-id", "WP-20/story-a-native-team-peer-gets-a-session-id-of-its-own-instead-of-the-lead-id-its-environment-derives"]
started_at: "2026-12-22T23:28:11.265Z"
closed_at: null
plan_updated_at: "2026-12-22T23:28:11.265Z"
---

# waypost ask and inbox: a message to a session by id, a notice at every working command, and refusals that print the line

| Field | Value |
|---|---|
| **Epic** | [WP-15](../epic.md) |
| **Status** | in-progress |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

Stage 2 of the ADR [Find and ask](../../../adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md), §3 and the `ask` lines of §4: a
session that cannot commit leaves the holder a message, the holder sees a
notice at its next working command, and answers.

## Decomposition

- [ ] the message store, its limits and cleanup
- [ ] `waypost ask` and `waypost inbox` with their own grammar
- [ ] the notice at the exit of working commands
- [ ] the `ask` lines in refusals
- [ ] `npm pack` check on Windows and the live run

## Implementation Plan

1. `scripts/peer-inbox.mjs`: the store (box, limits, write, acknowledge,
   first-seen order, cleanup, prune) and the notice. In `scripts/`, because
   `sessions --prune` needs it as well as the CLI.
2. `bin/cli/inbox.mjs`: `ask` and `inbox` with a parser of their own.
3. `bin/waypost.mjs`: the notice as an `exit` handler, so a refusal that calls
   `process.exit` prints it too; `WAYPOST_NO_NOTICE` is read and dropped first.
   Waypost's own nested runs (`team-host`, `team-mcp`, `handoff-*`,
   `setup --projects`) pass it.
4. `scripts/presence-places.mjs`: `askLines()` beside `whoLines()`; used by
   `lease`, `commit` (lease, claim, merge) and named by `brief`.
5. `tests/inbox.test.mjs` follows the ADR's list; then Windows, the live run
   and the notice's cost.

## Acceptance Criteria

- [x] the tests listed in the ADR under "Stage 2" pass — evidence: tests/inbox.test.mjs
- [x] an `ask` line pasted in `powershell.exe` 5.1 and `pwsh` 7 from an `npm pack` build reaches its recipient intact; recorded here — evidence: Technical Notes
- [ ] the live run of the ADR in Claude Code, Codex and OpenCode is recorded here
- [x] the notice's cost at exit with 0 and 200 messages, here and on a mount, is recorded; a p95 over 50 ms on a mount went to the owner — evidence: Technical Notes, 6.0 ms at worst

## Final Summary

<!-- Written at the done gate (waypost story close): what changed, why,
     tests executed, risks and follow-ups. -->

## Technical Notes

### Record (2026-12-23)

Windows 11, node 24.19.0, git 2.55.0, console code page 866, an `npm pack` of
77fef68 with the notice in plain ASCII, installed with `npm install -g`. In
`powershell.exe` 5.1 the line a refused `waypost lease` printed, its `<text>`
filled with `это мой файл, it's ready: я жду  два пробела` and its `<path>`
quoted as the line says, was run as PowerShell parses it (`Invoke-Expression`),
through `waypost.ps1` and again through `waypost.cmd`: both messages were stored
intact, shown by `waypost inbox`, answered with `--reply-to`, and the answer
read and acknowledged. The same in PowerShell 7.7.1, run from its unpacked
release archive with a pack of f3c2ff1, with the same result.
`tests/inbox.test.mjs` 15 passed and 2 skipped, `who` 19 and
`lib-session-identity` 9 passed there.

The notice at exit, 20 runs each, p50 / p95 in ms; a whole `waypost lease list`
takes 230 ms on the Mac and 360 to 400 ms on Windows:

| Where | 0 messages | 200 messages |
|---|---|---|
| Mac, local disk | 1.3 / 1.3 | 1.5 / 1.6 |
| Windows 11, local disk | 2.7 / 3.2 | 2.7 / 3.6 |
| Windows 11, `\\Mac\…` mount | 4.4 / 5.1 | 5.4 / 6.0 |

CI on f3c2ff1, which has this file, passed on Node 20, 22 and 24.

The live run, on the Mac, in a throwaway repository set up with `waypost setup`,
from an empty environment: Claude Code 2.1.316 (Haiku 5.5) and OpenCode 1.18.33
(`deepseek-v4.1-flash-free`), each one live process for the whole round, with the
owner's own settings. Claude Code was started with `waypost`, `git status` and
reading files allowed in advance; OpenCode ran without `--auto`, and its default
settings allow shell commands. Two earlier one-shot starts did not use the
owner's settings: Claude Code with `--setting-sources project`, Codex with
`--ignore-user-config` and write access to the test repository's `.git`.
The prompts named `waypost lease`, `waypost who` and "leave a message"; `ask`,
`inbox` and `--reply-to` came from what Waypost printed.

| Holder | Asker | What happened |
|---|---|---|
| Claude Code | OpenCode | refused by the lease, ran `who`, used the printed `ask` line; the holder saw the notice at `lease list`, released, replied; the asker saw its notice, read and acknowledged |
| OpenCode | Claude Code | the same; the holder answered `not yet: …` and kept the lease; the asker read it, acknowledged and did not force |
| Codex | — | not run: `codex exec` 0.179.0 stopped at the account's usage limit, which resets on 2026-12-27 |

Seen on the way: a holder that is a one-shot `claude -p` has ended by the time
it is asked, so its lease is taken over and `ask` says it will probably never
be read, both as designed, but `waypost lease` prints only `leased` and not that
it took the path over; without automatic approval OpenCode ended its turn when
the owner's global rules sent it to a file outside the repository.

Known and left: concurrent senders can overshoot the limits by a few messages
(21 of 20); on a case-insensitive disk `Dev` and `dev` share one presence
record, as before.

The team MCP server has a tool `waypost_inbox` for another inbox; the notice says "in the shell".

## Dependencies

- ADR [Find and ask](../../../adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md)

## Attachments

-

---

*Last updated: 2026-12-22*
