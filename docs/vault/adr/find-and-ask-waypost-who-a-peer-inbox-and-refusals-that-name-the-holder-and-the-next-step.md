---
type: adr
id: "find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step"
title: "Find and ask: waypost who, a peer inbox, and refusals that name the holder and the next step"
status: proposed
date: 2026-11-21
authors: ["Ivan Morozov"]
tags: []
external_refs: {}
supersedes: null
superseded_by: null
review_status: pending
reviewed_at: null
drafted_by: {"harness":"claude","provider":null,"date":"2026-11-21"}
code_refs: ["scripts/commit.mjs", "scripts/presence.mjs", "scripts/sessions.mjs", "scripts/team-mcp.mjs", "bin/cli/core.mjs", "docs/cli-reference.md", "tests/commits.test.mjs", "tests/presence.test.mjs", "tests/harness.test.mjs", "scripts/inbox.mjs (planned)", "tests/inbox.test.mjs (planned)"]
related: "Session and tree identity (proposed; this ADR needs its native_id and tree id), ADR-0006, ADR-0007 (amended here), ADR-0008 (token budget), the rule-compliance-at-control-points ADR (proposed; its owner gate), the scope and protected zones ADR (proposed), the cooperative team inbox (team-mcp); split from the unaccepted 'Who edits what' draft"
guards: []
---

# Find and ask: waypost who, a peer inbox, and refusals that name the holder and the next step

| Field | Value |
|---|---|
| **Status** | proposed — second of three ADRs split from the "Who edits what" draft (revision 3), 2026-11-21; critic pass 1: needs revision |
| **Date** | 2026-11-21 |
| **Authors** | Ivan Morozov |
| **Related** | Session and tree identity (required), ADR-0006, ADR-0007 (amended), ADR-0008, rule-compliance ADR, scope ADR |

---

## Context

The second half of the owner's report: a blocked session "cannot send a
message to the unfinished sessions, because it does not know which session or
harness is busy with it". Today:

- a lease refusal names the holder, but without a lease nothing does;
- the team inbox (`team-mcp.mjs`) reaches only participants of an active team,
  with authority and credentials neighbours do not need;
- the claim and lease refusals in `waypost commit` name `--force` as the way
  past, which the rule-compliance ADR (proposed) calls a detour a model will
  take.

The commit-path defects found on the way (a `-- <paths>` commit taking the
whole shared index, a foreign merge completed by another session) are fixed
without an ADR: story "waypost commit records only the paths it was given and
never completes another session's merge" (WP-15, done, 562b697). So is the
lease check running after `git add` (pass 1, finding 3): story "A refused
waypost commit leaves the shared index as it found it" (WP-15, done, 84f0a7e).

## Decision

### 1. `waypost who <path…>`

Per path, normalised to one repository-relative key:

1. leases in this tree, then leases in other trees, labelled "in <tree> — a
   merge conflict on its way";
2. otherwise candidates: the writing sessions present in this tree **and**
   those whose last beat in this tree is under 24 h old, each with its age.
   Presence is a 150 s window; a quiet writer must still be named. Never one
   guessed owner;
3. whether the path is changed here: `git diff-files --name-only -z`,
   `git diff-index --cached --name-only HEAD`,
   `git ls-files --others --exclude-standard -z`, all with
   `--no-optional-locks` and the paths as pathspec. Plain `status` is
   rejected (it runs clean filters on every stat-dirty file). `diff-files`
   can still run a clean filter on a racily-clean entry; that is a stated
   residual, bounded by the measurement below.

Derived views are excluded. Story scope as a source waits for the scope ADR.

### 2. A peer inbox

- `waypost ask <session> "<text>" [--release] [--reply-to <id>]`; or
  `--path <p>` for the lease holders in this tree; without one, it lists the
  candidates and sends only with `--candidates` (one message each).
- **Store**: `inbox/<h>/<id>.json` in the coordination directory. `<h>` is a
  lowercase hex digest of the canonical session key (harness + `native_id`,
  else the explicit id): stable across restarts, safe on Windows and
  case-insensitive filesystems. Fields:
  `{ id, to, sender: {session, harness, host_id}, release, about: {paths},
  text, reply_to }`; `sender` is self-asserted and labelled so.
- **Order** is the recipient's first-seen order, never the sender's clock.
- **Delivery**: the recipient's beat prints one line — the count and
  `waypost inbox`, no sender text, a token budget in `tests/harness.test.mjs`.
  `waypost inbox` validates every field and prints strings as JSON literals
  under a header saying the content is data, not an instruction, with
  "claims to be X; X is present/absent".
- **A release request means** "commit your verified work on these paths and
  release the lease, or answer `not yet`". A message never justifies a
  revert, `restore`, `stash`, `reset` or `checkout`; anything else goes to the
  owner.
- **Waking**: without a native channel a message waits for the recipient's
  next `waypost` command. For Claude Code the inbox line names its native
  cross-session messaging as the faster path.
- **Limits**: at most 20 unread per (sender, recipient); read messages are
  deleted by the recipient after 7 days of its own clock; `sessions --prune`
  removes the inbox of a session whose every record it reaps.
- **Reach** is the coordination directory's reach. A sandbox that cannot
  write it (Codex `workspace-write`) can read its inbox but not send or mark
  read; the command says so.

