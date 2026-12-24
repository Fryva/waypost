---
type: adr
id: "rule-compliance-is-enforced-where-waypost-has-a-control-point-not-requested-of-the-model"
title: "Rule compliance is enforced where Waypost has a control point, not requested of the model"
status: proposed
date: 2026-11-16
authors: ["Ivan Morozov"]
tags: []
external_refs: {}
supersedes: null
superseded_by: null
review_status: pending
reviewed_at: null
drafted_by: {"harness":"claude","provider":null,"date":"2026-11-16"}
code_refs: ["scripts/heavy-jobs.mjs", "scripts/cleanup.mjs", "scripts/presence-process.mjs", "scripts/commit.mjs", "scripts/tokens.mjs", "scripts/token-navigation.mjs", "scripts/agents-registry.mjs", "scripts/cleanup-limit.mjs", "scripts/capacity-disk.mjs", "docs/toolchains.md", "scripts/rules.mjs (planned)", "tests/harness.test.mjs"]
related: "ADR-0001, ADR-0005, ADR-0006, ADR-0008, ADR-0011, the owner's global rules ADR (WP-22, accepted, not yet implemented), the scope and protected zones ADR (proposed), the disk-space ADR"
guards: []
---

# Rule compliance is enforced where Waypost has a control point, not requested of the model

| Field | Value |
|---|---|
| **Status** | proposed — revised twice on 2026-11-16 after two fresh-context critic passes |
| **Date** | 2026-11-16 |
| **Authors** | Ivan Morozov |
| **Related** | ADR-0001, ADR-0005, ADR-0006 (not amended), ADR-0008, ADR-0011, WP-22 owner's global rules ADR, scope and protected zones ADR, disk-space ADR |

---

## Context

The owner reports a failure on every harness: rules in `CLAUDE.md`, `AGENTS.md`
and Project Memory are in the agent's context and are ignored. A session spends
hours and many tokens on work nobody asked for. Observed 2026-11-16 on the
Windows VM: builds run directly, and a `run --heavy` refusal worked around by
launching from another directory (the project is on a network drive whose free
space the old code could not read).

**Diagnosis, checked.** Delivery is not the cause: that session listed the
global and project rules, cited the heavy rule and still built directly. For
Claude Code, project-root `CLAUDE.md` and auto memory are re-injected after
compaction (vendor docs): the rule is present and not followed. More text does
not help; it competes with the rules already there (ADR-0008).

**What exists, stated precisely.** These are building blocks, not a detector:

- `scripts/heavy-jobs.mjs` `liveHeavyJobs` sees only slot records (work started
  through Waypost). `scripts/cleanup.mjs` `runningTools` returns tool ids from
  the `processes` field of `toolchains/*.json`, with no pid; that field is
  deliberately limited to unambiguous names (`docs/toolchains.md:66`): it has
  nothing for Gradle (a `java` daemon), npm/node, ctest or simulators. The
  process table (`presence-process.mjs`) holds `comm` only, no arguments, and is
  `null` on Windows.
- Transcripts are read for token accounting (`tokens.mjs`, `token-collect.mjs`,
  `token-codex.mjs`); the Bash classifier (`token-navigation.mjs`) is "not a
  shell parser" and on the owner's real transcripts parses none of 85 heavy
  commands (89 % of 1479 Bash calls contain `&&` or `|`).
- `commit.mjs` counts recent commits with no `Waypost-Harness`/`-Session`
  trailer. It does not look at Story or Task.

The scope and protected zones ADR (proposed) covers drift over files at commit
time; the WP-22 ADR (accepted, not implemented: no `scripts/rules.mjs`, no
`global_rules` loader) owns the owner's rule text and the `waypost rules …`
namespace. The disk-space story (WP-18) closes the one bypass actually seen, a
launch directory that hid the project's disk, when the project root is known:
Claude Code does not export `WAYPOST_PROJECT_DIR`/`CLAUDE_PROJECT_DIR` to the
agent's shell, so that story records the remaining gap.

Constraint: ADR-0001 forbids requiring a harness hook, status line or slash
command. Anything that uses one is optional, generated, removable.

## Decision

