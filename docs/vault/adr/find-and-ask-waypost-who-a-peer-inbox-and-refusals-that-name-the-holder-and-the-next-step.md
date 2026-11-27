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
code_refs: ["scripts/commit.mjs", "scripts/lib.mjs", "scripts/presence.mjs", "scripts/presence-checkout.mjs", "scripts/presence-liveness.mjs", "scripts/presence-storage.mjs", "scripts/sessions.mjs", "scripts/lib-session-identity.mjs", "scripts/agents-detection.mjs", "scripts/team-mcp.mjs", "scripts/team-host.mjs", "scripts/team-transport.mjs", "scripts/lib-atomic-write.mjs", "bin/waypost.mjs", "bin/cli/core.mjs", "bin/cli/run.mjs", "bin/cli/handoff-process.mjs", "bin/cli/handoff-prepare.mjs", "skills/waypost-commit/SKILL.md", "docs/cli-reference.md", "tests/commits.test.mjs", "tests/presence.test.mjs", "tests/harness.test.mjs", "bin/cli/who.mjs (planned)", "bin/cli/inbox.mjs (planned)", "tests/who.test.mjs (planned)", "tests/inbox.test.mjs (planned)"]
related: "ADR-0006 (commit protocol), ADR-0007 (presence and leases), ADR-0008 (token budget), ADR-0010 (coordination follows the repository), Session and tree identity (proposed, parked 2026-11-22), Isolate and land (proposed, parked 2026-11-22), the rule-compliance-at-control-points ADR (proposed), the cooperative team inbox (team-mcp); split from the unaccepted 'Who edits what' draft"
guards: []
---

# Find and ask: waypost who, a peer inbox, and refusals that name the holder and the next step

| Field | Value |
|---|---|
| **Status** | proposed — revision 10, 2026-11-27, after the targeted critic pass on revision 9; scope set by the owner: finding and asking on today's session ids, no authentication, `--force` unchanged |
| **Date** | 2026-11-21 |
| **Authors** | Ivan Morozov |
| **Related** | ADR-0006, ADR-0007, ADR-0008, ADR-0010, Session and tree identity (parked), Isolate and land (parked), rule-compliance ADR, team inbox |

---

## Context

The owner's report (2026-11-07): sessions of several harnesses edit one
checkout; a session that cannot commit "cannot send a message to the
unfinished sessions, because it does not know which session or harness is
busy with it". Today a lease or claim refusal names the holder; without a
lease nothing names anyone; `waypost sessions` lists live sessions, not who
touched a path; the team inbox reaches only an active team; there is no way to
leave a neighbour a message.

Fixed in code on the way, without an ADR (all WP-15): a `-- <paths>` commit
taking the whole shared index and completing another session's merge
(562b697); a beat under the same id ending a live holder (15eb6fe); tests
beating into the repository's own coordination directory (d7fce9c); a refused
commit leaving its paths staged (84f0a7e); a lease without a base (a2790f1,
`leaseKey`/`sameLease`). Found and not fixed here, each its own story:
leases whose holder has no presence record are never pruned (five, 376 h
old, in this repository); `isLinkedWorktree()` compares a raw root with git's
canonical path, so a main checkout reached in another case, with a separate
git dir, as a submodule or on Windows gets a `-wt` session id (a symlinked
root is resolved by `samePath` and is not affected; five win32
commits here) — fixing it changes ids, the owner's call while identity is
parked; `sharedTree()` and the merge-starter refusal do not see a guest on the
main checkout, so they will disagree with `who` about it; and, by the same
PowerShell rule §3 relies on, `waypost commit -m "…" -- <paths>` through the
npm `.ps1` shim most likely loses its `--`, and `scripts/commit.mjs`, which
reads paths only after `--` and ignores other positionals, then commits the
whole shared index under its trailers — the class 562b697 fixed; not yet
reproduced through a real shim; its own WP-15 story "waypost commit refuses paths given without the double-dash separator, so a shell that drops it cannot commit the whole shared index" (planned).

**Not decided here** (owner, 2026-11-21/22): Waypost does not authenticate
sessions — a borrowed id acts as that session, a stated residual; `--force`
keeps its meaning; session identity and worktree isolation are parked.

**Facts this design must live with.**

- One checkout is reached under several roots: the main checkout on the Mac,
  the same files mounted in the Linux VM (`/media/psf/…`) and Windows, linked
  worktrees — one coordination directory, inside the git common dir
  (ADR-0010). Every record in it is of this repository; what differs is which
  working tree a record's session is in.
