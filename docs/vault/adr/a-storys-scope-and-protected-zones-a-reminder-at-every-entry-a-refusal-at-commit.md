---
type: adr
id: "a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit"
title: "A story's scope and protected zones: a reminder at every entry, a refusal at commit"
status: proposed
date: 2026-11-07
authors: ["Ivan Morozov"]
tags: []
external_refs: {}
supersedes: null
superseded_by: null
review_status: pending
reviewed_at: null
drafted_by: {"harness":"claude","provider":null,"date":"2026-11-07"}
code_refs: ["scripts/commit.mjs", "scripts/agents-detection.mjs", "scripts/cleanup-limit.mjs", "bin/cli/run.mjs", "bin/cli/capacity.mjs", "bin/cli/clean.mjs", "package.json", "scripts/doctor.mjs", "scripts/lib-frontmatter.mjs", "scripts/lib.mjs", "scripts/story-section.mjs", "scripts/sessions.mjs", "scripts/reconcile.mjs", "scripts/team-legacy.mjs", "scripts/team-integration.mjs", "bin/waypost.mjs", "scripts/capacity-boot.mjs", "scripts/presence-process.mjs", "scripts/presence-host.mjs", "scripts/presence-storage.mjs", "scripts/presence-checkout.mjs", "scripts/team-store.mjs", "scripts/lib-terminal-prompt.mjs", "bin/cli/artifacts.mjs", "bin/cli/core.mjs", "agents/reviewer.md", "docs/cli-reference.md", ".github/workflows/ci.yml", ".github/workflows/release.yml", ".github/waypost/allowed_signers (planned)", "scripts/scope.mjs (planned)", "scripts/lib-controls.mjs (planned)", "scripts/hooks.mjs (planned)", "tests/scope.test.mjs (planned)", ".github/workflows/scope-audit.yml (planned)", ".github/waypost/pin (planned)", ".github/waypost/pin.mjs (planned)", "scripts/audit (planned)"]
related: "ADR-0001 (harness-agnostic core), ADR-0006 (commit protocol; amended here), ADR-0007 (presence and leases), ADR-0008 (token budget), ADR-0009 (artifact integrity), ADR-0010 (coordination follows the repository), ADR-0011 (guards), solo-entry ADR (task trailer), rule-compliance ADR (proposed; shared hook host)"
protect: [{"paths": [".github"], "allow": [], "why": "the audit definition and CI change only with the owner's approval"}, {"paths": ["scripts/audit"], "allow": [], "why": "the code the CI audit and the owner flags run changes only with the owner's approval"}]
guards: []
---

# A story's scope and protected zones: a reminder at every entry, a refusal at commit

| Field | Value |
|---|---|
| **Status** | proposed — revised thirty-four times (2026-11-07 … 2026-11-29) after fresh-context critic passes |
| **Date** | 2026-11-07 |
| **Authors** | Ivan Morozov |
| **Related** | ADR-0001, ADR-0006 (amended), ADR-0007, ADR-0008, ADR-0009, ADR-0010, ADR-0011, solo-entry ADR, rule-compliance ADR |

---

## Context

A coding agent drifts. Asked to add an invoice export, it rewrites the login
flow; told to stop, it returns to it after a compaction. The task and the
project's decisions live in the vault, yet nothing connects them to the files
a commit changes.

What exists today:

- **Reminders.** `brief`, `next`, the routing block, a story's acceptance
  criteria. Advisory.
- **ADR guards (ADR-0011).** Regular expressions over file text, checked by
  `doctor`, blind to which story is in flight.
- **Refusals in `waypost commit`** (`scripts/commit.mjs`): a story claimed by
  another live session, the shared-checkout sweep of `--all`, a foreign lease,
  the team gate. All protect a session from its neighbours, none from itself.
- **Everything that says "who I am and what I work on" is self-asserted.**
  `--story` resolves against the working tree; `sessions --claim` accepts any
  string; `WAYPOST_VAULT` overrides the binding; trailers can be typed by
  hand. Everything in the working copy, the git config and the git common dir
  is the agent's to change.

Thirty-four critic passes found ways for the agent to grant itself permission —
tags, a `grants` key, the story it names, the binding, a `type:` change, an
owners file, a reconfigurable verifier, a launderable history walk, the
owner's forge credentials, "update branch" merges, recombining automatic
merges, a basis tied to a path, a replayable signature, a tag named like the
default branch, Unicode variants a filesystem merges, glob metacharacters,
trailers typed into a message, and renames a porcelain log hides — and showed
that replacing `git commit` breaks users who never use zones. The premise:
**nothing evaluated in the agent's environment, and nothing the agent's
credentials can reconfigure, stops a determined agent;** **per-commit
attribution through merges cannot be made sound;** so the rule judges the net
result, requires every ordinary commit touching a zone path to carry an
allowed story, and pins every approval to a point on the base's first-parent
line after which the path has not moved. Locally the rule catches drift.
Intent is closed only by a required check on the protected default branch,
run from a definition the agent cannot change, under preconditions the owner
keeps. A repository without zones keeps today's behaviour except a
harmless frontmatter parser change (§6) and `waypost log --no-show-signature`.

Constraints: ADR-0001 — no harness hook may be required (an optional git hook
is not a harness hook). ADR-0008 — this ADR adds nothing to the routing block
or the standing context. A vault written by this release must not turn an
older release's `doctor` red. `parseFrontmatter` is line-based.

## Decision

### 1. Threat model

| Threat | Local (agent's machine) | Required check on the protected branch (§3) |
|---|---|---|
| Drift through `waypost commit` | Refused for every zone path the commit touches without a basis | Refused |
| Drift through plain git | Refused where the optional hook (§5) is installed; otherwise not stopped | Refused |
| Intent: an approval, a fence crossed (loosened, lifted or activated), typed trailers | Possible through plain git with hand-typed trailers; recorded; `waypost commit` refuses `Waypost-*` trailers in a message | Refused unless an owner-signed commit pins the exact change (§3) |
| Intent: naming a story that `allow` lists | Accepted, recorded | Accepted, recorded — residual |
| The agent runs in the owner's environment (owner's `gh` token, credential helper, `ssh-agent` with the signing key) | — | **The right-hand column does not apply** |

**Preconditions for the right-hand column** (a checklist in the docs; nothing
proves them):

