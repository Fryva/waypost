---
type: adr
id: "existing-projects-are-offered-waypost-after-install-never-connected-without-the-owners-yes"
title: "Existing projects are offered Waypost after install, never connected without the owner's yes"
status: accepted
date: 2026-12-22
authors: ["Ivan Morozov"]
tags: []
external_refs: {}
supersedes: null
superseded_by: null
review_status: reviewed
reviewed_at: 2026-12-22
drafted_by: {"harness":"claude","provider":null,"date":"2026-12-22"}
code_refs: ["scripts/projects.mjs", "scripts/no-vault.mjs", "bin/cli/setup-projects.mjs", "bin/cli/setup.mjs", "harnesses/claude.json", "harnesses/codex.json", "harnesses/opencode.json", "tests/projects.test.mjs"]
guards: []
---

# Existing projects are offered Waypost after install, never connected without the owner's yes

| Field | Value |
|---|---|
| **Status** | accepted |
| **Date** | 2026-12-22 |
| **Authors** | Ivan Morozov |

---

## Context

`npm install -g waypost` adds a command and touches no project. Each project is
connected by `waypost setup` run inside it, and nothing tells the owner which
projects were left out. On 2026-12-22 the owner found one developed for weeks
without Waypost: 12 Claude Code sessions, unbound, no mention of Waypost in its
instructions. `waypost brief` there answered `no bound vault` and stopped.

An unbound project carries no Waypost instruction of its own, so an agent hears
of Waypost only from the owner's global rules. Those are not a delivery path to
rely on: on this machine the Codex and OpenCode global files point at
`~/.claude/CLAUDE.md`, which does not exist where Claude Code is not installed.

Each harness keeps its own list of projects (measured 2026-12-22, macOS):

| Harness | Where | Shape |
|---|---|---|
| Claude Code | `~/.claude.json` | keys of `projects` |
| Codex | `~/.codex/config.toml` | `[projects."<path>"]` tables |
| OpenCode | `~/.local/share/opencode/opencode.db` | `project.worktree`, SQLite |

None is complete: of the owner's 6 unconnected projects 5 are in no list, but
sit beside a project that is.

## Owner's decision

2026-12-22: nothing is connected automatically. After install Waypost offers
itself, for all existing projects or the ones the owner picks.

2026-12-23: this ADR accepted.

## Decision

1. **One command makes the offer: `waypost setup --projects`.** It lists the
   git projects on this computer that are not connected and says which lists it
   read. In a terminal it asks `all`, numbers or `none`; no answer changes
   nothing. Inside a harness, or without a terminal, it only prints the list and
   tells the agent to ask the owner. The answer comes back as
   `waypost setup --projects all|<path>… --yes --reason "<who agreed, when>"` or
   `… none [<path>…]`: the same recorded yes `clean --apply` takes. `setup`
   refuses any word it does not know before it writes.
2. **A picked project gets the ordinary `waypost setup`,** for the harnesses its
   files show plus those whose own list names it; when neither says anything,
   for the harnesses used in the projects beside it; when those are unknown too,
   only the routing block in `AGENTS.md`. Never for the harness that is asking.
   The build-output audit is left out. Nothing is committed.
3. **The list does not depend on any one harness.** Where a harness keeps its
   projects is registry data (`projects` in `harnesses/<id>.json`), read from
   the shipped registry only: a project's `.waypost/harnesses/` can neither add
   nor replace it. An unreadable list costs its own entries only and is named,
   never quoted. Folders beside a known project are added, unless they lie in
   the home directory itself; a linked worktree stands for its main checkout.
   Left out: submodules, folders without git, repositories whose `.git` is
   elsewhere (bare with worktrees, `--separate-git-dir`), the home directory,
   `/tmp` and the current temp directory, paths spelled as network ones
   (`\\host`; a mounted share is read), and repositories with a listed package
   that is bound.
4. **The offer stays visible until it is answered.** Bare `waypost`, `brief` and
   the end of `setup` add one line while some project was neither connected nor
   declined; the search runs in a child dropped after 3 s, and
   `WAYPOST_NO_OFFER=1` hides the line. Only `none` declines, for the projects
   named or for all listed: picking some leaves the rest on offer. A no stands
   against a later `all` and against a plain `waypost setup` by an agent; it ends
   when the owner names that project or sets it up at a terminal. A picked
   project whose setup did not finish stays on the list.
