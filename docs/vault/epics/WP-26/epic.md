---
type: epic
id: "WP-26"
title: "Scope and protected zones"
status: planned
priority: p2
created: 2026-12-01
updated: 2026-12-27
external_refs: {}
tags: []
code_refs: ["scripts/audit", "scripts/lib-frontmatter.mjs", "tests/scope-text.test.mjs", "tests/scope-closure.test.mjs", "tests/scope-reader.test.mjs", "tests/scope-rule.test.mjs", "tests/scope-oracle.test.mjs", "tests/scope-history.test.mjs", "tests/scope-history-trees.test.mjs", "tests/scope-history-oracle.test.mjs", "tests/lib-frontmatter.test.mjs", "tests/lib-node-index.test.mjs", "tests/lib-vault-facts.test.mjs", "tests/helpers/scope-repo.mjs", "tests/helpers/closure-lint.mjs", "tests/helpers/random.mjs", "tests/helpers/scope-memory.mjs", "tests/helpers/scope-oracle.mjs", "scripts/doctor-scope.mjs", "scripts/story-scope.mjs", "scripts/doctor.mjs", "bin/cli/artifacts.mjs", "bin/cli/status.mjs", "docs/how-it-works.md", ".github/workflows/ci.yml", ".github/workflows/release.yml", "tests/doctor-scope.test.mjs", "tests/story-scope.test.mjs", "scripts/scope.mjs", "scripts/commit-scope.mjs", "scripts/team-legacy.mjs", "tests/team-cli.test.mjs", "scripts/story-ref.mjs", "scripts/commit.mjs", "bin/waypost.mjs", "bin/cli/help.mjs", "agents/reviewer.md", "docs/cli-reference.md", "tests/scope-cli.test.mjs", "tests/scope-commit.test.mjs", "tests/scope-merge.test.mjs", "tests/helpers/scope-checkout.mjs", "scripts/lib-vault-files.mjs", "tests/team-cli.test.mjs", "tests/no-vault.test.mjs", "tests/commits.test.mjs", "scripts/brief.mjs", "scripts/diff-refs.mjs", "tests/helpers/ssh-signature.mjs", "tests/scope-signatures.test.mjs", "tests/scope-pin.test.mjs (planned)", "tests/scope-workflow.test.mjs (planned)", "tests/scope-pin-upgrade.test.mjs (planned)", "tests/scope-review.test.mjs", "tests/helpers/scope-review-lines.mjs", "tests/scope-review-output.test.mjs (planned)", "tests/helpers/scope-recipe.mjs (planned)"]
review_status: pending
reviewed_at: null
---

# WP-26: Scope and protected zones

| Field | Value |
|---|---|
| **Status** | planned |
| **Priority** | p2 |
| **Created** | 2026-12-01 |
| **Updated** | 2026-12-11 |

---

## Goal

A story's scope and protected zones work as the ADR "A story's scope and
protected zones: a reminder at every entry, a refusal at commit" decides:
`waypost commit` refuses a zone path without a basis, and a required CI
check, run from a definition the agent cannot change, refuses what lands
without one; the owner approves from a signing clone with a recipe they
have read.

## Context

Break-glass and recovery from a broken window are split into the ADR
"Scope audit recovery: break-glass, and re-adoption when the hold's
record breaks" (proposed), decided after a live run on a throwaway
repository and before adoption in this repository; until then a broken
state fails closed. The ADR stays
`proposed` until its implementation story — the audit
workflow (invariants R1–R6) and the signing recipes (S1–S12) as code, a
test per invariant and the live runbook on macOS, Linux and the Windows
VM — is done, its open question 2 is answered on a throwaway
repository, open questions 3 and 4 are settled, and `package.json`
`files` leaves out `docs/vault` and `docs/.waypost`. Its acceptance is itself a signed fence commit that the audit
judges, so the rule, the closure, the adoption commit, the App and the
rulesets come first. This epic holds that work, apart from the
rule-compliance work, which waits for this ADR.

## Stories