- A record's `project_root` is a raw string (`WAYPOST_PROJECT_DIR`,
  `CLAUDE_PROJECT_DIR` or cwd); `common_dir` is git's canonical path. Paths of
  two origins cannot be compared. Two paths git canonicalises the same way
  can: `git rev-parse --path-format=absolute --absolute-git-dir
  --git-common-dir` (without `--path-format=absolute` the common dir prints
  relative, `.git`), each normalised as `gitCommonDir()` does (`\` → `/`, no
  trailing slash), prints two equal paths in the main working tree (including
  `--separate-git-dir`, a submodule and `GIT_DIR`), and in a linked worktree
  the git dir is `<common dir>/worktrees/<name>` — a `<name>` the same on every
  host (verified 2026-11-27 on macOS only, git 2.54: real path, symlinked
  root, `/var` form, another case, a subdirectory, separate-git-dir,
  submodule, `GIT_DIR`, linked and nested worktrees; not yet on a VM mount or
  Windows).
- A linked worktree whose `gitdir` file holds an absolute path does not open
  from a host that mounts the checkout under another path: git fails there,
  `gitCommonDir()` returns null and coordination falls back to
  `<vault>/.projectstore/`. Such a worktree is seen from another host only
  with identical mount paths, or when made relative — `git worktree add`
  or `repair` under `worktree.useRelativePaths`, or with `--relative-paths`,
  which writes `extensions.relativeWorktrees` (and `repositoryformatversion
  = 1`) into the shared `.git/config` and so needs git ≥ 2.48 on every host
  (reproduced on git 2.54; git's documentation for older versions; Debian 13
  ships 2.47.3, whose refusal is not reproduced here). Waypost never does
  either; a user's flag can. Such a `gitdir` file is relative to its admin
  directory.
- A session id can be inherited (a run from another harness's shell; team
  peers get the lead's environment), fragmented (`-wt`, a harness prefix
  present or not) and **one-shot**: an id derived from a parent pid
  (`<harness>-<host>-<ppid>`) changes on the next command. Subagents of Claude
  Code share their parent's id.
- Codex's default sandbox cannot write `.git`: no presence, no lease.
- Internal runs of `waypost` set `WAYPOST_NO_BEAT` and discard stderr.
- The CLI's shared parser (`bin/cli/core.mjs`) treats a fixed set of flags
  as taking a value everywhere — `--release` among them, for
  `capacity --release <id>`; a flag outside the set takes none.

## Decision

### 1. Where a record's session works

Every new presence record and lease records both `common_dir` and `git_dir`
(leases record neither today), from the same `rev-parse` call
(`gitCommonDir()` in `scripts/lib.mjs` gains `--absolute-git-dir`). From these
two paths, both canonical from the writer's side, a record's **tree** is:

- `main` when `git_dir == common_dir`;
- `worktree <name>` when `git_dir` is `<common_dir>/worktrees/<name>`;
- `unknown` for a record without `git_dir` (an older Waypost) or a moved
  `coordination_dir` — never guessed from `project_root`.

A `<name>` is printed only when it is a single path component, escaped as in
§3. This process computes its own tree the same way; when its own tree is
`unknown` (no git, or a moved `coordination_dir`) every record's place is
`place unknown`. A record's **place**, seen from here:

- `this tree` — the same tree (`main` and `main`, or the same worktree name),
  shown `this tree (via <host>)` for another host;
- `sibling worktree` — another tree of this repository: `main` seen from a
  worktree, or a worktree whose `<common dir>/worktrees/<name>` admin
  directory exists here (ADR-0010: a merge conflict on its way); a worktree
  made on another host is shown `worktree <name> on <host>`;
- `removed worktree` — its admin directory is gone, or, for a record written
  on this host, the admin directory's `gitdir` file — resolved from
  `<common_dir>/worktrees/<name>/` when relative — points to a path that no
  longer exists (a worktree deleted with `rm -rf` keeps its admin directory).
  A live record, or an admin directory with a `locked` file (a worktree on an
  unmounted volume), is never `removed`: it stays `sibling worktree`; a
  worktree moved with plain `mv` reads as removed until `git worktree
  repair`. Nothing in Waypost ever suggests `git worktree prune`;
- `place unknown` — tree `unknown`.

No path string is compared; `git worktree list` is not needed. Git reuses a
removed worktree's name for the next one, so an old record — an orphaned lease
above all — can show under the new worktree, as far as `this tree`; its age
is printed beside it. A stated residual until orphaned leases are pruned (their
own story).

### 2. `waypost who <path…>`

Does not beat and writes nothing to the coordination directory; it persists
its observations in the machine-local state `peers` uses
(`.waypost/state/peers.<host>.json`), so its liveness judgement matches every
other command's (D-3). The key of each argument is `leaseKey(path, vault)` —
the one `acquire` and `waypost commit` use; a directory argument also lists
the leases inside it.

1. **Leases covering the path**: exact (`sameLease`); leases on a directory
   containing it, marked **advisory — a directory lease does not refuse a
   commit** (ADR-0007 unchanged). Each with age, the holder's liveness
   (`live`, `stale`, `ended`, `unrecorded` — no presence record), the place —
   from the lease's own `git_dir`/`common_dir`, else the holder's record, else
   `place unknown` — and `ambiguous base` for a record written before leases
   had one.
2. **Recent sessions**: presence records whose last beat is under 24 h old
   by the D-3 rule `peers` uses: on this worktree's first sight of a record
   (observations live in its own `.waypost/state/peers.<host>.json`, so a
   guest, a new worktree or lost state starts here) the age is the writer's
   `at`, capped at now; afterwards, the time since this host last saw its
   `seq` change. On first sight a writer clock more than 24 h behind hides a
   record until its next beat, and one ahead shows it fresh; an unparsable
   `at` reads as now on first sight — both stated. Presence records name no paths, so the list is printed **once per
   call**, after the leases, naming the arguments it stands for — those not
   covered by a live lease **from this tree**; with every argument covered it
   is not printed. Grouped by place; ordered live → stale → ended, then most
   recent first; each with liveness, age, `claim.story` and `doing` where
   recorded. Ids sharing this session's id with a harness prefix or
   `-wt<hash>` added or removed are marked `possibly you`. An id equal to
   `[<record.harness>-]<record.host>-<pid>` — prefix and host taken from the
   record's own fields, never parsed out of the id — whose `<pid>` differs
   from the record's `proc.pid` (its parent was a passing shell, not the
   harness), or with `seq` 1 when the record has no `proc`, is marked
   `one-shot — may not read messages`; one-shot records sharing host and
   harness fold into one line with their count and newest age (a `proc` is
   itself often a passing `su` on the VM, and null on Windows).
3. **Nobody recorded**: with neither a lease nor a recent session, `who` says
   so and what that can mean — the owner, a session pruned already, or a tool
   that never ran `waypost` — and that the owner is the one to ask.
4. **Output cap**: 20 leases per path and 20 session lines per call (after
   folding, in the order above, so a live holder is never behind `N more`),
   then `N more`; `--all` for the rest (ADR-0008). 50 paths stay within a
   budget fixed in a test.
5. **`--changed`** (opt-in), each path in one of: `staged differs` (`git
   diff --cached --name-only`, which handles an unborn `HEAD` itself),
   `stat differs` (`git diff-files`), `content differs` (`git diff
   --name-only`, run for the stat-dirty paths only, so clean filters run on
   those alone), `untracked` (`git ls-files --others --exclude-standard`).
   All with `-z`, `--no-optional-locks`, `-c core.fsmonitor=false` and
   `:(top,literal)<p>` pathspecs, where `<p>` is
   `normPath(relative(root, resolve(root, arg)))` — relative to the project
   root (not the vault, as `leaseKey().path` is for vault files), with `/`
   separators on every OS, never the raw argument
   (`:(top,literal)./-x.md` matches nothing, and git keeps a `top`
   pathspec's `\` as is). When
   `core.ignorecase` is true, each argument is first resolved to the
   spelling git has — `git ls-files -z`, `--others --exclude-standard` and
   `git diff --cached --name-only --no-renames -z` (a staged deletion is not
   in `ls-files`, and a rename shows only its new side without
   `--no-renames`), compared with the Unicode case fold
   `sameLease` uses — because git's `icase` folds ASCII only. Neither side is
   Unicode-normalised: an NFD `Äpfel.md` and an NFC `äpfel.md` stay
   different here and in `sameLease`, a stated residual. Every `git diff` of
   `--changed` also runs with `--no-renames` (otherwise `staged differs`
   drops the old side of a `git mv`) and `--ignore-submodules=dirty`. `stat differs` without `content differs` is
   labelled as what a `touch` or another host's index looks like. It sees
   this working tree's index only.

Every field a session wrote about itself and `who` prints — session,
harness, host, os, project root, `doing`, `claim.story`, a lease's path, a
worktree name — is
escaped as in §3. **Blind spots** printed when they apply: Codex's sandbox
when `codex` is among this project's harnesses (`waypost harnesses`);
inherited ids when two records share an id tail with different harness
labels; always, one line: sessions that never ran a working `waypost`
command are not recorded.

### 3. A peer inbox

- **Address**: today's session id, as refusals and `waypost sessions` print
  it. `ask` refuses an address with no presence record and lists recent
  sessions instead; it warns, and still sends, for an `ended` or `stale`
  recipient (`it may never read this`) and a `one-shot` id (`this id may not
  survive its next command`).
- **Commands**, parsed by their own grammar in `bin/cli/inbox.mjs`, not by
  the shared parser (where `--release` takes a value). `bin/waypost.mjs`
  still scans the argv as for every command — `asksHelp` (`ask`/`inbox` are
  listed in `OWN_HELP`, so `-h`/`--help` print their own help) and
  `sessionIdFlag`, which derives the id the heartbeat and the sender use
  before dispatch, so `--id <session>` is one id for both. `sessionIdFlag`
  (in `scripts/lib-session-identity.mjs`) returns nothing for a value that
  starts with `-`, so `--id -m` never pins `-m` (no byte in
  `bin/waypost.mjs`); the own grammar refuses a repeated `--id`, `--id=…`
  and a bare `--` anywhere (where `sessionIdFlag` stops scanning), and the
  sender is the pinned, sanitised `WAYPOST_SESSION_ID`, never the raw token.
  Real ids never start with `-`, so such an id cannot be addressed — a
  stated limit. The text is the value of `-m`/`--message`,
  as for `commit`; no `--` terminator is used, because PowerShell drops a
  bare `--` before the npm `.ps1` shim sees it (npm/cli#7375).
  `waypost ask <session> -m "<text>"`; `--path <p>` (live holders
  of leases covering `p`; with none, the recent sessions, sent only with
  `--candidates`, at most 10 recipients); `--story <id>` (about a claim; the
  holder releases it with `waypost sessions --release`); `--release` (no
  value); `--reply-to <id>` (to that message's sender, warned like `ask` when
  the sender is ended, stale or one-shot). `-m`/`--message`, `--path`,
  `--story`, `--reply-to`, `--from`, `--page`, `--ack` and `--id` take the
  next token as their value; a value that is itself one of the grammar's
  flags or `-h`/`--help` is refused (`-m --release` would otherwise send the
  text `--release`), and so is anything else outside the grammar. No printed
  line has such a value: a path whose first character is unsafe — a
  leading `-` above all — is always printed `./<path>` (§4). `--page` is a positive integer. `waypost inbox` [`--all` [`--page <n>`]]
  [`--ack <id>` (repeatable) | `--ack-all` | `--ack-all --from <session>`].
  Ids given to `--ack`/`--reply-to` must match `[0-9a-z]{16}` before any path
  is built. Exit 0 on success, 2 on a refusal; `--json` on all three.
- **Store**: `inbox/<sha-256 hex of the address>/<id>.json` in the
  coordination directory; `<id>` is 16 random `[0-9a-z]`. Written with
  `writeFileAtomic`. Fields: `{ id, to, sender: {session, harness, host},
  at, release, about: {paths, story}, text, reply_to }`; `sender` and `at`
  are self-asserted and labelled so.
- **Limits**, enforced by the reader as well as the writer: `text` at most
  2 KiB, and the serialised file (after escaping) at most 8 KiB — the writer
  checks the serialised size; a file over 8 KiB, not a regular file
  (`lstat`), an `inbox/` or `inbox/<digest>/` that is a symlink, or a name
  outside `<id>.json`/`<id>.ack` is skipped; `writeFileAtomic`'s tmp files
  are ignored. `ask` refuses when the recipient holds 20 unacknowledged
  messages from the same sender id, or 200 in all, saying the recipient must
  acknowledge first. A broken sender rotating ids can fill the 200: a stated
  limit, answered by `--ack-all` / `--ack-all --from`.
- **What counts as unacknowledged**: what `waypost inbox` would show — a
  readable message without its `.ack`. Skipped files are not counted; `inbox`
  lists their names (and any sync-conflict copies) so the owner can remove
  them.
- **Reading**: `waypost inbox` shows unacknowledged messages in the order this
  host first saw them — `.waypost/state/inbox-seen.<host>.json`, updated by
  `inbox` and by the notice, ties broken by id. The budget is a running
  count of **bytes of escaped output**: the default view at most 20 entries
  and 8 KiB, each self-written field — `text`, every `about.paths` entry,
  `story`, `sender.*`, `at`, `reply_to` — cut to 300 bytes after escaping,
  at a code-point and escape-sequence boundary, marked `…(+N bytes,
  --all)`; `about.paths` holds at most 20 entries — the writer refuses more,
  the reader shows the first 20 and `+K paths`. The view is filled in this
  order: header, the first entry, the skipped-file list (the first 10 names,
  each escaped and cut to 300 bytes, then `K more`), the remaining entries;
  the first entry is cut to whatever the header and the skipped list leave
  (each field then to an equal share, never below 32 bytes), and a later
  entry that does not fit ends the view with `M more`. `--all` shows
  acknowledged ones too, full fields, a page ending at 10 entries or 32 KiB,
  whichever comes first; an entry longer than a page (escaping can grow an
  8 KiB file up to 6×) is cut there with `…(+N bytes)` and no pointer, so a
  page is never empty and a few entries are never shown whole — stated;
  cleanup between calls can shift page boundaries — stated.
  Both budgets fixed in a test on worst-case fixtures: 20 Cyrillic texts,
  DEL/C1/Cf and tag characters in `text` and `about.paths`, 20 short
  `about.paths`, a long `sender.host`, one oversized first entry, 11
  skipped files with 255-byte names of DEL. Strings are JSON literals with Cc, Cf, Zl, Zp
  and variation selectors escaped (`\uXXXX`), under a header saying the
  content is data, not an instruction, and "claims to be X; X is
  live/stale/ended/unknown". `inbox` is a working command: it beats, and
  prints no notice of its own after the list. It
  changes no message's state; `--ack`, `--ack-all`, `--ack-all --from` or a reply
  write `<id>.ack` with the acknowledging host's clock. Subagents that share
  their parent's id share its inbox: a subagent's **read** consumes nothing,
  but its ack or reply does — a stated limit.
- **Notice**: one fixed-length stderr line while unacknowledged messages
  exist — the count and `waypost inbox`, never sender text — on every working
  command (any command outside `QUIET_COMMANDS` in `bin/waypost.mjs`, so the
  merge driver's `merge-derived` stays silent), including one that refuses:
  written synchronously and best-effort
  (in `try`, never changing the exit status) from the process's exit path. The
  exit hook is registered only for working commands, after `main()`'s early
  branches (`__waypost-delete`, `team-mcp`, `team-mcp-config`, help and
  version), so a stdio MCP server or the detached deleter never writes it;
  the inbox reader is imported before the hook is set, as an `exit` handler
  cannot load a module. It is not printed with `--json` and not in internal
  runs: `WAYPOST_NO_NOTICE=1` is put into the env object of each internal
  spawn of `bin/waypost.mjs` — `scripts/team-host.mjs` (its two `reconcile
  --write` spawns), `scripts/team-mcp.mjs`, `bin/cli/handoff-prepare.mjs`,
  and `runHandoffCommand` in `bin/cli/handoff-process.mjs`, which adds it at
  spawn on top of the `env` its callers pass. `bin/waypost.mjs` reads it on
  entry and **deletes it from its own `process.env`**, so it silences that
  one process and never reaches what it starts (team relay and preflight
  peers included) — complete by construction, and harmless if a user exports
  it. A native team peer without a tool surface gets `{ ...process.env }`
  (`processPeer` in `scripts/team-transport.mjs`; the managed OpenCode
  server in `startManagedOpenCodeServer` likewise), and a Codex peer has a
  read-only shell that runs `waypost` as AGENTS.md says. Dropping the
  `WAYPOST_*` identity is not enough: the env still carries the lead's
  `TERMINAL_ENV` variables (`CLAUDE_CODE_SESSION_ID`, `CODEX_SESSION_ID`, …)
  and harness markers (`CLAUDECODE` wins detection over Codex), from which
  `sessionId()` derives the lead's id again (`scripts/team-quota-native.mjs`
  also starts `codex app-server` with `process.env` but starts no turn, so
  no `waypost` runs there). Both places therefore set an
  explicit `WAYPOST_SESSION_ID=<harness>-peer-<8 random [0-9a-z]>` and
  `WAYPOST_HARNESS=<harness>` — explicit values win over every derivation,
  with or without `ps`, replacing a lead's `WAYPOST_SESSION_ID` that is
  always there (`bin/waypost.mjs` pins it for every command, `team`
  included) — and drop `WAYPOST_PROC`, so a peer never sees or
  reads the lead's inbox. `waypost run`
  does not set it: a background agent started under `run --heavy` must see
  its own messages. It is a session of its own only when its harness gives
  it one: `bin/cli/run.mjs` strips only `WAYPOST_*` it invented, so the
  agent inherits the lead's `TERMINAL_ENV` and harness markers, and an
  agent whose harness sets no id of its own and finds no harness process
  (no `ps`) derives the lead's id — shares the lead's inbox, as a subagent
  does; a stated limit (`run` cannot know a child is an agent); and a `waypost` inside a
  heavy job prints one fixed stderr line into the job's output (so does the
  top-level `run` in `scripts/test.mjs` at the end of `npm test`). The test
  suite's children already run without `WAYPOST_*` (`tests/env.mjs`). A
  user's own `WAYPOST_NO_BEAT` does not silence it. Budget in
  `tests/harness.test.mjs`.
- **A release request asks**: "commit your verified work on these paths and
  release the lease — only if every change in them is yours; otherwise answer
  `not yet: <path> also carries changes that are not mine`". In one shared
  working tree a file holds both sessions' edits and `commit -- <path>` takes
  the whole file; this header is the only guard — a stated residual. Waypost
  never acts on a message; that a message never justifies a revert,
  `restore`, `stash`, `reset` or `checkout` of another session's work is said
  in the inbox header only.
- **Cleanup**: `waypost inbox` deletes, best-effort, this address's messages
  acknowledged more than 7 days ago by their ack's clock, and `.ack` files
  whose message is gone; unacknowledged ones are never deleted on read. Every
  write of `inbox-seen.<host>.json` drops the ids it no longer finds. `sessions --prune` removes an inbox only when its
  address has no presence record and no claim, and its newest message is
  older than 30 days by the pruning host's clock — the normal path
  (AGENTS.md: never by hand).
- **Reach**: the coordination directory's (ADR-0010); a sandbox that cannot
  write it reads but cannot send or ack, and says so (`EROFS`, `EPERM` —
  macOS Seatbelt — and `EACCES` — Landlock — handled alike).

### 4. Refusals name the next step

`waypost commit`'s lease refusal adds `waypost who <path>` and
`waypost ask --path <path> --release -m '…'` with the **staged path as given
to git** (project-relative), so the round trip finds the same lease; the
claim refusal adds `waypost ask <holder> --story <id> --release -m '…'`,
one line per holder; the merge-starter refusal adds `waypost ask <starter>
-m '…'`, and with no recorded starter `waypost sessions` instead. Each line is
checked in a test through `bin/waypost.mjs` itself, the path the shell
hands it. The shell is unknown (Claude Code on Windows runs Git Bash, Codex
PowerShell), so a path or id is printed bare only when it matches
`^[A-Za-z_][A-Za-z0-9._/+-]*$` — no leading `=` (zsh), `@`, `-`, digit or
`.` (PowerShell would read `1e5`, `0x10` or `.5` as a number), no leading
`/` (Git Bash rewrites it), no `,` (PowerShell), no `%` (cmd). A path that
starts with an unsafe character is printed as `./<path>` — bare if the rest
is safe, otherwise `./<path>` in the quoted forms below — which `leaseKey`
resolves to the same key; refusal paths are staged paths, so never
absolute, and a leading `/` cannot occur. Any other is printed in two
labelled forms, POSIX (`'…'`, `'\''` inside) and PowerShell
(`'…'`, with `'` and `‘’‚‛` doubled); one with any character §3 escapes
gets no shell form, only its escaped literal and a note to quote it by
hand. cmd.exe gets no form of its own — a stated gap. The message text is a
placeholder (`-m '…'`) the agent replaces. `--force` is unchanged.

### 5. Where it lives

New `bin/cli/who.mjs` and `bin/cli/inbox.mjs`, listed in the CLI module test.
`bin/waypost.mjs` has 59 of its 14 000 bytes left and about 5 000 bytes of
comments: they are shortened to make room for the dispatch of
`who`/`ask`/`inbox`, `who` in the commands that do not beat, and the notice
hook (with the `NO_NOTICE` strip on entry); the ceiling is not raised. `gitCommonDir()`
returns `git_dir` too; `selfDescriptor` and `acquire` write both `common_dir`
and `git_dir`. `processPeer` and `startManagedOpenCodeServer` give a
non-surface peer its own `WAYPOST_SESSION_ID`/`WAYPOST_HARNESS` and drop
`WAYPOST_PROC`. `bin/waypost.mjs`'s share is estimated at about 600 bytes.
`docs/cli-reference.md` documents the commands and the release request; the
`waypost-commit` skill names `waypost who <path>` and `waypost ask` beside
`sessions` and `lease list`. AGENTS.md (78 characters left) and the routing
block (3 left) are not changed. Older Waypost versions write no `git_dir`:
their records read as `place unknown`.

## Rationale

1. Finding someone to ask, and asking, is the part of the owner's report
   Waypost can deliver without authenticating sessions.
2. Only facts refuse — a live lease, a claim, a merge in progress — and they
   already do. `who`, places and messages never refuse.
3. `who` shares `leaseKey`/`sameLease` with the code that refuses and is fed
   the same spelling by the refusal, so it names every holder a refusal
   would.
4. Places come from two paths git canonicalises the same way on the writer's
   own host, so they hold across mounts, symlinks, case, submodules and
   separate git dirs without comparing paths from different hosts.
5. Messages are data: bounded per sender and per recipient, escaped,
   labelled self-asserted, never acted on, ordered and expired by the
   recipient's clock; the notice cannot be spent by anyone else.

## Alternatives Considered

### A. Snapshot attribution on every beat
Rejected (draft revision 1): an index lock and filter runs on every command.

### B. `reported` edits as implicit leases
Rejected: no acquire, takeover or release step.

### C. Extend the team inbox
Rejected: its authority, epochs and credentials are not justified between
neighbours.

### D. Remove `--force`, override through an owner-gated release (revision 1)
Rejected for now: without authenticated sessions a borrowed id is a shorter
detour than `--force`.

### E. Wake the recipient through a harness's native channel
Not adopted here: Claude Code's cross-session messaging addresses its own
session names on one machine.

### F. Places by path strings (revisions 2–4)
Rejected: a project-root string against a project-root string misses guest
mounts; `common_dir == project_root/.git` compares a raw string with a
canonical one and fails through a symlink, in another case, in a submodule,
with a separate git dir and on Windows. `git_dir` against `common_dir`
compares two canonical paths from one host.

### G. A rate-limited notice (revision 3)
Rejected: subagents and internal runs spent the window.

## Consequences

**Positive**:
- A blocked session sees who holds or recently worked near a path, in which
  place — the owner's VM and Windows sessions in `this tree (via <host>)` —
  or that nobody recorded did, and can leave any recorded session a message
  it will see on its next command, refused or not.
- Refusals say what to do next, in a spelling `who` resolves.

**Negative / trade-offs**:
- Messages are unauthenticated and asynchronous; one-shot ids may never read
  theirs.
- Inherited and fragmented ids misaddress or split an inbox; Codex in its
  default sandbox is invisible; records from older Waypost versions and a
  moved `coordination_dir` have no place.
- A release request in one shared tree relies on the holder's honesty about
  whose changes a file holds.
- A subagent's ack or reply consumes its parent's message.
- Directory leases are shown, not enforced; orphaned leases stay visible (with
  their age) until their own story lands.
- `who` and today's `sharedTree`/merge-starter checks will disagree about a
  guest on the main checkout until those use the same place function (a
  separate story; it changes refusals).
- `--json` callers do not get the notice; a `waypost` inside a heavy job
  prints it into the job's output.
- A reused worktree name can show an old record under a new worktree; a
  worktree moved with plain `mv` reads as removed.
- A team peer gets an id of its own per start, so a message to a peer does
  not outlive that peer.
- Bare paths only when safe; other paths in refusals come in two shell
  forms, and none for cmd.exe.

**What changes in code / process**: §5; `commit.mjs` three refusal lines;
`sessions --prune` inbox cleanup; `WAYPOST_NO_NOTICE` on the internal spawns
of four launchers, stripped on entry by `bin/waypost.mjs`.

## Acceptance

Tests:
- places: `main` for a plain clone, a root given through a symlink, a root in
  another case, a `--separate-git-dir` checkout and a submodule; `worktree
  <name>` for a linked worktree; a record with another host's root on the
  same tree is `this tree (via …)`; a sibling with its admin dir; a worktree
  made elsewhere `worktree <name> on <host>`; a removed one, one deleted
  with `rm -rf` (admin directory left), a relative `gitdir` resolved from its
  admin directory, a live or `locked` one never removed; a record without `git_dir` is `place
  unknown`; every place is `place unknown` when this process's own tree is
  unknown; a non-ASCII worktree name escaped; a lease's own `git_dir` vs its
  holder's; `acquire` writes `common_dir` and `git_dir`;
- `who`: exact, directory (advisory; directory argument), legacy (ambiguous
  base) leases; vault/root and case pairs; liveness and lease age; a
  sibling's live lease does not hide this tree's sessions; `possibly you`;
  `one-shot` by pid ≠ `proc.pid` and by `seq` 1 without `proc`, with prefix
  and host from the record's fields (a host named `debian-13-6`, a
  `TERMINAL_ENV` id with an all-digit tail), folded by host and harness, a
  record with a null `proc`; recent sessions printed once per call and
  ordered live → stale → ended; a live holder never behind `N more`; the
  24 h horizon on first sight (writer clock behind and ahead) and after an
  observed `seq` change, apart;
  `claim.story`/`doing`; "nobody recorded"; the output cap and `--all`; 50
  paths within the budget; no beat and nothing written to the coordination
  directory;
  observations persisted locally; `--changed`: staged by another session,
  touched-identical, edited, untracked, unborn `HEAD`; no `index.lock`; no
  fsmonitor daemon; a submodule's filter not run; glob and non-ASCII names
  literal; `./-x.md`, `./docs/x.md`, a vault file (`docs/vault/adr/x.md`),
  `docs\x.md` on Windows, an absolute path and a run from a subdirectory
  find the staged path; both sides of a `git mv` in `staged differs`, on a
  case-sensitive file system; a path in another case found under
  `core.ignorecase`, ASCII and non-ASCII (`Äpfel.md`, `Ёлка.md`), a staged
  deletion and both sides of a staged rename; every
  self-reported field escaped; blind-spot lines;