1. The agent runs as a separate OS user (or on another machine), or in a
   sandbox that cannot write anywhere the owner's process reads — the
   owner's clone and home, `$TMPDIR`, the installs of `node` and Waypost; a
   sandbox under the owner's UID that may write `$TMPDIR` or the clone does
   not meet this. It holds neither the owner's
   forge credentials nor signing key, and pushes only through **a GitHub
   App** (its installation token) granted only Contents and Pull requests
   read and write, Metadata read, Actions, Checks and Statuses read and,
   if needed, Issues — an allow-list, so deployments, workflows, secrets,
   administration and every write on checks, statuses and actions are
   absent (an agent creating a deployment at a fork head's SHA would run
   that commit's `on: deployment` workflow in the base). In a repository
   owned by a personal account GitHub issues no fine-grained token to a
   collaborator; a classic token's `repo` or `public_repo` scope carries
   statuses and deployment statuses with it, and an SSH key pushes
   workflow files without any `workflow` check to every repository its
   account can write, so neither meets the allow-list
   and there the App is the only form; in an organization's repository an
   account that is a member of the organization (an outside collaborator
   gets classic tokens only), with the Write role and a fine-grained token
   with the same allow-list, also qualifies where the organization's
   policy allows such tokens. The App is installed on this repository
   only, not on "All repositories"; its private key, which mints its
   tokens, is held where the agent runs and nowhere the owner's process
   reads; and the agent can write to no other repository the owner
   pulls, installs or runs from (dotfiles, a tap, a Waypost checkout) —
   Waypost's own repository, when it is the project, is fetched by the
   owner only into a signing clone and installed from only by a reviewed
   pin (§3). **The owner runs none of the project's code** — tests,
   `npm install`, IDE tasks, a development link — under their own
   account, only in a sandbox meeting this precondition's rule; for
   Waypost's own repository that includes the rest of Waypost outside
   the audit closure (§3), so development and tests there move to the
   agent's account. The agent holds no SSH key, password, browser session or
   classic token of any account with write access to the repository, and
   the repository has no deploy key with write access; the live runbook
   checks that an SSH push as the agent is refused. Contents write still
   lets the agent send `repository_dispatch`, create releases (a
   `release` event on any tag) and create refs — precondition 4 decides by
   ref for that reason, and no workflow listens for `release` or
   `repository_dispatch` with any right or secret. A token from the owner's own account acts as the
   Repository admin that the approval and tag rulesets let bypass them. A
   tag ruleset on `**` restricts creations, updates and deletions and
   blocks force pushes, with only the Repository admin role in its bypass
   list, so the agent can create, move or delete no tag; a
   branch ruleset on `waypost-approval/**` restricts creations, updates and
   deletions, with only the Repository admin role (the owner) in its
   bypass list. Rulesets and environments in a private repository need
   GitHub Pro, Team or Enterprise; on Free they exist only for public
   repositories.
2. The owner key is protected (a hardware key with touch, or a passphrase not
   cached where the agent runs), and the owner signs from a **signing
   clone** of their own, with their own git configuration and Waypost
   install. A signing clone is used for nothing but signing: no project
   setup (`npm install`, husky, an IDE) has run in it, and none of
   `core.hooksPath`, `hook.*`, `filter.*`, `include.path`,
   `core.sshCommand` or a configured program points inside a working tree.
   The simplest one is a bare clone — `git clone --bare <url>`, then
   `git config remote.origin.fetch '+refs/heads/*:refs/remotes/origin/*'`
   and `git fetch origin` (with `git remote set-head origin --auto` on a
   git that creates no `origin/HEAD` on fetch), so the remote default refs
   of §5 exist (a `--mirror` clone has none and refuses refspecs on push):
   it has no working tree, and the ref forms of the owner flags run in it
   (they move nothing, so they take no leases and no team gate in any
   clone); the index form of
   `--sign` refuses in a bare repository (`rev-parse
   --is-bare-repository`) and needs a working clone with the same
   property. The owner flags read the clone's configuration with
   `--show-origin` and warn in (2) of §4's order when any of those
   settings (`includeIf.*.path` included), or its origin, points inside a
   working tree. Waypost's guarantee is narrow: **from its
   first statement on, and only inside `--sign`, `--approve`, `scope
   show` and `scope pin`**, nothing inside the clone's working tree runs, no file of the
   working tree is signed or shown, programs come only from a checked
   `PATH` and the owner's signing configuration (§4, "Isolation"), and no
   printed command holds a value the agent chose. Everything before and
   outside that is the owner's, and the docs say how:
   - **Launching.** A shebang `#!/usr/bin/env node`, an npm or `.cmd` shim
     and version-manager shims (Volta, asdf, mise, nodenv) find `node` —
     and may read project files — before any Waypost code runs. The docs
     launch the real binary by a stable absolute path (Homebrew's
     `opt/node/bin/node`, not a `Cellar` version; re-checked after an
     upgrade), taken outside the clone, with the pinned commit installed
     by `pin.mjs` (§3, "Adoption") outside any checkout and its owner entry
     `scripts/audit/owner.mjs` launched — never `bin/waypost`: a `#!/bin/sh` wrapper with both paths absolute
     that also sets a fixed absolute `PATH`, unsets `NODE_OPTIONS` (code it
     preloads has run before Waypost's warning), and, for a bare clone
     under a `~/.git` of dotfiles, sets `GIT_CEILING_DIRECTORIES` to the
     clone's parent, for every Waypost call in the signing clone, or a
     PowerShell script doing the same, started as `powershell.exe
     -NoProfile -ExecutionPolicy Bypass -File <script>` (client Windows
     defaults to Restricted; a Group Policy execution policy overrides
     `-ExecutionPolicy`, and the docs check `Get-ExecutionPolicy -List`
     first) — `$env:PATH` set to fixed absolute
     entries, `Remove-Item Env:NODE_OPTIONS -ErrorAction
     SilentlyContinue`, `$env:GIT_CEILING_DIRECTORIES`
     when needed (entries separated by `;`), then `& '…\node.exe'
     '…\<W>\scripts\audit\owner.mjs'` — never `bin\waypost`, never
     cmd.exe inside the clone.
   - **Plain git in the signing clone.** The docs give one recipe, for
     POSIX sh and PowerShell and checked in the live runbook against a
     hostile branch name: `git fetch origin` first (the base), then the
     agent's head through the pull request's number, `git fetch origin
     refs/pull/<n>/head`, with `FETCH_HEAD` resolved at once to the full
     id passed as `<h>` (written `${h}`, which zsh does not reinterpret),
     never by branch name. The owner's commit is pushed to
     `refs/heads/waypost-approval/<full id>`, a branch only the owner can
     write (precondition 1), and merged through its own pull request; the
     owner then closes the agent's (GitHub closes it by itself only after
     a merge commit with the agent's head unchanged). A re-sign of an
     approval pull request after "update branch" signs its tip and is
     pushed to the same approval branch: when `for-each-ref --points-at
     <h> refs/remotes/origin/waypost-approval/` names exactly one branch
     whose suffix is a full object id of the clone's format, the printed
     push names that id, otherwise the new commit's. A
     branch name is never typed or pasted into a command line. **A tree
     whose workflow files differ from the default branch's** is never
     pushed to the base repository: a branch there would run those files
     with whatever `permissions:` they ask for — a file raises the token
     above the repository's default — before any check is red, and
     precondition 4 audits only the repository's own files. This is
     decided by content, not by origin (a fetch refspec such as
     `+refs/pull/*/head:refs/remotes/origin/pr/*` in `~/.gitconfig`, or a
     remote for the fork, makes any head the tip of a remote-tracking
     branch): the owner flags print no base push when any path under
     `<new>:.github/workflows/` differs from the current default ref of
     **the base remote, which for the owner flags is always `origin`**
     — the remote the signing clone was cloned from; other remotes, a
     fork's included, count for none of their checks, and its
     `refs/remotes/fork/HEAD` is never compared with. Content is compared
     as tree entries: the mode of `.github` (a tree, `040000`, on both
     sides) and the `(mode, oid)` of `.github/workflows`, so a symlink or
     gitlink in their place differs while a change elsewhere under
     `.github/` does not; a second entry in `<new>` whose name folds (§2)
     to `.github` or `.github/workflows` counts as differing — no base
     push, the signature itself unaffected. A missing
     `refs/remotes/origin/HEAD` is a refusal with the recipe's `set-head
     origin --auto` line; the owner flags print the id and committer date
     of the default ref compared with whether or not a push is printed, so
     a stale one is visible. The rest of `.github/`, local actions
     included, is pull-request code like any other and runs under
     precondition 4. An agent's same-repository head differs too when it
     was cut before the owner changed a workflow on the default branch,
     or copied a stale branch's file. Whenever the workflow files differ
     the owner flags print both ways out and no push: "if the branch is
     behind the default branch, update it, fetch and approve again"; "if
     the pull request changes a workflow file, the agent reverts it, or
     it goes through the fork recipe below". The index form of `--sign`,
     which moves the branch and prints no push, prints the same warning
     when the workflow files differ. The owner's own change to a workflow
     file — a pin upgrade of `scope-audit.yml` among them — is not a
     fence-commit path, so the index form refuses it: the owner commits it
     on their own branch in a working clone with the same property and runs
     `waypost commit --approve HEAD --base <b>` there; no base push is
     printed, as for any differing workflow, and the owner pushes the
     approved commit under their own account with their own command — the
     content is theirs, which is what the rule exists to establish. When a fork's head
     differs, the owner flags warn in (2) and (4), and the docs give a
     second recipe,
     checked in the live runbook against a hostile branch name: the
     fork's owner, repository and branch are read only into quoted shell
     variables from `gh pr view <n> -R "$(git remote get-url origin)"
     --json
     headRepositoryOwner,headRepository,headRefName,maintainerCanModify,isCrossRepository`
     (without `-R`, `gh` may pick an `upstream` remote; the recipe prints
     `git remote get-url origin` first),
     the recipe stops unless `isCrossRepository` and `maintainerCanModify`
     are both true (GitHub
     documents it for forks owned by personal accounts), and the push is
     `git push "https://github.com/${owner}/${repo}.git"
     "${id}:refs/heads/${name}"`. For an organization's fork, or without
     that permission, the owner runs `git update-ref refs/waypost/bundle
     <full id>` and `git bundle create <file> <full
     h>..refs/waypost/bundle` (a bundle needs a ref; a raw id is refused
     as empty), and the contributor runs `git fetch <file>
     refs/waypost/bundle` and `git merge --ff-only FETCH_HEAD` (or a plain
     merge when their branch has moved past `<h>`) — never a cherry-pick
     or rebase, which drops the signature; the owner then deletes
     `refs/waypost/bundle`. Pushing a fork's tree to `waypost-approval/`
     also skips GitHub's approval gate for a first-time contributor's
     workflows; the workflow rule above is what makes that safe. The owner
     never runs Waypost outside the audit closure: staging before an index
     `--sign` is plain `git add` under the wrapper's environment, and
     `adr/README.md` and the derived views are reconciled by the agent in a
     later ordinary commit (they lie outside every zone).
3. The protected branch is the default branch, requires the audit check
   (source: GitHub Actions) with no bypass, requires branches to be up to
   date, and allows merge commits or squash only. No merge queue.
4. Decided by the ref a run executes, whoever starts or re-runs it
   (the Write role may re-run any run, with its original actor, commit
   and ref): every run on a ref other than the default branch and
   release tags (any tag: only the owner creates tags, precondition 1)
   — the agent's branches, `waypost-approval/**`,
   `refs/pull/*` — has read-only permissions and no secrets. So no
   workflow file on any branch asks for more on such refs: GitHub lets
   a token without the workflow right commit a file identical to one on
   any other branch, so a stale branch's version counts, and
   `permissions:` in a file raises the token above the repository's
   default. The repository's default workflow permissions are read, and
   Actions may not create or approve pull requests. Runs on the default branch that the agent's
   actions reach (`pull_request_target`, `workflow_run`,
   `issue_comment`, `workflow_dispatch`, `repository_dispatch`) never
   run the pull request's code and read its artifacts and caches only
   as data — the audit workflow reads the head as data. The default
   branch and the tags hold the agent's merged code too (precondition 3
   requires no review outside zones), so trust by ref is not enough
   there, and a checklist by rights applies to the workflow files at
   every branch and tag tip of the base (and, until open question 2 says
   only tips count, at their history): a job started
   by anything but a push to the default branch, `schedule` or a push of
   a release tag holds no `checks`, `statuses`, `actions` or
   `deployments` write and names no environment; no job anywhere that
   runs code outside a zone holds `checks` or `statuses` write (a test
   reporter could post a passing `scope-audit` on another head); the
   name `scope-audit` is the audit's alone: outside the audit workflow,
   which listens to `pull_request_target` only, every job's displayed
   name — its `name:`, or its id when it has none — is a literal that,
   trimmed and compared without case, is not `scope-audit`, with no
   expression and no matrix value, so a
   copied file cannot post a check of that name; no field the agent
   sets (a title, a body, a commit message, an author's name or email,
   `head_ref`, `ref_name`, a release's name or body, inputs,
   `client_payload`) is interpolated into `run:`, `with: script:`,
   `name:`, `run-name:`, `runs-on`, `environment:` or `concurrency:` —
   such fields pass through `env:` only and are read in a step as `$X`,
   never as `${{ env.X }}`, and never reach an action input that the
   action itself splices into a shell; none is written to
   `$GITHUB_ENV`, `$GITHUB_PATH` or `$GITHUB_OUTPUT` except as a whole
   value behind a random heredoc delimiter, and no step sets
   `NODE_OPTIONS`, `BASH_ENV` or `LD_*` from anything. **Secrets that could get round
   the rule** are any credential that can bypass a ruleset or administer
   the repository, push workflow files, create, update or delete tags,
   write checks, statuses or actions, approve an environment, or write
   to any repository the owner pulls, installs or runs from
   (precondition 1), Waypost's own among them; such a secret lives only in an environment whose required
   reviewer is the owner, with "prevent self-review" off so the owner
   can approve their own run, and no job that runs code outside a zone
   names that environment or references the secret in any step (a step
   before it would read it from the runner). Required reviewers in a
   private repository need GitHub Enterprise; without it such a project
   holds no such secret. Every job that runs code outside a zone, or
   holds a write right, `id-token` or a secret, runs on a GitHub-hosted
   (or single-use) runner, no runner is shared between such jobs, and no
   self-hosted runner carries a hosted runner's label; no job with a
   write right, `id-token` or a secret restores or saves a cache (runs on
   the default branch write its cache scope) or downloads an artifact of
   another run; actions are pinned by full commit SHA.
   In a private repository the settings that
   send write tokens and secrets to workflows from fork pull requests
   are off. This precondition and the workflow rule of precondition 2 both
   rest on open question 2: if a token without the workflow right may
   create a branch at an existing commit whose workflow files differ,
   the agent can bring workflow files of its own, and precondition 6
   must settle it first.
5. The Actions event policy allows `pull_request_target` for the audit
   workflow file (blocked by default in public repositories from 2026-12-02).
6. Open question 2 is answered on a throwaway repository before this column
   is claimed for a project.

### 2. A protected zone

```yaml
protect: [{"paths": ["src/auth"], "allow": ["WP-12", "WP-30/story-rotate-tokens"], "why": "auth was settled here"}]
```

- A top-level frontmatter key of an ADR (an unknown guard kind is an `issue`
  in today's `doctor`; an unknown key is ignored). `paths` — **literal path
  prefixes** relative to the repository root: a path is in the zone when,
  after folding, it equals an entry or starts with the entry followed by `/`.
  `allow` — epics or stories (`<epic>/<stem>`) of the ADR's vault; may be
  empty. `why` — ≤ 160 characters, single-line text (§4); printed only as
  quoted data. This ADR itself carries `protect` over `.github` and
  `scripts/audit` with an empty `allow`.
- **Folding**, applied to entries and paths alike: map Georgian Asomtavruli
  (U+10A0–10C5, 10C7, 10CD) and Nuskhuri (U+2D00–2D25, 2D27, 2D2D) to
  Mkhedruli — the union of what HFS+ and APFS join among those blocks, at the
  price of four-letter classes that only over-refuse; remove the code points HFS+ ignores (U+200C–200F,
  U+202A–202E, U+206A–206F, U+FEFF); NFD; map each code point through
  `toLowerCase()`, `toUpperCase()`, `toLowerCase()`; NFD again. It is
  idempotent, never creates or removes `/`, and joins every pair APFS, exFAT
  (NTFS's up-case table) and HFS+ treat as one name in a probe of 8 588 code
  points and the multi-code-point forms (`ss`, `i̇`, `ff`, `st`, Hangul
  jamo); it joins some pairs they keep apart (`ı` and `i`) — over-refusal,
  never under.
- **Candidates**: files whose path is `adr/<name>.md` or ends in
  `/adr/<name>.md` (a vault may sit at the repository root), found with `git
  ls-tree -r -z --name-only <rev>` and a filter in Waypost, whose frontmatter
  holds a `protect` key; `ls-tree` runs with `--full-tree` and blobs are
  read with `GIT_NO_LAZY_FETCH=1`. The ADR's vault is the directory above
  `adr/`; `allow` stories and exempt paths resolve against the vaults of the
  **base**, never through the binding or `WAYPOST_VAULT`. No base (an
  unborn `HEAD`, or a root commit without a remote default ref): no
  zones. Discovery is cached by the base's tree id and the reader's version; a
  commit's own candidates come from `diff(b, c)`.
- **The strict reader** (in `scope.mjs`, not `parseFrontmatter`) fails on:
  opening or closing `---` that is not a whole line; a duplicate frontmatter
  key; a duplicate key inside the `protect` JSON; `protect` not a JSON list of
  objects; `paths` not a non-empty list of strings; an entry with an empty
  segment (a leading, trailing or doubled `/`), a `.` or `..` segment, or
  `*`, `?` or `[`; a `paths` or `allow` string holding any code point
  outside the single-line set of §4 (Default_Ignorable, Cc, Cf, Zl, Zp, Co,
  Cn, non-ASCII spaces, blank glyphs), or a segment with a leading or
  trailing space — so `src/a\u{34f}uth` is a reader failure, not a
  silently empty zone; `allow` not a list of strings; a `type` missing or other
  than `adr`. BOM and CRLF read the same. Scalars (`type`, `status`) go
  through the very scalar step of `parseFrontmatter`, exported for this, and
  are then lowercased — so `doctor` and the reader never disagree on a status.
  A missing or too-long `why` is a `doctor` issue, not a reader failure.
- **Active** while the normalised `status` is `accepted`; any other value is
  inactive; `proposed` reports "would refuse" as `info`.
- **Fail-closed**: a candidate the reader cannot read is an `accepted` zone
  over every path. A head in which a candidate is unreadable while the base
  had it readable **or did not have it** — a new or a `proposed` one
  included — is refused, and `--sign` refuses to sign one; repairing one is
  a fence crossing.
- **Tightening vs fence crossing**, syntactic and conservative. A change to an
  active candidate is *tightening* when the reader succeeds on both
  versions, the status stays `accepted`, and for every old zone the new file
  has a zone whose `paths` include each old entry and whose `allow` is a
  subset of the old one; a `why` change alone is tightening. Tightening needs
  nothing. Every other change to a candidate active or unreadable in the
  base — deletion, a move out of `adr/`, a lowered status, a reader failure
  — is a **fence crossing**. A change to a path inside an active zone is a
  **zone edit**; the two terms are kept apart throughout.
- **Activation is the owner's.** A candidate that becomes active — a new
  file already `accepted`, a `proposed` one accepted, or an `accepted` ADR
  that gains `protect` — is also a fence
  crossing: accepting an ADR is the owner's decision (AGENTS.md), and an
  agent-accepted zone could block others' work. Changing or deleting a
  candidate that is inactive in the base and stays inactive needs nothing,
  except leaving it unreadable, and unless a fence commit in the range
  carries it (§3, `C(q)` and Pins): then it stays as the latest valid
  signature left it, or its whole decision (§3, `D(L)`) returns to the
  base's content.
- **Overlapping zones**: a path inside several active zones needs the `allow`
  of each; zones of two vaults over one path cannot both be satisfied by one
  story unless both `allow` it, otherwise only an approval passes.
- **Exempt paths**: `kanban.md`, `graph.md` and `code-map.md` at the root of
  each of the base's vaults — fixed names, since the layout is machine-local
  binding data and CI has no binding. Index READMEs carry human prose and are
  not exempt. A new candidate in the range makes no path exempt. Separately,
  the fence-commit paths of §3 also include these three names at the root of
  the vault of every candidate the fence commit carries, so the first
  candidate of a vault can land with its derived views.
- **Which story counts for `allow`**: exactly one `Waypost-Story` on the
  commit (none or several: no story). With zones, `waypost commit` writes it
  from `--story`, else from the session's live claim, also beside `--task`
  (amends ADR-0006); a claim-derived story is not checked for foreign claims
  (only `--story` is, as today), and a refusal for a missing story names
  `--story`. It must exist under the ADR's vault in the base and not be
  `done` there. A story created in the same range lands first; a story
  closed on the base before its branch lands no longer counts.
- **Loosening lands first**: zones and `allow` come from the base. A loosened
  `allow` in the same range grants nothing; a zone edit in that range needs
  the base's `allow` or an owner approval of its own.
- **A vault in another repository, or outside git**, has no candidates in the
  code repository's tree; its zones do not apply there. `doctor` says so.

### 3. The rule, and the required check

**The rule** (one function in `scripts/scope.mjs`). Git runs with
`GIT_NO_REPLACE_OBJECTS=1` and `GIT_LITERAL_PATHSPECS=1` (only for the rule's
own calls), full ref names and full object ids, and plumbing only: `git
rev-list --parents`, and `git diff-tree -r -z --no-renames
--ignore-submodules=none --name-only --root --always --format=%x00%H
--stdin` fed one `<commit> <first parent>` line per commit (a root commit
alone). Its output is, per commit, `\0<id>\0` followed either by nothing (an
empty diff) or by `\n<path1>\0<path2>\0…`: after the id the next token is
empty, absent, or starts with `\n`, of which one is stripped (a path may
itself begin with `\n`); anything else, or a fed id appearing other than
exactly once, fails the rule closed. Trailers are read from `git cat-file
--batch` — the bytes after the first blank line only — through
`interpret-trailers --in-place` in batches sized to the platform's command
line, with the parser of §4. No porcelain log, so user configuration (`log.showSignature`,
`core.quotePath`, rename detection, `.gitmodules` `ignore`) cannot change the
result. Given a base
`b`, a head `h` and the zones of `b`, paths are compared as `(mode, object
id)` from `git ls-tree`; an absent path equals only an absent path. For each
path `p` in `diff(b, h)` with `--no-renames` (deletions and both sides of a
rename count) that lies in an active zone, one holds: (i), (ii), or a
fence basis (below):

- (i) every non-merge commit in `b..h` other than a fence commit (below),
  whose diff against its first parent (renames as delete plus add) touches
  `p`, carries a story in the `allow` of every zone over `p`, and at least
  one such commit exists. A commit discarded by a merge (`-s ours`) still
  counts — conservative. Fence commits, fresh or stale, are outside (i):
  their content is judged only by the fence rules below; or
- (ii) a commit `A` in `b..h` carries exactly one `Waypost-Scope-Approval`,
  exactly one `Waypost-Scope-Base: <X>` and no `Waypost-Scope-Fence`, where `X` is a full object id on the first-parent
  line of `b` (`rev-list --first-parent b` contains it), `p` lies in an
  active zone of `X`, no first-parent step in `X..b` changed `p` (each step
  diffed against its first parent), and `h:p == A:p`; in the required check
  `A` is also owner-signed.

A **fence commit** `L` is a commit in `b..h` changing, against its first
parent, only *fence-commit paths* — `<vault>/adr/*.md` and the exempt names
(§2, plus the views of a carried candidate's vault) — and carrying exactly one
`Waypost-Scope-Fence` and exactly one `Waypost-Scope-Base: <X>` with `X` on
the first-parent line of `b`, and no `Waypost-Scope-Approval`; in the
required check it counts only owner-signed. Any other count or mix of these
trailers makes a commit neither a fence commit nor an approval: an ordinary
commit, judged by (i). So does a commit with fence trailers that fails any
other condition — unsigned in the required check, `X` off the line, a path
outside the fence-commit paths. What `L` signs is its net change `diff(X, L)` on
fence-commit paths, which `--sign` prints in full (§4) — including changes
of earlier commits it carries, whether or not its own first-parent diff
touches them.

- **Carries.** `L` *carries* a candidate `q` when `q` is in `diff(X, L)` and
  `q` is active or unreadable in `X` or in `L` (a superseded ADR, its
  successor, both sides of a moved zone path).
- **Fresh.** `L` is fresh for a path `q` when no first-parent step in `X..b`
  changed `q` (the freshness check of approvals), and *stale* for it
  otherwise. For candidates freshness is all or nothing: if `L` is stale for
  **any** candidate it carries, it is valid for none of them — a decision
  spanning several ADRs is taken whole or re-signed. For the other fence-commit paths (`adr/README.md`,
  ADR bodies outside the candidates, exempt views) freshness stays per path.
  `L` is *valid for* a candidate `q` when it is fresh for `q` and no
  candidate it carries is stale.
- **Crossings.** For each candidate `F` whose change `b:F → h:F` is a fence
  crossing, some fence commit `L` valid for `F` has `h:F == L:F`.
- **The signers of a candidate.** `C(q)` is the set of fence commits in
  `b..h` that carry `q`, together with every fence commit descending from
  one of them — whether or not each is valid. Validity is computed from
  direct carries only, so the definitions do not refer to each other.
- **The decision of a fence commit.** `D(L)` is the set of candidates `L`
  carries. It is the unit the owner signs, and the unit of every
  rule below: a decision is kept whole or dropped whole.
- **Pins.** A candidate with a non-empty `C(q)` is pinned. Exactly one
  member of `C(q)` must descend from all the others — the latest, `L*` —
  and either `L*` is valid for `q` and `h:q == L*:q`, or `h:q == b:q` and,
  when `L*` carries `q`, `h` equals `b` on **every** candidate of `D(L*)`
  (the latest decision dropped whole; the base's content is trusted). A
  candidate the latest signer does not carry stays at `L*:q` while `L*` is
  valid for it, otherwise at `b:q`: re-applying an earlier signer's
  version is refused. Returning one candidate of a decision to the
  base while another keeps the signed change — one half of a moved zone
  path, a superseded ADR without its successor — is refused.
  So the latest signature decides, and a latest signature gone stale is a
  refusal until re-signed — never a return to an earlier one. `L*` may have
  an empty first-parent diff: after an "update branch" merge the owner
  re-signs the merge's tree with an empty fence commit. Incomparable fence
  commits (a branch with an older signed one merged in) have no `L*` until
  a commit descending from all of them is signed. A fence commit not valid
  for `q` is never a basis for it. A candidate with an empty `C(q)` is not
  pinned, so editing a `proposed` candidate outside every zone still needs
  nothing. Other fence-commit paths are not pinned and may be reconciled or
  edited afterwards under (i) or (ii).
- **Basis.** For each fence-commit path `q` in `diff(X, L)`, `L` is a basis
  under any zone (including the every-path zone of an unreadable candidate)
  when `h:q == L:q` and `L` is valid for `q` (a candidate) or fresh for `q`
  (any other path). A fence commit is never a basis for a path outside the
  fence-commit paths; those need (i) or an approval.

So one fence commit repairs, loosens, activates or supersedes; a later or
empty fence commit may revise or re-sign it; a further tightening goes in
the next range, where it is free. An approval never covers a fence crossing.
The price of whole-commit freshness is a re-signature whenever the base
changes a candidate the pull request's fence commit carries.

Merge commits are not judged one by one; recombinations and `-s ours`
reverts leave `p` in the net change and need (i), (ii) or a fence basis. A
merge resolution on a branch whose ordinary commits on `p` are allowed is
not attributed (bounded: at least one allowed ordinary commit on `p` must
exist, so an empty `allow` admits none, fence commits included).
A branch merged into the base after an approval does not void it unless the
base's first-parent step changed `p`.

Cost: one `rev-list`, one `diff-tree --stdin` and one `cat-file --batch`
over `b..h`; `interpret-trailers` in command-line-sized batches; in the
required check one `verify-commit` per commit carrying a fence or approval
trailer; per distinct `X` one walk over the first-parent steps of `X..b`.
The count grows with batches and trailered commits, never per path.

**How a change without a story basis is made.** The agent commits it with
plain git (`waypost commit` refuses it) and CI stays red until the owner
approves. The owner working alone, with a remote, commits with plain git
and then runs `waypost commit --approve HEAD --base <b>`; without a remote
there is no required check and the owner flags refuse, pointing at plain
`git commit`. With the hook installed both
flows change; that is the hook story's.

**Owner approval of an agent's change** is one signed commit on top of the
pull request's head, made from the owner's signing clone without touching
a working tree and landed through the owner's `waypost-approval/` pull
request (precondition 2): `waypost commit --approve <h> --base <b>` runs, in the isolated
repository of §4, `git -c safe.directory= -c gpg.format=ssh -c
gpg.ssh.program=<the owner's program> commit-tree <h>^{tree} -p <h> -S` with `Waypost-Scope-Approval` and `Waypost-Scope-Base: <full id of b>`, after the
same base checks as `--sign` (`<b>` an ancestor of `<h>` and on the
first-parent line of `origin`'s default ref); it prints, in the owner-safe
form and order of §4, the diff `b:p → h:p` for every zone path the range
changes and the other changed paths from the rule's plumbing; when a
crossing or a pin in the range is unmet it names them and says "needs
`--sign`" instead of approving (for an unreadable candidate: "repair the
file", which `--sign` then signs) — a range whose crossings and pins already hold is approved for
its zone paths, so a pull request with both a fence commit and an unallowed
zone edit takes `--sign` then `--approve`; when `<h>` is the
current branch's tip and the index's tree — rebuilt in the isolated
repository from `ls-files -s -z`, never `write-tree` in the clone — equals
`<h>^{tree}`, it moves the branch (`update-ref -m "waypost: owner approval" HEAD <new> <h>`);
otherwise it prints the new commit's full id and the push to an
owner-only branch, as §4, "Nothing to paste", describes — unless its
workflow files differ from the default branch's (precondition 2). Approving a commit the hook kept off the branch is the hook
story's.
`safe.directory=` refuses a repository owned by another user; every git call
of `--approve` and `--sign` carries it, inside the isolation of §4. An approval
adds no content, so it takes no leases or claims.
Approvals cover zone paths only. Any later edit of `p` voids (ii), so an
approval lands before further work on the path, or is repeated. Closing a
pull request does not revoke an approval; it lapses when the base's
first-parent line changes `p`, or by rotating the key.

**The required check.** `B` is the tip of the protected branch. If `B` is not
an ancestor of the pull request's head, the audit exits 2 ("update the
branch"); otherwise it runs the rule with `b = B`, `h` = the head, and the
zones of `B`.

- **Trust by induction.** `B` is trusted because everything that reached it
  passed the check.
- **The trusted definition**, `.github/workflows/scope-audit.yml`:
  - `pull_request_target` only; no `if:`, `paths:`, `continue-on-error`; one
    job with a unique name; `permissions: contents: read`;
  - no `actions/checkout`: in an empty directory, `git init
    --object-format=<the project's format, written in the file>`, then `git fetch
    --no-tags origin +refs/heads/<default>:refs/remotes/origin/<default>
    <pull_request.head.sha>` (never `pull_request.base.*`, never a short ref
    name, which git resolves to a tag of the same name first), full history,
    authenticating with the read-only `GITHUB_TOKEN` through `http.extraheader`
    in private repositories;
  - **Waypost pinned by commit, and only its audit closure**: the pin is
    `.github/waypost/pin`, a plain text file of exactly three lines, each
    once and in this order — `url <u>` (`^https://[A-Za-z0-9.-]+/[A-Za-z0-9._/-]+$`),
    `commit <W>` (`^[0-9a-f]{40}$`) and `digest <D>` (`^[0-9a-f]{64}$`),
    `D` the sha256 digest of the subtree `W:scripts/audit`; anything else
    is a refusal. The workflow, `pin.mjs`, `scope pin` and §4's warning
    (2) read it alone, always with `git cat-file blob <ref>:.github/waypost/pin`;
    `scope-audit.yml` holds no pin values. **`pin.mjs`** —
    `.github/waypost/pin.mjs`, inside the `.github` zone, self-contained
    (its own copy of §2's fold, compared with the main one by a test),
    the one script both the audit and the owner run — is read from `B`
    with `git cat-file blob` and run by the runner's `node` (`node ≥ 20`,
    git ≥ 2.38, both checked; any failure exits 2). In a second empty
    bare repository in `$RUNNER_TEMP` created with `--object-format=sha1`
    (a git defaulting to SHA-256 would find no 40-hex id), it runs `git
    -c protocol.allow=never -c protocol.https.allow=always -c
    transfer.fsckObjects=true fetch --depth=1 --no-tags --end-of-options
    <u> <W>` with a bounded retry (an option-shaped URL such as
    `--upload-pack=…` would otherwise run a program), refuses unless
    `cat-file -t <W>` is `commit` and `W:scripts/audit` is a tree, lists
    `ls-tree -r -t -z <W>:scripts/audit`, refuses an entry other than a
    tree or a regular file (`100644`/`100755`: no symlink, no gitlink),
    a path component outside `[A-Za-z0-9._@+-]`, one ending in `.`,
    equal without case to a Windows device name or to `.git`, and two
    entries — files or directories, at any prefix — folding (§2)
    together; writes each blob's bytes from `cat-file --batch` under a
    fresh directory (no filter, no attribute, no checkout); then reads
    every file back **by its tree path from the written directory**,
    checks that the directory holds exactly as many files as the
    subtree, computes the digest from what it read, with each mode taken
    from the tree, never from the disk, and refuses unless it equals `D`
    — so case folding, normalisation, trailing-dot trimming, streams or
    8.3 aliases on the disk written to cannot make the installed program
    differ from the digested subtree. Only the closure exists on disk:
    no `package.json`, `bin/` or other module of Waypost that an import
    could be redirected to (an `"imports"` or `"exports"` map in a
    `package.json` outside the zone would otherwise reroute `#lib` out
    of the closure). The audit then runs `scope-audit.mjs` from there as
    `node <dir>/scope-audit.mjs --base <B> --head <h> --keys <file>`,
    with an environment of `PATH`, `HOME=$RUNNER_TEMP/home`, `LC_ALL=C`,
    `GIT_CONFIG_NOSYSTEM=1` and `GIT_CONFIG_GLOBAL=/dev/null` only — no
    npm, no tag, no registry, no `bin/waypost`. **The digest** is sha256
    over the file entries in the order `ls-tree -r` gives them (byte
    order of path, never re-sorted), each `<mode> SP <path> NUL <sha256
    of the blob's raw bytes, lower-case hex> LF`, paths relative to
    `scripts/audit`; the encoding is injective (a mode of fixed width, a
    path ended by NUL, which git paths never hold), and it holds the
    content to sha256 where the commit id is SHA-1. The audit job itself
    restores and saves no cache, downloads no artifact and uses no
    `setup-*` action. The pull request's tree is read as git objects,
    never executed;
  - **the audit closure**: `scripts/audit/` holds `scope-audit.mjs`
    (the CI entry), `owner.mjs` (the entry of the owner flags, §4),
    `pin.mjs`'s canonical source, `recipes/` and every module they
    import — the rule, the fold, the trailer parser, the strict
    frontmatter and zone reader, the isolation and resolver, the
    `ownerGate` data (a module, with a test that it equals the gate
    fields of `harnesses/*.json`), the owner-safe renderer, signing and
    the Windows CIM table; stories are found at the fixed
    `epics/<id>/stories/`, with no `scaffold/` layout. What these need of
    `lib.mjs`, the team or presence modules is copied in, never imported.
    Physical containment is the control: only the subtree is installed.
    **The closure rules**, checked by the old installed code over the new
    closure in `scope pin` (the test in `tests/` runs the same check as a
    lint, not as a control): every import specifier is `node:<name>`, or
    starts with `./` or `../` and resolves inside `scripts/audit/`, with
    JSON only through import attributes; no dynamic `import()`,
    `require`, `createRequire`, `module.register`, `Worker`, `vm`,
    `eval`, `new Function`, `process.binding`, `process.dlopen` or
    `import.meta` other than in a static specifier; no `process.argv[1]`,
    no use of `Error().stack`; no spawn of `node` or `process.execPath`;
    git is spawned only with `-c` keys from one constant list; the
    environment is read only through one constant list. In Waypost's own
    repository `scripts/audit` is also a zone with an empty `allow` (this
    ADR's `protect`): a change to it needs an owner approval (ii) at
    merge — per path, so it does not guarantee that the closure as a
    whole was ever signed; that guarantee is the pin review below;
  - the owner keys are SSH public keys in `.github/waypost/allowed_signers`
    (an `allowed_signers` text, inside the `.github` zone with an empty
    `allow`), read from `B` as a git object into the file passed as
    `--keys` — no YAML parsing; `scope-audit.mjs` always requires
    `--base`, `--head` and `--keys`, and a missing, empty or unreadable
    list exits 2;
  - signatures verify with `git -c gpg.format=ssh -c
    gpg.ssh.allowedSignersFile=<keys> -c gpg.ssh.program=ssh-keygen
    verify-commit`; only `G` counts; GPG and X.509 never do.
- **The definition protects itself**: `.github` lies in this ADR's zone with
  an empty `allow`; changing the audit, including its pin, needs an owner
  approval. **A pin upgrade is reviewed by reading the whole closure
  diff**, not by replaying signatures. The owner, in a signing clone of
  Waypost's repository (precondition 2), runs `scope pin <new W>
  --project <a clone of the project>` through `owner.mjs`. It reads the
  old pin from the project's `origin` default ref (never typed),
  recomputes the old subtree's digest and refuses unless it equals the
  old `D`; applies `pin.mjs`'s entry checks and the closure rules to the
  new subtree; and prints, in the owner-safe form of §4, the diff of
  `<old W>:scripts/audit` against `<new W>:scripts/audit` — every
  changed path in full, escaped (the closure holds text only; a
  non-text file or one over the size limit is a refusal) — then
  `[y/N]`, and only on `y` the new pin's three lines, the command `git
  cat-file blob <new W>:scripts/audit/pin.mjs` for the new
  `.github/waypost/pin.mjs` (hex ids and fixed words only), and the
  install command of "Adoption". The upgrade commit replaces `pin` and
  `pin.mjs` together. Signatures in the range are printed only as
  information (which closure changes carried an owner approval), and so
  are a new `W` not reachable from `origin`'s default ref or not a
  descendant of the old (a rollback is allowed) — squash merges, key
  rotation and ranges before the zone existed change nothing in the
  guarantee: the audit runs exactly the subtree `D` names, and the owner
  has read every byte of it that differs from what they read before. No
  tag, release workflow, runner, `npm pack` or registry lies between the
  owner and it. For a project other than Waypost the owner reads the
  same diff; whether they trust Waypost's maintainers instead of reading
  is their choice, and the docs say so. An old `W` no longer served is a
  refusal naming the first-pin procedure; a new one no longer served
  fails the audit closed (break-glass). **The first pin** has no old
  side: the owner reads the whole closure of `W₀` with plain git in a
  bare clone under §4's environment (`GIT_CONFIG_GLOBAL=/dev/null`,
  `GIT_CONFIG_NOSYSTEM=1`, `-c core.quotePath=true`, `-c
  attr.tree=<empty tree id>`, `show --no-textconv --no-ext-diff
  <W₀>:scripts/audit/<path>` piped through `cat -v`) or on a separate
  machine, and runs `pin.mjs` taken with `git cat-file blob
  <W₀>:scripts/audit/pin.mjs` for `D`.
- **Adoption.** The pull request that adds `scope-audit.yml` and read-only
  `permissions:` to `ci.yml` lands before this ADR becomes `accepted` (after
  that, `.github` is a zone); it is not checked, and the check can be made
  required only after its first run. The starting `B` is recorded in an ops
  note. Before that pull request the owner installs the pinned commit's
  closure with `pin.mjs`: the first time the one taken with `git
  cat-file blob <W₀>:scripts/audit/pin.mjs` after the first-pin review,
  afterwards always the installed, reviewed
  `<install>/<old W>/scripts/audit/pin.mjs` — never one read from
  `origin/HEAD` or a working tree, since the agent can write the
  default branch while `.github` is not yet a zone or the check is
  suspended. It runs from a temporary file outside any checkout by an
  absolute `node`, with the same fetch, entry checks and written-back
  digest; each `W` goes into a fresh directory `<install>/<W>/`, with
  the pin's three lines recorded in `<install>/<W>.pin` beside it, and
  the owner points the wrapper's absolute paths at the new directory and
  passes the record to `owner.mjs` as `--installed <file>` — and launches it with absolute
  paths (precondition 2); `node` from Homebrew or nvm is fine, and no
  development link is ever used for the owner flags. The adoption pull
  request's `.github/waypost/pin.mjs` is checked by the owner with `git
  cat-file blob` of both and `cmp` under the wrapper's environment
  against `<W₀>:scripts/audit/pin.mjs`, and its `pin` against the
  first-pin values. The wrapper and the plain-git recipes of
  precondition 2 are taken from `<W>:scripts/audit/recipes/` of a
  reviewed `W` with `git cat-file blob`, never from a rendered page or a
  working tree; `docs/cli-reference.md` only points at them. Accepting
  this ADR is then the first signed fence commit (it activates the
  zones over `.github` and, in Waypost, `scripts/audit`), with the audit
  already required and green.
- **Break-glass.** When the audit cannot run, the owner suspends the
  requirement, records `B` and the reason in an ops note, runs `owner.mjs
  scope audit --range <recorded B>..<B>` from the installed closure for
  information, and re-enables it; induction
  restarts from `B` by the owner's decision, and the note says so.

### 4. Trailers, signing, text

- **One trailer parser.** The rule and the audit run `git -c
  trailer.separators=: interpret-trailers --parse --no-divider` **outside any
  repository and configuration**: in an empty temporary directory under
  `GIT_CEILING_DIRECTORIES`, with `GIT_CONFIG_NOSYSTEM=1`,
  `GIT_CONFIG_GLOBAL=/dev/null` (`NUL` on Windows), and with `GIT_DIR`,
  `GIT_CONFIG_PARAMETERS`, `GIT_CONFIG_COUNT`, every `GIT_CONFIG_KEY_<n>` and
  `GIT_CONFIG_VALUE_<n>`, and `GIT_CONFIG_SYSTEM` removed from the
  environment — so local, include and environment configuration cannot
  change the parse. Locally and in CI the parse can still differ by git
  version (a residual). Trailer keys are compared ASCII-case-insensitively
  everywhere: in the refusal, in reading approvals and fence commits, and in counting
  `Waypost-Story`. `waypost log` keeps `git log`, with `--no-show-signature`.
- **With zones**, `waypost commit` parses the **assembled** message with that
  parser and refuses it unless its `Waypost-*` trailers are exactly the ones
  Waypost composed. Every value Waypost writes is reduced to one line first.
  `composeMessage` appends its block to the author's last paragraph only if
  that parser already reads that paragraph as trailers; otherwise it starts a
  new paragraph.
- **There is no local override.** A zone path without a story basis needs an
  owner approval (`--approve`), which locally is checked on content but not
  on signature, and in CI only counts signed.
- **`--approve` and `--sign` are the owner's**, behind the same gate as `--stall
  off` (`bin/cli/run.mjs`): `gateCheck` walks the process ancestry and never
  trusts `WAYPOST_HARNESS`; an interactive terminal is required on stdin,
  stdout and stderr (the question goes to stderr); after the diff is
  printed the owner answers `[y/N]`, which for the owner flags has no
  timeout (the other gated commands keep `askYesNo`'s 60 seconds). `T`,
  `<h>` and `<b>` are fixed before the question; the question and
  `commit-tree -S` (a touch or a 1Password dialog without timeout) both
  come before the branch moves, so nothing waits on the owner's reading or
  touch — the signed commit exists unreferenced until then. The index
  form then re-reads `HEAD` and the index, refuses if either changed,
  and runs `update-ref`. A refusal names the evidence
  (the harness and how it was seen) and says "ask the owner", never the
  command. The docs say: run them from a terminal outside any harness or IDE
  agent. This is a guard against drift, not against an agent holding the
  key: such an agent can sign with plain `git commit-tree -S` (precondition 2).
  The owner flags take no leases, no team gate and no claims, in any
  form: under precondition 1 no other session writes the signing clone
  or the working clone the owner signs in, and the index form re-reads
  `HEAD` and the index before `update-ref` as above.
- **Isolation of the owner flags.** Every command a git hook, a config
  hook (`hook.<name>.command`), a filter, a diff or merge driver, an
  fsmonitor or a `PATH` lookup could start is out of reach:
  - **The entry**: the owner flags — `commit --approve`, `commit
    --sign`, `scope show`, `scope pin` and `scope audit` — run only
    through `scripts/audit/owner.mjs` of the installed closure, in one
    process: no dispatcher, child script, config read, migration or
    heartbeat; its harness detection is `ownerGate`'s (§4, above), from
    the closure's own data. `bin/waypost` is never the owner's entry;
    with those arguments it exits 2 naming `owner.mjs` — a hint, not a
    control, since its static imports have run by then.
  - **The process first**: the first statement of `owner.mjs` finds the
    working tree from `argv` alone (after a leading `--project <dir>`),
    spawning nothing, and every later spawn goes through the resolver
    below. **The working tree**
    here is a set of directories found without spawning, from the project
    root as `projectRoot()` picks it (the last `--project`,
    `WAYPOST_PROJECT_DIR`, `CLAUDE_PROJECT_DIR`, or the cwd): the nearest
    enclosing directory holding `.git`; a superproject above it only when
    that `.git` is a file pointing into the superproject's
    `.git/modules/` (an unrelated `~/.git` of dotfiles does not count);
    and every worktree of the repository — the main one and each
    `<common dir>/worktrees/*/gitdir` target, a relative `gitdir`
    (`worktree.useRelativePaths`) resolved from `<common
    dir>/worktrees/<n>/`. `.git` is looked for first at every level, as
    git does, so a root holding `.git` is a working tree whatever else
    it holds. The set is built from markers alone: a root without `.git`
    that holds `HEAD`, `objects/` and `refs/` is a bare root; its linked
    worktrees join the set unconditionally (a bare common dir has no main
    worktree — never its parent directory, as `mainWorktree()` would
    give); and the walk goes on upwards from it: an enclosing `.git` is
    a refusal naming it, unless the owner's `GIT_CEILING_DIRECTORIES`
    (precondition 2's wrapper) stops the walk below it — how a bare clone
    under a `~/.git` of dotfiles is accepted. A bare-looking directory
    committed inside a clone therefore never empties the set. Only after
    the `PATH` check does the resolved git validate the root: for a bare
    root, `-c safe.bareRepository=explicit --git-dir=<root> rev-parse
    --is-bare-repository` must print `true` and `core.worktree` must be
    unset, or it is a refusal. Every git call on this path carries `-c
    safe.bareRepository=explicit` and names a bare repository — the
    accepted root or the temporary one below — with `--git-dir`. The
    owner flags need git 2.38 or later (`safe.bareRepository`;
    `--path-format` 2.31, `--pathspec-from-file` 2.26) and refuse an
    older one, naming its version. The
    check refuses when a `PATH` entry is relative, or (on POSIX) empty, or
    its realpath lies inside the working tree — decided by comparing
    `(dev, ino)` (read with `bigint: true`) of the realpath's ancestors
    with those directories', so case, normalisation and links do not
    matter; a missing or unreadable entry is skipped, and on Windows empty
    entries are skipped and quotes stripped, as libuv and Git for Windows
    do. It also refuses when `process.execPath` lies inside the working
    tree, or Waypost's package root holds `.git` (a checkout, as with
    `npm link`) — a guard against an honest mistake, not against an
    agent, who could edit this very check; `node` and Waypost inside some
    other git tree (Homebrew's prefix, `~/.nvm`) are accepted, and a
    non-empty `NODE_OPTIONS` or `execArgv` is warned about in (2) and
    again before `[y/N]`. On Windows
    Waypost sets `NoDefaultCurrentDirectoryInExePath=1` in its own
    `process.env`, which libuv reads in the spawning process.
  - **One resolver for every spawn**: on this path every program — `git`,
    `ssh-keygen`, `ps` (`gateCheck`),
    and `tasklist` and `powershell` on Windows —
    is resolved, when first needed and per platform, to an absolute path by
    walking the checked `PATH`, and the realpath of what is found must lie
    outside the tree; not found when needed is a refusal — `ps` included,
    so the owner flags never fall back to environment markers alone (the
    other gated commands keep that fallback). On Windows the owner flags
    take their process table from CIM through `ownerProcessTable()`, used
    for the owner flags only — the other `ownerGate` callers (`run
    --stall off`, `capacity --disk`, `clean --limit`) keep the markers
    on Windows; `processTable()` stays null on Windows, so the
    heartbeat, liveness, `sessions --prune`, `doctor` and every other
    command there are unchanged (presence on Windows is its own story
    under ADR-0007). It runs the resolved
    `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe` with
    `-NoProfile -NonInteractive`, `PSModulePath` set to `$PSHOME\Modules`,
    and a command that sets `[Console]::OutputEncoding` to UTF-8 and prints
    `ProcessId`, `ParentProcessId`, `Name` and the creation time in Unix
    seconds computed inside PowerShell (as `scripts/capacity-boot.mjs`
    does, with an empty `CreationDate` — PID 0 — printed as null per
    row, never failing the command) — no `CommandLine`, so a harness
    run as `node.exe` is seen by its markers only — with an explicit
    timeout of 30 seconds and `maxBuffer`; the table is judged by its
    parsed rows, not the exit code; the ancestry walk stops at a parent
    created after its child (a reused pid); no parsable rows or a timeout
    is a refusal that says "try again". The acceptance runs the owner
    flags' passing scenarios with `NODE_OPTIONS=--import=<recorder>`
    against `owner.mjs`; the recorder wraps `child_process` (and calls
    `syncBuiltinESMExports()`), writes one record per process (pid and
    `argv[1]`) and a mark when the check passes, and the test requires
    exactly one process record and asserts that no spawn precedes the
    mark, that no spawn uses `shell: true`, and that every spawn's
    program is an absolute path the resolver returned. Parsed git output on this path is read under `LC_ALL=C` with
    `LANGUAGE` removed.
  - **The owner's signing setup**: one `git -c core.fsmonitor=false config
    -z --show-origin --get-regexp` in the normal scopes reads `user.name`,
    `user.email`, `user.signingKey`, `gpg.ssh.program` and
    `gpg.ssh.defaultKeyCommand`. It is refused only when a value's origin,
    realpath'd, lies inside the working tree but outside the git dir and
    the common dir (an `include.path` into the tree; a relative `file:`
    origin is resolved from the repository root), or when the program
    either names resolves into the tree; a relative program path holding
    a slash is refused, a bare name goes through the resolver. The values
    are passed as `-c` to `commit-tree -S` only, so `op-ssh-sign`, the
    Windows OpenSSH agent and a FIDO `ssh-keygen` keep working; without
    `gpg.ssh.program` it is the absolute `ssh-keygen`; `gpg.format` is
    always `ssh`. Local signature checks use the absolute `ssh-keygen`
    with the base's `allowed_signers`, as CI does, never the owner's
    program.
  - **Environment**: every other call runs with `GIT_CONFIG_NOSYSTEM=1`,
    `GIT_CONFIG_GLOBAL=/dev/null` (`NUL` on Windows), `GIT_ATTR_NOSYSTEM=1`,
    `GIT_NO_LAZY_FETCH=1`, `GIT_NO_REPLACE_OBJECTS=1`, `GIT_TERMINAL_PROMPT=0`,
    `GIT_LITERAL_PATHSPECS=1`, `GIT_CEILING_DIRECTORIES`, and every other
    `GIT_*` variable removed (git's test-only
    `GIT_TEST_ASSUME_DIFFERENT_OWNER` is kept: it can only make git refuse),
    with `-c core.hooksPath=<an empty temporary directory> -c
    core.fsmonitor=false -c core.attributesFile=/dev/null`.
  - **The work** — diffs, the index's tree, `commit-tree -S`, local
    signature checks — happens in a temporary bare repository (`git init
    --bare --object-format=<the clone's rev-parse --show-object-format>`
    in a `mkdtemp` directory of mode 0700 under `$TMPDIR`, removed
    afterwards) with no HEAD, no attributes (`-c attr.tree=<the empty
    tree>`), no worktree and no configuration but the `-c` values Waypost
    passes (the clone's `core.sharedRepository` among them), reading and
    writing objects through `GIT_OBJECT_DIRECTORY` set to the clone's
    `rev-parse --git-path objects` (the common dir's, so a linked worktree
    works), so the signed commit lands in the clone without a hook. The
    temporary repository has no remote, so nothing is fetched lazily; an
    object the review, the rule or the signature needs that is missing —
    both sides of every entry of `diff-tree -r --no-renames -z <b> <T>`,
    the candidate blobs at every fence commit in `<b>..<h>` and at its
    `X`, and those the rule reads over `X..b`, checked with `cat-file
    --batch-check` (`missing`), and a size of `BAD` (or any non-numeric
    size outside mode 160000, where `ls-tree -l` prints `-`) — is a
    refusal "object missing, not unreadable", never the fail-closed
    "unreadable" of a candidate, with the recipe printed in hex only:
    a fresh clone without `--filter`, and on git 2.54 or later (where it
    was checked; `backfill` is experimental and documents a revision
    range from 2.55) also `git backfill --no-sparse <full h> <full b>`
    (plain `git backfill` starts from `HEAD` and misses a fetched ref,
    and a plain or `--refetch` fetch fills nothing); a partial clone with every needed object present
    proceeds. The index of `--sign` is read from the clone
    with `ls-files -s -z` (no refresh, no filter) and rebuilt in the
    temporary repository with `update-index --index-info` and `write-tree`;
    an intent-to-add entry, which `ls-files -s` shows as an empty blob, is
    one that `diff-index --cached --ita-invisible-in-index --name-status
    -z HEAD` (also with `--ignore-submodules=none`) does not report while `HEAD` lacks it, or reports as `D` while
    `HEAD` has it, and is a refusal.
    Nothing inside the working tree runs and no working-tree file is
    signed or shown: what is signed is the index or `<h>`, and its diff
    against the base is what is shown (`diff-index` may read
    `.gitmodules` from the working tree, so it runs with
    `--ignore-submodules=none`).
  - **The clone itself** is touched only by `rev-parse`, `ls-files -s -z`,
    `diff-index --cached --ita-invisible-in-index --ignore-submodules=none
    --name-status -z HEAD`, `config --bool core.ignorecase` (the lease
    check), the `config` reads above and below, `config -z --name-only --get-regexp
    '^hook\..*\.(command|event)$'`, `hook list -z` and `update-ref` to move
    the branch. These run no filter and read no attributes; the one that
    can start a hook, `update-ref`, gets `hook.<name>.enabled=false` for
    every listed name through `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_<n>`/
    `GIT_CONFIG_VALUE_<n>` (a name may hold `=` or `.`), and the move
    happens only when `git hook list -z reference-transaction`, with those
    overrides, names no hook it does not mark disabled (exit 1 with "no
    hooks found" means none); a git whose `hook list` does not mark
    disabled hooks counts every one it names;
    `hook.reference-transaction.enabled=false` is passed as well, always
    (2.55 honours it, 2.54 accepts it without effect). Whether config hooks exist is decided by whether `git hook
    list` exists, not by the version number: a git whose `hook` has no
    `list` subcommand (before 2.54) has no config hooks either, and the
    empty `core.hooksPath` alone covers `update-ref`, so the branch moves.
    Otherwise the branch stays, as on a detached `HEAD`.
  - **Nothing to paste.** When the branch does not move, the owner flags
    print the new commit's full id and `git push <remote> <full
    id>:refs/heads/waypost-approval/<full id>` with `<remote>` a literal
    placeholder (or, on a re-sign, the id of the approval branch whose
    tip is `<h>`), and name the docs' recipe (precondition 2) — and when
    a workflow file differs from the current remote default ref's, no
    base push at all, only the warning with both ways out and the fork
    recipe of precondition 2. Every
    printed command — this push, the `backfill` recipe, the refusals of
    `waypost commit` and `waypost merge` — holds only hex ids, fixed
    words and placeholders; no branch, path, remote, hook or directory
    name is ever substituted: such names may be the agent's, and quoting
    them for every shell is not attempted. The push runs the signing
    clone's hooks like any plain push; precondition 2 is what makes that
    safe.
  - The docs give the same isolated recipe for the owner who signs by hand
    with `commit-tree -S`.
- **Flag forms.** `waypost commit` refuses a positional argument or an
  unknown flag before `--` (since 1877b36, so a shell that drops `--`
  cannot commit the whole index). The owner flags join its lists:
  `--base <b>`, `--approve <h>` and `--sign <h>` take a value; no revision
  is ever passed positionally. They are recognised before `--log` and
  `--merge` are dispatched, and refused beside them. `-m` is optional for
  them: they compose the subject (`waypost: owner approval of <full id>`,
  `waypost: signed fence commit on <full id>`) and `-m` adds a body. Every
  value is resolved once with `rev-parse --verify --end-of-options
  <v>^{commit}` and only the full id is written — in the subject, in
  `Waypost-Scope-Base` and on screen — so a ref name never reaches CI.
  They refuse a value starting with `-`, a flag given twice, both owner
  flags at once, either with `--all`, `--tracked`, `--force`, `--story`,
  `--task` or `-- <paths>`, a value that does not resolve, and the `=`
  forms `--sign=`, `--approve=` and `--base=`; beside them only `--base`,
  `-m`/`--message` and `--dry-run` are accepted, every other flag is
  refused. `--dry-run` runs the same process-first checks and isolation,
  prints the whole escaped review and exits without `[y/N]`, a signature
  or a commit; since it asks and signs nothing, it needs neither the owner
  gate nor a terminal, so the owner can read the review from mintty, an
  IDE terminal or a pager. `--sign` never runs reconcile, and neither
  does the owner: they stage with plain `git add`, and the agent
  reconciles the views afterwards.
- `waypost commit --sign <h> --base <b>` (owner, fence commits) has two
  forms. **The ref form** — `<h>` is not the current `HEAD` commit, the
  usual case for an agent's branch fetched without checkout — makes the
  empty fence commit `commit-tree <h>^{tree} -p <h>` and never moves a
  branch: it prints the id. **The index form** — `<h>` is the current
  `HEAD` commit, on the owner's own branch — signs the index on top of
  `HEAD`; it refuses when the index differs from `HEAD` beyond
  fence-commit paths, on an unborn `HEAD`, and during a merge, cherry-pick,
  revert or rebase; with an index equal to `HEAD` it makes the empty fence
  commit that re-signs a merged tree. Both refuse when `<b>` is not an
  ancestor of `<h>` or is not on the first-parent line of `origin`'s
  default ref (§5's definition, restricted to `origin` for the owner
  flags; without `origin` both owner flags refuse, since signatures count
  only in the required check), and warn when `<h>` already contains a newer
  commit of that default ref than `<b>`. Let `T` be the tree to sign (the
  index's or `<h>`'s). Before `[y/N]` it prints what the commit will
  be a basis for: the full net diff `<b>:q → T:q` of **every**
  fence-commit path `q` in `diff(<b>, T)`, whatever its zone or status in
  `<b>` (CI takes the zones of a possibly newer `B`) and whether this commit
  or an earlier one changed it — by name only the views exempt in `<b>` —
  then the candidates it will carry and pin, including those carried by an
  earlier fence commit in `<b>..<h>` and now returned to `<b>`'s content
  ("returned to base here; `<L>` stays valid in other branches until the
  base changes this candidate"), with the decision `D` it will sign, then
  the names of the remaining changed paths — all in the owner-safe form and
  order below (the exempt views are not zone paths, so their names
  suffice). It signs `T` in the isolated repository with `git -c
  safe.directory= -c gpg.format=ssh -c gpg.ssh.program=<the owner's
  program> commit-tree -S` with `Waypost-Scope-Fence` and
  `Waypost-Scope-Base: <full id of b>`; the index form moves the branch
  with `git update-ref -m "waypost: signed fence commit" HEAD <new> <old>`
  under the hook rule above; otherwise it prints the id as in "Nothing to
  paste".
- **The owner-safe form** of everything `--sign` and `--approve` show: the
  bytes are the agent's, so nothing reaches the terminal raw.
  - **Which paths**: the list comes from the rule's own plumbing
    (`diff-tree -r -z --no-renames --ignore-submodules=none`), never from
    `git diff`; each path is printed with its old and new mode and its full
    old and new object ids from `ls-tree`, so a gitlink, a mode-only change
    or a symlink is visible even when its diff body is empty. A path the
    plumbing reports changed whose diff comes back empty for any other
    reason is a refusal.
  - **The diff**: in the isolated repository, between two tree ids, as
    `git -c core.quotePath=true diff --text --no-textconv --no-ext-diff
    --no-renames --no-relative --no-color --ignore-submodules=none
    --submodule=short` over the plumbing's paths — so `.gitattributes`
    (`-diff`, `binary`), textconv, external drivers, `.gitmodules`,
    `diff.*` settings and the cwd cannot hide a change. Each path is
    diffed alone, and only when `ls-tree -l` gives both sides at most
    1 MiB (an absent side is 0; a gitlink has no size and is shown by its
    ids, with no diff body); its output is read with a `maxBuffer` of sixteen times their sum
    plus the headers. A diff that fails is a refusal, never a truncated
    screen.
  - **Escaping of diff lines**: printable ASCII and the space print as
    they are; `\` prints as `\\`, TAB as `\t`, every other code point —
    any non-ASCII letter included — as `\u{…}`, and invalid UTF-8 as
    `\x{..}`. So ESC sequences, OSC 52, line rewrites, a TAB that makes the
    next character overwrite the last column, blank glyphs (U+2800,
    U+1D159, U+16FE4), right-to-left reordering and marks a font does not
    draw cannot redraw a line or make two lines look equal. Code under a
    zone is read as escaped ASCII; that is the price.
  - **The single-line set** of `lib-controls.mjs` — letters, marks,
    numbers, punctuation, symbols (`L M N P S`) and U+0020, minus every
    Default_Ignorable_Code_Point, Variation_Selector and exactly these
    blank glyphs: U+115F, U+1160, U+2800, U+3164, U+FFA0, U+16FE4, U+1D159
    (the list changes only with a release) — is what `why`, ADR ids, story ids and zone paths may hold.
  - **Order, the same for both flags**: (0) the number of changed paths
    and the total size of the review, and the path of a file holding the
    whole escaped review (mode 0600, in its own `mkdtemp` directory of mode
    0700, for the owner to page through; it and the temporary repository
    are removed on exit and on `SIGINT`, `SIGTERM` and `SIGHUP`, except
    that `--dry-run` keeps the review file and prints its path for the
    owner to remove); (1) the names, modes and ids of the
    changed paths the commit will **not** be a basis for; (2) the warnings
    — a `.gitattributes` or `.gitmodules` anywhere in the range, a local
    closure whose `--installed` record differs from the base's
    `.github/waypost/pin` (or that was given none), a project
    `.github/waypost/pin.mjs` differing from `<W>:scripts/audit/pin.mjs`
    of the base's pin, a fence or approval trailer in the range whose
    signature does not verify against the base's
    `.github/waypost/allowed_signers` (before adoption, when the base has
    none, a warning that nothing is verified locally; such a
    commit is treated as ordinary, as CI does); (3) the full diff of every
    path the commit will be a basis for — every fence-commit path in the
    net change for `--sign`, every zone path for `--approve` — never
    collapsed or counted; (4) last, right before `[y/N]`, the parsed
    summary: for `--sign`, of every candidate in the decision; for
    `--approve`, of every zone path it approves — its ADRs, their quoted
    `why`, the effective `allow`, and the stories the range's commits on
    it name, none of them allowed.
  - **Size**: every diff up to 1 MiB, measured after escaping, is printed,
    whatever the total. A blob path with a side over 1 MiB by `ls-tree -l`, or
    whose escaped diff exceeds 1 MiB, is printed as modes, full ids, sizes
    and the SHA-256 of each side's raw blob bytes, with `waypost scope show
    <old id> <new id> [--offset <n>]` — the diff between the two blobs, in
    the same isolation and escaping, a page at a time — to read it; the
    owner confirms that path by typing its escaped name.
    Nothing is ever summarised as a count, and raw `git show` is never the
    suggested way to look.
  - **The summary** covers every candidate for which this commit becomes
    the latest signer (`L ∈ C(q)`: the decision `D(L)`, earlier signers'
    candidates it now settles, those returned to base), and for each zone path entry of the
    ADR before or after: its effective `allow` (the intersection over the
    ADR's zones holding it) before and after, or "unprotected by this
    ADR" — so a swap of entries between two zones of one ADR shows. Per
    candidate, the classification (tightening, a fence crossing:
    activated, loosened, lifted, moved, superseded, repaired — or "no
    zone either side" for a settled change of a candidate inactive in
    both); each added
    and removed `paths` and `allow` entry in quotes, shown raw from
    the single-line set and, when it holds any non-ASCII, escaped beside
    it; an `allow` entry that resolves to no story marked `dangling`; for
    an unreadable side, "unreadable — fail-closed" with the reader's
    error. The warnings of (2) are repeated here, right before `[y/N]`.
- **Superseding a fenced ADR** is one fence commit: the old ADR's `status`
  changes, the successor is added, with `adr/README.md`.
- `scripts/lib-controls.mjs` holds the single-line set and the diff-line
  escaping above. It does not replace the sets in `team-native-work-plan.mjs`
  (which keeps TAB and LF in plan text on purpose) or `addsHiddenControls`
  in `team-integration.mjs` (whole-file growth of a denylist); those serve
  other checks. `why` outside the single-line set is a `doctor` issue; ADR ids, paths
  and `why` are escaped when printed, and so is every diff line the owner
  flags print.

### 5. Entry points

| Point | What happens |
|---|---|
| Repositories without zones | When neither the base nor the commit holds a candidate, `waypost commit` and `waypost merge` behave as today: no story from the claim, no trailer refusal, no evaluation. The cost is finding that out: computing the bases and one cached `ls-tree` per base tree. `doctor`'s existing collision check is unchanged; the fold is used only by the zone checks. A candidate blob missing locally (a partial clone offline) is a warning; CI decides |
| Local base | For an evaluated commit `c`: the remote default refs are, for every remote, each existing `refs/remotes/<r>/<n>` with `<n>` the target of `refs/remotes/<r>/HEAD`, `main` or `master`. The bases are the maximal ones (`git merge-base --independent`) among `merge-base --all c R`. Zones are the union of the zones of every base. The rule passes if it passes against any base under those zones. Without such a ref or base (no remote, a shallow clone), `b = c^1` with the zones of `c^1`. A refusal names the base |
| Local verdict | `waypost commit` refuses every zone path in `diff(c^1, c)` without a basis in `c`; zone paths without a basis that `c` does not touch are printed as warnings. CI judges the whole range |
| `waypost commit` with zones | As today, staging happens in the scratch copy of the index. The rule runs on the tree the commit will have, by mode: with `-- <paths>` (`git commit --only`), a temporary index from `read-tree HEAD` plus `update-index --add --remove -- <paths>` from the working tree, as `--only` itself takes them — others' staged paths are not judged; in every other mode (a bare commit, `--all`, `--tracked`, a merge, a cherry-pick, revert or rebase in progress), `write-tree` of the index that will be committed, others' staged paths included; an index with unmerged entries is left to git's own refusal. It uses the pending trailers and `MERGE_HEAD` (through `git rev-parse --git-path`). A refusal exits 4 before `git commit`, leaving the real index as it was. Then the usual `git commit` — every hook, `commit.gpgSign`, merge state and reflog behave as in git; the team gate wraps it as today. Afterwards the commit git reports — the abbreviated id in its summary line, matched as `[<label>`, then any text without `]` (git translates ` (root-commit)`, in zh_CN as `（根提交）` with no ASCII space), then ` <hex>]`, with `<label>` the branch name from `symbolic-ref -q HEAD` read before the commit, `refs/heads/` stripped (never `--short` or `--abbrev-ref`, which print `heads/main` beside a tag `main`), or on a detached `HEAD` any text without `]` (git translates `detached HEAD`), and resolved with `rev-parse --verify <hex>^{commit}`; a summary that does not match exits 4 — must have the expected first parent; its tree and parsed `Waypost-*` trailers are compared with what was evaluated, and `HEAD` with that id: if `HEAD` does not contain it (a post-commit hook amended it) and the expected parent is an ancestor of `HEAD`, the rule runs on `<expected parent>..HEAD`; if the expected parent is not an ancestor (the branch was switched under it), exit 4 naming both ids; if `HEAD` contains it, a commit on top is someone else's and left alone. If anything differs, the rule runs again, and a refusal then exits 4 with the commit's id and leaves the commit in place (locally nothing is trusted; CI refuses it). `--dry-run` evaluates and prints. The refusal names the ADR, its quoted `why`, its `allow`, the commits without a basis, the base, and the ways out: restore `p` to the base's content, rebase the commits away, or ask the owner to approve — for a fence crossing, a signed fence commit instead |
| `waypost merge` with zones | `git merge --no-commit` brings the merged artifacts onto disk first; then as `waypost commit`. A refusal leaves the merge in progress, names the zone paths and the ways out — `git -C "$(git rev-parse --show-toplevel)" --literal-pathspecs restore --source=<full id of b> --staged --worktree --pathspec-from-file="$(git rev-parse --path-format=absolute --git-path waypost/restore-paths-<full id of b>)" --pathspec-file-nul`, with that file of NUL-separated zone paths, relative to the top level, written by Waypost at that same `--git-path` (per worktree, so not ADR-0010's common coordination directory) and named by the base so an older refusal's command never restores newer paths to an older base, `-C` and the absolute file path so it restores the same paths from any subdirectory (pathspecs are read relative to the cwd), and `--literal-pathspecs` so `src/auth/x*` or `src/app/[id]/page.tsx` restores only itself, never a sibling's uncommitted work (which also removes a path the merged branch added, and drops this side's own change of `p` too — the refusal says so) then `waypost commit`, or ask the owner (for a fence commit's paths: commit the merge with plain git, then the owner re-signs it with an empty fence commit) — and never suggests `git merge --abort`, which also unstages and resets what other sessions staged (`scripts/commit.mjs`). Forwards `--story` and `--task` |
| `waypost scope check [--story <s>] <path…>` | Before editing: per path `ok`, `allowed`, `outside (story scope)`, `protected (ADR id, why)` for a zone path, `protected (candidate, ADR id)` for a candidate whose change would be a fence crossing. Exit 0 all ok/allowed, 3 some outside and none protected, 4 some protected, 2 usage error |
| `waypost scope audit --range <b>..<h> [--keys <file>]` | The rule as the required check runs it. Exit 4 on a missing basis, an unmet crossing or pin, or a candidate unreadable in `h`; 2 on an unknown range, a base that is not an ancestor of the head, or missing keys in CI |
| `doctor` | Validates zones and story scopes, `allow` entries resolving to nothing (a dangling entry admits whoever creates it), a missing or too-long `why`, a zone selecting no tracked file (`warn`), a zone entry inside a submodule, a bound vault whose zones cannot apply, a folded collision under a zone entry among tracked files. No history walk, no graph edge |
| `waypost-reviewer` | Receives the story's scope and the zones its diff touched |
| CI | Enforces zones only. Refusing untrailered commits is the rule-compliance ADR's matter, not this audit's |
| Team publications | `publishCandidate` writes `refs/waypost/teams/…` with `commit-tree`; it is not checked. The owner's merge of it is a pull request judged by the required check |

**The optional hook** is its own story, after the rule, `commit` and the
required check. `waypost hooks install` writes one `reference-transaction`
host at `git rev-parse --git-path hooks`, refusing when that path is inside
the working tree. Host contract: checks registered in `scripts/hooks.mjs` in
a fixed order; each runs independently and fails open with one line if it
cannot start; the first refusal aborts the transaction. This ADR registers
`scope`: in the `prepared` state, for each line updating `refs/heads/*` or
`HEAD` (skipping `ref:` lines and deletions), a `sh` prefilter skips the line
when `git rev-list <new> --not --all` is empty; otherwise it runs the rule on
the new commits of the transaction together, with the local base and the
local verdict. A refusal prints the id of the commit it kept off the branch
(an unreachable object until `gc` prunes it). How an agent's or the owner's
refused commit then reaches the pull request or an approval — without
leaving a reversed change in the index — is designed and tested in the hook
story. Never installed by `setup` or `brief`. Not covered: an update through a ref
outside `refs/heads` or `HEAD` (a fetched commit, an intermediate ref),
`branch -m`, a removed hook. Latency: one `node` start per non-skipped
transaction.

### 6. A story's scope and parsing

```yaml
scope: {"touches": ["src/billing", "tests/billing"], "why": "invoice export only"}
```

- Optional; written with `waypost story scope add <story> --touches <p>
  [--touches <q>…] --why "<text>"`: a preview, then `--write`. `touches` are
  literal path prefixes with the same shape rules as zone `paths`.
- Read from the index; widening in the same commit is itself the record. The
  story file and exempt paths are always in scope.
- Outside scope prints the paths and the `story scope add` command; it never
  refuses (Follow-up). No story: scope does not apply; zones always do.
- `parseFrontmatter`: for a value beginning with `{` or `[`, find the matching
  bracket honouring JSON strings; if only `\s#…` follows it, drop that
  comment; anything else as today. This applies to every repository; it only
  keeps a `#` inside a JSON string from being cut. Block-form `scope:` gets
  the finding block-form `guards:` has.

## Rationale

1. **Judge what lands, and every ordinary commit that touched it**, read with
   plumbing so renames and user configuration cannot hide a touch; pin
   approvals to the base's first-parent line, so unrelated merges do not
   void them and a later change to the path does.
2. **Bases from every remote default, maximal only, with the union of their
   zones; a local verdict on the paths a commit touches**, so honest pulls,
   merges and checkouts pass and drift on a path is refused every time it is
   touched.
3. **`git commit` stays `git commit`**; repositories without zones see no
   change beyond a parser fix.
4. **Literal prefixes and an idempotent fold** that joins whatever a
   filesystem joins.
5. **Intent is stopped only where it can be**, under written preconditions;
   there is no local override, only owner approvals that CI checks signed.
6. **Tightening an active zone is free; activating, loosening and lifting
   one are signed and land first** — accepting a decision stays the
   owner's, as AGENTS.md has it.

## Alternatives Considered

### A pinned npm tarball
Earlier revisions, up to 31, pinned the audit to a release by `dist.integrity`. The
audit then trusted the whole release pipeline — the tag, `release.yml`,
the runner, `npm pack` and its `.npmrc` and `publishConfig`, the
registry — and every pass found a new gap in it (a project `.npmrc`
receiving the token, `publishConfig.https-proxy`, the setup-node cache,
a moved tag, a verifier run from the tag it verifies, npm's packing
rules). Pinning a commit and a tree digest puts the reviewed bytes and
the run bytes in one object; the release pipeline stays hardened for
npm users, outside this ADR.

### A porcelain `git log` walk
Revision 11. Missed a later unallowed `git mv` of an allowed path, printed
quoted paths, followed `log.showSignature`, and with `--diff-merges=separate`
voided approvals after unrelated merges. Replaced by `rev-list` plus
`diff-tree --no-renames -z` over first parents, and a first-parent line for
`X..b`.

### A local `--override-scope` behind the owner gate
Revisions 8–11. CI never accepted it unsigned; the owner already has
`--approve`. Removed with its gate.

### Unpushed tightenings in the local zones
Revisions 9–11. Undefined per commit or net, and could be implemented to
let a loosen-then-tighten sequence net-loosen. Removed: local zones are the
union of the bases' zones.

### Earlier revisions
A temporary-index `git commit`, globs in zone paths, NFC before case mapping,
fence approvals through `--approve` (rev 10); `commit-tree` for every commit,
NFC → upper → lower folding, rejecting a branch for one old commit,
`merge-base(B, head)` in CI (rev 9); signed bases checked only against `b:p`
and `h:p`, short-name fetches, `toLowerCase` folding, a single merge base, a
break-glass that resumed from a green range (rev 8); per-commit `merge-tree`
inheritance (rev 6); "total change" with a base-side basis (rev 5);
first-parent fence state, an in-tree owners file, keys in a CI secret (revs
3–4); `prepare-commit-msg`, pre-commit, post-check undo, push post-audit,
`scope preflight`, a `brief` line; narrowing the ADR, permission in the
story, tags, the claim alone, team publication checks, `forbid` guards, a
`protect` guard kind, `code_refs` as zone, auto-leases, a required harness
hook, a model per commit — rejected for the reasons recorded in their
revisions.

## Consequences

**Positive**:
- A wandering agent is refused at `waypost commit` on every touch of a zone
  path without a basis, and by the required check; where the hook is
  installed, at any local commit.
- Under the preconditions, a zone cannot be activated, loosened or lifted,
  nor a zone path edited, without a story it allows or an owner signature
  over the exact change, and
  the owner approves an agent's pull request with one signed commit.
- Repositories without zones keep today's behaviour, at the cost of the
  discovery above.

**Negative / residual**:
- **Named story.** An agent may name or claim a story that `allow` lists; a
  `done` story can be reopened; an epic in `allow` admits later stories; a
  dangling `allow` entry admits whoever creates it.
- **Merge resolutions** on an allowed branch are not attributed.
- **Approvals and fence commits persist** until the base's first-parent line
  changes the approved path (for a fence commit: any candidate it carries,
  or the fence-commit path in question) or the key rotates; closing a pull
  request does not revoke them. A fence commit superseded by a later
  signature in one branch stays a basis in any branch that lacks the
  successor, until the base changes the candidate. Revoking a signed fence
  decision is therefore a change on the base of a candidate it carries — a
  `why` edit is free, unless a zone covers `adr/`, where it is a zone edit;
  when every candidate it carries is new, a `proposed` stub at one of their
  paths — or a key rotation.
- **Approvals are per path**: an owner approval covering `a.js` and `b.js`
  holds for each separately; an agent may return `b.js` to the base and
  keep `a.js` under it. A combination that must land whole goes through
  one story, not an approval. A later edit of an approved path voids the approval; a later edit of
  a pinned candidate is refused until a fence commit signs it again.
- **Agents' changes without a story basis** go through plain git and a red
  CI until the owner approves.
- **Diverged remotes, locally**: a stale base may classify a fence change
  differently from an up-to-date one; CI decides.
- **Published package**: today `package.json` `files` ships `docs` whole;
  narrowing it to exclude `docs/vault` is one of the changes made before
  acceptance, so this ADR's `protect` over `.github` never becomes a zone in
  a consumer's `node_modules`.
- **Discarded commits count**: a commit dropped by `-s ours` still needs a
  basis in CI. So does a commit already landed by a squash merge: a branch
  continued after its own pull request was squashed carries the old
  unallowed commits and the stale approval into `b..h` and is refused. It is
  detected by tree: walking `b`'s first-parent line down to the oldest
  boundary of `rev-list --boundary b..h`, a step whose tree `%T` equals the
  tree of a commit `T` in `b..h` (the latest such) marks `T` as landed —
  patch ids do not match a squash. The refusal then names `T` and the
  recipe that survives an "update branch" merge, printed with full ids
  and placeholders only: `git switch -c <new> <full id of the base tip>`
  and `git cherry-pick --empty=drop` (git ≥ 2.45) of
  `git rev-list --reverse --no-merges <full id of T>..<full id of h>
  --not <full id of the base tip>` minus every commit carrying a `Waypost-Scope-*`
  trailer (read with the rule's parser); the owner then re-signs or
  re-approves, since a cherry-picked signed commit loses its signature.
- **Story lands first; a closed story stops counting.**
- **Diverged remotes**: with two remotes whose defaults differ, the union of
  zones keeps the stricter one until they are synchronised.
- **A hook that changes the tree** after evaluation can leave a refused
  commit in place locally; CI refuses it.
- **Fork pull requests** land through the owner's `waypost-approval/`
  branch like any other — except a head whose workflow files differ
  from the default branch's, which never goes to the base repository:
  the owner pushes to the fork's branch through `gh`-filled variables
  when the contributor allows maintainer edits (a personal-account
  fork), otherwise sends a `git bundle` the contributor fast-forwards
  to.
- **Re-signatures**: after every "update branch" that changes a candidate a
  pull request's fence commit carries, or a signed fence-commit path whose
  basis was that fence commit, the owner signs again (an empty fence commit)
  — the merge is committed first, with the button or plain git, and the
  owner re-signs its tree. A later fence commit binds every candidate it
  carries into one decision, so dropping one of two decisions signed in a
  pull request takes one more empty re-signature first (not a livelock).
  Under an `allow: []` zone over `adr/`, `waypost
  merge` refuses such a merge (it re-stages the reconciled index README), so
  it is committed with plain git and re-signed. A stacked pull request's
  fence commit carries its parent's candidates, so landing the parent always
  costs the child one re-signature.
  "Update branch" must use a merge commit: GitHub's "update with rebase"
  rewrites the owner's signed commits away (the GitHub recipe says so).
- **Team publications** are unchecked until the owner's merge reaches CI.
- **Preconditions**: if the agent runs in the owner's environment, with
  broader forge rights, or can create, move or delete tags, protection
  against intent is gone.
- **Paths, not behaviour**: code outside a zone, symlinks into or out of a
  zone, any `.gitattributes` above a zone path or in `.git/info/attributes`,
  and Windows 8.3 aliases can change what the zone's code does.
- **The audit runs Waypost's own code** from the pinned commit; an
  approved pin upgrade trusts everything merged into Waypost since the
  last pin, and nothing else: what npm users install is a separate
  question (What changes), outside this ADR's guarantee. Only the audit
  closure is installed and run; the guarantee is the owner's reading of
  every changed byte of it at each pin, and of all of it at the first
  pin — written largely by agents before the preconditions held. The
  zone over `scripts/audit` in Waypost only adds an approval per path
  at merge time. The runner's git
  (plumbing, `interpret-trailers`) and `node` are part of the program
  too, with lower bounds checked by `pin.mjs`.
- **Waypost's own development moves to the agent's account**
  (precondition 1): the owner runs only the pinned closure — no `brief`,
  `doctor`, `npm test`, npm-installed Waypost or live run under their
  own account while the agent writes to Waypost's repository.
- **Folding over-refuses** where it joins names a filesystem keeps apart;
  case mappings follow the Unicode version of the runner's `node` (CI
  decides).
- **Free tightening of an active zone**: widening an accepted zone's `paths`
  blocks others until the owner loosens it; a `why` change is free and
  reaches every refusal, printed as quoted data.
- **Fail-closed** on an unreadable candidate of any status in the base blocks
  the repository until a signed fence commit repairs it.
- **The owner gate is about drift**: an agent holding the owner's key can
  sign with plain `git commit-tree -S`; only precondition 2 prevents it.
  `gateCheck` decides by environment markers on every OS (`CODEX_HOME`,
  `OPENCODE_CONFIG` and the like, often exported from a shell profile), and
  by those alone where the process table is unavailable (`processTable()`
  returns null: a missing or empty `ps`, and always on Windows) — except
  the owner flags, which take theirs from CIM on Windows and refuse
  without one. Such markers, IDE terminals
  that export them, and terminals without a TTY (Git Bash under mintty)
  refuse the owner too — the owner then unsets the marker or uses Windows
  Terminal or `winpty`;
  `--dry-run` shows the escaped review anywhere, and plain `git
  commit-tree -S` with the docs' trailers stays the last resort, without
  the owner-safe review.
- **A post-commit hook that commits on top** of Waypost's commit is taken
  for someone else's commit and not checked locally; CI decides.
- **Locally, signatures are verified only by the owner flags**, against
  the base's `allowed_signers`; `waypost commit` and the hook do not verify
  them; CI decides.
- **Unicode version**: the single-line set and the fold follow the Unicode
  data of the running `node`, which the audit does not pin; a new version
  may move a code point in or out (CI decides). Paths holding a variation
  selector, a no-break or ideographic space are protected only through a
  parent entry, and paths with a ZWNJ through an entry without it, which
  the fold joins.
- **Version skew**: the local reader and the pinned CI commit may
  disagree; CI decides.
- **Adoption** and **break-glass** leave unchecked spans by the owner's
  decision.
- **Locally**, without the hook, plain git is caught only by the required
  check; without branch protection, not at all.
- **GitHub behaviour is partly unverified** (open question 2).
- A committed fixture under `adr/` with `protect` is a live zone.

**What changes in code / process**:
- New `lib-controls.mjs`, `scope.mjs` (fold, prefix match, strict reader,
  rule, `scope check`, `scope audit`); later `hooks.mjs`.
- `commit.mjs`: with zones only — evaluation of the tree each commit mode
  will commit before `git commit`, a tree, parent and trailer check after it
  with the reported id resolved and compared with `HEAD`, `--git-path` merge
  state, the assembled-message trailer check with an isolated parser and a
  parser-decided append in `composeMessage`, `--sign` (inside the team gate)
  and `--approve` through `commit-tree -S` behind `gateCheck` and `[y/N]`,
  `Waypost-Story` from the claim; `merge` forwards flags and never suggests
  `git merge --abort`; `waypost log` gains `--no-show-signature`.
- `agents-detection.mjs`: one `ownerGate` helper (`gateCheck`, an
  interactive terminal, `[y/N]`, the evidence in the refusal) used by
  `--approve`, `--sign` and, replacing their copies, `bin/cli/run.mjs`,
  `bin/cli/capacity.mjs`, `bin/cli/clean.mjs` and `limitDecision` in
  `scripts/cleanup-limit.mjs`; `[y/N]` without the timeout of
  `lib-terminal-prompt.mjs` for the owner flags.
- `doctor.mjs`: the zone and scope checks of §5.
- `commit.mjs`: with zones, `git commit` and the owner flags' `commit-tree
  -S` run without the helper's 20-second timeout (a long hook, a
  hardware-key touch) and with an explicit `maxBuffer`.
- `lib-controls.mjs` also serves the owner-safe diff of §4.
- `scripts/audit/`: `scope-audit.mjs`, `owner.mjs`, `pin.mjs`,
  `recipes/` (the wrapper for sh and PowerShell, the plain-git recipes)
  and the closure's modules listed in §3, moved or copied there from
  `commit.mjs`, `scope.mjs`, `scope-owner.mjs`, `lib-controls.mjs`,
  `lib-frontmatter.mjs`, `agents-detection.mjs` (`ownerGate`) and the
  fold; wherever this ADR names those files for the owner flags or the
  audit, the code lands in `scripts/audit/`. The closure rules as a
  lint in `tests/` and as a check in `scope pin`; a test comparing
  `pin.mjs`'s fold with the main one; `.github/waypost/pin`.
- `bin/waypost.mjs`: exits 2 for the owner flags, `scope show`, `scope
  pin` and `scope audit`, naming `owner.mjs`; the ref forms
  in a bare signing clone (today `commit.mjs` refuses a root without
  `.git`); `presence-process.mjs` (unchanged on Windows: the owner
  flags' CIM table lives in `scope.mjs`), `presence-host.mjs`, `presence-storage.mjs`, `presence-checkout.mjs`,
  `team-store.mjs` and `lib.mjs` spawn through the one resolver on that
  path.
- `scope.mjs` (or `scope-owner.mjs`): the isolation of the owner flags —
  the resolver, the owner's signing setup read once and
  passed by `-c`, the isolated environment, the temporary bare repository
  over the clone's objects (object format, common dir, partial-clone
  refusal), the `hook.<name>.enabled=false` list through
  `GIT_CONFIG_COUNT` for `update-ref`; the ref and index forms of
  `--sign`; the review file; local signature checks against
  `.github/waypost/allowed_signers`; the pinned-version warning; the size
  fallback and `waypost scope show <old> <new>`.
- This repository: `.github/waypost/allowed_signers` with the owner's key,
  added with `scope-audit.yml`, `.github/waypost/pin` and
  `.github/waypost/pin.mjs`; the agent's
  GitHub App with the allow-list of precondition 1, installed on this
  repository only; the tag ruleset of precondition 1; every action
  pinned by SHA — before acceptance.
- `owner.mjs scope pin <W> --project <clone>`: the checks and the full
  closure diff of §3, then the new pin.
- **Not a precondition of this ADR — protection for npm users**, in a
  release runbook: npm trusted publishing with `npm stage publish` only
  (exactly one trusted publisher, direct publish and dist-tag off, the
  owner the only maintainer), "Require two-factor authentication and
  disallow tokens", `NPM_TOKEN` deleted and revoked; `release.yml` split
  into a test job (read-only, no environment, no `id-token`) and a
  publish job on a GitHub-hosted runner with npm ≥ 11.15, `id-token:
  write`, environment `npm` on tags `v*`, no cache or artifact, that
  checks out `github.sha`, refuses when `refs/tags/<tag>` on `origin` no
  longer points there, when the tag's version differs from `package.json`,
  or when the tree holds an `.npmrc` or `publishConfig` with keys other
  than `access` and `provenance`, packs with `--ignore-scripts` and stages
  the tarball with `--registry=https://registry.npmjs.org/` from an empty
  directory; the owner approves after `npm stage list`, `npm stage
  download`, a comparison with the commit they tagged by their reviewed
  install, and `npm stage view` (version and dist-tag), rejecting any
  stage they did not start; the comparison is spelled out in the
  runbook (unpack into an empty directory, `git ls-tree -r -z` and
  `cat-file` of the tagged commit, `cmp` both ways).
- `lib-frontmatter.mjs`: the scalar step exported for the strict reader.
- `story-section.mjs`, `bin/cli/artifacts.mjs`, `bin/cli/core.mjs`: `story
  scope add`.
- `lib-frontmatter.mjs`: bracket-aware comment cut.
- `agents/reviewer.md`, `docs/cli-reference.md` (preconditions checklist,
  GitHub recipe, adoption, break-glass, approval, pin-upgrade review).
- This repository: `package.json` `files` with `docs` but without
  `docs/vault` and `docs/.waypost`; `scope-audit.yml`; read-only
  `permissions:` and `fetch-depth: 0` in `ci.yml` — all before
  acceptance, then this ADR's `protect` over `.github` and
  `scripts/audit` takes effect.
- ADR-0006 gains "Amended by" on acceptance.

## Open questions for the owner

1. Release order: the rule, `commit` and `scope check`; then the required
   check after question 2; then the hook?
2. Verify on a throwaway repository: the Actions event policy for a
   personal-account repository; that a `pull_request_target` check run
   attaches to the pull request's head SHA; that a same-named job in a fork's
   own approved workflow, or a check run created through the API by any
   workflow, cannot satisfy the requirement under precondition 4; that a
   ruleset on `waypost-approval/**` with only Repository admin in bypass
   refuses the agent's account and App, and that a `waypost-approval/`
   pull request runs workflows without secrets under precondition 4;
   whether GitHub's exception for a workflow file identical to one on
   another branch also applies to a fine-grained token's "Workflows"
   permission and to a GitHub App, and whether a token without it may
   create a branch pointing at an existing commit (`refs/pull/<n>/head`,
   old history) whose workflows differ; whether "allow edits by
   maintainers" exists for an organization's fork; whether that
   exception looks only at branch tips or at history, since a pushed
   range makes a fork's intermediate commits reachable; that a
   deployment created at a fork head's or a dangling commit's SHA runs
   no workflow with the base's token under precondition 1's allow-list;
   whether GitHub's workflow execution protections (generally available
   2026-09-17) could replace part of precondition 4's checklist, forbid
   the agent's App `repository_dispatch`, `release` and `issue_comment`
   runs, and how they treat re-runs; that a tag ruleset also governs
   tags created through the Releases API; that a job with no `name:`
   reports its id as the check name, and whether required-check names
   match case-sensitively; that a `git fetch --depth=1` by a full commit
   id of Waypost's repository succeeds from a runner, and whether
   `Fryva/waypost` stays public (otherwise anonymous fetches from other
   projects fail, and Waypost's own audit needs a token bound to that
   URL); whether a tag ruleset's `**` target matches every tag; whether a
   fine-grained token can push a tag named like the default branch. GitHub
   documents that a skipped run counts as success (hence no `if:`) and that
   `pull_request_target` is usable for required checks.
3. The rule-compliance ADR (uncommitted, proposed) relies on "the optional
   hook and CI of the scope ADR" to refuse untrailered commits and refers to
   an open question about the routing block that no longer exists here. This
   ADR states that CI enforces zones only; that ADR's text should drop "and
   CI" and the stale reference before either is accepted.
4. The parked isolate-and-land ADR makes snapshot commits with `commit-tree`
   and no trailers; under a zone rule (i) refuses them, and with the hook so
   does `isolate`. Which trailers Waypost's own plumbing commits carry is
   that ADR's to decide before either is accepted.
## Acceptance

Automated, in `tests/scope.test.mjs`, each with its expected outcome
(items marked "on Windows" are skipped elsewhere and run on the Windows VM
from the live runbook, since CI runs only `ubuntu-latest`):

- **No zones**: a repository without candidates — `waypost commit` and
  `waypost merge` produce the same commits, trailers, hooks and index as
  before; `doctor`'s existing collision findings unchanged.
- **Zones**: inside, outside, protected, allowed (epic, story); overlapping
  zones need both; zones of two vaults over one path; prefix at a segment
  boundary (`src/auth` covers `src/auth/x`, not `src/authx`); a vault at the
  repository root (`adr/x.md`) is a candidate; exempt paths from the base's
  vaults, and a new candidate in the range exempts nothing; index README
  prose under a zone — refused; a `protect:` example in a body — not a
  candidate; a zone inside a submodule — `doctor` warns.
- **Reader**: missing `type`, duplicate key in the `protect` JSON, an entry
  with `*`, `?`, `[`, `..`, a leading, trailing or doubled `/` (`src/auth/`)
  — fail; `status: accepted # note`, `status: "accepted"`, `status: "accepted"
  x`, `status: 'accepted' # x` and a tab before `#` — the reader and `doctor`
  agree on each; a missing `why` — a `doctor` issue, the zone still active.
- **Fences**: repairing an unreadable accepted candidate with one fence
  commit — accepted; editing or deleting a `proposed` candidate — needs
  nothing; making a `proposed` candidate unreadable — refused; `--sign` on an
  unreadable candidate — refused; an agent's edit of an ADR body after a
  signed fence commit `L` under a zone covering `adr/` — refused (`h:F ≠
  L:F`); adding an unreadable candidate — refused; accepting a draft, or
  adding a candidate already `accepted`, without a fence commit — refused;
  after a signed supersede `L`, deleting or loosening the successor —
  refused; a supersede with a zone over `adr/` — one fence commit covers the
  old ADR, the successor and `adr/README.md`.
- **Plumbing**: a commit changing only `p` — counted (the first path's `\n`
  stripped); an empty diff with `--always` — no path; a root commit in `b..h`
  — counted (`--root`); a root-level file named like another commit's id —
  parsed as a path; a gitlink change inside a zone with `.gitmodules` `ignore
  = all` — seen; signed approvals read with `log.showSignature=true` — same
  trailers; a commit subject shaped like a trailer — not a trailer.
- **Approval flow**: an agent's plain-git commit, then the owner's `--approve
  <h> --base <b>` — CI green; the owner's plain-git commit then `--approve
  HEAD --base <b>` — the branch moves; with the index differing from
  `<h>^{tree}` — the id and the placeholder push printed, the branch stays; `--sign <h>
  --base <b>` on a fetched agent branch, never checked out — an empty
  fence commit on `<h>`, the id printed, `HEAD` and the index unchanged;
  `--approve` or
  `--sign` under a harness, also with `WAYPOST_HARNESS=unknown` set — exit 2
  with the evidence named; a plain terminal — `[y/N]`.
- **After a fence commit**: `adr/README.md` and the derived views reconciled
  after `L` — pass with `adr/README.md` outside every zone; with a zone over
  `adr/` and `allow: ["WP-25"]`, an allowed WP-25 commit reconciling README
  after `L` — pass (the agent's ordinary commit is allowed; `L` is outside (i)); the same after an "update
  branch" that changed README on the base — `L` stale, the agent's commit
  alone, pass only if it is allowed; a second fence commit changing the same
  candidate — the descendant settles it, pass; "update branch" after another
  pull request changed `graph.md` — pass; "update branch" after the base
  tightened a candidate `L` loosened — `L` stale, refused until an empty
  fence commit re-signs the merge, then pass; two incomparable signed fence
  commits on one candidate — refused until a commit descending from both;
  a merged abandoned `L_old` rolling back a path the base changed after its
  `X` — refused when no allowed ordinary commit on that path exists; a
  `proposed` candidate changed by `L` and edited after it, with no zone over
  `adr/` — pass; the first candidate of a vault with its `graph.md`, `kanban.md` and
  `code-map.md` in the fence commit — signed, pass; a fence commit changing
  a path in a zone outside the fence-commit paths — not a fence commit.
- **Decisions over several candidates**: an agent's plain-git supersede of
  `F` by `F2`, the owner's empty fence commit over it, then `F2` deleted or
  set `proposed` — refused (`F2` carried and pinned); a signed move of a
  zone path from `F` to `F2`, a free tightening of `F2` on the base, "update
  branch", then a commit dropping the moved path from `F2` — refused (the
  fence commit counts for neither) until re-signed; the same with the half
  dropped in a merge conflict resolution — refused.
- **Fence commits and (i)**: a zone over `adr/README.md` with `allow: []`,
  the owner's fence commit adding a row, then a merge whose resolution
  rewrites README prose — refused (fence commits are outside (i), the basis
  no longer holds); a commit with two `Waypost-Scope-Base` trailers, or with
  both `Waypost-Scope-Fence` and `Waypost-Scope-Approval` — an ordinary
  commit; a commit with fence trailers but unsigned in CI, `X` off the line,
  or a path outside the fence-commit paths — an ordinary commit under (i).
- **Signers `C(q)`**: `L1` accepts a `proposed` candidate, an agent sets it
  back to `proposed` and widens `allow` — refused; then an empty `L2` that
  prints the widening — pass (`L2` decides); the agent returns it to the
  base's content instead — pass; `L1` loosens `F`, the agent restores `F`
  to the base, the owner's `L2` lists "`F` returned to base here", the agent
  re-applies `L1`'s version — refused (`L2` is `L*`); the same after the
  base changes another candidate `L2` carries, so `L2` is stale — refused
  until re-signed, never satisfied through `L1`.
- **Decisions whole**: a signed move of `src/x` from `F` to `F2`, then `F2`
  returned to the base — refused; a signed supersede of `F` by a new `F2`,
  then `F2` deleted — refused; a signed acceptance of `P` over `src/x` that
  removes `src/x` from `F`, then `P` returned to `proposed` — refused; the
  whole decision returned to the base — pass; "returned to base here", a
  `why` edit on the base, "update branch" — pass; `L1` moves `src/x` from
  `F` to `F2`, the agent returns `F` to the base, the owner's empty `E`
  (`D(E) = {F2}`), then `F2` returned to the base and `F` set as in `L1` —
  refused (`F` not carried by `E`, so it may only stay at the base); `L1`
  accepts `P`, the agent sets it `proposed` with a wider `allow`, an empty
  `L2` records that, the agent re-activates `P` as in `L1` — refused; a
  base edit of a candidate already returned to the base, then "update
  branch" — pass without re-signing.
- **Summary**: two zones of one ADR swapping their path entries — shown per
  entry as a change of effective `allow`; a repaired unreadable candidate —
  classified "repaired"; the warnings repeated right before `[y/N]`; a path
  over 1 MiB — read with `waypost scope show <id>`, escaped, never through
  raw `git show`.
- **Squash follow-up**: a branch continued after its pull request with an
  approval was squash-merged — refused, the landed commit `T` found by tree
  and named with the `switch -c` plus `cherry-pick` recipe; the same after
  an "update branch" merge — the recipe still applies cleanly; with an
  empty owner approval or fence commit after `T` — dropped, not stopping
  the cherry-pick; a non-empty fence commit after `T` — left out, the owner
  re-signs; after it — pass.
- **What `--sign` shows**: an agent's earlier commit adding an `allow` entry
  to a candidate, then the owner's fence commit for another ADR — the
  agent's change is printed in the net diff before `[y/N]`; an agent's
  earlier edit of README prose under a zone over `adr/`, then a fence commit
  updating README's index rows — the prose change printed; `--base` not an
  ancestor of `HEAD`, or the tip of a merged stacked branch off the default
  ref's first-parent line — refused; an agent's earlier edit of an ADR body
  outside every zone of `<b>`, with a zone over `adr/` only in a newer `B` —
  the full diff printed; an index equal to `HEAD` — an empty fence commit,
  with the candidates it carries listed; no remote — refused.
- **Owner-safe output** (`--sign` and `--approve`): a candidate under a
  `.gitattributes` `-diff` or `binary` line, or with a textconv driver —
  printed as text, and the `.gitattributes` change warned about; a line
  holding `\r`, `ESC[1A ESC[2K`, an OSC 52 sequence, bidi or zero-width
  characters, U+034F, U+115F, U+3164, U+00AD, U+2028, a non-ASCII space,
  DEL, U+0080–009F or invalid UTF-8 — printed escaped: every printed code
  point is in the allowlist or is LF ending a line; full ids and modes per
  path; a gitlink inside a zone with `.gitmodules` `ignore = all`, and with
  the owner's `diff.ignoreSubmodules=all` — printed, `.gitmodules` warned
  about; the owner's `diff.relative=true` and a cwd in a subdirectory — the
  ADR change printed; a 2 MB noise file sorted before the candidate — the
  candidate's summary printed last, the noise file by mode, ids, size
  and SHA-256 confirmed by name, never a truncated screen; a path the plumbing reports with an empty diff
  — refused; `--approve`
  over a range with an unmet crossing or pin — "needs `--sign`" naming it;
  a valid fence commit with its pins held plus an unallowed zone edit —
  `--approve` approves, CI green.
- **Reader**: a zone entry `src/a\u{34f}uth`, `src/\u{2800}`, `"src/auth "`
  or an `allow` entry with a zero-width space — reader failure
  (fail-closed); `café-crème` and `議事録-2024` story ids — accepted.
- **Hooks and config** (owner flags): `core.hooksPath=.husky` in
  `.git/config` with `.husky/post-index-change` and
  `.husky/reference-transaction` in the agent's branch — the hooks
  overridden, signing proceeds, and no hook runs (a sentinel file stays
  absent); a config hook `hook.mgr.command = sh .hooks/run` on
  `reference-transaction` and `post-index-change` with the agent's
  `.hooks/run` — the sentinel stays absent and the branch moves (the hook
  listed as disabled); the same with a hook named `a=b.c` — disabled
  through `GIT_CONFIG_KEY_<n>`, the sentinel absent;
  `filter.strip.clean = sh tools/clean.sh` with the agent's
  `.gitattributes` `*.md filter=strip` and a stat-dirty index — the
  sentinel stays absent; run through `owner.mjs` by an absolute `node`
  (a shebang lookup is precondition 2's, not tested as refused): a `PATH`
  entry `bin` (relative), an empty entry on POSIX, or `<tree>/bin` (also
  spelled in another case or normalisation on macOS) holding fake `git`,
  `ssh-keygen`, `ps`, `df`, `mount`, `node`, and on Windows `reg.exe` and
  `tasklist.exe` — refused before any spawn, the sentinel absent; a clean
  `PATH` with fakes of every name in the first entry outside the tree
  pointing back into it — refused; on Windows a clean `PATH` with
  `git.exe` and `reg.exe` in the cwd — the work proceeds, the sentinel
  absent; a trailing `;` in a Windows `PATH` — accepted; Waypost run by a
  `node` inside the tree, or through `npm link` to a checkout — refused;
  `node` and Waypost under `/opt/homebrew` (itself a git repository) or
  `~/.nvm` — accepted; a cwd in a submodule of the clone, a linked
  worktree, `--project <dir>` — the enclosing trees checked; `scope show` and `scope pin` — the same refusals; `user.signingKey` from an
  `include.path` into the tree — refused, also from a subdirectory cwd;
  `user.signingKey`, `user.email` from `~/.gitconfig` and
  `gpg.ssh.program` pointing at a signer outside the tree that supports
  only `-Y sign` — used, the commit signed, and verified locally with the
  absolute `ssh-keygen` against `allowed_signers`; `user.signingKey` in
  `.git/config` — used; `gpg.ssh.program` resolving into the tree, or
  `./tools/sign` — refused; a SHA-256 clone, a linked worktree, and
  `core.sharedRepository=group` — signed, the objects written with the
  clone's format and permissions; a blobless clone missing a candidate's
  blob of a ref fetched without checkout — refused "object missing" with
  `git backfill --no-sparse <full h> <full b>`, nothing fetched; the same
  clone after that recipe — proceeds (plain `git backfill` — still
  refused); a blob missing only on the base side, or only at an
  intermediate fence commit's `X` — refused with the recipe, never
  "unreadable"; a submodule update in a zone (`ls-tree -l` size `-`) —
  not a missing object; `git add -N` of a new file, and
  `git add -N` over a path in `HEAD` after `git rm --cached` — refused; a
  remote-tracking ref `origin/x;touch${IFS}PWNED;#`, `` a`id`b `` or
  `x$(id)` as `<h>` — no printed command holds it, only placeholders; the
  passing scenarios with `NODE_OPTIONS=--import=<recorder>` — one process
  record from `owner.mjs`, no spawn before the check, every
  program absolute; a regression spawning bare `git` in `commit.mjs` —
  caught; `[y/N]` with a stubbed timer advanced five minutes — still
  waiting; stdout or stderr redirected to a file — refused; the index or
  `HEAD` changed between the question and the gate — refused; another
  session's `waypost commit` while the owner's `[y/N]` or key touch waits
  — not blocked; `SIGINT`, `SIGTERM` or `SIGHUP` during the review — the
  review file and the temporary repository removed; `~/.git` of dotfiles
  above a clone whose `PATH` and `node` lie under `~` — accepted; a
  sibling `git worktree add ../review` with `<tree>/../review/bin` in
  `PATH` — refused; a bare clone with the docs' refspec — both ref forms
  run, no lease or team gate taken, the index form refused as bare; a
  `--mirror` clone — refused for lacking a remote default ref; a bare
  clone inside a `~/.git` of dotfiles — refused naming it, and accepted
  through the wrapper's `GIT_CEILING_DIRECTORIES`; a committed
  `fixtures/x.git` holding `HEAD`, `objects/`, `refs/` and a `config`
  whose `gpg.ssh.program` points into the clone, as the cwd or
  `--project` — refused naming the enclosing `.git`, the program never
  run; a root holding both `.git` and those markers — a working tree; a
  bare clone with a linked worktree and `<wt>/bin` in `PATH` — refused;
  `core.hooksPath=.husky/_`, an `include.path` or an `includeIf.*.path`
  into the working tree — warned about in (2); a fork pull request
  changing `.github/workflows/ci.yml` — no base push printed, the
  warning in (2) and (4) and the fork recipe, also with
  `+refs/pull/*/head:refs/remotes/origin/pr/*` in the global config and
  with a remote for the fork fetched, and with a fork remote whose
  default branch already carries the pull request's workflow change —
  compared with `origin` only, no base push; a `.github/workflows`
  replaced by a symlink or a gitlink, or a `.github/Workflows/` beside an
  unchanged `.github/workflows/` — no base push; a same-repository head
  cut before the owner changed `ci.yml` — both ways out printed with the
  compared ref's id and date, no push; a pin upgrade of `scope-audit.yml`
  by the index form — refused as not a fence-commit path; the same by
  `--approve HEAD --base <b>` on the owner's branch in a working clone —
  signed, no push printed; an index `--sign` moving a branch whose
  workflow files differ — the warning printed; a `.github/` holding both
  `workflows` and `Workflows` — no base push, the signature made; a `waypost-approval/`
  branch with a non-hex suffix pointing at `<h>` — ignored; a same-repository pull request
  changing `.github/actions/` but no workflow file — the push printed;
  `origin/HEAD` missing — refused with the `set-head` line; a re-sign
  after "update branch" of an approval pull request whose tree changes
  a workflow file of a fork — no base push; of one that does not — the
  push names the approval branch whose tip is `<h>`, never another
  pull request's; git 2.37 — refused naming the version; a bare root
  with `core.bare=false` and `core.worktree` elsewhere — refused after
  the `PATH` check; a linked worktree of a bare clone made with
  `--relative-paths`, with `<wt>/bin` in `PATH` — refused; the merge
  refusal's command from an older refusal after a newer one — restores
  only the older base's paths; git 2.53 with an empty `hooksPath` — the
  branch moves; `hook list` exiting 1 with "no hooks found" — none; a
  git whose `hook` lacks `list` — decided as having no config hooks,
  whatever its version string; `pin.mjs` extracted from the real
  `scope-audit.yml` setup, against a pinned `W` whose tree holds a
  symlink, a gitlink, a `..` or `.GIT` or `git~1` component, `a\b`,
  `x.` or `x `, `CON`, two paths folding together, or whose digest
  differs from `D` by one byte of one blob — each refused before
  Waypost runs; with `GIT_DEFAULT_HASH=sha256` and
  `init.defaultObjectFormat=sha256` — fetched; on macOS and the Windows
  VM — the written-back digest equal to Linux's; a subtree holding
  `X/a` and `x/b` — refused (prefix folding), on APFS too; the digest
  over whitelisted paths mixing case, `@`, `+` and `-` and over modes
  `100755` written on Windows — equal across `pin.mjs`, `scope pin` and
  the test's reference, JS default `sort()` never used; `pin.mjs` and
  `scope pin` over the real closure of Waypost's `HEAD` — accepted; a
  pin `url` of `--upload-pack=touch${IFS}PWNED`, `ssh://…` or `file://…`
  — refused, the sentinel absent; a pin with a fourth line or a repeated
  key — refused; a module in `scripts/audit/` importing `../lib.mjs` or
  `#lib`, using `import()`, `import.meta.dirname`, `new Function`,
  `Worker` or `process.argv[1]`, spawning `process.execPath`, or reading
  an unlisted variable — refused by `scope pin` and red in the lint; a
  `package.json` `"imports"` map pointing `#lib` outside — no effect,
  nothing outside the closure installed; a pull request to Waypost
  changing `scripts/audit/` without an owner approval — red; `scope pin`
  with an old subtree whose digest differs from the pinned `D` —
  refused; with two merged pull requests, a squash merge and a rotated
  key in the range — the full diff shown, the signatures as
  information, the new pin printed on `y`; a rollback to an older `W` —
  the diff shown, a note that it is not a descendant; an old `W` no
  longer served — refused naming the first-pin procedure; `bin/waypost
  commit --sign`, `scope pin`, `scope show` and `commit --approve` —
  exit 2 naming `owner.mjs`; `scope pin` under the recorder — no spawn
  before the check, every program absolute; an `--installed` record
  differing from the base's pin — warned about in (2); a project's
  `pin.mjs` differing from `<W>:scripts/audit/pin.mjs` — warned about in
  (2); a step writing a pull request title with a newline into
  `$GITHUB_ENV` — absent by the checklist; a job named ` Scope-Audit` —
  absent by the checklist; a non-empty `NODE_OPTIONS` — warned about in
  (2) and before `[y/N]`; a spawn with `shell: true` — caught by the
  recorder; on Windows — the process table from CIM, a harness ancestor
  refused, a plain Windows Terminal reaching `[y/N]`, a CIM failure or
  timeout refused with "try again", a row with an empty `CreationDate`
  — the table still read; `run --stall off` on Windows — no PowerShell
  started; on Windows `brief`, `status` and
  `sessions --prune` — no PowerShell started, output and pruning as
  before; an
  agent's diff in a clone with `diff.relative`, `diff.noprefix` and
  `color.ui=always` — the same output as in a clean clone.
- **Output** (both flags): 30 ADR bodies and README prose changed beside a
  fence decision — every diff printed, none counted; a path over 1 MiB —
  modes, ids, sizes and SHA-256 decided by `ls-tree -l` before any diff;
  a new ADR, a deleted file and a gitlink update in a zone — sized 0 or
  shown by ids, never refused for size;
  `waypost scope show <old> <new>` printing the escaped diff, confirmed by
  typing its name; a template migration touching 300 files — the path
  count and total size first and the review file written; `--approve`
  over an unallowed zone edit — the zone summary names its ADR, `why`,
  `allow` and the range's stories; a line with 40
  TABs before `!` near the right margin — printed with `\t`; U+2800,
  U+1D159, U+16FE4 and a literal `\u{200b}` text — escaped and
  distinguishable; `WP-12` → `WP-l2` — shown as one removed and one added
  entry, the new one `dangling`; the same order for `--sign` and
  `--approve`; an unsigned fence-trailered commit in the range — warned
  about and treated as ordinary; an installed closure whose
  `--installed` record differs from the base's pin — warned about.
- **Flags**: `waypost commit --approve <h> --base <b>` and `--sign <h>
  --base <b>` — parsed, with or without `-m`; `--approve --base <b> <h>` —
  refused as a positional argument before `--`; `--approve --base <b>`,
  `--sign <h> --base --all`, `--approve <h> --base <b> --sign <h>`,
  `--sign <h> --base <b> --story <s>`, `--sign <h> --base <b> --merge
  <ref>`, `--approve <h> --base <b> --log` and `--base <b1> --base <b2>`
  — refused; `--base origin/main` — the trailer and subject carry its full
  id, CI reads the approval; `--dry-run` — the review printed, no
  `[y/N]`, no commit, also under mintty and from an IDE terminal;
  `--sign=<h>`, `--approve=<h>`, `--base=<b>` — refused; `--project a
  --project b` — the trees of `b` checked.
- **Invariant oracle**: random small DAGs of ordinary, fence and approval
  commits and merges over a few zone and candidate paths, against a
  brute-force reference stated as intent, not as the rule: whenever the
  rule passes, every changed zone path is covered by allowed ordinary
  commits or equals an owner-signed tree with a fresh base, and for the
  latest owner signature by ancestry over each carried candidate, the
  candidates it carries are either all at the base's content or all at
  that signature's content, with the signature fresh — never split.
- **Trailer keys**: `waypost-scope-approval : yes` in `-m` — refused; an
  approval written in lowercase — read as an approval in CI only when signed;
  `Waypost-Story` and `waypost-story` on one commit — two stories, no story.
- **Fold**: under `src/access`, `src/acceẞ/a` — in; under `src`, `ſrc/a` — in;
  under `src/kit`, `src/Kit/a` — in; under `src/świat`, `src/ſ́wiat/a` —
  in; an Asomtavruli and a Mkhedruli spelling — one name; NFC and NFD forms
  — in; `cafe‌́` and `café` — one name; idempotent on every code point and
  on random strings. A probe creating `x<c>y` for the 8 588-code-point set on
  an APFS volume and an HFS+ image finds no pair the filesystem joins that
  the fold keeps apart (run in the hook story's CI on macOS, documented
  otherwise).
- **Story**: exactly one trailer; none or two — no story; absent or `done` in
  the base — ignored; created in the same range — refused; landed first —
  accepted; closed on the base before the branch lands — refused; a missing
  claim — the refusal names `--story`.
- **Classification**: tightening — a path added, an `allow` entry removed,
  `why` changed, zones reordered; fence crossing — `proposed` → `accepted`, a
  new `accepted` candidate, an `accepted` ADR gaining `protect`, a path entry changed, a zone split, a path moved
  to another ADR, an `allow` entry added, `accepted` → `superseded`,
  deletion, a move out of `adr/`, a `type` change, a duplicate key, a
  block-form or empty `protect:`.
- **Rule (i)**: an allowed commit then an unallowed rewrite — refused; an
  allowed change, its revert, an unallowed rewrite — refused; an allowed edit
  of `p`, then an unallowed `git mv p` out of the zone — refused; a merge
  with an allowed story over an unallowed branch — refused; a root commit —
  against the empty tree; a commit discarded by `-s ours` — counted; paths
  with non-ASCII names and `log.showSignature=true` set — same verdict.
- **Rule against merges**: `-s ours` revert — refused; recombination —
  refused; "update branch" twice — no spurious refusal; a loosened `allow`
  and a zone edit relying on it in one range — refused.
- **Approvals**: an owner approval on top of an agent's pull request —
  accepted; a further allowed edit of the approved path — refused until
  approved again; after a rebase update without re-approval — refused;
  squash, owner revert on the base, then the old branch with its approval —
  refused; an owner-approved evil merge on the base changing `p` only in the
  merge — the old approval refused; an unrelated branch merged into the base
  after the approval, `p` unchanged on the first-parent line — still
  accepted; an abandoned pull request's approval with `p` unchanged —
  accepted (residual); `X` off the first-parent line, unresolvable, or with
  `p` outside a zone at `X` — refused; a mode-only change compared by mode;
  an absent path equals only absent; a fence commit with a non-fence path —
  refused; a supersede — accepted; GPG, a repository-local
  `gpg.ssh.program`, `refs/replace` — ignored; an approval covering a fence —
  refused; `--approve` in a repository owned by another user — refused (via
  `GIT_TEST_ASSUME_DIFFERENT_OWNER=1`, which the isolation keeps).
- **`--sign`**: unborn `HEAD` — refused; detached `HEAD` — prints the id with placeholders;
  during a merge, cherry-pick, revert or rebase — refused; under
  `GIT_TEST_ASSUME_DIFFERENT_OWNER=1` (kept by the isolation) — refused.
- **Fetch**: a remote with a tag `main` beside the branch `main` — the audit
  uses the branch. A head without `B` as ancestor — exit 2.
- **Local base**: after a loosening and a zone edit land on the remote, `git
  pull`, `waypost merge origin/main`, `git switch -c x origin/x` — pass; a
  criss-cross with two merge bases — the same verdict whatever the commit
  dates; a stale `origin/HEAD` after a `master` → `main` rename — `main` is
  tried too; a stale fork remote without zones beside an up-to-date one — the
  zones still apply; no remote — `c^1..c` with the zones of `c^1`.
- **Local verdict**: a second unallowed edit of a path already without a
  basis — refused; an unrelated commit after it — passes with a warning.
- **`commit` with zones**: a `-m` with a `Waypost-Scope-Approval` line — after
  a `---` paragraph, or as the ninth line of a paragraph of indented lines
  that `interpret-trailers` does not see as trailers — refused;
  `WAYPOST_HARNESS` holding a newline and a `Waypost-Scope-Approval` line —
  reduced to one line, no approval; a repository `trailer.ok.key` alias —
  masked; a refusal before `git commit` — no commit, the real index
  unchanged; another session's staged zone path — not judged against this
  commit; `pre-commit`,
  `prepare-commit-msg`, `commit-msg`, `post-commit` and configured
  `hook.<name>.*` hooks each run once; a pre-commit hook that adds a zone
  file — the commit stays, exit 4 with its id; a post-commit hook that
  amends with a zone file — `HEAD` no longer contains the reported id, the
  rule runs on `<parent>..HEAD`, exit 4; `commit.gpgSign` — the commit is
  signed; merge state cleared after a merge commit; `--all` with
  `GIT_LITERAL_PATHSPECS` unset for staging.
- **`merge`**: a refusal leaves the merge in progress, never names `git merge
  --abort`, and its `git --literal-pathspecs restore --source=<full id>
  --staged --worktree --pathspec-from-file=… --pathspec-file-nul` works
  for a path the merged branch added and for a zone path named
  `src/auth/$(id)`, which appears in no printed command; a zone path
  `src/auth/x*` beside an edited `src/auth/xyz`, and `src/app/[id]/page.tsx`
  beside an edited `src/app/i/page.tsx` — only the literal path restored,
  the sibling's edit kept; the printed restore run from a subdirectory
  `a/` for a zone path `a/b` — `a/b` restored, `a/a/b` and its
  neighbours untouched.
- **`commit` modes**: a bare `waypost commit` and `--all` with another
  session's staged zone path — judged (it is in the committed index); `--
  <deleted zone path>` — judged as a deletion; the evaluated tree equals the
  committed tree in every mode; another session's commit landing between
  `git commit` and the check — the check uses the id git reported; the
  branch switched by another session before the check — exit 4 naming both
  ids; a branch named `fix]x` with a subject `Tidy [x cafe] notes` — the id
  read after the known label; a root commit under `LANG=de_DE.UTF-8` or
  `ru_RU.UTF-8` or `zh_CN.UTF-8` (translated `(root-commit)`, full-width in
  zh_CN) and a detached `HEAD` in each
  locale — matched; a local tag `main` beside the branch `main` — the label
  is `main`; a summary line that does not match — exit 4; an index with unmerged
  entries — git's own refusal, no evaluation.
- **Messages**: an author message ending in an indented paragraph — Waypost's
  block starts a new paragraph and is parsed; a repository `trailer.ok.key`,
  an `includeIf`, `GIT_CONFIG_PARAMETERS`, `GIT_CONFIG_COUNT` with
  `GIT_CONFIG_KEY_0`/`GIT_CONFIG_VALUE_0`, and `GIT_CONFIG_SYSTEM` — no
  effect on the parse.
- **Audit**: range required; `scope-audit.mjs` without `--keys`, `--base` or `--head` — exit 2;
  empty keys — exit 2; an unreadable candidate — exit 4.
- **Text**: `why` with C0/C1, bidi, tag characters or variation selectors — a
  `doctor` issue; printed ids, paths and `why` — escaped.
- **Parser**: `#` inside `why`; `tags: [a, b] # note`; `title: [WIP] x`.
- **CLI**: `scope check` exit codes 0/2/3/4; `--touches a b` reports `b` as an
  error.
- **Scale**: the number of git processes grows with the number of remotes,
  distinct approval bases, trailer batches and trailered commits, not with
  the number of zone paths.
- **Owner gate**: `run --stall off`, `capacity --disk`, `clean --limit`,
  `--approve` and `--sign` go through one `ownerGate`, with the same refusal
  under a harness marker; the owner flags' `[y/N]` has no timeout and no
  markers-only fallback, the others keep both.
- **Compatibility**: the previous release, checked out with `git worktree add`
  at its tag (`fetch-depth: 0`), runs its `doctor` on a fixture vault with
  `protect` and `scope` built in a temporary directory — no issue,
  `graph.md` unchanged.
- **Hook** (its own story): on both `files` and `reftable` ref formats —
  commit, `--no-verify`, amend, merge, cherry-pick, revert, `am`, rebase with
  both backends (recoverable with `--abort`), a new commit on a detached
  `HEAD` — refused on a missing basis; `pack-refs --all`, `maintenance run
  --task=pack-refs`, `gc`, checkout of an existing commit, bisect, `worktree
  add --detach`, `stash` — pass; `node` missing — fails open with one line; a
  hooks path inside the working tree — install refused.

Live, as a runbook in `docs/vault/ops/`: in two harnesses, an agent on a
billing story edits `src/auth` — refused by `waypost commit`; under an
allowed story — accepted. On a throwaway GitHub repository with the recipe:
open question 2 answered; a fork pull request widening `allow` — red; an
owner-signed fence commit — green, mergeable with the button; a pull request
editing the opened zone under a story it now allows — green; an agent's pull request approved by one
signed owner commit pushed to `waypost-approval/<id>` by the docs'
recipe — the approval pull request green, the agent's closed; the recipe
against a branch named `x'$(touch${IFS}PWNED)'` — the sentinel absent; the
agent's account pushing to `waypost-approval/<id>` — rejected by the
ruleset; a fork pull request changing `.github/` — never pushed to the
base, approved through the fork branch by the `gh`-variable recipe, also
for a fork branch named `x'$(touch${IFS}PWNED)'` or holding `"` — the
sentinel absent in POSIX sh, zsh and PowerShell 5.1; an organization's
fork through the bundle recipe — fast-forwarded, the signature kept;
the agent's account pushing to a fork that allows maintainer edits —
recorded; a run on `waypost-approval/` and its re-run by the agent
attempting a write — refused; in a private repository, the two
pull-request fork settings — off; a deployment at a fork head's SHA by
the agent — no workflow with the base's token; the agent's App moving
or deleting a `v*` tag, or creating a release with a new `v*` tag —
refused by the tag ruleset; the agent's App pushing to another of the
owner's repositories — no installation there; a job `scope-audit:`
without `name:` on a stale branch, copied by the agent — absent by the
checklist, no check of that name but the audit's; a pin upgrade whose
new closure changes `ownerGate`'s data — shown in full by `scope pin`; a
default-branch workflow with `checks: write` — absent by the checklist;
the agent's token committing a workflow file identical to one on a stale
branch — recorded, and every branch's workflow files audited for write
permissions and secrets; the owner's `pull_request_target` and
`workflow_run` workflows — none runs the pull request's code; a run from
`waypost-approval/` — holds no `id-token` and no environment; an SSH push as the agent's account and a classic token of it — absent,
the push refused; the agent's App creating a release or a
`repository_dispatch` — no workflow with rights runs; a pull request
titled `scope-audit` and a copied job named `scope-audit` — no check of
that name but the audit's; a pull request editing the audit workflow —
red; the agent pushing a tag `main` — refused by the ruleset, and the audit
still uses the branch; break-glass with its ops note.

## Follow-ups

- **Whether "outside scope" should refuse** — at least 20 closed stories,
  `touches` derived blind from the story text, owner-labelled warnings;
  refuse only if ≥ 80 % are drift and warnings occur in ≤ 20 % of stories.
- **A `brief`/`status` line** for the claimed story's scope and zones, within
  the existing budgets.
- **`team-integration.mjs`'s content set** gains tag characters.

## Verification

- Critic passes 1–10 (2026-11-07 … 2026-11-17): *revise* each; the owner
  chose `allow` in the ADR and to close every gap.
- Critic pass 11 (2026-11-17, on 8cbde34): *revise* — the temporary-index
  commit, local drift accumulation, a stale fork remote, the fold on strings
  and globs, merge-only changes in `X..b`, fence approvals via `--approve`.
- Critic pass 12 (2026-11-17, on 9395996): *revise*, no blockers — the
  porcelain walk missed a later unallowed `git mv` of an allowed path, quoted
  non-ASCII paths and followed `log.showSignature` (reproduced);
  `--diff-merges=separate` voided approvals after unrelated merges
  (reproduced); the fold missed HFS+'s Georgian pairs (reproduced on an
  HFS+ image); a vault at the repository root had no candidates; a `---`
  paragraph hid typed trailers from the refusal while `interpret-trailers`
  read them (reproduced); "no change without zones" overstated; unpushed
  tightenings undefined; the staged-views text; the post-commit check
  ignored parents; `--sign` on unborn and detached `HEAD`. Folded in:
  plumbing over first parents with `--no-renames -z`, a first-parent line
  for `X..b`, the Georgian pre-map, root-vault candidates, one trailer
  parser, a precise "without zones", the `git restore --staged` hint, a
  parent check, `--sign` edge cases, reader-versus-`doctor` errors,
  fail-closed only without a readable non-accepted status, the pin-upgrade
  review, wider `.gitattributes` and diverged-remote residuals. Cut: the
  local `--override-scope` and its owner gate, unpushed tightenings,
  `Waypost-Signed`, the explicit `X:p == b:p` (implied by the first-parent
  walk).
- Critic pass 13 (2026-11-17, on 41ae826): *revise*, no CI bypass — a
  trailing `/` in an entry made a silent empty zone; no honest way to create
  the commit the owner approves; fence paths under zones and `proposed`
  candidates; `composeMessage` appending to an author paragraph that
  `interpret-trailers` does not parse (reproduced); trailers read through
  porcelain `log` with `log.showSignature` (reproduced); `.gitmodules`
  `ignore = all` hiding gitlink changes from `diff-tree` (reproduced);
  `--root` and record boundaries in `diff-tree -z`; discovery cost and
  `--full-tree`; Georgian wording; the npm package shipping this ADR's zone.
  Folded in: empty segments as reader failures; `--approve` on a staged
  change and the plain-git path for agents; a hook judging a transaction's
  commits together; fence commits as the basis of their own paths and no
  fence for inactive candidates; a line-level `Waypost-*` refusal;
  `cat-file` for trailers; `--ignore-submodules=none --root --always
  --format=%x00%H` with fail-closed record checks; `--full-tree`,
  `GIT_NO_LAZY_FETCH`, a reader-versioned cache; scalar normalisation in the
  reader; `docs/vault` out of the package. Cut: the raw `status:` exception
  to fail-closed.
- Critic pass 14 (2026-11-27, on 6f04016, against main ten days newer:
  562b697, 84f0a7e, a2790f1): *revise* — the `diff-tree -z` record format
  read as written dropped a commit's first path (fail-open, reproduced);
  `waypost merge` suggesting `git merge --abort`, which `commit.mjs` now
  forbids because it resets others' staged work; a fence commit as the basis
  of later edits of its file ("or tightening"); evaluation of `write-tree`
  while the code commits `--only` named paths; trailers smuggled through
  environment values and repository `trailer.*` aliases (reproduced);
  `--approve` usable by an agent holding the owner's key, and bypassing
  leases and the team gate; the hook path for a plain-git agent commit;
  one `interpret-trailers` per commit; scalar normalisation differing from
  `parseFrontmatter`; layout-dependent exempt names. Folded in: the exact
  record format with fail-closed parsing; ways out without `merge --abort`;
  fence basis only at `h:F == L:F`; the `--only` tree; an assembled-message
  trailer check with one-line values and masked `trailer.*`; `--approve` and
  `--sign` refused under a harness and run inside the team gate; the
  refused-commit push from the hook; batched `cat-file` and `interpret-trailers`,
  `git log --no-show-signature`; the exported scalar step; fixed exempt names;
  `docs/.waypost` out of the package; the isolate-and-land question. Cut: the
  staged form of `--approve` (plain git then `--approve HEAD`), the
  `git restore --staged` hint.
- Critic pass 15 (2026-11-27, on 4f7980f): *revise* — a successor or split
  added in a signed supersede was not pinned and could be deleted or loosened
  after it; adding an unreadable candidate was no longer refused (a
  regression); `detectHarness` trusted `WAYPOST_HARNESS` and blocked owners in
  IDE terminals, unlike the `--stall off` gate it cited (simulated); the
  evaluated tree was defined for `--only` only, while bare, `--all` and
  in-progress commits take the whole index, and `--only` takes the working
  tree with deletions (reproduced); the merge way out failed for added paths
  and a test still expected `merge --abort`; `--sign -- <paths>`
  contradicted itself; `composeMessage` glued Waypost's block to an indented
  paragraph so no trailer parsed (reproduced); masking `trailer.*` by `-c`
  distorted the parse and missed include and environment configuration
  (reproduced); the hook's owner flow and push wording. Folded in: every path
  a fence commit changes pinned at `h:q == L:q`; activation as a fence
  crossing (accepting an ADR stays the owner's); unreadable in the head while
  readable or absent in the base refused; `gateCheck` with a terminal and
  `[y/N]`; the tree by commit mode; `git restore --source=<b>`; a parser run
  outside any repository and configuration and a parser-decided append;
  `--approve` moving the branch when `<h>^1` is the tip; the reported commit
  id in the post-check; batches for Windows. Cut: "or tightening" in the
  fence rule, `--sign -- <paths>`, leases and claims for `--approve`.
- Critic pass 16 (2026-11-27, on 69f9455): *revise* — pinning every path a
  fence commit changes made ranges impossible (two fence commits on one
  file, reconciled README and derived views, "update branch" after views
  changed elsewhere: a livelock); `L` as a basis for any path lacked the
  `X..b` freshness check; moving the branch when `<h>^1` was the tip left a
  reversed change in the index (reproduced); the post-check missed a
  post-commit amend (reproduced); trailer-key case undefined; the Windows
  gate residual unnamed; stale wording after in-place edits. Folded in:
  only candidates pinned, to the maximal fence commit; freshness for every
  path `L` is a basis of; `--approve` moves the branch only when the index
  matches; `HEAD` against the reported id; ASCII-case-insensitive keys; the
  explicit list of removed `GIT_CONFIG_*`; the Windows, IDE-terminal and
  mintty residual with plain `commit-tree -S` as the owner's way; one
  owner-gate helper; activation in the threat table and adoption. Cut: the
  hook's approval and push flow (`<h>^1`, `reset --soft`), moved to the hook
  story.
- Critic pass 17 (2026-11-27, on 5c42c97): *revise* — `--sign` printed
  changes against `HEAD` while `L` became a basis for its net change from
  the base, and a crossing needed no change of `F` by `L`, so an owner could
  sign an agent's earlier `allow` widening or README prose unseen; a
  `--base` not an ancestor of `HEAD`; a pin to the maximal fence commit
  could not be settled by re-signing after "update branch" (graph built in
  git), and "maximal" was undefined in a DAG; rule (i) counted the owner's
  fence commit as unallowed; `proposed` candidates frozen by a pin; the
  first candidate of a vault could not carry its derived views; "crossing"
  used for zone edits; the post-check's id abbreviated and localised
  (verified); the owner-gate helper, the npm `files` and Windows-only
  marker residuals inaccurate (code read); acceptance gaps; cost and scale
  wording. Folded in: fence-commit paths and freshness defined once;
  `--sign` refuses a non-ancestor base and prints the net diff from the base
  of every fence-commit path it will be a basis for; pins settled by a fresh
  fence commit descending from every fresh one changing the candidate,
  empty fence commits allowed; stale fence commits neither pin nor count;
  pins only for candidates active or unreadable; a fresh fence commit counts
  in (i); the first-candidate exemption; "zone edit" as its own term; the
  summary id resolved, a switched branch exit 4; `safe.directory=` on every
  owner-flag git call and `update-ref -m` for `--approve`; one `ownerGate`
  helper in "What changes" and `code_refs`; corrected residuals; the missing
  acceptance items. Cut: "maximal" fence commit, `L` as a basis for paths
  outside the fence-commit paths.
- Critic pass 18 (2026-11-27, on 40928a1; scenarios built in git with a
  real SSH owner signature, `%G?` = G): *revise* — a decision over several
  candidates was not pinned whole: an agent-prepared supersede re-signed by
  an empty fence commit left the successor unpinned (deleted afterwards,
  CI green), and per-path freshness let a free base edit of one side of a
  signed zone move stale only that side, which an agent then dropped; a
  fresh fence commit counting in (i) let a merge resolution rewrite README
  under `allow: []`; a test contradicting (i) for a stale `L`; what `--sign`
  prints open to a narrow reading; `--sign`/`--approve` accepting a base off
  the first-parent line; stale counts and wording; the summary line of a
  branch named with `]`; `cleanup-limit.mjs` missing from `code_refs`;
  trailer counts undefined. Folded in: "carries" by the net diff from `X`;
  all-or-nothing freshness over the candidates a fence commit carries
  ("valid for"); fence commits outside (i), the merge bound restated; the
  full net diff of every fence-commit path and the carried candidates
  printed; the first-parent base check for both owner flags; exactly one of
  each trailer; the summary matched after the known label; the
  re-signature and "update with merge commit" residual; tests for each.
  Cut: per-path freshness for candidates, fence commits as allowed commits
  in (i).
- Critic pass 19 (2026-11-27, on cd32674): *revise*; the §3 rules held
  every bypass attempt — the owner's screen did not: the diff `--sign` and
  `--approve` print is the agent's bytes, and a `.gitattributes` `-diff`
  line or ESC and CR sequences hid an `allow` widening (reproduced); an
  activated-then-deactivated candidate made §2 and Pins disagree and the
  Pins quantifier ambiguous, one reading permanently red, the other letting
  an agent undo the owner's later decision; a branch continued after a
  squash merge refused without a word (reproduced); the summary's
  `(root-commit)` and `detached HEAD` are translated and `--short` prints
  `heads/main` beside a tag (reproduced); "refused until then" circular;
  views of a new vault printed by name only; fence-trailered commits that
  fail a condition unstated; wording. Folded in: the owner-safe form
  (`--text --no-textconv --no-ext-diff`, `core.quotePath`, `lib-controls`
  escaping per line, blob ids, a `.gitattributes` warning); inherited carry
  and a unique latest `L*`; candidates returned to base listed by `--sign`;
  §2's exception for carried candidates; the squash residual with the
  `rebase --onto` recipe; the summary pattern with an optional bracket and
  `symbolic-ref -q HEAD`; the merge-then-re-sign order; "stale" defined;
  failed fence commits as ordinary; `--approve` listing other paths and
  deferring pinned candidates to `--sign`; refusal without a remote; scope
  audit exit codes; the invariant oracle among the tests.
- Critic pass 20 (2026-11-27, on be8f076, targeted at revision 19): *small
  revision*; no new bypass of §3 — the owner's view still leaked: a gitlink
  inside a zone under `.gitmodules` `ignore = all` was invisible to the
  owner-safe diff while an approval covered it (reproduced); a stale later
  fence commit revived an earlier one, so "the latest signature decides"
  was false and "valid for" and "carries" referred to each other
  (reproduced with real signatures); `--approve` looped with `--sign` on a
  pull request with both a crossing and an unallowed zone edit; the escape
  denylist let Default_Ignorable and Cf code points through, so
  `src/a\u{34f}uth` looked unchanged (counted); `diff.relative` and a
  subdirectory cwd hid the ADR change (reproduced); the squash detection
  undefined and its recipe broken after "update branch" (reproduced); a
  capped capture could drop a candidate's diff (reproduced); zh_CN's
  `（根提交）`; `include.path` into the working tree; short blob ids; the
  20-second git timeout. Folded in: `C(q)` with a unique latest signer that
  must be valid, and the base's content always allowed; `--approve` refusing
  only on unmet crossings or pins; paths, modes and full ids from plumbing,
  `-C <toplevel>`, `--no-relative`, `--ignore-submodules=none
  --submodule=short`, a byte cap that refuses; one allowlist with the
  reader refusing what it excludes in `paths` and `allow`; a parsed
  candidate summary last before `[y/N]`; `.gitmodules` warned about; the
  config-origin check in precondition 2; tree-based squash detection with
  a `switch -c` plus `cherry-pick` recipe; revocation by a base edit or key
  rotation; the summary pattern with any text before the id; no timeout on
  signing; the oracle stated as intent. Cut: inherited carry, the denylist.
- Critic pass 21 (2026-11-27, on df34a71; evaluated by hand from the text
  with real signatures): *revise* — "`h:q == b:q` always allowed" let an
  agent keep half of a signed decision over several ADRs (a moved zone
  path, a successor deleted), the zone lifted with CI green (reproduced);
  the config-origin check missed a `core.hooksPath` into the working tree
  (husky), running the agent's hooks inside `write-tree` and `update-ref`
  with the owner's credentials (reproduced), and printed origins relative
  to the root; collapsing non-candidate diffs past a limit let unseen prose
  ride a fence commit; TAB and blank glyphs passed the escaping; the summary
  hid look-alike and dangling entries; `lib-controls.mjs` claimed to replace
  sets with other purposes; the squash recipe stopped on empty owner
  commits (reproduced); revocation, unreadable candidates under `--approve`,
  local signature checks, `\` escaping and the Unicode version. Also folded
  in: 1877b36 makes `waypost commit` refuse positional arguments and
  unknown flags before `--`. Folded in: the decision `D(L)` kept or dropped
  whole; hooks and fsmonitor off in every owner-flag git call, refusals for
  a hooks path or config inside the tree, origins resolved; one order for
  both flags, bases never collapsed, a size fallback by typed path; ASCII-only
  diff lines with `\t` and `\\`; blank glyphs out of the single-line set
  and refused by the reader with edge spaces; a classified summary with
  added, removed and dangling entries; local signature and version
  warnings; per-path approvals as a residual; `--approve <h> --base <b>`
  value forms. Cut: the base's content as an exception per candidate, the
  replacement of the team sets, the collapse past a limit.
- Critic pass 22 (2026-11-27, on f83a34a; evaluated by hand with real
  signatures): *revise* — Pins branch (b) did not constrain a candidate the
  latest signer does not carry, so a signed move could still be split, via
  the very remedy `--approve` asked for (reproduced; it also failed two
  acceptance items and pass 19's case); three ways for the working tree to
  run code inside the owner flags despite `core.hooksPath`: config hooks
  `hook.<name>.command`, filter drivers configured by a project setup
  script, and a `PATH` entry inside the tree resolving `ssh-keygen` or
  `git` (all reproduced on git 2.54.0); the size fallback sent the owner to
  raw `git show` (reproduced); the per-candidate summary hid a swap of
  entries between zones of one ADR; flag forms against `main()` (`-m`
  required, values starting with `-`, combinations); warnings above a large
  diff; "What changes" behind; keys inside YAML. Folded in: the owner
  flags run in a temporary bare repository over the clone's objects, with
  absolute programs resolved outside the tree, an isolated environment, no
  attributes, no worktree read and config hooks disabled for the one
  `update-ref`, replacing the enumeration of settings; the Pins condition
  for candidates `L*` does not carry; the summary over every candidate
  this commit settles and per zone path entry; `waypost scope show` and no
  total cap; flag validation and composed subjects; the warnings repeated;
  `.github/waypost/allowed_signers`; the exact blank-glyph list. Cut: the
  working-tree check of `--sign`, the config-origin enumeration, the 8 MiB
  total.
- Critic pass 23 (2026-11-28, on 427f43b, with real SSH signatures):
  *revise* — §3 and the new Pins held (no split, no revival; honest flows
  pass after one re-sign), the isolation did not: `ps` in `gateCheck`, `git`
  in the heartbeat and team gate, `ioreg`/`reg` and `node` itself were still
  looked up through `PATH`, so a `<tree>/bin` entry ran the agent's code
  with the owner's `SSH_AUTH_SOCK` (reproduced; the Windows cwd lookup read
  from libuv's source); the isolation dropped the owner's
  `user.signingKey` and `gpg.ssh.program` and refused `.git/config`, so
  1Password, the Windows agent and FIDO keys could not sign; `--sign` had
  no form without a checkout; a hook name with `=` escaped `-c`, and `hook
  list` names disabled hooks; SHA-256, linked worktrees, partial clones and
  `core.sharedRepository` broke the temporary repository; the Pins prose
  contradicted its formula; `--merge` and `--log` ran before the owner
  flags were checked, a repeated `--base` took the first, and a ref name
  reached the trailer; `maxBuffer` came before the size fallback, `scope
  show` showed a blob, the `--approve` summary was empty. Folded in: the
  `PATH`, `execPath` and module refusal before anything runs, absolute
  programs for every spawn and no heartbeat; the owner's signing setup read
  once and passed by `-c`; `--sign <h> --base <b>` with a ref form and an
  index form; hook overrides through `GIT_CONFIG_COUNT` and moves only when
  no enabled hook is listed; object format, common dir, partial-clone
  refusal, `core.sharedRepository`, a 0700 `mkdtemp`; the Pins prose; flags
  checked before dispatch, repeats refused, full ids written, `--dry-run`;
  the size decided by `cat-file -s`, `scope show <old> <new>`, the SHA-256
  of raw blobs, a zone summary for `--approve`, totals first and a review
  file; `GIT_LITERAL_PATHSPECS`, `core.attributesFile`, intent-to-add
  refused, claims out of `--sign`, `allowed_signers` in `code_refs`;
  corrected acceptance (husky, `GIT_TEST_ASSUME_DIFFERENT_OWNER`). Left
  out, for its own story: `<root>\git.exe` on Windows for every
  `waypost commit`, outside the owner flags (pass 24 showed the owner
  flags hit it too, before their own code ran).
- Critic pass 24 (2026-11-28, on 6867a83): *revise* — the `PATH` check
  came after `bin/waypost.mjs` and the child script had already spawned
  `ps` and `git` by bare name (`harnessProcess`, `detectHarness`,
  `isLinkedWorktree`, `readConfig`; reproduced), and the list of programs
  missed `df`, `mount`, session-liveness `ps`, `core.ignorecase` and
  Windows' `tasklist`; precondition 2 promised a `node` check a shebang
  defeats before Waypost runs (reproduced), and the owner's Waypost in
  this repository is a checkout agents edit; the partial-clone refusal
  keyed on configuration survived its own `git backfill` recipe
  (reproduced); `cat-file -s` failed on added, deleted and gitlink paths;
  intent-to-add is invisible in `ls-files -s`; local verification went
  through the owner's signer; the printed push ran `reference-transaction`
  despite `--no-verify` (reproduced); `[y/N]` timed out after 60 seconds;
  `<remote>` and `<branch>` had no source. Folded in: the process-first
  check as the first statement of both processes, skipping all
  pre-dispatch work, one resolver for every spawn with `(dev, ino)`
  containment and Windows `PATH` rules, `NoDefaultCurrentDirectoryInExePath`
  in Waypost's own environment and libuv ≥ 1.48, `LC_ALL=C`; precondition
  2 rewritten around an absolute launch of a released Waypost, with an
  adoption step and a module-in-any-tree refusal; missing objects, not
  configuration, refused; sizes from `ls-tree -l`; intent-to-add found
  through `diff-index`; verification by the absolute `ssh-keygen`; the
  printed push and fetch with hooks off and names only from a named
  remote-tracking ref; no timeout and a terminal on stdout; flags beside
  the owner flags limited, `--dry-run` gated, the review file's lifetime;
  open question 5 on a same-UID sandbox.
- Critic pass 25 (2026-11-28, on b73705b): *revise* — the printed push
  substituted a branch name the agent chose, and `;`, `$()` and
  backquotes are in the single-line set, so pasting it ran the agent's
  shell code (reproduced); refusing `node` or Waypost inside any git tree
  refused this machine's Homebrew `node` (`/opt/homebrew` is a git
  repository) while protecting nothing, since the check runs in the code
  it checks; the fetch, add and push recipes still ran config, global and
  included hooks and `core.sshCommand` (reproduced); intent-to-add
  detection was inverted (plumbing `diff-index` reports ita entries,
  reproduced); the bare-name spawn test could not tell a correct resolver
  from a wrong one; the missing-object set skipped the base side; "the
  working tree" was undefined for `--project`, submodules and linked
  worktrees; `[y/N]` went to stderr unchecked; a same-UID sandbox could
  write the temporary repository and the review file. Simplified: the
  owner flags print no command with an agent-chosen value (placeholders
  only); every plain-git recipe and the launch moved into precondition 2
  as the owner's, with Waypost's guarantee stated as narrow; the
  `node`/module check cut to an honest-mistake guard (`node` in the clone,
  Waypost as a checkout); a same-UID sandbox excluded by precondition 1,
  replacing open question 5. Folded in: `--ita-invisible-in-index`, both
  sides and the rule's candidate blobs checked for missing objects, the
  working tree defined without spawning, `(dev, ino)` with `bigint`, a
  spawn recorder under `node --import`, the question before the
  synchronous gate with a re-check inside it, a terminal on stderr, the
  review file removed on signals.
- Critic pass 26 (2026-11-28, on 3a90199): *revise*, minor — close to
  acceptable, §3 untouched and no new CI bypass. Found: the spawn recorder
  loaded through `--import` missed the child script, where the work runs
  (reproduced); `git backfill` fills from `HEAD`, not a fetched ref, so the
  ref form looped on refusals (reproduced); precondition 2 did not require
  a clone used only for signing, so husky or a project script from a
  green pull request could rewrite the owner's Waypost; the branch-name
  injection of pass 25 moved into the docs' recipe; a gitlink's `-` size
  read as a missing object; "the working tree is never read" was untrue
  (`diff-index` reads `.gitmodules`); the key touch held the team lock;
  any enclosing `.git` counted, a sibling worktree did not; mintty lost
  the review; `ps` missing had two rules; the `merge` refusal printed an
  agent-chosen path. Folded in: a signing clone with a stated property,
  a bare mirror for the ref forms, config warnings; fetch by full id and
  push to an owner-only `waypost-approval/` branch, guarded by a ruleset;
  every printed command holding hex, fixed words and placeholders only,
  `--pathspec-from-file` in the `merge` refusal; the recorder through
  `NODE_OPTIONS` with records from both processes; `git backfill
  --no-sparse <h> <b>` and "object missing" distinct from "unreadable";
  gitlink sizes; the guarantee worded as "nothing inside runs, nothing
  inside is signed or shown", `--ignore-submodules=none`; signing before
  the gate; superprojects through `modules/` and every worktree; an
  ungated `--dry-run`; `ps` missing refuses the owner flags; `=` flag
  forms refused, `CLAUDE_PROJECT_DIR`, `NODE_OPTIONS` warned, `SIGHUP`,
  `core.ignorecase`, no move without `hook list`, a stable Homebrew path.
- Critic pass 27 (2026-11-28, on 37febb1): *revise* — §3 unchanged under
  the approval pull request (range, freshness, pins and `L*` the same; the
  agent cannot write the approval branch), but the `waypost-approval/`
  flow turned a fork pull request into a same-repository one, so a
  fork's workflow files would run with the base's secrets and requested
  permissions (from GitHub's documentation); `git clone --bare` has no
  remote default refs and `--mirror` refuses push refspecs (reproduced);
  `processTable()` returns null on Windows, so the owner flags always
  refused there; `--pathspec-file-nul` still expands globs, so the `merge`
  refusal's restore overwrote a sibling's uncommitted edit (reproduced);
  a full fetch does not fill a blobless clone (reproduced); the walk from
  a bare root reached `~/.git`; a token from the owner's account bypasses
  rulesets; the approval pull request's wording on closing, re-signing,
  fetch order and zsh; GitHub-only items in the automated acceptance.
  Folded in: no base push for a tree changing `.github/`, precondition 4
  without secrets outside the default branch and release tags; the bare
  clone with a fetch refspec; a CIM process table on Windows (the owner's
  choice); `--literal-pathspecs` and a fixed-word pathspec file; `git
  backfill --no-sparse` or a fresh clone; the walk stopping at a git
  directory; a separate GitHub account or App for the agent; the recipe's
  order, `${h}`, closing and re-signing; GitHub items moved to the live
  runbook; bare clones without leases or team gate and the index form
  refused there; `includeIf`; the `NODE_OPTIONS` warning repeated; the
  recorder's mark and `shell: true`.
- Pass twenty-eight (revision 27): §3 untouched; the base push for a
  fork's `.github/` closed, but revision 27's own mechanisms regressed:
  the `merge` restore read root-relative paths from the cwd and, from a
  subdirectory, restored `a/a/b` over a sibling's work (reproduced); the
  walk's stop at a git directory was decided by markers the tree can
  commit, emptying the working-tree set (reproduced), and dropped a bare
  clone's linked worktrees; the CIM table went into the shared
  `processTable()`, turning on Windows presence, a PowerShell run per
  command and pruning of live records; precondition 4 missed GitHub's
  exception for a workflow file identical to another branch's and
  default-branch workflows the agent triggers, and this repository's
  `NPM_TOKEN` breaks it; the fork route pasted a branch name; the
  `.github/` rule judged by tree, blocking same-repository pull requests
  and the owner's own branches; re-signs made a second approval branch;
  `backfill`'s revision range and `origin/HEAD` on older git; "bypasses
  every ruleset"; leases for ref forms; Windows items in a Linux-only CI.
  Folded in: the restore through `-C` the top level and an absolute
  pathspec file; `.git` first, a bare root accepted only by git under
  `safe.bareRepository=explicit`, the walk continuing upwards with the
  owner's `GIT_CEILING_DIRECTORIES`; `ownerProcessTable()` for
  `ownerGate` alone without `CommandLine`, with creation time, timeout,
  `maxBuffer`, UTF-8 and `$PSHOME\Modules`; precondition 4 over every
  branch and agent-triggered event, `NPM_TOKEN` into an environment; the
  fork recipe through `gh` variables or a bundle; the `.github/` rule by
  origin against the current default ref; the re-sign push naming the
  first owner commit; a fresh clone first and `backfill` from git 2.54;
  `git remote set-head`; ref forms without leases anywhere; the wrapper
  unsetting `NODE_OPTIONS`; plan requirements; Windows items on the VM;
  open question 2 extended.
- Pass twenty-nine (revision 28): §3 untouched; the `.github/` rule by
  origin was bypassed by a pull-request fetch refspec in `~/.gitconfig`
  or a fork remote, making a fork's head a remote-tracking tip
  (reproduced); precondition 4 judged by who triggers a run missed the
  owner's pushes to `waypost-approval/` and ignored re-runs by the Write
  role, and missed the private-repository fork settings; the walk built
  "without spawning" depended on git accepting a bare root, git
  accepted one with `core.worktree` elsewhere, and `--git-dir` only for
  that root broke the temporary repository (reproduced); `git bundle`
  refused a raw id as empty (reproduced); the approval-branch exception
  broke re-signs and "first owner commit" could name another pull
  request's; CIM for every `ownerGate` caller, an empty `CreationDate`
  failing the table, PowerShell launching without the wrapper's
  settings; a bare common dir's main worktree and relative `gitdir`;
  one restore-paths file per worktree; no minimum git version.
  Folded in: the workflow rule by content against the current default
  ref; precondition 4 by ref again, with re-runs, dispatch events,
  artifacts and caches, the fork settings and its dependence on open
  question 2; the walk from markers alone, validated by the resolved git
  after the `PATH` check, `--git-dir` for every bare repository; the
  bundle through `refs/waypost/bundle` and a fast-forward; the re-sign
  push by `for-each-ref --points-at`; CIM for the owner flags only, null
  rows, parsed rows, creation-time order; a PowerShell launcher;
  worktrees of a bare clone; `restore-paths-<full b>`; git 2.38.
- Pass thirty (revision 29): the workflow rule by content held, but
  compared with an undefined `<base remote>` while base checks accepted
  any remote's default ref, so a fork remote whose default branch
  carried the change passed it (reproduced); `release.yml` packed the
  working copy after `npm test` in one job, so a merged test could
  rewrite `scripts/` before publishing while the pin review read git;
  trust in the default branch and tags by ref ignored the agent's merged
  code there (a `checks: write` reporter, agent-triggered events with
  environments, event fields in `run:`, `release` on an existing tag);
  the content rule blocked a same-repository head behind a workflow
  change and the owner's own pin upgrade with no printed way; a
  `deployment` at a fork head's SHA outside the token's deny-list; `hook
  list` is git 2.54, and exits 1 with no hooks; symlink, gitlink and
  case variants of `.github/workflows`; non-hex approval suffixes; a
  stale `origin/HEAD`; PowerShell's execution policy; bundle clean-up.
  Folded in (the owner chose the checklist by rights over owner-only
  merges): `origin` as the base remote for every owner-flag check; the
  release split into a test job and a publish job without repository
  code, the tarball compared with the tag at pin upgrade; precondition
  4's checklist by rights on every ref, event fields through `env:`,
  bypassing secrets behind the owner as required reviewer, hosted
  runners; an allow-list token; tree-entry comparison; "update the
  branch" and the index form as the printed ways; `isCrossRepository`;
  the hook rule by git version; a PowerShell launcher with `-ExecutionPolicy
  Bypass`; open question 2 extended.
- Pass thirty-one (revision 30): §3 untouched; `origin` as the base
  closed revision 29's bypass. Found: `npm publish` reads `.npmrc` and
  `publishConfig` from the tag the agent wrote — a project `.npmrc`
  received `NPM_TOKEN`, and `publishConfig.https-proxy` survives
  `--registry=` (reproduced on npm 11.16), setup-node's default cache
  a second path; GitHub issues no fine-grained token to a collaborator
  in a personal-account repository, leaving a classic token or SSH key
  without the allow-list or the workflow restriction; the owner's pin
  upgrade through the index form refuses (not a fence-commit path);
  `(mode, oid)` of `.github` blocked pushes for changes outside
  `workflows/`; the `scope-audit` check name forgeable by an
  interpolated `name:` or a copied job; hosted runners required too
  narrowly; "bypassing secrets" undefined, required reviewers
  Enterprise-only in private repositories. Folded in (the owner chose
  staged trusted publishing): npm trusted publishing with `npm stage
  publish` only, tokens disallowed and `NPM_TOKEN` revoked, the owner's
  second factor approving each version; the publish job refusing an
  `.npmrc` or extra `publishConfig`, packing, verifying and staging a
  tarball from an empty directory with no cache; `waypost release
  verify`, also for the first pin; a GitHub App as the only agent
  identity on a personal account, no SSH key, classic token or write
  deploy key; the mode of `.github` and `(mode, oid)` of
  `.github/workflows`; `--approve HEAD` for the owner's pin upgrade;
  both ways out printed; the check name reserved and the interpolation
  ban widened; hosted runners and the bypassing-secret class defined;
  hooks decided by `hook list`'s presence; tips and history instead of
  "every ref"; `gh pr view -R`; Group Policy; actions pinned by SHA.
- Pass thirty-two (revision 31): staged trusted publishing confirmed
  against npm 11.16's sources, pass 31's npm-config vectors closed; but
  the release still rested on tags: the tag ruleset restricted only
  creation, so the agent's App could move a fresh `v*` tag onto its own
  commit, which `release verify` then matched against itself. Also: the
  verifier ran from the tag it verified; up to ten trusted publishers;
  a job id `scope-audit` without `name:`; `release verify` against npm's
  packing rules; the pin review through raw `git diff`; the App's
  installation scope and key; the simpler alternative of a commit pin
  not considered. Folded in (the owner chose the commit pin): the audit
  pinned to a Waypost commit `W` and a sha256 tree digest `D`, fetched
  and written by the workflow's own inline script, the release pipeline
  out of the audit's trust and into a release runbook for npm users;
  `waypost scope pin`, the pin review by `scope show` over the whole
  tree, the owner's install from `W` with a `waypost-pin` record; a tag
  ruleset on creations, updates and deletions; the App on this
  repository only, no write to anything the owner pulls; the job id in
  the reserved name; `$X` instead of `${{ env.X }}`; caches and
  self-hosted labels; classic-token and organization-member wording;
  `hook.reference-transaction.enabled=false` always.
- Pass thirty-three (revision 32): the commit pin and digest
  confirmed sound, the digest encoding injective, `ls-tree` order equal
  to byte order; but the owner's install and digest scripts lived in
  docs the agent edits; `scope pin` sat in the guarantee without §4's
  mechanism; `scope show` over commits undefined and unanchored to the
  current pin; the first pin had no old side; Launching still named a
  released Waypost and Adoption a development link, and nothing kept
  the owner from running project code; `git init` without an object
  format breaks under a SHA-256 default (reproduced); on macOS and
  Windows a written name could alias another (`.GIT`, `git~1`, trailing
  dots); a review of 75 000 lines per pin was nominal; precondition 4's
  secret class narrower than precondition 1's, and no ban on writing
  agent fields to `$GITHUB_ENV`. Folded in (the owner chose an audit
  entry point under a zone): `scripts/audit/` as the audit closure with
  `scope-audit.mjs`, `owner.mjs` and `pin.mjs`, a closure test, a zone
  over it in Waypost; `.github/waypost/pin.mjs` as the one script the
  audit and the owner run; `scope pin` taking the old side from the
  base, checking ancestry, reachability and signed closure changes;
  the first pin by plain git under §4's environment; the owner running
  no project code; `--object-format=sha1`, `transfer.fsckObjects`, a
  path whitelist and a written-back digest; the env-file ban; the
  wider secret class; release tags defined as any tag.
- Pass thirty-four (revision 33): the commit pin and digest confirmed;
  but `scope pin`'s replay of §3 over old `W`..new `W` refused any
  history of two pull requests (approvals off the old `W`'s line,
  reproduced) and checked nothing from `W₀`, squash and key rotation
  breaking it too; the closure was not closed — a `package.json`
  `"imports"` map outside the zone rerouted `#lib` (reproduced on node
  25), and the static test missed `import.meta.dirname`, `Worker`, `new
  Function` and spawning `node`; the owner still ran plain Waypost to
  reconcile, a PowerShell launcher of `bin\waypost`, break-glass through
  the CLI and an install from `origin/HEAD`; per-path approvals let an
  unsigned combination of the closure land, and the text called them
  fence commits; the `.git` prefix rule refused Waypost's own tree; the
  closure's real size and its leases and team gate undecided; option
  injection through the pin URL (reproduced); §4 still described a
  child script; the pin values inside YAML; `GITHUB_ACTIONS` behind a
  stripped environment; directory-level case aliases on APFS. Folded in
  (the owner chose the full diff): only `W:scripts/audit` pinned,
  digested and installed; the pin review as the whole closure diff,
  signatures as information; the closure rules checked by the old code
  in `scope pin`; `.github/waypost/pin` as a three-line text file; the
  fetch with `--end-of-options` and https only; `.git` by equality and
  prefix folding; `owner.mjs` as one process with no leases, team gate
  or reconcile; installs only by the reviewed `pin.mjs`; `--keys`,
  `--base` and `--head` always required.
- A thirty-fifth, targeted critic pass (the subtree pin, the closure
  rules, `owner.mjs` and the install chain) is due before acceptance.

---

*Last updated: 2026-11-29*