| Story | Status | Description |
|-------|--------|-------------|
| `story-the-scope-rule-in-its-audit-closure-checked-by-an-oracle-over-random-histories` | done | the rule, the fold, the reader, the trailer parser and the plumbing in `scripts/audit/`, and the oracle |
| `story-doctor-checks-zones-and-story-scopes-and-waypost-story-scope-add-writes-one` | done | `doctor`'s zone and scope checks, `story scope add` |
| `story-the-scope-rule-its-closure-waypost-commit-and-scope-check` | done | `commit`, `merge`, `scope check`, `scope audit` |
| `story-signatures-in-the-scope-audit-key-lines-shared-vectors-and-scope-audit-keys` | done | key lines, the signature vectors, `scope audit --keys --repository` |
| `story-the-owners-review-what-a-signature-would-settle-printed-safely` | in-progress | `review.mjs`, owner-safe output, the entry point `scope-audit.mjs` |
| `story-the-audit-workflow-and-the-signing-recipes-as-code-with-a-test-per-invariant` | planned | `pin.mjs`, `scope-audit.yml` (R1–R6) under test, the pin-upgrade review |
| `story-the-owners-signing-recipes-with-a-test-per-invariant-s1-to-s12` | planned | the owner's recipes (S1–S12), cut again at its plan |
| `story-the-live-runbook-of-the-scope-audit-on-github-macos-linux-and-windows` | planned | the live runbook on GitHub, macOS, Linux and the Windows VM |

<!-- Still to draft, in the ADR's open question 1 order: the recovery
ADR's live run on a throwaway repository and, if it is accepted, its
implementation in the recipes of the `W` this repository adopts, since
recovery code reaches a frozen repository only through that pin; the hook is its own
story after them, its tests part of the ADR's Acceptance. No story hangs on a
spec whose `adr` is this ADR: `waypost ready` lists such a spec's
stories only once its ADR is accepted, and this ADR waits for them. -->

## Expected Results

- [ ] Every item of the ADR's Acceptance holds, invariants R1–R6 and
      S1–S12 each by a test named by its number.