- inbox: the `ask`/`inbox` grammar through `bin/waypost.mjs` — `-m` text,
  `--release` without a value, valued flags taking a value that starts with
  `-`, a flag-valued value refused (`-m --release`, `--path -h`), `--id`
  giving one id to the beat and the sender, `--id -m`, a repeated `--id`,
  `--id=x` and a bare `--` refused with no presence record written under a
  stray id, `--id a/b` sending as the sanitised `a_b`, own `--help`, `--page` checked,
  anything else refused; unknown address refused; ended
  and one-shot recipients warned, for `--reply-to` too; `inbox` prints no
  notice after its list;
  per-sender and per-recipient limits, with the refusal text; serialised-size
  check; size, type, name, symlinked-directory checks; tmp files ignored;
  skipped files listed, not counted; escaping incl. variation selectors;
  first-seen order with a sender clock in the future and a tie; id format for
  `--ack`/`--reply-to`; `--ack-all`, `--ack-all --from`; reading changes no
  message's state; acks across hosts; default output and `--all` pages within
  their byte budgets on the worst-case fixtures above, a page never empty; cleanup: acked after 7 days, unacked kept, orphaned `.ack` and
  stale `inbox-seen` ids dropped, prune rule; `EROFS`, `EPERM`, `EACCES`;
