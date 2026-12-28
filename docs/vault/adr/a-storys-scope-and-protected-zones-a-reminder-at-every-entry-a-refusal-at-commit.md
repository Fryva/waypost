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
code_refs: ["scripts/commit.mjs", "package.json", "scripts/doctor.mjs", "scripts/lib-frontmatter.mjs", "scripts/lib.mjs", "scripts/story-scope.mjs", "scripts/doctor-scope.mjs", "scripts/team-integration.mjs", "bin/cli/artifacts.mjs", "agents/reviewer.md", "docs/cli-reference.md", ".github/workflows/ci.yml", ".github/workflows/release.yml", ".github/waypost/allowed_signers (planned)", "scripts/scope.mjs", "scripts/commit-scope.mjs", "scripts/hooks.mjs (planned)", "tests/scope-rule.test.mjs", ".github/workflows/scope-audit.yml (planned)", ".github/waypost/pin (planned)", ".github/waypost/pin.mjs (planned)", "scripts/audit"]
related: "ADR-0001 (harness-agnostic core), ADR-0006 (commit protocol; amended here), ADR-0007 (presence and leases), ADR-0008 (token budget), ADR-0009 (artifact integrity), ADR-0010 (coordination follows the repository), ADR-0011 (guards), solo-entry ADR (task trailer), rule-compliance ADR (proposed; shared hook host), scope audit recovery ADR (proposed; break-glass and re-adoption, split out at revision 51)"
protect: [{"paths": ["scripts/audit"], "allow": [], "why": "the code the CI audit runs changes only with the owner's approval"}]
guards: []
---

# A story's scope and protected zones: a reminder at every entry, a refusal at commit

| Field | Value |
|---|---|
| **Status** | proposed — revised one hundred times (2026-11-07 … 2026-12-28) after fresh-context critic passes |
| **Date** | 2026-11-07 |
| **Authors** | Ivan Morozov |
| **Related** | ADR-0001, ADR-0006 (amended), ADR-0007, ADR-0008, ADR-0009, ADR-0010, ADR-0011, solo-entry ADR, rule-compliance ADR, scope audit recovery ADR |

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

Critic passes found ways for the agent to grant itself permission —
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
allowed story, and pins every approval to a former tip of the base from
which every commit the base holds on its way holds the path unchanged. Locally the rule catches drift.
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
| Drift through `waypost commit` | Refused for every zone path the commit touches without a basis and leaves other than the base has it; one put back to the base is a warning (§5) | Refused |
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
   only, not on "All repositories"; it is a private App registered by
   the account that owns the repository (in an organization's
   repository, an organization App whose settings no owner or App
   manager but the owner may change), with device flow off, no callback URL, "Request user
   authorization (OAuth) during installation" off and no client secret
   where the agent runs, so no user access token acts for the owner
   through it (an agent asking the owner to "authorize a device" would
   otherwise hold the owner's role, and their ruleset bypass, with the
   App's rights); every other App installed on this repository, a
   deputy's included, is registered the same way, and the live runbook
   checks these settings for each and the owner's "Authorized GitHub
   Apps" and "Authorized OAuth Apps"; the owner never enters a device
   code or approves an authorization the agent relays, for any App or
   OAuth App, GitHub CLI included, whatever rights it asks for; its
   private key, which mints its
   tokens, is held where the agent runs and nowhere the owner's process
   reads; and the agent can write to no other repository the owner
   pulls, installs or runs from (dotfiles, a tap, a Waypost checkout) —
   Waypost's own repository, when it is the project, is fetched by the
   owner only into a signing clone; the owner installs and runs no
   Waypost code at all (§4). **The owner runs none of the project's code** — tests,
   `npm install`, IDE tasks, a development link — under their own
   account, only in a sandbox meeting this precondition's rule; for
   Waypost's own repository that is all of Waypost, so development and
   tests there move to the agent's account. The agent holds no SSH key, password, browser session or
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
   bypass list. A **hold ruleset** on the default branch restricts
   updates and deletions, with `update_allows_fetch_and_merge` off and
   no other rule,
   apart from the ruleset that requires the audit (precondition 3, no
   bypass); it is kept with enforcement disabled and made active by the
   owner for adoption and for S9, and while it is active nothing but the
   owner moves the default branch — no merge or push by the agent's App,
   by a token it minted earlier, by a workflow's token or by a deputy.
   The agent's App, holding no Administration right, cannot lift it, and
   the agent keeps working on its own branches. Its bypass is one
   actor: the owner's user (`actor_type` `User`; GitHub offers user
   bypass for repository rulesets since 2026-05-07; a plan without it
   is a new revision, not a fallback to the Repository admin role), in
   the `pull_request` mode, which allows
   merging a pull request and no push; setup records the ruleset's id,
   the actor's type and id and the mode (S6). A new ruleset in the web
   interface comes with its deletion and force-push rules checked; the
   owner unchecks force pushes only, since the hold carries `update` and
   `deletion`. The
   owner merges past it only through S8's merge form and never disables
   it in order to merge. The recipe checks it (S6, S8). If open question
   2 shows that it does not refuse merges or that the owner cannot merge
   past it, that is a new revision, not a fallback. Rulesets and environments in a private repository need
   GitHub Pro, Team or Enterprise; on Free they exist only for public
   repositories.
   **Deputies.** An App, bot or agent other than the owner's recipe that
   acts on content the agent can write is held to the same allow-list as
   the agent's App: no right beyond Contents and Pull requests write,
   Metadata read, Actions, Checks and Statuses read and Issues — so no
   Workflows, Administration, Actions, Checks, Statuses, Deployments,
   Environments, Secrets, Variables or Custom properties write, and no
   settings, rulesets, branch protection or collaborators — except as
   named here. GitHub Actions itself is governed by precondition 4, not
   by this paragraph. **Dependabot** is the one exception: it writes
   workflow files, but only as upstream version bumps of `uses:` lines
   in the files of the branch its configuration targets; its runs are
   read-only only because precondition 4's checklist keeps every file
   read-only on such refs (a file's `permissions:` raises its token); its
   `github-actions` updates are rebuilt through S9 (Consequences); and
   its configuration, under either name GitHub reads, lies in the audit's
   own zone (§2), so it targets no branch but the default without the
   owner's approval. Code scanning runs only as advanced setup, a
   workflow under precondition 4: default setup builds some languages
   with autobuild, running the agent's build files with a token GitHub
   does not document, possibly on self-hosted runners. Nothing creates a
   deployment or a deployment status at any SHA but a commit of the
   default branch or a release tag, so a deploy App previewing pull
   request heads is not installed and Pages publishes only from the
   default branch. Nor is the Settings app, which by its own
   documentation makes whoever can push its file an admin. **A deputy
   that executes the repository's content** — Renovate runs its build
   files, an external CI runs its scripts — is installed on this
   repository only, runs where the agent may run and never under the
   owner's account, and holds no credential beyond the allow-list on
   this repository, since the agent's code runs with whatever it holds.
   So Renovate runs only self-hosted, under its own App with this
   allow-list (the hosted App requires Checks, Statuses and Workflows
   write), with a global configuration the owner holds outside the
   repository: no `allowedCommands`, no package scripts, an empty
   `allowedUnsafeExecutions`, `allowPlugins` and `exposeAllEnv` off; and
   an external CI App, which needs Checks or Statuses write, is given up
   for Actions under precondition 4. **Coding agents on GitHub are
   off** — Copilot's cloud agent and the third-party agents GitHub
   enables apart from it: GitHub holds for approval only the runs such
   an agent itself starts, and a push by the agent's App on top of its
   branch, leaving the workflow file it wrote unchanged, runs that file
   at once with the `permissions:` it asks for. One may be turned on
   only once a ruleset lets nobody but the owner write
   `.github/workflows/**` on any branch (open question 2). Copilot's code
   review, which only comments, acts on nothing. A deputy's instructions —
   `AGENTS.md`, Copilot's or any harness's files — are not a control: a
   deputy that follows text reads any file the agent writes, and only its
   rights bound it. The owner's own AI assistants that read the project's
   instructions are the project's code in the sense above and run only
   in such a sandbox. The live runbook lists the installed Apps with
   their permissions, the repositories each is installed on and where
   each runs, and, apart, the built-in deputies — Dependabot, code
   scanning, Pages, the coding agents and their switches, Copilot's code
   review.
2. The owner key is protected (a hardware key with touch, or a passphrase not
   cached where the agent runs; the touch of an `sk-` key may keep it from
   a program only as far as precondition 1 does, since no signature is
   refused for want of one, and the docs name a key made with `ssh-keygen
   -O verify-required`, for which the device itself demands the PIN), and the
   owner signs from a **signing
   clone**: a bare repository of their own, used for nothing but signing,
   in which no project setup has run. On the owner's side only the
   signing recipe runs — code the owner has read — under invariants
   S1–S12 of §4, which fix what it does; its text is code with tests
   (What changes), not prose in this ADR. Three rules belong here because
   they bound what a signature may reach:
   - **Pushes to the base repository go only to
     `waypost-approval/<full id>`**, a branch only the owner can write
     (precondition 1), merged through its own pull request, which the
     recipe opens (S8); a re-sign after "update branch" goes to the same
     approval branch (S7). Content the owner adds goes there too (S9),
     never to a branch the agent could rewrite.
   - **A tree whose workflow files differ from `origin`'s default
     branch is never pushed to the base repository**: a branch there
     would run those files with whatever `permissions:` they ask for
     before any check is red, and precondition 4 audits only the
     repository's own files. It is decided by content against `origin`
     alone — the `(mode, oid)` of `.github/workflows` and the mode of
     `.github` on both sides, and any other root entry that folds (§2) to
     `.github`, or entry of `.github` that folds to `workflows`, where it
     differs between the two — by the review in CI, and all but the folded
     names re-checked by the recipe against a fresh default ref (S8); any
     disagreement means
     no push. Then the review prints the ways out: the agent reverts the
     workflow file, a fork's own branch takes the signature (S10, not for
     a folded name alone), or the
     owner commits the change as content (S9). A head without the default's
     tip has no review (`refused behind`, R2); a default that moved after
     the run is the recipe's to say (S2, S8).
     **The one exception is bound to a commit**: a commit the recipe's
     content form built and signed itself (S9, `Waypost-Owner-Content:
     <parent>` and `Waypost-Scope-Repository` naming this repository's
     id) and verifying under the key set S8 names, whose only
     parent is the fresh default tip, may be pushed to its `waypost-approval/<full id>`
     whatever its workflow files, and so may the recipe's own signatures
     on it (S8). Nothing else on top of it is: an owner branch that falls
     behind is rebuilt by S9 on the new tip, never updated. So the
     owner's own workflow change, adoption included, lands, and the
     recipe never pushes an agent's tree under the exception. One push
     outside the recipe is named as such: before the audit's ruleset
     requires its check, the owner's branch removing an adoption merged
     with a red first run (S6), which only deletes workflow files. The rest of `.github/`,
     local actions included, is pull-request code under precondition 4.
   - **A fork's head** whose workflow files differ is approved through the
     fork's branch (S10): pushed by the recipe itself when the fork is a
     personal account's and allows maintainer edits, otherwise by a
     bundle the contributor fast-forwards to — never a cherry-pick or
     rebase, which drops the signature. Pushing a fork's tree to
     `waypost-approval/` also skips GitHub's approval gate for a
     first-time contributor's workflows; the rule above is what makes
     that safe.
3. The protected branch is the default branch, requires the audit check
   (source: GitHub Actions) with no bypass, requires branches to be up to
   date, requires a pull request before merging — no approval required,
   merge methods without rebase — and blocks force pushes and deletion,
   all with no bypass, so updates of the default go through pull
   requests — though GitHub still accepts a push associated with an open
   one, which is why the rule reads no first-parent line (§3); the
   repository's settings, not a ruleset, allow merge commits (squash
   optional, rebase off), since the merge form merges with a merge
   commit; S6 checks `allow_merge_commit` true and `allow_rebase_merge`
   false. No merge queue, and no classic branch protection rule on the
   default: the rulesets carry its role, and S6 checks that none is left.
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
   trimmed and compared without case, is not `scope-audit` (GitHub's
   matrix suffix, as in `node (20)`, is allowed: it never makes that
   name), with no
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
5. The Actions event policy allows `pull_request_target` only for the
   workflow path `.github/workflows/scope-audit.yml` (GitHub blocks the
   event by default in public repositories from 2026-12-02, and a
   blocked run fails, so the check stays red rather than green). The
   policy lives in the repository's settings, outside any file the agent
   can push.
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
  quoted data. This ADR itself carries `protect` over `scripts/audit`
  with an empty `allow`.
- **The audit's own zone.** Whenever the base holds
  `.github/waypost/pin`, the rule adds a zone over `.github/workflows` and
  `.github/waypost`, and over `.github/dependabot.yml` and
  `.github/dependabot.yaml` (precondition 1), with an empty `allow`, held
  by no ADR: a constant of
  the audit closure that no vault can remove, loosen or replace, active
  from the first base that holds the pin, with no fence commit. Every
  change to a workflow, the audit's pin, `pin.mjs`, `allowed_signers`
  or Dependabot's configuration then needs an owner approval; an ADR's `allow` over those paths has no
  effect (a `doctor` warning). The rest of `.github` — local actions,
  Copilot's roles and instructions, which Waypost itself regenerates —
  is the project's to protect with an ADR's zone; a local
  action run by a job with a right or a secret is outside a zone only
  against precondition 4. Deleting the pin alone lifts this zone and
  makes every later audit run red (the render cannot run without it);
  so the audit is removed whole — one S9 commit removing the pin, `pin.mjs`, `scope-audit.yml`,
  `allowed_signers` and any Dependabot configuration, approved under
  the old closure and merged through the merge form while `hold scan`
  finds no other binding chain — then the owner removes the requirement
  (which `hold release` then requires, S6), runs `hold release`, which
  rotates every key the removed `allowed_signers` held (S8), disables the
  hold once `hold scan` is empty, and only then deletes the rulesets —
  unless the audit is to be adopted again, which keeps them: the
  release after a removal holds no adoption merge, so the same clone,
  given a new key by setup run again, adopts as the first time (S8); a
  clone whose rulesets were deleted adopts again as a new one (S6). The
  removal is recognised by the four files alone; a Dependabot
  configuration goes with them or stays. The review
  warns of it. The review and `scope check` name
  it "the audit's own zone".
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
- **A path that is not valid UTF-8** has no code points to fold, and a
  platform may still map its bytes onto a zone's name — Git for Windows
  writes a byte `0xA0`–`0xFF` as U+00A0–U+00FF, so `caf\xe9` lands on
  `café`, and a byte `0x80`–`0x9F` as its two lower-case hex digits, so
  `src/\x8f` lands on `src/8f`, a name of plain ASCII. Such a path
  therefore lies in **every** active zone, whatever it would name: it
  needs a story in every zone's `allow`, an approval or a fence basis.
  One of candidate shape (below) whose blob's frontmatter holds
  `protect` is an unreadable candidate (Fail-closed, below) — its path
  cannot be named as text, which a review, a fence signing line and a
  message need — so an accepted zone over every path, whose removal
  is a fence crossing: a fence commit only, never an approval. Without
  `protect` it is no candidate, so a repository with no zones behaves
  as today. The test is on bytes (Node's `isUtf8`), so no decoding
  decides it — over-refusal, never under. A refusal, `scope check` and
  the review say "a path not valid UTF-8 lies in every zone" in those
  words rather than listing the zones; `doctor` warns of a tracked
  one only where a zone is active; `waypost commit -- <path>` cannot name one (git refuses the
  pathspec), so such a path is committed with plain git.
- **Candidates**: files whose path is `adr/<name>.md` or ends in
  `/adr/<name>.md` (a vault may sit at the repository root), found with `git
  ls-tree -r -z --name-only <rev>` and a filter in Waypost, whose frontmatter
  holds a `protect` key; `ls-tree` runs with `--full-tree` and blobs are
  read with `GIT_NO_LAZY_FETCH=1`. The ADR's vault is the directory above
  `adr/`; `allow` stories and exempt paths resolve against the vaults of the
  **base**, never through the binding or `WAYPOST_VAULT`. No base (an
  unborn `HEAD`, or a root commit without a remote default ref): no
  zones. A command reads each tree once and keeps nothing between runs; a
  commit's own candidates are read from its own tree.
- **The strict reader** (in the closure, not `parseFrontmatter`) fails on:
  opening or closing `---` that is not a whole line; a duplicate frontmatter
  key; a duplicate key inside the `protect` JSON; `protect` not a JSON list of
  objects; `paths` not a non-empty list of strings; an entry with an empty
  segment (a leading, trailing or doubled `/`), a `.` or `..` segment, or
  `*`, `?` or `[`; a `paths` or `allow` string holding any code point
  outside the single-line set of §4 (Default_Ignorable, Cc, Cf, Zl, Zp, Co,
  Cn, non-ASCII spaces, blank glyphs), or a segment with a leading or
  trailing space — so `src/a\u{34f}uth` is a reader failure, not a
  silently empty zone; `allow` not a list of strings; a `type` missing or other
  than `adr`; bytes that are not UTF-8 in the frontmatter; a CR, U+2028 or
  U+2029 inside one of its lines; an empty frontmatter before another
  `---`; a candidate over 1 MiB, since the review prints no blob of that
  size. Files are read by batches and none is kept, so large ones that
  land one pull request at a time do not add up to a base no run can
  read. BOM and CRLF read the same. Scalars (`type`, `status`) go
  through the very scalar step of `parseFrontmatter`, exported for this, and
  are then lowercased — so `doctor` and the reader never disagree on a status.
  A missing or too-long `why` is a `doctor` issue, not a reader failure.
- **Active** while the normalised `status` is `accepted`; any other value is
  inactive; `proposed` reports "would refuse" as `info`.
- **Fail-closed**: a candidate the reader cannot read is an `accepted` zone
  over every path. A head in which a candidate is unreadable while the base
  had it readable **or did not have it** — a new or a `proposed` one
  included — is refused, and the review prints no fence signing line for one; repairing one is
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
  each vault of the base that holds a candidate active or unreadable there —
  fixed names, since the layout is machine-local
  binding data and CI has no binding. Index READMEs carry human prose and are
  not exempt. A new candidate in the range makes no path exempt, and neither
  does an inactive one: anyone may land a draft, and beside a file named
  `graph.md` that a zone protects it would free that file one pull request
  later. A path not valid UTF-8 is never exempt. Separately,
  the fence-commit paths of §3 also include these three names at the root of
  the vault of every candidate the fence commit carries, so the first
  candidate of a vault can land with its derived views.
- **Which story counts for `allow`**: exactly one `Waypost-Story` on the
  commit (none or several: no story). With zones, `waypost commit` writes it
  from `--story`, else from the session's live claim, also beside `--task`
  (amends ADR-0006); a claim-derived story is not checked for foreign claims
  (only `--story` is, as today), and a refusal for a missing story names
  `--story`. A claim on a story `done` in every base that holds it, on one a
  team works on, whose gate refuses ordinary commits that name it, or on none
  of the vault is a leftover: the commit names no story, with a note. The story
  must exist under the ADR's vault in the base and not be `done` there. A story
  created in the same range lands first, and a refusal for one says so; a story
  closed on the base before its branch lands no longer counts.
- **Loosening lands first**: zones and `allow` come from the base. A loosened
  `allow` in the same range grants nothing; a zone edit in that range needs
  the base's `allow` or an owner approval of its own.
- **A vault in another repository, or outside git**, has no candidates in the
  code repository's tree; its zones do not apply there. `doctor` says so.

### 3. The rule, and the required check

**The rule** (one function in the closure, `scripts/audit/`). Git runs with
`GIT_NO_REPLACE_OBJECTS=1`, `GIT_GRAFT_FILE` naming the null device, `-c
core.commitGraph=false`, `-c advice.graftFileDeprecated=false` and `-c
core.precomposeunicode=false` (only for the rule's own calls), so a
commit's parents are those it holds. `rev-list` also lists commits that
`b` holds when dates run ahead (reproduced: a story on one explained a
change a merge made); `merge-base --independent` of `b` and the listed
commits with no listed parent finds that case, and then what `rev-list b`
prints is taken out. In a shallow clone a listed commit that does not
descend from `b`, or a freshness check, fails the rule closed with the
command that completes the clone. Every tree of the commits in `b..h` that
`b`'s own tree does not hold is read, level by level (`cat-file --batch`),
and one that git would not write — a name with a
`/` in it, a name twice, entries out of order, a file entry that names
no file — fails the rule closed:
`ls-tree` and `diff-tree` read such a tree each in its own way, so one
hides a change the other shows, and once landed it could stop every later
run or keep a stale approval fresh (both reproduced). A base that holds
one from before the audit is judged as far as git can read it; removing
the directory that holds it passes, and adoption looks for one. It runs from the
repository's top level as the working directory, so a pathspec is
neither recomposed nor read against a subdirectory, full ref names and
full object ids, and plumbing only: `git
rev-list --parents`, and `git diff-tree -r -z --no-renames
--ignore-submodules=none --name-only --root --always --format=%x00%H
--stdin` fed one `<commit> <first parent>` line per commit (a root commit
alone), and for the freshness check (below) one `<commit> <X>` line per
commit it lists, with the paths it judges as pathspecs
`:(literal,icase)<path>` after
`--` in command-line-sized batches, so each line prints those of
them that differ. `icase` is there for what it turns off: with an exact
pathspec git stops reading a directory at the first entry that sorts
after it, and in a tree written with its entries out of order it would
miss a change, so a stale approval would read as fresh (reproduced);
the paths it adds differ in bytes from every judged one and are
dropped. A path is carried as the bytes git printed; a judged
path that a pathspec cannot carry byte for byte — one not valid UTF-8
(§2: it lies in every zone), which a command line built from a string
cannot carry back; one holding `\`, which Git for Windows turns into
`/`; one whose first segment holds `:`, which it may read as a drive
(since the fix of CVE-2019-1351 a first character — any ASCII byte or
one UTF-8 character — followed by `:` names one; a `:` anywhere in the
first segment is the safe superset);
and one with an empty, `.` or `..` segment, which git normalises on
every platform, so `src/../evil`, a name `mktree` writes, would match
nothing — is never passed as a pathspec itself, on any platform, so
every platform answers alike and nothing rests on a server's `fsck`: the same `diff-tree --stdin` runs with
its longest leading directory that a pathspec carries as the pathspec
— none when its first segment cannot be carried — and its raw `-z`
output is matched against the path's bytes, so such a path is judged,
not refused. Its output is, per commit, `\0<id>\0` followed either by nothing (an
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
  exactly one `Waypost-Scope-Base: <X>`, exactly one
  `Waypost-Scope-Repository: <id>` and no `Waypost-Scope-Fence`, where `X` is
  a commit's canonical id — 40 or 64 lowercase hex digits, the
  repository's object format, `cat-file -t` answering `commit` — and an
  ancestor of `b` (`merge-base --is-ancestor`), `p` lies in an active zone
  of `X`, `p` passes the **freshness check** from `X` to `b` (below),
  and `h:p == A:p`; in the required check
  `A` is also owner-signed (a signature that gives no answer, "The
  required check" below, stops the run) and `<id>` equals the `--repository`
  argument. `<id>` is decimal with no leading zero and at most 18
  digits. "In the required check" means a run given `--keys`, which
  then also requires `--repository`: the closure sees no `GITHUB_*`
  variable, so the workflow passes `${{ github.repository_id }}`, a
  context of the run that no `env:` entry, `GITHUB_ENV` line or step
  can change, as an argument, and the closure exits 2 without it or
  with one not of that form — no run that verifies signatures takes
  an approval on its form alone. A run without `--keys` (`waypost
  commit`, `scope check`) checks the forms only and verifies no
  signature. GitHub keeps the id
  through a rename and a transfer, and a fork or a re-created
  repository has its own, so an approval signed in another repository
  — over shared history, a fork's or one merged in by `-s ours`, under
  the same owner key — is never taken here, and the owner's keys need
  not differ between repositories.

A **fence commit** `L` is a commit in `b..h` changing, against its first
parent, only *fence-commit paths* — `<vault>/adr/*.md` and the exempt names
(§2, plus the views of a carried candidate's vault) — and carrying exactly one
`Waypost-Scope-Fence`, exactly one `Waypost-Scope-Base: <X>` with `X` a
commit's canonical id, as in (ii), and an ancestor of `b`, exactly one
`Waypost-Scope-Repository: <id>` as in (ii), and no `Waypost-Scope-Approval`; in the
required check it counts only owner-signed and with `<id>` the `--repository` argument. Any other count or mix of these
trailers makes a commit neither a fence commit nor an approval: an ordinary
commit, judged by (i). So does a commit with fence trailers that fails any
other condition — unsigned in the required check (a signature that gives
no answer, "The required check" below, stops the run instead), `X` not an ancestor of `b`, a path
outside the fence-commit paths. What `L` signs is its net change `diff(X, L)` on
fence-commit paths, which the fence review prints in full, the exempt
views by name (§4) — including changes
of earlier commits it carries, whether or not its own first-parent diff
touches them.

- **Carries.** `L` *carries* a candidate `q` when `q` is in `diff(X, L)` and
  `q` is active or unreadable in `X` or in `L` (a superseded ADR, its
  successor, both sides of a moved zone path).
- **Fresh.** `L` is fresh for a path `q` when `q` passes the freshness
  check from `X` to `b`, and *stale* for it
  otherwise. For candidates freshness is all or nothing: if `L` is stale for
  **any** candidate it carries, it is valid for none of them — a decision
  spanning several ADRs is taken whole or re-signed. For the other fence-commit paths (`adr/README.md`,
  ADR bodies outside the candidates, exempt views) freshness stays per path.
  `L` is *valid for* a candidate `q` when it is fresh for `q` and no
  candidate it carries is stale.
- **Crossings.** For each candidate `F` whose change `b:F → h:F` is a fence
  crossing, some fence commit `L` that carries `F` and is valid for it has
  `h:F == L:F`: a signature whose review showed no change of `F` says
  nothing about it.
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
**The freshness check.** A path `p` passes it from `X` to `b` when every
commit on a path of the history from `X` to `b` holds `p` as `X` does: for
each commit `c` that `rev-list --ancestry-path X..b` lists, `diff-tree
X c` (the rule's plumbing, above, one `<c> <X>` line each, so every id
appears once) leaves `p` alone. By induction this is the same as no step
on those paths changing `p` — each commit against each parent that is `X`
or listed — and a parent off them — a branch forked before `X`, an empty
root — never enters. It implies `b:p == X:p` and is strictly stronger,
which a revocation relies on: an owner commit that adds a path inert and a
later one that removes it leave `b:p == X:p`, yet the first holds `p`
otherwise, so the approval is stale for good; reducing the check to the
equality would undo every such revocation. A merge whose first parent is
older than `X` and whose tree changes `p` (`commit-tree <tree> -p <older>
-p X`) is listed and holds `p` otherwise. The check reads no first-parent
line, because the line is whoever pushes last's choice: a fast-forward to
`commit-tree <tip>^{tree} -p X -p <tip>`, green as an empty merge, puts an
older `X` first and drops from the line every step since it — a revocation
that added a path and removed it, an owner's revert — while each of those
steps stays on a path from `X` to `b` through the second parent. A branch
forked before `X` and merged into the base after an approval — an "update
branch", `git merge main` into an agent's branch, a back-merge of the base
into a release branch — is compared only against its parent that descends
from `X`, so it voids nothing it leaves unchanged; a branch forked at or
after `X` voids the approval when one of its commits changed `p`, even one
it later undid, which is the conservative price.
Precondition 3's pull request rule is a second layer, not this
guarantee: GitHub documents that a push associated with an open pull
request passes it.

Cost: one `rev-list`, one `merge-base` per command-line batch of the
commits with no listed parent (and one `rev-list b` when dates run ahead),
one `diff-tree --stdin`, and for the commits and for each level of new
trees one size query and one `cat-file --batch` per 64 MiB; `interpret-trailers` in command-line-sized batches; in the
required check one `cat-file` per commit carrying a fence or approval
trailer that names this repository, and one `verify-commit` when it is in
git's own form, before any walk, so a commit failing it starts none; per distinct
`X` one `rev-list --ancestry-path X..b` and one `diff-tree --stdin` per
pathspec batch over its commits, each against `X` and limited to the
judged paths, so its output is bounded by the commits listed times the
paths judged — and for a path a pathspec cannot carry by the size of
`diff(X, c)` under its leading directory that one can, the whole diff
only when its first segment cannot be carried; a path not valid UTF-8
needs the owner anyway (§2), and any other such path an agent plants
buys a slower run, never a pass, so the cost falls on the rare range
that holds one. The count grows with batches and trailered commits, never per
path; the distinct `X` are bounded by the signed commits in `b..h`, which
an agent may raise only with commits the owner signed. The review adds five
processes for every 64 paths it prints (§4).

**How a change without a story basis is made.** The agent commits it with
plain git (`waypost commit` refuses it) and the required check stays red
until the owner approves; its artifact carries the owner's review (§4). The
owner working alone, with a remote, commits with plain git, pushes a
branch, opens its pull request and approves the same way; without a remote there is no required check and
nothing to sign. With the hook installed both flows change; that is the
hook story's.

**Owner approval of an agent's change** is one signed empty commit on top
of the pull request's head, `commit-tree <h>^{tree} -p <h> -S` with
`Waypost-Scope-Approval`, `Waypost-Scope-Base: <full id of b>` and
`Waypost-Scope-Repository: <the repository's numeric id>`, made by
the signing recipe in the owner's bare signing clone from the review of
the required check's run on `<h>` (§4), and landed through the owner's
`waypost-approval/` pull request (precondition 2) — unless its workflow
files differ from the default branch's. The review names it "needs a
fence signature" instead when a crossing or a pin in the range is unmet
(for an unreadable candidate: "repair the file", which a fence signature
then signs); a range whose crossings and pins already hold is approved
for its zone paths, so a pull request with both a fence commit and an
unallowed zone edit takes a fence signature, a new run, then an
approval. An approval adds no content, so it takes no leases or claims.
Approvals cover zone paths only. Any later edit of `p` voids (ii), so an
approval lands before further work on the path, or is repeated. Closing a
pull request does not revoke an approval; it lapses when a commit the
base holds on a path from `X` holds `p` otherwise, or by rotating the key.

**The required check.** `B` is the tip of the protected branch. If `B` is not
an ancestor of the pull request's head, the audit exits 2 (`refused
behind`: update the branch); otherwise it runs the rule with `b = B`, `h` = the head, and the
zones of `B`.

- **Trust by induction.** `B` is trusted because everything that reached it
  passed the check.
- **The trusted definition**, `.github/workflows/scope-audit.yml`:
  - `pull_request_target` only — since 2025-12-08 GitHub takes the
    workflow file and `GITHUB_SHA` from the default branch whatever the
    pull request's base, so a pull request into an agent's branch holding
    an older `scope-audit.yml` runs the default's (on GitHub Enterprise
    Server unverified, open question 2), and `<default>` below is
    `GITHUB_REF` with its `refs/heads/` prefix removed (a `GITHUB_REF`
    without it is a refusal); no `if:`, `paths:`, `continue-on-error`; one
    job with a unique name; `permissions: contents: read`; three steps —
    render, upload, verdict — under invariants R1–R6 of §4, so a red run
    still carries its review and a broken render is never green;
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
    is a refusal; the file is ASCII, each line ends in LF and holds no
    CR, and there is nothing after the third. The workflow and `pin.mjs`
    read it alone, always with `git cat-file blob <ref>:.github/waypost/pin`;
    `scope-audit.yml` holds no pin values. **`pin.mjs`** —
    `.github/waypost/pin.mjs`, inside the audit's own zone, self-contained
    (its own copy of §2's fold, compared with the main one by a test),
    run only on the runner — is read from `B` with `git cat-file blob`
    and run by the runner's `node` (`node ≥ 22.12`, git ≥ 2.38, both
    checked; any failure is R4's refusal, verdict `4`), with the same
    constant environment as
    the audit below. In a second empty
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
    `node <dir>/scope-audit.mjs --base <B> --head <h> --keys <file>
    --repository <id>`, with an environment of `PATH`, `HOME=$RUNNER_TEMP/home`, `LC_ALL=C`,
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
  - **the audit closure** (the only Waypost code that judges; the CLI
    imports it for local verdicts, so locally it runs where the agent
    runs, never on the owner's side): `scripts/audit/` holds `scope-audit.mjs` (the
    one entry), `pin.mjs`'s canonical source, `recipes/` (the signing
    recipe and the digest recipe, for sh and PowerShell, which the owner
    reads and runs as text, and the shared vectors, one ASCII text file —
    none of them imported) and every module the entry
    imports — the rule, the fold, the trailer parser, the strict
    frontmatter and zone reader, the owner-safe renderer of §4 and the
    signature check. Stories are found at the fixed `epics/<id>/stories/`,
    with no `scaffold/` layout. The closure's code is moved there, and
    the CLI imports it from there (`waypost scope check`, `scope audit`,
    `commit`), so the local verdict and CI run one implementation; a
    test fails when a copy of the rule exists outside. Only the subtree
    is installed on the runner. **The closure never runs beside the
    owner's key**, so its containment is not
    what protects the key; what it protects is the audit's honesty, and
    for that the control is the owner's reading of every changed byte at
    each pin (below). The closure rules help that reading, and the review
    of a pin upgrade checks the new closure against them with the old
    code and prints the result as an inventory, not a verdict: every
    import specifier matches `^\.{1,2}/[A-Za-z0-9._@+/-]+\.(mjs|json)$`
    and resolves inside `scripts/audit/` by `new URL`, or is `node:` plus
    a name from a fixed list (`fs`, `path`, `crypto`, `os`, `url`,
    `buffer`, `child_process` — the last in two modules only: the one
    through which the closure starts git, and `pin.mjs`, which imports no
    other file of the closure; both start git and nothing else), JSON only
    through import attributes, and only in a module the CLI does not
    import (Node 20.9, which `engines` admits, reads them as a syntax
    error); no `%` or `\` in a specifier; no dynamic
    `import()`, `require`, `createRequire`, `process.getBuiltinModule`,
    `module.register`, `Worker`, `vm`, `inspector`, `eval`, `new Function`,
    `.constructor`, `globalThis`, `global`, `Reflect`, `process.binding`,
    `process.dlopen`, `process.execve`, `fetch`, `WebSocket`,
    `EventSource`, `crypto.setEngine`, a spawn through a shell, `\u`
    escapes, a `\x` escape of a letter, a digit, `_` or `-`, or
    `import.meta`; `process` only for one environment variable at a time
    and its platform, versions, arguments, exit code and output streams;
    no `GIT_*` name outside the constants; git is
    spawned with `-c` pairs and an environment built from constants and,
    passed through by name from one fixed list, `PATH`, `HOME`,
    `XDG_CONFIG_HOME`, `USERPROFILE`, `HOMEDRIVE`, `HOMEPATH`,
    `SystemRoot`, `TMPDIR`, `TEMP`, `TMP`, `GIT_CONFIG_NOSYSTEM` and
    `GIT_CONFIG_GLOBAL` — on the runner the constants above; locally,
    without them git would not see the user's `safe.directory` and would
    refuse a repository on a shared folder.
    The inventory lists, per file, its builtins, spawns, environment reads
    and git keys and values, and its diff against the old closure's;
  - **the zone over `scripts/audit` in Waypost's own repository** (this
    ADR's `protect`, empty `allow`) makes each change to the closure
    carry an owner approval when it merges — per path, so it does not
    guarantee that the closure as a whole was ever signed; the guarantee
    is the pin review;
  - the owner keys are SSH public keys in `.github/waypost/allowed_signers`
    (an `allowed_signers` text, inside the audit's own zone), read from `B` as a git object into the file passed as
    `--keys` — no YAML parsing. The file has one closed form, the same
    for the closure, CI and the recipe (S9): every line, the last included,
    ends in LF alone, with no CR or NUL anywhere; an
    empty line or one beginning with `#` is a comment; every other line
    is a **key line**, `<principal> <type> <base64>` with an optional
    ` <comment>` and no options, `<type>` one of `ssh-ed25519`,
    `sk-ssh-ed25519@openssh.com`, `ecdsa-sha2-nistp256`,
    `ecdsa-sha2-nistp384`, `ecdsa-sha2-nistp521`,
    `sk-ecdsa-sha2-nistp256@openssh.com` and `ssh-rsa`, and `<type>
    <base64>` read by `ssh-keygen -l -f`, its blob naming the `<type>`,
    and an ECDSA curve, byte for byte: since `ssh-keygen` reads a blob
    that names them otherwise, the recipe also compares the start of
    `<base64>`, a constant of each type; a key is `<type> <base64>`.
    Any other line — a raw `.pub` without a principal, `namespaces=` or
    `valid-before=`, a CR — makes the list unreadable, since
    `verify-commit` would pass over such a key with no more than a
    line on stderr. Exactly, a key line matches
    `^[A-Za-z0-9._@+-]+ (<type>) [A-Za-z0-9+/]+={0,2}( [\x20\x21\x23-\x7E]*)?$`
    over its bytes, `<type>` the list above — single spaces as
    separators, no quote anywhere, which ssh would read as the start of
    a quoted principal — and the closure, CI and the recipe share one
    set of test vectors for it.
    The closure, which starts git alone, decodes the blob itself in
    place of `ssh-keygen -l`: `<base64>` in its one padded form; that
    type's fields and nothing after them; 32 bytes for Ed25519; for RSA
    an exponent and a modulus with no sign bit, each of at most 2049
    bytes and 16384 bits, the modulus of 1024 or more; an uncompressed
    point on the curve; an `sk-` type's application with no NUL but
    perhaps a last one. It must read every key the recipe takes, or a
    list would stop every run once it lands.
    The audit reads the head's `allowed_signers` the same
    way: while the head holds any of `scope-audit.yml`, `pin`, `pin.mjs`
    and `allowed_signers`, an `allowed_signers` missing, unreadable or
    without a key line is verdict `4` and a `repair` line naming it (§4),
    whatever else the rule says, so such a file is
    refused in its pull request rather than stopping every run after
    it lands. The workflow runs `node <dir>/scope-audit.mjs
    --base <B> --head <h> --keys <file> --repository <id>`, `<id>` from
    `${{ github.repository_id }}` (§3), with the cwd the project's
    repository; a missing argument or a `--repository` not of §3's
    form exits 2 (`refused arguments`), and so does a missing, empty or
    unreadable list (`refused keys`);
  - signatures are judged by S8's rule for owner content, in CI's own
    repository rather than a copy of the run's: the
    commit's one signature header for the object format, SSH-armoured,
    no NUL in the headers, the commit in git's own form by the same
    byte comparison (S8), any other form no signature, and the exit code of `git -c gpg.format=ssh -c
    gpg.openpgp.program=<absent> -c gpg.x509.program=<absent> -c
    gpg.ssh.allowedSignersFile=<keys> -c gpg.ssh.program=ssh-keygen
    verify-commit`, 0 a signature, 1 none and any other — 128 for a
    committer date from 2^63 — no answer. A 1 is no answer either when
    the public key the signature carries is a key of the list, the two
    compared as decoded — an RSA number without needless zeros, an
    application without a last NUL, since such a line is read and a
    signature carries the usual spelling: git gives it too for an `ssh-keygen` missing, broken
    or killed, and a fence commit taken as unsigned would free the paths
    it pins (Pins, above); a signature of the recipe's always verifies,
    since the recipe checks each at once (S8), so one that does not was
    made by hand, or by a git from 2.45 over text not in UTF-8, which it
    re-encodes after signing, and stops only the pull request that holds
    it. No answer ends the run in neither 0, 2 nor 4, which R4
    turns into `4`; the closure's message, which the log carries (R3),
    names the commit. Two more pairs, `-c gpg.minTrustLevel=undefined` and
    `-c gpg.ssh.revocationFile=<absent>`, keep a local run to the same
    answer whatever the user's configuration holds. Git picks the program by the signature's armour, not
    by `gpg.format`, so the two `<absent>` paths are what keep a PGP or
    X.509 signature from counting.
- **The definition protects itself**: `.github/workflows` and
  `.github/waypost` lie in the audit's own zone (§2); changing the audit, including its pin, needs an owner
  approval. **A pin upgrade is reviewed by reading the whole closure
  diff**, not by replaying signatures. A pull request changing
  `.github/waypost/pin` is judged and reviewed by the **old** pinned
  closure (the workflow runs the base's pin): besides the zone review of
  §4, it fetches the new `W` the head's `pin` names, checks it with
  `pin.mjs`'s entry checks, computes its digest and refuses unless it
  equals the head's `D` (a changed `url` is a warning of its own in (2):
  the host it names decides the audit's availability), refuses unless the head's `pin.mjs` equals
  `<new W>:scripts/audit/pin.mjs` byte for byte (the upgrade replaces
  both together), and prints in the owner-safe form the diff of `<old
  W>:scripts/audit` against `<new W>:scripts/audit` — every changed path
  in full; a moved file whose blob is unchanged as one line "moved,
  identical"; first the per-file line counts and the inventory — and a
  size line against the closure's budget (8 000 lines; above it the
  review says so before the diff). The owner approves that pull request
  only after reading it; what they read is computed from the head
  itself, so a later commit or another `pin.mjs` in the head is what
  they see. Signatures in Waypost's range, reachability from Waypost's
  default ref and whether the new `W` descends from the old are printed
  as information; a rollback is allowed. No tag, release workflow,
  `npm pack` or registry lies between the owner and what runs. For a
  project other than Waypost the owner reads the same diff; whether
  they trust Waypost's maintainers instead of reading is their choice,
  and the docs say so. An old `W` no longer served stops the review
  with the first-pin procedure; a new one no longer served fails the
  audit closed (a broken state, below). **The first pin** has no old side and no
  trusted renderer: the owner reads the whole closure of `W₀` with plain
  git in their signing clone, or on a separate machine, and computes `D`
  with the digest recipe, under S11.
- **Adoption.** The pull request that adds `scope-audit.yml`,
  `.github/waypost/pin`, `.github/waypost/pin.mjs` and
  `allowed_signers`, and read-only `permissions:` to `ci.yml`, lands
  before this ADR becomes `accepted`; it is not checked, and the check
  can be made required only after its first run. Before merging it the
  owner compares its `pin.mjs` with `<W₀>:scripts/audit/pin.mjs` (`git
  cat-file blob` of both and `cmp`) and its `pin` with the first-pin
  values, and reads `scope-audit.yml`, `allowed_signers` and any
  Dependabot configuration whole (its `target-branch`, `registries` and
  `insecure-external-code-execution` above all) — the root of the
  audit's trust; the agent cannot push the workflow (it holds
  no workflow right), and the owner's content replaces whatever it left
  in `.github/waypost/`; the owner commits them through the recipe's content
  form (S9), pushed under precondition 2's exception. From the first
  base holding the pin, the audit's own zone (§2) covers the workflows
  and `.github/waypost`, so no window opens between adoption and an ADR's
  zone. The hold ruleset (precondition 1) is active, through `hold
  open` (S8), from before the
  content form's read of the tip (S9) until the first owner pull request is
  merged and checked, so nothing moves the default branch in between —
  no merge, and no push by a workflow's token that a job started by the
  adoption merge, a schedule or a comment might make. The adoption pull
  request is merged through S8's merge form, which binds it to the
  owner's signed content: head `waypost-approval/<root>` at the top of
  `<root>`'s chain, base the default, and the merge's first parent the tip the content was
  built on; in adoption's window — opened while the audit's ruleset
  still lacks its required check, a state only the owner sets — the
  merge form takes that ruleset without the check for the window's
  first merge only (S6), which must be the window's root, the adoption
  content it recorded last, carrying its mark (S8); that content first removes every entry the
  tip holds at or under `.github/waypost`, the Dependabot names the
  owner does not write, and `.github` or `.github/workflows` when one is
  not a tree, whoever put them there, printing their number and those
  fixed names only (S9). The first run comes from an owner's pull request (S9) opened
  after adoption; the owner makes the check required and merges that
  pull request through the merge form on a green run, its first parent
  the adoption merge; only once `hold release` (S8) agrees is the hold
  disabled. Any other commit in
  between breaks the window (below). The ops note records the times the
  hold was made active and disabled; `B` lives in the recipe's release
  record (S8), not in the note, which sits in a vault the agent writes. In Waypost the first signed fence commit is the
  acceptance of this ADR, whose `protect` covers `scripts/audit`.
- **A broken state** is of two kinds. **GitHub's**: the audit cannot run
  or cannot pass (a pin whose `W` is no longer served, a broken render);
  a required check without bypass then stops every merge by itself, the
  owner's pin upgrade included, since the old pin judges it, and no
  recipe form is involved. **The recipe's**: a window not kept up to the
  fresh tip (S8) — in an adoption window a step but an owner merge, or
  `B` off the fresh tip's first-parent line (the hold keeps every push
  off it); in an S9 window the audit's ruleset no longer reading its full
  form with the window's `updated_at`, or `B` not an ancestor of the
  fresh tip; the release record's tip not an ancestor of the fresh tip (a
  force push); the
  audit's, the approval or the tag ruleset's `updated_at` differing from
  the window's or the release record's; no release record (a clone
  lost without a copy, which a new clone after adoption does not
  replace, S6); the repository's id differing from the release
  record's (a repository deleted and re-created, or imported
  elsewhere; S6); a window or release record out of its form (S8) — a
  release record so read by `hold scan` as none and refused by `hold
  abandon`, before a released adoption replaced by a new clone (S6),
  after one the recovery ADR's, and a window so beside a readable record
  with no adoption merge dropped by `hold abandon`; every
  owner key lost. In the recipe's kind the window forms (`hold open`,
  `hold release`, the merge form, the content form) and the approval
  and fork forms refuse, naming the state in fixed words; `hold
  abandon` — but for a changed repository id or a release record out
  of its form, which stop it too —
  `unlock`, `hold scan` and setup's reads remain; a window out of its
  form after a released adoption is the recovery ADR's. **Who
  breaks it**: not the agent — in an adoption window the hold keeps its
  App, its tokens and workflows' tokens off the default; in an S9 window
  and between windows nothing reads the first-parent line, and whatever
  it pushes leaves `B` and the release record's tip ancestors; it
  rotates a key only by landing an abandoned owner chain that drops one
  while it still binds — the residual of an abandoned chain — since
  only the recipe records rotations, from trees the owner signed or
  released (S8) and from signatures that verify and name this
  repository; and it holds no Administration right to change a
  ruleset. GitHub's kind it
  may cause, by exhausting a private repository's Actions minutes or
  artifact storage — a stall until they return. The owner may — a merge in
  the web interface in an adoption window (the hold's bypass allows it),
  a ruleset switched off and on, a lost clone or keys — and so may
  GitHub, should a ruleset's `updated_at` move without a change (open
  question 2). **It fails closed**: the way out is [the recovery ADR](./scope-audit-recovery-break-glass-and-re-adoption-when-the-holds-record-breaks.md) ("Scope audit recovery: break-glass, and re-adoption when the hold's record breaks", proposed),
  decided after a live run on a throwaway repository. Until it is
  accepted the recipe has no way out of its kind: `hold open` refuses
  for good, so no S9 content lands — no workflow change, no zone
  decision, no key rotation — and no approval is signed. The hold stays
  active while `hold scan` (S8) finds a chain that binds, or cannot
  answer, since with it
  off anyone could merge that chain and nothing can revoke it, and then
  the agent's pull requests stop too; otherwise it is left off, and
  those that need no approval still merge on a green check. The owner's only way forward is a decision outside the recipe,
  recorded with its reason and times in an ops note and outside this
  ADR's guarantee, which leaves the recipe refusing as before — a new
  clone's setup too refuses once the tip holds the audit's workflow or
  the audit's ruleset its check (S6), and `hold abandon` needs a
  release record, so a new clone cannot adopt again past a protected
  span; and the
  recovery code itself would reach a frozen repository only as a pin
  upgrade, which GitHub's kind refuses — a question for the recovery
  ADR. In Waypost that ADR is decided before adoption (epic WP-26).
  Before a released adoption — no adoption merge in the release record
  — nothing is protected, so a broken state there needs no recovery:
  `hold abandon` (S8) drops any window, rotates the keys of chains that
  still bind, and writes the release record anew; a clone lost there is
  replaced as S6 says, after the owner's web merge removing an adoption
  merged with a red first run. A repository id differing from the
  release record's stops every form that reads the rulesets, `hold
  abandon` among them, since every record copies the id; before a
  released adoption the owner sets up a new clone (New) — after a web
  merge removing the audit, as above, when the re-created repository
  holds it — which takes the live id, and nothing signed under the old
  id binds here; after one, it is the recovery ADR's. The refusal in
  the old clone names which, from its release record; a new clone
  cannot see that record, and its own refusal once the tip holds the
  audit's workflow or the ruleset its check (S6) is what stops it after
  a released adoption.

### 4. Trailers, signing, text

- **One trailer parser.** The rule and the audit run `git -c
  trailer.separators=: interpret-trailers --parse --no-divider` **outside any
  repository and configuration**: in an empty temporary directory under
  `GIT_CEILING_DIRECTORIES`, with `GIT_CONFIG_NOSYSTEM=1`,
  `GIT_CONFIG_GLOBAL=/dev/null` (on Windows too: git there takes this name
  and refuses `NUL` and `\\.\nul`), and with `GIT_DIR`,
  `GIT_CONFIG_PARAMETERS`, `GIT_CONFIG_COUNT`, every `GIT_CONFIG_KEY_<n>` and
  `GIT_CONFIG_VALUE_<n>`, and `GIT_CONFIG_SYSTEM` removed from the
  environment — so local, include and environment configuration cannot
  change the parse. Locally and in CI the parse can still differ by git
  version (a residual). Trailer keys are compared ASCII-case-insensitively
  everywhere: in the refusal, in reading approvals and fence commits, and in counting
  `Waypost-Story`. `waypost log` keeps `git log`, with `--no-show-signature`.
- **With zones**, `waypost commit` parses the **assembled** message with that
  parser and refuses it unless its `Waypost-*` trailers are exactly the ones
  Waypost composed. It also refuses an author's line that, after any
  leading spaces and TABs, begins with `Waypost-Scope-` in any case, a
  name and a `:`, wherever it stands: the parser does not see one in a
  paragraph it does not read as trailers, and a later rewrap could make
  it one. Every value Waypost writes is reduced to one line first.
  `composeMessage` appends its block to the author's last paragraph only if
  every line of it is a trailer by its own pattern, stricter than git's;
  otherwise it starts a new paragraph. The parser then has the last word.
- **There is no local override.** A zone path without a story basis needs an
  owner approval, which locally is checked on content but not on
  signature, and in CI only counts signed.
- **Rendered where it is judged, signed where the key is.** Waypost has
  no owner flags: the owner's review is rendered by the required check
  itself, and the owner signs with the recipe of precondition 2. Only
  ids, digests, numbers and fixed words cross between the two. What follows are invariants; the workflow
  steps and the recipe are code (`scope-audit.yml`,
  `scripts/audit/recipes/`) whose tests and live runbook (Acceptance)
  check each one by its number.
- **What the review holds.** For `(B, h)`, in the owner-safe form and order
  below, what an approval or a fence signature on `h` would be a basis for,
  then the verdict. A fence review covers the full net diff `B:q → h:q` of
  **every** fence-commit path `q` in `diff(B, h)` but the views exempt in
  `B`, whatever its zone or status there, then the candidates it will carry
  and pin, including those carried by an earlier fence commit in `B..h` and
  now with `B`'s content, with the decision `D` it will sign; the views
  exempt in `B` and the remaining changed paths stand before all that, by
  name alone. An approval review covers the diff `B:p → h:p` of every zone
  path the range changes; when a crossing or a pin is unmet it says "needs a
  fence signature" and offers a fence signature instead. The run that
  renders the review judges the same `(B, h)` with the same code; the run
  that later judges the approval pull request may have a newer `B` or pin,
  and the freshness of (ii) then only refuses more, never less.
- **Invariants of the review (CI).** The header, R2's checks, R4 and R6
  are shell steps of `scope-audit.yml`, which alone see the run's
  context; the closure runs as §3 calls it and writes the body.
  - **R1 Header and signing line.** The review's first line is `run=<id>
    attempt=<n> wf=<github.workflow_sha> b=<B> h=<h> W=<W>`; when the
    verdict needs the owner, its last line before `end` is exactly one
    `sign <approve|fence> h=<h> b=<B> t=<h^{tree}> push=<yes|no>`,
    `push` decided by precondition 2's workflow rule with §2's fold
    (content only; the owner's exception is the recipe's, S8). A field
    with no value — no readable pin, `B` not fetched — is written `-`,
    which S4 refuses as not hex; such a run carries R2's refusal form.
  - **R2 Carrier and bytes.** The review is the file `review.txt` in the
    artifact `scope-review-<run_attempt>`, uploaded with
    `if-no-files-found: error` and a retention of 7 days (or the
    repository's maximum, if lower, which S12 then counts); it holds only
    LF and the bytes 0x20–0x7E, and its last line is `end`. The render
    checks both before upload; a review breaking either is replaced by
    the header, one line `refused <reason>` and `end`, and the verdict is
    `4`. The step's reasons are `base` (`B` or `h` not fetched, or a
    `GITHUB_REF` that names no branch), `versions`
    (`node` or git too old), `pin` (the base's, or the head's where it
    holds one: unreadable, its `W` not served, another digest, or a
    `pin.mjs` not its `W`'s),
    `definition` (R6), `audit` (the closure gave no answer, R4) and
    `bytes` (this item). Where the closure itself has no review, such a
    line is its whole body: `arguments` and `keys` (§3) and `behind` (`B`
    is no ancestor of `h`) with exit 2, `size` (R5) with exit 4. It says
    more on stderr, for the log. The log is never what
    the recipe reads; it carries the verdict and a filtered copy.
  - **R3 One escaper, enforced by the step.** Every process of the render
    step — `pin.mjs`, git, `scope-audit.mjs` — runs with stdout and
    stderr redirected to files; nothing a child, an exception, an
    unhandled rejection or a reader's error prints reaches the log or
    the review except through §4's diff-line escaping (the review) or
    `LC_ALL=C tr -c '\n[ -~]' '[?*]'` (the log). The closure's lint
    refuses a spawn without explicit piped stdio.
    `::stop-commands::<random>` comes first and is never resumed.
  - **R4 Fail-closed verdict.** The verdict file is written last, after
    `review.txt` is closed, as exactly two bytes: one of the audit's
    codes `0`, `2`, `4` and LF. The verdict step exits 0 only when the
    file is exactly `0` LF, and 1 for anything else — never with the
    file's value, since a shell keeps eight bits of an exit status
    (`exit 256` is 0). The step appends `end` after the closure exits.
    A failure of `pin.mjs` or the closure — a `W` not served, an old
    `node` or git, an exit code other than 0, 2 or 4, a kill — gives R2's
    refusal form with its reason and verdict `4`; the closure's own `2`
    and `4` pass through with its body. At any other exit the closure has
    written nothing on stdout. The render step fails only when it cannot
    write the review.
  - **R5 Size.** A body whose lines after the first pass 64 MiB is
    `refused size` alone ("split the pull request, or shorten the ADRs
    over its paths"), not a summary; below
    it, the per-path rules of the owner-safe form apply.
  - **R6 Own definition.** The render refuses (R2's refusal form, verdict
    `4`) when `merge-base --is-ancestor <github.workflow_sha> <B>` fails,
    or when
    the blob `<github.workflow_sha>:.github/workflows/scope-audit.yml`
    differs from `B`'s; everything else under `.github/waypost/` is read
    from `B` itself. Every version of the workflow carries this check,
    so a re-run of an older definition — a re-run keeps the original
    `GITHUB_SHA` — is red on its own.
- **Invariants of the signing recipe (owner).**
  - **S1 Read code only.** The recipe is the owner's own copy, taken from
    a reviewed `W` (`W₀` first) with `git cat-file blob` in a scratch
    bare repository apart from the signing clone, replaced only when a
    pin review shows a change and the owner takes it; the runbook
    compares the installed copy with `<W>:scripts/audit/recipes/` by
    `cmp`.
  - **S2 Run identity.** Through `gh api` under the owner's token: `status`
    `completed`, the repository `origin`'s, `event` `pull_request_target`,
    `path` `.github/workflows/scope-audit.yml`, `head_sha` equal to the
    header's `h`, the run id and `run_attempt` equal to the header's and
    to the ones S3 found; the artifact fetched with `gh run download <id>
    -R github.com/<origin> -n scope-review-<attempt>` into a private temporary directory; the
    run re-read afterwards with `status`, `run_attempt`, `head_sha` and
    `conclusion` unchanged. The signing line's `h` and `b` equal the
    header's; a head already on the default never reaches here (S3).
    The header's `wf` holds the same `scope-audit.yml` blob as
    the fresh default tip (R6, re-checked); the header's `W` equals the
    `commit` line of the fresh tip's `.github/waypost/pin`, and the tree
    `b:.github/waypost` equals the fresh tip's — otherwise a refusal,
    "render again": each of these means the base has moved, so the head
    is brought up to date first — for an agent's pull request by "update
    branch", for the owner's own content, which is never updated, by a
    rebuild through S9 — and closing and reopening the pull request
    renders again only on an unchanged base, past the artifact's
    retention (S12). So a review from a renderer the
    owner has since replaced is never signed. An installed recipe
    differing from `<W>:scripts/audit/recipes/` in the scratch repository
    of S1 is a warning, and so is a `W` not there ("the recipe for this
    pin was not taken").
  - **S3 Finding the run without the agent's fields.** The owner gives a
    pull request number; the recipe reads its head sha `h` and, as a
    number, `1` or `0` for merged (`.merged`) into the default branch of
    the base repository whose id the release record holds — the base
    compared inside `--jq` as `.base.ref == .base.repo.default_branch`
    and `.base.repo.id` printed as a number, never a name taken out of
    the answer. After the clone's own checks (the local state, S8:
    retirement, version and lock; S6: configuration, rulesets and the
    repository's id), so a retired
    or broken clone refuses as every form does, and after the fresh tip
    and `<h>` are read and fetched as S7 says, but before any run is
    read or any artifact fetched, `h` is said in fixed words to be on
    the default already, the run ending with success and nothing shown
    or signed, when it is an ancestor of the fresh tip
    (`merge-base --is-ancestor`, its exit 1 a no and any other but 0 a
    refusal), when that pull request is merged so, or when any line of
    `gh api --paginate 'repos/<origin>/commits/<h>/pulls?per_page=100'`
    is a pull request merged so (`.merged_at != null`, the list having
    no `.merged`) from a `waypost-approval/` branch of the base
    repository (`.head.repo.id // 0`, so a deleted fork's `null` is no
    match and no refusal), which only the owner writes (S6), whose head
    reaches `h` by first parents within 64 steps, each read through `gh
    api repos/<origin>/git/commits/<sha>` printing hex only, and each a
    commit with exactly one parent and its parent's tree — a signature,
    adding nothing — or a commit with exactly two parents whose second
    is on the default, `cat-file -e` and `merge-base --is-ancestor
    <second> <fresh tip>` both answering yes in the signing clone, which
    holds the default's history (S7), no `compare` asked — an owner's
    "update branch", or a conflict the owner resolved on GitHub, whose
    tree is the owner's own content on a branch only the owner writes;
    the endpoint lists only pull requests whose commits hold `h`, so a
    squash carries `h`'s change and the owner's own merges alone,
    whether one fence or approval, a fence, a run and an approval (§3),
    or a re-signature after "update branch" lay over it, a pin upgrade
    included; so a head merged after its signature was pushed is never
    sent to render again, nor refused for an artifact past its
    retention (S12), and a branch with any other commit, an octopus or a
    one-parent commit changing the tree included, never ends a run
    early. Over owner content the early end comes before the hold's
    check, since it shows and signs nothing. Then the runs of
    `scope-audit.yml` with event `pull_request_target` and that
    `head_sha`; every read with `--jq`, printing hex and numbers only,
    the merged state, the base and every name compared inside it; it
    takes the highest run id and that run's latest attempt; no run is a
    refusal.
  - **S4 Values.** Under `LC_ALL=C`, every id taken from the review is
    matched as lower-case hex of the exact length with an explicit set
    (`[0123456789abcdef]`), `run` and `attempt` as decimal with no
    leading zero and at most 18 digits (`[0123456789]`), a size the same
    or `0`, a mode as six digits (`[01234567]`), a SHA-256 as 64
    lower-case hex digits; fixed words are
    compared literally, never as patterns.
  - **S5 Shell discipline.** `/bin/sh` with `set -eu`, `PATH` set first
    to a fixed list of absolute directories, `LC_ALL=C`,
    `GIT_NO_REPLACE_OBJECTS=1` and `GIT_CONFIG_NOSYSTEM=1` exported
    only after every `GIT_*` variable is unset — inherited ones
    included, found through `export -p` in sh, and on Windows matched
    without regard to case, as Windows reads an environment name (the
    only string comparisons that ignore case, by `OrdinalIgnoreCase`;
    S9's fold lowers ASCII letters byte by byte), and on Windows every
    variable whose name holds a character outside ASCII unset with
    them, so no case folding of Windows' own keeps one alive; in sh a
    name beginning `GIT_`, `GH_` or `GITHUB_` that is no valid
    identifier (`GIT_X-Y`, which bash 3.2 as macOS's `/bin/sh` passes
    on to its children and `unset` cannot remove; dash drops it, and a
    later bash passes it on unseen, which git never reads) is checked before any
    `unset` and refused, naming it through `cat -v`, the owner starting
    the recipe again under `env -u <name>`; the environment listed again once, before any of the
    recipe's own is exported, any `GIT_*`, `GH_*` or `GITHUB_*` but
    `GH_CONFIG_DIR`, or on Windows a name outside ASCII, left a refusal
    — and with them the recipe's own
    set (`GIT_CONFIG_GLOBAL`, S6; `GIT_INDEX_FILE` and
    `GIT_ATTR_NOSYSTEM`, S9;
    `GIT_NO_LAZY_FETCH` and `GIT_CEILING_DIRECTORIES` on the git calls
    that name them); `GIT_CONFIG_PARAMETERS`, `GIT_CONFIG_COUNT` and its
    pairs, `GIT_NAMESPACE`, `GIT_DEFAULT_REF_FORMAT` and
    `GIT_TEMPLATE_DIR` would otherwise change unseen the configuration
    S6 compares, the refs a fetch sees or a new clone's format and
    hooks; the recipe is for github.com alone (GitHub Enterprise Server
    and `*.ghe.com` are outside it): every `gh api` call — the examples
    below leave the flag out — names its path literally,
    `repos/<origin>/…` and never `{owner}` or `{repo}`, with `--hostname
    github.com`, and `gh run download` and `gh pr create` name `-R
    github.com/<origin>` (`gh api` has no `-R`), so neither `GH_HOST`,
    `GH_REPO` nor the one host gh's own configuration may hold sends a
    request elsewhere; every `GH_*` and `GITHUB_*` variable but
    `GH_CONFIG_DIR` is unset with the `GIT_*` ones, and so are
    `CLICOLOR_FORCE`, which would colour `gh api -i`'s header names,
    and `DEBUG` and `GODEBUG`, which gh reads when `GH_DEBUG` is gone
    or Go's runtime reads and which write to stderr — `GH_TOKEN` and
    `GITHUB_TOKEN` among them, which would override the owner's login —
    so the token is the one `gh auth login` stored for github.com, in
    the system keyring or the configuration directory gh picks
    (`GH_CONFIG_DIR`, `XDG_CONFIG_HOME`, `%AppData%` on Windows,
    `~/.config/gh`), and a gh signed in through `GH_TOKEN` alone fails,
    a refusal naming `gh auth login`; `update-ref --stdin` always
    fed without `-z`, a missing old value being the field left out and
    a ref that must not exist written by `create`, which both formats
    refuse on an existing ref, a shared vector of both recipes;
    every expansion quoted, no `eval`; no check inside a pipeline — each
    step writes a file, checked after; only `git`, `gh`, `ssh-keygen`,
    `less`, `cat`, `tr`, `cmp`, `mktemp`, `rm` and `shasum` or
    `sha256sum`. On Windows, PowerShell 7.4 or later (its pipes carry
    bytes), the recipe's first line `#Requires -Version 7.4`, since 7.3
    silently ignores `$PSNativeCommandUseErrorActionPreference`, so a
    failing git stops nothing, and 7.2 `$PSNativeCommandArgumentPassing`
    too, so an empty argument is dropped; its entry point refusing to
    run where `$IsWindows` is false, in fixed words naming the sh
    recipe, so its checks of Windows' file types never meet a Unix
    device; its checks written as functions the entry point calls, each
    needing nothing of the script's scope and refusing by `throw`, the
    exit code set by the entry point alone, the test setting the same
    error preferences the entry point sets, so CI's `pwsh` on
    `ubuntu-latest` loads them from the parser's AST without running
    the entry point and runs every shared vector that opens no file —
    comparisons, sets, key lines, version lines; never paths, which
    `IsPathFullyQualified` reads the Unix way there — while
    the vectors that open a file, read the console or meet a junction
    run on the Windows VM, marked on Windows; `updated_at` taken as text
    through `--jq`, since `ConvertFrom-Json` makes it a date — run
    as `pwsh -NoProfile -NonInteractive`, `pwsh` named by its absolute
    path from a directory outside every checkout, since cmd.exe looks
    for `pwsh` in the current directory first and Windows looks there
    for a library a program loads, with `$ErrorActionPreference =
    'Stop'`, `$PSNativeCommandUseErrorActionPreference = $true` and
    `$PSNativeCommandArgumentPassing = 'Standard'`; every comparison of
    strings ordinal — `Equals`, `[string]::Compare`, `StartsWith`,
    `EndsWith`, `IndexOf`, `LastIndexOf` and `Contains` given
    `[StringComparison]::Ordinal`, never `CompareTo`, sets, maps and sorts
    built with `[StringComparer]::Ordinal`, a sort used only on ASCII
    (refs, C-quoted forms), since it orders UTF-16 units — and never a
    PowerShell operator on strings, `-c` forms included (they compare by
    culture, which takes an NFD name for its NFC twin and passes over
    U+00AD), nor `switch`, `-match`, `-replace`, `-split`, a hash table
    literal, `[ordered]` or `ValidateSet` (whose keys ignore case),
    `Sort-Object`, `Group-Object`, `Select-Object -Unique` or
    `Compare-Object`. A test parses the recipe with PowerShell's own
    parser, requires that first line, and allows only what its list names: a command by its full
    name, never an alias (`?`, `where`, `sort`, `diff`); a comparison
    operator only between numeric literals or `[int]` and `[long]`
    casts, so `$i -lt [int]$n` fails and `[int]$i -lt [int]$n` passes;
    a .NET member from the list, a comparing one only with `Ordinal`
    but for the one `OrdinalIgnoreCase` of environment names; and
    `ToLowerInvariant` only on a digest — run in CI, where a missing
    `pwsh` fails it, and skipped with a notice on a developer's machine
    without it; shared vectors, where the two kinds of comparison part: `é` in NFC
    against NFD, `a` U+00AD `b` against `ab`, and an agent's branch
    `refs/heads/way` U+00AD `post-approval/x` passed over by S7.
    Never the sh recipe under Git Bash, which no junction check covers
    (S9) and which refuses to run when `git --exec-path` begins with a
    drive letter or `//`. The owner's `[y/N]` is read from the console
    itself — `IFS= read -r` from `/dev/tty` in sh, so no blank is
    trimmed; in PowerShell a refusal when
    `[Console]::IsInputRedirected`, otherwise `[Console]::In.ReadLine()`,
    never `Read-Host`, which
    `-NonInteractive` makes an error — and only an exact `y` is a yes; `tr` is a byte
    replacement of everything outside LF and 0x20–0x7E, `cmp` a byte
    comparison of two files, the digest `Get-FileHash -Algorithm
    SHA256` lowered with `ToLowerInvariant()`, the pager `Out-Host
    -Paging`, which folds as `less` does, a column short of the window's
    width, and marks neither the lines nor the end, so the recipe cuts
    each line itself, begins every piece with the number of its line, the
    two together at least one column narrower than that, and says the end
    in its own words (S8). Whether a path is one the recipe cannot pass (S8) the sh
    recipe decides from git's C-quoted form (`-c core.quotePath=true`,
    no `-z`, the outer quotes dropped): a `\\`, a letter escape, an
    octal escape below `\040` or equal to `\177`, a `:` in the first
    segment (git escapes neither `:` nor `/`), or a segment between `/` that is
    empty, `.` or `..` makes it one; `\"` stands for `"`, which passes;
    the other octal escapes, each read as `$((0ooo))`, run through the
    UTF-8 automaton of the Unicode standard (Table 3-7: overlong forms,
    surrogates and code points above U+10FFFF invalid). PowerShell
    applies the same tests to the raw bytes, decoding them with a
    throwing `UTF8Encoding($false, $true)`. Both pass the shared vectors
    of the rule's `isUtf8` — invalid `C0 AF`, `C1 BF`, `80`, `E2 82`,
    `E0 9F BF`, `ED A0 80`, `F0 8F BF BF`, `F4 90 80 80` and
    `F5 80 80 80`; valid `C2 80`, `C3 A9`, `E0 A0 80`, `ED 9F BF`,
    `F0 9F 98 80` and `F4 8F BF BF` — and of the set: `1:x`, `é:x/y`,
    `C:x`, `a\b`, `a//b`, `./a`, `a/../b`, `a/..`, `.` and `..`, with
    `x/a:b` and `a"b` passing; and the blob name of one fixed fingerprint
    and LF (S8), the same from both. PowerShell gives a native command
    its stdin as the exact bytes of a file, never as a pipeline of
    strings, which ends each line with CR LF: through
    `System.Diagnostics.Process`, its `ArgumentList` filled one argument
    at a time, the bytes written to `StandardInput.BaseStream` and the
    stream then closed, while its stdout and stderr are copied as bytes
    to files by `BaseStream.CopyToAsync`, never read as lines, so a full
    pipe never stalls both sides; both copies are awaited before
    `WaitForExit()`, and its `ExitCode` checked, since the error
    preference does not reach a process started that way. Its
    `FileName` is always an absolute path, never a bare name, since
    .NET hands a bare name to `CreateProcess`, which looks in the
    directory of `pwsh.exe` and then the current directory before
    `PATH`, so a `git.exe` an agent left outside the zones would run
    with the owner's agent and token: `git` and `gh` resolved once at
    the start by `(Get-Command -CommandType Application -Name <p>
    -TotalCount 1).Source` under the fixed `PATH` — the owner's Git,
    GitHub CLI and `%SystemRoot%\System32` directories, none one the
    agent writes — required to end, ordinally, in `.exe`, so a `.com`,
    `.cmd` or `.bat` earlier in `PATHEXT` is refused, and none found a
    refusal in fixed words, never PowerShell's message; `ssh-keygen`
    always `<k>`, the absolute `gpg.ssh.program` setup proved (S6), so
    the proof, the scans and git's own signing run one program, every
    `commit-tree -S` naming it by `-c` (S6); the
    same paths through `&` (`& $git`), the parser test refusing a bare
    name after `&` and `Get-Command` other than so. The entry point,
    before starting anything, sets `[Environment]::CurrentDirectory`
    and `Set-Location -LiteralPath` to its private directory, made by
    `[System.IO.Directory]::CreateTempSubdirectory()`, a member of the
    list,
    and every `Process` gets that `WorkingDirectory`, so no child loads
    a library or reads a repository from where the owner stood, S9's
    `hash-object` included, which reaches the owner's directory by `git
    -C <its absolute path>` (S9); the sh
    recipe `cd`s there too, and in both every path the owner gives (a
    `--from` clone, S9's directory) is made absolute before the change
    of directory, so none resolves into a temporary directory any
    process of the user may write; in PowerShell every other `mktemp
    -d` is `CreateTempSubdirectory()` and every `mktemp` a file made in
    the run's directory by `[System.IO.File]::Open(<path>, 'CreateNew')`
    under a name from `[System.IO.Path]::GetRandomFileName()`, a taken
    name — `HResult -band 0xFFFF` 80 alone — tried again up to 16 times
    and any other failure a refusal, the stream written and disposed in a `finally`
    before any child opens the file, all members of the list. Every call whose non-zero exit the recipe
    reads or names in its own words goes through `Process`, with or
    without stdin, since under `$PSNativeCommandUseErrorActionPreference`
    a call through `&` throws on it: `merge-base --is-ancestor`,
    `cat-file -e` and `verify-commit`, `ExitCode` 0 a yes, 1 a no and
    any other a refusal in fixed words, git's message after them as
    `--retire`'s check quotes it; `gh api
    repos/<origin>/branches/<default>/protection`, whose expected 404
    exits 1 with the body on stdout and `--jq` not applied, read in both
    recipes by `cmp` of its stderr, written to a file, with the fixed
    line `gh: Branch not protected (HTTP 404)` and LF, the live runbook
    recording gh's exact form, so no JSON is parsed and a changed
    `documentation_url` changes nothing, and a stderr that differs
    shown through `tr` with the refusal; `gh pr create`,
    any failure read again (S8); `ssh-keygen -Y sign` in the probe; and
    `ssh-keygen -Y check-novalidate`, 0 its line read, a 255 read once
    more and a second 255 passed over —
    OpenSSH's answer to a bad signature, which an agent can push — and
    any other a refusal, the tool being broken; a 255 from its own
    failure to read a valid owner signature leaves that key unrotated,
    a residual the runbook's scan on a fixed chain bounds.
  - **S6 Configuration.** Every git call runs with
    `GIT_CONFIG_NOSYSTEM=1` and `GIT_CONFIG_GLOBAL` pointing at the
    recipe's own config file, written by the owner at setup: identity,
    `user.signingKey`, `gpg.format=ssh`, `gpg.ssh.program`,
    `credential.helper`, `core.sshCommand` and `ssh.variant` where the
    owner's ssh needs them (since S5 unsets `GIT_SSH` and
    `GIT_SSH_COMMAND`), and the owner's proxy, CA and `insteadOf` lines.
    The bare clone's own config is compared with the key-and-value
    snapshot taken at setup (which holds what the platform writes, such
    as `core.ignorecase` and `core.precomposeunicode` on macOS, and the
    `gc.auto=0` and `maintenance.auto=false` setup writes, so no git
    process of the clone's own holds a lock in the background); any
    difference is a refusal, and so is an `extensions.refStorage` other
    than `files`, since S6's and S8's transactions are reasoned on the
    files backend. The same setup reads through `gh api` the
    hold ruleset's id with its bypass actor and mode, the id of the
    ruleset that requires the audit (precondition 3) and the ids of the
    `waypost-approval/**` and tag rulesets and the repository's numeric
    id (`gh api repos/<origin> --jq .id`), with setup's key (kept as a
    field of its own — `user.signingKey` read as `git config
    --type=path` prints it, so `~` is expanded as git expands it — a
    raw value beginning `:(`, which that strips and signing does not,
    refused — and a path not absolute refused, since git resolves a
    relative one from the directory it runs in (in PowerShell by
    `[System.IO.Path]::IsPathFullyQualified`, a member of the list, and
    beyond it a drive letter or a `\\server\share` prefix alone, so
    `C:\…`, `C:/…` and `\\server\share\…` pass and `/…`, `\…`, `C:x`,
    `/c/…`, `\\?\…`, `\\.\…` and `//server/…` are refused, naming the
    form `C:/…`, or `\\server\share\…` for `//server/…`); `gpg.ssh.program`
    read raw (`git config --global --get`, never `--type=path`, since
    git before 2.51 runs it unexpanded) and held to the same rule — set
    and absolute as written, a value beginning `~` or `%(` refused
    naming the expanded path to write instead and one beginning `:(` in
    fixed words, drop `:(optional)` and write the absolute path — since it is `<k>`, the
    one `ssh-keygen` every form starts and git signs with, and a bare
    name would bring back the search of the current directory; both
    keys read from the recipe's own file alone (`--global`, which
    `GIT_CONFIG_GLOBAL` names), a key beginning `include.` or
    `includeif.` in that file, as `git config --global --list --null`
    prints it, a refusal naming it, since `--global` reads no include
    and git's own signing would; then the key
    read as `ssh-keygen` reads it, from the file's bytes undecoded —
    split at LF, a last line without one read too, and every key file
    it opens, the one named and the `.pub` beside a private key, first
    required to be a regular file — `[ -f ]` in sh, which follows a
    symbolic link as git and `ssh-keygen` do; in PowerShell, which runs
    only on Windows (S5), `Test-Path -LiteralPath <file> -PathType
    Leaf`, then the file opened once by `[System.IO.FileStream]::new(
    <file>, 'Open', 'Read', 'Read')` and its `CanSeek` required, false
    for a console, a character device or a pipe — `CON`, `NUL`,
    `CONIN$` or `COM1` under any directory, whatever names the Windows
    build reserves, with no list of names compared — any exception of
    the open or of `Read` — a broken link, a link to a directory, a busy
    port, an offline placeholder — the same refusal and never .NET's
    message, the stream's variable `$null` before the `try` and
    disposed in the `finally` only when set, as `if ($fs) {
    $fs.Dispose() }`, a form the parser test allows; at most 65 536 bytes read
    from that one stream and one more refused, since a volume's handle
    seeks too and only there can a key path reach one (sh's `[ -f ]`
    admits a regular file alone, and its tools bound no read, a huge
    regular file being the owner's own path);
    the constructor, `CanSeek`, `Read` and `Dispose` members of the
    list (S5) — so
    `/dev/zero`, a FIFO, a device or a directory is refused in fixed words saying it is not a
    regular file, then checked for a NUL before any line of it
    is read and for a mark on its first line: one holding a NUL byte
    anywhere, UTF-16 with a mark or without included, or beginning with
    a byte-order mark (`EF BB BF`, `FF FE`, `FE FF`), refused in fixed
    words naming the encoding, since `ssh-keygen` reads such a file
    differently by platform — POSIX passing over the line,
    Win32-OpenSSH dropping a UTF-8 mark — and sh's `read` cuts a line
    at a NUL in bash and drops the NUL in dash, so both recipes refuse
    it alike (in sh `tr -dc '\000' < <file> > <nuls>` first, a refusal
    when `<nuls>` is not empty, so only NUL bytes are ever written,
    never a key's, and only then `read`, a first line beginning with a
    mark's bytes refused; in PowerShell the same on the bytes read
    from that stream, never `Get-Content` nor a second open):
    the named file itself when its first line
    neither empty nor beginning with `#`, its line ending (LF or CR LF)
    dropped, is `<type> <base64>[ <comment>]`, fields parted by one
    space, with a type of the closed list the shared vectors hold,
    else, when the file's first line, its ending dropped, is exactly
    `-----BEGIN OPENSSH
    PRIVATE KEY-----` or a PEM header of the closed list (`RSA`, `EC`,
    `DSA`, and plain and `ENCRYPTED` `PRIVATE KEY`), the `.pub` beside
    it read by that first rule alone, a missing one a refusal (`-y` would ask for a
    passphrase), and anything else a refusal; a `key::` or literal `user.signingKey` refused in fixed
    words naming the path form, `ssh-keygen -y -f <key> > <key>.pub`
    run in pwsh 7.4 or later, cmd or sh, never Windows PowerShell 5.1,
    whose `>` writes UTF-16, and a key line saved in a `.pub` to name; the key `<type>
    <base64>`, its fingerprint what `ssh-keygen -E sha256 -lf` gives
    for that line alone. The key read and the signer should not differ
    for any file the recipe takes — for a public key file git signs
    with its key, through the agent or the private key at its path
    without `.pub`, which must match it, and for a private key's path
    with the `.pub` beside it, by the agent or the private key, which
    must match it, failing otherwise — and setup, whenever it reads
    `user.signingKey`, makes sure rather than trusting that reading of
    `ssh-keygen` — the **signing probe**: after a fixed line saying the
    key may ask for a touch, whose prompt the signer's captured output
    hides, or for a PIN or a passphrase, it signs a fixed message once
    through the `gpg.ssh.program` the recipe's config names, `-Y sign
    -n waypost-setup -f <path> <file>` as git calls it, `<file>` in a
    fresh `mktemp -d` directory, since over a standing `<file>.sig`
    with no terminal on its input `ssh-keygen` keeps the old signature
    and exits 0; reads the signature from `<file>.sig`; and verifies it
    with `<k> -Y verify -f <allowed signers> -I waypost-setup -n
    waypost-setup -s <file>.sig`, `<file>` its standard input (in
    PowerShell through S5's byte stdin), the allowed signers one line,
    `waypost-setup` and the key read. A signing that fails and a
    signature that does not verify under the key read through `<k>` —
    another key, or a `<k>` that cannot verify — are two refusals in
    fixed words naming those causes, neither recording anything, so no
    fingerprint from a failed probe is compared later; the namespace
    keeps the signature from verifying as git's. With that key and fingerprint,
    the form the window and the release record keep too,
    so a check of adoption content writes its allowed signers from it —
    and never read back from `user.signingKey` once recorded) — a
    certificate, whose type ends in `-CERT`, is refused, since the
    recipe signs with bare keys only — and records them, the
    repository's id in the first release record (S8) and the rest with
    the configuration snapshot in the **setup record**,
    `refs/waypost-setup`, a blob written by `update-ref` on the value it
    read (none the first time), outside `refs/waypost/` so a move
    neither imports nor compares it and a new clone writes its own. Its
    form, a shared vector of both recipes, is a first line naming its
    form and version as S8 writes the window's, one
    `<field> <value>` line per field in a fixed order, and the snapshot
    last, as `git config --file <git-dir>/config --list --null` prints
    it, read and judged before setup's first write to the clone's
    config, and where a repository already stands, before `git init`
    touches it: first an `extensions.objectformat`, then an
    `extensions.refstorage`, a clone of another format, refused in fixed
    words and never with an `--unset-all`, which would hide every ref
    the clone holds — for another object format, New in a fresh
    directory, since no release record can live there and a fetch
    between formats fails; for reftable, `git -C <it> refs migrate
    --ref-format=files` (git 2.46 or later) and then setup the same way
    again; in Moved, naming
    the new clone, not the source — then any key twice, and
    every key outside a fixed list, a refusal — the ones `git init
    --bare --template= --object-format=sha1 --ref-format=files` writes
    on some platform (`core.repositoryformatversion`, `core.filemode`,
    `core.bare`, `core.ignorecase`, `core.precomposeunicode`,
    `core.symlinks`) and setup's own (`remote.origin.url`, `gc.auto`,
    `maintenance.auto`) — the refusal naming the key through `tr`, as
    Again's diff is shown, `git config --file <git-dir>/config
    --unset-all`, which works where `git -C <clone>` dies on an
    extension that git does not know, and
    that a key git itself wrote means the recipe's list is behind that
    git, and last a `core.repositoryformatversion` other than 0, which
    git writes with an extension or a partial fetch and leaves behind,
    a refusal naming `git config --file <git-dir>/config
    core.repositoryformatversion 0`, safe once no extension is left, in
    New, Moved and Again alike, never a `[y/N]`, any other
    `extensions.` key among them; so are, in words naming the file to
    remove, an existing
    `<git-dir>/config.worktree` or `<git-dir>/commondir`, files git
    reads that the snapshot never does, and a `hooks/` holding any
    entry, since a hook or a configured program run on a write or a
    fetch would hold the owner's agent socket, and whatever the owner
    needs lives in the recipe's own file (S6) instead; and every
    `commit-tree -S` runs with `-c gpg.format=ssh -c
    gpg.ssh.program=<k> -c user.signingKey=<the absolute path this run
    read from the recipe's own file>`, a path, never a key line, so no
    configuration of the clone's own picks the program or the key git
    signs with. Every form
    but setup's three ways and `unlock` reads it and parses it strictly,
    and Again and the move's step that writes setup's key (below) read
    its version before they rewrite it: a version it does not read is
    the refusal S8 names, never setup run again, its words giving both
    ways out, which the recipe cannot tell apart: a version a newer
    recipe wrote needs that recipe, and one no recipe writes is left by
    `git -C <clone> update-ref -d refs/waypost-setup` and setup again,
    setup's key then taken as every way takes it — so two recipes never
    rewrite it in turn; to a form that reads it a missing ref or object
    or a line out of its form is a refusal naming
    setup run again — or `--from`, in a clone a move has begun; setup's
    ways write it, a resumption of `--from` that finds it lost redoing
    the rest of setup first, and whenever a way does not replace setup's
    key it takes it from the adoption window, else from the release
    record's last adoption merge, else, before any adoption, from
    `user.signingKey` — a move writing it again from the state it moved
    in the fourth of its five last transactions, the one deleting the
    move's lock, never from the source's before then. It
    records them only when the actor is `User` with the id `gh api user --jq .id`
    returns and the mode is `pull_request` (precondition 1); before
    adoption it then writes the first release record (S8). A clone has
    three ways in, decided by its own state, never by a key:
    - **New**, no ref under `refs/waypost/`: setup writes the first release record
      only before adoption — the tip without
      `.github/workflows/scope-audit.yml` and the audit's ruleset in the
      form without its check — and refuses otherwise, naming the two
      ways below; neither state is one the agent can set (the ruleset is
      the owner's, the workflow is in the audit's own zone once
      adopted). In the transaction that writes that record it records
      as rotated (S8) the key of every SSH signature that verifies over
      its own commit (`<k> -q -Y check-novalidate -n git -O
      print-pubkey -s <sig>`, `<k>` the absolute path of
      `gpg.ssh.program`, stdin the commit split byte-exactly — the
      signature header out, the rest as signed, no LF added at the
      end), read only on commits that carry one of the recipe's fixed
      subjects with its trailer and `Waypost-Scope-Repository` naming
      this repository's id — owner content, and the approvals and fence
      signatures the recipe makes — among every commit reachable
      from the base repository's `waypost-approval/` branch tips, every
      `refs/pull/<n>/head` of the base repository (a fork's included,
      where the fork form, S10, pushed), and the default tip, fetched as
      commits alone (`--filter=tree:0`, `fetch.fsckObjects=false`;
      `GIT_NO_LAZY_FETCH=1`, git 2.45 or later, is moot before it, since
      only commits are read) into a
      throwaway repository apart from the signing clone and from S1's,
      made by `git init --bare --template= --object-format=sha1`, with
      `--ref-format=files` on git 2.45 and later, as S7's is, deleted
      afterwards; git writes its promisor settings there, which
      is why it is not the signing clone with its configuration
      snapshot. A commit with a recipe subject whose signature
      does not verify over it — one an agent typed, or an owner's
      signature carried over from another commit — is passed over, never
      rotating a key, so reading agents' commits is safe. A verifying
      signature prints one line, its line ending (LF or CR LF) dropped:
      `<token> <base64>` with `<token>` a type of the closed list (§3),
      or one of their certificate types — `ssh-ed25519-cert-v01@openssh.com`,
      `sk-ssh-ed25519-cert-v01@openssh.com`,
      `ecdsa-sha2-nistp256-cert-v01@openssh.com`,
      `ecdsa-sha2-nistp384-cert-v01@openssh.com`,
      `ecdsa-sha2-nistp521-cert-v01@openssh.com`,
      `sk-ecdsa-sha2-nistp256-cert-v01@openssh.com` and
      `ssh-rsa-cert-v01@openssh.com`, the suffix replacing an `sk-`
      type's `@openssh.com` — is a key to
      rotate, recorded by its fingerprint (S8) — a certificate's being
      its subject key's, since the public key an SSH signature carries
      is not itself signed: an agent may rewrap an owner's signature in
      a certificate of its own CA, or a certificate's signature as the
      bare key, which then verifies under that key's line; any other
      `<token>` — `ssh-dss`, a newer certificate type such as
      `ssh-mldsa44-ed25519-cert-v01@openssh.com` — is passed over, since
      no key line of the closed form verifies it and a rewrapped owner
      signature keeps the type of the owner's key, so one an agent
      pushes to a fork's pull request blocks nothing; anything else — no line, two, a line not
      of that shape — is a refusal, the tool being broken. Before reading, setup proves `<k>`
      on fixed vectors that S1's copy of the recipe carries — one
      signature over a fixed message for each type of the closed list
      and one under a certificate of each, the `sk-` ones made once, by
      a security key or in software that forms the same bytes: the same command
      must print exactly each vector's key or certificate line, and over a different message
      nothing, with exit 255 exactly, the code the scan passes over, so
      a `<k>` answering a bad signature otherwise is refused here rather
      than letting one fork commit block setup, and a build that cannot verify a
      type (one without OpenSSL: RSA and ECDSA) and an `ssh-keygen`
      before OpenSSH 8.7, which ignores `-O print-pubkey` — some Windows
      releases ship one; the runbook records the VM's — are refused
      rather than rotating no key; on Windows `gpg.ssh.program` names the
      `ssh-keygen` the owner chose, and the proof, not its version,
      decides. A 255 on a commit with a recipe subject is tried once
      more before it is passed over, since a scanner holding the fresh
      `.sig` answers so too, the runbook recording on the VM whether one
      does. The reading costs one or two `ssh-keygen` per commit with a
      recipe subject and a signature, a number the agent can raise — a
      slower setup, never a pass. A recipe commit signed in another
      repository names that repository's id, can never bind here (§3),
      and is passed over, so copying one in rotates nothing. Those are
      keys an old clone used, whose
      rotations a new clone cannot know, so a new clone signs with a key
      that signed nothing there, and no old chain revives under a later
      adoption; a spare key that signed nothing survives. The
      record's time is `none`, ordered before any time, so `hold scan` and `hold release` read every
      such pull request until the first release.
    - **Moved**, `setup --from <path of the old bare clone>`, retiring
      the source **first**: the source's state never leaves it before
      the new clone holds a checked copy, and from the moment its
      `retired` stands no form runs there, so two clones are never live
      at once but through a copy (below). It first takes the
      new clone's own lock, `refs/waypost-move/lock`, by the same
      compare-and-swap as `refs/waypost/lock` (S8), so two moves into
      one clone never run at once; while `refs/waypost-move/` exists
      every form there but `--from`, `unlock` and the read-only `hold
      scan` refuses. **A new move** needs a clone with no ref under
      `refs/waypost/` and a source that is another clone (their git directories differ)
      holding a release record, no `refs/waypost/retired` and no
      `refs/waypost-move/`, and every check that may refuse runs before
      the source is retired: it deletes any `refs/waypost-move/checked`,
      `refs/waypost-import/` and nonce an earlier attempt left, in that
      order; reading the source only, it refuses a `user.signingKey`
      whose fingerprint the source's rotated keys hold and compares the
      live repository id with the one the source's release record
      holds, a difference a broken state (§3); and it does the rest of
      setup — the configuration snapshot, the origin, the rulesets' ids
      — refusing no state but by the snapshot's refusals (S6). Then it writes a fresh nonce — the public key
      line of a throwaway key `ssh-keygen -t ed25519` generates, its
      private half deleted, then the source's git directory and the new
      clone's, each as `git -C <directory> rev-parse --absolute-git-dir`
      prints it — the form every comparison of clones' paths uses, since
      `--git-dir` keeps the case as typed — one line each, a directory whose name holds an LF refused, written by `hash-object -w` in both
      clones, since a ref must name an object where it lives — to
      `refs/waypost-move/nonce`, and takes the source's lock with it
      (`update-ref refs/waypost/lock <nonce> ""` there). **The import**
      fetches the source's `refs/waypost/*` but `lock`, `retired` and
      `moved-from`, with their objects, into `refs/waypost-import/`; the
      import renamed must equal, name for name and id for id, what
      `for-each-ref refs/waypost/` lists in the source itself under the
      same three exclusions, and hold a release record — a difference,
      such as a source's `transfer.hideRefs` hiding its rotated keys from
      the fetch, is a refusal listing the refs — and a `user.signingKey`
      whose fingerprint the import's rotated keys hold is refused again;
      every window and release record the import holds is parsed there,
      before any retirement — a version this recipe does not list
      refused, one out of its form a broken state (§3).
      **The retirement** is one transaction in the source: `create
      refs/waypost/retired <nonce>`, so it never writes over one, and the
      lock deleted by compare-and-swap on the nonce, which git checks
      before it applies anything, so a run that took the lock after an
      `unlock` there makes it fail and apply nothing; every run that
      writes there takes that lock first, so a retirement that applies
      retires exactly the state the import holds. The source's window, release
      record, keep refs and rotated keys stay where they are, and every
      form there refuses on `retired`, naming the clone the state went
      to from what `retired` holds — a move's nonce or `--retire`'s
      record; the files backend applies a
      transaction ref by ref, its updates before its deletions, so a
      kill inside it can leave `retired` beside the lock — inert, a
      remainder no form reads. Then the new clone writes
      `refs/waypost-move/checked`, a blob naming the nonce, by `create`;
      a `checked` counts only while it names the standing nonce, and it
      is written only once the source is retired for that nonce and the
      import checked. **The last steps**, in the new clone, are five
      transactions, each safe to repeat, in this order: unless
      `refs/waypost/moved-from` exists, set every `refs/waypost/<x>` to
      the import's `<x>`; unless it exists, write `moved-from` — one
      `<ref> <id>` line per imported ref, in byte order — alone in its
      transaction, so it stands only once every ref it names does; then,
      after every `refs/waypost/<x>` but `moved-from` is compared with
      `moved-from`'s lines, names and ids exactly, and with each import
      ref still standing — one a killed run already deleted being no
      difference — a difference refused naming the ref, delete the
      import and `checked`; then, in one transaction, setup's key from
      the moved state written to `refs/waypost-setup` by compare-and-swap
      on the value read — read as every form reads it, a version this
      recipe does not list refused, a lost one or one out of its form
      redone by the rest of setup first — unless it already holds it, and
      `refs/waypost-move/lock` deleted; and last the nonce alone. **Resumption** is `--from` run again after `unlock`
      (which drops `refs/waypost-move/lock` too) while a nonce stands, in
      the clone whose git directory the nonce records — elsewhere, a copy
      or the clone moved or renamed, it is refused, naming the recorded
      path, to which the clone goes back — and it goes first by what the new
      clone holds: a `checked` that counts, or `moved-from`, finishes the
      last steps without reading the source, whatever path `--from`
      names. Otherwise, for a `--from` naming the recorded source, it
      reads that source and takes the first of these that matches, in
      this order, by the state it finds, never by a guess at its cause:
      any read of it failing, `retired`'s object included — a refusal
      naming it through `cat -v`, quoting
      git's error and saying that, if it was retired, this clone holds
      the only copy, to be kept; `retired` naming the nonce — the import
      fetched and compared again, git's lock files there left as the
      inert remainder, then `checked` and the last steps; `retired`
      naming another — a refusal naming it; no `retired` and a git lock
      file on `refs/waypost/retired`, `refs/waypost/lock` or
      `packed-refs` (`packed-refs.lock` or `packed-refs.new`) — a refusal naming the source's path and `unlock` in
      it, since the recipe cannot tell whose it is; its lock holding the
      nonce — the import fetched and compared again, then the
      retirement; its lock holding another value — a refusal naming
      `unlock` there, before any question; neither — the move starts
      over as a new move: at once when no import stands, the run killed
      before the source's lock was taken; otherwise only on the owner's
      `[y/N]` to a fixed sentence naming the three ways there — the
      source's lock dropped and the clone used since, a retirement killed
      and unlocked, a copy put in its place — and saying that `y` drops
      this clone's import, which, if a copy replaced a source that may
      have been retired, may be the only copy, so the answer is then N.
      A `--from` naming another source while a nonce stands, no
      `checked` counts and no `moved-from` stands starts over from it,
      leaving a lock the first still holds to `unlock` there, unless the
      recorded source is retired for this nonce or cannot be read: then
      this clone holds that source's only import, and the run is
      refused, naming the recorded source. Every start over refuses
      first a source lacking a rotated key the standing import holds,
      one whose release record's generation (S8) is lower than the
      import's, one whose generation equals it with other bytes — a copy
      that went its own way — and one whose record is the import's own
      but which lacks a window the import holds, or whose window's kind,
      `B` or setup's key differ from the import's, or whose merges and
      roots do not begin with the import's, naming them: rotations only grow, and a window leaves only
      with the next generation, by `hold release` or `hold abandon`, so
      such a source is an older copy. The owner abandons a move only by `unlock` in the
      source first, and deletes the new clone only once that `unlock`
      says so, `retired` read first, so a retirement killed inside its
      commit, `retired` beside the lock, is a retired source: in a
      retired one it refuses, naming the clone the state went to; in one
      without `retired` whose lock holds a move's nonce it drops the lock
      and says in fixed words that the move to the clone the nonce names
      is abandoned and that clone may be deleted; in one with neither
      lock nor `retired`, that it is live, no move holds it, and `--from`
      in the new clone starts that move over.
      In a clone holding `refs/waypost-move/nonce` `unlock` says in fixed
      words that this is a move's new clone, not its source, and, while
      an import or `moved-from` stands there, that it may hold the only
      copy. After the retirement the source, its state left in
      place and read by no form, and the new clone lost too, is a clone
      lost (§3), so every refusal of `--from` after this move's
      retirement says in fixed words that the source is retired and this
      clone holds the move's only copy, to be kept and finished by
      `--from` run again. A source lost
      between its retirement and `checked` leaves only the import,
      compared but not known to be the state retired, kept in the new
      clone: a clone lost (§3) as well — before a released adoption
      replaced by a new clone, after one the recovery ADR's: the price
      of retiring first, the same as losing the source a moment before
      the move. On
      every resumption the fingerprint check of `user.signingKey`
      against the rotated keys, imported or moved, runs again. The
      recipe cannot tell a copy from the clone it was taken from: moving
      from a copy retires the copy and leaves the original live, and a
      second move from the original makes two live clones no form can
      see, as does a copy of the new clone taken mid-move to the same
      path on another device and finished there, so the owner moves from
      the live clone; the one remedy is
      `setup --retire <path of the moved clone>` in the original, which,
      under its own lock, refuses the named clone when it is this one —
      told not by its path, which a mount, a junction or a UNC alias can
      hide, but by a probe: a fresh blob, the public key line of a
      throwaway key, written here by `hash-object -w` and left for git
      to prune, sought there before anything else by `cat-file -e` under
      `GIT_NO_LAZY_FETCH=1`, found only in this clone or one sharing its
      objects through alternates, which the refusal names alike, any
      exit code but 0 and 1 a refusal quoting git — and
      when it has no `moved-from`, holds `refs/waypost-move/`, or is
      retired itself, as the middle clone of a move in two steps is,
      naming the clone its `retired` names; otherwise it retires this
      clone by the same one transaction — its
      `retired` naming `--retire`, the moved clone's git directory and
      its `moved-from` blob, its lock deleted on its own value, its state left in place —
      only while its `refs/waypost/*` but `lock`, `retired` and
      `moved-from` equal, byte for byte, the moved clone's `moved-from`.
      An original that moved on since the copy is refused, naming the
      refs that differ: while the moved clone's own state still equals
      its `moved-from` — it has signed nothing — the owner deletes it
      and moves from the original; once both moved on, two clones signed
      apart — a broken state, the recovery ADR's. Two `--retire` run at
      once in two copies, each under its own lock only, can retire both:
      the copy residual too.
    - **Again**, in a clone with a release record, under
      `refs/waypost/lock` as every form that writes there: it redoes the
      rest of setup, the configuration not compared with the snapshot
      but shown against it through `tr` and taken on the owner's `[y/N]`,
      so a change made on purpose, a setup record lost and a run killed
      between its config and its record are all taken back; with no
      window open it may replace `user.signingKey` — and, while the
      release record holds no adoption merge, setup's key — and with one
      open it rewrites the configuration and the setup record alone,
      keeping setup's key, taken as above; it refuses a rotated
      `user.signingKey` and, in an adoption window before its merge, says
      in fixed words whether it is the window's setup's key — the content form, not setup, refusing any
      other there, since the tip's `allowed_signers` is then the agent's;
      it keeps every ref under `refs/waypost/`; the way a key change after `hold abandon`
      (S8), S9 or the audit removed whole goes on. It never rewrites the
      repository's id the release record holds: a difference is a broken
      state (§3).
    Every way refuses as `user.signingKey` a rotated key (S8), by its
    fingerprint, and a certificate. A clone
    lost without a copy of its bare repository is the recovery ADR's,
    except while the audit's ruleset still lacks its check, which only
    the owner changes and which is the observable sign that nothing is
    protected yet: there an adoption merged with a red first run is
    undone outside the recipe by the owner's pull request removing
    `.github/workflows/scope-audit.yml`, `pin`, `pin.mjs` and
    `allowed_signers`, from a `waypost-approval/` branch, which the
    agent cannot write, merged in the web interface with the hold still
    active; then a new clone writes its first release record and
    rotates the old keys, the owner closes the old approval pull
    requests, and the hold is disabled once `hold scan` is empty. A
    lost clone after the check is required is the recovery ADR's.
    The hold is
    checked where it must hold — `hold open` and `hold release`, before
    S9's read of the tip, before each push of owner content and each
    signature over it, and in the merge form — and nowhere else: an
    approval of an agent's pull request (S8) and the fork form (S10) run
    with the hold disabled, but only on a release record whose tip is an
    ancestor of the fresh tip and whose three `updated_at`
    equal the live ones, the audit's ruleset in its full form (a broken
    state, §3, stops them too). The check reads `gh api
    repos/<origin>/rulesets/<id>` and requires `enforcement` `active`,
    `conditions.ref_name` with `include` exactly `["~DEFAULT_BRANCH"]`
    and `exclude` empty, `update` with `update_allows_fetch_and_merge`
    false and `deletion` as its only rules, exactly the recorded actor and mode as its
    bypass, and `current_user_can_bypass` `pull_requests_only`. The merge
    form, `hold open` and `hold release` read the audit's ruleset and
    require `enforcement` `active`, the same `conditions`, exactly these rules and no
    other — one required status check, `scope-audit` from GitHub
    Actions, with the strict policy; `pull_request`, read by a closed
    list — `required_approving_review_count` 0;
    `require_code_owner_review`, `require_last_push_approval`,
    `required_review_thread_resolution` and
    `dismiss_stale_reviews_on_push` false; no `required_reviewers` entry
    with a minimum above 0; `allowed_merge_methods` holding `merge` and
    not `rebase`; `dismissal_restriction` and
    `require_extra_approval_for_unattributed_changes` with any value,
    since each acts only on an approval and 0 are required; any other key
    is a refusal naming it;
    `non_fast_forward`; and `deletion` — no bypass actor and `current_user_can_bypass` `never`: the full
    form. The same ruleset without its `required_status_checks` rule,
    which cannot exist before the audit's first run, is taken by the
    merge form only for the first merge of an adoption window, which
    must be the window's root (S8), and which
    `hold open` opens only while the ruleset reads the form without the
    check and the release record holds it too (a state only the owner
    sets, which no file the agent can add decides); `hold release` takes
    it only for a first adoption put off on a tip still `B`, and on a
    tip lacking `.github/workflows/scope-audit.yml` that an owner merge
    since `B` removed, the audit removed whole (§2). No form takes the ruleset disabled. `gh api repos/<origin>/rules/branches/<default>` lists no rule
    beyond these two rulesets' (no merge queue, linear history or
    required review from elsewhere, which would stall the merge form),
    and `gh api repos/<origin>/branches/<default>/protection` answers
    404 with the message `Branch not protected` — classic branch
    protection is not listed there, and a 404 also comes from a token
    without the right. The
    `waypost-approval/**` and tag rulesets (precondition 1) are read as
    well — their targets, their creation, update and deletion rules and
    their bypass.
    Continuity rests on each ruleset's own `updated_at`, read by the same
    `gh api repos/<origin>/rulesets/<id>`, not on its history, which
    GitHub keeps for a limited time and exports without its bypass: the
    window and the release record each record the audit's, the approval
    and the tag ruleset's (S8); within a window none of the three changes
    (the merge form and `hold release` compare them), with two
    exceptions for the audit's: in an adoption window it may differ once
    the live form is full (the owner requires the check after the first
    run), and in an S9 window whose fresh tip lacks
    `.github/workflows/scope-audit.yml`, which an owner merge since `B`
    removed, it may differ once the live form
    lacks the check (the audit removed whole, §2) — no other window and
    no other change of form; `hold open`,
    the approval and the fork form require the release record's three
    equal to the live ones — a difference or a doubt is a refusal, a
    broken state (§3). The hold is checked live only, so switching it
    off and on breaks nothing an S9 window keeps (S8), where `B` need only
    be an ancestor of the fresh tip — before a merge removing the audit,
    after which no step is kept. The audit's
    ruleset is also checked live, at every merge and at release. Every
    form that reads the rulesets also reads `gh api repos/<origin> --jq
    .id` and compares it with the id the release record holds (S8); a
    difference is a broken state (§3). The repository's
    `allow_merge_commit` must be true and `allow_rebase_merge` false.
    GitHub returns `bypass_actors` only to a token with write access to
    the ruleset, so the recipe's `gh` token is one it returns them to
    (which owner token suffices is open question 2); a ruleset returned
    without them is a refusal. Any difference is a refusal naming the
    ruleset, printed in fixed words.
  - **S7 One fetch rule.** Setup is `git init --bare --template=
    --object-format=sha1`, the one format GitHub serves, as CI's — with
    `--ref-format=files` on git 2.45 and later, before which files is
    the only format — then `git config remote.origin.url <url>`, which
    setup run again repeats and which writes no fetch refspec, so
    neither a fetch nor a push writes `refs/remotes/`, and a quiet fetch of the default branch only, but for
    `hold release`'s and `hold scan`'s (S8); a new clone's reading of
    the base repository's `waypost-approval/` branches and pull request
    heads fetches commits alone into a throwaway repository, never the
    signing clone (S6).
    `<default>` is read once per signature with `gh api repos/<origin>
    --jq .default_branch` and must equal the target of `git ls-remote
    --symref origin HEAD`; it is never taken from a pull request. Each
    signature fetches, quietly and with `fetch.fsckObjects=false` —
    the clone never checks out and reads objects only through
    `cat-file` and `ls-tree`, `verify-commit` reading a copy in a
    repository of the run's own (S8), `index-pack` checks every
    object's id against its bytes whatever fsck says, and fsck's other
    checks (entry names, zero-padded modes, `.gitattributes` and
    `.gitmodules` content, header syntax) guard a checkout or a parser
    the recipe does not use, while any one of them would stop every form
    for good once such an object sits in the default's history, as an
    old repository's zero-padded mode does; the recipe parses the
    commits (S8) and trees (S9) it reads byte for byte itself — and
    with `--no-write-fetch-head`, by full ids only: those `git
    ls-remote origin refs/heads/<default>
    'refs/heads/waypost-approval/*'` writes to a file, each checked as
    S4 checks an id, and the full id `<h>` — never all branches, whose
    names the agent chooses, and never `refs/pull/*`. `ls-remote`
    matches its patterns against the tail of a ref's name, so it also
    prints an agent's `refs/heads/a/refs/heads/<default>`; the recipe
    reads only the line whose name is exactly `refs/heads/<default>` —
    exactly one, or a refusal — and the lines whose name begins exactly
    with `refs/heads/waypost-approval/`, passes over every other, and
    never fetches its id. No ref is written by a fetch: the fresh tip
    is the id that line gave, and an approval branch's tip the id its
    own line gave; no git output that may carry an
    agent's name is shown except through `LC_ALL=C cat -v` from a file.
    The approval branch to push to is the one whose tip is `<h>` (an
    owner's "update branch" on it), when exactly one is; otherwise
    `waypost-approval/<new commit's id>`.
  - **S8 Signing.** `h` and `b` resolve as commits, `rev-parse
    <h>^{tree}` equals `t`, `b` is an ancestor of `h` and of the fresh
    tip (S7). The recipe compares
    `review.txt` with a copy passed through `LC_ALL=C tr -c '\n\040-\176'
    '[?*]'` and refuses on any difference (R2), then shows it in `less -N`
    run with `LESSSECURE=1` and `LESS`, `LESSKEY`, `LESSKEYIN`,
    `LESSKEY_SYSTEM`, `LESSOPEN`, `LESSCLOSE`, `LESSCHARSET` and
    `LESSSECURE_ALLOW` unset. `less` folds a long line, and an agent that
    pads one draws whole rows that read as the audit's (reproduced with
    `less` 668); under `-N` every row begins with the number of its line,
    so a row that repeats the number above it — for the first row of a
    page, the last number of the page before — only goes on with that
    line. The recipe says so first, and that the review ends at `(END)`.
    Every file and every list that any form shows, S9's and S11's
    included, goes through this one pager, a blob through `LC_ALL=C cat
    -vet` into a file before it, a list through `cat -v`. A review with no
    `sign` line is nothing to sign: it is looked for before S2 and S4 read
    a value of the header or of that line, and said in fixed words, the
    reason of a `refused` line compared literally with R2's; `verdict
    passed` ends the run with success, anything else as a refusal. For each `unshown` line in order, each
    side that is a file (a mode neither `000000` nor `160000`) is then
    read by its id in the signing clone, refused unless its size and
    SHA-256 are the line's, and shown so, and the owner answers `[y/N]` to
    `file <k> of <n>`. Last the owner answers `[y/N]` on the whole. These
    answers together are the first `[y/N]`: anything but `y` to one is a
    no to it. Then
    `commit-tree <t> -p <h> -S` with the fixed subject `waypost: owner
    approval of <h>` or `waypost: signed fence commit on <h>` and the
    trailers `Waypost-Scope-Approval: <h>` or `Waypost-Scope-Fence: <h>`,
    `Waypost-Scope-Base: <b>` and `Waypost-Scope-Repository: <id>` —
    every commit any form signs, S9's among them, judged at once by the
    rule below under the one line of the key this run signed with, and
    anything but a verifying signature a refusal before any push, naming
    the identity in the recipe's own file, since git 2.45 and later sign
    before they re-encode a name not in UTF-8 —
    `<id>` the repository's numeric id the release record holds (S8),
    which each signature, like every form that reads the rulesets (S6),
    reads again through `gh api repos/<origin> --jq .id`; a difference
    is a broken state (§3), which setup run again does not rewrite. The recipe's recheck compares the
    `(mode, oid)` of `.github/workflows` and the mode of `.github` in
    `h` and in the fresh default tip, byte for byte; folded neighbours
    are the review's, which held them to `b`'s, and one the default has
    dropped since is not looked for again (open question 2). Unless `<h>` is owner content (S9), or recipe signatures
    over it each verifying under its key set (below), the recipe also
    refuses a head whose
    `.github/waypost/allowed_signers` differs from the fresh tip's, or
    that lacks any of `scope-audit.yml`, `pin`, `pin.mjs` and
    `allowed_signers` the tip holds: owner keys and the audit's removal
    change only through S9 content in a window, so every key that leaves
    leaves through a merge the window records (S8). A pin upgrade
    replaces `pin` and `pin.mjs` and stays an approval. Every check on
    the head in this item, and a head adding a rotated key back
    (below), runs before `less`, a key added back first, its refusal
    naming the key's fingerprint even when the head differs otherwise
    too, so an attempt to bring a rotated key back never reads as a
    stale head; then each refusal in fixed words of its own, never
    "update branch", since S2 already holds the head's base to the
    fresh tip's `.github/waypost`: `allowed_signers` changed or a file
    removed — only S9 content changes it; `pin.mjs` not its `W`'s — it
    changes only with its pin, as `<W>`'s copy; `W` not in S1's scratch
    repository — take the pin review (S1). A head whose
    `pin.mjs` differs from `<W of the head's pin>:scripts/audit/pin.mjs`
    is refused here and is verdict `4` in the audit, since `pin.mjs`
    alone, which every run executes, never changes lawfully. When the
    head's `pin` and `pin.mjs` equal the fresh tip's there is nothing to
    compare; otherwise the recipe reads `<W>:scripts/audit/pin.mjs` only
    from S1's scratch repository and refuses when `W` is not there — it
    never fetches by the head's `pin` URL into the signing clone, which
    holds the owner's credential helper and `insteadOf` lines. The recipe pushes to the base repository itself, after a
    second `[y/N]`, and then opens the pull request, only when the review
    says `push=yes` and the recheck agrees, or when `<h>` is owner
    content (S9), or a recipe signature over it, whose content's only
    parent is the fresh default tip and which verifies under its key
    set (below), so the owner's content that needs
    a fence signature and an approval lands. The fork form (S10) runs
    only when the review says `push=no`, the pull request is
    `isCrossRepository` and the recheck confirms that its workflow files
    differ. A new approval branch's pull request is opened by
    `GH_PROMPT_DISABLED=1 gh pr create -R github.com/<origin> --base <default>
    --head waypost-approval/<id> --body ""` with the title `waypost:
    owner approval of <id>`, `waypost: signed fence commit on <id>` or
    `waypost: owner content <id>`, never interactively, so no template
    or editor runs; after any `gh pr create` that fails, never by its
    words, the branch's pull requests are read again — as S9 does for
    owner content, and for an approval or fence over an agent's head
    with the head sha the branch's tip — an open one taken, a draft
    refused, a merged one into the default saying in fixed words that
    the signature is on the default already, the run ending with
    success, and none a refusal in fixed words naming the form run
    again. A form run again over the `h`, `t` and `b` it already signed
    takes up a branch it pushed rather than signing anew, so no second
    branch is left: after S2–S4, every check on the head above, `less`
    and the owner's first `[y/N]` — over owner content after the hold's
    check too, as before a signature — in place of `commit-tree`, it
    looks, over an agent's head, for every `waypost-approval/` branch of
    the base repository, whatever its name, since only the owner writes
    there, and over owner content for `waypost-approval/<root>` alone,
    the one branch the merge form merges, whose tip is
    a recipe signature of the same kind — approval or fence — with
    parent `h`, tree `t`, `Waypost-Scope-Base: <b>` and the repository
    id the release record holds, verifying under the fresh tip's
    `allowed_signers` over an agent's head and under the key set over
    owner content. When any match is already on the default — its tip
    an ancestor of the fresh tip (`merge-base --is-ancestor`, any exit
    but 0 and 1 a refusal), or `h` found on the default as S3 finds it
    — that is said
    in fixed words and the run ends with success, never naming the form
    run again; otherwise, of several, the first by full id in byte
    order, and of one tip on several branches the first by name in byte
    order among those whose pull request is open, else among all, is
    taken, the push gate
    and the second `[y/N]` follow as for a new signature, nothing
    pushed, and its pull request is opened or the open one taken. A
    push gate that refuses, or `N` at either answer, ends the run as a
    refusal with the branches as they are — on the first answer the
    same search runs read-only, a match found on the default there
    ending the run with success as after `y` — and names every match,
    the words saying that whoever opens its pull request may use the
    signature already pushed until it lapses (§3). An
    approval or fence of an agent's head stays no chain of the owner's
    either way (the chains, below); a run again of the content form
    goes by S9, and a signature over owner content is taken up by this
    rule. **The merge form**, used under the hold: given a pull
    request number and the owner's content commit `<root>` (S9), the
    recipe checks the hold and the audit's ruleset (S6) and takes
    `<top>`, the top of `<root>`'s chain (below); it requires an open
    window kept up to the fresh tip (below) —
    when it does not, the state is broken (§3) — and, for an adoption
    window's first merge, `<root>` the window's root — an older root of
    the window refused. A pull request a
    killed run already merged goes straight to the check after the PUT.
    It reads the
    pull request through `gh api` and requires it open, its head
    repository the base, its head ref `waypost-approval/<root>`, its head
    sha `<top>`, its base the default and, last, not a draft (a draft a
    refusal naming Ready for review); it fetches the default as S7
    does and requires `<root>^1` to be the fresh tip and `<root>` to
    verify as owner content under the key set for it (below). A tip that has
    moved is a refusal and a rebuild on it while the window is kept up
    to it; otherwise the state is broken (§3). It
    merges with `gh api -X PUT repos/<origin>/pulls/<n>/merge -f
    sha=<top> -f merge_method=merge` and a fixed `commit_title`
    (`waypost: owner merge of <top>`) and `commit_message`, so no title
    the agent edited enters the owner's merge commit. Afterwards — and
    when the PUT fails or times out, before anything is retried — it
    reads the pull request again and fetches the default: merged, its
    base still the default, and its `merge_commit_sha` an ancestor of the
    default's tip whose first parent is `<root>^1`, second
    parent `<top>` and tree `<top>^{tree}` is success — an owner merge
    by the definition below; not merged with the default
    unmoved is a refusal that may be repeated; a merge into another base
    (the agent's App may retarget a pull request between the read and
    the PUT) has happened, not been refused: the recipe prints its id,
    the branch it landed on counts as an agent's branch carrying the
    owner's chain — revoked as an abandoned chain (S9) unless the owner
    goes on — and its push runs are checked against precondition 4
    (Consequences) — when it is another `waypost-approval/` branch, that
    chain is broken too and revoked or rebuilt — and the owner opens a
    new pull request from the same approval branch; a default tip the
    window is not kept up to is a broken state. It prints hex ids, numbers and fixed words only.
    **Owner content and owner merges** are read from git objects, not
    from local records. Owner content is a commit the content form (S9)
    built and signed with an SSH key through `commit-tree -S`, the fixed
    subject `waypost: owner content on <parent>` and the trailers
    `Waypost-Owner-Content: <parent>` naming its only parent and
    `Waypost-Scope-Repository: <id>` naming this repository's id as
    the release record holds it — a commit naming another is not owner content
    here, so no exception, owner merge or chain rests on it — to the
    rule an ordinary commit, which grants nothing. Its signature is
    judged only when the commit's headers (`cat-file commit`, up to the
    first blank line) hold exactly one header whose name begins with
    `gpgsig`, and that one is the object format's — `gpgsig` in a SHA-1
    repository, `gpgsig-sha256` in a SHA-256 one — and begins with
    `-----BEGIN SSH SIGNATURE-----`, its headers hold no NUL, and the
    commit is in git's own form: its bytes equal, by `cmp`, the payload
    split out with that header put back as git puts it — the header's
    name, SP and the first line, every further line after exactly one
    SP, every line ending in LF alone, a CR in the header another
    form too, looked for by itself since the comparison would keep it,
    as the last header before the
    first blank line — `cmp` 0 that form, 1 any other form and a none,
    and any other exit, or any step of the split or the rebuilding that
    fails, a refusal, never a none — since git parses a
    signature before `tree`, after a TAB continuation or around a NUL
    otherwise than a split would, and a parent seen by the recipe but
    not by git would rest on it; then by the exit code of `git -c
    gpg.format=ssh -c gpg.openpgp.program=<absent> -c
    gpg.x509.program=<absent> -c gpg.ssh.allowedSignersFile=<file>
    verify-commit` (git 2.34 and OpenSSH 8.2 or later; for a new clone's
    reading of old keys and for every reading where none permits, an
    `ssh-keygen` that passes the proof of `print-pubkey`, S6 and below,
    so 8.7 or later), its exit 0 a verifying
    signature, 1 none and any other a refusal in both recipes, the
    call run with `-c gpg.ssh.program=<k>` in a bare repository of the
    run's own — `git init --bare --template= --object-format=sha1`,
    the clone's one format (S7), in a fresh `mktemp
    -d` subdirectory (`CreateTempSubdirectory()`), never the working
    directory itself, which every child would find as its repository,
    nor the clone — the commit copied there first by `cat-file commit`
    into `hash-object --literally -t commit -w --stdin`, byte for byte
    whatever fsck would say of its headers (S7), the id it prints equal
    to the commit's full id, else a refusal, never a none, and
    `verify-commit` always by that id; those three calls run with
    `GIT_CONFIG_GLOBAL` naming an empty file of the run, so neither the
    clone's configuration nor the recipe's own file nor a template
    reaches them and the list of `-c` alone sets the call, and the
    control below is the same judgment in the same repository — and,
    since git exits 1 too when `<k>` is missing, broken or exits 0
    silently, or fails for one type alone, and a broken tool of the
    form's own could read as another form, before every reading where
    none permits — `hold scan`, `hold release`, `hold abandon` and the
    merge form's check for the audit removed whole — the whole
    judgment, by the same code and with the same `<k>`: the split, the
    rebuilding, `cmp`, the copy and `verify-commit`, over a fixed signed commit S1's copy carries
    for each type of the closed list that the keys read hold (the `sk-`
    ones made as the proof's vectors are, S6)
    and over its forgery, the same signature header over a changed
    message, each read under that vector's own allowed-signers line,
    must both be in git's own form and give 0 and 1, a
    1 on the vector read once more, and setup's proof of `print-pubkey`
    run with the same `<k>` over the fixed vectors of those types alone
    and of their certificates — exactly the vector's line on a vector,
    a 255 there read once more, nothing and exit 255 on another message — else
    the form cannot answer, naming OpenSSH 8.7 or later where the proof
    failed, and the hold stays active; in those readings an exit 1 on a commit with one
    SSH `gpgsig` header and a recipe subject is read once more, as
    setup's scan reads a 255 again, and a second 1 there, on a commit
    in git's own form (above), whose signature, split out and given as
    setup's scan gives it, `<k> -Y check-novalidate -q -n git -O
    print-pubkey` accepts, exiting 0 and printing exactly one
    line, the bare key line of a key of the set — a `*-cert-v01@openssh.com` line never counts, since the
    closed allowed-signers form verifies no certificate and an agent
    can rewrap an owner's public signature in one of its own CA — is
    no none but no answer, and so is an exit 0 with no line or more
    than one, or any exit but 0 and 255; a 255 there, read once more as setup's scan
    reads it, stays a none, since an agent can push bad signatures, so
    two failures of `verify-commit` and two of `check-novalidate` on
    one valid commit between two passing controls still read as none,
    a residual the runbook's reading under Defender bounds; and the
    control runs again after the last reading and before the answer or
    the words that permit anything are printed or any record written,
    else no answer —
    `<absent>` an
    absolute path inside the run's own `mktemp -d` directory that holds
    no file (a spawn that fails, on every platform, where `false` is
    not among S5's tools), the file written from a blob through `mktemp`
    and `cat-file`: git picks the verifying program by the signature's
    armour, not by `gpg.format`, so a PGP signature would otherwise
    reach the owner's keyring — GitHub's web-flow key, which signs what
    an App commits through the API, among what it may hold — and a
    second header would verify by whichever one git reads. A commit's id
    proves nothing about its signature — re-wrapping the armour's base64
    makes a twin with another id that verifies the same — and nothing
    here relies on it. CI's rule judges every signature it reads the
    same way, but for a listed key's 1, which there is no answer (§3). **Adoption content** is owner content the content form built
    in an adoption window after its clean-up (S9), writing
    `scope-audit.yml`, `pin`, `pin.mjs` and `allowed_signers`, with the
    subject `waypost: owner adoption on <parent>` and the trailer
    `Waypost-Owner-Adoption: <parent>` beside `Waypost-Owner-Content`;
    its tree's `.github/waypost` holds exactly `pin`, `pin.mjs` and
    `allowed_signers`, and `.github/workflows/scope-audit.yml` is
    present. The first merge of an adoption window must be adoption
    content, and no other content carries the mark. The **key set** is
    chosen by state, never by whether a file exists: for adoption
    content, setup's key, which the window records and the release
    record keeps with that merge's id once the window closes — the
    content form refusing to build adoption content under a
    `user.signingKey` that is not that key, a move between `hold open`
    and the root to a device with another key included, naming `hold
    abandon` and then setup run again; for other content,
    `allowed_signers` of its parent.
    Precondition 2's exception and signing (above) take the same set. A
    **chain** is such a content commit `<root>` with the recipe's
    signatures over it, each with `<root>`'s tree and the one below as
    its parent; `<top>` is the last, or `<root>`. Walking down from a
    commit through commits whose tree equals their parent's and that
    carry `Waypost-Scope-Approval` or `Waypost-Scope-Fence` naming that
    parent, whatever their key, ends at the root, so an approval of an
    agent's pull request, whose root is the agent's commit, is no chain
    of the owner's. An **owner merge** is a commit `M` of the default (an
    ancestor of its tip) with exactly two parents `P1` and `P2`, where `P2` is the top
    of a chain whose root carries `Waypost-Owner-Content: <P1>`, names
    this repository's id and verifies under the key set for it, and
    `M`'s tree equals `P2`'s.
    Whoever made it, such a commit lands exactly the content the owner
    signed on exactly that base. A window is **kept up to** a commit `t`
    as its kind requires: an adoption window when `B` is on `t`'s
    first-parent line and every first-parent step from `B` to `t` is an
    owner merge, which the active hold makes the only way the default
    moves; an S9 window when `B` is an ancestor of `t` and the audit's
    ruleset still reads its full form with the `updated_at` the window
    recorded — every commit since `B` then reached the default on a green
    required check, through a merge the owner clicked in the web
    interface, one after the hold was switched off and on, or an agent's
    push GitHub let through, and no first-parent line is read, so a
    fast-forward that reorders it breaks nothing; or, for the audit
    removed whole (§2), when `t` is an owner merge whose tree lacks
    `.github/workflows/scope-audit.yml`, `B` is an ancestor of its first
    parent, and the audit's ruleset reads the form without its check
    that S6's exception allows — no step after it, since no check then
    judges one. A chain **binds** while
    `<root>^1` is an ancestor of the fresh tip, some approval or fence
    signature in it names the repository's id and verifies under the
    fresh tip's `allowed_signers`, and
    some path of `diff-tree -r --no-renames <root>^1 <root>` passes the
    freshness check (§3) from `<root>^1` to the tip, computed with the
    rule's own plumbing (`diff-tree -r -z --no-renames
    --ignore-submodules=none`, `:(literal,icase)` pathspecs, `-c
    core.precomposeunicode=false`). A chain that binds never holds a
    path the recipe cannot pass as an argument — one a pathspec cannot
    carry (§3: not valid UTF-8, a `\`, a `:` in the first segment, an
    empty, `.` or `..` segment) or holding a byte below `0x20` or `0x7F`,
    decided as S5 says, the same set for the shell and PowerShell on
    every platform — since S9 refuses to build such content but
    adoption's, naming the path, and an adoption chain binds nothing
    (below); adoption's clean-up removes such paths by replacing
    `.github/waypost` whole through `mktree`, which reads names from
    stdin. Elsewhere such a path
    the agent planted is removed through an approval of the agent's
    pull request. Every git call of the recipe
    that passes a path or pathspec as an argument runs with `-c
    core.precomposeunicode=false`, which the configuration snapshot
    (S6) does not see, since it compares the config file. It is a
    superset of the rule (§3, (ii) and **Fresh**): whenever the rule
    would take one of the chain's signatures, the chain binds; the
    converse fails for a fresh path outside every zone of `<root>^1` and
    for a fence chain stale on one candidate, which block `release`
    needlessly — the safe side. It holds for later bases too, since the
    steps from `<root>^1` to a tip are among those to any later one, and
    because no signature is made with a key the fresh tip's
    `allowed_signers` lacks (signing refuses it), which the rule would
    count once the key is added. The one exception is an adoption chain,
    signed under setup's key over a tip that has no `allowed_signers`: it
    binds nothing by this test, and the window, not binding, guards it —
    merged by an owner merge it is the adoption, merged any other way it
    is no owner merge, releases no adoption, and the next adoption
    rewrites what it wrote. An owner merge of the chain is a commit that
    changes every one of those paths (its first parent is `<root>^1`,
    its tree `<root>`'s), and so is S9's revocation, so a merged or
    revoked chain binds nothing and neither is counted; a root with no
    such signature binds nothing. The **rotated keys** are exactly the
    keys the recipe recorded — `refs/waypost/rotated/<id>`, `<id>` the
    blob `hash-object -w` writes for the key's fingerprint, the second
    field `ssh-keygen -E sha256 -lf` prints for its `<type> <base64>`
    (for a certificate, its subject key's), and one LF, the same on
    every platform, a valid ref name for every key, pointing at that
    blob, which no force push erases; a key is compared by that
    fingerprint wherever a rotation is read, and a rotation is read by
    its content, never by recomputing its name: each
    `refs/waypost/rotated/*` must point at a blob of exactly `SHA256:`,
    43 base64 characters and one LF, or the form refuses, and the blob
    is written from a file of those bytes (S5), so a clone moved between
    platforms keeps every rotation; nothing is read
    from the branch's history, where the agent can wrap abandoned owner
    content in a merge that copies an owner merge. These forms record
    them, each in its own transaction: `hold release`, every key that
    `allowed_signers` held in the tree of a merge the merge form made in
    the window (the window records each) or, in an S9 window, at `B`,
    and that the released tip's `allowed_signers` lacks — in an adoption
    window `B`'s file is the agent's and is not read; for the audit
    removed whole, every key of its first parent's, so no chain signed
    before the removal binds after it or revives under a later adoption,
    which takes a new key; `hold open`, when the release record holds an
    adoption merge, every key the release record's tip held and `B`
    lacks, both files in the audit's own zone and changed only through
    S9 content (the approval form) — before a released adoption the
    file is the agent's and is not read; a new clone's setup
    (S6); and `hold abandon` (below). Owner content that changes
    `allowed_signers` is merged only by the merge form. An agent's pull request
    that adds a key and removes it, or drops an owner key and adds it
    back, rotates nothing, since only the recipe's own merges count. A
    head **adds one back** when its `allowed_signers` holds a key line
    whose fingerprint is rotated; content (S9) and a signature over such
    a head are refused. How
    a broken state affects these is the recovery ADR's.
    **The local state** in the signing clone, written only by the
    recipe and each by compare-and-swap (`update-ref <ref> <new>
    <old>`), is small: `refs/waypost/lock`, taken first by `git
    update-ref refs/waypost/lock <id> ""`, which fails while the ref
    exists in either object format, and dropped on exit (a lock a killed
    run left is dropped only by `unlock`, which the owner runs knowing no
    other run is live — in a retired clone every form refuses, `unlock`
    and `hold scan` included — and which drops a move's `refs/waypost-move/lock`
    too, and git's own lock files a transaction killed after its
    prepare leaves — `*.lock` under `refs/waypost/`, `refs/waypost-move/`
    and `refs/waypost-import/`, `refs/waypost-setup.lock`,
    `packed-refs.lock`, `packed-refs.new` and `config.lock` —
    naming them in fixed words, since git refuses every later update of
    those refs, an `unlock` included, while one stands; every other form
    looks for them before it reads, `hold scan` too, since it takes no
    lock, and refuses on one, naming `unlock` and saying that a live run's
    transaction holds such a file for a moment, so `unlock` is for when
    none is live); the **window**, `refs/waypost/hold/B`, a blob
    with `B`, the kind (S9 or adoption), an adoption window's setup's
    key, each merge the merge form made
    in it, an adoption window's roots in the order the content form
    built them, the last the window's root, which every mention of it
    means, and the audit's, the approval and the
    tag ruleset's `updated_at`; the **release record**,
    `refs/waypost/hold/released`, a blob with the tip the last release
    left, the form the audit's ruleset then read, the audit's, the
    approval and the tag ruleset's `updated_at`, the time of that read
    as GitHub's own `Date` header gives it (`gh api -i`, the line taken
    from the header block alone, its CR dropped), stored as
    `YYYY-MM-DDTHH:MM:SSZ` taken field by field from the header's fixed
    form — a header out of that form a refusal — or `none` until the
    first `hold release`, whatever the generation, so both recipes order two times by comparing
    their bytes, `none` before any, and "updated since" means at or
    after; its generation, decimal with no leading zero, 1 in a new
    clone's first record and one more at each later writing of the
    record, `hold release` and `hold abandon` among them, so a window
    leaves only with the next generation; each adoption merge with
    its key, `<type> <base64>`; and the repository's numeric id, which setup's first
    record takes from `gh api` and every later record copies; and the
    rotated keys. The window and the release record each begin with a
    line `<form> <version>` — the form's name, one space, a decimal
    version with no leading zero, LF — and are parsed as strictly as
    the setup record, every field the version names present — a root
    not yet built, setup's key in an S9 window and no merge written as
    shared vectors of both recipes say. A recipe reads every version it
    lists and writes its own at the next writing; the form's own name
    with a version the recipe does not list is a refusal naming that
    version and those it reads, by every form that reads them, `hold
    scan` and `hold abandon` included, and by a move before the retirement (S6), never
    a broken state; any other first line, or a record out of the form
    its version names, is a broken state (§3). Every commit these
    blobs name is also held by `refs/waypost/keep/<id>`, written in the
    same transaction by `update <ref> <id>` with no old value, so one
    already there is no failure, and deleted once no blob names it, so
    `gc` never prunes it (a bare clone keeps no reflog). A new clone
    writes the first release record only before adoption, a clone moves
    to another device by `setup --from`, which leaves
    `refs/waypost/moved-from` in the new clone and `retired` in the old,
    its state left in place, and a clone set up again keeps
    its state (S6); a clone without a release record opens no window —
    a broken state (§3). A run killed after appending a root or after a
    push is taken over by the next run building the same tree on the
    same tip (S9) — otherwise its root stays recorded in an adoption
    window, or on its branch, and binds nothing;
    one killed after a PUT has its merge read from GitHub (the merge
    form); a lock it left needs `unlock`. The chains stay on GitHub,
    where `hold release` finds them.
    **The window** has three states — none, S9 and adoption — and these
    moves only: `hold open` from none to adoption (while the audit's
    ruleset and the release record both hold the form without its check)
    or to S9; `hold release` from either window to none, when it is kept
    up to the fresh tip; `hold abandon` from an adoption window, or from
    none, to none with no released adoption (§3). Every other
    state is broken (§3).
    **The hold forms.** `hold open` checks the hold, the approval and
    tag rulesets and the audit's ruleset (S6), refuses while a window is
    open, without a release record, when the release record's tip is
    not an ancestor of the fresh tip, or when any of its three
    `updated_at` differs from the live one, or, for an adoption window,
    when setup's key is rotated or is not `user.signingKey`, naming
    setup run again, and records `B`, the fresh
    tip, with the window's kind, an adoption window's setup's key and
    the three rulesets' `updated_at`.
    `hold release` requires an open window and checks: the window's
    three `updated_at` unchanged but for the audit's two exceptions
    (S6); the audit's ruleset in the
    form S6 allows release; the window kept up to the fresh tip; in an
    adoption window, the first
    owner merge after `B` the merge of the window's root and the last
    one's `P2` carrying a successful `scope-audit`
    run — or the tip still `B` (adoption put off, every root the window
    recorded then named, with its open pull requests from the base
    repository or as having none, for the owner to close);
    and, reconciling with
    GitHub, no chain that binds, looking at the tip of every
    `waypost-approval/` branch fetched as S7 does and the head of every
    pull request from such a branch of the base repository — its
    `head.ref` beginning, ordinally, with `waypost-approval/` and its
    `head.repo.id` the repository's id, so `x/waypost-approval/y` is
    not one — open or closed, updated since the time the release record holds, fetched by
    its full id. It then writes the release record and removes the
    window in one `update-ref --stdin` transaction — after the audit
    removed whole the record holds no adoption merge, so the clone is
    back before adoption and setup run again may replace setup's key
    (S6) — and says, in fixed
    words, that the hold may be disabled — and the owner disables it
    only while `hold scan` finds no chain that binds. `hold abandon` requires a release
    record with no adoption merge in it, so a clone without one never
    abandons past a span it cannot show; the live audit's
    ruleset in the form without its check — the owner may return it
    there for this, since nothing is protected yet; the approval and tag
    rulesets' `updated_at` equal to the record's, or, with
    `--tags-checked` after the owner has checked by the runbook the tags,
    the `waypost-approval/` branches and their runs, taken afresh. Each
    chain that binds, as `hold release` finds them, has its signing keys
    recorded as rotated in the same transaction, since with red runs no
    revocation can merge and nothing else stops it later: the next
    adoption writes an `allowed_signers` without them. In the same
    transaction it removes any window and writes the release record
    anew — setup's tip check skipped, its time kept — and the owner
    closes the pull requests of every root the window recorded, each
    root named with its open pull requests from the base repository or
    as having none, a root merged with a red
    first run included. An abandoned root binds nothing (it carries no
    signature) and is never the next window's. When setup's key is among
    the rotated, the owner then runs setup again in the same clone
    (S6), which replaces it by a new one, and the next adoption is
    signed by that. `hold scan`, read-only and open in every broken
    state (§3), refusing only what every form that reads the records
    refuses — a retired clone, a record in a version it does not list,
    a setup record lost or out of its form, a configuration differing
    from the snapshot or an `extensions.refStorage` other than `files`,
    and the lock files S8 lists —
    lists the chains that bind, as `hold release` finds them, back to
    the time the release record holds, or, without a release record,
    every pull request from a `waypost-approval/` branch. All of them print hex ids, numbers,
    fixed words and, through `cat -v` or `less` as S8 runs it, path
    names only — never a message, a title or a file the agent wrote.
  - **S9 Content the owner adds** is never checked out from the agent's
    trees: the owner writes the files outside any clone, the recipe's
    content form commits them in the bare clone **without an index**, so
    no platform's path rules decide what it can build — Git for
    Windows' index refuses `docs/aux.js`, a trailing dot, `<>:"|?*`
    and `\`, any of which an agent may plant outside every zone, and
    `read-tree` of such a tip fails. `<base>` is the fresh default
    tip, or for adoption the tree `T0`: the tip with the entries
    `.github` and `.github/workflows` removed when one is not a tree,
    then `.github/waypost` removed whole — every entry there, quoted
    names and names Windows refuses included — and whichever of
    `.github/dependabot.yml` and `.github/dependabot.yaml` the owner
    does not write; the recipe prints the number removed and those
    fixed names, which are safe to print, and adds the owner's files,
    `.github/waypost/` among them, to `T0`. Adoption refuses while
    `.github/workflows` holds a path the recipe cannot pass (S8),
    naming it in its C-quoted form: the owner removes it with plain git
    first, while nothing is protected. From `<base>` the recipe
    rebuilds only the trees on the changed paths, bottom up: each is
    read whole by `git -c core.quotePath=true ls-tree <tree id>` — no
    pathspec, so nothing is normalised — the entry of the next segment
    matched on its C-quoted name, outer quotes dropped on both sides,
    byte for byte; a written file enters with the mode and blob the
    temporary index gave it (below), a removed entry is dropped, a tree a removal
    leaves empty is dropped from its parent, as an index would, and a
    missing directory is created; and each tree is written by `mktree`
    from those C-quoted lines on stdin, which it unquotes, so a path is
    never an argument, is neither recomposed nor normalised, and
    `/bin/sh` never handles a NUL. `mktree` checks nothing but `/` — it
    writes `..`, `.git`, an empty name, two entries of one name, and a
    file and a directory of one name — so the owner's files, and only
    they, enter through git's own index. The recipe lists them with
    `ls-files -o` over the owner's directory as the work tree, with an
    empty temporary index — `GIT_INDEX_FILE` an absolute path in the
    run's own `mktemp -d`, outside that directory, so the index never
    lists itself — and `core.quotePath=true`,
    `core.precomposeunicode=false`, `core.ignorecase=false`,
    `core.symlinks=true`, `core.protectNTFS=true` and
    `core.protectHFS=true`, and shows that list through `LC_ALL=C cat -v`
    before anything is hashed — a `.DS_Store` or `Thumbs.db` the owner
    did not mean is removed there, not shipped; a `.git` there is never
    listed. It adds the list with `update-index --add --stdin`, which
    unquotes each line and applies git's own path check — every form of
    `.git` git knows, NTFS's and HFS+'s included — and records a file as
    git stores it, never through a symlink: `hash-object` on a path
    reads a symlink's target, which an owner's copy may have carried
    over from the agent's tree, so it is never used on the owner's
    files. A FIFO or a device `ls-files -o` never lists, so never
    opens. On Windows a junction is a directory to git, which would
    read through it, so the PowerShell recipe refuses any item under
    the owner's directory whose `LinkType` is `SymbolicLink` or
    `Junction`, walked with `Get-ChildItem -LiteralPath <directory>
    -Recurse -Force` — a literal path, so `[` and `]` in the
    directory's name are never a pattern that matches nothing — so a
    hidden or system item, or one inside a hidden directory, is seen
    too, before listing it, and refuses when the set of files it walked
    — directories aside, and every item named `.git`, file or
    directory, skipped as git skips it, a directory holding a
    repository being one line ending in `/`, refused below — differs
    from the set of lines `ls-files -o` gives, the walk's paths put in
    git's quoted form first, naming through `tr` the files one has and
    the other lacks — a cloud placeholder, a reparse point with no
    link type, and a hard link, which the sh recipe passes as well,
    pass. The owner copies with a tool that keeps links: `cp -R` on
    macOS and Linux; on Windows `robocopy <from> <to> /E /SL /SJ /R:0
    /W:0`, an exit code of 8 or more a failure, which keeps a junction
    a junction for that check to refuse and never retries a link it
    cannot create, never `cp`
    from Git Bash, which copies a link's target by default. One that
    follows links (`cp -L`, Explorer, `robocopy` without `/SJ`) turns
    an agent's link into plain files holding its target. `ls-files -s` then gives each written
    path's mode and blob; a mode other than `100644` or `100755` — a
    symlink, a gitlink — is refused, and so is a line ending in `/` (a
    nested repository) and a count of `ls-files -s` lines different
    from `ls-files -o`'s, since `update-index` passes over a path it
    refuses with exit code 0 ("Ignoring path"). The index runs with
    `GIT_ATTR_NOSYSTEM=1`, `core.attributesFile` naming an empty file
    and `core.autocrlf=false`, and each blob is compared with what
    `hash-object --no-filters --stdin-paths` gives for the same quoted
    list, run only once the modes passed, so it meets no symlink:
    a difference — an attribute in the owner's directory, or `ident`
    or `working-tree-encoding`, turning the bytes into others — is
    refused, naming the path, so the blob is the bytes the owner wrote
    on every git the recipe supports. `hash-object` resolves the paths
    against the owner's directory, reached by `git -C <its absolute
    path>` from the private working directory (S5), with `--git-dir`
    and `--work-tree` named as the index's
    commands name them, so a repository around that directory is never
    found, and `ls-files -o` and `ls-files -s` both list in byte
    order, so their lines and `hash-object`'s match by position; the
    directory is the owner's, which nothing else writes while the form
    runs (precondition 1). The index decides only that a
    path is a regular file; its mode is never read from the disk, whose
    executable bit Windows, exFAT and SMB do not keep: a path `<base>`
    holds as a regular file (`100644` or `100755`) keeps that mode, and
    one it holds as a symlink or a gitlink is refused before hashing,
    naming it — the owner removes it in one content and writes it in
    the next, so a file never takes a link's mode; a new one is
    `100644`; and the owner changes a mode only by naming the path to
    the content form with `--mode <path> 100755` or `100644`, `<path>`
    equal, byte for byte, to a line of the list with its outer quotes
    dropped, as a removal is — a path not in it, or named twice, is
    refused — which the recipe shows in fixed words with
    the old and new mode before hashing. A written path whose leading
    segment names a non-tree in `<base>`, or which names a tree there,
    is refused; so is one with a segment that, its ASCII letters lowered
    (`tr A-Z a-z` on the C-quoted segment in sh, bytes 0x41–0x5A
    alone in PowerShell, never `ToLowerInvariant`), equals a different
    segment in the same tree — under the same parent — of `<base>` or
    of another written path: `Docs/x` beside `docs/y`, `A.md` beside
    `a.md`, which a checkout on macOS or Windows would collide; a
    rename by case alone takes two contents. A shared vector: `A.md`
    beside `a.md` refused by both recipes, `É.md` beside `é.md` passing
    both. Case beyond
    ASCII and NFC against NFD are beyond the recipe's tools — §2's fold
    is JavaScript's, which neither `tr` nor .NET's invariant casing
    reproduces — a residual: such a pair collides on checkout but
    crosses no zone, since the required check judges every path by §2's
    fold. A written file whose blob and resulting mode equal `<base>`'s
    is named and left out; a content that then writes and removes
    nothing is refused, there being nothing to sign. After the build no tree it wrote holds two
    entries whose names `ls-tree` prints alike, and `git -c
    core.quotePath=true diff-tree -r -t --no-renames <base> <new tree>`
    lists exactly the written paths — `M` with the new mode and object
    id where `<base>` holds them, `A` elsewhere — the removed ones as
    `D`, and the directories on those paths as tree lines (`M`, `A`
    for a new one, `D` for one a removal emptied), nothing else, or the
    content is refused, naming the line — a `T`, a type change, among
    them, which the check before hashing leaves none of. The owner lists each path to remove as the C-quoted line
    `git -c core.quotePath=true ls-tree -r --full-tree --name-only
    <tip>` prints, each equal, byte for byte, to one such line naming a
    non-tree entry, split on `/` — which quoting never escapes — once
    its outer quotes are dropped; a path both written and removed in
    one content is refused, naming it. Then `commit-tree -S` with that tip
    as the only parent, the fixed subject and the trailers (S8). For
    adoption the recipe also requires `.github/waypost/` holding
    exactly the files the owner wrote, and it shows that `diff-tree`
    through `LC_ALL=C cat -v` before the push. It pushes to
    `waypost-approval/<full id>` — the signed content is the expected
    `h` and the bound of precondition 2's exception — and opens its pull
    request as S8 does; signing then refuses a run whose head is not
    owner content, or signatures over it, whose content's parent is the
    fresh tip. Inside a window the content form refuses to build on a
    tip the window is not kept up to, and it builds adoption content
    (S8), with its mark, exactly when the window is an adoption window
    and no owner merge follows its `B`, and appends its root to the
    window's roots in a transaction of its own after every check and
    right before the push, the last the window's own; no other content
    is ever appended, and another adoption root on the same parent, an
    older one included, is never the window's. Every run of the content
    form — after the checks every form makes and the hold's, once it
    has the fresh tip and the tree it would build, and before it
    compares `user.signingKey` with the window's setup's key — first
    finishes what a killed one left after that transaction or a push
    and before `gh pr create`: for adoption content it takes the window's root alone, while that is
    owner content on the fresh tip with the tree it would build —
    pushing its branch when missing, its workflow files shown again
    for the owner's check, and taking its pull request when one is
    open — and otherwise builds and appends another; any other branch
    found, an older root of the window or a root it never recorded, an
    abandoned window's included, is passed over. For other content it
    takes, among the `waypost-approval/` branches whose tip is owner
    content without the mark on the fresh tip with the tree it would
    build, the first by full id in byte order, opening its pull request
    or taking the open one, instead of building another root. A
    branch's pull request is one the merge form would read — open, its
    head repository the base, its head ref exactly that branch, its head
    sha the root or the top of its chain, its base the default — one
    the agent's App opened included, since the merge commit's title and
    message are fixed; any other, an agent's into another base, a
    retargeted one or a fork's of the same branch name, passed over, and
    with none the recipe opens its own; after any `gh pr create` that
    fails, never by its words, the pull requests are read again as
    above — a match taken, a draft refused, none a refusal in fixed
    words naming the content form run again with the same files, which
    takes up the pushed branch, not retried; a draft one is a refusal
    naming Ready for review, since GitHub keeps one open pull request
    per head and base (open question 2). Before the push
    the recipe lists the content's workflow files (for adoption, every
    workflow file of the new tree) through `LC_ALL=C cat -vet` and the owner checks them against precondition 4's checklist,
    since they run on that branch at once. The recipe never pushes an
    agent's tree under the exception. Before the content form reads the
    tip the owner
    makes the hold ruleset (precondition 1) active and runs `hold open`
    (S8) unless a window is open, and disables it only once `hold
    release` has closed the window and `hold scan` finds no chain that
    binds (after
    adoption, only once the first
    owner pull request is merged and checked, as Adoption says): from then on nothing but the owner
    moves the default branch, whichever token, workflow or deputy tries,
    so the branch cannot fall behind unless the owner merges something
    else meanwhile, and, while the hold is active, an abandoned chain
    cannot be merged, while the
    agent keeps working on its own branches. The owner merges through
    S8's merge form. The owner
    signs the approval of their own content last, right before merging.
    A chain the owner abandons with a signature by a key still in
    `allowed_signers` stays valid wherever it is merged
    while what it signed is unchanged on the base, and
    `refs/pull/<n>/head` keeps it after the branch is deleted; so before
    the hold is disabled it is revoked as "Approvals and fence commits
    persist" (Consequences) says, through S9, by changing on the base
    every path of `diff-tree -r --no-renames <root>^1 <root>`, a list
    the recipe computes itself: every signature in the chain carries
    `<root>`'s tree and `Waypost-Scope-Base: <root>^1`, so whatever an
    approval covers or a fence commit is a basis for, now or under a
    later zone, lies among those paths or attests only what the base
    already held, and no zone or fence logic runs beside the key. A text
    path takes a comment line (`allowed_signers` too; a path the base
    lacks is changed by being added); a path whose mere presence acts — a
    workflow, a Dependabot configuration — is added inert (a workflow
    on `workflow_dispatch` alone with `permissions: {}` and one step
    `run: 'true'`, checked against precondition 4's checklist; a Dependabot
    configuration of `version: 2` and `updates: []`) and then removed,
    and where a path holds no comment — `pin`, a binary file — the key
    is rotated, and a rotated key is never added to `allowed_signers`
    again, which would revive every chain it signed: the recipe records
    it at `hold release` (S8) and refuses content, and a signature over a head, that adds
    it back. Content other than adoption's whose diff against its
    parent holds a path the recipe cannot pass (S8) is refused, naming
    it in its C-quoted form.
    The four files go all or nothing: content whose tree holds
    some of `scope-audit.yml`, `pin`, `pin.mjs` and `allowed_signers` but
    not all is refused, naming those missing; content holding all four
    must hold an `allowed_signers` of the closed form (§3) with at least
    one key line and a `pin.mjs` equal to its pin's (read as S8 says), or it is refused —
    every later run would exit 2, GitHub's kind of broken state; content
    holding none of the four is the audit removed whole (§2), which the
    merge form takes only while `hold scan` finds no other chain that
    binds; content
    that drops a key prints, in fixed words, that the key is rotated for
    good, and content that drops the clone's own `user.signingKey` says
    the clone signs nothing more until setup is given a key the file
    holds. A revocation is ordinary owner content, and nothing counts
    it: once merged it has changed every path the chain signed, so the
    chain no longer binds (S8); a rebuild that changes them all revokes
    too. Deleting
    the branch only tidies, and only after `hold release`, which finds
    chains by branch tips and pull request heads. GitHub's web editor is
    the other way, for content without workflow files or the audit's
    own files — but for precondition 2's one named push before adoption —
    outside any
    window and never on a chain's branch, through a pull request it
    opens (precondition 3 admits no push to the default); what it
    commits is no owner content. Only the rows of `adr/README.md` are edited by hand;
    derived views come from the agent's next commit; decisions the agent
    prepares come whole.
  - **S10 Forks.** The fork form reads the fork's owner, repository and
    branch through `gh api` into variables, never printed — what it
    prints holds hex ids, numbers and fixed words only — requires
    `isCrossRepository` and `maintainerCanModify`, and after a second
    `[y/N]` pushes `<id>:refs/heads/<branch>` without `+` or `--force`
    with the S6 credentials; otherwise it writes a bundle from
    `refs/waypost/bundle` for the contributor.
  - **S11 First pin.** The closure of `W₀` is fetched as S1 does, listed
    with `ls-tree -r -l` (no `-z`) under `core.quotePath=true` into a
    file read through `LC_ALL=C cat -v`, each blob written to a file and
    read through `LC_ALL=C cat -vet`; `D` is computed by the digest
    recipe under S4–S6, its definition that of §3.
  - **S12 No re-runs.** Nobody re-runs the audit to sign: a re-run of an
    older definition is red by R6, and the agent's App holds Actions
    read only. Past the artifact's retention (R2), a fresh run comes as
    S2's "render again" says.
- **The owner-safe form** of everything the review shows: the bytes are
  the agent's, so nothing reaches a log, a pager or a terminal raw.
  - **Which paths**: the rule's own `diff(B, h)`, from the two trees it
    has read (§3), never from `git diff`; each path is printed with its
    old and new mode and its full old and new object ids, so a gitlink, a
    mode-only change or a symlink is visible even with no diff body.
  - **The diff** goes by blob id, since no command line carries every path
    (§3): both sides of each file are read with `cat-file --batch`; then,
    64 paths at a time, two throwaway trees made by `mktree -z`, with
    numbers for names, are compared by one `git -c
    diff.suppressBlankEmpty=false diff-tree -p --text --no-textconv
    --no-ext-diff --no-color --no-renames --src-prefix=a/
    --dst-prefix=b/`. So `.gitattributes` (`-diff`, `binary`), textconv,
    external drivers, `.gitmodules`, `diff.*` settings and the cwd cannot
    hide a change. A gitlink has no diff body, nor has a file whose
    content stays the same, nor an empty file added or deleted. Two files
    that differ and whose diff comes back empty, and a diff that fails,
    leave the closure without an answer (R4), never a truncated screen.
  - **Escaping of diff lines**: printable ASCII and the space print as
    they are; `\` prints as `\\`, TAB as `\t`, every other code point —
    any non-ASCII letter included — as `\u{…}`, and invalid UTF-8 as
    `\x{..}`. So ESC sequences, OSC 52, line rewrites, a TAB that makes the
    next character overwrite the last column, blank glyphs (U+2800,
    U+1D159, U+16FE4), right-to-left reordering and marks a font does not
    draw cannot redraw a line or make two lines look equal; only spaces at
    a line's end do, and the diff still shows both lines. Code under a
    zone is read as escaped ASCII; that is the price.
  - **The single-line set** of the closure — letters, marks,
    numbers, punctuation, symbols (`L M N P S`) and U+0020, minus every
    Default_Ignorable_Code_Point, Variation_Selector and exactly these
    blank glyphs: U+115F, U+1160, U+2800, U+3164, U+FFA0, U+16FE4, U+1D159
    (the list changes only with a release) — is what `why`, ADR ids, story ids and zone paths may hold.
  - **The lines of the body** are a closed list in one order, the same for
    both kinds. Each ends in LF. A line that begins with a lower-case letter
    is the audit's; a line of a diff begins with a space, `+`, `-`, `@` or
    `\`, so no file writes a line of the audit's — a line, not a row of a
    screen: a pager folds a long line, and S8 numbers the rows for that.
    Text of the agent's inside a line of the audit's is escaped as diff
    lines are and stands between `"`, a `"` in it printed as `\"`, so it
    cannot end its quotes and go on in the audit's words — an agent lands a
    changed `why` unsigned (§2). Only in the words on a zone does a name
    made of `A-Za-z0-9_./@+-` alone stand bare, `nobody` in any case
    excepted. `<name>` is a path between `"`; a mode has six digits, an id
    is full, and a side that is not there is `000000` and zeros.
    - (0) `paths <n> bytes <m>`: how many paths change, and the bytes of the
      lines after this one.
    - (1) `other <old mode> <new mode> <old id> <new id> <name>` for each
      changed path the commit will **not** be a basis for, and in a fence
      review for each view exempt in `B`. One a zone covers has its basis
      already or a `leaves` line in (4).
    - (2) `warning <words>` for each of these, in this order, the one an
      agent can repeat first: a commit of the range with a fence's or an
      approval's trailers that counts as neither — its signature, repository
      or base is not one the rule takes — and so as an ordinary one; a
      `.gitattributes` or `.gitmodules` that changes; where the rule
      refuses, a commit that has landed already, with the way on without it
      (Consequences) and that the changes the review shows are not in the
      base all the same, since it may have taken them back; a workflow file
      that differs, with the ways out (precondition 2); a changed `url` in
      `.github/waypost/pin` (§3); that file deleted (the audit and its own
      zone turned off).
    - (3) For each path the commit will be a basis for — every fence-commit
      path in the net change but the views exempt in `B` for a fence
      signature, every zone path for an approval — `file <old mode> <new
      mode> <old id> <new id> <name>` and its whole diff from the first `@@`
      on. Where the content differs and a side is over 1 MiB, or the diff
      once escaped, `unshown <old mode> <new mode> <old id> <new id> <old
      size> <new size> <old sha256> <new sha256> <name>` stands instead, the
      sizes and digests those of the raw bytes, `0` and zeros for a side
      that is no file; the recipe shows such a file and asks about it alone
      (S8). Whatever the total, no other diff is left out, collapsed or
      summarised as a count, and raw `git show` is never the suggested way
      to look.
    - (4) The summary, below.
    - (5) `verdict <words>`: `passed`, `needs an approval`, `needs a fence
      signature`, `needs a fence signature, then an approval` or `no
      signature settles this: repair the file`.
    - (6) The warnings of (2) again.
    - (7) `sign …` (R1), the last.

    A run that passes prints (0), (2) and (5) alone. So does one no
    signature can settle — a candidate unreadable in the head that the base
    read or did not hold (§2), or a list of keys in the head that would stop
    every run (§3) — with `repair <name>: <error>` for each such file before
    (5). The review of a pin upgrade (§3) stands between (3) and (4), its
    own lines beginning with `pin `.
  - **The summary of a fence** covers every candidate for which this commit
    becomes the latest signer (`L ∈ C(q)`: the decision `D(L)`, earlier
    signers' candidates it now settles, those returned to base), each as
    `decides <name>: <class>, <state> -> <state>`. The class is `activated`,
    `loosened`, `lifted` (an unreadable one deleted or no longer in force
    with a zone included), `repaired` (unreadable, now read and in force
    with a zone), `still unreadable`, `kept or tightened`, `no zone either
    side` (a settled change of a candidate inactive in both) or `as the base
    has it` (one an earlier fence commit carried, now the same in the base);
    a state is the quoted status, `no file`, `no protect` or `unreadable, a
    zone over every path (<the reader's error>)`; a move or a supersede
    shows as its two files. After a `; ` stands what breaks its pin, if
    anything does: `not as it was signed in <id>`, `signed in <id> before
    the base changed what it decides` or `signed twice, neither signature
    after the other`. Then, for each path entry of the ADR before or after,
    `entry "<entry>": ` and its effective `allow` as far as this ADR goes —
    the names that all its zones over that entry take, paths folded (§2) and
    an epic taking its stories; another ADR, or the audit's own zone, may
    take fewer. That is `allows`, `newly protected, allows` or `unprotected
    by this ADR`, then `nobody` or the names in quotes, `+` before an added
    one, `-` before a removed one, ` (dangling)` after one that is no epic
    or story of the ADR's vault in `h`. So a swap of entries between two
    zones of one ADR shows. Next, `approves <name>: <zones>; <by>`, as
    below, for each zone path the commit is a basis for, an ADR named above
    included, since a fence commit is one under any zone (§3). Last, `leaves
    <name>: <zones>` for each zone path that will need an approval all the
    same.
  - **The summary of an approval** has for every zone path it approves
    `approves <name>: <zones>; <by>`: every ADR over the path with its
    quoted `why` and its `allow`, an unreadable one with its error, or `the
    audit's own zone`. A `why` is cut at the 160 characters `doctor` allows
    it (§2), ` (<n> more characters)` after its quotes. `<by>` is `changed `
    and, for the range's commits on the path, `for "<story>" (allowed)`
    where every zone takes the story and `for "<story>" (not allowed)` where
    one does not, `for no single story` where a commit names none or
    several, and `by the fence commit <id>` for one of the owner's, `
    (changed since)` after it where the head holds the path otherwise than
    that commit left it, as a merge may; or `changed in a merge alone`.
- **Superseding a fenced ADR** is one fence commit: the old ADR's `status`
  changes, the successor is added, with `adr/README.md`.
- The closure holds the single-line set and the diff-line
  escaping above. It does not replace the sets in `team-native-work-plan.mjs`
  (which keeps TAB and LF in plan text on purpose) or `addsHiddenControls`
  in `team-integration.mjs` (whole-file growth of a denylist); those serve
  other checks. `why` outside the single-line set is a `doctor` issue; ADR ids, paths
  and `why` are escaped when printed, and so is every diff line the
  review prints; the quotes of the review hold in what `commit` and
  `scope check` print too.

### 5. Entry points

| Point | What happens |
|---|---|
| Repositories without zones | When neither the base nor the commit holds a candidate or `.github/waypost/pin`, `waypost commit` and `waypost merge` behave as today: no story from the claim, no trailer refusal, no evaluation. The cost is finding that out: computing the bases and reading the tree of each and the commit's own. `doctor`'s existing collision check is unchanged; the fold is used only by the zone checks. Where the evaluation cannot run — git fails, the history is cut, a candidate's blob is missing in a partial clone, from which the reader fetches nothing — either command warns loudly and goes on: there is no local override, and a refusal would send the agent to plain git, past the leases and the trailers too. CI decides |
| Local base | For an evaluated commit `c`: the remote default refs are, for every remote, each existing `refs/remotes/<r>/<n>` with `<n>` the target of `refs/remotes/<r>/HEAD`, `main` or `master`. The bases are the maximal ones (`git merge-base --independent`) among `merge-base --all c R`. Zones are the union of the zones of every base. The rule passes if it passes against any base under those zones. Without such a ref or base (no remote, a shallow clone), `b = c^1` with the zones of `c^1`. A refusal names the base |
| Local verdict | `waypost commit` refuses every zone path in `diff(c^1, c)` without a basis in `c`; zone paths without a basis that `c` does not touch are printed as warnings. A zone path that `c` makes as the base has it differs from nothing, so it passes, here as in CI: putting a path back is a way out of a refusal. Where this side had changed it and the story of `c` is not one the zone allows, or it is an ADR whose change either way is a fence crossing, a warning names the commits whose work is undone, since it may be the owner's or another session's, not pushed yet. CI judges the whole range |
| `waypost commit` with zones | As today, staging happens in the scratch copy of the index. The rule runs on the tree the commit will have, by mode: with `-- <paths>` (`git commit --only`), a temporary index from `read-tree HEAD` plus the entries of those paths in the scratch copy, by `update-index --index-info` — others' staged paths are not judged, and the working tree is not read again: `update-index` stops at a path behind a folder that became a link, which would leave the whole commit unjudged. Git itself reads such a path through the link, so its commit may differ from the tree judged, and is then judged again as below; in every other mode (a bare commit, `--all`, `--tracked`, a merge, a cherry-pick, revert or rebase in progress), `write-tree` of the index that will be committed, others' staged paths included; an index with unmerged entries is left to git's own refusal. It uses the pending trailers and `MERGE_HEAD` (through `git rev-parse --git-path`), each id there peeled to its commit: for an annotated tag it holds the tag's own. A refusal exits 4 before `git commit`, leaving the real index as it was. Then the usual `git commit` — every hook, `commit.gpgSign`, merge state and reflog behave as in git; the team gate wraps it as today. Afterwards the commit git reports — the abbreviated id in its summary line, matched as `[<label>`, then any text without `]` (git translates ` (root-commit)`, in zh_CN as `（根提交）` with no ASCII space), then ` <hex>]`, with `<label>` the branch name from `symbolic-ref -q HEAD` read before the commit, `refs/heads/` stripped (never `--short` or `--abbrev-ref`, which print `heads/main` beside a tag `main`), or on a detached `HEAD` any text without `]` (git translates `detached HEAD`), and resolved with `rev-parse --verify <hex>^{commit}`; a summary that does not match exits 4, as after a hook that switched the branch, since git names the one `HEAD` is on after the hooks — is compared with what was evaluated by its tree, its parents and its parsed `Waypost-*` trailers. If any differs (a hook added a file; another session's commit slipped in under it), the rule runs again on that commit, over the local bases of its own parents. Then `HEAD` is compared with that id: if `HEAD` does not contain it (a post-commit hook amended it) and the expected parent is an ancestor of `HEAD`, the rule runs on `HEAD`, over the bases of the first evaluation; if the expected parent is not an ancestor (the branch was switched under it), exit 4 naming both ids; if `HEAD` contains it, a commit on top is someone else's and left alone. A refusal then exits 4 with the commit's id and leaves the commit in place (locally nothing is trusted; CI refuses it). `--dry-run` evaluates, prints the commit to come and exits 4 on a refusal, as the real one would. `--force` passes claims and leases and opens no zone. The refusal names the ADR, its quoted `why`, its `allow` (or "the audit's own zone"), the commits without a basis, the base, and the ways out: restore `p` to the base's content, rebase the commits away, or ask the owner to approve — for a fence crossing, a signed fence commit instead |
| `waypost merge` with zones | `git merge --no-commit` brings the merged artifacts onto disk first; then as `waypost commit`. A refusal leaves the merge in progress, names the zone paths and the ways out — `git -C "$(git rev-parse --show-toplevel)" --literal-pathspecs restore --ignore-skip-worktree-bits --source=<full id of b> --staged --worktree --pathspec-from-file="$(git rev-parse --path-format=absolute --git-path waypost/restore-paths-<full id of b>)" --pathspec-file-nul`, with that file of NUL-separated zone paths, relative to the top level, written by Waypost at that same `--git-path` (per worktree, so not ADR-0010's common coordination directory) and named by the base so an older refusal's command never restores newer paths to an older base, `-C` and the absolute file path so it restores the same paths from any subdirectory (pathspecs are read relative to the cwd), and `--literal-pathspecs` so `src/auth/x*` or `src/app/[id]/page.tsx` restores only itself, never a sibling's uncommitted work (which also removes a path the merged branch added, and drops this side's own change of `p` too, with whatever is not committed in it, and takes the change back wherever this branch is merged later — the refusal says so; not in the file are a path pinned by a fence commit, since putting it back would undo the owner's decision, and what lies in a folder that is a file in the base, since git finds no path for it once the file is back); for a path that differs from the base in the index alone, which no parent of the merge changed and another session may have staged, the same command with `--staged` only and a file of its own, so the text in the working tree stays; then `waypost commit`, or ask the owner (for a fence commit's paths: commit the merge with plain git, then the owner re-signs it with an empty fence commit) — and never suggests `git merge --abort`, which also unstages and resets what other sessions staged (`scripts/commit.mjs`). A merge that leaves this side as it was, all that may be left after the restore, is still committed. Forwards `--story`, `--task` and `--force`, the first two checked before the merge starts; refuses any other option and a second ref. `--dry-run` makes the merge out of objects alone (`git merge-tree`, git 2.38), asks `git read-tree -n` whether the checkout would let it in, then evaluates it the same way over a scratch index: exit 4 for a refused path, 1 for what else would stop the merge, and no file or index changed. These flags hold in every repository, with zones or without |
| `waypost scope check [--story <s>] <path…>` | Before editing: per path `ok`, `allowed` with the zone that lets the story in, `outside (story scope)` with the zones over it, if any, `protected` with the ADR's path, its `why` and its `allow` for a zone path, `protected (the audit's own zone)` for a path in it, `protected (candidate, <the ADR's path>)` for an ADR in force, where a looser zone, a lower status, a move or a deletion is a fence crossing, and a tighter zone or an edit of its text is not, and `ok (protected once accepted: …)` for a zone of a `proposed` ADR. A folder is `protected` when a zone or such a candidate lies in it: an edit under it may be one of theirs. Exit 0 all ok/allowed, 3 some outside and none protected, 4 some protected, 2 usage error, 1 git fails |
| `waypost scope audit --range <b>..<h> [--keys <file> --repository <id>]` | The rule as the required check runs it. Exit 4 on a missing basis, an unmet crossing or pin, or a candidate unreadable in `h`; 2 on an unknown range, a base that is not an ancestor of the head, missing keys in CI, or `--keys` without a `--repository` of §3's form; 1 when git fails or a signature gives no answer. An ordinary command for the agent and anyone; CI runs the closure's `scope-audit.mjs`, which always requires `--keys` and `--repository` |
| `doctor` | Validates zones and story scopes, `allow` entries resolving to nothing (a dangling entry admits whoever creates it), a missing or too-long `why`, a zone selecting no tracked file (`warn`), a zone entry inside a submodule, an ADR's `allow` over a path in the audit's own zone (`warn`: no effect), a bound vault whose zones cannot apply, a folded collision under a zone entry among tracked files. No history walk, no graph edge |
| `waypost-reviewer` | Runs `scope check` for the story over every path of the diff, and `scope audit --range` over commits already made. The audit's verdict wins over the check's, which speaks before an edit and not of its content. A protected path is a blocker, one outside the story's scope is either added to it or creep, and the report names the zones touched |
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
- `scope check` prints the paths outside the scope and the `story scope add`
  command; it never refuses (Follow-up), and `waypost commit` says nothing of them. No story: scope does not apply; zones always do.
- `parseFrontmatter`: for a value beginning with `{` or `[`, find the matching
  bracket honouring JSON strings; if only `\s#…` follows it, drop that
  comment; anything else as today. This applies to every repository; it only
  keeps a `#` inside the brackets from being cut, in a JSON string or, as in
  `[a # b]`, outside one. Block-form `scope:` gets
  the finding block-form `guards:` has.

## Rationale

1. **Judge what lands, and every ordinary commit that touched it**, read with
   plumbing so renames and user configuration cannot hide a touch; pin
   approvals to a former tip of the base and read every step on every
   path of the history from it, so a merge of a branch forked before it
   voids nothing it leaves unchanged and any change to the path does,
   however the line was ordered.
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
7. **Render where it is judged, sign where the key is, and let only ids,
   digests, numbers and fixed words cross.** No code the owner has not read runs beside the owner's
   key; the review is produced by the code that decides, from the same
   `(B, h)`; the owner's side is git, `gh`, `ssh-keygen`, POSIX tools and
   a recipe the owner has read, which changes only when they take a new
   one.
8. **The verdict is a function of git objects and the base's keys.**
   Approvals and fences are signed commits in the graph the rule reasons
   about, so `waypost scope audit --range` reproduces CI anywhere and the
   history carries its own proof.

## Alternatives Considered

### Owner flags in Waypost
Revisions up to 34 had `waypost commit --approve` and `--sign` render the
review and sign in one process on the owner's machine. That put code the
agent writes beside the owner's key, so every pass found another way out
of the isolation — hooks, filters, `PATH`, shims, a shared `$TMPDIR`, the
working-tree walk, the install chain, and finally JavaScript itself
(`%2e%2e` specifiers, `process.getBuiltinModule`, `.constructor`, git
`-c` values that run programs), which no static rule contains. It also
kept two places that decide — the owner's screen and CI — and their
version skew. A local sandbox without the key (a separate OS user, VM or
container rendering the review, plain git signing outside it) would keep
the separation and work offline and without GitHub; it is the fallback if
the review cannot be read from CI, at the cost of specifying and testing
that sandbox on every OS and of the skew.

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
`X..b` — every commit of `X..b` in revision 53, every step of
`--ancestry-path X..b` since revision 54.

### A local `--override-scope` behind the owner gate
Revisions 8–11. CI never accepted it unsigned, and owner approvals
already exist. Removed with its gate.

### GitHub's own approving review
The audit could count an APPROVED review by the owner's account on the
exact head, read through the API, and drop the key, the recipe and the
approval branches. Rejected: fence commits, `L`, `C(q)` and pins are
commits of the graph §3 reasons about, and the verdict would then depend
on mutable forge state (a dismissed review, a squash that loses the
commit, a move to another forge ending the induction) instead of being a
function of git objects and the base's keys that `scope audit` can
reproduce anywhere — Waypost's vault lives in git (ADR-0004).

### Unpushed tightenings in the local zones
Revisions 9–11. Undefined per commit or net, and could be implemented to
let a loosen-then-tighten sequence net-loosen. Removed: local zones are the
union of the bases' zones.

### A signature that must say the key was touched
An `sk-` signature carries a flag for the touch, which `sshd` requires by
default; `git verify-commit` and `ssh-keygen -Y verify` take a signature
without it (reproduced). So a program under the owner's account that reaches
the plugged-in key and its key file may sign unseen, if the key gives such a
signature when asked (not measured on a key). Under precondition 1 the agent
reaches neither, and a token that enforces its touch itself (PIV, OpenPGP) is
not concerned. The closure could take a signature without the flag as none;
setup's probe (S6) would then have to refuse a key that gives none, and S8 not
to take up a pushed signature without it. The owner decided against code for
it (2026-12-27): the docs name a key made with `-O verify-required` (by
OpenSSH's source the device demands the PIN) or a passphrase on the key file.
`touch-required` on a key line, in OpenSSH's development branch since
2026-12-15 and in no release up to 10.6p2, may be worth an option in the
closed form once the runner and the owner both have it; an older one takes
such a line for no key.

### The review on the agent's machine
Up to revision 99 `waypost scope show <old id> <new id>` was to render the
review's form locally. Its arguments were never defined, nothing rested on
it, and it would have run under the user's own git and settings. The owner
dropped it (2026-12-28): `scope audit` gives the verdict and `git diff` the
change, and a flag of `scope audit` can print the body if it is ever missed.

### Typing the name of a file too large to show
Up to revision 99 the owner confirmed such a file by typing its escaped
name, which makes them look at it. But the agent chooses the name, one byte
prints as up to six characters, and a terminal on macOS takes no line over
1,024 bytes, so some names could never be confirmed; it was also the only
text of the agent's the recipe had to compare. The owner chose one `[y/N]`
for each file (2026-12-28). The price is a `y` given by habit.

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
  path without a basis, unless it puts the path back as the base has it, and
  by the required check; where the hook is installed, at any local commit.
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
- **Approvals and fence commits persist** until a commit the base holds
  on a path from their base holds the approved path otherwise (for a fence commit: any candidate it carries,
  or the fence-commit path in question) or the key rotates; closing a pull
  request does not revoke them. An approval of a path S9 cannot pass
  (S8) is revoked only by an approved pull request that changes the
  path, or by rotating the key. A fence commit superseded by a later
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
  acceptance, so this ADR's `protect` over `scripts/audit` never becomes a
  zone in a consumer's `node_modules`.
- **Discarded commits count**: a commit dropped by `-s ours` still needs a
  basis in CI. So does a commit already landed by a squash merge: a branch
  continued after its own pull request was squashed carries the old
  unallowed commits and the stale approval into `b..h`, and is refused
  once it changes one of those paths again. The
  landed commit is named — a message only; the refusal rests on the
  commits in `b..h` — by tree: walking `b`'s first-parent line down to, and
  without, the oldest commit on it that the range grew from, a step whose
  tree equals the tree of a commit `T` in `b..h` (the latest such) marks
  `T` as landed — patch ids do not match a squash. A warning of the
  review, and `waypost scope audit` after its refusals, then name `T` and
  the way on that survives an "update branch" merge, printed with full ids
  and one placeholder: `git switch -c <new> <full id of the base tip>`
  and `git cherry-pick --empty=drop` (git ≥ 2.45) of the commits of `b..h`
  not below `T`, oldest first, but for merges, commits that change nothing
  — an empty one stops a cherry-pick — and every commit carrying a
  `Waypost-Scope-*` trailer; the owner then re-signs or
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
  closure is installed and run, on a hosted runner only; the guarantee
  for the audit's honesty is the owner's reading of every changed byte of
  it at each pin, and of all of it at the first pin — written largely by
  agents before the preconditions held. A dishonest closure could pass a
  bad pull request or render a misleading review; it never runs beside
  the owner's key. The zone over `scripts/audit` in Waypost only adds an
  approval per path at merge time. The runner's git
  (plumbing, `interpret-trailers`) and `node` are part of the program
  too, with lower bounds checked by `pin.mjs`.
- **Waypost's own development moves to the agent's account**
  (precondition 1): the owner runs no Waypost code — no `brief`,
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
- **The owner signs only after a run.** Signing needs the required
  check's run on `h` and `gh` access; there is no offline signature and no
  local `[y/N]` of Waypost's. The key's touch or passphrase is the only
  guard against drift; an agent holding the key can sign with plain `git
  commit-tree -S`, and only preconditions 1 and 2 prevent it. The review is
  read through the GitHub API, so GitHub, already trusted with the
  required check, is trusted with the review too.
- **A post-commit hook that commits on top** of Waypost's commit is taken
  for someone else's commit and not checked locally; CI decides.
- **Signatures count only in CI**, against the base's `allowed_signers`;
  `waypost commit` and the hook do not verify them. `waypost scope audit
  --keys` does, for whoever runs it, and that binds nobody.
- **Unicode version**: the single-line set and the fold follow the Unicode
  data of the running `node`, which the audit does not pin; a new version
  may move a code point in or out (CI decides). Paths holding a variation
  selector, a no-break or ideographic space are protected only through a
  parent entry, and paths with a ZWNJ through an entry without it, which
  the fold joins.
- **Version skew**: the local `waypost` verdict and the pinned CI commit
  may disagree; CI decides. The owner's review is rendered by CI's own
  code.
- **Adoption** is unchecked only for its own first merge, which the
  owner builds and reads; from the first base holding the pin, the
  workflows and `.github/waypost` are the audit's own zone.
- **A broken state fails closed** (§3): until the recovery ADR ("Scope audit recovery: break-glass, and re-adoption when the hold's record breaks", proposed) is
  accepted, the recipe's kind stops every owner form for good — no S9
  content, no approval — and the agent's pull requests that need no
  approval still merge unless a chain binds, which keeps the hold on and
  stops them too; GitHub's kind (an audit that cannot run) stops
  every merge. A changed ruleset after adoption is such a state, so the
  owner changes the three rulesets only before adoption or with the
  recovery ADR. It is a stall, not a bypass; the agent cannot cause the
  recipe's kind — it reorders no line a check reads, and rotates a key
  only by landing an abandoned owner chain that drops one (§3) —
  and GitHub's only by exhausting a private repository's
  Actions minutes or storage. Approvals depend on the three rulesets'
  `updated_at`, so a change GitHub makes on its own side stops them
  until the recovery ADR (open question 2). Recovery is split out so that it can be shown live before it is
  trusted; Waypost decides it before its own adoption.
- **Owner keys**: `allowed_signers` changes only through S9 content the
  merge form lands, signed by a key
  already in it, so the owner keeps two (a spare hardware key apart),
  each as a key line of the closed form (§3) — a raw `.pub` pasted in
  is refused, not silently inert; a key leaves for good once a release
  rotates it, so the owner publishes a new key on GitHub only after it
  is in `allowed_signers`; a new clone rotates every key whose
  signature verifies on a recipe commit it can reach (S6) and signs
  with a new key, so an owner with one key keeps a spare that signed
  nothing, and signs no commit by hand with a key kept for later; keys
  may be shared between repositories, since every signature names its
  repository's id (§3); the audit removed whole rotates every key it held, the spare included;
  losing every key is a broken state, left to the recovery ADR.
- **Two signature headers from git itself**: with
  `extensions.compatObjectFormat` git, by its source, writes one for each
  object format, which is no signature here. The recipe says so before any
  push (S8); a commit signed by hand is read as unsigned. Such a repository
  is not supported.
- **The hold** stops every merge but the owner's while it is active:
  each adoption and each S9 pauses the agent's
  merges, not its work.
- **A retargeted merge** (residual): the agent's App may retarget the
  owner's pull request between the merge form's read and its PUT; the
  owner's merge then lands on an agent's branch, joining its workflow
  files with the owner's in a tree nobody checked against precondition
  4, which that push runs. The recipe reports it with the merge's id,
  and the owner checks those runs (S8). Retargeting onto another
  approval branch breaks that chain too, and repeated retargeting only
  delays the owner: a denial of service, not a bypass. So is a pull
  request the agent's App closes, opens as a draft from the owner's
  branch or turns into one: the recipe refuses, naming Ready for review
  or the closed request, and the owner closes the agent's draft — the
  recipe then opens its own — or suspends the App's installation while
  merging.
- **Third-party Apps** are in effect excluded: their device flow and
  callback are the vendor's to set, not the owner's, so on this
  repository only Apps the owner registers remain.
- **Bots**: a Dependabot pull request updating a workflow cannot be
  approved in place (`push=no`, not a fork), and its branch runs its
  changed workflows before any review, read-only only by precondition
  4's checklist; the owner rebuilds the change through S9. Renovate,
  holding no Workflows right, opens no such pull request; a hosted
  Renovate is given up.
- **Copilot**: Copilot's roles and instructions under `.github/` lie
  outside the audit's own zone and in no zone by this ADR, so
  regenerating them needs no approval; instructions are not a control
  (precondition 1). Coding agents on GitHub stay off, the price of
  keeping workflow files on their branches out of the agent's reach;
  code scanning runs as advanced setup only, and since precondition 4
  leaves pull request runs without `security-events: write`, it reports
  on the default branch, not on pull requests.
- **Locally**, without the hook, plain git is caught only by the required
  check; without branch protection, not at all.
- **GitHub behaviour is partly unverified** (open question 2).
- A committed fixture under `adr/` with `protect` is a live zone.

**What changes in code / process**:
- New `scope.mjs` (the local bases and verdict, `scope check`, `scope
  audit`) and `commit-scope.mjs` (what `commit` and `merge` ask of it);
  later `hooks.mjs`. The fold, the prefix match, the strict reader, the
  rule and the single-line set are in the closure.
- `commit.mjs`: with zones only — evaluation of the tree each commit mode
  will commit before `git commit`, a tree, parent and trailer check after it
  with the reported id resolved and compared with `HEAD`, `--git-path` merge
  state, the assembled-message trailer check with an isolated parser and a
  stricter append in `composeMessage`, `Waypost-Story` from the claim; `merge`
  forwards flags, tries itself out with `--dry-run` and never suggests
  `git merge --abort`; `waypost log` gains `--no-show-signature`.
- `doctor.mjs`: the zone and scope checks of §5.
- `commit.mjs`: with zones, `git commit` runs without the helper's
  20-second timeout (a long hook) and with an explicit `maxBuffer`.
- `scripts/audit/`: `scope-audit.mjs`, `pin.mjs`, `recipes/` (the signing
  recipe and the digest recipe for sh and PowerShell, and the shared vectors)
  and the closure's modules of §3, the scalar step of
  `lib-frontmatter.mjs` among them, imported from there by the CLI. A story of its own, in
  epic WP-26 "Scope and protected zones", implements `scope-audit.yml` (R1–R6) and the recipes (S1–S12) as code,
  with a test per invariant and the live runbook on macOS, Linux and the
  Windows VM, before acceptance; the pin-upgrade
  review with the closure diff, the inventory and the size budget; the
  closure rules as a lint in `tests/`; a test that no copy of the rule
  exists outside the closure; a test comparing `pin.mjs`'s fold with the
  main one.
- This repository: `.github/waypost/allowed_signers` with the owner's key,
  added with `scope-audit.yml`, `.github/waypost/pin` and
  `.github/waypost/pin.mjs`; the agent's
  GitHub App with the allow-list of precondition 1, private, installed
  on this repository only, with device flow, callback URL and user
  authorization on install off; the tag ruleset and the
  `waypost-approval/**` branch ruleset of precondition 1, and its hold
  ruleset, disabled, with `update` and `deletion` and the owner's user
  in `pull_request` bypass; precondition 3's ruleset with the strict
  status check policy, a pull request required (no approval, every
  other requirement off, merge methods without rebase), force pushes
  and deletion blocked, no classic protection rule on the default, and the
  repository allowing merge commits and no rebase merges; every App on it registered as precondition 1 says;
  deputies within its
  allow-list, coding agents on GitHub off, code scanning's default setup
  off; every action pinned by SHA — before acceptance.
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
- `story-scope.mjs`, `bin/cli/artifacts.mjs`: `story scope add`.
- `doctor-scope.mjs`: `doctor`'s checks of zones and story scopes.
- `lib-frontmatter.mjs`: bracket-aware comment cut.
- `agents/reviewer.md`, `docs/cli-reference.md` (preconditions checklist,
  GitHub recipe with `hold open`, `hold release`, `hold abandon` and
  `unlock`, adoption, a broken state's refusal, approval, pin-upgrade
  review).
- This repository: `package.json` `files` with `docs` but without
  `docs/vault` and `docs/.waypost`; `scope-audit.yml`; read-only
  `permissions:`, `fetch-depth: 0`, actions pinned by SHA and a literal
  job name (today `node ${{ matrix.node }}`, which precondition 4
  forbids) in `ci.yml`, in the adoption commit — all before
  acceptance; the audit's own zone holds from adoption,
  this ADR's `protect` over `scripts/audit` from acceptance.
- ADR-0006 gains "Amended by" on acceptance.

## Open questions for the owner

1. Release order: the rule, `commit` and `scope check`; then the required
   check after question 2; then the hook?
2. Verify on a throwaway repository: whether a personal-account
   repository on GitHub Free can hold an Actions event policy at all
   (without one, the audit cannot run there after 2026-12-02), whether
   one policy can allow `pull_request_target` for one workflow path only,
   who may change it (admin only, never the App), and how a blocked run
   shows on a required check; that a re-run of `pull_request_target`
   executes the workflow file at its original `GITHUB_SHA`; whether
   GitHub Enterprise Server takes the workflow from the default branch
   as github.com does since 2025-12-08 (the owner's recipe is for
   github.com alone, S5); whether a ruleset can require
   `scope-audit` before its first run; that a `pull_request_target` check run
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
   deployment or a deployment status created by any App at a fork
   head's, a branch's or a dangling commit's SHA runs that commit's
   workflow with the base's token; whether Copilot's approval of
   workflow runs also holds runs that other actors start on its branch,
   and whether a ruleset restricting `.github/workflows/**` to the owner
   exists on this plan (only then may a coding agent on GitHub be on);
   that an active ruleset restricting updates of the default branch,
   with the owner alone in bypass, refuses merges as well as pushes — by
   an App, by a token minted before it was made active, by a workflow's
   `GITHUB_TOKEN`, by auto-merge, including auto-merge the owner enabled
   — while the owner merges past it through the REST merge with `sha`
   and through the web interface's bypass, in the mode precondition 1
   names, and a separate ruleset still requires the audit for them;
   whether a role-based bypass also applies to a user access token of
   an App acting for an admin, and whether user bypass exists on this
   plan; which owner token reads a ruleset's `bypass_actors` (a
   fine-grained token with Administration read, or only a classic one),
   and whether a private repository's ruleset, once the plan drops to
   Free, still reads `enforcement` `active` while it is not enforced;
   whether the synchronous merge endpoint stays supported beside
   `merge-async`, and whether the agent can make the owner's pull
   request part of a stack that endpoint refuses; whether the default
   branch stays undeletable through the hold's own `deletion` rule
   whatever the audit's ruleset reads;
   whether Dependabot accepts
   `updates: []`; whether a ruleset's own `updated_at` moves with every
   change, its enforcement included, and never without one — a default
   GitHub changes on its side included; whether the audit's
   `pull_request` rule refuses a `git push` and a `PATCH git/refs` by an
   App of the head of an open pull request with a green run (GitHub
   documents that such a push passes; the rule no longer depends on it,
   §3), and lets the merge form's PUT pass; whether
   `branches/<default>/protection` answers an unprotected branch with
   the message `Branch not protected`; what continuity by `updated_at`
   cannot see — a plan dropped to Free, rules at an organization's
   level;
   whether GitHub's workflow execution protections (generally available
   2026-09-17) could replace part of precondition 4's checklist, forbid
   the agent's App `repository_dispatch`, `release` and `issue_comment`
   runs, and how they treat re-runs; that a tag ruleset also governs
   tags created through the Releases API; that a job with no `name:`
   reports its id as the check name, and whether required-check names
   match case-sensitively; how artifacts of several attempts of one run
   are listed and which `gh run download -n` takes, how artifact storage
   counts against a private repository's quota, and that GitHub's
   receive-side fsck keeps out objects a `fetch.fsckObjects` would then
   refuse, a commit with its `gpgsig` header before `tree` among them,
   though the recipe rests on its own form check (S8), not on it; that a `git fetch --depth=1` by a full commit
   id of Waypost's repository succeeds from a runner, and whether
   `Fryva/waypost` stays public (otherwise anonymous fetches from other
   projects fail, and Waypost's own audit needs a token bound to that
   URL); whether a tag ruleset's `**` target matches every tag; whether a
   fine-grained token can push a tag named like the default branch;
   whether GitHub keeps one open pull request per head and base when a
   base is changed or a request reopened, whether the REST merge
   refuses a draft, and whether an App with Pull requests write can
   turn another's pull request into a draft. GitHub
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

Automated, in `tests/scope-*.test.mjs`, each with its expected outcome
(items marked "on Windows" are skipped elsewhere and run on the Windows VM
from the live runbook, since CI runs only `ubuntu-latest`):

- **No zones**: a repository without candidates — `waypost commit` and
  `waypost merge` produce the same commits, trailers, hooks and index as
  before; `doctor`'s existing collision findings unchanged.
- **Zones**: inside, outside, protected, allowed (epic, story); overlapping
  zones need both; zones of two vaults over one path; prefix at a segment
  boundary (`src/auth` covers `src/auth/x`, not `src/authx`); a vault at the
  repository root (`adr/x.md`) is a candidate; exempt paths from the base's
  vaults, and a new candidate in the range exempts nothing; a draft landed
  beside a protected `src/api/graph.md`, then an edit of that file —
  refused, under a fence signature for another ADR too; index README
  prose under a zone — refused; a `protect:` example in a body — not a
  candidate; a zone inside a submodule — `doctor` warns.
- **Reader**: missing `type`, duplicate key in the `protect` JSON, an entry
  with `*`, `?`, `[`, `..`, a leading, trailing or doubled `/` (`src/auth/`)
  — fail; `status: accepted # note`, `status: "accepted"`, `status: "accepted"
  x`, `status: 'accepted' # x` and a tab before `#` — the reader and `doctor`
  agree on each; a missing `why` — a `doctor` issue, the zone still active;
  a candidate one byte over 1 MiB — unreadable, its signed removal
  passing; a file of that size without `protect` — no candidate.
- **Fences**: repairing an unreadable accepted candidate with one fence
  commit — accepted; editing or deleting a `proposed` candidate — needs
  nothing; making a `proposed` candidate unreadable — refused; a fence
  review over a candidate the head made unreadable — a `repair` line and
  no signing line; over one the base could not read either, changed and
  `still unreadable` — a signing line; an agent's edit of an ADR body after a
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
  trailers; a commit subject shaped like a trailer — not a trailer, after a
  blank line too; a tree with a name holding `/`, a name twice or its
  entries out of order, or a file entry naming a tree, at the head, since
  undone or brought back from history the base has left behind — refused
  in the range that adds it; a commit the base holds, dated ahead — not of
  the range; one out of order in a base older than the audit — every
  change in it seen; `.git/info/grafts` and a forged commit-graph file —
  ignored; a shallow clone — refused for a side branch or a freshness
  check, `c^1..c` judged.
- **Approval flow**: an agent's plain-git commit — the run red, its
  artifact carrying the review and an `approve` signing line; the recipe
  on that run, then the approval pushed to `waypost-approval/<id>` — the
  new run green; the owner's content through S9 — the same;
  a fetched agent branch needing a fence — a `fence` signing line, the
  recipe making the empty fence commit on `<h>`, never checking it out;
  a red run — its artifact uploaded, the verdict step red.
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
  commit; a commit with fence trailers but unsigned in CI, `X` not an
  ancestor of `b`, or a path outside the fence-commit paths — an ordinary
  commit under (i); a fence commit whose `X` is an ancestor of `b` off its
  first-parent line — a fence commit, judged by the freshness check.
- **Signers `C(q)`**: `L1` accepts a `proposed` candidate, an agent sets it
  back to `proposed` and widens `allow` — refused; then an empty `L2` that
  prints the widening — pass (`L2` decides); the agent returns it to the
  base's content instead — pass; `L1` loosens `F`, the agent restores `F`
  to the base, the owner's `L2` lists `F` `as the base has it`, the agent
  re-applies `L1`'s version — refused (`L2` is `L*`); the same after the
  base changes another candidate `L2` carries, so `L2` is stale — refused
  until re-signed, never satisfied through `L1`.
- **Decisions whole**: a signed move of `src/x` from `F` to `F2`, then `F2`
  returned to the base — refused; a signed supersede of `F` by a new `F2`,
  then `F2` deleted — refused; a signed acceptance of `P` over `src/x` that
  removes `src/x` from `F`, then `P` returned to `proposed` — refused; the
  whole decision returned to the base — pass; `as the base has it`, a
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
  classified "repaired"; the warnings repeated right before the signing
  line; a `why`, an `allow` entry, an ADR's file name and a reader's error
  that hold `"` and go on in the review's words — none ends its quotes; an
  `allow` of the story `nobody` — in quotes; a `why` of 900 KB over 80 zone files
  — cut, the review printed; a story named `WP-1/s (allowed)` — `(not
  allowed)` after its quotes; a zone over `adr/` with an empty `allow` and
  a fence that settles README prose — an `approves` line with the zone; an
  unreadable ADR deleted, or read again with `protect: []` — `lifted`; a
  path the owner's fence commit changed, in the approval after it — `by
  the fence commit <id>`, and once an agent's merge rewrote it, `(changed
  since)`.
- **Squash follow-up**: a branch continued after its pull request with an
  approval was squash-merged — before an "update branch" `refused behind`;
  after it, with no zone path changed since — pass; with one changed again
  — refused, the landed commit `T` found by tree and named with the
  `switch -c` plus `cherry-pick` way on, which applies cleanly; a commit
  on the fork point itself, or on a branch that never landed — not named;
  with an
  empty owner approval or fence commit after `T` — left out, not stopping
  the cherry-pick; a non-empty fence commit after `T` — left out, the owner
  re-signs; after it — pass.
- **What a fence review shows**: an agent's earlier commit adding an `allow` entry
  to a candidate, then a fence for another ADR — the agent's change is
  printed in the net diff; an agent's
  earlier edit of README prose under a zone over `adr/`, then a fence commit
  updating README's index rows — the prose change printed; a signing line
  whose `b` is not an ancestor of `h`, or not an ancestor of the
  default ref — the recipe refuses; an agent's earlier edit of an
  ADR body outside every zone of `B` — the full diff printed; a
  re-signature of a merged tree — an empty fence commit with the
  candidates it carries listed; an accepted ADR prepared whole by the
  agent (ADR, `adr/README.md`, views) and fence-signed — `doctor --vault`
  green on the approval pull request (the live runbook).
- **Owner-safe output** (the review): a candidate under a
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
  candidate's summary printed last, the noise file an `unshown` line that
  the recipe shows and asks about alone, never a truncated screen; an
  empty file added or deleted — a `file` line with no diff body; two files
  that differ and whose diff comes back empty — no answer, the check red;
  an approval review over a range with an unmet crossing or
  pin — "needs a fence signature" naming it, a `fence` signing line; a
  valid fence commit with its pins held plus an unallowed zone edit — an
  `approve` signing line, CI green after the approval.
- **Reader**: a zone entry `src/a\u{34f}uth`, `src/\u{2800}`, `"src/auth "`
  or an `allow` entry with a zero-width space — reader failure
  (fail-closed); `café-crème` and `議事録-2024` story ids — accepted.
- **Invariants R1–R6 and S1–S12**, each by a test of the implementation
  story and, where it needs GitHub or an OS, by the live runbook on
  macOS, Linux and the Windows VM:
  R1 — a header and a single signing line; `push` agreeing with the
  fold; a run with no readable pin or no fetched `B` — `W=-` or `b=-`,
  the refusal form, verdict `4`. R2 — `if-no-files-found: error`, a missing `end` refused; a
  review holding ESC, CR, a byte over 0x7E or NUL — replaced by a
  refusal, the check red. R3 — a pin `url` whose server answers with an
  ERR packet holding newlines and a forged signing line, a path holding
  a newline passed to git, an unhandled `JSON.parse` exception, an
  unhandled rejection, and a reader's error holding ESC and CR inside a
  fence review that is signed — none becomes a line of its own in the
  log or the artifact; a body, title or diff line holding
  `::add-mask::x`, `##[error]`, `***` or an ANSI sequence — no effect; a
  spawn without piped stdio — red in the lint. R4 — a verdict file
  missing, empty, holding `0\n0`, `00`, `0 `, `0` without LF, `256` or
  `512` — the check red. R5 — a pull request changing thousands of zone
  paths past 64 MiB — `refused size` alone, nothing uploaded past the limit. R6 — a
  re-run of a run whose `scope-audit.yml` has since changed on the
  default — red, and refused by the recipe. S1 — the installed recipe
  differing from `<W>:scripts/audit/recipes/` — found by the runbook's
  `cmp`. S2 — a look-alike run from the agent's own workflow, a run not
  `completed`, a later attempt, a header disagreeing with the run, a
  signing line disagreeing with the header — refused. S3 — no agent
  field printed while finding the run; two runs on one head — the
  highest id. S4 — `B`, `é` or an upper-case hex digit in a field, `run=`
  with a leading zero, a field `-` — refused under the owner's UTF-8
  locale. S5 —
  every failure path under `/bin/sh`, dash and bash, and PowerShell
  7.4 on Windows, a non-zero exit with no commit id printed; launched through zsh
  with a hostile `PATH` and `LESS=-R` — refused or correct. S6 — a fresh
  bare clone on macOS, Linux and Windows accepted by its snapshot, a
  changed key refused; a private repository fetched over https and a
  fork pushed with the configured helper. S7 — a branch named with
  U+009B `2J` or U+202E never printed; a pull request retargeted by the
  agent at its own branch — `<default>` still the repository's; a
  re-sign after "update branch" — the same approval branch. S8 — a long
  line of a file, a long `why` and a long file name padded so that rows of
  the screen read as `decides`, `verdict`, `sign` and `end`, in the
  review, in a file of an `unshown` line and in the lists of S9 and S11 —
  every such row bears the number of the line it goes on with, in a
  narrow window too, and under PowerShell; an `unshown` file whose size or
  digest differs — refused; `N` for one file — nothing signed; a review
  that says `refused pin` with `-` in its header — that reason named, not
  a value of the header; `verdict passed` — nothing to sign, success; `t`
  differing from `<h>^{tree}`, `b` not an ancestor of the default — refused;
  `push=yes` with a recheck that disagrees — no push; a repository pull
  request template holding an editor command — never used. S9 — content
  with an agent's `.gitattributes` `filter=lfs` and `.lfsconfig` in the
  base — no filter run, no request to the agent's host; the agent
  force-pushing the owner's approval branch — refused by the ruleset,
  and a run on another head refused by the expected `h`; the owner
  changing `ci.yml` through S9 — pushed, approved, merged and green; the
  same content after the default moved — rebuilt, never pushed on the
  old parent. S10 — a fork branch named `x'$(touch${IFS}PWNED)'`, with
  U+009B or holding `"` — the sentinel absent, nothing of the name
  printed, the push to the exact branch without force; an organization's
  fork — the bundle fast-forwarded, the signature kept. S11 — a closure
  path holding ESC listed quoted; the digest recipe and `pin.mjs` over
  Waypost's closure — the same `D`, never the empty-input hash. S12 — a
  re-run by the agent's App — refused by GitHub.
  And across them: a pin upgrade landing between the run and the
  signature — refused, "render again" (S2); a run whose `wf` is not in
  the fetched history, or is in the head's history but not an ancestor
  of `B` — red (R6); owner content that changes a workflow
  and crosses a fence — the fence and the approval on it both pushed
  (S8); a fork head with differing workflows — the fork form, a
  same-repository one — no push and no fork form (S8, S10); an
  `allowed_signers` change landing between the run and the signature —
  refused, "render again" (S2); an installed recipe older than the pin's
  `W`, or a `W` not in the scratch repository — warned (S2); a closure
  killed mid-render or exiting 137 — the refusal form, verdict `4` (R4);
  an abandoned signed owner chain merged by the agent into its own —
  green while its paths are unchanged on the base (the residual), red
  after the revocation of S9 — red already after a path the chain added
  appears on the base, and a chain with a fence commit red after one of
  its candidates changes, a fence commit's `adr/README.md` revoked by
  its change whether or not a zone covers it, an added workflow file
  revoked by adding it inert and removing it (S9); the hold active from before the content form reads the tip to after the
  merge, and under it a merge or push by the agent's App, by a token
  minted before it, by a workflow's token and by a deputy — refused
  (S9); the recipe with the hold disabled, retargeted, given another
  rule, `update_allows_fetch_and_merge` on, or another bypass actor or
  mode — refused before the content form reads the tip, a push of owner content, each
  signature over it and the merge form, while an approval of an agent's
  pull request and the fork form pass with the hold disabled (S6); the
  merge form with the audit's ruleset disabled, not strict, with a
  bypass actor or another check, or with merge commits off — refused
  (S6); the merge form on a pull request whose head is the chain's top
  plus an agent's commit, on a head ref other than
  `waypost-approval/<root>`, and on a base the default has moved past —
  refused before the PUT; a head that is the signature over `<root>` —
  merged with `sha=<top>`; a base retargeted between the read and the
  PUT — refused after it; a PUT that times out — read again before any
  retry; a default tip the window is not kept up to — a broken state,
  and a squash merge in an S9 window under the audit's unchanged
  ruleset — kept (S8); the
  adoption merged through the merge form with the audit's ruleset
  lacking its required check, and that form for a second merge or
  outside adoption's window — refused; files planted by the agent under `.github/waypost/` before
  adoption, a name carrying ESC or OSC 52 among them, `.github/waypost`
  planted as a file or a symlink, and a planted Dependabot
  configuration — removed by adoption's content and never printed by
  name; either ruleset targeting another branch or excluding
  the default — refused (S6); a fence commit and an approval on
  `<root>` merged with `sha=` the approval — refused; a default moved
  under the hold while the window stays kept up to it — a refusal and a
  rebuild, otherwise — a broken state; a
  retargeted merge reported with its id; an owner merge recognised from
  git objects alone, whoever merged it, a plain merge of an abandoned
  chain built on an older base — not one, and an agent's `commit-tree
  <root>^{tree} -p <root>^1 -p <root>` wrapped in an empty merge — one
  by the definition, rotating no key, since rotations come only from
  the merges the merge form recorded and released trees; before a
  released adoption, a key the agent put in the tip a release record
  holds and removed before `hold open` — not rotated; an approval of an agent's
  pull request, open or closed — no chain of the owner's, never
  blocking `hold release`; `hold release` refused while an owner chain
  binds — one found only on GitHub, its branch deleted, included —
  while a ruleset `updated_at` the window recorded changed beyond the
  audit's two exceptions, while the audit's ruleset is off or differs,
  while an adoption window's `B` is off the fresh tip's first-parent line
  (an ancestor that is not on it included), and while the window is not
  kept up to the fresh tip (S8); an agent's fast-forward push of a merge
  whose first parent is older than `B` in an S9 window with the hold off
  — kept, `release` passing;
  an S9 window with an owner merge removing the audit whole, the
  requirement then removed — kept up to that merge, `release` passing
  and rotating every key the removed `allowed_signers` held; the
  removal's content refused by the merge form while `hold scan` finds
  another binding chain; the audit removed whole and adopted again —
  the old key refused by setup as rotated, an old chain binding nothing
  and its approval refused under the new key; `hold open` refused while a
  window is open, with the hold inactive, without a release record,
  and when the audit's or the approval ruleset's `updated_at` differs
  from it; a ruleset untouched for more than 180 days — no refusal;
  a forgotten `release` with agent merges after it in an S9 window, the
  audit's ruleset unchanged — kept, `release` passes, and in an
  adoption window — a broken state;
  adoption's window on an unmoved tip closed by `release`; adoption put off after
  agent merges — `hold abandon` and a fresh adoption window on the
  moved tip; `hold abandon` refused once the release record holds an
  adoption merge and without a release record, and, while a chain
  binds, passing with that chain's keys rotated, then setup run again in
  the same clone replacing a rotated setup's key and refusing a rotated
  one as the new;
  owner content signed by a key outside the key set, or with a PGP
  signature — refused before the PUT; adoption over an
  `allowed_signers` the agent planted — verified under setup's key; a
  root with no approval or fence signature — not binding `release`; a
  chain whose current-key approval sits below a rotated-key top —
  binding; a chain merged by an owner merge, and one revoked by S9 —
  binding nothing, with no count kept; a chain one of whose paths the
  base changed and another not — still binding, on the safe side even
  where the rule would take none of its signatures; for random chains
  and bases, binding false implies the rule refuses every use of the
  chain's signatures; a rotated key added
  back by an agent's pull request — its approval refused; a rotated
  key whose base64 holds `/` or `+` — its ref name valid;
  `.github` planted as a file — removed by adoption's clean-up; a
  commit with a PGP signature in `gpgsig` and a header claiming owner
  content, its key in the owner's keyring — refused, by the recipe and
  by CI; in a SHA-256 repository an SSH signature in `gpgsig-sha256` —
  accepted, and an SSH `gpgsig` beside a PGP `gpgsig-sha256`, or two
  signature headers in either format — refused, by CI, the recipe's
  clone being SHA-1 alone; a reftable clone — refused in its fixed
  words, `refs migrate --ref-format=files` and the same way again
  named, a clone left at `core.repositoryformatversion` 1 with no
  extension, as a partial fetch leaves it — refused, setting it to 0
  named, and accepted after it; an extension git does not know —
  refused, the `--file` command named and working, a SHA-256
  one — refused, New in a fresh directory named, in Moved the new
  clone named, never `--unset-all`; `release` with the audit's ruleset disabled — refused; S9
  content as an adoption window's first merge — refused for want of
  the mark, and an older adoption root on the same parent — refused as
  not the window's, an older root of the same window included; a
  resumption finding that older root's branch, or an abandoned
  window's root with the tree it would build on an unmoved tip —
  passing it over and building another; a kill after appending the
  root and before the push — its branch pushed by the next run once
  the workflow files are shown again, and between the push and `gh pr
  create` — its pull request opened, or the open one taken; the first
  owner pull request after an adoption merge, killed before `gh pr
  create` — finished with no root appended, `hold release` passing,
  and the same in an S9 window — the window left in its form; an
  agent's pull request from the owner's branch into another base, a
  retargeted owner pull request and a fork's of the same branch name —
  passed over, the owner's opened; a draft one into the default, and
  a draft at the merge form — refused, naming Ready for review; two
  candidate branches for other content — the first by full id taken; a
  window's root recorded, then a move to a device whose
  `user.signingKey` differs — its branch pushed, no refusal; a root
  appended but never pushed, or pushed with no pull request — named as
  having none; `hold scan` before a stale `*.lock`, a configuration
  other than the snapshot or `extensions.refStorage=reftable` —
  refused, the hold left active, and with a `gh api` call failing — no
  answer, the hold left active; a `gh pr create` failing with nothing
  found on reading again — refused, not retried, naming the content
  form run again with the same files, and in S8 — refused, naming the
  form run again, which after `less` and the first `[y/N]` takes up
  the pushed branch over the same `h`, `t` and `b` and signs nothing
  anew, its pull request matched by the branch's tip, an approval or
  fence of an agent's head still no chain of the owner's, not listed as
  binding by `hold scan` nor blocking `hold release`; the same after a
  kill between the push and `gh pr create`, and with the branch named
  after a signature an "update branch" replaced; `N` at the first
  `[y/N]` or at the second, or a push gate refusing — the branch left
  untouched and every match named, the words saying its signature is
  already usable, the exit a refusal's, and `N` at the first `[y/N]`
  with a match on the default — said to be there, success; a signature the agent already merged, by a merge commit or
  by squash, with a pin upgrade the fresh tip now holds or without, the
  owner giving the agent's pull request — said to be on the default in
  S3, success, no artifact fetched, never sent to render again nor the
  form named again, and the same past the artifact's retention, after
  a fence, a run and an approval squashed together, and with the pull
  request beyond the endpoint's first 30; a `waypost-approval/` branch
  whose first-parent walk meets a one-parent commit changing the
  tree, or one from a
  fork — no early end; an "update branch" whose conflict the owner
  resolved on GitHub — its merge walked, on the default;
  `merge-base` exiting 128 in S3 — refused; a retired clone — refused
  before any early end; under PowerShell a head not on the default,
  `merge-base` exiting 1 — a no, never PowerShell's exception, and
  `verify-commit` exiting 1 on a foreign or no signature — a no, a fork
  head with the recipe's subject and a bad signature passed over by
  setup's scan, `check-novalidate` exiting 255; a `git.exe` in the
  directory the recipe is launched from (on Windows) — never run, the
  absolute path taken; a signature re-made after an owner's "update
  branch" on the approval branch and squashed — on the default in S3;
  a merged pull request from a deleted fork — no match, no refusal; a
  first-parent walk past 64 steps, or meeting a one-parent commit that
  changes the tree, an octopus, or a merge whose second parent is not
  on the default — no early end; `<k>` broken or removed after setup —
  `hold scan`, `hold release` and `hold abandon` cannot answer, the
  hold kept, the fixed vector's `verify-commit` not 0 and 1; under
  PowerShell `gh api …/protection` answering 404 — read, no exception,
  and in both recipes its stderr compared, a body with another
  `documentation_url` still read; a `<k>` that fails for ECDSA alone
  after setup, with an ECDSA key in the set — every form where none
  permits cannot answer, the merge form's removal of the audit
  included; `gpg.ssh.program` unset, a bare name or relative —
  refused, naming the form, and one beginning `~` or `%(` —
  refused, naming the expanded path, `:(optional)/…` — refused in its
  fixed words; an `[include]` in the recipe's own file — refused,
  naming it, an `[includeIf]` printed in lower case among them; a
  `gpg.ssh.program`, `gpg.minTrustLevel`, `user.signingKey`,
  `hook.<name>.command`, `core.sshCommand`, an
  `extensions.worktreeConfig` or a key repeated twice in the clone's
  own `config` — refused by the snapshot in New, Moved and Again,
  `--unset-all` named, and an existing `config.worktree` or
  `commondir`, or an entry in `hooks/` — refused, the file named, and
  no signature ever starting a program other than `<k>`; a `core.bare`
  twice in an existing directory — refused before `git init` runs;
  an `init.templateDir` in the recipe's own file — setup's scan
  unchanged; an owner's content rewrapped in a certificate of an
  agent's CA and approved as an agent's head — a none, the forms
  answering; an owner's content with its `gpgsig` header moved before
  `tree`, after a TAB continuation or with a NUL in its armour — a
  none; a signature between `tree` and `parent` — not owner content,
  by the recipe and by CI alike, as with every form above; a CR LF
  armour — a none, never a refusal an agent could push; an owner's commit with an `encoding` header and a
  message in that encoding, a `mergetag`, an empty message, a CR LF
  message or a name outside ASCII — in git's own form and verifying; one
  not in UTF-8 that names no encoding, signed by a git from 2.45 — not
  verifying: a none in the recipes, no answer in the closure; `cmp` missing or exiting 2,
  or the rebuilding failing, before or during the readings — the form
  not answering, never a none; an identity not in UTF-8 in the
  recipe's own file — the fresh signature refused before any push;
  a `<k>` from OpenSSH 8.6 with an agent's commit signed by its own
  key — the control refusing, OpenSSH 8.7 named, never a lasting no
  answer; `check-novalidate` printing two lines or exiting 2 — no
  answer; `check-novalidate` printing a bare key outside the
  set — a none, printing nothing — no answer; `verify-commit` 1 twice
  and `check-novalidate` 255 twice on a valid commit — a none, the
  named residual; `remote.origin.url` twice in the clone's `config` —
  refused before setup writes it, naming the key and `--unset-all`;
  `-c user.signingKey` given a key line — never, a path always;
  an `init.templateDir`, `init.defaultObjectFormat=sha256` or
  `gpg.ssh.revocationFile` in the recipe's own file — the readings
  unchanged; a signed commit with `badTimezone` — copied and read; a
  commit whose bytes in the clone give another id — refused, not
  none; a valid signature failing `verify-commit` twice — no answer; a control passing
  before the readings and failing after them — no answer, nothing
  written; a vector answering 1 and then 0 — the form answering; a
  name taken under PowerShell's `CreateNew` — another drawn, a full
  disk — refused after no retry; `GODEBUG`
  inherited — unset; a `<k>` broken for a
  type no key read holds — the forms answering; a fake `<k>` exiting
  255 and then 0 on a commit — rotated, 255 twice — passed over, in
  both recipes, and `verify-commit` exiting 1 and then 0 in a hold
  form — binding; `DEBUG=1` inherited — unset, the 404 still read; a
  `<k>` answering 1 to a bad signature —
  refused by the proof; S9 run from a private working directory —
  `hash-object` still resolving against the owner's directory; a
  relative `--from` — made absolute first;
  `ssh-keygen` on `PATH` other than `<k>` — never started; a `git.cmd`
  earlier on `PATH` — refused; `check-novalidate` exiting other than 0
  or 255 — refused; a pull
  request merged into a branch other than the default, or a
  `waypost-approval/` pull request merged into one — not on the
  default; two matching branches, one merged — on the default; two
  open — the first by full id taken, one tip on two branches — the
  first by name; over owner content a signature on a branch other than
  `waypost-approval/<root>` — not taken up; a head whose
  `allowed_signers` differs from the fresh tip's — refused before
  `less`, saying only S9 content changes it, never update branch; a
  pin upgrade with a stale `pin.mjs` — refused, saying it changes only
  with its pin as `<W>`'s copy; a `W` not taken — refused, naming the
  pin review; one tip on two branches, one with an open pull request —
  that one taken, both open — the first by name; one
  adding a rotated key back, differing otherwise too — refused before
  `less`, naming the key's fingerprint first; a key rotated on the
  default after the render — render again (S2);
  an agent's pull request from the owner's branch into the default, not
  a draft — taken; one the agent opens between the push and `gh pr
  create` — taken, or, a draft, refused naming Ready for review; `hold
  release` with adoption put off and `hold abandon` with two roots
  built — every root's pull request named to close; content built on a tip the window is not kept up to
  — refused; content keeping `scope-audit.yml` or `pin` with an
  `allowed_signers` missing, holding no key line, or holding a raw
  `.pub`, options or CRLF — refused; content removing all four files —
  the audit removed whole; a tag ruleset changed within a window —
  `release` refused, and between windows — `hold open` refused; each
  broken state (§3): an owner's web merge in an adoption window, a
  force push past `B`, a release record's tip not an ancestor, a ruleset
  changed, no release record, every key lost — the window forms and
  the approval and fork forms refused in fixed words, `hold scan`
  answering, the hold kept active while it finds a binding chain;
  `hold abandon` with no window, and after an adoption merge whose
  first run is red, the audit's ruleset returned to the form without
  its check, setup's tip check skipped — passing; refused while the
  approval or tag ruleset differs from the record, and passing with
  `--tags-checked`; a fork's pull request head carrying a commit with
  a recipe subject signed with `ssh-dss` — passed over, a new clone's
  setup passing; one signed under a certificate of each type of the
  closed list, `sk-` ones included, or an owner's signature rewrapped
  in a certificate of the agent's CA — the subject key rotated by its
  fingerprint, setup passing; one under
  `ssh-mldsa44-ed25519-cert-v01@openssh.com` — passed over; owner
  content whose `Waypost-Scope-Repository` names another repository —
  no exception of precondition 2, no owner merge, no chain; the
  repository's id differing from the release record's — a broken
  state, `hold open`, `hold release`, `hold abandon`, the merge,
  content, approval and fork forms refusing, the refusal naming, from
  the release record, a new clone (New) before a released adoption —
  set up after the owner's web merge removing the audit — and the
  recovery ADR after one; setup run again not rewriting it, and `--from`
  after the repository was re-created refusing rather than taking the
  new id; a rotation written on the Windows VM — read on macOS
  after `--from`; a `refs/waypost/rotated/*` blob holding CR LF or a
  key line — refused; a certificate as
  `user.signingKey` — refused by every way of setup; a recipe commit
  the owner signed in another repository, copied into a pull request —
  passed over, naming another repository's id, no key rotated; `setup
  --from` into a clone that has a ref under
  `refs/waypost/`, or while the old clone holds its lock — refused, and
  the old clone retired, every form there refusing; setup run again
  with a window open — the configuration and the setup record
  rewritten alone, setup's key taken from the window or the release
  record, a rotated `user.signingKey` refused, the record standing or
  lost, and setup saying whether it is the window's setup's key;
  adoption content built under another key than the window's, a move
  between `hold open` and the root included — refused, naming `hold
  abandon` and then setup run again; `hold open` of an adoption window
  with setup's key rotated or not `user.signingKey` — refused, naming
  setup run again; `user.signingKey` a private key's path, a `.pub`
  path as GitHub writes it, a public key file without the suffix
  beside another key's `.pub`, a `.pub` whose first line is a comment,
  or `~/…` — the key git signs with taken, its fingerprint from that
  line, and a `.pub` in CR LF, with a comment or without, and a PEM
  private key's path taken the same way by both recipes; a `.pub`
  missing beside a private path, a relative path, or a `key::` or
  literal value — refused, naming the path form; an RFC 4716 `.pub`,
  fields parted by a tab, and a value beginning `:(` — refused; on
  Windows `C:/…` and `\\server\share\…` — taken, and `/…`, `\…`, `C:x`,
  `/c/…`, `\\?\C:\…`, `\\.\…` and `//server/…` — refused, naming
  `C:/…`, or `\\server\share\…` for `//server/…`; a `.pub` with a
  UTF-8 byte-order mark, in UTF-16 with a mark or without, or with a
  NUL before one key line and another key line after — refused by
  both recipes, naming the encoding; a `.pub` without a final LF —
  taken by both; a `.pub` that is itself a private key — refused; a
  private key's path whose `.pub` beside holds a byte-order mark or a
  NUL — refused, no byte of the private key written; a private key
  with a NUL in its first line or past it, or in UTF-16 without a mark
  — refused by both recipes, naming the encoding, no byte of it
  written; a named private key with a mark, or outside the list —
  refused, no byte of it written; `user.signingKey` naming `/dev/zero`,
  a FIFO or a directory — refused before any read, and a private key
  whose `.pub` beside is one — refused before the `.pub` is read, each
  saying it is not a regular file (in sh; on Windows `C:/…/CON`,
  `C:/…/NUL`, `C:/…/CONIN$`, a directory, a broken link and a link to
  a directory, each in the same words and never .NET's message, a
  `[x]` in the key's directory taken literally, a key file over 65 536
  bytes refused); the PowerShell recipe under `pwsh` on macOS or Linux
  — refused at its entry point, naming the sh recipe, its functions
  run by CI's `pwsh` on the shared vectors that open no file; a
  symbolic link to a regular key — followed, taken; the signing probe
  failing to sign, and not verifying under the key read through `<k>`
  — two refusals in fixed words naming their causes, nothing recorded,
  each after the warning line, and a `.sig` standing beside the message
  never possible; a setup record in a version the recipe does not
  list — the refusal naming both a newer recipe and `git -C <clone>
  update-ref -d refs/waypost-setup` with setup again, after which
  setup's key is taken from the adoption window, else the release
  record's last adoption merge, else, before any adoption, from
  `user.signingKey` — a changed `user.signingKey` never taken after an
  adoption; a private key's header in
  CR LF — read as in LF; an `include.path` or an `includeIf` in the clone's
  config — refused; setup run again after the audit removed
  whole — setup's key replaced and the audit adopted again in the same
  clone with the rulesets kept; a new clone after adoption — refused, under any
  owner key, naming `--from` and set-up-again; a new clone — the key of
  each recipe commit's verifying signature reachable from the base
  repository's approval branches, pull request heads (a fork's
  included) and default tip rotated, below an "update branch" merge
  too; a commit an agent typed with a recipe subject and a forged or
  transplanted owner signature — passed over, rotating nothing; a spare
  key that signed nothing — not rotated; setup's proof of
  `print-pubkey` on the recipe's fixed vectors — passing on OpenSSH 8.7 or later for every type of the
  closed list, `sk-` included, and under a certificate of each,
  printing the certificate's line, a vector over another message printing
  nothing with exit 255, a `<k>` answering 1 there refused, and refused on an `ssh-keygen` before 8.7, as some Windows
  releases ship (the VM's version recorded), which ignores
  `-O print-pubkey`, on a build without
  OpenSSL, which cannot verify RSA or ECDSA, and for a reading without
  `-q`, whose "Good" line comes first; a verifying signature printing
  no line, two, or a line not `<token> <base64>` — refused; `setup
  --from` after a released adoption —
  passing, the old clone retired; `--from` from a retired clone —
  refused; a run in the old clone between `--from`'s lock and its
  retirement — refused by the lock; two `--from` into one clone at once
  — the second refused by `refs/waypost-move/lock`; `--from` from a
  clone without a release record, from one mid-move, or from itself —
  refused; any other form in a clone with `refs/waypost-move/` —
  refused; `hold scan` in a clone mid-move — answering; a
  `user.signingKey` the source rotated — refused before the source's
  lock is taken, and a repository id differing from the source's
  release record — refused before the source is retired; a source
  whose `transfer.hideRefs` or `uploadpack.hideRefs` hides
  `refs/waypost/rotated` — the import differing from the source's
  `for-each-ref`, refused before the source is retired; a run that
  wrote in the source after an `unlock` there, between the import and
  the retirement — the retirement failing on the nonce and applying
  nothing; a kill inside the retirement — `retired` beside the lock,
  inert, the next run going on; a kill after the retirement and
  before `checked` — `--from` run again fetching and comparing the
  import again; the source deleted after its retirement and before
  `checked` — refused, naming the source and quoting git, the import
  kept, a clone lost (§3); the new clone deleted after the retirement —
  every form in the source refusing, naming the clone its nonce
  records, a clone lost (§3); a refusal of `--from` after the
  retirement — saying the new clone holds the only copy; a move
  abandoned after the retirement — `unlock` in the source refusing,
  naming the new clone, which is kept, and with `retired` standing
  beside the nonce's lock — refusing all the same; a move abandoned before it —
  `unlock` in the source dropping the nonce's lock, and git's lock
  files there, and saying the new clone may be deleted; `unlock` in the
  new clone mid-move — saying it is the new clone and may hold the only
  copy; a `--from` that cannot read the
  source — saying that, if it was retired, this clone holds the only
  copy; a kill inside the retirement's commit, `retired` standing
  beside git's lock files — resuming, the files left inert; a copy of
  the new clone resumed at another path — refused, naming the
  recorded one, and the clone renamed mid-move finishing once put back; a kill after `checked`, and after `moved-from`, with the source
  live, with it gone and with `--from` naming another path — finished
  without reading the source; a `checked` naming an older nonce —
  never counted, deleted by the next move; `--from` naming another
  source while the recorded one is live or retired for another nonce
  — starting over from it, the first source's lock left to `unlock`
  there, and while the recorded one is retired for this nonce or
  unreadable — refused; a source lacking a rotated key the standing
  import holds, whose release record's generation is lower than the
  import's, of the same generation with other bytes, or which holds the
  import's own release record without its window, with another kind,
  `B` or setup's key in it, or with merges or roots not beginning with
  the import's — refused before any start
  over, naming them; a window opened, a merge made, or a root built or
  rebuilt in the source after the import — passing; a new clone's
  record after `hold abandon`, generation 2 with time `none` — read;
  a window out of its form beside a readable record with no adoption
  merge — dropped by `hold abandon`; from the first change of form, a
  record in an earlier version — read, and written in the recipe's own
  at the next writing; a form line `<form> 01`, `<form> v2` or with a
  trailing space — a broken state; one in a version the recipe does
  not list — refused by every form, naming the version and those it
  reads, and by a move before the retirement; a setup record in such a
  version — the same refusal, never setup run again; `CLICOLOR_FORCE` set — no effect; a `Date` header out of its fixed form —
  refused; a `Date` line ending in CR — taken; two release record
  times — ordered alike by both recipes, equal ones included and
  `none` before any; a source after `hold abandon` with its tip
  unmoved, the import holding a window — passing on the next
  generation; a copy of the import's generation with other bytes, or
  lacking the import's root — refused; a window or release record
  without its form line, or with a field missing — a broken state,
  `hold scan` reading such a release record as none and `hold abandon`
  refusing it, and dropping such a window beside a readable record; the `--retire` probe answering 128 — refused, quoting
  git, and found through alternates — refused, naming them; a kill
  before the source's lock was taken — starting over with no question;
  a source whose lock another run holds — refused before the question,
  naming `unlock` there; a SIGKILL after the retirement's prepare —
  refused, naming the source and `unlock` in it, then starting over on
  the owner's `y`; a source whose lock the
  owner dropped and used since, or a copy put at the recorded path —
  the move starting over only on the owner's `y`; a kill inside each
  of the five last transactions — finished by the next run, setup's
  key taken from the moved state as the move's lock is deleted, a
  setup record there in a version the recipe does not list refused,
  and one lost or out of its form redone by the rest of setup,
  `moved-from` written once, alone, after every ref it names, and a
  ref differing from the import refused before the import is deleted;
  Again over a setup record in a version the recipe does not list —
  refused, and over one out of its form (`<form> 01`, a stray line, a
  field missing) — rewritten;
  a new move from a source holding `refs/waypost/retired` — refused,
  and `retired` never written over; a `user.signingKey` changed
  between attempts to one the import rotated — refused on resumption; a SIGKILL after `prepare` in
  any transaction of any form — the next run refusing, naming
  `unlock`, which removes the stale `*.lock` files, `packed-refs.new`
  — the refs packed by `git gc` — and `config.lock`,
  and the run then finishing, but for the retirement's (above); a fetch and a push in the signing clone
  — no ref written by either, the fresh tip and approval tips taken from
  `ls-remote` and fetched by id; an agent's branches
  `a/refs/heads/<default>` and `x/refs/heads/waypost-approval/y` —
  passed over by both recipes, never fetched, the fresh tip unchanged,
  and `refs/heads/way` U+00AD `post-approval/x` passed over by the
  PowerShell recipe too; a pull request from `x/waypost-approval/y`, or
  from a fork's `waypost-approval/y` — not a chain's head; an `é` in
  NFC against NFD and `a` U+00AD `b` against `ab` — unequal in both
  recipes; a PowerShell comparison operator in the recipe's text —
  failing its test, the recipe started under PowerShell 7.3 refusing
  to run, a missing `#Requires` failing the test, a hash table literal,
  `Sort-Object`, an alias such
  as `?` and `$i -lt [int]$n` in it too, and `[int]$i -lt [int]$n` and
  `OrdinalIgnoreCase` on an environment name passing; the owner answering `Y`, `yes`, ` y`
  or nothing, or `y` piped into the PowerShell recipe — no;
  the sh recipe under a Git for Windows started from a UNC path —
  refusing to run; setup run again — `remote.origin.url`
  rewritten, no refspec; a form run under `GIT_CONFIG_COUNT=1` setting
  `gc.auto`, under `GIT_CONFIG_PARAMETERS` or `GIT_NAMESPACE`, or on
  Windows `Git_Config_Parameters` — the variables removed, no effect; a
  system gitconfig with an `insteadOf` and a `refs/replace/` ref for the
  tip — no effect, `GIT_CONFIG_NOSYSTEM` and `GIT_NO_REPLACE_OBJECTS`
  set after the removal; `GIT_X-Y` under macOS's `/bin/sh` — refused
  before any `unset`, naming `env -u`, and dropped by dash; under a
  later bash passed on, never read by git — no effect; two names differing in case on
  Windows, and `GıT_CONFIG_PARAMETERS` with U+0131 — never reaching
  git; `GH_REPO` naming another repository, `GH_HOST` another host,
  and gh's configuration holding one other host only — no effect,
  every call naming github.com; `GH_TOKEN` or `GITHUB_TOKEN` of
  another account — removed, the owner's login used, and `Gh_Token` on
  Windows removed too; a gh signed in through `GH_TOKEN` alone —
  refused, naming `gh auth login`; `update-ref --stdin` writing `retired`
  over one standing — refused by `create` in both recipes; a clone made
  under `GIT_DEFAULT_REF_FORMAT=reftable` — files all the same, and a
  clone whose `extensions.refStorage` is `reftable` — refused; a
  failure before the retirement — `--from` run again after `unlock` in
  the new clone retiring the source and going on, or, once the
  source's lock was dropped too, starting over on the owner's `y`; a
  failure after it, with a window open in the source and without —
  `--from` run again completing the move, the window moved with it and
  setup already done; `--from` from a copy — the copy retired, the
  original live until `setup --retire <moved clone>` there, which
  retires it while its state equals the moved clone's `moved-from`,
  its state left in place; an original that moved on since the copy —
  `--retire` refused naming the refs that differ, and, once the moved
  clone has signed too, a broken state; a second move from the
  original after a move from its copy, or a copy of the new clone taken
  mid-move to the same path on another device and finished there — two
  live clones, named as the residual `--retire` alone removes; a clone
  retired by `--retire` — every form there refusing, naming the moved
  clone; `--retire` naming the clone it runs in, by any path to it, an
  alias included, a clone without `moved-from`, one with
  `refs/waypost-move/`, or a retired one — the middle clone after a
  move in two steps — refused, naming the clone its `retired` names; setup run again — under `refs/waypost/lock`, the setup record
  rewritten, never imported by a move; the setup record deleted, or
  its object missing — every form but setup's ways and `unlock`
  refusing, naming setup run again, which, with a window open, rewrites
  it and the configuration alone and replaces no key, and a resumption
  of `--from` redoing the rest of setup first; a setup record out of
  its form — refused alike by both recipes; a configuration changed on purpose — setup run again showing
  the difference and taking it on the owner's `y`; setup run
  again after a released
  adoption with a new `user.signingKey` the tip's `allowed_signers`
  holds — passing, its next signature verifying; an adoption merged
  with a red first run and its clone lost — the owner's web merge
  removing the four files, then a new clone's first release record;
  an agent merging an abandoned adoption root
  from `refs/pull/<n>/head` — on an unmoved base an owner merge, on a
  moved one none, releasing no adoption either way; after a released adoption, an
  agent's pull request dropping an owner key and adding it back,
  directly or through `-s ours`, and one adding a published key and
  removing it, its net change empty — no key rotated, no form refused;
  an agent's
  fast-forward push of `commit-tree <tip>^{tree} -p X -p <tip>` after
  an owner's revocation that added a path inert and removed it, and
  after an owner's revert — the revoked chain still not binding, the
  reverted approval still refused, the release record's tip still an
  ancestor, whatever GitHub answers the push; the audit's ruleset
  without the `pull_request` rule, with any of its listed parameters
  otherwise, without `allowed_merge_methods`, or allowing rebase merges
  — refused by S6; with `dismissal_restriction` or
  `require_extra_approval_for_unattributed_changes` set — taken; with
  a key the list does not name — refused naming it; `allowed_signers`
  churned by the agent before adoption, every public owner key planted
  at an adoption window's `B` — no key rotated; the audit removed whole
  — every key of the removed file rotated; an approved agent's pull
  request dropping a key from `allowed_signers`, or removing `pin`,
  `pin.mjs`, `scope-audit.yml` or `allowed_signers` — refused by the
  approval and fork forms, a pin upgrade replacing `pin` and `pin.mjs`
  — taken; a key removed by S9 content merged in the web interface in
  an S9 window — rotated at `release`; a key the release record's tip
  held and `B` lacks — rotated at `hold open`; an agent's pull request
  whose `allowed_signers` holds a raw `.pub`, CRLF, options or a quoted
  principal while an audit file stays — verdict `4` in its own run; a signature with a
  key the fresh tip's `allowed_signers` lacks — refused; for random
  chains and later bases that add keys, binding false still implying
  the rule's refusal; a hold
  without `deletion` — refused by S6; a keep ref already present —
  `hold open` passes; the window's `B` and the release record's tip kept through a
  force push and `gc --prune=now` by their `refs/waypost/keep/` refs;
  a clone moved by `setup --from` — no refusal, the old clone retired; the audit removed whole and `release` taking
  the form without the check after it; a run killed after a push — its
  content found and its pull request opened by the next run — and
  after a PUT — its merge read from GitHub; two runs at once — the
  second refused by the lock;
  classic branch protection on the default — refused by its 404
  message, and a 404 for want of right refused too (S6); a changed
  `waypost-approval/**` ruleset — refused (S6); S9 content whose diff
  holds a path with a newline, a `\`, a `:` in its first segment
  (`C:x`, `1:x`, `é:x`) or a `..` segment — refused, named in its
  C-quoted form, and adoption's clean-up removing one by replacing
  `.github/waypost` whole — taken; S9 content on a tip holding
  `docs/aux.js`, `con.h` or `x.` outside every zone — built and pushed
  from the Windows VM, which no `read-tree` there could; an owner's
  directory holding a symlink to a file outside it — refused, the
  target never read; a junction there on the Windows VM — refused
  before listing; a FIFO — never listed, never opened; a nested
  repository — refused; `.GIT`, `.git.`, `git~1` or `.git:x` there —
  refused by git's path check, the counts differing, and `.git` —
  never listed; a `.DS_Store` — shown before hashing; a CRLF file
  beside the owner's `.gitattributes` saying `eol=lf`, or under the
  clone's `info/attributes` — refused, its blob differing from
  `hash-object --no-filters`; under the user's attribute file — taken,
  its bytes kept; a `.git` file that is no valid gitfile in a
  subdirectory of the owner's directory — never listed, never shipped,
  by both recipes; a `.git` directory holding a repository there, or a
  valid `gitdir:` file — one line ending in `/`, refused by both; a
  `.GIT` directory there — listed, passed over by `update-index`, and
  refused by the count of `ls-files -s`; a walk and a listing of equal
  size but different files — refused, the difference named; an owner's directory
  named with `[x]`, or holding a subdirectory so named, holding a
  junction — refused, the walk literal; a junction copied by
  `robocopy /E /SL /SJ /R:0 /W:0` —
  refused, and a hidden junction or one inside a hidden directory —
  refused too; a cloud placeholder and a hard link — passing; a
  link copied by `cp` from Git Bash — plain files, which the runbook
  records; the sh recipe under Git Bash — refusing to run; `hash-object`
  with the owner's directory inside another repository — the blobs of
  that directory; an executable file `<base>` holds, written from the
  Windows VM — kept `100755`; a new file — `100644`; a mode changed
  only through `--mode`, shown before hashing, and `--mode` on a path
  not in the list, named twice, or differing from it in case only —
  refused in both recipes, a quoted path named without its outer
  quotes taken; a path both written and removed — refused; a written segment equal
  in ASCII case to another under the same parent (`Docs/x` beside
  `docs/y`, `A.md` beside `a.md` among the written ones) — refused,
  `src/A.md` beside `test/a.md` and `É.md` beside `é.md` passing, the
  same in both recipes; an NFD name
  beside its NFC twin — the named residual; a written file equal to
  `<base>`'s — named and left out, and a content left with nothing —
  refused; a file written over a symlink or a gitlink `<base>` holds —
  refused before hashing, naming the path; S9 writing `a/x` where `a` is a file, a symlink or a
  submodule, or writing `a` where `a` is a tree — refused; removing a
  directory's last file — the emptied tree dropped and its `D` tree
  line expected, a stray empty tree refused; an owner file whose name needs quoting written beside
  an entry of the same bytes — one entry, not two; a duplicate, a stray
  change or a name ending in CR after `mktree` — refused by the checks
  after the build; PowerShell feeding `mktree` from a file of bytes —
  the tree the sh recipe builds; adoption with a path the recipe cannot
  pass under `.github/workflows` — refused naming it; adoption's
  review listing `pin`, `pin.mjs` and `allowed_signers` as added to
  `T0`; an agent's tree holding `..` outside every zone, a default
  whose history holds a zero-padded mode, a long `.gitattributes` line
  or a `.gitmodules` in a subdirectory — every form fetching; the
  PowerShell recipe's native calls — their exit codes checked; the sh and
  PowerShell checks on the shared vectors — agreeing with `isUtf8` and
  with the set;
  a rule from another ruleset on the default — refused (S6); S9
  removing a path in the bare clone, refusing a listed path the tip
  lacks, a directory, `dir/`, `./x` and `a//b`, and adding a new path,
  with the resulting tree checked (S9); no workflow file at any branch tip asking for `checks`
  or `statuses` write outside the audit, by precondition 4's checklist,
  and none written by a coding agent, all of them off — while on the
  throwaway repository such a file posting `scope-audit` is shown, as
  the ground of the rule.
- **The audit's own zone** (§2): after adoption, with no ADR zone, a
  local `waypost commit` editing `allowed_signers` or `ci.yml` — refused,
  naming the audit's own zone; `scope check` — `protected (the audit's
  own zone)`; Waypost regenerating Copilot's roles under `.github/agents`
  — no refusal; an ADR's `allow` over `.github/workflows` — no effect, a
  `doctor` warning; a pull request deleting the pin — warned in (2) and
  red without an approval.
- **Workflow files and pushes** (precondition 2): a fork pull request
  changing `.github/workflows/ci.yml` — no base push, the ways out, the
  fork form; a `.github/workflows` replaced by a symlink or a gitlink, a
  `.github/Workflows/` beside an unchanged `.github/workflows/`, or a
  root `.GitHub/` beside `.github/` — no base push, and a push where the
  base holds the same one; the adoption pull
  request built by S9 — pushed under the exception, a tree of the
  agent's on top of it — not; a same-repository head cut before the owner changed
  `ci.yml` — `refused behind`, no push; a same-repository pull
  request changing `.github/actions/` but no workflow file — the push
  printed; the merge refusal's command from an older refusal after a
  newer one — restores only the older base's paths.
- **Pin and closure**: `pin.mjs` extracted from the real `scope-audit.yml`
  setup, against a pinned `W` whose subtree holds a symlink, a gitlink, a
  `..` or `.GIT` component, `a\b`, `x.`, `CON`, two entries folding
  together at any prefix (`X/a` beside `x/b`), or whose digest differs
  from `D` by one byte of one blob — each refused before Waypost runs;
  with `GIT_DEFAULT_HASH=sha256` and `init.defaultObjectFormat=sha256` —
  fetched; the real closure of Waypost's `HEAD` — accepted; a pin `url`
  of `--upload-pack=touch${IFS}PWNED`, `ssh://…` or `file://…` — refused,
  the sentinel absent; a pin with a fourth line, a CR or a repeated key —
  refused; a changed pin `url` — warned in (2); a pin-upgrade pull request — the old closure's review shows
  the closure diff, per-file line counts, the inventory and the budget
  line, a moved identical file as one line; its head's `pin.mjs`
  differing from `<new W>:scripts/audit/pin.mjs`, or its `D` differing
  from the new subtree's digest — red; a head naming a `W′` one commit
  after the one the owner read — its own diff shown, so what is signed
  is what was read; a module importing `./%2e%2e/x.mjs`, `./..\x.mjs`,
  `#lib` or `node:vm`, calling `process.getBuiltinModule`, `eval`,
  `.constructor` or `globalThis`, or spawning git with a `-c` value
  outside the constants — listed in the inventory and red in the lint;
  the digest recipe and `pin.mjs` over Waypost's closure — the same `D`;
  right after adoption, with no ADR zone yet, a pull request adding a
  key to `allowed_signers` or changing `pin` — red without an owner
  approval (the audit's own zone), and a pull request of the agent
  adding a key refused by the approval form whatever it is approved
  with; a pull request changing `pin.mjs` alone — verdict `4` and
  refused by the approval form; S9 content keeping some of the four
  audit files but not all — refused naming the missing; S9 content
  changing an existing NFD-named file on macOS — the same name, no NFC
  twin; a revoked chain over an NFD path on macOS — binding nothing; S9
  content whose diff holds a path the recipe cannot pass — refused,
  named, and adoption's clean-up removing such a path — taken; the
  recipe's `pin.mjs` check with `W` absent from S1's scratch repository
  — refused, nothing fetched into the signing clone by the pin's URL;
  a path not valid UTF-8 — in every active zone: `src/caf\xe9/login.js`
  beside a zone `src/café`, `src/\x8f` beside a zone `src/8f`,
  `src/\xc9` — red without an
  approval, and checked out by Git for Windows onto the zone's file in
  the Windows VM run, which the runbook records; a step writing a pull request title with a newline into
  `$GITHUB_ENV` — absent by the checklist; a job named ` Scope-Audit` —
  absent by the checklist; a pull request to Waypost changing
  `scripts/audit/` without an owner approval — red.
- **Output** (the review): 30 ADR bodies and README prose changed beside a
  fence decision — every diff printed, none counted; a path over 1 MiB —
  an `unshown` line, decided by the blobs' sizes before any diff;
  a new ADR, a deleted file and a gitlink update in a zone — sized 0 or
  shown by ids, never refused for size; a template migration touching
  300 files — the path count and total size first and the artifact
  written; an approval review over an unallowed zone edit — the zone
  summary names its ADR, `why`, `allow` and the range's stories; a line
  with 40 TABs before `!` near the right margin — printed with `\t`;
  U+2800, U+1D159, U+16FE4 and a literal `\u{200b}` text — escaped and
  distinguishable; `WP-12` → `WP-l2` — shown as one removed and one added
  entry, the new one `dangling`; the same order for both kinds; an
  unsigned fence-trailered commit in the range — warned about and
  treated as ordinary.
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
  after the approval, `p` untouched by its commits — still accepted; an
  "update branch" merge, `git merge main` into an agent's branch, or a
  back-merge of the base into a release branch, each branch forked
  before an earlier change of `p` — still accepted; a branch forked after
  `X` that changed `p` and undid it before merging — the approval refused
  (conservative); an approved change of `p` landed by a fast-forward push
  of a merge whose first parent is older than `X` (`commit-tree <tree>
  -p <older> -p X`), then the earlier approval of `p` — refused; a
  fast-forward push whose first parent is an empty root — voiding no
  approval; for random histories with merges whose first parent is
  older than `X`, freshness implying `b:p == X:p`, and the per-commit
  check against `X` agreeing with the check step by step; a merge with
  two parents on the paths from `X` — fed once, no closed failure; `X`
  an annotated tag's id or upper-case hex — an ordinary commit; a
  revoked approval of a non-ASCII, an NFD (macOS, with
  `core.precomposeunicode` true), a non-UTF-8 path, `src\auth.js`,
  `C:x/y`, `1:x`, `é:x/y` and `src/../evil` (a tree `mktree` wrote) —
  stale, all but the first two judged on raw bytes: under their leading
  directory that a pathspec carries, or over the whole diff when their
  first segment carries none (`src\auth.js`, `C:x/y`, `1:x`, `é:x/y`),
  alike on Linux, macOS and the Windows VM; an approval or fence commit
  with no `Waypost-Scope-Repository`, two, a leading zero, or another
  repository's id — an ordinary commit in the required check (without
  `--keys` the last is taken: the forms alone are checked there); an approval
  signed in another repository under the same owner key, over a fork's
  history or one merged in by `-s ours` — refused in the required
  check; the rule run from a subdirectory — the same
  verdict; an abandoned pull request's approval with `p` unchanged —
  accepted (residual); `X` not an ancestor of `b`, unresolvable, or with
  `p` outside a zone at `X` — refused; a mode-only change compared by mode;
  an absent path equals only absent; a fence commit with a non-fence path —
  refused; a supersede — accepted; GPG, a repository-local
  `gpg.ssh.program`, `refs/replace` — ignored; an approval covering a fence —
  refused.
- **Fetch**: a remote with a tag `main` beside the branch `main` — the audit
  uses the branch. A head without `B` as ancestor — exit 2.
- **Local base**: after a loosening and a zone edit land on the remote, `git
  pull`, `waypost merge origin/main`, `git switch -c x origin/x` — pass; a
  criss-cross with two merge bases — the same verdict whatever the commit
  dates; a stale `origin/HEAD` after a `master` → `main` rename — `main` is
  tried too; a stale fork remote without zones beside an up-to-date one — the
  zones still apply; no remote — `c^1..c` with the zones of `c^1`.
- **Local verdict**: a second unallowed edit of a path already without a
  basis — refused; an unrelated commit after it — passes with a warning; the
  path put back as the base has it, by a commit or a merge — passes with a
  warning naming the commits undone, without one under an allowed story or
  for what a merge brings from the remote's default; an ADR put back over a
  fence commit — the same warning, and none when only its text goes back.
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
  rule runs on `HEAD`, exit 4; `--dry-run` into a zone — exit 4, no commit;
  git failing under the check, or a cut history — a warning, and the commit
  is made; a claim on a story `done` in the base, on a team's or on none of
  the vault — no story, with a note; `commit.gpgSign` — the commit is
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
  neighbours untouched; an annotated tag — merged and judged as its commit;
  a path pinned by a fence commit — not in the restore file; a path another
  session staged during the merge — unstaged by a command of its own, its text
  kept; a file that is a folder in the merged branch, and a path outside a
  sparse checkout — restored; a merge that
  leaves this side as it was — committed; `--story`, `--task` and `--force` —
  reach the commit, an unknown story or one another live session claims
  refused before the merge starts; `--dry-run` — the verdict of the real
  merge, no file or index changed; an unknown option or a second ref —
  refused, nothing merged.
- **`commit` modes**: a bare `waypost commit` and `--all` with another
  session's staged zone path — judged (it is in the committed index); `--
  <deleted zone path>` — judged as a deletion; the evaluated tree equals the
  committed tree in every mode; `-- <folder>` where a folder became a link, a
  file or a submodule, beside a zone edit or in the zone — judged and refused; another session's commit landing between
  `git commit` and the check — the check uses the id git reported; the
  branch switched by another session before the check — exit 4 naming both
  ids; switched by a hook — a summary that does not match, exit 4; a branch
  named `fix]x` with a subject `Tidy [x cafe] notes` — the id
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
- **Audit**: range required; `scope-audit.mjs` without `--keys`, `--base`, `--head` or `--repository`, or with a `--repository` empty, `0x1f`, `012` or of 19 digits — `refused arguments`, exit 2; a head without the base — `refused behind`, exit 2; git failing, or a signature that gives no answer — another exit, stdout empty; `scope audit --keys` run locally without `--repository` — exit 2;
  empty keys — `refused keys`, exit 2; an unreadable candidate — exit 4.
- **Text**: `why` with C0/C1, bidi, tag characters or variation selectors — a
  `doctor` issue; printed ids, paths and `why` — escaped.
- **Parser**: `#` inside `why`; `tags: [a, b] # note`; `title: [WIP] x`.
- **CLI**: `scope check` exit codes 0/2/3/4; a folder that holds a zone path —
  `protected`; `--touches a b` reports `b` as an error.
- **Scale**: the number of the rule's git processes grows with the number of remotes,
  distinct approval bases, trailer batches and trailered commits, not with
  the number of zone paths, and the review adds five for each 64 paths it
  prints; the freshness check's output on 10 000
  commits with one `X` and one judged path stays within the commits
  times the judged paths' names, not the commits squared, a judged path
  a pathspec cannot carry paying for the diffs under its leading
  directory that one can, whole diffs only when its first segment
  cannot be carried; a non-UTF-8 candidate under `adr/` holding
  `protect` the agent planted before adoption — judged, its repair
  taking the ordinary fence path, an approval not covering it; a
  non-UTF-8 `adr/<name>.md` without `protect` in a repository with no
  zones — no zone, `waypost commit` as today; a path not valid UTF-8 in
  a refusal, `scope check` and the review — "lies in every zone", once;
  a tracked one — a `doctor` warning.
- **Key lines**: an `allowed_signers` with a raw `.pub` line, with
  `namespaces=` or `valid-before=`, or with CRLF — unreadable: exit 2
  in CI, refused by S9; comments and blank lines — passed over; the
  shared vectors — a quote in the comment, two spaces between principal
  and type, a tab, base64 with three `=`, a NUL, a CR in a comment
  line, a type with its `.` replaced (`sk-ssh-ed25519@opensshXcom`),
  a last line without LF, a NUL in a comment line, a principal that is a
  pattern, two names or not ASCII, a DEL in the comment, base64 without its
  padding or with its spare bits set, a blob of another type, an RSA one
  naming `rsa-sha2-512`, a type or a curve name with a NUL after it, one
  with a byte after its last field, a 1023-bit RSA modulus, one with its
  sign bit set or in 2050 bytes, a point off its curve, a compressed one,
  an `sk-` key without its application or with a NUL inside it, an Ed25519
  one of 31 or 33 bytes, a comment line led by a space — unreadable, and a principal and a comment of every
  mark the form allows, a comment led by a space, a 1024-bit modulus, an
  application other than `ssh:` — read, in the closure, CI and the recipe
  alike; every mutated key the recipe takes — read by the closure.
- **Signatures**, the shared vectors, judged by the closure and by both
  recipes: each vector with one answer for the recipes and one for
  the closure: under each type of the closed list, `sk-` included, a commit in
  git's own form — a signature, with an `encoding` header and a `mergetag`
  before it too; a CR LF armour, two signature headers, one
  before `tree`, before `parent` or before `committer`, a NUL in a header —
  none, though `verify-commit` alone gives 0 for some of them; one under a
  certificate or a key the list lacks — none; the header of a listed key
  over a changed message — none in the recipes (S8), in the closure no
  answer. In the closure alone: an approval or fence commit naming this
  repository, signed in git's own form by whatever key, with a committer
  date from 2^63 — no answer; an `ssh-keygen` that is missing or answers 1 to
  everything (neither on Windows, where git puts its own first), with an
  owner's fence commit in the range and its pinned path changed after it —
  no answer, never a pass, the listed line an RSA one with a needless zero
  before its modulus or an `sk-` one with a last NUL in its application
  included; a revocation file naming the key or
  `gpg.minTrustLevel=ultimate` in the user's configuration — a signature.
- **Compatibility**: `v0.17.0`, the release before both keys, checked out in
  a shared clone (`fetch-depth: 0`; a `git worktree add` would write into the
  `.git` other sessions use), runs its `doctor` on a fixture vault with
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
ruleset; a fork pull request changing `.github/workflows/` — never
pushed to the base, approved through the fork branch by the
`gh`-variable recipe, also for a fork branch named
`x'$(touch${IFS}PWNED)'` or holding `"` — the sentinel absent under
`/bin/sh` launched from zsh and PowerShell 7.4 on the Windows VM; an organization's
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
new closure changes the renderer — shown in full by the pin review; a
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
red; the event policy limited to `scope-audit.yml` — the audit runs,
another workflow on `pull_request_target` fails; the agent pushing a tag `main` — refused by the ruleset, and the audit
still uses the branch; the installed Apps listed with their permissions —
no deputy beyond the agent's allow-list but Dependabot, no Settings
app, no deploy App acting on pull request heads, Renovate self-hosted
under this repository's App with the global configuration of
precondition 1 or absent, no external CI App, coding agents on GitHub
off, each App's installation scope and place of running listed, the
built-in deputies listed apart; `.github/dependabot.yml` or
`.github/dependabot.yaml` added or edited by the agent — red without an
approval (the audit's own zone); the hold active from the adoption's
read of the tip until the first owner pull request is merged, a workflow
with `contents: write` pushing to the default branch in that window —
refused, the adoption merged through the merge form with the content's
tip as its first parent and the first owner pull request's first parent
the adoption merge; the agent's App with device flow, a callback URL or
user authorization on install, or in the owner's "Authorized GitHub
Apps" — refused by the runbook; code scanning's default setup on —
refused by the runbook; the owner's "Authorized OAuth Apps" checked by
the runbook; a force push to the default branch by the agent's App —
refused; a fast-forward push to the default of a merge whose first
parent is an older commit, the head of an open pull request with a green
run, by the agent's App — GitHub's answer recorded (open question 2),
no approval made fresh or stale by it and no recipe state broken; a repository allowing squash only — refused by S6; an owner's
merge in the web interface in an adoption window — the owner's forms
refused, the agent's green pull requests still merging; the audit removed whole
by one approved S9 commit; any App on the repository with device flow,
a callback URL or user authorization on install — refused by the
runbook.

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
- Pass thirty-five (revision 34): the subtree pin, digest and fetch
  hardening confirmed; but installing the subtree did not contain
  execution — `./%2e%2e/` and `./..\` specifiers left it, and `eval`,
  `.constructor`, `process.getBuiltinModule`, `node:inspector`,
  `gpg.ssh.defaultKeyCommand` and `GIT_CONFIG_COUNT` aliases ran code
  (all reproduced); a dozen places still sent the owner to `bin/waypost`;
  an acceptance through the index form left `doctor --vault` red; the
  head of a pin pull request was not compared with what the owner read;
  the closure rules could not evolve; `scope audit` taken from the
  agent; no zone over `.github` required of other projects; the full
  read impractical at the closure's size; and the simpler design —
  render in CI, sign with plain git — not considered. Folded in (the
  owner chose it after an analysis of both): no owner flags; the
  required check renders the owner-safe review with a run token,
  `::stop-commands::` and a signing line of hex ids, and an artifact;
  the signing recipe checks the run's identity, the tree and the base
  and runs `commit-tree -S`; the closure runs only on the runner, its
  rules an inventory for the pin review; the pin pull request reviewed
  by the old closure from its own head; decisions prepared whole by the
  agent; every project with its own zone over `.github`; `scope audit`
  an ordinary command again; owner flags kept as a rejected
  alternative, a local keyless sandbox as the fallback.
- Pass thirty-six (revision 35): the separation confirmed, the class of
  pass 35 gone by construction, the run identity and the `h`/`b`/`t`
  binding sound; but the runner registers the `::stop-commands::` value
  as a secret, so every review line began with `***` in the log, and a
  remote's ERR packet printed by git (reproduced) forged a review and a
  signing line; a red run uploaded no artifact; the recipe lacked a pull
  request number for forks, the run fields `gh run view` does not have,
  `run_attempt` and `completed`, and was fragile in shell (zsh's `path`,
  failures inside pipelines, `***` as a pattern — reproduced); `git
  fetch` printed the agent's branch names raw (U+009B, reproduced); the
  owner's content in a working clone ran the owner's filters on the
  agent's attributes; PowerShell 5.1 cannot pipe bytes; GitHub's own
  review not considered. Folded in (the owner kept signatures in git):
  the artifact as the carrier, with a footer hash and three workflow
  steps; one escaper over every byte the closure and its children
  produce; stop-commands only to stop commands; the recipe through `gh
  api` with status, attempt and a fork's number, written to a checklist
  under `/bin/sh` or PowerShell 7.4, with an allowlisted clone config;
  `fetch -q` of two refs; the owner's content through plumbing or the web
  editor; GitHub's review as a rejected alternative with Rationale 8;
  the trailers' values; leftovers of the owner flags and the `ownerGate`
  consolidation removed.
- Pass thirty-seven (revision 36): no blockers; the security model held
  — no way found to obtain a signature or a green check by the agent's
  actions. Implementation defects, mostly reproduced on macOS: an empty
  verdict file exiting 0 (the one fail-open); no way to tie an artifact
  to an attempt; Node's defaults (inherited stderr, unhandled
  exceptions) breaking the single escaper; the clone allowlist refusing
  every macOS clone and `GIT_CONFIG_GLOBAL=/dev/null` dropping the
  credential helper; three fetch rules, one printing raw branch names;
  the owner's content form contradictory and unbound to the owner's
  commit; review size chosen by the agent; locale-dependent `case`
  ranges. Its judgement: the model has converged, the prose has not —
  two executable documents described in prose in three places. Folded in
  (the owner chose invariants plus code): precondition 2 reduced to the
  rules that bound a signature; §4's review and recipe restated as
  invariants R1–R6 and S1–S12, each tested by number; the workflow steps
  and the recipes moved to a story of their own as code with tests and a
  live runbook on three systems; Acceptance keyed to the invariants.
- Pass thirty-eight (revision 37): the signing path held — no way found
  to change what is signed. But the push rule left the owner no way to
  land their own workflow change, adoption included (the exception was
  lost with the prose); a verdict of 256 exited 0; from adoption until
  an ADR's zone over `.github` was active, the agent could add its key to
  `allowed_signers` or point the pin elsewhere, with no closing check;
  the owner's side lost its second escaper (a reader's error with ESC
  inside a signed review, `LESS=-R`); a re-run executed the older
  `scope-audit.yml` while R6 compared only `b`; the source of
  `<default>`, the hex-only printing of the fork form, a
  non-interactive `gh pr create`, the shell checklist, PowerShell's
  equivalents and the first pin's unquoted listing were lost from the
  invariants. Separately checked: GitHub blocks `pull_request_target`
  by default in public repositories from 2026-12-02, which precondition
  5 already required allowing. Folded in: the owner's exception bound to
  a commit the content form built on the fresh tip and recorded; the
  verdict as one exact code, exit 0 only for `0` LF; the audit's own
  zone over `.github` from the first base holding the pin, and the
  agent's write granted only after the check is required; the review
  bytes fixed to LF and printable ASCII and re-checked before the pager
  with its environment cleared; `wf=` in the header and R6 on the
  executed definition, no re-runs; the default from the repository, the
  pull request opened by the recipe, S5 and S10 restored, PowerShell
  7.4 spelled out, S11 without `-z`; precondition 5 limited to the audit's
  path, the 2025-12-08 default-branch rule cited, the story's epic
  named.
- Pass thirty-nine (revision 38): no blockers; the owner's exception,
  the audit's own zone, the exact verdict and R6 on the executed
  definition held. But revision 38 lost the recipe's check of the
  renderer's pin, so a review from a replaced renderer stayed signable
  for seven days; `waypost commit`'s no-zone fast path ignored the pin;
  S8's push condition locked out the fork form; a constant zone over
  all of `.github` caught the Copilot roles Waypost regenerates there;
  the implementation story sat in WP-25, which waits for the
  rule-compliance ADR, itself waiting for this one; owner content
  crossing a fence had no way to land its approval; and smaller points
  — who writes the header, `GITHUB_REF`'s prefix, the refusal form,
  `tr`'s padding, `gh pr create` in a bare clone, the owner's workflows
  running before their checklist, `ci.yml`'s matrix job name, stale
  owner branches, rebuild starvation, keys and bots. Folded in (the
  owner chose the narrowed zone and a separate epic): S2 compares the
  header's `W` and `.github/waypost` with the fresh tip; the fast path
  and `scope check` know the pin; S8 and S10 split by `push` and
  `isCrossRepository`; the audit's own zone narrowed to
  `.github/workflows` and `.github/waypost`; the story moved to epic
  WP-26 "Scope and protected zones"; signatures on recorded commits
  recorded; the remaining points written into R1–R6, S8, S9, What
  changes and Consequences.
- Pass forty (revision 39): the recorded chain, the narrowed zone for
  the audit itself, S2's renderer check and the S8/S10 split held. But
  no precondition covered deputies — the Settings app (`.github/settings.yml`
  makes whoever pushes it an admin), Copilot's cloud agent (instructions
  under `.github`, branches that run new workflows) and Renovate (with
  Workflows) — which act on the agent's content with rights its App
  lacks; deleting an abandoned owner branch did not revoke its signed
  chain, which `refs/pull/<n>/head` keeps; and S8/S9 left the push, the
  expected head, the recheck, the App's suspension and R4's other exit
  codes open. Folded in (the owner chose a precondition): deputies in
  precondition 1 — no settings, rulesets or write rights, no Settings
  app, Renovate without Workflows, Copilot's cloud agent off or
  approved by the owner, their configuration and instructions zoned, the
  Apps listed in the runbook; revocation of an abandoned chain before
  the installation is restored, the owner's approval signed last; the
  recipe pushing itself after a second prompt, the chain's top as the
  expected head, the recheck byte for byte; R4 and R6 completed; the
  remaining wording and the epic's results aligned with Acceptance.
- Pass forty-one (revision 40): R1–R6 and S1–S8, S10–S12 held, R4's
  exit codes and the signing order confirmed. But "Copilot's cloud agent
  awaiting approval" did not hold its workflow files: GitHub holds only
  the runs Copilot starts, so the agent's App pushing on top of
  Copilot's branch ran a file posting `scope-audit`; deputies were
  bounded by a deny-list again, so a deploy App could start `deployment`
  runs at a pull request head's SHA, and Actions or custom-property
  writes stayed open; hosted Renovate cannot drop Workflows, Checks or
  Statuses, and Dependabot's token is read-only only by precondition 4;
  zoning deputies' instructions was neither complete nor a control, and
  its price unnamed; adoption let a merge bot or auto-merge land a pull
  request in the window; S9's suspension could be set and lifted by the
  agent through its App's key, did not fit the token form or an
  organization, and trusted tokens minted before it; "render again"
  offered "update branch" for the owner's content. Folded in: deputies
  on the agent's allow-list with Dependabot the one exception,
  deployments only at default-branch commits and release tags, Renovate
  self-hosted, Copilot's cloud agent off until a path ruleset is
  verified, instructions named as no control and only
  `.github/dependabot.yml` zoned; "nothing merges in between" with
  auto-merge off and deputies suspended; the owner's own suspension,
  checked in the web interface, the role form, an hour's wait for old
  tokens, revocation per path; "render again" split; `pin.mjs`
  failures as R4's verdict `4`; R6's test, the approval-branch ruleset
  and open question 2 completed.
- Pass forty-two (revision 41): deputies on the allow-list held. But
  the adoption window closed merges only, so a job with `contents:
  write` started by the adoption merge, a schedule or a comment could
  push a new key into `allowed_signers` before the check was required;
  S9's suspension could not be told from one the agent set through its
  App's key, could not be lifted from the web interface, had no
  equivalent for an App in an organization and cost an hour per rebuild;
  Dependabot's configuration had a second name, could appear before any
  ADR zone and could target the agent's branch; deputies that execute
  the repository's content were bounded by their GitHub rights alone;
  revocation covered approvals, not a chain's fence decisions, and its
  "two steps" contradicted (ii); "render again" by reopening could not
  help on a moved base; R1 had no placeholder; a test expected GitHub
  to refuse what precondition 4 forbids. Folded in (the owner chose a
  ruleset): a hold ruleset restricting updates of the default branch,
  active over adoption and S9, in place of the App's suspension and the
  auto-merge and deputy switches; the adoption merge recorded as the
  first parent; both Dependabot names in the audit's own zone; deputies
  that execute content scoped to this repository, run where the agent
  runs, Renovate's unsafe executions, plugins and environment off,
  external CI given up; coding agents on GitHub off; revocation by
  path and by fence candidate; "render again" by update or rebuild;
  `-` for an empty header field; the precondition 4 test recast.
- Pass forty-three (revision 42): the hold held as GitHub documents
  layered rulesets, with no deadlock beside "up to date" and the
  approval branches working under it. But it rested on the owner's
  memory: adoption, S9 and Acceptance set it at different moments, the
  recipe never checked it, the adoption merge was bound to no recorded
  commit (a stale merge or an agent's look-alike pull request), and how
  the owner merges past it was unsaid; the agent's App could issue a
  user access token for the owner through device flow; code scanning's
  default setup runs the agent's build files; a fence commit's
  non-candidate paths and presence-acting paths escaped revocation;
  force pushes on the default were not required off. Folded in: the
  hold from `read-tree` through the first owner merge, checked by the
  recipe against an id recorded at setup, with the owner's user in
  bypass in a merge-only mode; S8's merge form binding head ref, head
  sha and base and checking both parents; the App registered by the
  owner with user authorization off; code scanning as advanced setup;
  revocation of non-candidate and presence-acting paths; force pushes
  and deletion blocked; a new revision, not a fallback, if the hold
  fails open question 2.
- Pass forty-four (revision 43): the hold checked by id and the merge
  bound by `sha` held, and the App no longer issued user tokens. But
  break-glass ran without the hold, so the agent's App could merge its
  key into `allowed_signers` in the window; S6 checked the hold before
  every push, which refused approvals of the agent's pull requests and
  the fork form; the merge form named the content commit and the
  signature over it by one id and checked no base before the PUT;
  precondition 3 allowed squash only, under which the merge form could
  not merge; S9 could not remove a path; nothing checked the audit's
  ruleset before the hold was lifted; precondition 1 named two bypass
  actors; device codes of other OAuth Apps were left open. Folded in:
  break-glass under the hold; the hold checked only where it must hold,
  with its actor recorded and `update_allows_fetch_and_merge` off; the
  merge form with `<root>` and `<top>`, a base check before the PUT, a
  re-read after it or a timeout, and fixed commit text; merge commits
  required; S9's removal; the audit's ruleset checked by the merge
  form; the App private to the owning account; no relayed device codes;
  revocation of fence paths whatever the zones; the revocation merged
  before a rebuild.
- Pass forty-five (revision 44): break-glass under the hold, the
  narrower S6 and the merge form's `<root>`/`<top>` held. But adoption
  could not pass the merge form, which required a check that cannot
  exist before the audit's first run; nothing checked the hold's
  opening and release, the audit's ruleset after break-glass, or that
  no abandoned chain remained, and a default moved under the hold was
  taken for a rebuild rather than a failed hold; S9's removal used
  `--force-remove`, which a bare clone refuses, and `--cacheinfo`
  without `--add`; the audit's ruleset's target was unchecked; a
  deputy's App could still issue user tokens; a retargeted merge was
  called a refusal. Folded in: the merge form's pinless-base form for
  adoption; `hold open` and `hold release`; merges recorded, and a move
  by anything else break-glass; `--index-info` removal with a path
  check; both rulesets' targets and `current_user_can_bypass`; every
  App registered as the agent's; the retargeted merge as a residual;
  break-glass covering lost keys; the audit removed whole; inert
  revocation content; signatures recorded after their push.
- Pass forty-six (revision 45): no way for the agent past `hold
  release` or a recorded merge. But the window had no state — `hold
  open` before every `read-tree` overwrote `B`, so a step before the
  newer `B` escaped, and nothing closed a window; a run killed between
  a PUT or a push and its record left `release` refusing for ever;
  `release` demanded revocation of unpushed, unsigned and rotated-key
  chains, counted `--revokes` at commit, and could not tell a merged
  chain's top; S9's path check let `ls-tree` normalize `dir`, `dir/`,
  `./x` and `a//b`, which `--index-info` then skipped; precondition 1
  kept a role fallback that S6 refused; the pinless exception keyed on
  a file the agent can add; break-glass recorded `B` unchecked and
  waited on rules nobody recorded. Folded in: the recipe's records —
  pending, chains, merges, one window — written after GitHub confirms;
  `hold open` refusing an open window, `release` closing it and
  revoking only by merge and only signed chains by current keys; the
  byte-exact path check and the checked tree; no role fallback; the
  exception keyed on `scope-audit.yml`; break-glass inside or outside a
  window; the aggregate branch rules checked; third-party Apps named as
  excluded.
- Pass forty-seven (revision 46): no way for the agent past the
  records or the hold forms. But a window had no way out once the
  default moved by anything but a recorded merge — a failed or
  switched-off hold, a forgotten release, a postponed adoption — so the
  recipe's own break-glass led into a dead end; a pending signature was
  dropped when its branch tip moved, freeing a signed chain; two runs
  raced; `hold open` printed names the agent chose and blocked adoption
  on files it could plant again; the revocation list needed the zone
  logic the recipe does not have; break-glass outside a window trusted
  the audit's ruleset's present state for its past; a lost clone
  forgot its chains; S9's `-z` parsing did not fit `/bin/sh`. Folded
  in: the window as four states with `hold release --break-glass
  --accept` as the one way out; the rulesets' `version_id`s; the
  pending schema, resolved first, kept while GitHub has the signature;
  the lock and compare-and-swap; adoption keyed on the audit's ruleset
  and clearing `.github/waypost/` itself; the revocation list as
  `<root>^1..<root>`; release reconciling with GitHub; quoted path
  lines; classic protection and the approval ruleset checked; merges
  recorded with their form and by `merge_commit_sha`; `pr <root>`;
  rotated keys never re-added.
- Pass forty-eight (revision 47): no new way for the agent past the
  hold. But `release`'s reconciliation caught the owner's approvals of
  the agent's pull requests, which no record covered, so a window could
  not close in ordinary work, and the revocation formula did not fit
  them; `--accept` let a change of `allowed_signers` through on
  grounds the agent supplied; ruleset history is kept for a limited
  time and leaves bypass out; five window states had no way out (a
  note windows lack, a postponed adoption, the audit removed whole, a
  force push past `B`, a second unchecked adoption merge); "the first
  open after setup" and adoption skipped the continuity check; the
  adoption clean-up missed quoted names and a planted file at
  `.github/waypost`, and still printed names; classic protection was
  missing from the preconditions. And the local mirror of GitHub's
  state had grown heavier than the threat. Folded in: owner content
  signed with `Waypost-Owner-Content`, so owner merges and chains are
  read from git objects and the recipe keeps only a lock, the window,
  a release record and rotated keys; break-glass and re-baseline kept
  apart, re-baseline flagging zone changes, steps without a successful
  run and owner content outside an owner merge, a zone change without
  a run undone before it is accepted; `updated_at` in place of ruleset
  history; the release record written by setup; the unchecked form for
  adoption's first merge only; the clean-up by `ls-tree -- .github/waypost`
  into a tree `T0`; classic protection in precondition 3, S6 and What
  changes; branches deleted only after `release`.
- Pass forty-nine (revision 48): the owner merge read from git
  objects held — no step the agent makes passes as one after adoption,
  and the new trailer leaves the rule alone. But re-baseline judged the
  span step by step on evidence that is deleted (check runs, gone with
  the Actions retention period) or the agent's (a merge tree chosen
  while the audit's ruleset was off), and its "undo before accepting"
  needed a merge the broken window forbids; the owner merge checked keys
  by whether `P1` held `allowed_signers`, so lost keys and a planted
  file had no way through; setup's release record let a new clone skip
  the lost-clone check; every bare root blocked `release`, and a
  current-key approval under a rotated-key top did not; rotated keys
  lived only in the clone; `pr <root>` was gone with nothing in its
  place; `hold open --break-glass` in adoption's window compared a
  changed `updated_at`. Folded in: re-baseline as re-adoption of the
  audit's own zone, the span judged once by the owner; the key set by
  state, with `--key` for lost keys; the release record written by
  setup only before adoption; binding by any current-key signature,
  merged and revoked only under owner merges; rotated keys derived from
  history; a killed push finished by the next run; the lock by `""`;
  SSH signatures only; the clean-up of `.github` and
  `.github/workflows` when not trees, Dependabot names printed;
  `rebaseline` and `unlock` in What changes.
- Pass fifty (revision 49): re-baseline as re-adoption held as the
  level of the fix. But `verify-commit` under `gpg.format=ssh` still
  hands a PGP signature to `gpg` (checked on git 2.54), so an App's
  web-flow-signed commit could pass as owner content; `hold release`
  could not tell that a re-adoption happened — an unmoved tip, a
  disabled ruleset and ordinary S9 content all closed the window, so
  the agent's `allowed_signers` survived a re-baseline; re-adoption's
  values had no trusted source; chains were counted, and rotated keys
  derived, through the broken span the agent wrote; break-glass lost an
  adoption window's flag; the owner's one decision was taken before
  seeing the span; the tag ruleset was outside continuity; a moved
  clone forced a re-adoption. Folded in: the SSH armour check and
  `gpg.openpgp.program`/`gpg.x509.program` set to `false`, in the recipe
  and CI; adoption content with its own signed mark, required of an
  adoption window's first merge; release never on a disabled ruleset
  nor on an unmoved re-adoption; `pin` and `scope-audit.yml` from the
  release record's tip; re-baselined spans excluded from merged,
  revoked and rotated; adoption keys kept in the release record; the
  flag kept through break-glass; the span shown before `[y/N]`; the tag
  ruleset's `updated_at`; a clone moved with its refs.
- Pass fifty-one (revision 50): no new way for the agent past the hold,
  and `program=false` checked to stop PGP and X.509 alike. But recovery
  did not converge: a re-baseline before the first adoption had no
  trusted values and no way out; a re-baselined span was undefined
  without a release record and after a force push; the release
  record's tip lived only as text in a blob, which `gc` prunes; the tag
  ruleset was compared only between windows; §3 still gave CI the old
  signature check; a SHA-256 repository signs in `gpgsig-sha256`, and a
  second signature header makes a twin commit; `rotated/<fingerprint>`
  is no valid ref name; an adoption mark bound to a parent, not a
  window. And binding could follow freshness, as the rule does, instead
  of counting chains merged and revoked. Revisions 47–50 had circled
  between local records and what git objects can show, each pass
  finding a new lost-state case. Folded in: break-glass and re-baseline
  split into the recovery ADR ("Scope audit recovery: break-glass, and
  re-adoption when the hold's record breaks", proposed), to be decided
  after a live run, a broken window failing closed here meanwhile and
  `hold abandon` for a first adoption that protected nothing; a chain
  binding while one of its paths is fresh, so `Waypost-Owner-Revokes`,
  `--revokes` and the merged and revoked counts are gone; one signature
  header of the object format, in the recipe and in CI, the missing
  programs as absent paths; `refs/waypost/keep/<id>` for every commit
  the local state names; the tag ruleset in the window; rotated keys
  named by the hash of their line; the window recording its adoption
  root; setup's key and every ruleset id recorded; GitHub's `Date` for
  the release record's time; the hold carrying `deletion`; a moved
  clone's old refs deleted.
- Pass fifty-two (revision 51): the split held as honest, and binding
  by freshness removed a class of local accounting. But a fast-forward
  push of `commit-tree <tip>^{tree} -p X -p <tip>`, green as an empty
  merge, puts an older `X` first on the default's line and resets every
  freshness the rule, revocation and binding read (reproduced on git
  2.54); "every form refuses" contradicted approvals running with the
  hold disabled, which in a broken state could sign a review rendered
  by the agent's pin; fail closed left unsaid that a required check
  freezes merges by itself, that a decision outside the recipe stops
  `hold open` for good, and that Waypost would live without recovery;
  who breaks a window went unsaid, the likeliest being the owner's own
  web merge; `hold abandon` passed changed rulesets, trapped a red first
  run, and had no way without a window; binding was claimed equal to
  the rule where it is a superset; keep refs created in a transaction
  failed on an existing ref; the rotated name's bytes were unfixed; the
  release record's tip was kept but never read; What changes kept
  `update` alone; the recovery ADR lost pieces of revision 50. Folded
  in: a pull request required by the audit's ruleset, checked by S6,
  so no push moves the default; approvals and the fork form on a
  release record matching the live rulesets; broken states split into
  GitHub's and the recipe's, who breaks them named, the freeze and its
  limits said; kept steps — an S9 window tolerating a merge on a green
  check under the audit's unchanged full form; `hold abandon` before
  the first adoption merge, with or without a window, refusing changed
  approval or tag rulesets; binding a stated superset with a property
  test; idempotent keep refs; the rotated name a blob id; the release
  record's tip checked by `hold open`; the window recording the audit's
  `updated_at`; the recovery ADR naming its amendments, revision 50's
  pieces and the missing scenarios, decided before Waypost's adoption.
- Pass fifty-three (revision 52): GitHub documents that a pull request
  rule passes a push associated with an open pull request, so the
  fast-forward that reorders the first-parent line stayed open — and
  with it an agent-caused broken state; the audit removed whole no
  longer closed once the window recorded the audit's `updated_at`;
  revision 51's wording against kept steps remained in Acceptance, S8
  and §3; `hold abandon` contradicted itself and trusted setup's tip
  check after a merged root, and skipped binding chains; rotated keys
  derived from unbounded history let the agent rotate the owner's key
  before adoption; a hold switched off in a broken state freed
  abandoned chains; setup run again re-adopted past the span; the
  `pull_request` form was an open list GitHub's own defaults could
  break; the epic named no story putting recovery into the adopted pin.
  Folded in: freshness over every commit of `X..b`, `X` an ancestor of
  `b`, binding over `<root>^1..<tip>`, the recipe's lines checked by
  ancestry, the pull request rule a second layer; the audit's two
  `updated_at` exceptions; kept steps throughout; `hold abandon` on no
  released adoption, with `--tags-checked`, keeping time and scanning
  chains; `hold scan` and the hold kept on while a chain binds; rotated
  keys bounded to the audit's own zone after a released adoption;
  setup refusing on adoption content under its key; a closed parameter
  list; no signature with a key outside `allowed_signers`; a recovery
  story in the epic.
- Pass fifty-four (revision 53): with `X` only an ancestor, freshness
  over every commit of `X..b` no longer implied `b:p == X:p` — a merge
  whose first parent was older than `X`, pushed as a fast-forward,
  hid a change of `p` and made an earlier approval fresh again — and
  voided approvals on every "update branch" of an unrelated branch, an
  empty fast-forward voiding all of them; an agent's fast-forward in an
  S9 window with the hold off broke the state; churn of
  `allowed_signers` rotated the owner's live key; setup's refusal was
  bypassed by another owner key, locked setup's key after an
  unreleased adoption and let the agent plant a refusal; `hold abandon`
  was unreachable with a binding chain and red runs; `--tags-checked`
  and `hold scan` were unbounded; the closed list left two keys
  unnamed; Acceptance, Rationale, Consequences, the runbook, the
  recovery ADR and the epic kept wording from before.
  Folded in: the freshness check over `--ancestry-path X..b`, each step
  against every parent on the paths, implying equality, and binding by
  the same check; an S9 window kept up to a tip by ancestry and the
  audit's full form, the adoption window by its line; rotated keys
  read from versions against the fresh tip, "adds back" defined;
  setup refusing only on an owner merge of adoption content while the
  audit's ruleset holds its check; `hold abandon` rotating binding
  chains' keys; `--tags-checked` over approval branches; `hold scan`
  bounded; the two keys named; adoption chains outside the signing-key
  rule; the cost bounded.
- Pass fifty-five (revision 54): the freshness check proved by
  induction and on 200 random histories, but fed a merge with two
  parents on the paths twice to a plumbing that fails closed on a
  repeated id; `X` was not required canonical, so a tag's id or upper
  case skipped the first step; the S9 window's kept condition left the
  audit removed whole unclosable; a chain signed before the removal
  revived under a later adoption by the same key; an agent's
  transient key rotated it, vetoing a published replacement; `hold
  abandon` passed without a release record and setup's refusal took
  a key; the way out after a rotated setup's key was unwritten; an
  empty `allowed_signers` stalled every run; Acceptance kept "kept
  steps" and a false owner-merge expectation.
  Folded in: the per-commit check `c:p == X:p` over `--ancestry-path
  X..b`, one `<c> <X>` line each, said to be strictly stronger than the
  equality; `X` canonical; the removal as a kept case of the S9 window;
  binding under the removal's first parent's `allowed_signers`; rotated
  keys from owner merges' trees only; `hold abandon` needing a release
  record; setup refusing on the check and the pin alone, refusing a
  rotated key and re-run to replace it; S9 refusing a keyless
  `allowed_signers`; the hold disabled only while `hold scan` is empty.
- Pass fifty-six (revision 55): §3 converged on live git, no way found
  for the agent to land an unapproved zone change; but setup refused
  after adoption with no exception, so no clone could move and no key
  change go on; "a key" in `allowed_signers` was undefined, and a raw
  `.pub` or options passed silently inert; an agent re-creating an
  owner merge from abandoned owner content rotated a key, so "rotates
  no key" was false; the check against `X` printed whole diffs, its
  output growing with the square of the history; the audit removed
  whole could stall on another binding chain no form could revoke;
  rotations did not survive a new clone or the removal; a clone lost
  before a released adoption had no way out though two texts
  promised one.
  Folded in: literal pathspecs and a byte bound; one closed form of a
  key line for the closure, CI and S9, an `allowed_signers` checked
  whenever any audit file stays; rotations recorded only by `hold
  release` and `hold abandon` from the recipe's own merges, the removal
  rotating every key it removed; setup's three ways — new, `--from`,
  again — and a new clone signing with a new key; the pre-adoption way
  out by the owner's web merge; the removal's order written out.
- Pass fifty-seven (revision 56): literal pathspecs silently missed a
  non-UTF-8 path, an NFD path under macOS's `core.precomposeunicode`
  and a call from a subdirectory, so a revoked approval passed in CI
  and a chain bound for ever in the recipe; a key dropped by an
  approved pull request outside any window was never rotated; the
  closed key form was checked on owner content only, so an approved
  raw `.pub` stopped every later run, an approved pull request could
  remove the audit past its order, and a quoted principal passed the
  form inert; re-adoption after the audit removed whole deadlocked;
  a new clone read fork heads, so anyone could veto an owner key,
  and `--from` overwrote state and left the old clone live; an
  adoption window's `B`, the agent's, fed rotations.
  Folded in: pathspecs from the top level without recomposition and a
  non-UTF-8 path failing closed; `allowed_signers` and the audit's
  removal only through S9 content — the approval and fork forms
  refusing the rest, a pin upgrade still an approval — and the head's
  `allowed_signers` checked by the audit in its own run; the
  principal's and comment's characters; rotations at `hold open` too
  and never from an adoption window's `B`; a removal's release
  holding no adoption merge; a new clone rotating the keys on the base
  repository's approval chains; `--from` into an empty clone, retiring
  the old.
- Pass fifty-eight (revision 57): no bypass of the rule for the third
  pass running, but `hold open` read a release record's tip the agent
  wrote before adoption and so let it rotate setup's key; a new clone
  rotated the key "carried" by any signature on approval branches,
  an agent's forged one beneath an approval included, and `print-pubkey`
  needs OpenSSH 8.8; the recipe still recomposed NFD paths, binding
  for ever on macOS, and S9's `--cacheinfo` wrote NFD names as NFC; a
  non-UTF-8 path failed the rule closed with no way out; S9 let a
  partial removal of the audit through; `pin.mjs` alone changed under
  an ordinary approval; `--from` checked the lock without taking it
  and could not tell a copy or a retired source; the key line's quote
  rule contradicted its range.
  Folded in: a non-UTF-8 path judged on raw bytes without a pathspec;
  one regular expression and shared vectors for a key line; `hold
  open` reading the record's tip only after a released adoption, and
  the agent's one way to cause a rotation named; a new clone rotating
  only keys of verifying signatures on the recipe's own commits, setup
  on OpenSSH 8.8; `core.precomposeunicode=false` on every recipe call
  that passes a path, S9's writes through `--index-info`, an unpassable
  path binding; the four audit files all or nothing; `pin.mjs` tied to
  its pin; `--from` taking the lock, importing, retiring the source
  in one transaction, and its limits with a copy said; the
  pre-adoption push named beside precondition 2; the spare key's rule
  in Consequences.
- Pass fifty-nine (revision 58): no bypass for UTF-8 paths, the fourth
  pass running; but a path not valid UTF-8 had no fold and no zone,
  while Git for Windows checks `caf\xe9` out as `café`, onto a zone's
  file; `print-pubkey` on OpenSSH 8.6 exits 0 and prints nothing, so a
  new clone could rotate no key; `--from` killed between its two
  transactions left a clone with no state and a stale import; an
  unpassable path bound for ever against "a merged chain binds
  nothing"; the recipe's `pin.mjs` check named no source for `W`; the
  walk of a new clone stopped at "update branch" merges and fork
  heads; Consequences and Cost kept older claims.
  Folded in: a path not valid UTF-8 lies in every active zone
  (owner's decision); its pathspec the longest valid leading
  directory; setup's positive probe of `print-pubkey` and one key line
  per verifying signature; a new clone reading every reachable recipe
  commit, verifying signatures only; `--from` with a nonce, a pruned
  import, resumption and `setup --retire`; S9 refusing an unpassable
  path but in adoption's clean-up; `W` read only from S1's scratch
  repository; more key-line vectors.
- Pass sixty (revision 59): the rule held, the fifth pass running, and
  a path not valid UTF-8 in every zone was found right by
  construction; but a new clone's reading ran `print-pubkey` without
  `-q`, whose "Good" line made every probe and reading a refusal, and
  refused a certificate's key, which an agent could push to a fork's
  pull request for ever; `--from` deleted its import before it knew
  whether to resume, had no lock of its own, and, killed after the
  move with a window open, left a clone no way could finish; `setup
  --retire` destroyed an original's newer state; Git for Windows turns
  `\` into `/` and reads `C:` in a pathspec; §2 let an approval remove
  an unreadable candidate and gave a repository with no zones a zone
  over every path; five Acceptance items kept older claims.
  Folded in: `-q`, one absolute `ssh-keygen` and fixed vectors for every
  type in the probe, a certificate's or `ssh-dss` key passed over; the
  reading in a throwaway repository, commits alone, its cost named;
  keys per repository, since a recipe commit signed elsewhere rotates
  its key at a new clone (an ancestry filter rejected: the agent may
  merge that history later); `--from` with its own lock, its nonce
  kept apart from the import, setup done before the move and the move
  last, `moved-from` recorded; `--retire` only on equal state, the old
  state kept; `\` and a drive prefix among the paths a pathspec or the
  recipe cannot carry; the sh UTF-8 check on shared vectors; §2
  narrowed to candidates holding `protect`, removed by a fence commit
  only; the messages; Acceptance brought up to date.
- Pass sixty-one (revision 60): no blocker; the rule's core and the
  `--from` protocol held at every point of failure, a window open or
  not; but S9's temporary index failed on Windows, where Git for
  Windows refuses `aux.js`, a trailing dot and `\`, which an agent may
  plant outside every zone; a drive prefix is any character before a
  `:`, and `.`, `..` and empty segments are normalised by git
  everywhere; the public key in an SSH signature is not signed, so a
  certificate could be rewrapped either way; an approval signed in
  another repository under a shared key passed here over shared
  history; `--from` named no nonce object in the source, dropped the
  lock without a compare-and-swap and took a source mid-move; older
  claims in S7, §2 and Acceptance.
  Folded in: `Waypost-Scope-Repository` with GitHub's numeric id on
  every approval, fence commit and recipe commit, checked in the
  required check (owner's decision), so keys may be shared and a
  copied recipe commit rotates nothing; S9 building trees without an
  index, by `ls-tree` and `mktree`, adoption replacing
  `.github/waypost` whole; a certificate refused as the signing key
  and its subject rotated, rotations keyed by fingerprint; a `:` in
  the first segment and empty, `.` and `..` segments among the paths a
  pathspec cannot carry; S5's set and boundary vectors; `--from`'s
  nonce object, compare-and-swap, refusals and residuals; the probe's
  negative vector; Acceptance brought up to date.
- Pass sixty-two (revision 61): the rule's core held, the seventh pass
  running; `mktree` gave the index's tree on canonical input and
  certificates rewrap both ways, as revision 61 said; but the closure
  that judges (ii) runs with no `GITHUB_*` and was given no id, so the
  repository trailer could be taken on its form alone in CI; `mktree`
  writes duplicates, a file and a directory of one name, `.git`, empty
  trees and, fed by a PowerShell pipeline, names ending in CR, none of
  which S9 checked; resuming `--from` required a release record the
  move had just moved away; a rotation's name, a hash of bytes,
  differed by platform; `sk-` certificate types were misnamed; owner
  content's id was a description, not a condition; the fetch's `fsck`
  could stop every form on a tree S9 itself may now carry.
  Folded in: `--repository` from `${{ github.repository_id }}`,
  required with `--keys`; S9's `<base>` and `T0`, git-quoted owner
  names, refusals of a file/directory clash and `.git`, emptied trees
  dropped, and checks after the build; PowerShell's stdin from a file
  of bytes; resumption first, the source's rotations read before its
  lock, `hold scan` open mid-move, a nonce from a throwaway key, three
  repeatable last transactions; rotations read by content; the seven
  certificate types; owner content naming this repository; a changed
  id a broken state; entry-name `fsck` checks ignored in the signing
  clone, none in the throwaway one; adoption refusing an unpassable
  workflow path; Acceptance brought up to date.
- Pass sixty-three (revision 62): `--repository` from
  `${{ github.repository_id }}` held, and the seven certificate types,
  the quoting of `ls-files -o` and the checks after `mktree` were
  confirmed live; but S9 hashed the owner's files with `hash-object`,
  which reads a symlink's target, so a link the agent planted and the
  owner copied would ship any file the owner can read; a transaction
  killed after its prepare leaves git's `*.lock` files, which block
  every later update and `unlock` itself; the old clone's one
  transaction was no more atomic than the new clone's; the id was read
  again only when signing; the fetch's `fsck` still failed on a
  zero-padded mode or a long `.gitattributes` line; `moved-from` could
  be written from a half-deleted import; `.git` forms, folded twins,
  empty trees and type changes escaped the checks after the build.
  Folded in: the owner's files through a temporary index — regular
  files only, git's own path check, the list shown before hashing,
  counts compared; folded twins refused, unchanged files left out,
  `diff-tree -t`; `unlock` clearing stale `*.lock` files; the old
  clone's two repeatable transactions and the new clone's four, the
  nonce deleted last, the signing key checked again; the repository's
  id in the release record, compared by every form that reads the
  rulesets and carried by a move; `fetch.fsckObjects=false` in the
  signing clone, with what fsck guarded named; PowerShell's native
  calls through `System.Diagnostics.Process`; Acceptance brought up
  to date.
- Pass sixty-four (revision 63): the temporary index's path check,
  the counts and `diff-tree -t`, `fetch.fsckObjects=false` and the id
  in the release record held; but "four transactions" listed five
  steps and joined the new clone's refs with `moved-from`, and the
  files backend applies updates in the order given, so a kill after
  `moved-from` could drop rotated keys for good; the index applied
  attribute filters and read the executable bit from a disk that may
  not keep it; the fold of §2 is beyond the recipe's tools; a fetch
  wrote `refs/remotes/`, a reftable clone or `config.lock` escaped
  `unlock`, and background gc could hold `packed-refs.lock`;
  `--retire` compared `retired-state/` and refused for good after a
  kill; a new move took a retired source and could write over
  `retired`. Folded in: five last transactions, `moved-from` alone and
  checked before the import goes, the second old-clone transaction's
  remainder deleted on resumption, `retired` created only where none
  stands and a retired source refused; `--retire` clearing a partial
  `retired-state/` and comparing without it; blobs compared with
  `hash-object --no-filters`, modes from `<base>` or `--mode`, an ASCII
  fold with the rest named as a residual, junctions refused on Windows,
  an empty content refused; files ref format, no fetch refspec,
  `gc.auto=0`, the git environment unset, `config.lock` in `unlock`;
  PowerShell reading its pipes asynchronously; `hold abandon` not
  curing a changed id; Acceptance brought up to date.
- Pass sixty-five (revision 64): files ref format, a clone without a
  fetch refspec writing no ref, the CAS that applies nothing when it
  fails, `config.lock` and the ASCII fold's quoted form held; but
  keeping `<base>`'s mode turned an owner's file over a symlink into
  a link with no `T` line; a kill after `retired` left stale lock
  files in a clone where `unlock` refused; the comparison with the
  import could not run again once the import was gone; `update` with
  an empty old value writes over a ref under `-z`; a glob refspec
  with no destination is invalid and the fresh tip had no named
  source; environment configuration overrode `gc.auto` unseen; the
  import was compared only with itself, so a hidden ref vanished;
  `robocopy /SL` follows junctions. Folded in: a mode only from a
  regular file of `<base>`, a link there refused before hashing;
  `unlock` running in a retired clone and the remainder deleted when it
  can; the comparison with `moved-from` and standing import refs; the
  import compared with the source's `for-each-ref`; `create` and no
  `-z`; fetches by the ids `ls-remote` gives, writing no ref, the fresh
  tip that id; every foreign `GIT_*` variable unset; `robocopy /SL
  /SJ` and `LinkType`; the fold under the same parent with a shared
  vector; `--mode` checked against the list; `hash-object` from the
  owner's directory; the source recorded with the nonce;
  `remote.origin.url`; PowerShell copying its pipes as bytes; a changed
  id stopping `hold abandon` too; Acceptance brought up to date.
- Pass sixty-six (revision 65): the mode taken only from a regular
  file, the `T` line, the ASCII fold, `create` without `-z`, the
  unset `GIT_*` variables, fetches by id writing nothing and the
  import compared with the source held, all checked live; but
  `ls-remote` matches the tail of a name, so an agent's
  `a/refs/heads/<default>` could stand in for the fresh tip;
  `Get-ChildItem` without `-Force` misses a hidden junction, and `cp`
  from Git Bash copies a link's target; a move whose recorded source
  was deleted after `retired` had no way out; Acceptance asked a
  fetch under `GIT_NAMESPACE` to differ after S5 unset it; §3's list
  of remaining forms still named `hold abandon` for a changed id.
  Folded in: only the exact `refs/heads/<default>` line and the
  `refs/heads/waypost-approval/` lines read, with a shared vector;
  `-Force` and `SymbolicLink`/`Junction`; `robocopy /E /SL /SJ` and no
  `cp` from Git Bash, the sh recipe refusing there; `checked` and
  `setup --finish-move` with the owner's yes; the source's path in
  git's form; `hold scan` closed in a retired clone; ordinal
  comparisons in PowerShell; `core.sshCommand` in the recipe's config;
  `hash-object` with `--git-dir`; a path written and removed at once
  refused; a changed id after a released adoption the recovery ADR's;
  Acceptance brought up to date.
- Pass sixty-seven (revision 66): the exact names read from
  `ls-remote` held in every variant, live under protocols v0 and v2,
  and so did `-Force`, the walk without following links and
  `hash-object` with `--git-dir`; but a `checked` an earlier attempt
  left could let `--finish-move` finish from an unchecked import, the
  mid-move rule refused `--finish-move` itself, and a kill between
  deleting `checked` and the nonce left no way out; PowerShell's `-c`
  operators compare by culture, which a branch with U+00AD gets
  through; another recipe's path for the source, or a source of
  dubious ownership, looked like a source gone; `-NonInteractive`
  turns `Read-Host` into an error; `Get-ChildItem -Path` takes `[x]`
  for a pattern. Folded in: `checked` bound to its nonce, deleted first
  and with the import; `--finish-move` allowed mid-move under the
  move's lock; `moved-from` letting a move finish without the source;
  the recording operating system and recipe, and "cannot be read" only
  as a missing directory; ordinal .NET calls alone, linted, with
  shared vectors; the console read for `[y/N]`; `-LiteralPath` and a
  file count; `robocopy /R:0 /W:0`; pull request heads by `head.ref`
  and `head.repo.id`; every `GIT_*` unset before the recipe's own;
  `//` refused for Git Bash; `unlock` naming `--retire` on a returned
  source; Acceptance brought up to date.
- Pass sixty-eight (revision 67): the ordinal claim about PowerShell's
  `-c` operators, `Out-Host -Paging` and the pull request heads held;
  but the move, revised in every pass since sixty, again left a dead
  end — `--finish-move` killed before `moved-from` with the source
  back — gave `moved-from` beside the nonce no precedence over
  `--finish-move`'s own conditions, let a copy restored at the
  recorded path throw a checked import away, and kept the only sign of
  a returned source in a lock the documented restart drops; dropping
  the word "other" made S5 unset the two variables it exports; the
  comparison rule forbade `ToLowerInvariant` and `Split` and could not
  be checked on text; `[Console]::In` reads a pipe; `read -r` trims
  blanks; Windows reads environment names without case. Folded in, by
  the owner's choice: the move retiring the source first — every
  refusal and the import's comparison before it, one transaction that
  leaves the source's state in place, `checked` after it, and the
  move finishing without the source from then on — so
  `retired-state/`, the old clone's second transaction,
  `--finish-move`, the recorded operating system and recipe and the
  returned-source sign are gone, and a source lost between its
  retirement and `checked` is a clone lost; S5 unsetting `GIT_*` before
  exporting its own, `gh -R`, ordinal comparisons checked by
  PowerShell's parser, `IsInputRedirected` and `IFS=`; `.git` skipped
  by the walk as by git; the changed id's refusal naming New or the
  recovery ADR from the release record; Acceptance brought up to date.
- Pass sixty-nine (revision 68): the move retiring its source first
  held at every kill point and in every combination of the two clones'
  state — no dead end, no two live clones but the copies, no rotation
  lost, the retirement's compare-and-swap catching any write after an
  `unlock` in the source; but `gh api` has no `-R`, and a host gh
  takes from its own configuration was left open; S6 and Acceptance
  disagreed on `--from` naming another source when the recorded one was
  retired for another move, and the rule lacked "no `moved-from`";
  Acceptance passed `$i -lt [int]$n`, which S5 forbids; the parser test
  was a list of refusals missing aliases, `LastIndexOf` and the
  environment's `OrdinalIgnoreCase`; a new clone lost after the
  retirement went unnamed; a retirement killed after its prepare does
  not finish after `unlock`; git skips a `.git` file as well as a
  directory. Folded in: every `gh api` path literal with `--hostname
  github.com`, `-R github.com/<origin>` elsewhere; the environment
  listed again after the removal; the parser test an allow-list, run in
  CI where `pwsh` is; `--from` naming another source refused only while
  the recorded one is retired for this move or unreadable, and every
  start over refusing a source lacking a rotated key the import holds;
  a kill before the source's lock starting over with no question, a
  foreign lock refused before it, git's lock files in the source named
  there; the nonce recording the new clone too, so a retired source
  names where its state went, every refusal after the retirement
  saying the new clone holds the only copy, and abandoning a move
  allowed only before it; a copy of the new clone named with the copy
  residual; setup's record in `waypost-setup` outside `refs/` and setup
  run again under the lock; S9 skipping every item named `.git`;
  Acceptance, the recovery ADR and the epic brought up to date.
- Pass seventy (revision 69): retire-first, the import, the five last
  steps and the `gh` forms held, `gh run download -R github.com/…`,
  `gh pr create -R github.com/…` and `gh api --hostname github.com`
  reaching github.com under a foreign `GH_HOST` (checked live with a
  dummy token); but abandoning a move by deleting the new clone first
  destroyed the only copy when the retirement had already applied
  unseen; the resumption's branches overlapped — a retirement killed
  after its prepare matched both "lock holding the nonce" and "git's
  lock files", and their order was the text's; `waypost-setup` needed a
  rename the tool list lacks, had no answer for a lost or damaged file
  while a window is open, and left setup run again's snapshot
  unspecified; `GH_TOKEN` and `GITHUB_TOKEN` override the owner's
  login; `--retire` left nothing to name; the environment's second
  listing had no place before the recipe's own exports; S9 compared
  counts where it prints sets. Folded in: a move abandoned only by
  `unlock` in the source first, the new clone deleted only once it
  succeeded, and an unreadable source's refusal saying the clone may
  hold the only copy; the branches ordered and taken by state alone,
  for `--from` naming the recorded source; the resumption refused in a
  copy of the new clone at another path; the setup record a ref,
  `refs/waypost-setup`, read strictly by every form but `unlock`, setup
  run again showing the configuration and taking it on the owner's
  `y`, and with a window open rewriting the record alone; every `GH_*`
  and `GITHUB_*` but `GH_CONFIG_DIR` unset, the recipe github.com's
  alone; `--retire` recording the moved clone; the second listing
  before any export; the parser test failing in CI without `pwsh`;
  PowerShell 7.4 or later; S9 comparing sets; Acceptance, the recovery
  ADR and the epic brought up to date. The rulesets' ids the source's
  setup record holds are not compared on a move: the `updated_at` the
  window and the release record hold carry their continuity, the hold
  ruleset's checked live.
- Pass seventy-one (revision 70): abandoning a move by `unlock` in the
  source first held, and the branches no longer overlapped; but setup
  run again with a window open and the record lost had no setup's key
  to keep, the window not holding the one the text said it did;
  `--retire` could name its own clone by another spelling and retire
  the only live one; an `unlock` in the new clone also succeeds, so
  "once that `unlock` succeeded" did not say which; the `[y/N]` to a
  copy put in the source's place dropped what may be the only copy;
  PowerShell 7.3 ignores the native-command error setting and 7.2 the
  argument setting too; a
  SIGKILL with packed refs leaves `packed-refs.new`, which `unlock`
  did not remove. Folded in: setup's key a field of the setup record,
  an adoption window holding it, setup run again with a window open
  rewriting the configuration and the record alone and taking that key
  from the window or the release record; `--retire` refusing itself
  and a clone without `moved-from`; `unlock`'s fixed words in a source
  and in a new clone, the move abandoned only on the source's; the
  question saying what `y` drops, and a source whose release record is
  older than the import's refused; `#Requires -Version 7.4`;
  `packed-refs.new` in `unlock` and the branches; paths compared as
  `git -C` prints them; the record's form and the forms that write it;
  "no ref under `refs/waypost/`"; any failing read of the source its
  first branch; names outside ASCII unset, and `GH_*` and `GITHUB_*`
  checked again; Acceptance, the recovery ADR and the epic brought up
  to date.
- Pass seventy-two (revision 71): the `unlock` words, `packed-refs.new`,
  `#Requires` and the paths `git -C` prints held; but `--retire` naming
  the middle clone of a move in two steps still retired the only live
  clone, and a path compared misses a mount or UNC alias; setup run
  again in an adoption window with the record lost read the agent's
  `allowed_signers`; setup's key had no source when no way replaced
  it outside a window, and was a fingerprint where a check needs the
  key line; a copy restored within one span between releases passed
  the older-copy check, and the time's form could not be ordered by
  bytes; the `unlock` words did not put `retired` first; sh cannot
  unset `GIT_X-Y`; PowerShell 7.3 keeps the argument setting.
  Folded in: `--retire` refusing a retired clone and telling itself by
  a probe blob, not a path; `user.signingKey` checked as the next
  signature in that state; one rule for setup's key — the window, the
  release record's last adoption merge, `user.signingKey` before any
  adoption — kept as its key line, the content form refusing another
  key and naming `hold abandon`; a source holding the import's own
  release record without its window refused, and the time stored as
  `YYYY-MM-DDTHH:MM:SSZ`; window and release record parsed strictly;
  `retired` read first by `unlock`; a name sh cannot unset a refusal
  naming `env -u`; the snapshot read from the clone's own config file,
  includes refused; Acceptance, the recovery ADR and the epic brought
  up to date.
- Pass seventy-three (revision 72): `--retire` no longer retires the
  only live clone in any chain, `unlock` reads `retired` first, and the
  PowerShell facts held; but a new clone's first record holds no time,
  which the strict parse and the ordering of times did not allow for;
  the older-copy check fired on a live source after `hold abandon`
  with its tip unmoved, the record then byte for byte the same; `hold
  open` recorded setup's key unchecked, and the content form's refusal
  led back to it; setup run again with the record lost and another key
  in an adoption window had no way out; git prints `includeif.`; a
  record out of its form was missing from §3; `gh api -i` ends its
  lines in CR; the key's source and form were open; the probe's exit
  128 and alternates; sh's check before `unset`. Folded in: `none` as
  the first record's time; a generation in every release record, the
  older-copy check taken on it; `hold open` refusing a rotated or
  foreign setup's key and the content form naming setup run again
  after `hold abandon`; setup with a window open refusing only a
  rotated key and saying whether it is the window's; a move writing
  setup's key after its last steps; setup's key read from the `.pub`
  beside `user.signingKey`; `include.` and `includeif.` as git prints
  them; a form line in every window and release record and the broken
  state in §3 and the recovery ADR; the probe's codes, alternates and
  two concurrent `--retire` named; `Date`'s CR dropped, sh's names
  checked before `unset`, `updated_at` read as text through `--jq`;
  Acceptance, the recovery ADR and the epic brought up to date.
- Pass seventy-four (revision 73): the generation, `none`, the key
  checks in `hold open` and the probe held, and no loop was left; but
  the form line had no version, so the next change of form, or the
  recovery ADR's new fields, would make every record broken; comparing
  fingerprints of the `.pub` proved nothing, since `ssh-keygen -lf`
  reads the `.pub` first, while a `.pub` path as GitHub writes it, and
  a key in the agent alone, had no form; a rebuilt adoption root made a
  newer source look like an older copy; the recovery ADR's generation
  rule was narrower than the invariant; `CLICOLOR_FORCE` colours `gh
  api -i`. Folded in: a versioned form line, every listed version read
  and an unknown one a refusal, not a broken state; setup's key from a
  `.pub` path or the `.pub` beside a private path, `key::` and literals
  refused with the way to a `.pub`, no fingerprint compared; a window's
  roots kept as a list, the older-copy check by prefix; one more
  generation at every later writing of the record; `none` until the
  first release; `CLICOLOR_FORCE` unset; `GIT_X-Y` under a later bash
  named harmless; `hold abandon` refusing a release record out of its
  form in §3; a move writing setup's key as its last step before the
  nonce; Acceptance, the recovery ADR and the epic brought up to date.
- Pass seventy-five (revision 74): the versioned form, the generation,
  `none` and the prefix check held; but the move's new write of
  setup's key stood outside its five last transactions; a public key
  file without the `.pub` suffix is read by `ssh-keygen` and git
  itself, not the `.pub` beside it, and `~` and a relative path in
  `user.signingKey` were unresolved; the form line had no grammar,
  and an unknown version could not name its writer; the source's
  versions were first parsed after the retirement; five places still
  spoke of a single recorded root. Folded in: setup's key written with
  the move's lock in the fourth of its five last transactions; `user.signingKey`
  read through `--type=path`, absolute only, and the key read as
  `ssh-keygen` reads it, its fingerprint from that line; `<form>
  <version>` with an unknown version refused naming the versions read,
  a move checking them before the retirement, the setup record
  versioned too; the window's root the last of its roots everywhere,
  `hold abandon` closing every root's pull request and a resumption
  passing an older root over; the older-copy check comparing the
  window's kind, `B` and setup's key; Acceptance, the recovery ADR and
  the epic brought up to date.
- Pass seventy-six (revision 75): the move's fourth transaction, the
  form line's grammar, the window's root as the last of its roots and
  the older-copy check held; but a resumption appended any root it
  found, so S9 content after an adoption merge, or an abandoned
  window's root, could become the window's root; the key file was not
  read to the byte (CR LF, what a private key is, the separator), an
  absolute path on Windows was undefined, `:(optional)` passed
  `--type=path` but fails signing, and `hold scan` was both open in
  every state and refused on an unknown version. Folded in: the root
  appended in its own transaction right before the push and a
  resumption taking the window's root alone, any other passed over,
  no other content ever appended; the key line's ending, separator
  and private key headers fixed, `IsPathFullyQualified`, a raw `:(`
  refused; the explanation of why the key read is the signer
  corrected; the fourth of five transactions named so; the setup
  record in the fourth read strictly; `hold scan`'s exception and the
  hold kept on when it cannot answer; `hold release` with adoption
  put off naming every root's pull request; Acceptance, the recovery
  ADR and the epic brought up to date.
- Pass seventy-seven (revision 76): the root appended before the push,
  every kill point and the abandoned root's invariant held, as did
  the move's fourth step and `hold scan`'s fail-closed rule; but the
  pull request a resumption takes was not defined, so an agent's
  decoy could be taken again and again; the key file's bytes were not
  fixed, so a byte-order mark, UTF-16 or a last line without LF
  parted the two recipes from `ssh-keygen`; and the resumption's
  framing, roots without pull requests, `hold scan`'s refusals and
  who reads the setup record's version were loose. Folded in: a
  branch's pull request defined as the merge form reads it, a draft a
  refusal naming Ready for review there and at the merge form; the
  key file read as undecoded bytes, the `.pub` beside by the first
  rule alone, `\\?\`, `\\.\` and `//` paths refused; every run of the
  content form finishing first; roots named with their pull requests
  or as having none; `hold scan` refusing only what every reading form
  refuses; Again and the move reading the setup record's version;
  Acceptance, the recovery ADR and the epic brought up to date.
- Pass seventy-eight (revision 77): the branch's pull request, the
  draft refusal, roots named as having none and the setup record's
  version held; but a NUL before the key line parted dash from
  `ssh-keygen` and PowerShell, so "the key read and the signer cannot
  differ" was false there, and UTF-16 without a mark reached dash;
  two of revision 76's Acceptance vectors were split by the
  insertions; where the resumption runs, `hold scan`'s full list, the
  draft and closing as a denial of service, and the GitHub
  assumptions were loose. Folded in: a byte-order mark or a NUL
  anywhere refused, naming the encoding, and a probe signature at
  setup verified under the key read, so the claim no longer rests on
  reading `ssh-keygen`; the vectors put back in place; the resumption
  after the common checks and before the key comparison, a killed run
  taken over only on the same tree and tip; `hold scan` refusing the
  configuration snapshot and the lock files too; the agent's non-draft
  pull request taken and `already exists` read again; closing and
  drafting named beside retargeting; the draft checked last in the
  merge form; the refusal words for Windows PowerShell 5.1 and `//`;
  open question 2, the recovery ADR and the epic brought up to date.
- Pass seventy-nine (revision 78): the signing probe, the byte-order
  mark and NUL refusal, the resumption's place, `hold scan`'s list, the
  agent's pull request and the setup record's way out held, checked
  live; only editorial points were left: a vector split again by an
  insertion; the reason for refusing a mark wrong on Windows, whose
  OpenSSH drops it; the probe's message, signature file, verifier,
  principal, refusals and warning unstated, and "probe" meaning three
  things; the lock-file rule written only under `hold scan`; a private
  key copied by the NUL check; a killed S9 root said to be recorded;
  `gh`'s error words relied on; no vector for the setup record's way
  out. Folded in: each, the owner taking the probe's touch with its
  warning line and the refusal of a marked `.pub` on Windows for the
  two recipes' sake.
- Pass eighty (revision 79): the signing probe and the lock-file rule
  held, checked live; but checking a mark and a NUL on the public key
  alone let dash take a private key whose first line holds a NUL, and
  the check copied a private key that did not look like one; `-Y
  verify` reads its message from standard input alone; "another key"
  was a cause the recipe cannot tell; the setup record's way out could
  not tell a newer recipe's version from a lost one, and named two of
  the three sources of setup's key; "probe" still meant the proof in
  five places; the vector for `hold scan` without GitHub was dropped.
  Folded in: every key file checked for a NUL by `tr -dc` before any
  line is read, so no key byte is written; the message as `<k>`'s
  standard input, the reason for a fresh directory and the touch's
  prompt stated, the refusal named by what it checks; both ways out
  in the setup record's refusal; the proof named so everywhere; the
  `gh api` vector back; a failing `gh pr create` in S8 read again too,
  and the content form's refusal naming its way on.
- Pass eighty-one (revision 80): the NUL check by `tr -dc`, the
  signing probe, the setup record's way out and the proof's name held,
  checked live in bash and dash; but revision 80's sentence on a
  failing `gh pr create` in S8 promised a first branch `hold scan`
  lists where an approval of an agent's head is no chain of the
  owner's, against an older vector, and matched its pull request by a
  chain's top it has none of; the mark was said to be checked before
  any line is read; a key path could name `/dev/zero`; a vector named
  setup's key's sources loosely, and another tested a NUL in the first
  line only. Folded in: a form run again takes up the branch over the
  same `h`, `t` and `b` instead of signing anew, an agent's head's
  approval matched by the branch's tip and still no chain; a regular
  file required first, a NUL checked before any read and a mark on the
  first line; the vectors sharpened; the `sk-` signer on macOS
  recorded in the runbook.
- Pass eighty-two (revision 81): the regular-file check held, live in
  bash and dash with symbolic links; but taking up a pushed signature
  had no end for one the agent had already merged, so the owner was
  told to run the form again for ever; its place in S8's sequence was
  unstated, so a take-up could skip `less`, `[y/N]` or the push gate;
  the match left out the repository id, the branch's name and a choice
  of several, and read the content form's own take-up into it; a
  rotated-key vector promised an outcome the head checks never reach;
  and "a leaf" in PowerShell is not a regular file. Folded in: the
  take-up after S2–S4, the head checks, `less` and the first `[y/N]`,
  in place of `commit-tree`, the push gate and second `[y/N]` after
  it, `N` leaving the branch; a signature already an ancestor of the
  fresh tip said to be on the default, ending with success; the match
  by kind, parent, tree, base, repository id, verifying set and branch
  name, the first by full id; the rotated-key vector refused before
  any take-up; PowerShell's predicate named with Windows' reserved
  devices; vectors for a kill, `N`, a merged signature, a `.pub`
  beside that is no regular file and a symbolic link.
- Pass eighty-three (revision 82): no blocker, and the sh check held
  live; but S2 sent a head merged with a pin upgrade to render again
  before any take-up, a squash left the signature no ancestor of the
  tip, PowerShell's predicate read `[x]` as a pattern, compared device
  names with a case the lint forbids, and met Unix devices under
  `pwsh` off Windows; a vector put `N` at the first answer where S8
  put it at the second; the match by branch name missed a branch an
  "update branch" re-signed; the refusals of the head checks had no
  words and no place; reading again after `gh pr create` leaned on a
  fresh tip it never re-read, and the hold's check, a refusing push
  gate and several matches with one merged were unstated. Folded in:
  a head already an ancestor of the fresh tip, or its pull request
  merged, ended with success in S2; a match on the default by
  ancestry or by a merged pull request of its branch, over every
  match before one is chosen; any `waypost-approval/` branch matched
  by content; `N` at either answer and a refusing push gate leaving
  the branch named, the first answer searching read-only; the head
  checks before `less` with their words; the hold checked before a
  take-up over owner content; the PowerShell recipe refusing off
  Windows and its regular file proven by its open handle's `CanSeek`,
  `Test-Path -LiteralPath`, no names compared; vectors and the
  runbook mended.
- Pass eighty-four (revision 83): no blocker, `CanSeek` confirmed in
  .NET 8's source; but S2's early end came after the artifact and the
  signing line and missed a squash with a pin upgrade, sending it to
  render again; "merged" took any base; "update branch" was the word
  for a head that changes `allowed_signers` itself and could hide a
  rotated key brought back; the PowerShell recipe off Windows left its
  half of the shared vectors nowhere to run; `N` named one match, the
  open's exceptions printed .NET's message and a volume's handle could
  be read without end. Folded in: the early end in S3, before any run
  or artifact, by ancestry, by the pull request merged into the
  default of the recorded repository, or by a `waypost-approval/` pull
  request merged there whose head's only parent is `h`, every read
  printing numbers; the head checks' words, a key added back first,
  never "update branch"; the take-up over owner content limited to
  `waypost-approval/<root>`, ties by name, `N` and a refusing gate
  naming every match as a refusal; PowerShell's checks as functions
  CI runs through the AST, the entry point alone refusing off Windows;
  the open named with its modes, any exception the same refusal, 65 536
  bytes at most; vectors, the runbook and the recovery ADR mended.
- Pass eighty-five (revision 84): no blocker, the endpoint checked live
  against a squash-merged pull request; but "only parent `h`" missed
  the fence, run and approval chain §3 prescribes, so it was sent to
  render again or fenced anew; `pin.mjs` and a missing `W` were told
  to go through S9; PowerShell's `&` throws on `merge-base`'s exit 1;
  the endpoint pages at 30 and lists `merged_at`, not `merged`; the
  early end's place against the clone's own checks, a `finally` over a
  failed open, the AST's functions and a tie between an open and a
  closed branch were unstated. Folded in: the early end after the
  clone's checks and S7's fetch, by a merged `waypost-approval/` pull
  request whose head's tree is `h`'s, paginated, with `.merged_at`, the
  default compared inside the answer; S8's on-the-default by the same
  test, and a match there ending with success whatever the answer;
  words of their own for each head check; exit-code calls through
  `Process` in PowerShell; the stream's variable `$null` first, `Read`'s
  exceptions the same refusal, the byte limit's asymmetry stated;
  functions refusing by `throw`, paths left to the VM; ties to the open
  pull request; vectors for each.
- Pass eighty-six (revision 85): a blocker — a process started through
  `System.Diagnostics.Process` by a bare name runs a `git.exe` from the
  current directory, since `CreateProcess` looks there before `PATH`,
  and revision 85 sent the first calls of every run that way;
  `verify-commit` and `check-novalidate` answer by exit code too, the
  latter 255 on a bad signature, so a fork head could block setup for
  good; the tree test missed a re-signature after "update branch"; a
  deleted fork's `head.repo` is `null`; the local state's checks were
  credited to S6; the `finally`'s form, ties among open pull requests
  and the test's preferences were unstated. Folded in: every `FileName`
  an absolute path from `Get-Command` under the fixed `PATH`; the exit
  codes call by call, `check-novalidate` passed over on any but 0; the
  early end by a first-parent walk through signatures and "update
  branch" merges, 64 steps at most; `// 0` for a missing head
  repository; the reference, the form, the ties and the test's
  preferences named; vectors and the runbook.
- Pass eighty-seven (revision 86): a blocker — git's `verify-commit`
  exits 1 also when `<k>` is missing or broken, and in the hold forms
  "none verifies" means "no chain binds", so a broken signer disabled
  the hold; S8 kept the tree test S3 had dropped, and a vector
  contradicted the walk; the walk's merge step took any tree and
  counted no parents, and `compare` was named without its order;
  `ssh-keygen` had two sources of its path; `gh api …/protection` and
  `gh pr create`, whose failures the recipe reads, still went through
  `&`; `pwsh` and the children's working directory came from where the
  owner stood; `check-novalidate`'s other exits and `PATHEXT` were
  open. Folded in: a positive control on a fixed signed commit and its
  forgery before the three hold forms, else no answer and the hold kept;
  S8 as S3 finds it; one parent for a signature, two for a merge whose
  second is on the default by local checks, an owner's resolved
  conflict the owner's own content; `ssh-keygen` always `<k>`, git and gh by
  `Get-Command` ending in `.exe`; every call whose failure is read
  through `Process`; a private working directory and `pwsh` by its
  absolute path; `check-novalidate` 255 passed over, others refused,
  the residual named; vectors and the runbook.
- Pass eighty-eight (revision 87): no blocker, the control catching a
  missing, silent or always-good `<k>` live; but one vector caught no
  signer broken for one type, and the merge form's removal check went
  unlisted; the private working directory broke S9's `hash-object` and
  left the owner's relative paths in a temporary directory;
  `gpg.ssh.program` was never required set and absolute; the proof took
  any non-zero exit where the scan passes over 255 alone; the 404 body
  had no reader in sh. Folded in: a vector commit per type the keys
  read hold, in a bare repository of the run, its forgery a changed
  message under the same header, before every reading where none
  permits; S9's `hash-object` from the owner's directory, the owner's
  paths absolute first, the PowerShell directory by
  `CreateTempSubdirectory`; `gpg.ssh.program` under `user.signingKey`'s
  rule; the proof pinning 255, a 255 tried once more; the 404 read by
  its stderr line; the launch's reason; vectors.
- Pass eighty-nine (revision 88): no blocker, the control and its
  forgery checked live and the list of readings where none permits
  found whole; but git before 2.51 runs `gpg.ssh.program` unexpanded,
  so a `~` value passed the proof and failed every signature; the retry
  on a fresh `.sig` covered setup's scan alone; a clone's own `gpg.*`
  could make its `verify-commit` differ from the control's; S9's
  exception to the working directory was needless; gh's `DEBUG`
  fallback broke the 404's comparison; text and vectors lagged.
  Folded in: `gpg.ssh.program` read raw from the recipe's file and
  absolute as written, `~`, `%(` and `:(` refused; an exit 1 in the
  readings read once more and the control run again after them; the
  snapshot refusing `gpg.`; `hash-object` by `git -C` from the private
  directory; `DEBUG` unset and a differing stderr shown; PowerShell's
  `mktemp` named; vectors and the runbook.
- Pass ninety (revision 89): no blocker; but `extensions.worktreeConfig`
  carried `gpg.*` past the snapshot's refusal into the clone's
  `verify-commit`; `--global` read no `include` of the recipe's own
  file, though git signs with it; the retry's "never" hid a residual
  and set no order for the control after the readings; item 12 lagged;
  `:(`'s words, `CreateNew`'s names and handles, `GODEBUG` and the
  `DEBUG` phrase were loose. Folded in: every `verify-commit` run in a
  bare repository of the run's own on the commit copied there, with
  `-c gpg.ssh.program=<k>`, the same call and repository as the
  control, the snapshot's `gpg.` refusal dropped as needless; an
  `include.` or `includeif.` in the recipe's own file refused; the
  control after the last reading and before anything the answer
  permits, its vector read once more on 1, the residual of two
  failures named; `:(` in fixed words; `CreateNew` by
  `GetRandomFileName`, disposed before any child; `GODEBUG` unset;
  item 12, vectors and the runbook.
- Pass ninety-one (revision 90): a blocker — revision 90 dropped the
  snapshot's `gpg.` refusal, but `commit-tree -S` still signs in the
  clone, where a local `gpg.ssh.program` or a `config.worktree` under
  `extensions.worktreeConfig` would hand the owner's key to another
  program (reproduced); the copy's strict `hash-object` refused
  headers S7 lets in; the copy's id was never compared; the run's
  repository had no object format and took a template and the
  recipe's own file; two failures on a valid signature still read as
  none; stale text. Folded in: the snapshot refusing `gpg.`,
  `user.signingkey`, `extensions.` but the object and ref formats, and
  any `config.worktree`, without a `[y/N]`, and every `commit-tree -S`
  naming `<k>` and the key by `-c`; the copy by `--literally`, its id
  compared, in a fresh subdirectory made `--template=` with the
  clone's object format and an empty `GIT_CONFIG_GLOBAL`, the vectors
  in each format, S7's `init` SHA-1; a second 1 on a signature
  `check-novalidate` accepts under a key of the set no answer; the
  control before any answer is printed; `CreateNew` retried on a taken
  name alone; vectors and the runbook.
- Pass ninety-two (revision 91): a blocker — the new "no answer" read
  a certificate as the owner's key, so an owner's content rewrapped in
  an agent's CA and approved as an agent's head would keep every hold
  for good (reproduced); the residual of revision 90 was dropped, not
  mended; `-c user.signingKey=<key line>` signs only through an agent
  for `ssh-` keys and fails for the rest; the snapshot's list of
  refused keys left `hook.*`, `core.sshCommand` and `commondir`; the
  scan's throwaway repository took a template; SHA-256 vectors for a
  clone S7 makes SHA-1. Folded in: the bare key line alone, `-q -n
  git`, a certificate never counting; the residual named again; the
  `-c user.signingKey` dropped, the key read from the recipe's file;
  the snapshot an allowed list of `init`'s and setup's keys, any other
  refused with `--unset-all`, `commondir` and a non-empty `hooks/` too;
  the throwaway `init` as S7's; the run's repository SHA-1, the
  per-format vectors dropped; Moved's words; vectors.
- Pass ninety-three (revision 92): no blocker, no other rewrapping of
  SSHSIG's fields found; but a `gpgsig` header moved before `tree`
  makes git refuse what `check-novalidate` accepts (reproduced), kept
  out today by the approval form and GitHub's fsck alone; the refusal
  advised `--unset-all` for format keys, hiding every ref; a key twice
  had a vector but no rule; item 12 lagged; the SHA-256 vector still
  named the recipe; the "no answer" reading's exits were loose. Folded
  in: "no answer" on git's header order alone; format keys judged
  first in their own words, `setup --from` named; any key twice
  refused, the snapshot judged before setup writes; the key pinned by
  `-c user.signingKey=<absolute path>`; the reading's exits; the
  throwaway's `--ref-format`; vectors, the fsck assumption and the
  runbook.
- Pass ninety-four (revision 93): a blocker — on a `<k>` before
  OpenSSH 8.7, which ignores `-O print-pubkey`, any agent's commit
  signed by its own key gave "no answer" for good, the control proving
  `verify-commit` alone; a vector still advised `--unset-all` for
  `extensions.worktreeConfig`; "git's order" left the split's
  continuation, line ending and NUL open (a TAB continuation and a NUL
  reproduced); "before setup writes anything" and "`setup --from`" did
  not fit every way. Folded in: setup's `print-pubkey` proof in every
  control, OpenSSH 8.7 named; the format rule narrowed to the object
  and ref formats with their own words, reftable by `refs migrate`,
  another object format by New; git's own form a `cmp` of the commit
  with its signature put back as git puts it, required of every
  judged signature, no NUL; the snapshot judged before the first
  config write and before `init` in a standing repository; vectors,
  item 12 and the runbook.
- Pass ninety-five (revision 94): a narrow blocker — the form check ran
  before `verify-commit` but outside the control, so a missing or
  failing `cmp` read an owner's binding chain as none between two
  passing controls (reproduced); the control's proof over every type
  contradicted the vector of a `<k>` broken for a type no key holds; a
  format version 1 without the three keys, as a partial fetch leaves
  it, had no words and no way out; §3's rule for CI lacked git's own
  form. Folded in: the control over the whole judgment, `cmp`'s exits
  named; the proof on the types the keys read hold; the format judged
  by the object and ref format keys, the version last with its own
  words, the commands by `--file`, since `git -C` dies on an extension
  it does not know (reproduced); the same form for CI; every fresh
  signature judged before a push; positive vectors of the form.
- Pass ninety-six (revision 95): *accept*, no blockers. Its five findings
  are left to the code, as acceptance criteria of the story "The audit
  workflow and the signing recipes as code, with a test per invariant".
- Planning the first story (2026-12-22) found four passages the code could
  not follow as written, corrected in revision 96 with no decision
  changed: `update-index` without `--replace` fails when a directory
  became a file (reproduced); a `Waypost-Scope-Approval` line in an
  indented paragraph passed the check its own test wanted it to fail
  (reproduced); `isUtf8` is exported by `node:buffer`, which the closure's
  list lacked; git without `HOME` does not see `safe.directory`.
- Two critic passes on the first story's code (2026-12-22): *accept with
  fixes*. Revision 97 takes what they changed here, with no decision
  changed: the pathspec form, since an exact one missed a change in a
  tree out of order and let a stale approval pass (reproduced); views
  exempt only in a vault with a candidate in force, since a landed draft
  freed a protected `graph.md` (reproduced); reads by batches and a 1 MiB
  limit on a candidate, since two green pull requests of large files could
  stop every later run (reproduced at a smaller limit); grafts, the
  commit-graph file and shallow clones (reproduced); what the closure's
  lint bans; and four wordings the code had made exact.
- A third pass, on those fixes (2026-12-22): *accept with fixes*, one
  blocker — a tree entry named `lib/a` whole landed green, then stopped
  every later run, and hid a revocation from a freshness check of two
  paths (reproduced). Folded in: malformed trees refused in the range that
  adds them; a fence commit's views the exempt ones alone; no limit for a
  file without `protect`, as §2 already had it; a range complete in a
  shallow clone still judged, as §5 has it.
- A fourth pass, on those (2026-12-22): *accept with fixes*, no blocker.
  Folded in, each reproduced: the walk over the trees is the closure's
  own, since `rev-list --objects` left out a malformed tree of older
  history and died on a file entry naming a tree; the range holds no
  commit of the base, dated ahead or seen through a shallow clone.
- Revision 98 (2026-12-26) aligns §1, §2, §4, §5 and Acceptance with `scope
  check`, `scope audit`, `waypost commit` and `waypost merge` as built, after
  a critic pass on their code (*revise*: a folder turned link left a commit
  unjudged, the restore command erased what another session had staged, and a
  protected path went back to the base without a word; each reproduced and
  fixed) and a reviewer pass on the story (an ordinary commit of a session
  whose claimed story a team works on was refused; an ADR in force went back
  to the base without a word). It records one decision of the owner: an evaluation that cannot run
  warns and lets the commit through. It settles three points otherwise than
  before: discovery keeps no cache, since a tree's candidates are read in
  under 0.1 s here; a commit whose parents are not the expected ones is
  judged, where it was to be refused unread; and a path put back to the base
  is a warning, where §1 read as a refusal. The rest says what the text left
  open: the exit code of `--dry-run`, a claim that is not to be named, tags,
  pinned paths and the flags of `waypost merge`.
- Revision 99 (2026-12-27) opens the story "Signatures in the scope audit:
  key lines, shared vectors and scope audit --keys", one of five cut that
  day from "The audit workflow and the signing recipes as code, with a test
  per invariant"; the five findings of pass ninety-six are now with "The
  owner's signing recipes, with a test per invariant S1 to S12". It
  corrects what the code could not follow: `pin.mjs` starts git as well, so
  two modules hold `child_process`; the closure cannot run `ssh-keygen -l`,
  so it decodes a key itself; `verify-commit` exits 128 for a committer
  date from 2^63 (reproduced); a comparison made in the closure has no
  failure of its own; `sk-` vectors made in software pass git and
  `ssh-keygen` (reproduced). It adds a question found on the way,
  whether a signature must say the key was touched.
- Pass ninety-seven (revision 99): *accept with fixes*, no blocker. Folded
  in, each reproduced: without `ssh-keygen` git answers 1, a fence commit
  read as an ordinary one and what it pinned passed — a listed key's
  signature that does not verify is now no answer, the one rule this
  revision adds; `ssh-keygen` reads blobs naming another type, so a list
  the recipe took could have stopped every run — the names are now held
  byte for byte by both, 1278 mutated keys read alike (OpenSSH 10.5p1); a
  2^63 date matters only under an SSH signature; precondition 2 claimed
  more of a touch than was measured; the question about it lacked its
  ways out.
  The same critic then read the fold-in alone: *accept with fixes*, no
  honest flow stopped, and one gap — a listed key written with a needless
  zero is the same key as the one in the signature, though not the same
  text (reproduced), so the two are compared as decoded. The owner then
  answered the question: no code (Alternatives).
- Critic pass on the code of that story (2026-12-28): *accept with fixes*,
  no commit, key, list or setting found that makes the closure count what
  the owner did not sign or drop what they did. In this text it corrects
  one claim: an owner's own signature does not always verify, since git
  from 2.45 re-encodes a message that is not UTF-8 after signing it
  (reproduced with 2.54). It adds the residual on two signature headers.
  The rest was in the code: the vectors held neither the marks a principal
  and a comment may have nor a commit with more headers than the plain
  one's, so a recipe that differs there would have passed them. A reviewer
  pass the same day found two rules of the form that no vector held, a NUL
  in the signature's own header and two headers in a SHA-256 repository;
  both are vectors now.
- The owner's answers on the review (2026-12-28), before its code: a file
  too large to show gets one `[y/N]` of its own, and `scope show` is
  dropped (Alternatives). Revision 100 gives the lines of the review and
  the reasons of `refused` as closed lists. The planner's prototype, thrown
  away, showed what the text had wrong: a diff by paths cannot name one
  that is not UTF-8, an empty file has an empty diff for a good reason, a
  `"` inside a `why` could add words that read as the audit's (reproduced),
  and a fold-alike of `.github` held by both sides stopped every push. Over
  3,000 random histories, 42,470 pairs, the signature it offered settled
  what it said and left what it said.
- Critic pass on revision 100 (2026-12-28): *accept with fixes*, folded in.
  One blocked the code: a long line folds in `less`, and an agent pads one
  so that whole rows read as the audit's `decides`, `verdict` and `sign`
  (reproduced); the recipe now numbers every row. The rest was words that
  were not true in some state — a fence that settles a zone's file unnamed,
  an unreadable ADR deleted and called repaired, the owner's own commit
  called a merge, a missing `(allowed)` that says nothing — and places the
  new lists had not reached. The same critic then read the fold-in alone:
  *accept with fixes*, no honest flow broken; an agent's merge over the
  owner's fence commit read as the owner's change, and PowerShell's rule,
  followed to the letter, folded once more past its number.
- Critic passes on the other stories' code and on the runbook
  results are due before acceptance.

---

*Last updated: 2026-12-28*
