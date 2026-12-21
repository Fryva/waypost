---
type: adr
id: "scope-audit-recovery-break-glass-and-re-adoption-when-the-holds-record-breaks"
title: "Scope audit recovery: break-glass, and re-adoption when the hold's record breaks"
status: proposed
date: 2026-12-04
authors: ["Ivan Morozov"]
tags: []
external_refs: {}
supersedes: null
superseded_by: null
review_status: pending
reviewed_at: null
drafted_by: {"harness":"claude","provider":null,"date":"2026-12-04"}
related: "A story's scope and protected zones: a reminder at every entry, a refusal at commit (proposed; this ADR's parent, amended here)"
code_refs: ["scripts/audit (planned)"]
guards: []
---

# Scope audit recovery: break-glass, and re-adoption when the hold's record breaks

| Field | Value |
|---|---|
| **Status** | proposed — split from the scope ADR at its revision 51 (2026-12-04), revised after critic passes 52 to 95; not yet decided |
| **Date** | 2026-12-04 |
| **Authors** | Ivan Morozov |
| **Related** | A story's scope and protected zones: a reminder at every entry, a refusal at commit (proposed) |

---

## Context

The ADR [A story's scope and protected zones: a reminder at every entry,
a refusal at commit](./a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md)
(the *scope ADR*) makes a required CI check refuse
zone changes without a basis, and lets the owner add their own content
and approvals from a signing clone under a **hold ruleset** that keeps
everyone but the owner off the default branch while a **window** is open
(its S6, S8 and S9). Its healthy path is closed: `hold open`, owner
merges through the merge form, `hold release` checking that the window
is kept up to the tip (in an adoption window every first-parent step
since `B` an owner merge; in an S9 window `B` an ancestor and the
audit's ruleset unchanged in its full form, or up to an owner merge
removing the audit whole), `hold abandon` while no adoption is
released, and a clone moved by `setup --from` or set up again in
place.

Everything else is a **broken state** there (its §3), of two kinds.
GitHub's: the audit cannot run or pass (a pin whose `W` is no longer
served, a broken render), so the required check stops every merge.
The recipe's: a window not kept up to the tip, the release record's
tip not an ancestor of the tip (a force push), a ruleset's `updated_at`
changed since the window or the release record, no release record (a
clone lost without a copy, which a new clone after adoption cannot
replace), a window or release record out of its form, every owner
key lost. The scope
ADR fails closed on both: the owner's forms refuse — no S9 content, no
approval — and the way out is this ADR. The agent cannot cause the
recipe's kind, and GitHub's only by exhausting a private repository's
Actions minutes or storage; the owner can (a web merge in an adoption window, a ruleset switched
off and on, a lost clone or keys), and so can a GitHub-side failure.

Revisions 44–50 of the scope ADR carried break-glass and re-baseline
inside it. Critic passes 47–51 found a new way to lose state in each:
the recipe's local records (window, release record, re-baselined spans,
rotated keys) and what can be derived from git objects pulled in
opposite directions, and every pass found a case — a lost clone, a force
push, `gc`, a re-baseline before the first adoption — the records did
not cover. Recovery is rare, its failure is fail-closed (a frozen
default branch, not a bypass), and its correctness depends on GitHub
behaviour best observed rather than argued. So it is split out, to be
decided after a live run on a throwaway repository.

## Decision

Not taken yet. This section holds revision 50's design as the starting
point, with what critic passes 51 and 52 found still open. Nothing here
is implemented before this ADR is `accepted`. In Waypost it is decided
— accepted or rejected — after its live run and before the scope audit
is adopted in Waypost's own repository (epic WP-26).

### What it amends in the scope ADR

- **S6**: a form of the audit's ruleset read `disabled` with exactly the
  rules S6 requires, taken by the merge form under `--break-glass` and
  by `hold open --break-glass`; the scope ADR now says no form takes
  the ruleset disabled.
- **S8**: the window's states (break-glass, and an adoption window
  flagged re-adoption with its key), the forms `hold open
  --break-glass <note>`, `hold rebaseline [--key <fp>] [--from <id>]`
  and the merge form's `--break-glass <note>` (the window's note
  required), and the release record's re-adoption merges with their
  keys and the span decisions with their notes' hashes; the scope ADR
  now says every state but its own is broken.