- notice: on every working command while unacked; after a refused `waypost
  commit`; a second message right after the first; absent with `--json`, in
  each internal spawn, in `merge-derived`, and in `team-mcp`/`__waypost-delete`;
  present in a `waypost` started by an internal spawn (the variable stripped
  on entry), with `WAYPOST_NO_NOTICE` exported by the user in a parent shell
  (silences only that process), in a background agent with its own id
  started under `waypost run --heavy` (and, with only the lead's inherited
  `CLAUDE_CODE_SESSION_ID`/`CLAUDECODE` and an empty process table, the
  stated shared-inbox outcome), and under a user's
  `WAYPOST_NO_BEAT`; a team peer (and the managed OpenCode server) started
  from a lead identified only by `CLAUDE_CODE_SESSION_ID` and `CLAUDECODE`,
  with no `WAYPOST_SESSION_ID` and an empty process table, and one started
  from a lead with `WAYPOST_SESSION_ID` and `WAYPOST_PROC` set, gets its
  own id and no notice of the lead's messages; an EPIPE on
  stderr does not change the exit status (Node 20, 22, 24); within its
  budget;
- refusals: the three next-step lines, each run through `bin/waypost.mjs`
  into the intended recipient, path or story, `--release` and text; one
  line per claim holder; a merge with no recorded starter; a safe path bare
  and read back unchanged by `sh`, `bash` and `zsh`; `a,b.md`, `%x%.md`,
  `it's.md`, `Ivan’s.md` in both forms, read back by `sh` and by
  PowerShell where available; `-x.md`, `=x.md`, `@types/x.ts`,
  `.github/x.yml`, `1e5` and `0x10` as bare `./…`; `-it's.md` and
  `--a,b.md` as `./…` in both quoted forms; a control
  or Cf character with no shell form; the lease refusal's path
  round-trips through `who` for a vault file, a root file and a legacy lease;
  `--force` unchanged;