5. **An unbound project says how it stands, in every command that finds no
   vault.** The owner's no comes first, whatever the project's files say. A fresh
   clone of a project that uses Waypost gets `waypost bind`, which changes no
   tracked file; any other gets `waypost setup --projects .` with the recorded
   yes. Both say that the owner is asked first and how their no is recorded.

The answers are machine state, one appended line each with its time and reason,
in `projects-offer.<machine id>.jsonl`. An answer that cannot be saved is an
error, and nothing is connected on it.

## Rationale

1. `setup` writes a vault, role files and an instruction block into a
   repository. Doing that to someone else's clone or an archive is worse than
   one question.
2. The CLI's own output is there whichever harness is installed. At a terminal
   it reaches the owner directly; inside a harness it still depends on the agent
   passing it on, but needs no global file for that.
3. After the yes, the project's own `AGENTS.md` or `CLAUDE.md` carries the
   rules, so the global files stop mattering for it.
4. The lists are the harnesses' internal files. A shipped registry entry says
   what to open; letting a cloned repository say it would run its SQL on the
   owner's home at session start (found by the critic, reproduced).

## Alternatives Considered

### Connect every project from an npm `postinstall`

**Rejected because**: the owner said no; npm hides lifecycle output and many
setups disable the scripts, so it would be silent or absent.

### `brief` runs `setup` in an unbound project

**Rejected because**: the owner said no; an agent opening a foreign clone would
write into it.

### Only a global rule for agents

**Rejected because**: it needs a global file per harness (WP-22) and still
depends on the model following it.

### Scan the whole home directory for `.git`

**Rejected because**: slow, asks for macOS folder permissions, and finds
dependencies and caches.

### The owner names a folder to scan

Needs none of the three undocumented files and covers every harness. **Rejected
as the only way because**: the owner has to know a project was left out before
looking for it, which is the case this decision is about. A path given to
`--projects` already adds that project and the ones beside it.

## Consequences

**Positive**:
- a project left out is visible the next time any `waypost` command starts a session

**Negative / trade-offs**:
- the three files are internal to their harnesses and may move; the list then
  reads as empty or absent, which the "Looked in" line shows by its count
- harnesses with no `projects` entry are covered only through neighbours
- OpenCode's list needs `node:sqlite` (Node 22.13+). Older Node reports it
  unread; with OpenCode as the only harness there is then no reminder, only the
  message inside each unbound project
- `--reason` is the agent's word: it leaves a record, it does not prove the yes
- plain `waypost setup` stays ungated in a project the owner has not answered
  for: it is the documented install command, and the message there names the
  recorded form instead
- a fresh clone picked from the list gets the full `setup`, which may add roles
  to it; `bind` is the lighter way
- `all` means everything listed when it is called, a project added since the
  list was shown included
- a sandboxed harness (Codex) may not write into another project; the command
  then says so and gives the line for a terminal
- there is no single undo: `waypost agents uninstall` and `unregister`, then the
  vault, `.waypost/` and the lines in `.gitignore`/`.gitattributes` by hand. The
  new files should be reviewed against `git status` before they are committed
- listing the projects inside one harness shows its model the names known to the
  others

## Verification

- macOS, 2026-12-22: `tests/projects.test.mjs`, 15 cases; 23 seeded faults, each
  caught; the full suite in a copy with no binding, as in CI. The live list on the owner's machine: 6 projects
- two fresh-context critic passes and one reviewer pass, 2026-12-22: "revise" each
  time. What they confirmed is fixed or stated above; the last fixes were checked
  by the critic's own scripts and the cases above, not by another pass
- not verified: Windows, Linux, a live Codex sandbox, a list on a disk that does
  not answer, and whether reading a folder beside a project can raise a macOS
  permission prompt

## References

- [setup asks the running harness, not only the project's files](./setup-asks-the-running-harness-not-only-the-projects-files.md) — proposed; Decision 2 departs from it for picked projects
- [Owner's global rules](./owners-global-rules-one-harness-neutral-source-reaching-every-installed-harness-on-every-machine.md) — shipped-only registry data, machine id
- [Disk hygiene by discovery](./disk-hygiene-by-discovery-a-toolchain-registry-a-machine-and-project-profile-and-cleanup-only-after-a-yes.md) — the recorded yes

---

*Last updated: 2026-12-23*