- **S9**: re-adoption's clean-up — whatever stands at
  `.github/waypost` and the Dependabot names cleared, every workflow
  file of the new tree read whole through `LC_ALL=C cat -vet` against
  precondition 4's checklist — and the restoring of a key a broken span
  removed when the owner names it.

### Starting point (scope ADR revision 50)

- **Break-glass** suspends the requirement when the audit cannot run or
  cannot pass. Inside a window, `hold open --break-glass <note>` marks
  the window break-glass, keeps its `B` (and an adoption window's flag
  and key), and waits until the audit's ruleset reads `disabled` with
  exactly the rules the scope ADR's S6 requires. Only the owner merges,
  only S9 content through the merge form with `--break-glass <note>`;
  the agent's pull requests wait, and a fix of the agent's lands only as
  content the owner rebuilds. The owner re-enables the audit's ruleset
  and runs `hold release`, which passes only when every first-parent
  step since `B` is an owner merge.
- **Re-baseline** restores `B` when the record of a checked span is
  broken. It does not judge the span step by step: check runs are
  deleted with the Actions retention period, and merge trees made while
  the audit's ruleset was off are the agent's. It **re-adopts the
  audit's own zone** instead. `hold rebaseline [--key <fp>] [--from
  <id>]` shows the span — the paths `diff-tree -r --name-only` finds
  between the release record's tip and the fresh tip, ADR candidates and
  the rest of `.github/` first, then each first-parent step in hex —
  through `less`, then asks `[y/N]` and a note whose hash the release
  record keeps, and opens an adoption window flagged re-adoption on the
  fresh tip, keyed to setup's key or, with every key lost, to the
  `user.signingKey` whose `ssh-keygen -lf` fingerprint is `<fp>`. The
  owner disables the audit's ruleset, writes the audit's own zone as
  adoption content (`pin` and `scope-audit.yml` from the release
  record's tip, compared with `cmp`; without a record, `pin` from a `W`
  reviewed in S1's scratch repository with `D` recomputed and
  `scope-audit.yml` read whole under S11; `pin.mjs` compared with
  `<W>:scripts/audit/pin.mjs`; `allowed_signers` with the owner's keys
  alone), merges it, re-enables the ruleset, and the window closes only
  on a moved tip, never with the ruleset disabled, and only once the
  last owner merge has a successful run. A decision against the span is
  owner content merged in the same window. Re-baselined spans are
  recorded and left out of the chain and rotated-key accounting.
  Induction restarts from the re-adoption merge.
- **Details revision 50 fixed**: break-glass in an adoption window only
  marks the window (nothing is required yet), keeping its flag and key;
  `hold rebaseline` checks the hold and the audit's ruleset as they are
  now, compares no recorded `updated_at` and closes any open window; a
  re-adoption window never closes on a tip still `B` nor with the
  audit's ruleset disabled; its first merge must be adoption content.
- **Revision 50's Acceptance items for recovery**, carried here as the
  test list to revise: `hold rebaseline` after the hold failed or was
  switched off and on mid-window, a forgotten `release` with agent
  merges, a force push past `B`, a clone set up after adoption, and
  every key lost with `--key` — each opening a re-adoption window that
  `release` closes, the span's `.github/waypost` and Dependabot names
  gone and its workflow files read whole, a merge whose tree differs
  from its green second parent changing nothing; `hold open
  --break-glass` in adoption's window after the check was made
  required — accepted; `release` of a re-adoption window on a tip
  still `B` or with the ruleset disabled — refused; S9 content built
  before `hold rebaseline` as the window's first merge — refused;
  re-adoption's `pin` or `scope-audit.yml` differing from the release
  record's tip — refused; both owner keys removed in a span — restored
  when named; break-glass from an adoption window — keeping its flag
  and key, closed only on a successful run; the span's decision asked
  after the paths are shown, its hash in the record; a break-glass
  merge with another note — refused. Runbook: break-glass under the
  hold with its ops note, the agent's merge in its window refused and
  the owner's through the merge form with `--break-glass`; every key
  lost, a new `allowed_signers` merged by re-adoption with `--key` and
  the next approval green.

### Open after critic pass 51

1. **No trusted values before or without a release record's audit.**
   A re-baseline whose release record's tip holds no audit (before the
   first adoption, or after "audit removed whole") has nothing to
   `cmp` against. The scope ADR now covers the pre-adoption case by
   `hold abandon`, or, with the clone lost, by the owner's web merge
   removing the adoption and a new clone; after "audit removed whole"
   the release record holds no adoption merge, so that case is the
   pre-adoption one.
2. **The span is undefined** without a release record (no start) and
   after a force push (the record's tip no longer an ancestor).
   Candidates: the span as `rev-list --ancestry-path <start>..<end>`
   (item 7 rules out a first-parent walk) with `--from` the owner's
   decision rather than display; or
   spans and adoption keys recorded in signed objects on the default
   (a trailer in re-adoption content) rather than in the clone. The
   scope ADR's binding by freshness (its S8) removed the chain
   accounting spans used to exclude; the rotated-key accounting is what
   remains to bound.
3. **Tags.** A tag ruleset disabled in a broken span lets the agent
   create tags whose runs get rights and secrets (scope ADR
   precondition 4). A re-baseline shows only default-branch paths; it
   should list tags added or moved since the release record (a
   `ls-remote --tags` snapshot kept there) and the runbook should
   delete them and check their runs.
4. **A forged successful run in re-adoption.** When the re-adoption
   merge is the window's only owner merge, its run executes the
   `pin.mjs` of `B`, which the agent may have written in the span.
   Require an owner merge after the adoption merge, or check the run's
   `wf` and `W` as the scope ADR's S2 does.
5. **What the span display can classify.** A recipe of `git`, `cat`,
   `tr` and `cmp` cannot read frontmatter, so "ADR candidates" are at
   best every `adr/*.md`; `core.quotePath=true` must be explicit; what
   `--from` does beside a release record must be said. A pure diff
   hides temporary changes to `.github/actions` or a copied workflow
   that already ran with the default's rights.
6. **Keys a broken span removed.** Re-adoption may restore an owner key
   the agent removed, but only one the owner names, and never one the
   recipe recorded as rotated.
7. **The span's own line** (critic pass 52). The scope ADR no longer
   relies on a pull request rule or on any first-parent line for its
   rule, its binding or its S9 windows; a span's display still must not
   trust `rev-list --first-parent` over a span the agent may have
   reordered, and must be defined by ancestry.
8. **Approvals signed in a broken state.** The scope ADR stops the
   approval form once the release record disagrees with the live
   rulesets; approvals signed before that was noticed, on a review a
   changed pin rendered, survive any recovery that keeps the key.
9. **States with no window.** A ruleset changed between windows, or a
   lost clone, breaks nothing the agent can use; whether recovery needs
   the hold at all there, or only a new release record after the owner
   reads what changed, is open.
10. **GitHub's kind.** A pin whose `W` is gone stops every merge, the
   pin upgrade that would fix it included; recovery code itself can
   reach a frozen repository only as such an upgrade. Break-glass, or
   the audit's ruleset disabled outside the recipe, is the only way;
   this ADR must say which and how it is recorded.
11. **Tags and approval branches** created while their rulesets were
   off, and what the owner deletes and checks before any window closes.
12. **What the scope ADR now settles itself** (its revision 95), which
   this ADR must keep: the freshness check — every commit on
   `--ancestry-path X..b` holding `p` as the canonical `X` does,
   strictly stronger than `b:p == X:p`, run from the top level without
   recomposing pathspecs, a non-UTF-8 path in every active zone and
   judged on raw bytes, as is any path a pathspec cannot carry (`\`, a
   `:` in the first segment, an empty, `.` or `..` segment) — so a
   reordered first-parent line resets nothing, an unrelated merge
   voids nothing and a revocation holds; every approval and fence
   signature naming the repository's numeric id, checked in the
   required check against `--repository`, which the workflow passes
   from `${{ github.repository_id }}`, and the release record holding
   that id, every form comparing it live — a different id after a
   released adoption being a
   broken state this ADR must also cover; binding by the same check; one
   closed form of a key line, checked by the audit on a head while it
   keeps any audit file; the four audit files all or nothing and
   `pin.mjs` tied to its pin;
   `allowed_signers` and the audit's removal changing only through S9
   content; S9 building trees without an index (`ls-tree`, `mktree`),
   so no platform's path rules stop it, the owner's files entering
   through a temporary index — regular files only, never through a
   symlink, their bytes compared with `hash-object --no-filters` and
   their modes taken from a regular file of `<base>` or the owner's
   `--mode`, a link there refused before hashing — and the
   tree checked after the build, and refusing a path the recipe
   cannot pass except in an adoption's clean-up, which replaces
   `.github/waypost` whole — both of which re-adoption must keep, or it
   could not remove a path planted there; the recipe's checks by ancestry and S9 windows kept by
   ancestry under the audit's full form, or up to an owner merge
   removing the audit, so an agent's push breaks nothing outside an
   adoption window; `hold scan`, the hold kept active while a chain
   binds or `hold scan` cannot answer, and disabled only while none
   does, `hold scan` open in every broken state and refusing only what
   every reading form refuses; a branch's pull request read as the
   merge form reads it, a draft refused in both and any failing `gh pr
   create` read again, never by its words, a form run again taking up
   a matching branch it pushed, after the owner's checks and first
   answer, rather than signing anew, one already on the default — the
   signature an ancestor of the default's tip or a merged pull request
   whose head reaches `h` through signatures and the owner's own
   merges — "update branch" or a conflict resolved — alone, as S3 finds
   it — said so with success, every program
   PowerShell starts by an absolute path from a private working
   directory, S9's `hash-object` by `git -C`, `gpg.ssh.program` read
   raw and absolute as written, no `include.` in the recipe's own file,
   no key in the clone's own configuration outside `init`'s and
   setup's, nor a key twice, nor `config.worktree`, `commondir` or a
   hook, judged before setup's first config write, a clone of another
   format refused in its own words, every signature judged only in
   git's own form by `cmp`, whose failure is a refusal and never a
   none, every fresh signature judged before a push, every
   `commit-tree -S` naming `<k>` and the key's absolute path by `-c`, every `verify-commit` run with `<k>` in a bare
   repository of the run's own on the commit copied there by
   `--literally`, its id compared, under an empty `GIT_CONFIG_GLOBAL`,
   a valid signature on a bare key of the set failing it twice no
   answer only on `check-novalidate` exiting 0 with exactly one bare
   key line of the set, 0 with no line or more and any exit but 0 and
   255 no answer too, a certificate never counting, the whole judgment, form check included, proved, with
   setup's `print-pubkey` proof, on a fixed signed
   commit of each type in use and its forgery before any form trusts
   its "none" and again after the last reading and before anything it
   permits, an exit 1 there and a 255 in setup's scan read once more, a
   head already on the default ending S3 with success before any
   artifact but after the clone's own checks, `N` or a refusing push
   gate naming every match, and a recovery form that must sign a
   commit the default holds doing so apart from the approval and fence
   forms, which break-glass and
   re-adoption must keep; rotated keys recorded only
   by the recipe — at `hold open` after a released adoption, `hold
   release`, `hold abandon` and a new clone's setup, the last only from
   signatures verifying on the recipe's own commits after a positive
   proof of `print-pubkey` — never from an
   adoption window's `B`, the removal
   rotating every key it removed and releasing no adoption merge, so
   the same clone adopts again with a new key; setup's three ways —
   new, refusing once the tip holds the audit's workflow or the
   ruleset its check, reading keys with `-q` after a proof on fixed
   vectors, rotating a certificate's subject, rotations keyed by
   fingerprint and read by content, and refusing a certificate as the
   signing key; `--from` into an
   empty clone under its own lock, retiring the source first — every
   refusal done before the source's retirement, and the import's
   comparison with the source's own `for-each-ref` while the source's
   lock is held, the source
   retired in one transaction that `create` keeps from writing over a
   `retired`, its state left in place, then `checked`, after which the
   move finishes without the source, the last five steps repeatable,
   with `moved-from` alone in its own and setup's key from the moved
   state written in the fourth, which deletes the move's lock, a move abandoned only by `unlock`
   in the source first — so two clones are never live at once but
   through a copy, and a source lost between its
   retirement and `checked`, the import kept in the new clone, and a
   new clone lost after the retirement, the source's state left in it
   and naming that clone, are clones lost, cases this ADR must also
   cover after a released adoption — and `setup --retire`
   for an original left live only while its state equals the moved
   clone's record, never its own clone or a retired one, told apart
   by a probe blob, not a path;
   again, under the lock, replacing the signing key with no window
   open and with one open rewriting the configuration and the setup
   record alone, setup's key taken from the window or the release
   record — the setup record a ref outside `refs/waypost/`, read
   strictly by every form but setup's and `unlock`, its version read
   by Again and a move before they rewrite it, setup's key kept as
   its key line in the record, the adoption window and the release
   record, every window and release record, and the setup record,
   parsed as strictly from a line naming its form and version, one out of its form a broken
   state this ADR covers and one in an unknown version a refusal, a
   move checking them before the retirement, so
   this ADR's new fields come as a new version the recipe also reads
   in the old; each release record's time, `YYYY-MM-DDTHH:MM:SSZ` or
   `none`, and its generation, one more at every writing after the
   first, `hold rebaseline` included, a window closing only with the
   next — rules any record this ADR writes must keep; an adoption
   window's roots kept as a list, each appended right before its push
   and no other content ever, its root the last, the older-copy check
   by prefix; setup's key read as `ssh-keygen` reads it from an
   absolute path, a regular file checked for a NUL before any line
   and for a mark on its first, its bytes undecoded and the signing
   probe verified under it, and checked by `hold open` against `user.signingKey`
   and the rotated keys, which `hold rebaseline --key` must keep too; `hold abandon` needing a release
   record and rotating binding chains' keys; the audit removed whole
   closing by `hold release`.
13. **If rejected**, the fallback this ADR names in its place — at the
   least, the procedure outside the recipe (what the owner disables,
   reads and records) that the scope ADR leaves to an ops note.

Item 7 is narrower since the scope ADR's revisions 53 and 54: nothing
it checks reads a first-parent line outside an adoption window, but a
span's display still walks history the agent may have shaped.

The alternative "remove the audit and adopt anew" is not available
inside the scope ADR in a broken state either: removing the audit is S9
content, which needs `hold open`; it is itself a decision outside the
recipe.

### To be shown live before acceptance

On a throwaway repository, with the scope ADR's recipe: a forgotten
`hold release`, a hold switched off mid-window with agent merges, a
force push past `B`, a lost clone, every key lost, the audit's,
approval and tag rulesets disabled and re-enabled mid-window, a pin
whose `W` is no longer served, and the audit removed whole then
adopted again; also the owner's merge in the web interface mid-window,
a hold switched off and on with no agent merge, a red first run after
the adoption merge, a broken state with no window open, tags and
approval branches created while their rulesets were off, an agent's
fast-forward push tried while the audit's ruleset lacks its pull
request rule, and the recovery code landing in a frozen repository.
Each must end in a closed window whose next owner pull request is
green, with the span's decision recorded.

## Rationale

1. Recovery's failure mode is a frozen default branch, not a bypass, so
   it can be decided after the healthy path without weakening it.
2. Its correctness rests on GitHub behaviour (ruleset `updated_at`,
   enforcement of a disabled ruleset, check-run retention) that a live
   run settles faster than another critic pass.
3. Keeping it out of the scope ADR lets that ADR's invariants be
   implemented and accepted on their own.

## Alternatives Considered

### Keep recovery in the scope ADR

**Rejected because**: five consecutive critic passes (47–51) each found
a new lost-state case in it, while the rest of that ADR converged.

### No recovery at all — remove the audit and adopt anew

**Pros**: no new mechanism; the scope ADR already describes "the audit
removed whole".

**Cons**: removing the audit is itself owner content merged under a
window the broken state no longer trusts, and adoption anew re-reads
everything.

**Rejected because**: not yet — it is the fallback this ADR is compared
against in the live run.

## Consequences

**Positive**:
- The scope ADR's healthy path and its tests stand on their own.

**Negative / trade-offs**:
- Until this ADR is accepted, a broken state stops every owner form of
  the scope ADR's recipe for good (and GitHub's kind every merge); the
  owner's only way forward is a decision outside the recipe, recorded
  in an ops note and outside the scope ADR's guarantee.

**What changes in code / process**:
- `hold open --break-glass`, `hold rebaseline` and the merge form's
  `--break-glass`, after acceptance; nothing before.

## References

- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](./a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md)
  — revision 50 (`a41dd44`) for the starting point, critic passes 51
  to 95 for the open items.

---

*Last updated: 2026-12-22*