- budgets: `bin/waypost.mjs` within 14 000 bytes; AGENTS.md and routing block
  unchanged.

Before acceptance, on the Linux VM mount and on Windows (over `\\Mac\…` and a
mapped drive): `git rev-parse --path-format=absolute --absolute-git-dir
--git-common-dir`, normalised as `gitCommonDir()` does, prints two equal
paths in the main checkout and `<common>/worktrees/<name>` in a linked
worktree made there — as on macOS. On Windows a "dubious ownership" refusal
over `\\Mac\…` needs `safe.directory` first; without it git fails,
`gitCommonDir()` returns null and that session's presence, leases and inbox
move to `<vault>/.projectstore/` — messages between it and the Mac are
silently not delivered — so the check records which it was. Then, through
the npm-installed `waypost` in PowerShell (the `.ps1` shim, not `node`), a
printed `ask` line, its placeholder replaced by a real text (spaces, `'`,
`"`, Cyrillic), pasted in `powershell.exe` 5.1 and in `pwsh` 7, reaches the
intended recipient with that text — in 5.1 a text with an embedded `"` is
expected to arrive mangled (it passes native arguments unescaped), recorded
as a known limit. And, with another path staged first, `waypost commit -m x
-- <path>` through the same shim: the outcome — only `<path>`, a refusal, or
the whole index — is recorded for the commit-separator story (Context);
this ADR's acceptance waits on the record, not on that story.

Live run (each harness started from its own terminal with no inherited
`CLAUDE_*`/`CODEX_*`/`WAYPOST_*`; `waypost sessions` first shows distinct ids
with the right labels, and the same id across two commands for each):
- Claude Code holds a lease; Codex (escalated, named sandbox mode) finds it
  with `who`, asks for release; the holder sees the notice on its next command
  and replies; the asker sees the reply; then the roles swapped; then
  OpenCode as asker and as recipient;
- both sessions edited the same leased file: the holder's `not yet` is model
  behaviour, observed and recorded, not asserted by Waypost;
- the same checkout from the Linux VM and from Windows: the Mac's `who` lists
  each under `this tree (via <host>)`;
- a Codex session editing a file in its default sandbox: `who` prints the
  blind spot and lists no lease for it.

Measurement: `who` (without and with `--changed`) on 1 and 50 paths, on this
repository and the VM mount, 20 runs each: the git part's p95 under 500 ms,
reported apart from node start-up, or this ADR is revised. The notice's cost
on a working command's exit, with 0 and 200 messages, on this repository,
the VM mount and Windows over `\\Mac\…` (the Parallels shared-folder
redirector): p95 reported, and over 50 ms
on a mount revises this ADR.

## Open questions for the owner

1. Is 24 h the right horizon for recent sessions?
2. Should directory leases refuse a commit (an ADR-0007 change)?
3. Should `who` and unacknowledged messages appear in `waypost brief`?
4. Should read-only roles (critic, reviewer, planner) be kept from seeing the
   notice, so a reviewing subagent is not drawn into the parent's messages?
5. Should a `waypost` inside a heavy job stay silent? Revision 6 prints the
   notice there; the alternative is silencing by identity (`run` passes its
   session id, a nested `waypost` with the same id stays silent and the
   wrapper prints the notice at its own exit).
6. Under D-3, a record whose `seq` changed during a long gap in which this
   worktree read no peers looks freshly changed — live for 150 s and recent
   for 24 h. Should `who`'s horizon take the earlier of the observed change
   and the writer's `at` (the larger age), as `prunePresence` does — at the
   cost of hiding for good a writer whose clock is more than 24 h behind?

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

- 2026-11-22, revision 2: narrowed by the owner. `--force` and the
  owner-gated release are out (no authenticated sessions); the dependency on
  "Session and tree identity" is gone — addressing uses today's ids, their
  fragmentation stated. From pass 1: `who` covers directory leases, labels
  stale/ended, states "nobody recorded" and Codex's sandbox blind spot, uses
  `-z`, `:(literal)`, the empty tree for an unborn `HEAD` and
  `--ignore-submodules=dirty`; the inbox refuses unknown addresses, has
  timestamps, reader-enforced size/type/id limits, Cc/Cf/Zl/Zp escaping,
  explicit acks (a subagent's read does not consume the parent's messages),
  cleanup of orphans; "cannot ask for destructive operations" restated as a
  residual; the notice stays out of `--json` and heavy-job output.

