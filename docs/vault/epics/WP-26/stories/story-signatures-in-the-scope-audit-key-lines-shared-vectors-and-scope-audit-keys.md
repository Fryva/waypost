---
type: story
id: "story-signatures-in-the-scope-audit-key-lines-shared-vectors-and-scope-audit-keys"
epic: "WP-26"
title: "Signatures in the scope audit: key lines, shared vectors and scope audit --keys"
status: done
priority: p2
assignee: "Ivan Morozov"
created: 2026-12-27
updated: 2026-12-28
external_refs: {}
tags: []
code_refs: ["scripts/scope.mjs", "scripts/audit/trailers.mjs", "bin/cli/help.mjs", "tests/helpers/closure-lint.mjs", "tests/scope-closure.test.mjs", "tests/scope-cli.test.mjs", "docs/cli-reference.md", "docs/how-it-works.md", "scripts/audit/keys.mjs", "scripts/audit/signatures.mjs", "scripts/audit/recipes/vectors.txt", "tests/helpers/ssh-signature.mjs", "tests/scope-signatures.test.mjs"]
specs: []
blocked_by: ["WP-26/story-the-scope-rule-its-closure-waypost-commit-and-scope-check"]
started_at: "2026-12-27T16:42:43.563Z"
closed_at: "2026-12-28T08:52:12.886Z"
plan_updated_at: "2026-12-27T16:42:43.563Z"
---

# Signatures in the scope audit: key lines, shared vectors and scope audit --keys

| Field | Value |
|---|---|
| **Epic** | [WP-26](../epic.md) |
| **Status** | done |
| **Priority** | p2 |
| **Assignee** | Ivan Morozov |

---

## Description

The audit counts an owner's approval or fence only when its signature
verifies under the keys the base holds. This story gives the closure that
check and `waypost scope audit --keys <file> --repository <id>`, which
exited 2 before it, and one file of signature vectors that the closure and,
later, the owner's recipes must judge alike (scope ADR §3 and §4).

First of five stories split on 2026-12-27 from "The audit workflow and the
signing recipes as code, with a test per invariant". Everything here is
written and tested without a network.

## Decomposition

Step 1 is a commit; steps 2 to 4 landed as one, with their tests.

- [x] 1. ADR revision 99, only what this story needs, then a critic pass on
      it; the owner approved the text on 2026-12-28.
- [x] 2. Key lines and the vectors.
- [x] 3. The signature check, and `scope audit --keys --repository`.
- [x] 4. Docs, a critic and a reviewer pass.

## Implementation Plan

The contract is the ADR; no spec covers the story. Work in a git worktree:
the installed `waypost` runs from the main checkout.

**1. ADR revision 99.** What the code cannot follow as written:
- `child_process` is allowed in one module of the closure, but `pin.mjs`,
  which is self-contained, starts git too: two modules, by name.
- key lines are "read by `ssh-keygen -l -f`", while the closure may start
  git only: it decodes the key itself, reads whatever the recipe takes, and
  the vectors hold both sides to one answer.
- `verify-commit` may exit with neither 0 nor 1 (128 for a committer date
  from 2^63): in CI the run fails and the verdict is 4.
- a missing or broken `ssh-keygen` also gives 1, and a fence commit read as
  unsigned frees what it pinned: a signature that names a listed key and
  does not verify is no answer, and the run stops.
- `sk-` vectors made in software: such signatures pass git and
  `ssh-keygen`; the owner's security key is for the live probe.

**2. `scripts/audit/keys.mjs`, `scripts/audit/recipes/vectors.txt`,
`tests/helpers/ssh-signature.mjs`.** One ASCII record a line: its kind,
name, expected answer, and bytes written as `\\` and `\0ooo`, which
`printf '%b'` gives back in every POSIX shell. Kinds: a `list` (an
`allowed_signers` text: how many keys it lists, or unreadable) and a
`commit` (object format, and an answer each for the recipes and for the
closure — good, none, or no answer), judged under the list `signers`. The
good commits and those under a certificate, one of each key type, also
serve setup's proof of `print-pubkey`, so that needs no kind of its own.
Seven key types, certificates, a forged signature, a CR LF armour, two
`gpgsig` headers, one before `tree`, `parent` and `committer`, a NUL in a
header, a date from 2^63. The closure lint
(`tests/helpers/closure-lint.mjs`, `tests/scope-closure.test.mjs`) takes
`recipes/` as text that no module imports: ASCII, LF, a size cap of its
own. 83 lines of code, about 390 of tests, 54 KB of data.

**3. `scripts/audit/signatures.mjs`, `scripts/scope.mjs`.** `rule.mjs`
already asks `signed(id)` once per commit with a well-formed owner trailer;
this answers it: the commit's own form first, over the bytes read once,
then `verify-commit` with the base's keys; on a 1 it decodes the public
key out of the signature, as it decodes a key line, and stops when the list
holds it. Git is given a copy of the list, so it reads the very bytes the
closure read. `scripts/scope.mjs` stops refusing `--keys`: a list that is
missing, empty or unreadable is a usage error (2), no answer is a 1. Help
and the CLI reference follow. About 80 lines of code, 160 of tests.

**4.** `docs/cli-reference.md`, `docs/how-it-works.md`, `CHANGELOG.md`; the
critic, then the reviewer.

## Acceptance Criteria

Each names items of the ADR's Acceptance, which stays the contract.

