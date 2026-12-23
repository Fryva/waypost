# Architecture Decision Records

Waypost's own decisions, as vault artifacts checked by `waypost doctor`
(ADR-0009): `code_refs` must resolve, supersede links must be mutual.

1. Read the index below and the related ADRs before designing anything.
2. Draft with `waypost draft adr "<title>" --write`; fill Context, drivers,
   options, consequences and `code_refs`.
3. A decision that has not been approved stays `status: proposed`.
4. Before `proposed` becomes `accepted`: a separate fresh-context critic pass
   (`waypost-critic`), never the author's own self-review; then the project
   owner's decision.
5. After a decision is made or superseded, update the status, the date, the
   deciders and the related documentation; the index regenerates.

## Index

<!-- waypost will keep this index up-to-date when new entries are added via waypost commands. -->

| File | Title | Status | Date |
|------|-------|--------|------|
| [0001-harness-agnostic-core](./0001-harness-agnostic-core.md) | A harness-agnostic core: one CLI instead of hooks and slash commands | accepted | 2026-08-28 |
| [0002-vault-layout-policy](./0002-vault-layout-policy.md) | The `engineering` layout as the default; the vault is markdown in git | accepted | 2026-08-28 |
| [0003-agent-roles-across-harnesses](./0003-agent-roles-across-harnesses.md) | Agent roles: one neutral definition plus per-harness adapters | accepted | 2026-08-29 |
| [0004-path-and-name-split](./0004-path-and-name-split.md) | Name split: the vault stays ProjectStore-compatible, project wiring lives in `.waypost/` | accepted | 2026-08-29 |
| [0005-harness-registry](./0005-harness-registry.md) | A harness is data: the `harnesses/*.json` registry instead of a branch in a renderer | accepted | 2026-09-01 |
| [0006-commit-protocol](./0006-commit-protocol.md) | A commit protocol for parallel work across harnesses | accepted | 2026-09-01 |
| [0007-shared-vault-presence](./0007-shared-vault-presence.md) | Working from several devices and operating systems: presence, leases, network drives | accepted | 2026-09-01 |
| [0008-token-budget](./0008-token-budget.md) | Context spend as a design constraint, not an outcome | accepted | 2026-09-01 |
| [0009-artifact-integrity-checks](./0009-artifact-integrity-checks.md) | doctor verifies artifact integrity, not just story mechanics | accepted | 2026-09-02 |
| [0010-coordination-follows-the-repository](./0010-coordination-follows-the-repository.md) | Coordination follows the repository: presence and leases in the git common dir | accepted | 2026-09-04 |
| [0011-decisions-that-check-themselves](./0011-decisions-that-check-themselves.md) | Decisions that check themselves: guards and provenance in ADRs | accepted | 2026-09-04 |
| [disk-hygiene-by-discovery-a-toolchain-registry-a-machine-and-project-profile-and-cleanup-only-after-a-yes](./disk-hygiene-by-discovery-a-toolchain-registry-a-machine-and-project-profile-and-cleanup-only-after-a-yes.md) | Disk hygiene by discovery: a toolchain registry, a machine and project profile, and cleanup only after a yes | accepted | 2026-09-14 |
| [heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first](./heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first.md) | Heavy work sized to the machine: waypost capacity, a machine-wide slot, and a rule to check first | accepted | 2026-09-14 |
| [cleanup-to-a-machine-wide-limit-set-by-the-owner-idle-artifacts-oldest-first](./cleanup-to-a-machine-wide-limit-set-by-the-owner-idle-artifacts-oldest-first.md) | Cleanup to a machine-wide limit: set by the owner, idle artifacts oldest first | accepted | 2026-09-18 |
| [memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job](./memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md) | Memory for heavy work: half the memory up to 2 GB, macOS by pressure level, no agents beside a job | accepted | 2026-09-28 |
| [automatic-model-strength-discovery-with-expiring-evidence-and-periodic-revalidation](./automatic-model-strength-discovery-with-expiring-evidence-and-periodic-revalidation.md) | Automatic model strength discovery with expiring evidence and periodic revalidation | accepted | 2026-09-30 |
| [model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review](./model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md) | Model-aware teams across harness sessions with one authority and independent review | accepted | 2026-09-30 |
| [setup-asks-the-running-harness-not-only-the-projects-files](./setup-asks-the-running-harness-not-only-the-projects-files.md) | setup asks the running harness, not only the project's files | proposed | 2026-09-30 |
| [automatic-role-redistribution-on-verified-model-quota-exhaustion](./automatic-role-redistribution-on-verified-model-quota-exhaustion.md) | Automatic role redistribution on verified model quota exhaustion | proposed | 2026-10-01 |
| [automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets](./automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md) | Automatic task-aware model routing with capability floors and cost budgets | accepted | 2026-10-01 |
| [subscription-cli-token-accounting-with-separate-strict-billing-enforcement](./subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md) | Subscription CLI token accounting with separate strict billing enforcement | accepted | 2026-10-02 |
| [native-configuration-profiles-ranked-by-fresh-role-specific-calibration](./native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md) | Native configuration profiles ranked by fresh role-specific calibration | accepted | 2026-10-03 |
| [the-cli-as-a-thin-entry-with-per-command-modules-each-readable-in-one-pass](./the-cli-as-a-thin-entry-with-per-command-modules-each-readable-in-one-pass.md) | The CLI as a thin entry with per-command modules, each readable in one pass | accepted | 2026-10-04 |
| [harness-tool-surfaces-bound-by-evidence-instead-of-an-empty-tool-list](./harness-tool-surfaces-bound-by-evidence-instead-of-an-empty-tool-list.md) | Harness tool surfaces bound by evidence instead of an empty tool list | accepted | 2026-10-08 |
| [owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check](./owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md) | Owner-assigned team roles by default with calibration as an optional check | accepted | 2026-10-10 |
| [record-the-operating-system-of-a-commit-in-a-waypost-os-trailer](./record-the-operating-system-of-a-commit-in-a-waypost-os-trailer.md) | Record the operating system of a commit in a Waypost-OS trailer | accepted | 2026-10-11 |
| [enforce-the-owners-token-budget-for-live-runs-across-teams](./enforce-the-owners-token-budget-for-live-runs-across-teams.md) | Enforce the owner's token budget for live runs across teams | accepted | 2026-10-12 |
| [owners-global-rules-one-harness-neutral-source-reaching-every-installed-harness-on-every-machine](./owners-global-rules-one-harness-neutral-source-reaching-every-installed-harness-on-every-machine.md) | Owner's global rules: one harness-neutral source, reaching every installed harness on every machine | accepted | 2026-10-13 |
| [solo-entry-without-a-profile-an-external-task-trailer-doctor-on-a-vault-path-a-vault-level-opt-out-from-self-install](./solo-entry-without-a-profile-an-external-task-trailer-doctor-on-a-vault-path-a-vault-level-opt-out-from-self-install.md) | Solo entry without a profile: an external task trailer, doctor on a vault path, a vault-level opt-out from self-install | accepted | 2026-10-14 |
| [budgeted-read-only-role-evaluation-over-a-sealed-source-snapshot](./budgeted-read-only-role-evaluation-over-a-sealed-source-snapshot.md) | Budgeted read-only role evaluation over a sealed source snapshot | accepted | 2026-10-18 |
| [portable-handoff-packets-as-explicit-file-snapshots-not-model-memory](./portable-handoff-packets-as-explicit-file-snapshots-not-model-memory.md) | Portable handoff packets as explicit file snapshots, not model memory | proposed | 2026-11-02 |
| [bounded-handoff-retrieval-and-content-addressed-receiver-snapshots](./bounded-handoff-retrieval-and-content-addressed-receiver-snapshots.md) | Bounded handoff retrieval and content addressed receiver snapshots | proposed | 2026-11-03 |
| [disk-space-for-heavy-work-a-free-space-floor-at-admission-idle-linked-worktrees-on-the-automatic-path](./disk-space-for-heavy-work-a-free-space-floor-at-admission-idle-linked-worktrees-on-the-automatic-path.md) | Disk space for heavy work: a free-space floor at admission, idle linked worktrees on the automatic path | proposed | 2026-11-06 |
| [the-merge-driver-keeps-our-side-of-a-derived-view-regeneration-happens-after-the-merge](./the-merge-driver-keeps-our-side-of-a-derived-view-regeneration-happens-after-the-merge.md) | The merge driver keeps our side of a derived view; regeneration happens after the merge | accepted | 2026-11-06 |
| [a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit](./a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md) | A story's scope and protected zones: a reminder at every entry, a refusal at commit | proposed | 2026-11-07 |
| [project-memory-one-directory-for-every-harness-measured-on-request](./project-memory-one-directory-for-every-harness-measured-on-request.md) | Project Memory: one directory for every harness, measured on request | accepted | 2026-11-13 |
| [rule-compliance-is-enforced-where-waypost-has-a-control-point-not-requested-of-the-model](./rule-compliance-is-enforced-where-waypost-has-a-control-point-not-requested-of-the-model.md) | Rule compliance is enforced where Waypost has a control point, not requested of the model | proposed | 2026-11-16 |
| [find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step](./find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md) | Find and ask: waypost who, a peer inbox, and refusals that name the holder and the next step | accepted | 2026-11-21 |
| [isolate-and-land-a-worktree-per-concurrent-writing-session-entered-and-landed-by-waypost](./isolate-and-land-a-worktree-per-concurrent-writing-session-entered-and-landed-by-waypost.md) | Isolate and land: a worktree per concurrent writing session, entered and landed by Waypost | proposed | 2026-11-21 |
| [session-and-tree-identity-the-harnesss-own-session-id-and-a-tree-id-in-the-git-dir](./session-and-tree-identity-the-harnesss-own-session-id-and-a-tree-id-in-the-git-dir.md) | Session and tree identity: the harness's own session id and a tree id in the git dir | proposed | 2026-11-21 |
| [a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told](./a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told.md) | A heavy job that stops using CPU is killed with its diagnostics, and the agent is told | accepted | 2026-11-24 |
| [project-memory-at-scale-pointers-grouped-in-one-index-volume-reduced-by-the-owner](./project-memory-at-scale-pointers-grouped-in-one-index-volume-reduced-by-the-owner.md) | Project Memory at scale: pointers grouped in one index, volume reduced by the owner | accepted | 2026-12-04 |
| [scope-audit-recovery-break-glass-and-re-adoption-when-the-holds-record-breaks](./scope-audit-recovery-break-glass-and-re-adoption-when-the-holds-record-breaks.md) | Scope audit recovery: break-glass, and re-adoption when the hold's record breaks | proposed | 2026-12-04 |
| [existing-projects-are-offered-waypost-after-install-never-connected-without-the-owners-yes](./existing-projects-are-offered-waypost-after-install-never-connected-without-the-owners-yes.md) | Existing projects are offered Waypost after install, never connected without the owner's yes | accepted | 2026-12-22 |

---

*Managed by waypost. Manual edits preserved outside the Index table.*