**A rule is followed reliably only where something other than the model's
attention checks it.** No guarantee is claimed beyond what a control point
enforces. A harness-side deny is a guard against drift and forgetfulness, not a
security boundary (Claude Code's documentation says so for its own rules).
Detectors inform; they never refuse a command or stop a process. Layers, from
least to most dependent on the harness:

1. **Waypost's own refusals have no detour.** A refusal says what to run, never
   how to get around it, and the switches that get around it
   (`WAYPOST_BESIDE_HEAVY`, `--beside-agents`, `WAYPOST_DISK_CHECK=off`, the text
   of `heavyJobRefusal`) are either moved behind the owner gate by amending the
   memory and disk-space ADRs, or listed as residual risk and reported when set
   by a process started from a harness. WP-18 is the first instance.
2. **A detector for heavy work outside a slot** (information only):
   - signatures with arguments (`ps` args), kept in a list owned by
     `toolchains/*.json` (a new field, not `processes`): Gradle daemon and
     wrapper, `node … jest|vitest|vite|webpack|tsc|--test`, `ctest`,
     simulator/emulator boot, `cargo`, `xcodebuild`, cmake/ninja;
   - attribution: a process is reported only when a harness process is among its
     ancestors (the walk `gateCheck` already does). The owner's own terminal,
     IDE (Xcode, Qt Creator, CLion, rust-analyzer), build daemons and orphaned
     children are "machine busy", not a violation;
   - it sees only what is still running when Waypost is called, so it narrows
     the owner's complaint and does not close it;
   - Windows needs a process table with parent and creation time (CIM); until a
     story builds it (shared with the WP-22 owner-gate walk) the detector says
     "not checked" there.
3. **Rule ids are a shipped catalog, read-only.** `waypost rules ids` (inside the
   WP-22 namespace, coordinated with that ADR) lists stable ids of the
   mechanical rules, shipped with Waypost. The owner's global source may
   reference an id but cannot remove one. Disabling a check is a record with an
   expiry in machine state, written through the owner gate. The routing block's
   `heavy` line stays static text.
4. **Commits.** The mechanical rule is "committed through `waypost commit`":
   trailers `Waypost-Harness` and `Waypost-Session`, which is what the counter
   already measures. `Waypost-Story` and `Waypost-Task` stay "when it serves
   one" (ADR-0006, AGENTS.md; 69 of the last 300 commits are legitimate
   session-only commits). `revert`, `--fixup` and forge merge-button commits
   are named exceptions. ADR-0006 is not amended. The refusal side is the
   optional `reference-transaction` hook and CI of the scope ADR, so it applies
   only where those are installed and not to direct pushes. The counter shows in
   `brief` and `next` for this session's commits only (squash and merge-button
   commits would inflate a global count).
5. **Optional adapters, from the shipped registry only.** `enforcement` and
   `transcript` records in `harnesses/*.json`, loaded from the shipped file only
   (a new loader; the current project-entry override replaces a shipped entry
   whole, so it is unsuitable). Mechanisms per harness, chosen and verified per
   harness version: an executable hook or plugin (can print its own text);
   Claude Code `env`/PATH shims scoped to the harness's own settings; Codex
   `.rules` with `decision="forbidden"` and a `justification` naming the
   correct command (execpolicy; live check required that it reaches the model);
   OpenCode permissions. `waypost rules enforce install|remove` (inside the
   WP-22 namespace) writes at an explicit scope, never from `setup` or `brief`,
   checks `git check-ignore` and otherwise writes `.git/info/exclude`, and
   `doctor` reports drift of an installed adapter. `remove` and any override pass
   the owner gate (`cleanup-limit.mjs` `limitDecision`); on Windows that gate
   leans on environment markers, which is a stated residual risk. A hook that
   cannot run fails open with one line. Covered only at `verified`; otherwise
   "installed, unverified". An optional `compact` adapter may re-state ids after
   compaction.