- [ ] The live runbook passes on macOS, Linux and the Windows VM —
      on Linux including `gpg.ssh.program = ~/…` refused under the VM's
      git 2.47, naming the expanded path, and git's own signature under
      that value failing there, as the premise holds, on macOS including the signing
      probe under an `sk-` key, touched
      after its warning line, through an `ssh-keygen` with FIDO built in
      (Homebrew's `openssh`) or `SSH_SK_PROVIDER`, the signer used
      recorded, and S8's take-up against GitHub after a kill between the
      push and `gh pr create`, under the agent's pull request from the
      owner's branch, with a pull request's head sha read late, and
      after the signature merged by a merge commit and by squash, a
      squash with a pin upgrade included, a fence, a run and an
      approval squashed together, and a re-signature after "update
      branch" on the approval branch squashed, and on
      the VM including a path not valid UTF-8 checked out by Git for
      Windows onto a zone's file (refused as in every zone), setup's
      `print-pubkey` proof with `-q` on the fixed vectors against the
      VM's own `ssh-keygen`, a commit signed under a certificate in a
      fork's pull request head (its subject key rotated), a revoked
      approval of `src\auth.js` judged as on Linux, S9 content built
      and pushed on a tip holding `docs/aux.js`, adoption replacing a
      `.github/waypost` that holds `a\b`, S9's checks after `mktree`
      (a duplicate, a file/directory clash, `.git`, an emptied tree)
      with PowerShell feeding it from a file of bytes, a symlink in the
      owner's directory refused unread, a junction copied by
      `robocopy /E /SL /SJ /R:0 /W:0` refused, hidden or not, whether
      `/SL` needs elevation there recorded, a OneDrive
      placeholder passing and what `cp` from Git Bash does to a link
      recorded, `[y/N]` read from the console and `Out-Host -Paging`
      working under `-NonInteractive`, an
      executable file kept `100755`, a CRLF file beside an owner's
      `.gitattributes` refused, PowerShell's pipes copied as bytes, a transaction killed after its
      prepare recovered by `unlock`, a rotation written there read on
      macOS after `--from`, a move killed after its source's retirement
      finished from the VM, `IsInputRedirected` refusing a piped `y`, a `git.exe` in the
      launch directory never run, `pwsh` launched by its absolute path
      from outside every checkout, `gh api …/protection` answering 404
      read without an exception and gh's exact stderr line recorded,
      `<k>` removed after setup leaving the hold kept, S9 built with the
      private working directory, whether a fresh `.sig` ever gets a 255
      and a valid commit's `verify-commit` ever an exit 1 under Defender
      recorded, the copy into the run's repository keeping every id
      through PowerShell's byte path, a message not in UTF-8 included,
      `git config --file <git-dir>/config --list --null` of a fresh S7
      clone recorded on the VM
      and on Linux against the recipe's list, a commit with `gpgsig`
      before `tree`, one between `tree` and `parent` and one with a NUL
      in a header pushed to a scratch repository and GitHub's answers
      recorded, the VM's `check-novalidate` on a key outside the set
      recorded,
      a taken `CreateNew` name retried (the `HResult` PowerShell's
      `catch` sees), an empty `GIT_CONFIG_GLOBAL` under an elevated
      `pwsh` or a redirected `%TEMP%` still reading, `merge-base` exiting 1 and
      `verify-commit` exiting 1 read as a no, a fork head with a bad
      signature passed over by setup's scan,
      `user.signingKey` as `C:/…`, `\\server\share\…` and `~/…` taken and
      as `/c/…` or `C:x` refused, a CRLF `.pub` taken, a UTF-16 `.pub`
      written by Windows PowerShell 5.1's `>` refused, `\\?\C:\…`,
      `\\.\…`, `//server/…`, `/…` and `\…` refused, `C:/…/CON`,
      `C:/…/NUL`, `C:/…/CONIN$` and a superscript `COM¹` refused as no
      regular file, which check refused — `Test-Path`, the open or
      `CanSeek` — recorded, and a `NUL.txt` as the build treats it, the
      PowerShell recipe's half of the shared vectors that open a file,
      read the console or meet a junction, the signing probe
      made through the VM's `ssh-keygen` with its warning line shown, a
      `.pub` with a UTF-8 byte-order mark refused and what the VM's
      `ssh-keygen` signs with from it recorded,
      `Git_Config_Parameters` removed by the case-blind match and
      `GıT_CONFIG_PARAMETERS` (U+0131) removed as a name outside ASCII,
      `--retire` naming its own clone through another case, a junction,
      `subst` and `\\localhost\c$` refused by the probe or by
      `safe.directory`, whichever refused recorded, PowerShell 7.3
      stopped by `#Requires`, the parser test run by `pwsh`, a `.git` file in an owner's
      subdirectory passed over by both recipes, and what GitHub's push accepts (`..`, a
      zero-padded mode, a long `.gitattributes` line, a branch named
      `a/refs/heads/main` from the agent's App) recorded.
- [ ] The recovery ADR decided after its live run on a throwaway
      repository, before adoption in this repository: accepted and
      implemented in the adopted `W`, or rejected with its fallback
      named.
- [ ] Open question 2 answered on a throwaway repository; open
      questions 3 and 4 settled.
- [ ] `package.json` `files` without `docs/vault` and `docs/.waypost`.
- [ ] Adopted in this repository: everything the ADR's "What changes /
      This repository" lists — the agent's private App on this
      repository only, every App registered as its precondition 1 says, the tag,
      approval and hold rulesets (the hold with `update` and `deletion` and the
      owner's user in `pull_request` bypass), the audit's ruleset in its
      full form (the check with the strict policy, a pull request
      required with its closed parameter list, force pushes and deletion
      blocked), the repository allowing merge
      commits and no rebase merges, no classic protection rule on the
      default, deputies within the allow-list,
      coding agents on GitHub and code scanning's default setup off,
      every action pinned by SHA — and the adoption
      commit merged under the hold through the merge form, the check
      required, and the hold disabled only after the first owner pull
      request is merged on the adoption merge, `hold release` closes
      the recipe's window and `hold scan` is empty, the times the hold was made
      active and disabled recorded in an ops note.
- [ ] A critic pass on the implementation's code and runbook results.

## Dependencies

- GitHub's Actions policies: one allowing `pull_request_target` for the
  audit's workflow path (blocked by default in public repositories from
  2026-12-02), and one keeping the event from every other workflow
  (measured 2026-12-27).

## Open Questions

- [ ] The ADR's open question 2 (GitHub behaviour on a throwaway
      repository), on which the hold ruleset and the merge form rest.
      The part the check itself stands on is answered: [Ask GitHub on a
      throwaway repository whether the scope audit can run
      there](../../ops/ask-github-on-a-throwaway-repository-whether-the-scope-audit-can-run-there.md).

## Related

- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md)
  (ADR, proposed)
- [Scope audit recovery: break-glass, and re-adoption when the hold's
  record breaks](../../adr/scope-audit-recovery-break-glass-and-re-adoption-when-the-holds-record-breaks.md)
  (ADR, proposed; split out at the scope ADR's revision 51)

---

*Last updated: 2026-12-27*