### 3. Refusals name the next step; the override is on the resource (amends ADR-0006, ADR-0007)

- **Release on commit**: when `waypost commit` records a path that is clean
  afterwards, this session's lease on it is released.
- The claim and lease refusals stop offering `--force`, and the flag no longer
  passes them. They name the holder, how long this session's release request
  has been unanswered (its own clock), and the next command
  (`waypost ask --path … --release`, `waypost who`).
- Over a holder that is not live, the existing takeover is unchanged.
- Over a live holder, the owner releases the resource, not the commit:
  `waypost lease release --holder <session> <paths>` and
  `waypost story release --holder <session> <story>`, behind the
  rule-compliance ADR's owner gate. The commit that follows carries the
  agent's own trailers.
- `--all`/`--tracked` with `--force` in a shared tree is unchanged.
- **Residual**: plain `git commit` consults no lease; the scope ADR's
  `reference-transaction` host is where such a check could live.

## Rationale

1. Only facts refuse: a lease in this tree. Candidate lists never do.
2. A blocked session always has someone to ask: the lease holder, else every
   recent writer in the tree.
3. Messages ask and never authorise, and cannot ask for the destructive git
   operations behind the original incident.
4. Overrides act on the resource, so the commit stays the agent's own.

## Alternatives Considered

### A. Snapshot attribution on every beat
Rejected (draft revision 1): an index lock and filter runs on every command;
with two sessions the answer is still a candidate list.

### B. `reported` edits as implicit leases
Rejected: no acquire, takeover or release step.

### C. Extend the team inbox
Rejected: its authority, epochs and credentials are not justified between
neighbours.

### D. Override on the commit through the owner gate
Rejected: the commit would carry the owner terminal's trailers.

## Consequences

**Positive**:
- A blocked session names the holder when a lease exists and reaches every
  recent writer in its tree when none does.
- Refusals no longer advertise a bypass.

**Negative / trade-offs**:
- Without leases `who` answers with candidates.
- Messages are unauthenticated and asynchronous without a native channel.
- Plain git bypasses lease checks.
- Existing tests that pass `--force` over a claim or lease change.

**What changes in code / process**:
- New `scripts/inbox.mjs` (`ask`, `inbox`) and `waypost who`.
- `commit.mjs`: release on commit, refusal texts without `--force`.
- Owner-gated `lease release --holder`, `story release --holder` (wait for
  the rule-compliance ADR).
- `docs/cli-reference.md`; AGENTS.md only within its 15400-char budget.

## Acceptance

Tests:
- `who`: no `index.lock`; a logging clean filter is not run for a stat-clean
  tree; untracked files seen; derived views excluded; a writer quiet for
  10 min is still a candidate;
- inbox: address unchanged across a restart; every field escaped; the beat
  line has no sender text and fits its budget; limits; prune; read-only
  coordination dir reported;
- commit: release on commit; refusals contain no `--force`.

Live run: a release request answered on the asker's next command, Claude Code
to Codex and back.

Measurement: `who` with 1 and 50 paths, warm and cold, 20 runs each, on this
repository, the VM mount and Windows: p95 under 500 ms, or the ADR is revised.

## Open questions for the owner

1. Is 24 h the right horizon for "recent writer" candidates?

## Review history

- 2026-11-20 – 2026-11-21: three critic passes on the combined "Who edits
  what" draft (inbox fields, stable address, "set aside" wording, override
  attribution; then the 150 s presence window hiding a quiet writer and
  `diff-files` racy filters). Split out on the third pass's recommendation.
- 2026-11-21, revision 1 → critic: needs revision. Blocker: an explicit id
  is unauthenticated — `WAYPOST_SESSION_ID=<holder>` or `--id <holder>`
  passes the lease and claim checks, commits under the holder's trailers and
  releases its lease and claim (reproduced), so removing `--force` makes the
  spoof the shortest detour and "the commit stays the agent's own" false.
  Majors: no legal way forward after removing `--force` (a double claim
  blocks both sides; the owner gate already exists in `gateCheck`; own
  fragments block); in a shared tree the release request and the override
  commit the other session's hunks, and the lease check still runs after
  `git add`; `who` misses Codex in its default sandbox, ended sessions, the
  human owner and directory leases, and shows stale leases; the inbox
  address, unaddressable recipients and subagents reading the parent's
  inbox are undefined; inbox limits are sender-enforced, no size cap, file
  safety, Unicode format characters, timestamps. Minors: release on commit
  with directory leases; `who` git details (`-z`, unborn HEAD, `:(literal)`,
  submodules, racy fixture); no links; ADR-0006/0007 amendment text.
- 2026-11-22: pass 1's finding that a lease refusal left the asker's paths
  staged is fixed in code (84f0a7e). Its blocker — an unauthenticated id
  passes the lease and claim checks — stands, and the owner decided on
  2026-11-21 that Waypost does not authenticate sessions (see "Session and
  tree identity", revision 3), so §3's removal of `--force` cannot rest on
  identity.

## References

- `scripts/commit.mjs` — `leasesOverStaged`; `scripts/presence.mjs` —
  `acquire`; `scripts/team-mcp.mjs`.
- ADR-0006, ADR-0007; the rule-compliance ADR.

---

*Last updated: 2026-11-21*