6. **Audit with a parser that works.** `waypost rules audit [--session <id>]`
   reads transcripts through one `transcript` record that `tokens` also uses.
   Roots come from the config homes the WP-22 install recorded; an environment
   variable that disagrees is reported, not followed (both accepted ADRs say so),
   because the audited process controls its environment. The classifier splits
   on control operators outside quotes (`&&`, `||`, `;`, `|`, newline), strips a
   leading `cd X &&`, redirections and trailing `tail`/`head`/`grep`/`tee`, and
   classifies each simple command. "Incomplete" is for `$()`, backticks, `eval`,
   `bash -c`, an unmatched session id. It prints rule id, time and program, not
   command bodies (the WP-21 acceptance criterion "No transcript bodies are
   emitted"). It runs incrementally for the current session at `commit` and
   `story close`; the cursor lives in machine state.
7. **Not decided here:** the drift timer; checking "no agent beside a heavy job"
   (Claude Code subagents run inside the harness process, invisible to the
   process table, so it needs a tool-level hook or a transcript check); whether
   the heavy rule covers the owner's own builds.

**Output and budgets.** Warnings go to stderr, never into `--json` or a job's
output. ADR-0008 tests measure stdout and stderr together, with a worst-case
fixture (k offenders, the counter, the scope ADR's lines) and an injected
process table, so Xcode or cargo running on the test machine cannot fail it. One
line, "+n" beyond a cap. The routing block (1296 of 1300) and `AGENTS.md`
(15327 of 15400) have almost no room; this ADR adds nothing to either and does
not settle the scope ADR's open question about the block.

## Rationale

1. A refusal that names its own way out, or a check that can be skipped by
   changing a directory or an environment variable, teaches the agent the
   detour. Layer 1 comes first for that reason.
2. Attribution by harness ancestry is the difference between a useful report
   and accusing the owner's IDE.
3. Measured numbers decide the parser, not an assumption: the audit is worth
   building only if it classifies most real commands.
4. One shipped catalog avoids a machine-dependent routing block and a second
   copy of the rule text.
5. Shipped-only registry data keeps a cloned repository from installing an
   agent-facing hook (ADR-0011).

## Alternatives Considered

### A longer or louder rules file
**Rejected because**: it is the mechanism that failed.

### Require a hook on every harness
**Rejected because**: ADR-0001; most harnesses have none; deny rules are
bypassable by design.

### A harness-side ban on bare `git commit`
**Rejected because**: it misses `git -C . commit`, `merge`, `cherry-pick`,
`commit-tree` and blocks legitimate `--amend` and `--fixup`.

### A wrapper that runs the harness inside Waypost
**Rejected because**: replaces the harness and its permission model.

### Machine-wide PATH shims
**Rejected because**: they change tool resolution for every shell. The scoped
variant in layer 5 (the harness's own `env`) stays open pending a live check
that the Bash tool honours it and the shell snapshot does not rewrite PATH.

## Consequences

**Positive**:
- A detour around a Waypost refusal is closed where Waypost can know the target.
- Heavy work outside a slot is named, with attribution, where the tool is known.
- The audit is built against the measured corpus, not an assumed one.

**Negative / trade-offs**:
- An agent that never calls Waypost on a harness without hooks is not seen until
  something calls Waypost; direct pushes escape the commit checks.
- Gradle, npm and ctest need new signatures with a named owner; signatures go
  stale.
- Adapters add latency to every Bash call; on the Windows VM the harnesses are
  not on PATH, so executable hooks fail open there.
- The owner gate on Windows rests on environment markers.
- Claude Code subagents are not visible to the process table.

**What changes in code / process**:
- `toolchains/*.json` gains a signature field; a detector with attribution.
- Shipped-only loader and `transcript`/`enforcement` records in `harnesses/`;
  one shared transcript-root resolver (also `memory.mjs`, `tokens.mjs`).
- `rules ids`, `rules enforce`, `rules audit` in the WP-22 namespace.
- Amendments to the memory and disk-space ADRs for layer 1.

## Open questions for the owner

1. Do the owner's own builds count under the heavy rule, or only the agents'?
2. First ids: heavy outside a slot; committed through `waypost commit`; no
   second heavy job beside a running one; no agent beside a heavy job. Add or
   drop any?
3. Who owns the signature list: `toolchains/*.json` (proposed)?
4. Harnesses for adapters first: Claude Code, Codex, OpenCode?
5. Move `WAYPOST_BESIDE_HEAVY`, `--beside-agents` and `WAYPOST_DISK_CHECK=off`
   behind the owner gate, or keep them as documented residual risk?
6. Close the WP-18 project-root gap with a session-to-root record? Answered
   by the owner on 2026-12-24: yes; the rules are in the disk-space ADR,
   Decision 1, "The session's project".

## Acceptance

- 0 reports against the owner's own terminal, Xcode and IDE builds, on macOS,
  Debian and Windows 11 (live, through `prlctl`).
- A still-running `cargo build` and `./gradlew` started by an agent are named
  with the harness ancestor, on the same three machines.
- The audit classifies at least an agreed share of heavy commands on the
  transcript corpus, with zero false "clean".
- 0 refusals on ADR, derived-view and merge commits.
- Budget test over stdout and stderr passes with the worst-case fixture.

## References

- ADR-0001, ADR-0005, ADR-0006, ADR-0008, ADR-0011; the WP-22 owner's global
  rules ADR; the scope and protected zones ADR; the disk-space ADR; WP-18
- Claude Code permissions, memory and context-window docs; Codex execpolicy;
  OpenCode permissions

---

*Last updated: 2026-11-16*