- [x] **Key lines** and **Signatures**, the closure's half, hold.
      — evidence: tests/scope-signatures.test.mjs#"the closure reads each list of signers as the vectors say";
      tests/scope-signatures.test.mjs#"the closure reads the keys the recipe takes, and no other";
      tests/scope-signatures.test.mjs#"without a working ssh-keygen a listed key gives no answer";
      tests/scope-signatures.test.mjs#"no setting of the user's changes the answer"
- [x] The parts of **Approvals** that a signature or `--repository` decides,
      and `--keys` and `--repository` in **Audit**, hold.
      — evidence: tests/scope-signatures.test.mjs#"scope audit --keys counts what the owner signed for this repository";
      tests/scope-signatures.test.mjs#"scope audit takes only a whole list of signers, in either object format";
      tests/scope-rule.test.mjs#"the forms of the owner's trailers are exact";
      tests/scope-cli.test.mjs#"scope check and audit exit 2 on what they cannot take"
- [x] The closure judges every vector as the file says, and so do the local
      git and `ssh-keygen` where they decide alone; a CR LF armour, two
      `gpgsig` headers and one before `parent` are a none, though
      `verify-commit` alone exits 0.
      — evidence: tests/scope-signatures.test.mjs#"the closure judges each signed commit as the vectors say";
      tests/scope-signatures.test.mjs#"git judges each signed commit as the vectors say, but for the form";
      tests/scope-signatures.test.mjs#"the vectors' signatures are whole, under a certificate too"
- [x] An approval or a fence commit for this repository on which
      `verify-commit` gives no answer — another exit than 0 and 1, or a 1 for
      a key of the list — ends the audit without a pass.
      — evidence: tests/scope-signatures.test.mjs#"a signature without an answer ends the audit, neither passed nor refused"
- [x] `npm test` passes on Node 20, 22 and 24.
      — evidence: https://github.com/Fryva/waypost/actions/runs/52257774159 at
      3cc9296
- [x] A critic pass on ADR revision 99 and on the code.
      — evidence: the ADR's Verification, passes of 2026-12-27 and 2026-12-28

## Final Summary

`waypost scope audit --range <base>..<head> --keys <file> --repository <id>`
counts an approval or a fence commit only when a key of the list signed it
for that repository. A signature that names a listed key and does not verify
ends the audit with exit 1, neither passed nor refused, since git says the
same of a forged signature and of an `ssh-keygen` that does not work.
Without `--keys` the audit goes by the form alone, as before.

- **Code** (3cc9296): `scripts/audit/keys.mjs` and
  `scripts/audit/signatures.mjs`, 113 vectors in
  `scripts/audit/recipes/vectors.txt`, `scripts/scope.mjs`.
- **Tests:** CI at 3cc9296 is green on Node 20, 22 and 24 (Linux): 3049 to
  3053 pass, 0 fail, 8 or 9 skipped, none of them a signature test. On macOS
  with Node 25: 3051 pass, 0 fail, 10 skipped, on the same code.
- **Reviews:** two critic passes on revision 99, a critic and a reviewer
  pass on the code; see the ADR's Verification, "Revision 99".
- **Not checked:** Windows, OpenSSH older than the one CI has, and a real
  security key; the live runbook has them.
- **Next:** the owner's review. The recipes read the same vectors; a commit
  dated from 2^63 has no settled answer there yet.

## Technical Notes

- `tests/scope-oracle.test.mjs` matches exact source lines of `rule.mjs`.
- `tests/scope-closure.test.mjs` caps a closure module at 24,000 bytes and
  refuses an export whose name exists elsewhere (`digest`, `render`,
  `main`, `run`, `parse`, `words` and `explain` are taken). The lint also
  finds forbidden words in comments, and bans `import.meta`.
- `node tests/helpers/ssh-signature.mjs` prints the vectors anew under new
  keys, which it keeps nowhere: a changed vector changes the whole file.
- `readSigners` and `decodeKey` give a key in one spelling, so step 3 can
  look the key of a signature up in the list as a string.
- The critic's pass on the code (2026-12-28), *accept with fixes*: twelve
  vectors more, the docs say to take the list from the base, a truer
  message for a signature that does not verify, and one test that relied on
  `ssh-keygen` not lying beside `node`. Fourteen rules broken on purpose
  after it are each caught.
- The reviewer's pass (2026-12-28) found no wrong answer and two rules of
  the form that no test held: a NUL in the signature's own header, two
  signature headers in a SHA-256 repository. Four vectors more (113 in
  all), an approval that git signs itself, and `signatures.mjs` among the
  modules the closure lint follows from the CLI. The two headers in SHA-256
  are held here for good: the recipes work in SHA-1 alone.
- `scripts/audit/trailers.mjs` retries the removal of its directory as
  `signatures.mjs` does: on Windows a scanner may hold a new file.
- The form is judged before `verify-commit` runs, so an armour of another
  kind never reaches git here. The `gpg.format`, `gpg.openpgp.program` and
  `gpg.x509.program` pairs change no answer; they stay as the ADR's rule has
  them, one command for the closure and the recipes.
- Two tests of `tests/harness.test.mjs` fail when the path of `TMPDIR`
  holds `claude`, with this story's change or without it.
- Test files run in parallel in CI since 2026-12-27: a temporary directory
  each. Tests use keys made on the spot, never the user's `ssh-agent`.

## Dependencies

- [A story's scope and protected zones: a reminder at every entry, a
  refusal at commit](../../../adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) (ADR, proposed). It stays
  `proposed` until this epic's stories are done, so this story names no
  spec.

## Attachments

- None.

---

*Last updated: 2026-12-28*