- 2026-11-22, revision 2 → critic: needs revision. Blocker: a lease record
  stores one `path` that is vault-relative inside the vault and
  project-relative outside it, with no base, so `who` cannot normalise it —
  reproduced: a lease on `docs/vault/kanban.md` (`"path": "kanban.md"`)
  refuses another session's lease and commit of a root `kanban.md`; on macOS
  a lease on `readme.md` does not cover `README.md`; directory leases would
  show in `who` but do not refuse at commit. These are defects of today's
  leases, not only of this ADR. Majors: candidates by project-root string
  miss the same checkout mounted from the VM or Windows, and sibling-worktree
  leases lost their "merge conflict on its way" label; a release request in
  one shared tree still asks the holder to commit the asker's hunks (pass 1,
  not stated); inherited ids (a Codex run from a Claude shell, team peers)
  not stated, and the live run can pass or fail for the wrong reason; inbox
  eviction by the sender's clock, no per-sender limit, unbounded output,
  reading deletes; "changed here" from `diff-files` compares stat, not
  content (every path on another host; a `touch` reads as changed), and can
  start `fsmonitor--daemon`. Minors: lease without a presence record, `ask
  --path` only to live holders, "no harness" label, §3 details, cleanup
  clocks, AGENTS.md (78 chars left) and routing-block (4 left) budgets,
  dispatch lives in `bin/waypost.mjs`, measurement threshold, escaping in
  `who`, symlinked inbox directories, notice under `WAYPOST_NO_BEAT`, `who`
  beats, `code_refs`, unborn-`HEAD` empty tree per object format.

- 2026-11-22, revision 3: the lease-key blocker was fixed in code first
  (a2790f1) and `who` now uses `leaseKey`/`sameLease`; directory leases shown
  as advisory; liveness gains `unrecorded`, records gain a place (this tree /
  sibling worktree / other root) instead of a project-root filter; inherited
  ids, Codex's sandbox and other-root limits stated, and the live run starts
  each harness from its own terminal and covers the VM mount and a shared
  edited file; the release request says "only if every change is yours";
  inbox: per-sender limit, recipient first-seen order, unacknowledged never
  deleted on read, acks with the recipient's clock, truncated default output,
  symlinked directories and tmp files handled, variation selectors escaped,
  `--story`, `--reply-to`, a recipient cap, exit codes; the notice is separate
  from the beat and rate-limited; "changed here" is opt-in with a content
  step, no fsmonitor, object-format-aware empty tree; `who` does not beat;
  dispatch and budgets placed in §4, AGENTS.md and routing block untouched;
  measurement threshold restored.
- 2026-11-22, revision 3 → critic: needs revision, no blocker. Majors:
  places — a lease records no root, so `unrecorded` holders have no place;
  `sharesThisTree`'s path fallback calls a deleted nested worktree `this
  tree`; the sibling rule is unnamed (ADR-0010's "same common dir, other
  root" would call deleted scratch worktrees siblings); and the owner's
  VM/Windows sessions on the main checkout land in `other root` with dead
  trees, although today's records already identify the main checkout
  (`common_dir == project_root + "/.git"`, reproduced); the notice's
  10-minute rate limit is spent by subagents sharing the id and by internal
  `waypost team` runs whose stderr nobody reads, it never prints after a
  refusal (`process.exit`), and revision 2's subagent sentence was dropped;
  `--changed` lost staged changes (`diff-index --cached` removed, the empty
  tree now unused) — a path another session staged reads as unchanged.
  Minors: refusals print the vault-relative key, which `who` resolves from
  the project root (no round trip); `who` without persisted observations is
  stuck on first sight (D-3); no per-recipient message cap and `--all`
  unbounded; `bin/waypost.mjs` has 59 bytes for ~230–350 needed, routing
  block 3 characters left; "index last written from another host" and
  blind-spot triggers have no mechanism; a sibling's live lease hides this
  tree's sessions; orphaned leases (no presence record, 376 h in this
  repository) are never pruned, so the inbox rule "no lease left" never
  fires; live-run gaps (Windows, OpenCode, a Codex holder cannot hold a
  lease in its sandbox); escaping list incomplete.

- 2026-11-22, revision 4: places recognise the main checkout from any host by
  `common_dir == project_root/.git` (VM and Windows sessions are `this tree
  (via <host>)`), linked worktrees by `git worktree list`, with `gone tree`
  and `place unknown`, no path-containment fallback, and leases record their
  root; the notice has no rate limit, prints on refusals too, and is silenced
  only in internal runs by `WAYPOST_NO_NOTICE`; the subagent sentence is
  back; `--changed` regains `staged differs` (the empty tree's use); refusals
  print the project-relative staged path; `who` persists observations
  locally; a per-recipient cap of 200 and paged output; the writer checks the
  serialised size; `bin/waypost.mjs` room by trimming comments; blind-spot
  triggers defined, the "index written from another host" promise dropped;
  this tree's sessions are not hidden by a sibling's lease; the prune rule
  ignores orphaned leases (their own pruning is a separate story); live run
  adds Windows and OpenCode and marks `not yet` as model behaviour; escaping
  covers every self-reported field.
- 2026-11-22, revision 4 → critic: needs revision. Blocker: "main checkout
  ⇔ `common_dir == project_root/.git`" compares a raw string (`projectRoot()`
  is the environment, `--project` or cwd) with git's canonical path; it fails
  on macOS for a root given through a symlink (`/var` vs `/private/var`, as
  every presence and commit test sets it) or in another case, for a submodule
  and `--separate-git-dir` (reproduced), and on Windows — five win32 commits
  in this repository carry a `-wt` session id from the main checkout, i.e.
  `isLinkedWorktree()` misjudged it there. Fix proposed: record git's own
  `--absolute-git-dir`; main checkout ⇔ `git_dir == common_dir`; a linked
  worktree's name `relative(common_dir, git_dir)` is host-independent, which
  also replaces `git worktree list` and the "guest worktree reads as gone"
  limit. Majors: ids derived from a parent pid are one-shot — `ask` accepts
  them and nobody reads; "reading changes nothing" contradicts the beat and
  the 7-day cleanup in `waypost inbox`. Minors: what the notice counts
  (skipped files), no mechanism for "not inside heavy output" (`run.mjs`
  passes its environment), `handoff-prepare.mjs` missing from the internal
  launchers, exit-path write must be best-effort; the 200 cap lets a broken
  sender block an inbox (`--ack-all` needed); `gone tree` beside `prunable`
  invites pruning a guest's live worktree; `who` and today's `sharedTree` /
  merge-starter refusal will disagree about the VM (a separate story, the
  owner's call); `git ls-files` rejects `--ignore-submodules`, porcelain
  `diff --cached` handles an unborn HEAD; first-seen ties and state file;
  no output cap for `who`; the waypost-commit skill should name `who`/`ask`.

- 2026-11-27, revision 5: places from `git_dir` against `common_dir`, both
  canonical on the writer's host (verified on git 2.54 for main, linked,
  separate-git-dir, submodule, symlinked root): tree `main` / `worktree
  <name>` / `unknown`, places `this tree (via host)`, `sibling worktree`,
  `worktree <name> on <host>`, `removed worktree`, `place unknown`; no path
  comparison, no `git worktree list`; a Windows check before acceptance.
  One-shot ids marked and warned; `inbox` stated as a working command that
  beats and cleans acked messages, not "writes nothing"; the notice counts
  what `inbox` shows, is written best-effort from the exit path, and
  `WAYPOST_NO_NOTICE` covers five launchers incl. `waypost run` and
  `handoff-prepare`; `--ack-all`/`--ack --from` against a filled inbox;
  `removed worktree` and no prune suggestion; the `sharedTree` disagreement
  and `isLinkedWorktree` defect stated as separate stories; `--changed` uses
  porcelain `diff --cached` and keeps `--ignore-submodules` off `ls-files`;
  first-seen file and ties named; `who` output capped; the waypost-commit
  skill names `who`/`ask`; refusal lines shell-quoted; a subagent's ack
  consumes the parent's message (stated); AGENTS.md 79 characters left.
- 2026-11-27, revision 5 → critic: needs revision (small), no blockers; the
  rev 4 blocker is closed (places reproduced in nine configurations). Should
  fix: `WAYPOST_NO_NOTICE` inherits through `process.env` (`bin/cli/run.mjs`
  `childEnv`, team-host native peers) and silences whole agent sessions —
  set it only on each internal spawn's env, drop `run` or silence by
  session id, test a `run --heavy` agent and a team peer; Facts and the
  Windows check name `git rev-parse --absolute-git-dir --git-common-dir`,
  which prints a relative `.git` — `--path-format=absolute` is what
  `gitCommonDir()` uses; `who` repeats recent sessions per path and one-shot
  records fill the cap — print once, order live → stale → ended, fold
  one-shot ids sharing host and `proc`, a 50-path budget test. Minors:
  one-shot detection by id pid ≠ `proc.pid`; `rm -rf`'d worktrees stay
  sibling and git reuses names; `isLinkedWorktree` is wrong on case,
  separate-git-dir and submodules, not through a symlink; EROFS/EPERM/EACCES;
  quoting per platform; `:(literal)` ignores `core.ignorecase`; escape
  worktree names; `acquire` writes both dirs; notice cost on prl_fs/SMB
  unmeasured; register the exit hook only after `main()`'s early branches.
  Missing: own tree `unknown`, the clock for the 24 h horizon, absolute
  `gitdir` across mounts, cleanup of `inbox-seen` and orphaned `.ack`.
- 2026-11-27, revision 6: `WAYPOST_NO_NOTICE` only in the env object of
  each internal spawn of `bin/waypost.mjs` (team-host's two reconcile spawns,
  team-mcp, handoff-prepare, `runHandoffCommand` at spawn over its callers'
  env), never in `process.env`; `waypost run` no longer sets it (a background
  agent under `run --heavy` sees its messages; open question 5); the exit
  hook only after `main()`'s early branches. Facts and the pre-acceptance
  check name `--path-format=absolute` and the normalisation, verified on
  macOS only; absolute `gitdir` across mounts stated. `who`: recent sessions
  once per call for the uncovered arguments, ordered live → stale → ended,
  one-shot by id pid ≠ `proc.pid` (`seq` 1 without `proc`) folded by host and
  `proc.pid`, cap 20 session lines per call, a 50-path budget, the 24 h
  horizon by observed quiet time; `:(literal,icase)` under
  `core.ignorecase`. Places: own tree `unknown` makes every place unknown;
  `rm -rf`'d worktrees by the `gitdir` target on this host; reused names a
  stated residual; worktree names escaped; `acquire` writes both dirs.
  Inbox: page budgets (8 KiB, 10 per `--all` page), orphaned `.ack` and stale
  `inbox-seen` ids dropped, `EROFS`/`EPERM`/`EACCES`. Refusal lines quoted
  per platform. Notice cost measured on the VM mount. `isLinkedWorktree`
  defect restated (not the symlink case).
- 2026-11-27, revision 6 → critic: needs revision (small), no blockers.
  Should fix: the refusals' `waypost ask … --release "…"` lines do not parse
  — `--release` is in the global `VALUED` set (`bin/cli/core.mjs`, used by
  `capacity --release <id>`), so the text becomes its value; fix the `ask`
  grammar, make `--path`/`--reply-to`/`--from`/`--page` valued, test that
  every printed next-step line parses; the 24 h horizon on first sight is
  the writer's `at` capped at now (`presence-liveness.mjs`, observations per
  worktree in `peers.<host>.json`) — state the D-3 rule and test first sight
  and observed apart; quoting chosen by OS, not shell (Claude Code on Windows
  runs Git Bash), PowerShell also treats ‘’‚‛ as quotes, control characters
  in refusal paths unescaped — print safe paths bare, else per harness from
  registry data; `worktree.useRelativePaths` sets
  `extensions.relativeWorktrees` in the shared config (git ≥ 2.48; Debian 13
  ships 2.47.3) and makes `gitdir` relative, to be resolved from the admin
  directory; `WAYPOST_NO_NOTICE` still reaches a spawned `waypost`'s own
  children (team relay/preflight peers), and a directly started team peer
  inherits the lead's id and so shares its inbox — strip it on entry or use
  an argv flag, restate the peer test. Minors: one-shot folding by host +
  `proc.pid` folds little (VM `proc` is a passing `su`; null on Windows);
  parse ids by `record.harness`/`record.host`; `icase` folds ASCII only, JS
  folds Unicode; inbox budgets do not follow from limits (truncate after
  escaping); `mv`'d or locked worktrees read as removed; merge refusal
  without a starter, several claim holders; notice cost on SMB; the exit
  handler cannot `import()`; References still list `run.mjs`; `inbox`
  itself prints a notice after its list; `scripts/test.mjs` spawn unnamed;
  "working command" = not in `QUIET_COMMANDS`; `--reply-to` warnings;
  `safe.directory` on `\\Mac\…`.
- 2026-11-27, revision 7: `ask`/`inbox` get their own grammar in
  `bin/cli/inbox.mjs` (text after `--`, `--release` without a value, valued
  `--path`/`--story`/`--reply-to`/`--from`/`--page`), refusal lines printed
  in it and parsed back in a test, one line per claim holder, `waypost
  sessions` for a merge without a starter; the 24 h horizon stated as the
  D-3 rule (first sight from the writer's `at` capped at now, then observed
  `seq` changes) with both cases tested; safe paths printed bare, others in
  labelled POSIX and PowerShell forms (`‘’‚‛` doubled), control characters
  with no shell form; `worktree.useRelativePaths` needs git ≥ 2.48 on every
  host and Waypost never sets it, a relative `gitdir` resolved from its admin
  directory; `bin/waypost.mjs` strips `WAYPOST_NO_NOTICE` on entry, a
  directly started team peer shares the lead's inbox (stated); one-shot ids
  matched with the record's harness and host and folded by host and
  harness; case resolution through `ls-files` and the Unicode fold, then
  `:(top,literal)`; inbox entries truncated after escaping, budgets on
  worst-case fixtures; live and `locked` worktrees never `removed`, `mv`
  stated; "working command" = outside `QUIET_COMMANDS`; `inbox` prints no
  notice after its list; the inbox reader imported before the exit hook;
  notice cost on SMB; `safe.directory` in the Windows check; References
  corrected.
- 2026-11-27, revision 7 → targeted critic: needs revision (small), no
  blockers; D-3, `NO_NOTICE` strip, relative `gitdir`, one-shot fields,
  `mv`/`locked`, References and most minors closed. Should fix: a bare `--`
  is likely eaten by PowerShell when `waypost` is the npm `.ps1` shim
  (npm/cli#7375), so every printed `ask … -- "…"` line would be refused —
  carry the text in a valued flag (`-m`) or print `'--'`, and check through
  the npm-installed `waypost` on Windows; the "safe" bare set is not
  shell-neutral (zsh expands a leading `=`; PowerShell splats a leading `@`,
  splits on `,`, `--%` stops parsing) and a leading `-` is read by
  `asksHelp`/`sessionIdFlag` in `bin/waypost.mjs` before `inbox.mjs` —
  bare only for `^[A-Za-z0-9._/][A-Za-z0-9._/+-]*$`, `./` before a leading
  `-`; inbox budgets still do not follow (20 × 3 fields × 300 characters >
  8 KiB, bytes vs characters, `sender.*` untruncated, DEL/C1/Cf grow up to
  6× on screen) — a running byte budget on escaped output; Codex team peers
  do get a read-only shell and the lead's `WAYPOST_SESSION_ID`
  (`team-transport.mjs` `processPeer`), so "never run `waypost`" is wrong —
  strip the id from the peer env or restate. Minors: test the lines through
  `bin/waypost.mjs`; global `--id` and `--help` before the own grammar;
  missing `safe.directory` moves coordination to `<vault>/.projectstore`,
  not just unknown places; `worktree add --relative-paths` writes the
  extension too; "any character §3 escapes", not only control characters;
  no cmd.exe form; NFC/NFD in `sameLease`; an unparsable `at`; a long
  observation gap under D-3 (open).
- 2026-11-27, revision 8: the message text is the value of `-m`/`--message`
  and no `--` is printed (PowerShell drops a bare `--` before the npm `.ps1`
  shim); `ask`/`inbox` skip `asksHelp`/`sessionIdFlag`, their own grammar
  takes `--id` and `--help`, valued flags take any next token; refusal lines
  tested through `bin/waypost.mjs`; bare only for
  `^[A-Za-z0-9._/][A-Za-z0-9._/+-]*$`, `./` before a leading `-`, no shell
  form for any character §3 escapes, cmd.exe a stated gap; inbox budgets as
  running bytes of escaped output (8 KiB default, 10 entries or 32 KiB per
  `--all` page, every self-written field cut at 300 bytes on a boundary);
  `processPeer` drops `WAYPOST_SESSION_ID`/`WAYPOST_HARNESS`/`WAYPOST_PROC`
  from a non-surface peer's env; missing `safe.directory` stated as moved
  coordination and undelivered messages, and the Windows check pastes a
  printed line through the npm shim; `--relative-paths` named; staged
  deletions in case resolution; NFC/NFD and an unparsable `at` stated; the
  Parallels redirector named; `--ack` repeatable; open question 6 on the
  D-3 observation gap.
- 2026-11-27, revision 8 → targeted critic: needs revision (small), no
  blockers; `-m` instead of `--`, the bare set, byte budgets, `./`
  keying and most minors closed. Should fix: the peer still derives the
  lead's id from inherited `TERMINAL_ENV` (`CLAUDE_CODE_SESSION_ID`,
  `CODEX_SESSION_ID`, …) and harness markers (`CLAUDECODE` wins over Codex in
  detection; reproduced on `sessionId()`/`detectHarness()`) — set an explicit
  `WAYPOST_SESSION_ID`/`WAYPOST_HARNESS` for the peer in `processPeer` and
  drop `WAYPOST_PROC`, test with a lead identified only by
  `CLAUDE_CODE_SESSION_ID`, fix the contradicting Consequences line, add
  `team-transport.mjs` to `code_refs`; skipping `sessionIdFlag` for
  `ask`/`inbox` lets the heartbeat run under the ambient id while the
  command acts as `--id` (`bin/waypost.mjs` derives the id and beats before
  dispatch, `sessionId(argv)` calls `sessionIdFlag` itself) — keep the scans
  and refuse a flag value equal to `--id`/`-h`/`--help`, or feed the own
  `--id` to the beat; `who --changed ./-x.md` finds nothing because
  `:(top,literal)./-x.md` matches no path — build the pathspec from the
  `leaseKey`-normalised project-relative path; the same PowerShell `--`
  loss breaks `waypost commit -m … -- <paths>` (it then commits the whole
  shared index) — record as found, its own story, check it in the Windows
  run. Minors: the default inbox view can be empty behind one oversized
  entry, `at`/`reply_to` uncut, path count per entry and the skipped-file
  list unbounded, no cut marker; `--no-renames` in case resolution; open
  question 6 inverted (`prunePresence` takes the larger age); the Windows
  check pastes only a placeholder (test real text in PowerShell 5.1 and 7);
  `startManagedOpenCodeServer` passes `process.env` outside `processPeer`;
  `--page` unvalidated; `-m --release` sends the text `--release`.
- 2026-11-27, revision 9: a peer (in `processPeer` and the managed OpenCode
  server) gets an explicit `WAYPOST_SESSION_ID=<harness>-peer-<random>` and
  `WAYPOST_HARNESS`, `WAYPOST_PROC` dropped — inherited `TERMINAL_ENV` and
  harness markers can no longer rebuild the lead's id; the test lead is
  identified only by `CLAUDE_CODE_SESSION_ID`/`CLAUDECODE`; the Consequences
  line restated; `team-transport.mjs` in `code_refs`. `ask`/`inbox` keep the
  global `asksHelp`/`sessionIdFlag` scans (one id for the beat and the
  sender; own help through `OWN_HELP`), and the own grammar refuses a flag
  value that is a flag or `-h`/`--help`; `--page` checked. `who --changed`
  builds `:(top,literal)` from the `leaseKey`-normalised path;
  `--no-renames` in case resolution. The `commit -- <paths>` loss through
  the PowerShell shim recorded in Context as its own story and checked in
  the Windows run, with real message text in PowerShell 5.1 and 7. Bare
  print narrowed to `^[A-Za-z_][A-Za-z0-9._/+-]*$` (numeric literals, a
  leading `/`), `./` for a path failing only on its first character. Inbox:
  first entry always shown, `at`/`reply_to` cut, 20 `about.paths`, skipped
  list 10 + `K more` within 8 KiB, cut marker, shifting pages stated. Open
  question 6 corrected (the larger age, and its cost).
- 2026-11-27, revision 9 → targeted critic: needs revision (small), no
  blockers; the peer id, the kept scans, `./-x.md`, the inbox minors and
  open question 6 closed. Should fix: "normalised as `leaseKey`" yields a
  vault-relative path for vault files and `\` on Windows — use
  `normPath(relative(root, resolve(root, arg)))`, test a vault file and
  `docs\x.md`; `--no-renames` is needed in every `git diff` of `--changed`
  (`staged differs` drops the old side of `git mv`, reproduced); Acceptance
  lists `=x.md` and `@types/x.ts` in both forms where §4 gives `./…`; the
  `./` rule wrongly covers a leading `/` (refusal paths are never absolute)
  and misses a leading `-` with another unsafe character — prefix `./` on any
  first-character failure and quote the whole if the rest fails;
  `sessionIdFlag` takes any token after `--id` (`--id -m` → `-m`) and the
  beat writes a presence record before `inbox.mjs` refuses — have
  `sessionIdFlag` reject a value starting with `-`, refuse a repeated `--id`,
  `--id=` and a bare `--`, and send as the pinned sanitised id; a background
  agent under `run --heavy` inherits `TERMINAL_ENV` and markers
  (`run.mjs` strips only invented `WAYPOST_*`), so "a session of its own" is
  not guaranteed — state it and test it; skipped-file names are uncut, so
  the 8 KiB is not provable — escape and cut each name to 300 bytes, order
  header → first entry → skipped list → rest; the Windows commit check
  needs another path staged first, and the commit defect has no story yet —
  open one and link it. Minors: a peer test replacing a lead's
  `WAYPOST_SESSION_ID`/`WAYPOST_PROC` (catches `??=`); the cut marker in
  `--all` points at itself, an escaped entry can exceed a 32 KiB page, over
  20 `about.paths` skip-or-cut unstated, "cut further" without a rule;
  PowerShell 5.1 embedded `"` expected to fail; `team-quota-native.mjs`
  also starts Codex with `process.env` (harmless, no turn).
- 2026-11-27, revision 10: `--changed` pathspecs from
  `normPath(relative(root, resolve(root, arg)))` (project-relative, `/` on
  every OS; vault file and `docs\x.md` tested) and `--no-renames` on every
  `git diff`; `sessionIdFlag` ignores a value starting with `-`, the
  grammar refuses a repeated `--id`, `--id=` and a bare `--`, the sender is
  the pinned sanitised id; `./` on any first-character failure, quoted when
  the rest fails, no leading `/` (refusal paths are never absolute),
  Acceptance aligned; a `run --heavy` agent without an id of its own may
  share the lead's inbox — stated and tested; inbox fill order header →
  first entry → skipped list (10 names cut to 300 bytes) → rest, first-entry
  cut rule, `about.paths` over 20 refused by the writer and shown `+K` by
  the reader, an over-page `--all` entry cut without a pointer; peer test
  also replaces a lead's id; PowerShell 5.1 embedded `"` recorded as a
  limit; the Windows commit check records the outcome with another path
  staged, for the new WP-15 commit-separator story, which Context links.
  The owner's call whether further critic passes are needed: the
  remaining risk is in implementation detail the Acceptance tests cover.

## References

- `scripts/lib.mjs` — `gitCommonDir`, `isLinkedWorktree`;
  `scripts/presence-checkout.mjs` — `leaseKey`, `sameLease`, `sharedTree`;
  `scripts/commit.mjs` — `leasesOverStaged`, refusals;
  `scripts/presence.mjs` — `selfDescriptor`, `readLeases`, `acquire`;
  `scripts/presence-liveness.mjs` — first sight (D-3);
  `scripts/presence-storage.mjs`; `scripts/lib-atomic-write.mjs`;
  internal launchers: `scripts/team-mcp.mjs`, `scripts/team-host.mjs`,
  `bin/cli/handoff-process.mjs`, `bin/cli/handoff-prepare.mjs`;
  `bin/cli/run.mjs` and `scripts/test.mjs` (they do not silence the notice);
  `bin/cli/core.mjs` — `VALUED`, `positionals`;
  `scripts/lib-session-identity.mjs` — `TERMINAL_ENV`.
- ADR-0006, ADR-0007, ADR-0010; the rule-compliance ADR.

---

*Last updated: 2026-11-27*
