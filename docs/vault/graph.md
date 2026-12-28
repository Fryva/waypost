---

projectstore: derived
generated_at: 2026-12-28T07:55:15.611Z

---

# Vault link graph

Nodes (layout artifacts, keyed by vault-relative path) and typed edges,
derived from body links and frontmatter relations (source of truth).
Regenerate via `waypost graph`; grep a path to see an artifact's
full typed neighborhood, both directions, in one call.

## Nodes

| Path | Title | Type | Status |
|------|-------|------|--------|
| adr/0001-harness-agnostic-core.md | A harness-agnostic core: one CLI instead of hooks and slash commands | adr | accepted |
| adr/0002-vault-layout-policy.md | The `engineering` layout as the default; the vault is markdown in git | adr | accepted |
| adr/0003-agent-roles-across-harnesses.md | Agent roles: one neutral definition plus per-harness adapters | adr | accepted |
| adr/0004-path-and-name-split.md | Name split: the vault stays ProjectStore-compatible, project wiring lives in `.waypost/` | adr | accepted |
| adr/0005-harness-registry.md | A harness is data: the `harnesses/*.json` registry instead of a branch in a renderer | adr | accepted |
| adr/0006-commit-protocol.md | A commit protocol for parallel work across harnesses | adr | accepted |
| adr/0007-shared-vault-presence.md | Working from several devices and operating systems: presence, leases, network drives | adr | accepted |
| adr/0008-token-budget.md | Context spend as a design constraint, not an outcome | adr | accepted |
| adr/0009-artifact-integrity-checks.md | doctor verifies artifact integrity, not just story mechanics | adr | accepted |
| adr/0010-coordination-follows-the-repository.md | Coordination follows the repository: presence and leases in the git common dir | adr | accepted |
| adr/0011-decisions-that-check-themselves.md | Decisions that check themselves: guards and provenance in ADRs | adr | accepted |
| adr/a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told.md | A heavy job that stops using CPU is killed with its diagnostics, and the agent is told | adr | accepted |
| adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md | A story's scope and protected zones: a reminder at every entry, a refusal at commit | adr | proposed |
| adr/automatic-model-strength-discovery-with-expiring-evidence-and-periodic-revalidation.md | Automatic model strength discovery with expiring evidence and periodic revalidation | adr | accepted |
| adr/automatic-role-redistribution-on-verified-model-quota-exhaustion.md | Automatic role redistribution on verified model quota exhaustion | adr | proposed |
| adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md | Automatic task-aware model routing with capability floors and cost budgets | adr | accepted |
| adr/bounded-handoff-retrieval-and-content-addressed-receiver-snapshots.md | Bounded handoff retrieval and content addressed receiver snapshots | adr | proposed |
| adr/budgeted-read-only-role-evaluation-over-a-sealed-source-snapshot.md | Budgeted read-only role evaluation over a sealed source snapshot | adr | accepted |
| adr/cleanup-to-a-machine-wide-limit-set-by-the-owner-idle-artifacts-oldest-first.md | Cleanup to a machine-wide limit: set by the owner, idle artifacts oldest first | adr | accepted |
| adr/disk-hygiene-by-discovery-a-toolchain-registry-a-machine-and-project-profile-and-cleanup-only-after-a-yes.md | Disk hygiene by discovery: a toolchain registry, a machine and project profile, and cleanup only after a yes | adr | accepted |
| adr/disk-space-for-heavy-work-a-free-space-floor-at-admission-idle-linked-worktrees-on-the-automatic-path.md | Disk space for heavy work: a free-space floor at admission, idle linked worktrees on the automatic path | adr | proposed |
| adr/enforce-the-owners-token-budget-for-live-runs-across-teams.md | Enforce the owner's token budget for live runs across teams | adr | accepted |
| adr/existing-projects-are-offered-waypost-after-install-never-connected-without-the-owners-yes.md | Existing projects are offered Waypost after install, never connected without the owner's yes | adr | accepted |
| adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md | Find and ask: waypost who, a peer inbox, and refusals that name the holder and the next step | adr | accepted |
| adr/harness-tool-surfaces-bound-by-evidence-instead-of-an-empty-tool-list.md | Harness tool surfaces bound by evidence instead of an empty tool list | adr | accepted |
| adr/heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first.md | Heavy work sized to the machine: waypost capacity, a machine-wide slot, and a rule to check first | adr | accepted |
| adr/isolate-and-land-a-worktree-per-concurrent-writing-session-entered-and-landed-by-waypost.md | Isolate and land: a worktree per concurrent writing session, entered and landed by Waypost | adr | proposed |
| adr/memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md | Memory for heavy work: half the memory up to 2 GB, macOS by pressure level, no agents beside a job | adr | accepted |
| adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md | Model-aware teams across harness sessions with one authority and independent review | adr | accepted |
| adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md | Native configuration profiles ranked by fresh role-specific calibration | adr | accepted |
| adr/owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md | Owner-assigned team roles by default with calibration as an optional check | adr | accepted |
| adr/owners-global-rules-one-harness-neutral-source-reaching-every-installed-harness-on-every-machine.md | Owner's global rules: one harness-neutral source, reaching every installed harness on every machine | adr | accepted |
| adr/portable-handoff-packets-as-explicit-file-snapshots-not-model-memory.md | Portable handoff packets as explicit file snapshots, not model memory | adr | proposed |
| adr/project-memory-at-scale-pointers-grouped-in-one-index-volume-reduced-by-the-owner.md | Project Memory at scale: pointers grouped in one index, volume reduced by the owner | adr | accepted |
| adr/project-memory-one-directory-for-every-harness-measured-on-request.md | Project Memory: one directory for every harness, measured on request | adr | accepted |
| adr/record-the-operating-system-of-a-commit-in-a-waypost-os-trailer.md | Record the operating system of a commit in a Waypost-OS trailer | adr | accepted |
| adr/rule-compliance-is-enforced-where-waypost-has-a-control-point-not-requested-of-the-model.md | Rule compliance is enforced where Waypost has a control point, not requested of the model | adr | proposed |
| adr/scope-audit-recovery-break-glass-and-re-adoption-when-the-holds-record-breaks.md | Scope audit recovery: break-glass, and re-adoption when the hold's record breaks | adr | proposed |
| adr/session-and-tree-identity-the-harnesss-own-session-id-and-a-tree-id-in-the-git-dir.md | Session and tree identity: the harness's own session id and a tree id in the git dir | adr | proposed |
| adr/setup-asks-the-running-harness-not-only-the-projects-files.md | setup asks the running harness, not only the project's files | adr | proposed |
| adr/solo-entry-without-a-profile-an-external-task-trailer-doctor-on-a-vault-path-a-vault-level-opt-out-from-self-install.md | Solo entry without a profile: an external task trailer, doctor on a vault path, a vault-level opt-out from self-install | adr | accepted |
| adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md | Subscription CLI token accounting with separate strict billing enforcement | adr | accepted |
| adr/the-cli-as-a-thin-entry-with-per-command-modules-each-readable-in-one-pass.md | The CLI as a thin entry with per-command modules, each readable in one pass | adr | accepted |
| adr/the-merge-driver-keeps-our-side-of-a-derived-view-regeneration-happens-after-the-merge.md | The merge driver keeps our side of a derived view; regeneration happens after the merge | adr | accepted |
| concepts/waypost-10-the-projects-memory-every-tool-shares-checked-without-a-model.md | Waypost 1.0: the project's memory every tool shares, checked without a model | concept | accepted |
| epics/WP-14/epic.md | Skills as the portable layer, and the first verified harnesses | epic | planned |
| epics/WP-14/stories/story-bundled-skills-and-loop-procedures-rendered-as-agent-skills.md | Bundled skills and loop procedures rendered as Agent Skills | story | done |
| epics/WP-14/stories/story-doctor-agentsmd-hygiene-size-duplicate-block-claude-bridge.md | doctor: AGENTS.md hygiene (size, duplicate block, Claude bridge) | story | done |
| epics/WP-14/stories/story-live-verification-codex-and-opencode-run-the-whole-loop.md | Live verification: Codex and OpenCode run the whole loop | story | in-progress |
| epics/WP-14/stories/story-skill-descriptions-inside-the-standing-context-budget.md | Skill descriptions inside the standing-context budget | story | done |
| epics/WP-14/stories/story-skills-registry-a-skillsdir-per-harness-with-evidence.md | Skills registry: a skills.dir per harness, with evidence | story | done |
| epics/WP-14/stories/story-waypost-skills-install-list-and-uninstall-doctor-staleness-brief-self-install.md | waypost skills install, list and uninstall; doctor staleness; brief self-install | story | done |
| epics/WP-15/epic.md | Coordination follows the repository, and ready work | epic | planned |
| epics/WP-15/stories/story-a-beat-from-another-process-under-the-same-id-never-ends-a-live-holders-presence.md | A beat from another process under the same id never ends a live holder's presence | story | done |
| epics/WP-15/stories/story-a-lease-names-its-base-so-a-vault-file-and-a-root-file-of-the-same-name-never-collide.md | A lease names its base, so a vault file and a root file of the same name never collide | story | done |
| epics/WP-15/stories/story-a-refused-waypost-commit-leaves-the-shared-index-as-it-found-it.md | A refused waypost commit leaves the shared index as it found it | story | done |
| epics/WP-15/stories/story-adr-0010-accepted-presence-leases-and-claims-in-the-git-common-dir.md | ADR-0010 accepted: presence, leases and claims in the git common dir | story | done |
| epics/WP-15/stories/story-an-exported-waypostsessionid-is-sanitised-once-at-entry-so-presence-leases-sessions-and-commit-agree-on-one-id.md | An exported WAYPOST_SESSION_ID is sanitised once at entry, so presence, leases, sessions and commit agree on one id | story | done |
| epics/WP-15/stories/story-blockedby-in-stories-waypost-ready-and-a-board-that-shows-blocked.md | blocked_by in stories, waypost ready, and a board that shows blocked | story | done |
| epics/WP-15/stories/story-coordination-stops-writing-and-reading-the-old-place-prune-sweeps-what-is-left.md | Coordination stops writing and reading the old place; prune sweeps what is left | story | done |
| epics/WP-15/stories/story-doctor-dangling-and-cyclic-dependencies-duplicate-adr-numbers.md | doctor: dangling and cyclic dependencies, duplicate ADR numbers | story | done |
| epics/WP-15/stories/story-every-command-refuses-id-without-a-session-so-an-empty-variable-never-acts-as-this-session-or-under-the-name-of-a-flag.md | Every command refuses --id without a session, so an empty variable never acts as this session or under the name of a flag | story | done |
| epics/WP-15/stories/story-measure-the-git-common-dir-and-worktree-binding-on-macos-windows-and-a-cloud-drive.md | Measure the git common dir and worktree binding on macOS, Windows and a cloud drive | story | in-progress |
| epics/WP-15/stories/story-runtime-coordination-moves-to-the-git-common-dir-old-records-read-for-one-version.md | Runtime coordination moves to the git common dir; old records read for one version | story | done |
| epics/WP-15/stories/story-setup-and-bind-refuse-where-git-refuses-the-directory-so-a-worktree-keeps-inheriting-the-main-binding.md | setup and bind refuse where git refuses the directory, so a worktree keeps inheriting the main binding | story | done |
| epics/WP-15/stories/story-shared-checkout-detection-covers-sibling-worktrees-of-one-repository.md | Shared-checkout detection covers sibling worktrees of one repository | story | done |
| epics/WP-15/stories/story-the-command-on-path-survives-a-checkout-that-loses-its-executable-bit.md | The command on PATH survives a checkout that loses its executable bit | story | done |
| epics/WP-15/stories/story-the-merge-driver-regenerates-a-derived-view-without-writing-into-the-worktree.md | The merge driver regenerates a derived view without writing into the worktree | story | done |
| epics/WP-15/stories/story-the-test-suite-never-writes-into-the-repositorys-own-coordination-directory.md | The test suite never writes into the repository's own coordination directory | story | done |
| epics/WP-15/stories/story-two-sessions-whose-ids-share-the-first-40-characters-keep-separate-lease-files.md | Two sessions whose ids share the first 40 characters keep separate lease files | story | done |
| epics/WP-15/stories/story-waypost-ask-and-inbox-a-message-to-a-session-by-id-a-notice-at-every-working-command-and-refusals-that-print-the-line.md | waypost ask and inbox: a message to a session by id, a notice at every working command, and refusals that print the line | story | in-progress |
| epics/WP-15/stories/story-waypost-commit-records-only-the-paths-it-was-given-and-never-completes-another-sessions-merge.md | waypost commit records only the paths it was given and never completes another session's merge | story | done |
| epics/WP-15/stories/story-waypost-commit-refuses-paths-given-without-the-double-dash-separator-so-a-shell-that-drops-it-cannot-commit-the-whole-shared-index.md | waypost commit refuses paths given without the double-dash separator, so a shell that drops it cannot commit the whole shared index | story | in-progress |
| epics/WP-15/stories/story-waypost-lease-reads-flags-in-any-position-a-path-after-a-flag-is-leased-and-the-value-of-id-is-not-a-path.md | waypost lease reads flags in any position: a path after a flag is leased, and the value of --id is not a path | story | done |
| epics/WP-15/stories/story-waypost-lease-refuses-an-option-where-id-expects-a-session-so-an-empty-variable-never-leases-under-the-name-of-a-flag.md | waypost lease refuses an option where --id expects a session, so an empty variable never leases under the name of a flag | story | done |
| epics/WP-15/stories/story-waypost-lease-refuses-an-unknown-option-and-lease-json-exits-1-when-a-path-is-refused.md | waypost lease refuses an unknown option, and lease --json exits 1 when a path is refused | story | done |
| epics/WP-15/stories/story-waypost-sessions-refuses-an-option-or-a-word-it-does-not-know-so-release-never-drops-the-callers-claim-in-place-of-anothers.md | waypost sessions refuses an option or a word it does not know, so --release never drops the caller's claim in place of another's | story | done |
| epics/WP-15/stories/story-waypost-team-create-id-names-the-team-not-the-session-that-runs-it.md | waypost team create --id names the team, not the session that runs it | story | done |
| epics/WP-15/stories/story-waypost-who-names-who-holds-a-path-and-in-which-tree-and-refusals-point-to-it.md | waypost who names who holds a path and in which tree, and refusals point to it | story | done |
| epics/WP-15/stories/story-when-git-refuses-a-worktree-over-its-owner-waypost-says-so-instead-of-advising-bind.md | when git refuses a worktree over its owner, waypost says so instead of advising bind | story | done |
| epics/WP-16/epic.md | Decisions that check themselves | epic | planned |
| epics/WP-16/stories/story-adr-0011-accepted-guards-and-draftedby-in-adr-frontmatter.md | ADR-0011 accepted: guards and drafted_by in ADR frontmatter | story | done |
| epics/WP-16/stories/story-command-guards-opt-in-behind-vault-config-never-run-by-fix.md | check guards name the project's own fitness command; doctor prints it and never runs it | story | done |
| epics/WP-16/stories/story-doctor-evaluates-regex-guards-of-accepted-adrs.md | doctor evaluates regex guards of accepted ADRs | story | done |
| epics/WP-16/stories/story-evidence-names-a-test-by-an-anchor-that-doctor-can-check-not-by-a-line-number.md | Evidence names a test by an anchor that doctor can check, not by a line number | story | done |
| epics/WP-16/stories/story-live-verification-cursor-gemini-cli-and-copilot.md | Live verification: Cursor, Gemini CLI and Copilot | story | planned |
| epics/WP-17/epic.md | Disk hygiene by discovery | epic | planned |
| epics/WP-17/stories/story-detectors-superseded-device-support-unavailable-simulators-duplicate-toolchains.md | Detectors: superseded device support, unavailable simulators, duplicate toolchains | story | planned |
| epics/WP-17/stories/story-discovery-and-the-profile-the-scheme-of-what-waypost-works-with.md | Discovery and the profile: the scheme of what Waypost works with | story | done |
| epics/WP-17/stories/story-doctor-and-next-surface-build-artifacts-the-cleanup-prompt.md | doctor and next surface build artifacts | story | planned |
| epics/WP-17/stories/story-the-limits-loose-ends-picked-in-the-text-plan-the-terminal-gate-under-test-git-inside-the-deadline.md | The limit's loose ends: picked in the text plan, the terminal gate under test, git inside the deadline | story | done |
| epics/WP-17/stories/story-the-machine-wide-limit-automatic-cleanup-at-the-end-of-a-heavy-run.md | The machine-wide limit: automatic cleanup at the end of a heavy run | story | done |
| epics/WP-17/stories/story-verified-on-linux-and-windows-virtual-machines.md | Verified on Linux and Windows virtual machines | story | planned |
| epics/WP-17/stories/story-waypost-clean-a-classified-plan-removal-after-a-yes-the-setup-audit.md | waypost clean: a classified plan, removal after a yes, the setup audit | story | done |
| epics/WP-17/stories/story-waypost-size-the-read-only-scan-project-and-global.md | The toolchain registry and a tool-agnostic waypost size | story | done |
| epics/WP-18/epic.md | Heavy work sized to the machine | epic | planned |
| epics/WP-18/stories/story-a-heavy-job-launched-outside-any-project-is-measured-against-the-disk-of-the-project-this-session-last-worked-in.md | A heavy job launched outside any project is measured against the disk of the project this session last worked in | story | done |
| epics/WP-18/stories/story-a-heavy-job-started-while-waypost-team-peers-run-sees-them-and-does-not-start-beside-them.md | A heavy job started while waypost team peers run sees them and does not start beside them | story | done |
| epics/WP-18/stories/story-a-heavy-job-that-stalls-is-detected-killed-with-diagnostics-and-reported-to-the-agent.md | A heavy job that stalls is detected, killed with diagnostics and reported to the agent | story | done |
| epics/WP-18/stories/story-a-live-holder-started-through-a-differently-cased-path-still-reads-as-live-on-windows.md | A live holder started through a differently cased path still reads as live on Windows | story | done |
| epics/WP-18/stories/story-agents-waypost-starts-itself-see-a-live-heavy-job-and-brief-and-status-name-it.md | Agents waypost starts itself see a live heavy job, and brief and status name it | story | done |
| epics/WP-18/stories/story-capacity-verified-on-linux-and-windows-virtual-machines.md | Capacity verified on Linux and Windows virtual machines | story | in-progress |
| epics/WP-18/stories/story-cleanup-tests-prove-a-live-holder-on-windows-fixtures-record-the-comm-tasklist-reports-and-the-fake-clean-tool-is-a-real-executable.md | Cleanup tests prove a live holder on Windows: fixtures record the comm tasklist reports, and the fake clean tool is a real executable | story | done |
| epics/WP-18/stories/story-disk-admission-measures-the-projects-own-disk-and-reads-network-drives-so-no-launch-directory-bypasses-a-refusal.md | Disk admission measures the disk of a known project root, network drives included, from any launch directory | story | done |
| epics/WP-18/stories/story-disk-admission-reads-every-filesystem-a-job-writes-to-not-only-the-working-directorys.md | Disk admission reads every filesystem a job writes to, not only the working directory's | story | done |
| epics/WP-18/stories/story-the-heavy-work-rule-in-every-project-and-wayposts-own-heavy-work.md | The heavy-work rule in every project, and Waypost's own heavy work | story | done |
| epics/WP-18/stories/story-the-heavy-work-slot-is-machine-wide-on-windows-not-one-per-packaged-app.md | The heavy-work slot is machine-wide on Windows, not one per packaged app | story | done |
| epics/WP-18/stories/story-waypost-capacity-team-brief-and-status-say-so-when-the-slot-table-cannot-be-read-instead-of-reading-it-as-free.md | waypost capacity, team, brief and status say so when the slot table cannot be read instead of reading it as free | story | done |
| epics/WP-18/stories/story-waypost-capacity-the-machines-real-free-resources-measured-by-each-os.md | waypost capacity: the machine's real free resources, measured by each OS | story | done |
| epics/WP-18/stories/story-waypost-run-heavy-a-machine-wide-slot-for-heavy-work.md | waypost run --heavy: a machine-wide slot for heavy work | story | done |
| epics/WP-19/epic.md | The process layer on any host, and honest harness detection | epic | planned |
| epics/WP-19/stories/story-after-install-waypost-offers-itself-to-every-existing-project-whichever-harness-knows-it.md | After install Waypost offers itself to every existing project, whichever harness knows it | story | done |
| epics/WP-19/stories/story-agentsmd-is-not-evidence-that-codex-is-used-here.md | setup asked the filesystem alone about which harnesses a project uses | story | in-progress |
| epics/WP-19/stories/story-an-empty-team-authority-on-a-network-share-does-not-block-commits-from-another-machine.md | An empty team authority on a network share does not block commits from another machine | story | done |
| epics/WP-19/stories/story-codex-keeps-one-session-and-direct-installers-see-the-running-harness.md | Codex keeps one session and direct installers see the running harness | story | in-progress |
| epics/WP-19/stories/story-project-rules-reach-claude-sessions-on-a-vm-whose-checkout-is-on-a-network-share.md | Project rules reach Claude sessions on a VM whose checkout is on a network share | story | planned |
| epics/WP-19/stories/story-ps-in-the-c-locale-so-the-process-table-exists-on-any-host.md | ps in the C locale, so the process table exists on any host | story | done |
| epics/WP-19/stories/story-same-named-machines-keep-each-others-live-records.md | Same-named machines keep each other's live records | story | done |
| epics/WP-19/stories/story-the-presence-and-capture-suites-pass-on-windows.md | The presence and capture suites pass on Windows | story | done |
| epics/WP-20/epic.md | One task coordinated across harnesses and AI models | epic | planned |
| epics/WP-20/stories/story-a-failed-team-start-with-no-process-left-closes-its-managed-operation-and-shows-its-own-code.md | A failed team start with no process left closes its managed operation and shows its own code | story | done |
| epics/WP-20/stories/story-a-native-team-peer-gets-a-session-id-of-its-own-instead-of-the-lead-id-its-environment-derives.md | A native team peer gets a session id of its own instead of the lead id its environment derives | story | done |
| epics/WP-20/stories/story-a-spawn-that-finds-no-file-descriptors-left-fails-with-its-named-error-instead-of-ending-waypost.md | A spawn that finds no file descriptors left fails with its named error instead of ending waypost | story | done |
| epics/WP-20/stories/story-a-team-start-refused-beside-a-heavy-job-closes-its-managed-operation-and-shows-the-refusal.md | A team start refused beside a heavy job closes its managed operation and shows the refusal | story | done |
| epics/WP-20/stories/story-addressed-messages-and-verified-harness-delivery.md | Addressed messages and verified harness delivery | story | planned |
| epics/WP-20/stories/story-assignments-supervision-and-stronger-model-handover.md | Assignments supervision and stronger-model handover | story | planned |
| epics/WP-20/stories/story-automatic-model-routing-by-task-complexity-and-expected-cost.md | Automatic model routing by task complexity and expected cost | story | planned |
| epics/WP-20/stories/story-independent-strongest-model-review-of-immutable-evidence.md | Independent strongest-model review of immutable evidence | story | planned |
| epics/WP-20/stories/story-live-claude-and-opencode-coordination-on-one-task.md | Live Claude, Codex and OpenCode coordination on one task | story | planned |
| epics/WP-20/stories/story-local-authority-log-and-crash-safe-mutations.md | Local authority log and crash-safe mutations | story | planned |
| epics/WP-20/stories/story-participant-identity-and-owner-approved-model-policy.md | Participant identity and automatic model strength discovery | story | in-progress |
| epics/WP-20/stories/story-quota-exhaustion-redistributes-leadership-and-independent-review-safely.md | Quota exhaustion redistributes leadership and independent review safely | story | in-progress |
| epics/WP-20/stories/story-reviewed-integration-and-team-aware-story-gates.md | Reviewed integration and team-aware story gates | story | planned |
| epics/WP-20/stories/story-stopping-a-peer-whose-spawn-failed-never-signals-the-process-group-of-waypost.md | Stopping a peer whose spawn failed never signals the process group of waypost | story | done |
| epics/WP-20/stories/story-team-cli-orientation-and-deterministic-diagnostics.md | Team CLI orientation and deterministic diagnostics | story | planned |
| epics/WP-21/epic.md | Source an agent can read in one pass | epic | in-progress |
| epics/WP-21/stories/story-avoid-duplicate-story-references-in-default-ready-output.md | Avoid duplicate story references in default ready output | story | done |
| epics/WP-21/stories/story-avoid-duplicate-title-snippets-in-vault-search.md | Avoid duplicate title snippets in vault search | story | done |
| epics/WP-21/stories/story-avoid-rebuilding-sealed-range-text-for-every-byte-check.md | Avoid rebuilding sealed range text for every byte check | story | done |
| epics/WP-21/stories/story-avoid-repeated-file-paths-in-doctor-findings.md | Avoid repeated file paths in doctor findings | story | done |
| epics/WP-21/stories/story-avoid-repeated-repair-commands-in-adjacent-next-actions.md | Avoid repeated repair commands in adjacent next actions | story | done |
| epics/WP-21/stories/story-avoid-repeatedly-serializing-sealed-search-result-prefixes.md | Avoid repeatedly serializing sealed search result prefixes | story | done |
| epics/WP-21/stories/story-avoid-repeating-exact-graph-node-paths-in-query-output.md | Avoid repeating exact graph node paths in query output | story | done |
| epics/WP-21/stories/story-avoid-repeating-exact-paths-in-reconciliation-rows.md | Avoid repeating exact paths in reconciliation rows | story | done |
| epics/WP-21/stories/story-avoid-repeating-exact-search-status-matches.md | Avoid repeating exact search status matches | story | done |
| epics/WP-21/stories/story-avoid-repeating-search-result-filenames-as-titles.md | Avoid repeating search result filenames as titles | story | done |
| epics/WP-21/stories/story-bare-link-resolution-import-failures-and-help-answer-without-needless-work.md | Bare-link resolution, import failures and help answer without needless work | story | done |
| epics/WP-21/stories/story-bound-each-cli-migration-stage-and-measure-the-final-layout.md | Bound each CLI migration stage and measure the final layout | story | done |
| epics/WP-21/stories/story-bounded-compressed-codex-rollout-accounting.md | Bounded compressed Codex rollout accounting | story | done |
| epics/WP-21/stories/story-budgeted-sealed-source-evaluation-route.md | Budgeted sealed-source evaluation route | story | done |
| epics/WP-21/stories/story-build-node-lookup-buckets-without-rescanning-their-members.md | Build node lookup buckets without rescanning their members | story | done |
| epics/WP-21/stories/story-check-every-cli-module-before-the-first-split.md | Check every CLI module before the first split | story | done |
| epics/WP-21/stories/story-check-safe-zstandard-member-handling-across-node-versions.md | Check safe Zstandard member handling across Node versions | story | done |
| epics/WP-21/stories/story-close-cli-gaps-found-by-the-post-optimization-audit.md | Close CLI gaps found by the post-optimization audit | story | done |
| epics/WP-21/stories/story-compact-cleanup-status-in-default-brief.md | Compact cleanup status in default brief | story | done |
| epics/WP-21/stories/story-compact-empty-groups-in-the-default-doctor-report.md | Compact empty groups in the default Doctor report | story | done |
| epics/WP-21/stories/story-compact-generated-routing-instructions.md | Compact generated routing instructions | story | done |
| epics/WP-21/stories/story-compact-group-severity-totals-in-the-default-doctor-report.md | Compact group severity totals in the default Doctor report | story | done |
| epics/WP-21/stories/story-compact-repeated-declarative-checks-in-the-default-doctor-report.md | Compact repeated declarative checks in the default Doctor report | story | done |
| epics/WP-21/stories/story-compact-repeated-graph-endpoints-without-losing-directions.md | Compact repeated graph endpoints without losing directions | story | done |
| epics/WP-21/stories/story-compact-summary-totals-in-the-default-doctor-report.md | Compact summary totals in the default Doctor report | story | done |
| epics/WP-21/stories/story-compact-the-default-brief-derived-view-guidance.md | Compact the default brief derived-view guidance | story | done |
| epics/WP-21/stories/story-compact-the-empty-readiness-explanation.md | Compact the empty readiness explanation | story | done |
| epics/WP-21/stories/story-compact-unchanged-reconciliation-results-without-hiding-changes.md | Compact unchanged reconciliation results without hiding changes | story | done |
| epics/WP-21/stories/story-complete-thin-cli-entry-as-final-migration-stage-f.md | Complete thin CLI entry as final migration stage f | story | done |
| epics/WP-21/stories/story-condense-default-brief-orientation-without-hiding-safety-signals.md | Condense default brief orientation without hiding safety signals | story | done |
| epics/WP-21/stories/story-deduplicate-standing-role-and-harness-instructions.md | Deduplicate standing role and harness instructions | story | done |
| epics/WP-21/stories/story-deduplicate-standing-self-install-instructions.md | Deduplicate standing self-install instructions | story | done |
| epics/WP-21/stories/story-distinguish-evaluation-moderation-rejection-causes.md | Distinguish evaluation moderation rejection causes | story | done |
| epics/WP-21/stories/story-epics-stay-small-enough-for-the-planner-to-read-whole.md | Epics stay small enough for the planner to read whole | story | done |
| epics/WP-21/stories/story-evaluation-accepts-bounded-moderation-metadata.md | Evaluation accepts bounded moderation metadata | story | done |
| epics/WP-21/stories/story-exclude-non-code-text-from-the-bounded-cli-namespace-guard.md | Exclude non-code text from the bounded CLI namespace guard | story | done |
| epics/WP-21/stories/story-execute-paired-token-economy-smoke-under-the-owner-allocation.md | Execute paired token economy smoke under the owner allocation | story | in-progress |
| epics/WP-21/stories/story-extract-capacity-and-size-command-modules-as-migration-stage-c.md | Extract capacity and size command modules as migration stage c | story | done |
| epics/WP-21/stories/story-extract-cleanup-application-and-clean-command-modules-as-migration-stage-e.md | Extract cleanup application and clean command modules as migration stage e | story | done |
| epics/WP-21/stories/story-extract-cleanup-planning-and-deletion-modules-as-migration-stage-d.md | Extract cleanup planning and deletion modules as migration stage d | story | done |
| epics/WP-21/stories/story-extract-orientation-and-vault-command-modules-as-migration-stage-b.md | Extract orientation and vault command modules as migration stage b | story | done |
| epics/WP-21/stories/story-extract-shared-cli-core-as-migration-stage-a.md | Extract shared CLI core as migration stage a | story | done |
| epics/WP-21/stories/story-find-filtered-log-matches-beyond-the-initial-history-window.md | Find filtered log matches beyond the initial history window | story | done |
| epics/WP-21/stories/story-find-the-first-search-line-without-splitting-the-entire-document.md | Find the first search line without splitting the entire document | story | done |
| epics/WP-21/stories/story-fixed-cohort-and-blind-acceptance-for-token-economy-comparison.md | Bounded paired smoke protocol for token economy | story | done |
| epics/WP-21/stories/story-freeze-and-guard-the-cli-namespace-before-modularization.md | Freeze and guard the CLI namespace before modularization | story | done |
| epics/WP-21/stories/story-group-adjacent-log-metadata-without-hiding-commit-identity.md | Group adjacent log metadata without hiding commit identity | story | done |
| epics/WP-21/stories/story-group-repeated-owners-in-adjacent-lease-list-rows.md | Group repeated owners in adjacent lease list rows | story | done |
| epics/WP-21/stories/story-group-repeated-owners-in-adjacent-session-editing-rows.md | Group repeated owners in adjacent session editing rows | story | done |
| epics/WP-21/stories/story-group-repeated-owners-in-default-brief-editing-rows.md | Group repeated owners in default brief editing rows | story | done |
| epics/WP-21/stories/story-isolate-adr-guard-checks-without-changing-diagnostic-behavior.md | Isolate ADR guard checks without changing diagnostic behavior | story | done |
| epics/WP-21/stories/story-isolate-artifact-identity-behind-the-shared-library-facade.md | Isolate artifact identity behind the shared library facade | story | done |
| epics/WP-21/stories/story-isolate-artifact-integrity-checks-without-changing-diagnostics.md | Isolate artifact integrity checks without changing diagnostics | story | done |
| epics/WP-21/stories/story-isolate-artifact-slug-generation-and-legacy-numbering-behind-the-library-facade.md | Isolate artifact slug generation and legacy numbering behind the library facade | story | done |
| epics/WP-21/stories/story-isolate-atomic-file-replacement-and-orphan-cleanup-behind-the-library-facade.md | Isolate atomic file replacement and orphan cleanup behind the library facade | story | done |
| epics/WP-21/stories/story-isolate-bounded-strength-evidence-transport.md | Isolate bounded strength evidence transport | story | done |
| epics/WP-21/stories/story-isolate-capacity-memory-measurement.md | Isolate capacity memory measurement | story | done |
| epics/WP-21/stories/story-isolate-capacity-probes-and-boot-identity.md | Isolate capacity probes and boot identity | story | done |
| epics/WP-21/stories/story-isolate-checkout-identity-and-path-normalization-behind-the-presence-facade.md | Isolate checkout identity and path normalization behind the presence facade | story | done |
| epics/WP-21/stories/story-isolate-claude-transcript-collection.md | Isolate Claude transcript collection | story | done |
| epics/WP-21/stories/story-isolate-cleanup-limit-and-consent-decisions.md | Isolate cleanup limit and consent decisions | story | done |
| epics/WP-21/stories/story-isolate-codex-report-text-formatting.md | Isolate Codex report text formatting | story | done |
| epics/WP-21/stories/story-isolate-coordination-storage-and-path-resolution-behind-the-presence-facade.md | Isolate coordination storage and path resolution behind the presence facade | story | done |
| epics/WP-21/stories/story-isolate-doctor-report-formatting-without-changing-diagnostics.md | Isolate doctor report formatting without changing diagnostics | story | done |
| epics/WP-21/stories/story-isolate-generated-view-consistency-diagnostics.md | Isolate generated view consistency diagnostics | story | done |
| epics/WP-21/stories/story-isolate-harness-detection-behind-the-agents-facade.md | Isolate harness detection behind the agents facade | story | done |
| epics/WP-21/stories/story-isolate-harness-installation-diagnostics-from-doctor-orchestration.md | Isolate harness installation diagnostics from Doctor orchestration | story | done |
| epics/WP-21/stories/story-isolate-harness-registry-state-behind-the-agents-facade.md | Isolate harness registry state behind the agents facade | story | done |
| epics/WP-21/stories/story-isolate-heavy-work-admission-arithmetic.md | Isolate heavy work admission arithmetic | story | done |
| epics/WP-21/stories/story-isolate-host-process-evidence-behind-the-presence-facade.md | Isolate host process evidence behind the presence facade | story | done |
| epics/WP-21/stories/story-isolate-item-measurement-behind-the-sizes-facade.md | Isolate item and cache measurement behind the sizes facade | story | done |
| epics/WP-21/stories/story-isolate-legacy-session-file-helpers-behind-the-library-facade.md | Isolate legacy session file helpers behind the library facade | story | done |
| epics/WP-21/stories/story-isolate-machine-state-and-cleanup-settings-behind-the-library-facade.md | Isolate machine state and cleanup settings behind the library facade | story | done |
| epics/WP-21/stories/story-isolate-markdown-table-cell-escaping-behind-the-library-facade.md | Isolate Markdown table cell escaping behind the library facade | story | done |
| epics/WP-21/stories/story-isolate-oldest-first-cleanup-selection.md | Isolate oldest-first cleanup selection | story | done |
| epics/WP-21/stories/story-isolate-peer-liveness-and-pruning-behind-the-presence-facade.md | Isolate peer liveness and pruning behind the presence facade | story | done |
| epics/WP-21/stories/story-isolate-portable-path-and-line-ending-diagnostics.md | Isolate portable path and line ending diagnostics | story | done |
| epics/WP-21/stories/story-isolate-pure-frontmatter-parsing-behind-the-shared-library-facade.md | Isolate pure frontmatter parsing behind the shared library facade | story | done |
| epics/WP-21/stories/story-isolate-pure-link-parsing-and-resolution-behind-the-library-facade.md | Isolate pure link parsing and resolution behind the library facade | story | done |
| epics/WP-21/stories/story-isolate-read-only-vault-file-discovery-behind-the-library-facade.md | Isolate read-only vault file discovery behind the library facade | story | done |
| epics/WP-21/stories/story-isolate-remaining-vault-diagnostics-behind-the-doctor-facade.md | Isolate remaining vault diagnostics behind the Doctor facade | story | done |
| epics/WP-21/stories/story-isolate-repository-and-runtime-diagnostics-behind-the-doctor-facade.md | Isolate repository and runtime diagnostics behind the Doctor facade | story | done |
| epics/WP-21/stories/story-isolate-resource-roots-layouts-and-templates-behind-the-library-facade.md | Isolate resource roots layouts and templates behind the library facade | story | done |
| epics/WP-21/stories/story-isolate-role-lifecycle-behind-the-agents-facade.md | Isolate role lifecycle behind the agents facade | story | done |
| epics/WP-21/stories/story-isolate-role-rendering-behind-the-agents-facade.md | Isolate role rendering behind the agents facade | story | done |
| epics/WP-21/stories/story-isolate-specification-link-coverage-and-acceptance-diagnostics.md | Isolate specification link coverage and acceptance diagnostics | story | done |
| epics/WP-21/stories/story-isolate-stable-session-identity-derivation-behind-the-library-facade.md | Isolate stable session identity derivation behind the library facade | story | done |
| epics/WP-21/stories/story-isolate-story-and-epic-lifecycle-diagnostics.md | Isolate story and epic lifecycle diagnostics | story | done |
| epics/WP-21/stories/story-isolate-terminal-confirmation-prompts-behind-the-library-facade.md | Isolate terminal confirmation prompts behind the library facade | story | done |
| epics/WP-21/stories/story-isolate-the-pure-vault-skeleton-renderer-behind-the-library-facade.md | Isolate the pure vault skeleton renderer behind the library facade | story | done |
| epics/WP-21/stories/story-isolate-token-report-table-formatting.md | Isolate token report table formatting | story | done |
| epics/WP-21/stories/story-isolate-token-request-reduction-and-command-run-counting.md | Isolate token request reduction and command run counting | story | done |
| epics/WP-21/stories/story-isolate-toolchain-artifact-locators.md | Isolate toolchain artifact locators | story | done |
| epics/WP-21/stories/story-isolate-vault-artifact-discovery-and-identity-diagnostics.md | Isolate vault artifact discovery and identity diagnostics | story | done |
| epics/WP-21/stories/story-isolate-vault-graph-node-indexing-behind-the-library-facade.md | Isolate vault graph node indexing behind the library facade | story | done |
| epics/WP-21/stories/story-isolate-vault-policy-and-budgeted-fact-collection-behind-the-library-facade.md | Isolate vault policy and budgeted fact collection behind the library facade | story | done |
| epics/WP-21/stories/story-keep-brief-folder-descriptions-behind-full-mode.md | Keep brief folder descriptions behind full mode | story | done |
| epics/WP-21/stories/story-keep-cli-reference-out-of-standing-instructions.md | Keep CLI reference out of standing instructions | story | done |
| epics/WP-21/stories/story-keep-search-matches-visible-within-the-existing-excerpt-budget.md | Keep search matches visible within the existing excerpt budget | story | done |
| epics/WP-21/stories/story-keep-standing-reference-details-on-demand.md | Keep standing reference details on demand | story | done |
| epics/WP-21/stories/story-link-parsing-moves-to-its-own-leaf-so-the-resolver-has-room-to-change.md | Link parsing moves to its own leaf so the resolver has room to change | story | done |
| epics/WP-21/stories/story-make-session-identity-call-time-tests-portable-across-node-runtimes.md | Make session identity call-time tests portable across Node runtimes | story | done |
| epics/WP-21/stories/story-map-cli-dependencies-and-shared-state-ownership-before-migration.md | Map CLI dependencies and shared-state ownership before migration | story | done |
| epics/WP-21/stories/story-offline-codex-token-accounting-with-explicit-coverage.md | Offline Codex token accounting with explicit coverage | story | done |
| epics/WP-21/stories/story-parse-each-covering-spec-acceptance-once-per-doctor-check.md | Parse each covering spec acceptance once per Doctor check | story | done |
| epics/WP-21/stories/story-pin-team-bound-story-refusal-before-cli-modularization.md | Pin team-bound story refusal before CLI modularization | story | done |
| epics/WP-21/stories/story-prepare-dependency-and-loader-guards-for-the-cli-split.md | Prepare dependency and loader guards for the CLI split | story | done |
| epics/WP-21/stories/story-preserve-reconciliation-failure-reports-and-child-status.md | Preserve reconciliation failure reports and child status | story | done |
| epics/WP-21/stories/story-recognize-all-graph-edge-kinds-in-bounded-queries.md | Recognize all graph edge kinds in bounded queries | story | done |
| epics/WP-21/stories/story-recognize-explicit-inherited-parent-headers-in-codex-accounting.md | Recognize explicit inherited parent headers in Codex accounting | story | done |
| epics/WP-21/stories/story-reduce-overflowing-log-pages-without-increasing-buffer-limits.md | Reduce overflowing log pages without increasing buffer limits | story | done |
| epics/WP-21/stories/story-remove-orphaned-legacy-hook-commentary-from-the-library-facade.md | Remove orphaned legacy hook commentary from the library facade | story | done |
| epics/WP-21/stories/story-reproducible-token-accounting-and-repeated-read-evidence.md | Reproducible token accounting and repeated-read evidence | story | done |
| epics/WP-21/stories/story-restore-isolated-environments-for-extracted-module-tests.md | Restore isolated environments for extracted module tests | story | done |
| epics/WP-21/stories/story-retain-only-requested-search-results-while-counting-every-match.md | Retain only requested search results while counting every match | story | done |
| epics/WP-21/stories/story-reuse-acceptance-attribution-ambiguity-within-each-check.md | Reuse acceptance attribution ambiguity within each check | story | done |
| epics/WP-21/stories/story-reuse-artifact-lookup-within-each-index-consistency-check.md | Reuse artifact lookup within each index consistency check | story | done |
| epics/WP-21/stories/story-reuse-bounded-search-hits-across-sealed-source-pages.md | Reuse bounded search hits across sealed-source pages | story | done |
| epics/WP-21/stories/story-reuse-covered-story-lists-within-acceptance-checks.md | Reuse covered story lists within acceptance checks | story | done |
| epics/WP-21/stories/story-reuse-file-membership-within-each-doctor-link-check.md | Reuse file membership within each Doctor link check | story | done |
| epics/WP-21/stories/story-reuse-file-membership-within-each-supersede-integrity-check.md | Reuse file membership within each supersede integrity check | story | done |
| epics/WP-21/stories/story-reuse-immutable-reply-metadata-for-duplicate-source-callbacks.md | Reuse immutable reply metadata for duplicate source callbacks | story | done |
| epics/WP-21/stories/story-reuse-legacy-anchor-matching-within-each-link-resolution.md | Reuse legacy anchor matching within each link resolution | story | done |
| epics/WP-21/stories/story-reuse-link-lookup-inputs-within-each-readiness-calculation.md | Reuse link lookup inputs within each readiness calculation | story | done |
| epics/WP-21/stories/story-reuse-parsed-coverage-lists-in-spec-link-checks.md | Reuse parsed coverage lists in spec link checks | story | done |
| epics/WP-21/stories/story-reuse-repeated-design-link-resolution-within-each-story.md | Reuse repeated design link resolution within each story | story | done |
| epics/WP-21/stories/story-reuse-repeated-story-resolutions-within-spec-link-checks.md | Reuse repeated story resolutions within spec link checks | story | done |
| epics/WP-21/stories/story-reuse-story-specification-lists-within-link-checks.md | Reuse story specification lists within link checks | story | done |
| epics/WP-21/stories/story-reuse-the-file-lookup-set-across-graph-link-resolution.md | Reuse the file lookup set across graph link resolution | story | done |
| epics/WP-21/stories/story-reuse-the-fixed-json-envelope-in-sealed-range-reads.md | Reuse the fixed JSON envelope in sealed range reads | story | done |
| epics/WP-21/stories/story-reuse-the-fixed-json-envelope-in-sealed-search-pages.md | Reuse the fixed JSON envelope in sealed search pages | story | done |
| epics/WP-21/stories/story-scope-unknown-prefix-diagnostics-to-the-requested-period.md | Scope unknown-prefix diagnostics to the requested period | story | done |
| epics/WP-21/stories/story-search-source-artifacts-that-share-derived-view-filenames.md | Search source artifacts that share derived view filenames | story | done |
| epics/WP-21/stories/story-separate-explicit-doctor-repairs-from-diagnostic-orchestration.md | Separate explicit Doctor repairs from diagnostic orchestration | story | done |
| epics/WP-21/stories/story-separate-project-matching-and-git-evidence-from-the-size-scanner.md | Separate project matching and Git evidence from the size scanner | story | done |
| epics/WP-21/stories/story-share-adjacent-graph-edge-labels-in-query-output.md | Share adjacent graph edge labels in query output | story | done |
| epics/WP-21/stories/story-share-the-observed-token-label-across-codex-context-rows.md | Share the observed-token label across Codex context rows | story | done |
| epics/WP-21/stories/story-skip-code-stripping-phases-without-their-current-delimiters.md | Skip code stripping phases without their current delimiters | story | done |
| epics/WP-21/stories/story-skip-impossible-numbered-artifact-regex-matches.md | Skip impossible numbered artifact regex matches | story | done |
| epics/WP-21/stories/story-skip-link-family-scans-without-their-prose-delimiters.md | Skip link-family scans without their prose delimiters | story | done |
| epics/WP-21/stories/story-skip-parsing-search-documents-that-cannot-match-the-query.md | Skip parsing search documents that cannot match the query | story | done |
| epics/WP-21/stories/story-state-repeated-adr-check-execution-guidance-once-per-doctor-group.md | State repeated ADR check execution guidance once per doctor group | story | done |
| epics/WP-21/stories/story-stream-explicit-json-previews-for-derived-views.md | Stream explicit JSON previews for derived views | story | done |
| epics/WP-21/stories/story-targeted-evidence-reads-and-reproducible-role-handoffs.md | Targeted evidence reads and reproducible role handoffs | story | done |
| epics/WP-21/stories/story-teach-bounded-queries-in-full-vault-orientation.md | Teach bounded queries in full vault orientation | story | done |
| epics/WP-21/stories/story-the-team-code-loads-only-for-story-write-and-the-cli-entry-is-an-mjs-the-code-index-sees.md | The team code loads only for story --write, and the CLI entry is an .mjs the code index sees | story | done |
| epics/WP-21/stories/story-validate-sealed-source-collisions-before-filesystem-reads.md | Validate sealed-source collisions before filesystem reads | story | done |
| epics/WP-21/stories/story-wait-for-bounded-resource-admission-in-ci.md | Wait for bounded resource admission in CI | story | done |
| epics/WP-22/epic.md | The owner's global rules on every machine and harness | epic | planned |
| epics/WP-22/stories/story-a-source-on-another-machine-reaches-each-vm-through-a-local-cache.md | A source on another machine reaches each VM through a local cache | story | planned |
| epics/WP-22/stories/story-doctor-memory-the-memory-directory-claude-code-loads-its-state-and-size.md | doctor --memory: the Memory directory Claude Code loads, its state and size | story | done |
| epics/WP-22/stories/story-doctor-sees-a-lost-memory-index-and-reaches-parts-through-their-parent.md | Doctor sees a lost Memory index and reaches parts through their parent | story | done |
| epics/WP-22/stories/story-each-machine-replies-in-its-own-users-language.md | Each machine replies in its own user's language | story | planned |
| epics/WP-22/stories/story-global-rules-reach-every-installed-harness-and-doctor-refuses-a-machine-where-they-do-not.md | Global rules reach every installed harness, and doctor refuses a machine where they do not | story | planned |
| epics/WP-22/stories/story-the-owners-global-files-on-every-machine-migrate-into-the-one-source.md | The owner's global files on every machine migrate into the one source | story | planned |
| epics/WP-23/epic.md | Solo entry: one person, one harness | epic | done |
| epics/WP-23/stories/story-a-vault-turns-briefs-self-install-off-for-every-clone.md | A vault turns brief's self-install off for every clone | story | done |
| epics/WP-23/stories/story-commit-carries-an-external-task-id-in-a-waypost-task-trailer.md | Commit carries an external task id in a Waypost-Task trailer | story | done |
| epics/WP-23/stories/story-doctor-vault-path-checks-a-vault-on-a-fresh-clone-without-a-binding.md | doctor --vault <path> checks a vault on a fresh clone without a binding | story | done |
| epics/WP-23/stories/story-readme-opens-a-path-for-working-alone-in-one-tool.md | README opens a path for working alone, in one tool | story | done |
| epics/WP-24/epic.md | Portable task handoffs with verifiable evidence | epic | planned |
| epics/WP-24/stories/story-capture-command-outcomes-with-selected-input-snapshots.md | Capture command outcomes with selected input snapshots | story | done |
| epics/WP-24/stories/story-compare-continuation-quality-and-native-tokens-with-and-without-a-packet.md | Compare continuation quality and native tokens with and without a packet | story | done |
| epics/WP-24/stories/story-compare-real-coding-continuations-against-history-summary-and-packet.md | Compare real coding continuations against history summary and packet | story | done |
| epics/WP-24/stories/story-create-and-inspect-a-portable-task-packet-with-file-freshness-checks.md | Create and inspect a portable task packet with file freshness checks | story | done |
| epics/WP-24/stories/story-deliver-portable-packets-through-existing-cross-harness-inboxes.md | Deliver portable packets through existing cross-harness inboxes | story | done |
| epics/WP-24/stories/story-group-unchanged-file-rows-in-cli-handoff-inspection.md | Group unchanged file rows in CLI handoff inspection | story | done |
| epics/WP-24/stories/story-handoff-capture-store-lock-and-resume-close-their-crash-and-timeout-gaps.md | Handoff capture, store lock and resume close their crash and timeout gaps | story | done |
| epics/WP-24/stories/story-outline-packet-files-so-bounded-handoff-requests-target-sections.md | Outline packet files so bounded handoff requests target sections | story | done |
| epics/WP-24/stories/story-persist-handoff-state-compactly-so-the-worst-allowed-case-fits-the-state-cap.md | Persist handoff state compactly so the worst allowed case fits the state cap | story | done |
| epics/WP-24/stories/story-preflight-managed-handoffs-and-generate-private-route-configuration.md | Preflight managed handoffs and generate private route configuration | story | done |
| epics/WP-24/stories/story-preserve-lazy-capture-dependencies-under-the-cli-namespace-guard.md | Preserve lazy handoff commands under the CLI namespace guard | story | done |
| epics/WP-24/stories/story-recover-handoffs-after-forced-interruption-within-an-overall-deadline.md | Recover handoffs after forced interruption within an overall deadline | story | done |
| epics/WP-24/stories/story-serialize-each-handoff-round-payload-once-for-size-and-identity.md | Serialize each handoff round payload once for size and identity | story | done |
| epics/WP-24/stories/story-serve-bounded-handoff-document-requests-through-the-existing-host.md | Serve bounded handoff document requests through the existing host | story | done |
| epics/WP-24/stories/story-transfer-content-addressed-handoff-deltas-with-confirmed-receiver-baselines.md | Transfer content-addressed handoff deltas with confirmed receiver baselines | story | done |
| epics/WP-26/epic.md | Scope and protected zones | epic | planned |
| epics/WP-26/stories/story-doctor-checks-zones-and-story-scopes-and-waypost-story-scope-add-writes-one.md | Doctor checks zones and story scopes, and waypost story scope add writes one | story | done |
| epics/WP-26/stories/story-signatures-in-the-scope-audit-key-lines-shared-vectors-and-scope-audit-keys.md | Signatures in the scope audit: key lines, shared vectors and scope audit --keys | story | in-progress |
| epics/WP-26/stories/story-the-audit-workflow-and-the-signing-recipes-as-code-with-a-test-per-invariant.md | The audit workflow as a file under test, with pin.mjs and the pin-upgrade review | story | planned |
| epics/WP-26/stories/story-the-live-runbook-of-the-scope-audit-on-github-macos-linux-and-windows.md | The live runbook of the scope audit on GitHub, macOS, Linux and Windows | story | planned |
| epics/WP-26/stories/story-the-owners-review-what-a-signature-would-settle-printed-safely.md | The owner's review: what a signature would settle, printed safely | story | planned |
| epics/WP-26/stories/story-the-owners-signing-recipes-with-a-test-per-invariant-s1-to-s12.md | The owner's signing recipes, with a test per invariant S1 to S12 | story | planned |
| epics/WP-26/stories/story-the-scope-rule-in-its-audit-closure-checked-by-an-oracle-over-random-histories.md | The scope rule in its audit closure, checked by an oracle over random histories | story | done |
| epics/WP-26/stories/story-the-scope-rule-its-closure-waypost-commit-and-scope-check.md | waypost commit, merge and scope check refuse on the scope rule | story | done |
| ops/ask-github-on-a-throwaway-repository-whether-the-scope-audit-can-run-there.md | Ask GitHub on a throwaway repository whether the scope audit can run there | runbook | active |
| ops/measure-the-boot-identity-on-macos-kernboottime-uptime-and-a-sleep.md | Measure the boot identity on macOS: kern.boottime, uptime and a sleep | runbook | draft |
| ops/measure-the-git-common-dir-across-checkout-layouts.md | Measure the git common dir across checkout layouts | runbook | active |
| ops/paired-token-economy-experiment-revision-2-over-a-sealed-read-only-source.md | Paired token economy experiment revision 2 over a sealed read-only source | runbook | draft |
| ops/paired-token-economy-experiment-with-blind-acceptance.md | Paired token economy experiment with blind acceptance | runbook | draft |
| ops/proposed-revision-3-of-the-sealed-source-token-pilot.md | Proposed revision 3 of the sealed-source token pilot | runbook | draft |
| ops/revision-3-compatibility-controls-under-the-unchanged-allowance.md | Revision 3 compatibility controls under the unchanged allowance | runbook | active |
| ops/run-waypost-from-a-checkout-another-operating-system-edits.md | Run waypost from a checkout another operating system edits | runbook | active |
| ops/verify-a-harness-live-the-whole-waypost-loop-in-one-session.md | Verify a harness live: the whole waypost loop in one session | runbook | active |
| research/administrative-only-waypost-usage-with-useful-work-excluded.md | Administrative-only Waypost usage with useful work excluded | research | draft |
| research/agent-tooling-landscape-september-2026-standards-task-graphs-orchestrators-adr-drift.md | Agent tooling landscape, September 2026: standards, task graphs, orchestrators, ADR drift | research | final |
| research/offline-tokenization-of-compact-command-outputs.md | Offline tokenization of compact command outputs | research | draft |
| research/paired-implementation-simulation-with-equal-acceptance.md | Paired implementation simulation with equal acceptance | research | draft |
| research/post-integration-token-accounting-checkpoint.md | Post-integration token accounting checkpoint | research | draft |
| research/product-level-paired-evaluation-with-security-and-release-acceptance.md | Product-level paired evaluation with security and release acceptance | research | draft |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | Token measurement, pilot and CLI split record of WP-21 | research | final |
| specs/cross-harness-team-coordination-protocol.md | Cross-harness team coordination protocol | spec | active |
| specs/heavy-job-watchdog-contracts-stall-detection-kill-and-stall-record.md | Heavy-job watchdog contracts: stall detection, kill and stall record | spec | active |
| specs/objective-native-configuration-calibration-for-protocol-roles.md | Objective native configuration calibration for protocol roles | spec | draft |
| specs/verified-handoff-continuation-with-measured-usage-bounded-retrieval-and-confirmed-deltas.md | Verified handoff continuation with measured usage bounded retrieval and confirmed deltas | spec | draft |

## Edges

| From | Kind | To |
|------|------|----|
| adr/0006-commit-protocol.md | wikilink | adr/record-the-operating-system-of-a-commit-in-a-waypost-os-trailer.md |
| adr/0006-commit-protocol.md | wikilink | adr/the-merge-driver-keeps-our-side-of-a-derived-view-regeneration-happens-after-the-merge.md |
| adr/a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told.md | out-of-scope | ../../../bin/cli/run.mjs |
| adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md | mdlink | adr/scope-audit-recovery-break-glass-and-re-adoption-when-the-holds-record-breaks.md |
| adr/automatic-model-strength-discovery-with-expiring-evidence-and-periodic-revalidation.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| adr/automatic-model-strength-discovery-with-expiring-evidence-and-periodic-revalidation.md | wikilink | adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md |
| adr/automatic-model-strength-discovery-with-expiring-evidence-and-periodic-revalidation.md | wikilink | adr/owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md |
| adr/automatic-model-strength-discovery-with-expiring-evidence-and-periodic-revalidation.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md | wikilink | adr/automatic-model-strength-discovery-with-expiring-evidence-and-periodic-revalidation.md |
| adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md | wikilink | adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md |
| adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md | wikilink | adr/owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md |
| adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md | wikilink | adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md |
| adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md | wikilink | epics/WP-20/stories/story-automatic-model-routing-by-task-complexity-and-expected-cost.md |
| adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| adr/budgeted-read-only-role-evaluation-over-a-sealed-source-snapshot.md | wikilink | adr/enforce-the-owners-token-budget-for-live-runs-across-teams.md |
| adr/budgeted-read-only-role-evaluation-over-a-sealed-source-snapshot.md | wikilink | adr/harness-tool-surfaces-bound-by-evidence-instead-of-an-empty-tool-list.md |
| adr/budgeted-read-only-role-evaluation-over-a-sealed-source-snapshot.md | wikilink | adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md |
| adr/budgeted-read-only-role-evaluation-over-a-sealed-source-snapshot.md | wikilink | ops/paired-token-economy-experiment-with-blind-acceptance.md |
| adr/enforce-the-owners-token-budget-for-live-runs-across-teams.md | wikilink | adr/owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md |
| adr/enforce-the-owners-token-budget-for-live-runs-across-teams.md | wikilink | adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md |
| adr/existing-projects-are-offered-waypost-after-install-never-connected-without-the-owners-yes.md | mdlink | adr/disk-hygiene-by-discovery-a-toolchain-registry-a-machine-and-project-profile-and-cleanup-only-after-a-yes.md |
| adr/existing-projects-are-offered-waypost-after-install-never-connected-without-the-owners-yes.md | mdlink | adr/owners-global-rules-one-harness-neutral-source-reaching-every-installed-harness-on-every-machine.md |
| adr/existing-projects-are-offered-waypost-after-install-never-connected-without-the-owners-yes.md | mdlink | adr/setup-asks-the-running-harness-not-only-the-projects-files.md |
| adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md | mdlink | epics/WP-15/stories/story-an-exported-waypostsessionid-is-sanitised-once-at-entry-so-presence-leases-sessions-and-commit-agree-on-one-id.md |
| adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md | mdlink | epics/WP-20/stories/story-a-native-team-peer-gets-a-session-id-of-its-own-instead-of-the-lead-id-its-environment-derives.md |
| adr/heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first.md | mdlink | epics/WP-18/stories/story-a-heavy-job-started-while-waypost-team-peers-run-sees-them-and-does-not-start-beside-them.md |
| adr/memory-for-heavy-work-half-the-memory-up-to-2-gb-macos-without-claimed-pages-no-new-agents-beside-a-job.md | mdlink | epics/WP-18/stories/story-a-heavy-job-started-while-waypost-team-peers-run-sees-them-and-does-not-start-beside-them.md |
| adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md | mdlink | epics/WP-20/epic.md |
| adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md | wikilink | adr/0005-harness-registry.md |
| adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md | wikilink | adr/0006-commit-protocol.md |
| adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md | wikilink | adr/0007-shared-vault-presence.md |
| adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md | wikilink | adr/0010-coordination-follows-the-repository.md |
| adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md | wikilink | adr/automatic-model-strength-discovery-with-expiring-evidence-and-periodic-revalidation.md |
| adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md | wikilink | adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md |
| adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md | wikilink | adr/harness-tool-surfaces-bound-by-evidence-instead-of-an-empty-tool-list.md |
| adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md | wikilink | adr/owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md |
| adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md | wikilink | adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md |
| adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md | wikilink | epics/WP-20/stories/story-participant-identity-and-owner-approved-model-policy.md |
| adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md | wikilink | specs/objective-native-configuration-calibration-for-protocol-roles.md |
| adr/owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md | wikilink | adr/automatic-model-strength-discovery-with-expiring-evidence-and-periodic-revalidation.md |
| adr/owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| adr/owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md | wikilink | adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md |
| adr/project-memory-at-scale-pointers-grouped-in-one-index-volume-reduced-by-the-owner.md | mdlink | adr/0005-harness-registry.md |
| adr/project-memory-at-scale-pointers-grouped-in-one-index-volume-reduced-by-the-owner.md | mdlink | adr/0008-token-budget.md |
| adr/project-memory-at-scale-pointers-grouped-in-one-index-volume-reduced-by-the-owner.md | mdlink | adr/project-memory-one-directory-for-every-harness-measured-on-request.md |
| adr/project-memory-at-scale-pointers-grouped-in-one-index-volume-reduced-by-the-owner.md | mdlink | adr/rule-compliance-is-enforced-where-waypost-has-a-control-point-not-requested-of-the-model.md |
| adr/project-memory-at-scale-pointers-grouped-in-one-index-volume-reduced-by-the-owner.md | out-of-scope | ../../benchmarks/2026-12-04-memory-live-run/README.md |
| adr/project-memory-one-directory-for-every-harness-measured-on-request.md | mdlink | adr/0001-harness-agnostic-core.md |
| adr/project-memory-one-directory-for-every-harness-measured-on-request.md | mdlink | adr/0008-token-budget.md |
| adr/project-memory-one-directory-for-every-harness-measured-on-request.md | mdlink | adr/0011-decisions-that-check-themselves.md |
| adr/project-memory-one-directory-for-every-harness-measured-on-request.md | mdlink | adr/owners-global-rules-one-harness-neutral-source-reaching-every-installed-harness-on-every-machine.md |
| adr/project-memory-one-directory-for-every-harness-measured-on-request.md | mdlink | adr/project-memory-at-scale-pointers-grouped-in-one-index-volume-reduced-by-the-owner.md |
| adr/record-the-operating-system-of-a-commit-in-a-waypost-os-trailer.md | wikilink | adr/0001-harness-agnostic-core.md |
| adr/record-the-operating-system-of-a-commit-in-a-waypost-os-trailer.md | wikilink | adr/0006-commit-protocol.md |
| adr/record-the-operating-system-of-a-commit-in-a-waypost-os-trailer.md | wikilink | adr/0010-coordination-follows-the-repository.md |
| adr/record-the-operating-system-of-a-commit-in-a-waypost-os-trailer.md | wikilink | adr/record-the-operating-system-of-a-commit-in-a-waypost-os-trailer.md |
| adr/scope-audit-recovery-break-glass-and-re-adoption-when-the-holds-record-breaks.md | mdlink | adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md |
| adr/setup-asks-the-running-harness-not-only-the-projects-files.md | mdlink | epics/WP-19/stories/story-codex-keeps-one-session-and-direct-installers-see-the-running-harness.md |
| adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md | wikilink | adr/automatic-model-strength-discovery-with-expiring-evidence-and-periodic-revalidation.md |
| adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md | wikilink | adr/automatic-role-redistribution-on-verified-model-quota-exhaustion.md |
| adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md | wikilink | adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md |
| adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md | wikilink | adr/enforce-the-owners-token-budget-for-live-runs-across-teams.md |
| adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| concepts/waypost-10-the-projects-memory-every-tool-shares-checked-without-a-model.md | mdlink | adr/0010-coordination-follows-the-repository.md |
| concepts/waypost-10-the-projects-memory-every-tool-shares-checked-without-a-model.md | mdlink | adr/0011-decisions-that-check-themselves.md |
| concepts/waypost-10-the-projects-memory-every-tool-shares-checked-without-a-model.md | mdlink | epics/WP-14/epic.md |
| concepts/waypost-10-the-projects-memory-every-tool-shares-checked-without-a-model.md | mdlink | epics/WP-15/epic.md |
| concepts/waypost-10-the-projects-memory-every-tool-shares-checked-without-a-model.md | mdlink | epics/WP-16/epic.md |
| concepts/waypost-10-the-projects-memory-every-tool-shares-checked-without-a-model.md | mdlink | research/agent-tooling-landscape-september-2026-standards-task-graphs-orchestrators-adr-drift.md |
| epics/WP-14/epic.md | epic-contains | epics/WP-14/stories/story-bundled-skills-and-loop-procedures-rendered-as-agent-skills.md |
| epics/WP-14/epic.md | epic-contains | epics/WP-14/stories/story-doctor-agentsmd-hygiene-size-duplicate-block-claude-bridge.md |
| epics/WP-14/epic.md | epic-contains | epics/WP-14/stories/story-live-verification-codex-and-opencode-run-the-whole-loop.md |
| epics/WP-14/epic.md | epic-contains | epics/WP-14/stories/story-skill-descriptions-inside-the-standing-context-budget.md |
| epics/WP-14/epic.md | epic-contains | epics/WP-14/stories/story-skills-registry-a-skillsdir-per-harness-with-evidence.md |
| epics/WP-14/epic.md | epic-contains | epics/WP-14/stories/story-waypost-skills-install-list-and-uninstall-doctor-staleness-brief-self-install.md |
| epics/WP-14/epic.md | mdlink | concepts/waypost-10-the-projects-memory-every-tool-shares-checked-without-a-model.md |
| epics/WP-14/stories/story-bundled-skills-and-loop-procedures-rendered-as-agent-skills.md | mdlink | epics/WP-14/epic.md |
| epics/WP-14/stories/story-doctor-agentsmd-hygiene-size-duplicate-block-claude-bridge.md | mdlink | epics/WP-14/epic.md |
| epics/WP-14/stories/story-live-verification-codex-and-opencode-run-the-whole-loop.md | mdlink | epics/WP-14/epic.md |
| epics/WP-14/stories/story-skill-descriptions-inside-the-standing-context-budget.md | mdlink | epics/WP-14/epic.md |
| epics/WP-14/stories/story-skills-registry-a-skillsdir-per-harness-with-evidence.md | mdlink | epics/WP-14/epic.md |
| epics/WP-14/stories/story-waypost-skills-install-list-and-uninstall-doctor-staleness-brief-self-install.md | mdlink | epics/WP-14/epic.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-a-beat-from-another-process-under-the-same-id-never-ends-a-live-holders-presence.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-a-lease-names-its-base-so-a-vault-file-and-a-root-file-of-the-same-name-never-collide.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-a-refused-waypost-commit-leaves-the-shared-index-as-it-found-it.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-adr-0010-accepted-presence-leases-and-claims-in-the-git-common-dir.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-an-exported-waypostsessionid-is-sanitised-once-at-entry-so-presence-leases-sessions-and-commit-agree-on-one-id.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-blockedby-in-stories-waypost-ready-and-a-board-that-shows-blocked.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-coordination-stops-writing-and-reading-the-old-place-prune-sweeps-what-is-left.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-doctor-dangling-and-cyclic-dependencies-duplicate-adr-numbers.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-every-command-refuses-id-without-a-session-so-an-empty-variable-never-acts-as-this-session-or-under-the-name-of-a-flag.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-measure-the-git-common-dir-and-worktree-binding-on-macos-windows-and-a-cloud-drive.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-runtime-coordination-moves-to-the-git-common-dir-old-records-read-for-one-version.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-setup-and-bind-refuse-where-git-refuses-the-directory-so-a-worktree-keeps-inheriting-the-main-binding.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-shared-checkout-detection-covers-sibling-worktrees-of-one-repository.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-the-command-on-path-survives-a-checkout-that-loses-its-executable-bit.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-the-merge-driver-regenerates-a-derived-view-without-writing-into-the-worktree.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-the-test-suite-never-writes-into-the-repositorys-own-coordination-directory.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-two-sessions-whose-ids-share-the-first-40-characters-keep-separate-lease-files.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-waypost-ask-and-inbox-a-message-to-a-session-by-id-a-notice-at-every-working-command-and-refusals-that-print-the-line.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-waypost-commit-records-only-the-paths-it-was-given-and-never-completes-another-sessions-merge.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-waypost-commit-refuses-paths-given-without-the-double-dash-separator-so-a-shell-that-drops-it-cannot-commit-the-whole-shared-index.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-waypost-lease-reads-flags-in-any-position-a-path-after-a-flag-is-leased-and-the-value-of-id-is-not-a-path.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-waypost-lease-refuses-an-option-where-id-expects-a-session-so-an-empty-variable-never-leases-under-the-name-of-a-flag.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-waypost-lease-refuses-an-unknown-option-and-lease-json-exits-1-when-a-path-is-refused.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-waypost-sessions-refuses-an-option-or-a-word-it-does-not-know-so-release-never-drops-the-callers-claim-in-place-of-anothers.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-waypost-team-create-id-names-the-team-not-the-session-that-runs-it.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-waypost-who-names-who-holds-a-path-and-in-which-tree-and-refusals-point-to-it.md |
| epics/WP-15/epic.md | epic-contains | epics/WP-15/stories/story-when-git-refuses-a-worktree-over-its-owner-waypost-says-so-instead-of-advising-bind.md |
| epics/WP-15/epic.md | mdlink | adr/0010-coordination-follows-the-repository.md |
| epics/WP-15/epic.md | mdlink | concepts/waypost-10-the-projects-memory-every-tool-shares-checked-without-a-model.md |
| epics/WP-15/stories/story-a-beat-from-another-process-under-the-same-id-never-ends-a-live-holders-presence.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-a-lease-names-its-base-so-a-vault-file-and-a-root-file-of-the-same-name-never-collide.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-a-refused-waypost-commit-leaves-the-shared-index-as-it-found-it.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-adr-0010-accepted-presence-leases-and-claims-in-the-git-common-dir.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-an-exported-waypostsessionid-is-sanitised-once-at-entry-so-presence-leases-sessions-and-commit-agree-on-one-id.md | mdlink | adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md |
| epics/WP-15/stories/story-an-exported-waypostsessionid-is-sanitised-once-at-entry-so-presence-leases-sessions-and-commit-agree-on-one-id.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-blockedby-in-stories-waypost-ready-and-a-board-that-shows-blocked.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-coordination-stops-writing-and-reading-the-old-place-prune-sweeps-what-is-left.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-doctor-dangling-and-cyclic-dependencies-duplicate-adr-numbers.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-every-command-refuses-id-without-a-session-so-an-empty-variable-never-acts-as-this-session-or-under-the-name-of-a-flag.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-measure-the-git-common-dir-and-worktree-binding-on-macos-windows-and-a-cloud-drive.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-runtime-coordination-moves-to-the-git-common-dir-old-records-read-for-one-version.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-setup-and-bind-refuse-where-git-refuses-the-directory-so-a-worktree-keeps-inheriting-the-main-binding.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-shared-checkout-detection-covers-sibling-worktrees-of-one-repository.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-the-command-on-path-survives-a-checkout-that-loses-its-executable-bit.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-the-merge-driver-regenerates-a-derived-view-without-writing-into-the-worktree.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-the-test-suite-never-writes-into-the-repositorys-own-coordination-directory.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-two-sessions-whose-ids-share-the-first-40-characters-keep-separate-lease-files.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-waypost-ask-and-inbox-a-message-to-a-session-by-id-a-notice-at-every-working-command-and-refusals-that-print-the-line.md | mdlink | adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md |
| epics/WP-15/stories/story-waypost-ask-and-inbox-a-message-to-a-session-by-id-a-notice-at-every-working-command-and-refusals-that-print-the-line.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-waypost-commit-records-only-the-paths-it-was-given-and-never-completes-another-sessions-merge.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-waypost-commit-refuses-paths-given-without-the-double-dash-separator-so-a-shell-that-drops-it-cannot-commit-the-whole-shared-index.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-waypost-lease-reads-flags-in-any-position-a-path-after-a-flag-is-leased-and-the-value-of-id-is-not-a-path.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-waypost-lease-refuses-an-option-where-id-expects-a-session-so-an-empty-variable-never-leases-under-the-name-of-a-flag.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-waypost-lease-refuses-an-unknown-option-and-lease-json-exits-1-when-a-path-is-refused.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-waypost-sessions-refuses-an-option-or-a-word-it-does-not-know-so-release-never-drops-the-callers-claim-in-place-of-anothers.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-waypost-team-create-id-names-the-team-not-the-session-that-runs-it.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-waypost-who-names-who-holds-a-path-and-in-which-tree-and-refusals-point-to-it.md | mdlink | adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md |
| epics/WP-15/stories/story-waypost-who-names-who-holds-a-path-and-in-which-tree-and-refusals-point-to-it.md | mdlink | epics/WP-15/epic.md |
| epics/WP-15/stories/story-when-git-refuses-a-worktree-over-its-owner-waypost-says-so-instead-of-advising-bind.md | mdlink | epics/WP-15/epic.md |
| epics/WP-16/epic.md | epic-contains | epics/WP-16/stories/story-adr-0011-accepted-guards-and-draftedby-in-adr-frontmatter.md |
| epics/WP-16/epic.md | epic-contains | epics/WP-16/stories/story-command-guards-opt-in-behind-vault-config-never-run-by-fix.md |
| epics/WP-16/epic.md | epic-contains | epics/WP-16/stories/story-doctor-evaluates-regex-guards-of-accepted-adrs.md |
| epics/WP-16/epic.md | epic-contains | epics/WP-16/stories/story-evidence-names-a-test-by-an-anchor-that-doctor-can-check-not-by-a-line-number.md |
| epics/WP-16/epic.md | epic-contains | epics/WP-16/stories/story-live-verification-cursor-gemini-cli-and-copilot.md |
| epics/WP-16/epic.md | mdlink | adr/0011-decisions-that-check-themselves.md |
| epics/WP-16/epic.md | mdlink | concepts/waypost-10-the-projects-memory-every-tool-shares-checked-without-a-model.md |
| epics/WP-16/stories/story-adr-0011-accepted-guards-and-draftedby-in-adr-frontmatter.md | mdlink | epics/WP-16/epic.md |
| epics/WP-16/stories/story-command-guards-opt-in-behind-vault-config-never-run-by-fix.md | mdlink | epics/WP-16/epic.md |
| epics/WP-16/stories/story-doctor-evaluates-regex-guards-of-accepted-adrs.md | mdlink | epics/WP-16/epic.md |
| epics/WP-16/stories/story-evidence-names-a-test-by-an-anchor-that-doctor-can-check-not-by-a-line-number.md | mdlink | epics/WP-16/epic.md |
| epics/WP-16/stories/story-live-verification-cursor-gemini-cli-and-copilot.md | mdlink | epics/WP-16/epic.md |
| epics/WP-17/epic.md | epic-contains | epics/WP-17/stories/story-detectors-superseded-device-support-unavailable-simulators-duplicate-toolchains.md |
| epics/WP-17/epic.md | epic-contains | epics/WP-17/stories/story-discovery-and-the-profile-the-scheme-of-what-waypost-works-with.md |
| epics/WP-17/epic.md | epic-contains | epics/WP-17/stories/story-doctor-and-next-surface-build-artifacts-the-cleanup-prompt.md |
| epics/WP-17/epic.md | epic-contains | epics/WP-17/stories/story-the-limits-loose-ends-picked-in-the-text-plan-the-terminal-gate-under-test-git-inside-the-deadline.md |
| epics/WP-17/epic.md | epic-contains | epics/WP-17/stories/story-the-machine-wide-limit-automatic-cleanup-at-the-end-of-a-heavy-run.md |
| epics/WP-17/epic.md | epic-contains | epics/WP-17/stories/story-verified-on-linux-and-windows-virtual-machines.md |
| epics/WP-17/epic.md | epic-contains | epics/WP-17/stories/story-waypost-clean-a-classified-plan-removal-after-a-yes-the-setup-audit.md |
| epics/WP-17/epic.md | epic-contains | epics/WP-17/stories/story-waypost-size-the-read-only-scan-project-and-global.md |
| epics/WP-17/epic.md | mdlink | adr/cleanup-to-a-machine-wide-limit-set-by-the-owner-idle-artifacts-oldest-first.md |
| epics/WP-17/epic.md | mdlink | adr/disk-hygiene-by-discovery-a-toolchain-registry-a-machine-and-project-profile-and-cleanup-only-after-a-yes.md |
| epics/WP-17/stories/story-detectors-superseded-device-support-unavailable-simulators-duplicate-toolchains.md | mdlink | adr/disk-hygiene-by-discovery-a-toolchain-registry-a-machine-and-project-profile-and-cleanup-only-after-a-yes.md |
| epics/WP-17/stories/story-detectors-superseded-device-support-unavailable-simulators-duplicate-toolchains.md | mdlink | epics/WP-17/epic.md |
| epics/WP-17/stories/story-discovery-and-the-profile-the-scheme-of-what-waypost-works-with.md | mdlink | adr/disk-hygiene-by-discovery-a-toolchain-registry-a-machine-and-project-profile-and-cleanup-only-after-a-yes.md |
| epics/WP-17/stories/story-discovery-and-the-profile-the-scheme-of-what-waypost-works-with.md | mdlink | epics/WP-17/epic.md |
| epics/WP-17/stories/story-doctor-and-next-surface-build-artifacts-the-cleanup-prompt.md | mdlink | adr/cleanup-to-a-machine-wide-limit-set-by-the-owner-idle-artifacts-oldest-first.md |
| epics/WP-17/stories/story-doctor-and-next-surface-build-artifacts-the-cleanup-prompt.md | mdlink | adr/disk-hygiene-by-discovery-a-toolchain-registry-a-machine-and-project-profile-and-cleanup-only-after-a-yes.md |
| epics/WP-17/stories/story-doctor-and-next-surface-build-artifacts-the-cleanup-prompt.md | mdlink | epics/WP-17/epic.md |
| epics/WP-17/stories/story-the-limits-loose-ends-picked-in-the-text-plan-the-terminal-gate-under-test-git-inside-the-deadline.md | mdlink | adr/cleanup-to-a-machine-wide-limit-set-by-the-owner-idle-artifacts-oldest-first.md |
| epics/WP-17/stories/story-the-limits-loose-ends-picked-in-the-text-plan-the-terminal-gate-under-test-git-inside-the-deadline.md | mdlink | epics/WP-17/epic.md |
| epics/WP-17/stories/story-the-machine-wide-limit-automatic-cleanup-at-the-end-of-a-heavy-run.md | mdlink | adr/cleanup-to-a-machine-wide-limit-set-by-the-owner-idle-artifacts-oldest-first.md |
| epics/WP-17/stories/story-the-machine-wide-limit-automatic-cleanup-at-the-end-of-a-heavy-run.md | mdlink | epics/WP-17/epic.md |
| epics/WP-17/stories/story-verified-on-linux-and-windows-virtual-machines.md | mdlink | adr/disk-hygiene-by-discovery-a-toolchain-registry-a-machine-and-project-profile-and-cleanup-only-after-a-yes.md |
| epics/WP-17/stories/story-verified-on-linux-and-windows-virtual-machines.md | mdlink | epics/WP-17/epic.md |
| epics/WP-17/stories/story-waypost-clean-a-classified-plan-removal-after-a-yes-the-setup-audit.md | mdlink | adr/cleanup-to-a-machine-wide-limit-set-by-the-owner-idle-artifacts-oldest-first.md |
| epics/WP-17/stories/story-waypost-clean-a-classified-plan-removal-after-a-yes-the-setup-audit.md | mdlink | adr/disk-hygiene-by-discovery-a-toolchain-registry-a-machine-and-project-profile-and-cleanup-only-after-a-yes.md |
| epics/WP-17/stories/story-waypost-clean-a-classified-plan-removal-after-a-yes-the-setup-audit.md | mdlink | epics/WP-17/epic.md |
| epics/WP-17/stories/story-waypost-size-the-read-only-scan-project-and-global.md | mdlink | adr/disk-hygiene-by-discovery-a-toolchain-registry-a-machine-and-project-profile-and-cleanup-only-after-a-yes.md |
| epics/WP-17/stories/story-waypost-size-the-read-only-scan-project-and-global.md | mdlink | epics/WP-17/epic.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-a-heavy-job-launched-outside-any-project-is-measured-against-the-disk-of-the-project-this-session-last-worked-in.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-a-heavy-job-started-while-waypost-team-peers-run-sees-them-and-does-not-start-beside-them.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-a-heavy-job-that-stalls-is-detected-killed-with-diagnostics-and-reported-to-the-agent.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-a-live-holder-started-through-a-differently-cased-path-still-reads-as-live-on-windows.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-agents-waypost-starts-itself-see-a-live-heavy-job-and-brief-and-status-name-it.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-capacity-verified-on-linux-and-windows-virtual-machines.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-cleanup-tests-prove-a-live-holder-on-windows-fixtures-record-the-comm-tasklist-reports-and-the-fake-clean-tool-is-a-real-executable.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-disk-admission-measures-the-projects-own-disk-and-reads-network-drives-so-no-launch-directory-bypasses-a-refusal.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-disk-admission-reads-every-filesystem-a-job-writes-to-not-only-the-working-directorys.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-the-heavy-work-rule-in-every-project-and-wayposts-own-heavy-work.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-the-heavy-work-slot-is-machine-wide-on-windows-not-one-per-packaged-app.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-waypost-capacity-team-brief-and-status-say-so-when-the-slot-table-cannot-be-read-instead-of-reading-it-as-free.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-waypost-capacity-the-machines-real-free-resources-measured-by-each-os.md |
| epics/WP-18/epic.md | epic-contains | epics/WP-18/stories/story-waypost-run-heavy-a-machine-wide-slot-for-heavy-work.md |
| epics/WP-18/epic.md | mdlink | adr/heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first.md |
| epics/WP-18/stories/story-a-heavy-job-launched-outside-any-project-is-measured-against-the-disk-of-the-project-this-session-last-worked-in.md | mdlink | epics/WP-18/epic.md |
| epics/WP-18/stories/story-a-heavy-job-started-while-waypost-team-peers-run-sees-them-and-does-not-start-beside-them.md | mdlink | epics/WP-18/epic.md |
| epics/WP-18/stories/story-a-heavy-job-that-stalls-is-detected-killed-with-diagnostics-and-reported-to-the-agent.md | mdlink | adr/a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told.md |
| epics/WP-18/stories/story-a-heavy-job-that-stalls-is-detected-killed-with-diagnostics-and-reported-to-the-agent.md | mdlink | epics/WP-18/epic.md |
| epics/WP-18/stories/story-a-live-holder-started-through-a-differently-cased-path-still-reads-as-live-on-windows.md | mdlink | epics/WP-18/epic.md |
| epics/WP-18/stories/story-agents-waypost-starts-itself-see-a-live-heavy-job-and-brief-and-status-name-it.md | mdlink | epics/WP-18/epic.md |
| epics/WP-18/stories/story-capacity-verified-on-linux-and-windows-virtual-machines.md | mdlink | adr/heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first.md |
| epics/WP-18/stories/story-capacity-verified-on-linux-and-windows-virtual-machines.md | mdlink | epics/WP-18/epic.md |
| epics/WP-18/stories/story-cleanup-tests-prove-a-live-holder-on-windows-fixtures-record-the-comm-tasklist-reports-and-the-fake-clean-tool-is-a-real-executable.md | mdlink | epics/WP-18/epic.md |
| epics/WP-18/stories/story-disk-admission-measures-the-projects-own-disk-and-reads-network-drives-so-no-launch-directory-bypasses-a-refusal.md | mdlink | epics/WP-18/epic.md |
| epics/WP-18/stories/story-disk-admission-reads-every-filesystem-a-job-writes-to-not-only-the-working-directorys.md | mdlink | epics/WP-18/epic.md |
| epics/WP-18/stories/story-the-heavy-work-rule-in-every-project-and-wayposts-own-heavy-work.md | mdlink | adr/heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first.md |
| epics/WP-18/stories/story-the-heavy-work-rule-in-every-project-and-wayposts-own-heavy-work.md | mdlink | epics/WP-18/epic.md |
| epics/WP-18/stories/story-the-heavy-work-slot-is-machine-wide-on-windows-not-one-per-packaged-app.md | mdlink | epics/WP-18/epic.md |
| epics/WP-18/stories/story-waypost-capacity-team-brief-and-status-say-so-when-the-slot-table-cannot-be-read-instead-of-reading-it-as-free.md | mdlink | epics/WP-18/epic.md |
| epics/WP-18/stories/story-waypost-capacity-the-machines-real-free-resources-measured-by-each-os.md | mdlink | adr/heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first.md |
| epics/WP-18/stories/story-waypost-capacity-the-machines-real-free-resources-measured-by-each-os.md | mdlink | epics/WP-18/epic.md |
| epics/WP-18/stories/story-waypost-run-heavy-a-machine-wide-slot-for-heavy-work.md | mdlink | adr/heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first.md |
| epics/WP-18/stories/story-waypost-run-heavy-a-machine-wide-slot-for-heavy-work.md | mdlink | epics/WP-18/epic.md |
| epics/WP-19/epic.md | epic-contains | epics/WP-19/stories/story-after-install-waypost-offers-itself-to-every-existing-project-whichever-harness-knows-it.md |
| epics/WP-19/epic.md | epic-contains | epics/WP-19/stories/story-agentsmd-is-not-evidence-that-codex-is-used-here.md |
| epics/WP-19/epic.md | epic-contains | epics/WP-19/stories/story-an-empty-team-authority-on-a-network-share-does-not-block-commits-from-another-machine.md |
| epics/WP-19/epic.md | epic-contains | epics/WP-19/stories/story-codex-keeps-one-session-and-direct-installers-see-the-running-harness.md |
| epics/WP-19/epic.md | epic-contains | epics/WP-19/stories/story-project-rules-reach-claude-sessions-on-a-vm-whose-checkout-is-on-a-network-share.md |
| epics/WP-19/epic.md | epic-contains | epics/WP-19/stories/story-ps-in-the-c-locale-so-the-process-table-exists-on-any-host.md |
| epics/WP-19/epic.md | epic-contains | epics/WP-19/stories/story-same-named-machines-keep-each-others-live-records.md |
| epics/WP-19/epic.md | epic-contains | epics/WP-19/stories/story-the-presence-and-capture-suites-pass-on-windows.md |
| epics/WP-19/stories/story-after-install-waypost-offers-itself-to-every-existing-project-whichever-harness-knows-it.md | mdlink | adr/existing-projects-are-offered-waypost-after-install-never-connected-without-the-owners-yes.md |
| epics/WP-19/stories/story-after-install-waypost-offers-itself-to-every-existing-project-whichever-harness-knows-it.md | mdlink | epics/WP-19/epic.md |
| epics/WP-19/stories/story-agentsmd-is-not-evidence-that-codex-is-used-here.md | mdlink | epics/WP-19/epic.md |
| epics/WP-19/stories/story-an-empty-team-authority-on-a-network-share-does-not-block-commits-from-another-machine.md | mdlink | epics/WP-19/epic.md |
| epics/WP-19/stories/story-codex-keeps-one-session-and-direct-installers-see-the-running-harness.md | mdlink | epics/WP-19/epic.md |
| epics/WP-19/stories/story-project-rules-reach-claude-sessions-on-a-vm-whose-checkout-is-on-a-network-share.md | mdlink | epics/WP-19/epic.md |
| epics/WP-19/stories/story-ps-in-the-c-locale-so-the-process-table-exists-on-any-host.md | mdlink | epics/WP-19/epic.md |
| epics/WP-19/stories/story-same-named-machines-keep-each-others-live-records.md | mdlink | epics/WP-19/epic.md |
| epics/WP-19/stories/story-the-presence-and-capture-suites-pass-on-windows.md | mdlink | epics/WP-19/epic.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-a-failed-team-start-with-no-process-left-closes-its-managed-operation-and-shows-its-own-code.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-a-native-team-peer-gets-a-session-id-of-its-own-instead-of-the-lead-id-its-environment-derives.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-a-spawn-that-finds-no-file-descriptors-left-fails-with-its-named-error-instead-of-ending-waypost.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-a-team-start-refused-beside-a-heavy-job-closes-its-managed-operation-and-shows-the-refusal.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-addressed-messages-and-verified-harness-delivery.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-assignments-supervision-and-stronger-model-handover.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-automatic-model-routing-by-task-complexity-and-expected-cost.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-independent-strongest-model-review-of-immutable-evidence.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-live-claude-and-opencode-coordination-on-one-task.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-local-authority-log-and-crash-safe-mutations.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-participant-identity-and-owner-approved-model-policy.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-quota-exhaustion-redistributes-leadership-and-independent-review-safely.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-reviewed-integration-and-team-aware-story-gates.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-stopping-a-peer-whose-spawn-failed-never-signals-the-process-group-of-waypost.md |
| epics/WP-20/epic.md | epic-contains | epics/WP-20/stories/story-team-cli-orientation-and-deterministic-diagnostics.md |
| epics/WP-20/epic.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| epics/WP-20/epic.md | wikilink | adr/owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md |
| epics/WP-20/epic.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| epics/WP-20/stories/story-a-failed-team-start-with-no-process-left-closes-its-managed-operation-and-shows-its-own-code.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-a-native-team-peer-gets-a-session-id-of-its-own-instead-of-the-lead-id-its-environment-derives.md | mdlink | adr/find-and-ask-waypost-who-a-peer-inbox-and-refusals-that-name-the-holder-and-the-next-step.md |
| epics/WP-20/stories/story-a-native-team-peer-gets-a-session-id-of-its-own-instead-of-the-lead-id-its-environment-derives.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-a-spawn-that-finds-no-file-descriptors-left-fails-with-its-named-error-instead-of-ending-waypost.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-a-team-start-refused-beside-a-heavy-job-closes-its-managed-operation-and-shows-the-refusal.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-addressed-messages-and-verified-harness-delivery.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-addressed-messages-and-verified-harness-delivery.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| epics/WP-20/stories/story-addressed-messages-and-verified-harness-delivery.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| epics/WP-20/stories/story-assignments-supervision-and-stronger-model-handover.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-assignments-supervision-and-stronger-model-handover.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| epics/WP-20/stories/story-assignments-supervision-and-stronger-model-handover.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| epics/WP-20/stories/story-automatic-model-routing-by-task-complexity-and-expected-cost.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-automatic-model-routing-by-task-complexity-and-expected-cost.md | wikilink | adr/automatic-model-strength-discovery-with-expiring-evidence-and-periodic-revalidation.md |
| epics/WP-20/stories/story-automatic-model-routing-by-task-complexity-and-expected-cost.md | wikilink | adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md |
| epics/WP-20/stories/story-automatic-model-routing-by-task-complexity-and-expected-cost.md | wikilink | adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md |
| epics/WP-20/stories/story-automatic-model-routing-by-task-complexity-and-expected-cost.md | wikilink | epics/WP-20/stories/story-participant-identity-and-owner-approved-model-policy.md |
| epics/WP-20/stories/story-independent-strongest-model-review-of-immutable-evidence.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-independent-strongest-model-review-of-immutable-evidence.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| epics/WP-20/stories/story-independent-strongest-model-review-of-immutable-evidence.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| epics/WP-20/stories/story-live-claude-and-opencode-coordination-on-one-task.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-live-claude-and-opencode-coordination-on-one-task.md | wikilink | adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md |
| epics/WP-20/stories/story-live-claude-and-opencode-coordination-on-one-task.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| epics/WP-20/stories/story-live-claude-and-opencode-coordination-on-one-task.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| epics/WP-20/stories/story-local-authority-log-and-crash-safe-mutations.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-local-authority-log-and-crash-safe-mutations.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| epics/WP-20/stories/story-local-authority-log-and-crash-safe-mutations.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| epics/WP-20/stories/story-participant-identity-and-owner-approved-model-policy.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-participant-identity-and-owner-approved-model-policy.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| epics/WP-20/stories/story-participant-identity-and-owner-approved-model-policy.md | wikilink | adr/owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md |
| epics/WP-20/stories/story-participant-identity-and-owner-approved-model-policy.md | wikilink | adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md |
| epics/WP-20/stories/story-participant-identity-and-owner-approved-model-policy.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| epics/WP-20/stories/story-reviewed-integration-and-team-aware-story-gates.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-reviewed-integration-and-team-aware-story-gates.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| epics/WP-20/stories/story-reviewed-integration-and-team-aware-story-gates.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| epics/WP-20/stories/story-stopping-a-peer-whose-spawn-failed-never-signals-the-process-group-of-waypost.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-team-cli-orientation-and-deterministic-diagnostics.md | mdlink | epics/WP-20/epic.md |
| epics/WP-20/stories/story-team-cli-orientation-and-deterministic-diagnostics.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| epics/WP-20/stories/story-team-cli-orientation-and-deterministic-diagnostics.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-avoid-duplicate-story-references-in-default-ready-output.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-avoid-duplicate-title-snippets-in-vault-search.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-avoid-rebuilding-sealed-range-text-for-every-byte-check.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-avoid-repeated-file-paths-in-doctor-findings.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-avoid-repeated-repair-commands-in-adjacent-next-actions.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-avoid-repeatedly-serializing-sealed-search-result-prefixes.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-avoid-repeating-exact-graph-node-paths-in-query-output.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-avoid-repeating-exact-paths-in-reconciliation-rows.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-avoid-repeating-exact-search-status-matches.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-avoid-repeating-search-result-filenames-as-titles.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-bare-link-resolution-import-failures-and-help-answer-without-needless-work.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-bound-each-cli-migration-stage-and-measure-the-final-layout.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-bounded-compressed-codex-rollout-accounting.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-budgeted-sealed-source-evaluation-route.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-build-node-lookup-buckets-without-rescanning-their-members.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-check-every-cli-module-before-the-first-split.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-check-safe-zstandard-member-handling-across-node-versions.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-close-cli-gaps-found-by-the-post-optimization-audit.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-compact-cleanup-status-in-default-brief.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-compact-empty-groups-in-the-default-doctor-report.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-compact-generated-routing-instructions.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-compact-group-severity-totals-in-the-default-doctor-report.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-compact-repeated-declarative-checks-in-the-default-doctor-report.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-compact-repeated-graph-endpoints-without-losing-directions.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-compact-summary-totals-in-the-default-doctor-report.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-compact-the-default-brief-derived-view-guidance.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-compact-the-empty-readiness-explanation.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-compact-unchanged-reconciliation-results-without-hiding-changes.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-complete-thin-cli-entry-as-final-migration-stage-f.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-condense-default-brief-orientation-without-hiding-safety-signals.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-deduplicate-standing-role-and-harness-instructions.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-deduplicate-standing-self-install-instructions.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-distinguish-evaluation-moderation-rejection-causes.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-epics-stay-small-enough-for-the-planner-to-read-whole.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-evaluation-accepts-bounded-moderation-metadata.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-exclude-non-code-text-from-the-bounded-cli-namespace-guard.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-execute-paired-token-economy-smoke-under-the-owner-allocation.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-extract-capacity-and-size-command-modules-as-migration-stage-c.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-extract-cleanup-application-and-clean-command-modules-as-migration-stage-e.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-extract-cleanup-planning-and-deletion-modules-as-migration-stage-d.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-extract-orientation-and-vault-command-modules-as-migration-stage-b.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-extract-shared-cli-core-as-migration-stage-a.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-find-filtered-log-matches-beyond-the-initial-history-window.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-find-the-first-search-line-without-splitting-the-entire-document.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-fixed-cohort-and-blind-acceptance-for-token-economy-comparison.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-freeze-and-guard-the-cli-namespace-before-modularization.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-group-adjacent-log-metadata-without-hiding-commit-identity.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-group-repeated-owners-in-adjacent-lease-list-rows.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-group-repeated-owners-in-adjacent-session-editing-rows.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-group-repeated-owners-in-default-brief-editing-rows.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-adr-guard-checks-without-changing-diagnostic-behavior.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-artifact-identity-behind-the-shared-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-artifact-integrity-checks-without-changing-diagnostics.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-artifact-slug-generation-and-legacy-numbering-behind-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-atomic-file-replacement-and-orphan-cleanup-behind-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-bounded-strength-evidence-transport.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-capacity-memory-measurement.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-capacity-probes-and-boot-identity.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-checkout-identity-and-path-normalization-behind-the-presence-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-claude-transcript-collection.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-cleanup-limit-and-consent-decisions.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-codex-report-text-formatting.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-coordination-storage-and-path-resolution-behind-the-presence-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-doctor-report-formatting-without-changing-diagnostics.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-generated-view-consistency-diagnostics.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-harness-detection-behind-the-agents-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-harness-installation-diagnostics-from-doctor-orchestration.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-harness-registry-state-behind-the-agents-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-heavy-work-admission-arithmetic.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-host-process-evidence-behind-the-presence-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-item-measurement-behind-the-sizes-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-legacy-session-file-helpers-behind-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-machine-state-and-cleanup-settings-behind-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-markdown-table-cell-escaping-behind-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-oldest-first-cleanup-selection.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-peer-liveness-and-pruning-behind-the-presence-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-portable-path-and-line-ending-diagnostics.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-pure-frontmatter-parsing-behind-the-shared-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-pure-link-parsing-and-resolution-behind-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-read-only-vault-file-discovery-behind-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-remaining-vault-diagnostics-behind-the-doctor-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-repository-and-runtime-diagnostics-behind-the-doctor-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-resource-roots-layouts-and-templates-behind-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-role-lifecycle-behind-the-agents-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-role-rendering-behind-the-agents-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-specification-link-coverage-and-acceptance-diagnostics.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-stable-session-identity-derivation-behind-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-story-and-epic-lifecycle-diagnostics.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-terminal-confirmation-prompts-behind-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-the-pure-vault-skeleton-renderer-behind-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-token-report-table-formatting.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-token-request-reduction-and-command-run-counting.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-toolchain-artifact-locators.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-vault-artifact-discovery-and-identity-diagnostics.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-vault-graph-node-indexing-behind-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-isolate-vault-policy-and-budgeted-fact-collection-behind-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-keep-brief-folder-descriptions-behind-full-mode.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-keep-cli-reference-out-of-standing-instructions.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-keep-search-matches-visible-within-the-existing-excerpt-budget.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-keep-standing-reference-details-on-demand.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-link-parsing-moves-to-its-own-leaf-so-the-resolver-has-room-to-change.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-make-session-identity-call-time-tests-portable-across-node-runtimes.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-map-cli-dependencies-and-shared-state-ownership-before-migration.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-offline-codex-token-accounting-with-explicit-coverage.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-parse-each-covering-spec-acceptance-once-per-doctor-check.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-pin-team-bound-story-refusal-before-cli-modularization.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-prepare-dependency-and-loader-guards-for-the-cli-split.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-preserve-reconciliation-failure-reports-and-child-status.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-recognize-all-graph-edge-kinds-in-bounded-queries.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-recognize-explicit-inherited-parent-headers-in-codex-accounting.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reduce-overflowing-log-pages-without-increasing-buffer-limits.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-remove-orphaned-legacy-hook-commentary-from-the-library-facade.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reproducible-token-accounting-and-repeated-read-evidence.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-restore-isolated-environments-for-extracted-module-tests.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-retain-only-requested-search-results-while-counting-every-match.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-acceptance-attribution-ambiguity-within-each-check.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-artifact-lookup-within-each-index-consistency-check.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-bounded-search-hits-across-sealed-source-pages.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-covered-story-lists-within-acceptance-checks.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-file-membership-within-each-doctor-link-check.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-file-membership-within-each-supersede-integrity-check.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-immutable-reply-metadata-for-duplicate-source-callbacks.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-legacy-anchor-matching-within-each-link-resolution.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-link-lookup-inputs-within-each-readiness-calculation.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-parsed-coverage-lists-in-spec-link-checks.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-repeated-design-link-resolution-within-each-story.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-repeated-story-resolutions-within-spec-link-checks.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-story-specification-lists-within-link-checks.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-the-file-lookup-set-across-graph-link-resolution.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-the-fixed-json-envelope-in-sealed-range-reads.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-reuse-the-fixed-json-envelope-in-sealed-search-pages.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-scope-unknown-prefix-diagnostics-to-the-requested-period.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-search-source-artifacts-that-share-derived-view-filenames.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-separate-explicit-doctor-repairs-from-diagnostic-orchestration.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-separate-project-matching-and-git-evidence-from-the-size-scanner.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-share-adjacent-graph-edge-labels-in-query-output.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-share-the-observed-token-label-across-codex-context-rows.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-skip-code-stripping-phases-without-their-current-delimiters.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-skip-impossible-numbered-artifact-regex-matches.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-skip-link-family-scans-without-their-prose-delimiters.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-skip-parsing-search-documents-that-cannot-match-the-query.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-state-repeated-adr-check-execution-guidance-once-per-doctor-group.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-stream-explicit-json-previews-for-derived-views.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-targeted-evidence-reads-and-reproducible-role-handoffs.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-teach-bounded-queries-in-full-vault-orientation.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-the-team-code-loads-only-for-story-write-and-the-cli-entry-is-an-mjs-the-code-index-sees.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-validate-sealed-source-collisions-before-filesystem-reads.md |
| epics/WP-21/epic.md | epic-contains | epics/WP-21/stories/story-wait-for-bounded-resource-admission-in-ci.md |
| epics/WP-21/epic.md | wikilink | epics/WP-21/stories/story-reproducible-token-accounting-and-repeated-read-evidence.md |
| epics/WP-21/epic.md | wikilink | research/token-measurement-pilot-and-cli-split-record-of-wp-21.md |
| epics/WP-21/stories/story-avoid-duplicate-story-references-in-default-ready-output.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-avoid-duplicate-title-snippets-in-vault-search.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-avoid-rebuilding-sealed-range-text-for-every-byte-check.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-avoid-repeated-file-paths-in-doctor-findings.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-avoid-repeated-repair-commands-in-adjacent-next-actions.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-avoid-repeatedly-serializing-sealed-search-result-prefixes.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-avoid-repeating-exact-graph-node-paths-in-query-output.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-avoid-repeating-exact-paths-in-reconciliation-rows.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-avoid-repeating-exact-search-status-matches.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-avoid-repeating-search-result-filenames-as-titles.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-bare-link-resolution-import-failures-and-help-answer-without-needless-work.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-bound-each-cli-migration-stage-and-measure-the-final-layout.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-bounded-compressed-codex-rollout-accounting.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-budgeted-sealed-source-evaluation-route.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-build-node-lookup-buckets-without-rescanning-their-members.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-check-every-cli-module-before-the-first-split.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-check-safe-zstandard-member-handling-across-node-versions.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-close-cli-gaps-found-by-the-post-optimization-audit.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-compact-cleanup-status-in-default-brief.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-compact-empty-groups-in-the-default-doctor-report.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-compact-generated-routing-instructions.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-compact-group-severity-totals-in-the-default-doctor-report.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-compact-repeated-declarative-checks-in-the-default-doctor-report.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-compact-repeated-graph-endpoints-without-losing-directions.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-compact-summary-totals-in-the-default-doctor-report.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-compact-the-default-brief-derived-view-guidance.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-compact-the-empty-readiness-explanation.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-compact-unchanged-reconciliation-results-without-hiding-changes.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-complete-thin-cli-entry-as-final-migration-stage-f.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-condense-default-brief-orientation-without-hiding-safety-signals.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-deduplicate-standing-role-and-harness-instructions.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-deduplicate-standing-self-install-instructions.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-distinguish-evaluation-moderation-rejection-causes.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-epics-stay-small-enough-for-the-planner-to-read-whole.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-evaluation-accepts-bounded-moderation-metadata.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-exclude-non-code-text-from-the-bounded-cli-namespace-guard.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-execute-paired-token-economy-smoke-under-the-owner-allocation.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-execute-paired-token-economy-smoke-under-the-owner-allocation.md | wikilink | adr/budgeted-read-only-role-evaluation-over-a-sealed-source-snapshot.md |
| epics/WP-21/stories/story-execute-paired-token-economy-smoke-under-the-owner-allocation.md | wikilink | ops/paired-token-economy-experiment-revision-2-over-a-sealed-read-only-source.md |
| epics/WP-21/stories/story-execute-paired-token-economy-smoke-under-the-owner-allocation.md | wikilink | ops/revision-3-compatibility-controls-under-the-unchanged-allowance.md |
| epics/WP-21/stories/story-extract-capacity-and-size-command-modules-as-migration-stage-c.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-extract-cleanup-application-and-clean-command-modules-as-migration-stage-e.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-extract-cleanup-planning-and-deletion-modules-as-migration-stage-d.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-extract-orientation-and-vault-command-modules-as-migration-stage-b.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-extract-shared-cli-core-as-migration-stage-a.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-find-filtered-log-matches-beyond-the-initial-history-window.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-find-the-first-search-line-without-splitting-the-entire-document.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-fixed-cohort-and-blind-acceptance-for-token-economy-comparison.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-freeze-and-guard-the-cli-namespace-before-modularization.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-group-adjacent-log-metadata-without-hiding-commit-identity.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-group-repeated-owners-in-adjacent-lease-list-rows.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-group-repeated-owners-in-adjacent-session-editing-rows.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-group-repeated-owners-in-default-brief-editing-rows.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-adr-guard-checks-without-changing-diagnostic-behavior.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-artifact-identity-behind-the-shared-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-artifact-integrity-checks-without-changing-diagnostics.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-artifact-slug-generation-and-legacy-numbering-behind-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-atomic-file-replacement-and-orphan-cleanup-behind-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-bounded-strength-evidence-transport.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-capacity-memory-measurement.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-capacity-probes-and-boot-identity.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-checkout-identity-and-path-normalization-behind-the-presence-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-claude-transcript-collection.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-cleanup-limit-and-consent-decisions.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-codex-report-text-formatting.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-coordination-storage-and-path-resolution-behind-the-presence-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-doctor-report-formatting-without-changing-diagnostics.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-generated-view-consistency-diagnostics.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-harness-detection-behind-the-agents-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-harness-installation-diagnostics-from-doctor-orchestration.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-harness-registry-state-behind-the-agents-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-heavy-work-admission-arithmetic.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-host-process-evidence-behind-the-presence-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-item-measurement-behind-the-sizes-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-legacy-session-file-helpers-behind-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-machine-state-and-cleanup-settings-behind-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-markdown-table-cell-escaping-behind-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-oldest-first-cleanup-selection.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-peer-liveness-and-pruning-behind-the-presence-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-portable-path-and-line-ending-diagnostics.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-pure-frontmatter-parsing-behind-the-shared-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-pure-link-parsing-and-resolution-behind-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-read-only-vault-file-discovery-behind-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-remaining-vault-diagnostics-behind-the-doctor-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-repository-and-runtime-diagnostics-behind-the-doctor-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-repository-and-runtime-diagnostics-behind-the-doctor-facade.md | wikilink | epics/WP-21/stories/story-separate-explicit-doctor-repairs-from-diagnostic-orchestration.md |
| epics/WP-21/stories/story-isolate-resource-roots-layouts-and-templates-behind-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-role-lifecycle-behind-the-agents-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-role-rendering-behind-the-agents-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-specification-link-coverage-and-acceptance-diagnostics.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-stable-session-identity-derivation-behind-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-story-and-epic-lifecycle-diagnostics.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-terminal-confirmation-prompts-behind-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-the-pure-vault-skeleton-renderer-behind-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-token-report-table-formatting.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-token-request-reduction-and-command-run-counting.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-toolchain-artifact-locators.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-vault-artifact-discovery-and-identity-diagnostics.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-vault-graph-node-indexing-behind-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-isolate-vault-policy-and-budgeted-fact-collection-behind-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-keep-brief-folder-descriptions-behind-full-mode.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-keep-cli-reference-out-of-standing-instructions.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-keep-search-matches-visible-within-the-existing-excerpt-budget.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-keep-standing-reference-details-on-demand.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-link-parsing-moves-to-its-own-leaf-so-the-resolver-has-room-to-change.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-make-session-identity-call-time-tests-portable-across-node-runtimes.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-map-cli-dependencies-and-shared-state-ownership-before-migration.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-offline-codex-token-accounting-with-explicit-coverage.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-parse-each-covering-spec-acceptance-once-per-doctor-check.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-pin-team-bound-story-refusal-before-cli-modularization.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-prepare-dependency-and-loader-guards-for-the-cli-split.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-preserve-reconciliation-failure-reports-and-child-status.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-recognize-all-graph-edge-kinds-in-bounded-queries.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-recognize-explicit-inherited-parent-headers-in-codex-accounting.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reduce-overflowing-log-pages-without-increasing-buffer-limits.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-remove-orphaned-legacy-hook-commentary-from-the-library-facade.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reproducible-token-accounting-and-repeated-read-evidence.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-restore-isolated-environments-for-extracted-module-tests.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-retain-only-requested-search-results-while-counting-every-match.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-acceptance-attribution-ambiguity-within-each-check.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-artifact-lookup-within-each-index-consistency-check.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-bounded-search-hits-across-sealed-source-pages.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-covered-story-lists-within-acceptance-checks.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-file-membership-within-each-doctor-link-check.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-file-membership-within-each-supersede-integrity-check.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-immutable-reply-metadata-for-duplicate-source-callbacks.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-legacy-anchor-matching-within-each-link-resolution.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-link-lookup-inputs-within-each-readiness-calculation.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-parsed-coverage-lists-in-spec-link-checks.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-repeated-design-link-resolution-within-each-story.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-repeated-story-resolutions-within-spec-link-checks.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-story-specification-lists-within-link-checks.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-the-file-lookup-set-across-graph-link-resolution.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-the-fixed-json-envelope-in-sealed-range-reads.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-reuse-the-fixed-json-envelope-in-sealed-search-pages.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-scope-unknown-prefix-diagnostics-to-the-requested-period.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-search-source-artifacts-that-share-derived-view-filenames.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-separate-explicit-doctor-repairs-from-diagnostic-orchestration.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-separate-project-matching-and-git-evidence-from-the-size-scanner.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-share-adjacent-graph-edge-labels-in-query-output.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-share-the-observed-token-label-across-codex-context-rows.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-skip-code-stripping-phases-without-their-current-delimiters.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-skip-impossible-numbered-artifact-regex-matches.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-skip-link-family-scans-without-their-prose-delimiters.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-skip-parsing-search-documents-that-cannot-match-the-query.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-state-repeated-adr-check-execution-guidance-once-per-doctor-group.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-stream-explicit-json-previews-for-derived-views.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-targeted-evidence-reads-and-reproducible-role-handoffs.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-teach-bounded-queries-in-full-vault-orientation.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-the-team-code-loads-only-for-story-write-and-the-cli-entry-is-an-mjs-the-code-index-sees.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-validate-sealed-source-collisions-before-filesystem-reads.md | mdlink | epics/WP-21/epic.md |
| epics/WP-21/stories/story-wait-for-bounded-resource-admission-in-ci.md | mdlink | epics/WP-21/epic.md |
| epics/WP-22/epic.md | epic-contains | epics/WP-22/stories/story-a-source-on-another-machine-reaches-each-vm-through-a-local-cache.md |
| epics/WP-22/epic.md | epic-contains | epics/WP-22/stories/story-doctor-memory-the-memory-directory-claude-code-loads-its-state-and-size.md |
| epics/WP-22/epic.md | epic-contains | epics/WP-22/stories/story-doctor-sees-a-lost-memory-index-and-reaches-parts-through-their-parent.md |
| epics/WP-22/epic.md | epic-contains | epics/WP-22/stories/story-each-machine-replies-in-its-own-users-language.md |
| epics/WP-22/epic.md | epic-contains | epics/WP-22/stories/story-global-rules-reach-every-installed-harness-and-doctor-refuses-a-machine-where-they-do-not.md |
| epics/WP-22/epic.md | epic-contains | epics/WP-22/stories/story-the-owners-global-files-on-every-machine-migrate-into-the-one-source.md |
| epics/WP-22/epic.md | mdlink | adr/owners-global-rules-one-harness-neutral-source-reaching-every-installed-harness-on-every-machine.md |
| epics/WP-22/stories/story-a-source-on-another-machine-reaches-each-vm-through-a-local-cache.md | mdlink | adr/owners-global-rules-one-harness-neutral-source-reaching-every-installed-harness-on-every-machine.md |
| epics/WP-22/stories/story-a-source-on-another-machine-reaches-each-vm-through-a-local-cache.md | mdlink | epics/WP-22/epic.md |
| epics/WP-22/stories/story-doctor-memory-the-memory-directory-claude-code-loads-its-state-and-size.md | mdlink | adr/project-memory-one-directory-for-every-harness-measured-on-request.md |
| epics/WP-22/stories/story-doctor-memory-the-memory-directory-claude-code-loads-its-state-and-size.md | mdlink | epics/WP-22/epic.md |
| epics/WP-22/stories/story-doctor-sees-a-lost-memory-index-and-reaches-parts-through-their-parent.md | mdlink | adr/project-memory-at-scale-pointers-grouped-in-one-index-volume-reduced-by-the-owner.md |
| epics/WP-22/stories/story-doctor-sees-a-lost-memory-index-and-reaches-parts-through-their-parent.md | mdlink | epics/WP-22/epic.md |
| epics/WP-22/stories/story-each-machine-replies-in-its-own-users-language.md | mdlink | adr/owners-global-rules-one-harness-neutral-source-reaching-every-installed-harness-on-every-machine.md |
| epics/WP-22/stories/story-each-machine-replies-in-its-own-users-language.md | mdlink | epics/WP-22/epic.md |
| epics/WP-22/stories/story-global-rules-reach-every-installed-harness-and-doctor-refuses-a-machine-where-they-do-not.md | mdlink | adr/owners-global-rules-one-harness-neutral-source-reaching-every-installed-harness-on-every-machine.md |
| epics/WP-22/stories/story-global-rules-reach-every-installed-harness-and-doctor-refuses-a-machine-where-they-do-not.md | mdlink | epics/WP-22/epic.md |
| epics/WP-22/stories/story-the-owners-global-files-on-every-machine-migrate-into-the-one-source.md | mdlink | adr/owners-global-rules-one-harness-neutral-source-reaching-every-installed-harness-on-every-machine.md |
| epics/WP-22/stories/story-the-owners-global-files-on-every-machine-migrate-into-the-one-source.md | mdlink | epics/WP-22/epic.md |
| epics/WP-23/epic.md | epic-contains | epics/WP-23/stories/story-a-vault-turns-briefs-self-install-off-for-every-clone.md |
| epics/WP-23/epic.md | epic-contains | epics/WP-23/stories/story-commit-carries-an-external-task-id-in-a-waypost-task-trailer.md |
| epics/WP-23/epic.md | epic-contains | epics/WP-23/stories/story-doctor-vault-path-checks-a-vault-on-a-fresh-clone-without-a-binding.md |
| epics/WP-23/epic.md | epic-contains | epics/WP-23/stories/story-readme-opens-a-path-for-working-alone-in-one-tool.md |
| epics/WP-23/stories/story-a-vault-turns-briefs-self-install-off-for-every-clone.md | mdlink | epics/WP-23/epic.md |
| epics/WP-23/stories/story-commit-carries-an-external-task-id-in-a-waypost-task-trailer.md | mdlink | epics/WP-23/epic.md |
| epics/WP-23/stories/story-doctor-vault-path-checks-a-vault-on-a-fresh-clone-without-a-binding.md | mdlink | epics/WP-23/epic.md |
| epics/WP-23/stories/story-readme-opens-a-path-for-working-alone-in-one-tool.md | mdlink | epics/WP-23/epic.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-capture-command-outcomes-with-selected-input-snapshots.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-compare-continuation-quality-and-native-tokens-with-and-without-a-packet.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-compare-real-coding-continuations-against-history-summary-and-packet.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-create-and-inspect-a-portable-task-packet-with-file-freshness-checks.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-deliver-portable-packets-through-existing-cross-harness-inboxes.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-group-unchanged-file-rows-in-cli-handoff-inspection.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-handoff-capture-store-lock-and-resume-close-their-crash-and-timeout-gaps.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-outline-packet-files-so-bounded-handoff-requests-target-sections.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-persist-handoff-state-compactly-so-the-worst-allowed-case-fits-the-state-cap.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-preflight-managed-handoffs-and-generate-private-route-configuration.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-preserve-lazy-capture-dependencies-under-the-cli-namespace-guard.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-recover-handoffs-after-forced-interruption-within-an-overall-deadline.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-serialize-each-handoff-round-payload-once-for-size-and-identity.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-serve-bounded-handoff-document-requests-through-the-existing-host.md |
| epics/WP-24/epic.md | epic-contains | epics/WP-24/stories/story-transfer-content-addressed-handoff-deltas-with-confirmed-receiver-baselines.md |
| epics/WP-24/epic.md | wikilink | epics/WP-24/stories/story-capture-command-outcomes-with-selected-input-snapshots.md |
| epics/WP-24/epic.md | wikilink | epics/WP-24/stories/story-compare-continuation-quality-and-native-tokens-with-and-without-a-packet.md |
| epics/WP-24/epic.md | wikilink | epics/WP-24/stories/story-compare-real-coding-continuations-against-history-summary-and-packet.md |
| epics/WP-24/epic.md | wikilink | epics/WP-24/stories/story-create-and-inspect-a-portable-task-packet-with-file-freshness-checks.md |
| epics/WP-24/epic.md | wikilink | epics/WP-24/stories/story-deliver-portable-packets-through-existing-cross-harness-inboxes.md |
| epics/WP-24/epic.md | wikilink | epics/WP-24/stories/story-preflight-managed-handoffs-and-generate-private-route-configuration.md |
| epics/WP-24/epic.md | wikilink | epics/WP-24/stories/story-recover-handoffs-after-forced-interruption-within-an-overall-deadline.md |
| epics/WP-24/epic.md | wikilink | epics/WP-24/stories/story-serve-bounded-handoff-document-requests-through-the-existing-host.md |
| epics/WP-24/epic.md | wikilink | epics/WP-24/stories/story-transfer-content-addressed-handoff-deltas-with-confirmed-receiver-baselines.md |
| epics/WP-24/stories/story-capture-command-outcomes-with-selected-input-snapshots.md | mdlink | epics/WP-24/epic.md |
| epics/WP-24/stories/story-compare-continuation-quality-and-native-tokens-with-and-without-a-packet.md | mdlink | epics/WP-24/epic.md |
| epics/WP-24/stories/story-create-and-inspect-a-portable-task-packet-with-file-freshness-checks.md | mdlink | epics/WP-24/epic.md |
| epics/WP-24/stories/story-deliver-portable-packets-through-existing-cross-harness-inboxes.md | mdlink | epics/WP-24/epic.md |
| epics/WP-24/stories/story-group-unchanged-file-rows-in-cli-handoff-inspection.md | mdlink | epics/WP-24/epic.md |
| epics/WP-24/stories/story-handoff-capture-store-lock-and-resume-close-their-crash-and-timeout-gaps.md | mdlink | epics/WP-24/epic.md |
| epics/WP-24/stories/story-outline-packet-files-so-bounded-handoff-requests-target-sections.md | mdlink | epics/WP-24/epic.md |
| epics/WP-24/stories/story-persist-handoff-state-compactly-so-the-worst-allowed-case-fits-the-state-cap.md | mdlink | epics/WP-24/epic.md |
| epics/WP-24/stories/story-preserve-lazy-capture-dependencies-under-the-cli-namespace-guard.md | mdlink | epics/WP-24/epic.md |
| epics/WP-24/stories/story-serialize-each-handoff-round-payload-once-for-size-and-identity.md | mdlink | epics/WP-24/epic.md |
| epics/WP-26/epic.md | epic-contains | epics/WP-26/stories/story-doctor-checks-zones-and-story-scopes-and-waypost-story-scope-add-writes-one.md |
| epics/WP-26/epic.md | epic-contains | epics/WP-26/stories/story-signatures-in-the-scope-audit-key-lines-shared-vectors-and-scope-audit-keys.md |
| epics/WP-26/epic.md | epic-contains | epics/WP-26/stories/story-the-audit-workflow-and-the-signing-recipes-as-code-with-a-test-per-invariant.md |
| epics/WP-26/epic.md | epic-contains | epics/WP-26/stories/story-the-live-runbook-of-the-scope-audit-on-github-macos-linux-and-windows.md |
| epics/WP-26/epic.md | epic-contains | epics/WP-26/stories/story-the-owners-review-what-a-signature-would-settle-printed-safely.md |
| epics/WP-26/epic.md | epic-contains | epics/WP-26/stories/story-the-owners-signing-recipes-with-a-test-per-invariant-s1-to-s12.md |
| epics/WP-26/epic.md | epic-contains | epics/WP-26/stories/story-the-scope-rule-in-its-audit-closure-checked-by-an-oracle-over-random-histories.md |
| epics/WP-26/epic.md | epic-contains | epics/WP-26/stories/story-the-scope-rule-its-closure-waypost-commit-and-scope-check.md |
| epics/WP-26/epic.md | mdlink | adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md |
| epics/WP-26/epic.md | mdlink | adr/scope-audit-recovery-break-glass-and-re-adoption-when-the-holds-record-breaks.md |
| epics/WP-26/epic.md | mdlink | ops/ask-github-on-a-throwaway-repository-whether-the-scope-audit-can-run-there.md |
| epics/WP-26/stories/story-doctor-checks-zones-and-story-scopes-and-waypost-story-scope-add-writes-one.md | mdlink | adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md |
| epics/WP-26/stories/story-doctor-checks-zones-and-story-scopes-and-waypost-story-scope-add-writes-one.md | mdlink | epics/WP-26/epic.md |
| epics/WP-26/stories/story-signatures-in-the-scope-audit-key-lines-shared-vectors-and-scope-audit-keys.md | mdlink | adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md |
| epics/WP-26/stories/story-signatures-in-the-scope-audit-key-lines-shared-vectors-and-scope-audit-keys.md | mdlink | epics/WP-26/epic.md |
| epics/WP-26/stories/story-the-audit-workflow-and-the-signing-recipes-as-code-with-a-test-per-invariant.md | mdlink | adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md |
| epics/WP-26/stories/story-the-audit-workflow-and-the-signing-recipes-as-code-with-a-test-per-invariant.md | mdlink | epics/WP-26/epic.md |
| epics/WP-26/stories/story-the-audit-workflow-and-the-signing-recipes-as-code-with-a-test-per-invariant.md | mdlink | ops/ask-github-on-a-throwaway-repository-whether-the-scope-audit-can-run-there.md |
| epics/WP-26/stories/story-the-live-runbook-of-the-scope-audit-on-github-macos-linux-and-windows.md | mdlink | adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md |
| epics/WP-26/stories/story-the-live-runbook-of-the-scope-audit-on-github-macos-linux-and-windows.md | mdlink | epics/WP-26/epic.md |
| epics/WP-26/stories/story-the-owners-review-what-a-signature-would-settle-printed-safely.md | mdlink | adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md |
| epics/WP-26/stories/story-the-owners-review-what-a-signature-would-settle-printed-safely.md | mdlink | epics/WP-26/epic.md |
| epics/WP-26/stories/story-the-owners-signing-recipes-with-a-test-per-invariant-s1-to-s12.md | mdlink | adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md |
| epics/WP-26/stories/story-the-owners-signing-recipes-with-a-test-per-invariant-s1-to-s12.md | mdlink | adr/scope-audit-recovery-break-glass-and-re-adoption-when-the-holds-record-breaks.md |
| epics/WP-26/stories/story-the-owners-signing-recipes-with-a-test-per-invariant-s1-to-s12.md | mdlink | epics/WP-26/epic.md |
| epics/WP-26/stories/story-the-owners-signing-recipes-with-a-test-per-invariant-s1-to-s12.md | mdlink | ops/ask-github-on-a-throwaway-repository-whether-the-scope-audit-can-run-there.md |
| epics/WP-26/stories/story-the-scope-rule-in-its-audit-closure-checked-by-an-oracle-over-random-histories.md | mdlink | adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md |
| epics/WP-26/stories/story-the-scope-rule-in-its-audit-closure-checked-by-an-oracle-over-random-histories.md | mdlink | epics/WP-26/epic.md |
| epics/WP-26/stories/story-the-scope-rule-its-closure-waypost-commit-and-scope-check.md | mdlink | adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md |
| epics/WP-26/stories/story-the-scope-rule-its-closure-waypost-commit-and-scope-check.md | mdlink | epics/WP-26/epic.md |
| ops/ask-github-on-a-throwaway-repository-whether-the-scope-audit-can-run-there.md | mdlink | adr/a-storys-scope-and-protected-zones-a-reminder-at-every-entry-a-refusal-at-commit.md |
| ops/measure-the-boot-identity-on-macos-kernboottime-uptime-and-a-sleep.md | mdlink | adr/heavy-work-sized-to-the-machine-waypost-capacity-a-machine-wide-slot-and-a-rule-to-check-first.md |
| ops/paired-token-economy-experiment-revision-2-over-a-sealed-read-only-source.md | wikilink | adr/budgeted-read-only-role-evaluation-over-a-sealed-source-snapshot.md |
| ops/paired-token-economy-experiment-revision-2-over-a-sealed-read-only-source.md | wikilink | adr/enforce-the-owners-token-budget-for-live-runs-across-teams.md |
| ops/paired-token-economy-experiment-revision-2-over-a-sealed-read-only-source.md | wikilink | adr/harness-tool-surfaces-bound-by-evidence-instead-of-an-empty-tool-list.md |
| ops/paired-token-economy-experiment-revision-2-over-a-sealed-read-only-source.md | wikilink | ops/paired-token-economy-experiment-with-blind-acceptance.md |
| ops/paired-token-economy-experiment-with-blind-acceptance.md | wikilink | adr/0003-agent-roles-across-harnesses.md |
| ops/paired-token-economy-experiment-with-blind-acceptance.md | wikilink | adr/0008-token-budget.md |
| ops/paired-token-economy-experiment-with-blind-acceptance.md | wikilink | adr/enforce-the-owners-token-budget-for-live-runs-across-teams.md |
| ops/paired-token-economy-experiment-with-blind-acceptance.md | wikilink | adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md |
| ops/proposed-revision-3-of-the-sealed-source-token-pilot.md | wikilink | ops/paired-token-economy-experiment-revision-2-over-a-sealed-read-only-source.md |
| ops/revision-3-compatibility-controls-under-the-unchanged-allowance.md | wikilink | ops/proposed-revision-3-of-the-sealed-source-token-pilot.md |
| research/administrative-only-waypost-usage-with-useful-work-excluded.md | wikilink | research/post-integration-token-accounting-checkpoint.md |
| research/offline-tokenization-of-compact-command-outputs.md | mdlink | adr/0008-token-budget.md |
| research/offline-tokenization-of-compact-command-outputs.md | mdlink | epics/WP-21/stories/story-avoid-duplicate-title-snippets-in-vault-search.md |
| research/offline-tokenization-of-compact-command-outputs.md | mdlink | epics/WP-21/stories/story-avoid-repeated-file-paths-in-doctor-findings.md |
| research/offline-tokenization-of-compact-command-outputs.md | mdlink | epics/WP-21/stories/story-compact-repeated-graph-endpoints-without-losing-directions.md |
| research/offline-tokenization-of-compact-command-outputs.md | mdlink | epics/WP-21/stories/story-condense-default-brief-orientation-without-hiding-safety-signals.md |
| research/offline-tokenization-of-compact-command-outputs.md | mdlink | epics/WP-21/stories/story-recognize-all-graph-edge-kinds-in-bounded-queries.md |
| research/offline-tokenization-of-compact-command-outputs.md | out-of-scope | ../../benchmarks/2026-10-23-command-output-tokenization/results.json |
| research/post-integration-token-accounting-checkpoint.md | wikilink | adr/budgeted-read-only-role-evaluation-over-a-sealed-source-snapshot.md |
| research/post-integration-token-accounting-checkpoint.md | wikilink | adr/the-cli-as-a-thin-entry-with-per-command-modules-each-readable-in-one-pass.md |
| research/post-integration-token-accounting-checkpoint.md | wikilink | epics/WP-21/epic.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | adr/budgeted-read-only-role-evaluation-over-a-sealed-source-snapshot.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/epic.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-bound-each-cli-migration-stage-and-measure-the-final-layout.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-bounded-compressed-codex-rollout-accounting.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-check-every-cli-module-before-the-first-split.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-complete-thin-cli-entry-as-final-migration-stage-f.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-evaluation-accepts-bounded-moderation-metadata.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-exclude-non-code-text-from-the-bounded-cli-namespace-guard.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-execute-paired-token-economy-smoke-under-the-owner-allocation.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-extract-capacity-and-size-command-modules-as-migration-stage-c.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-extract-cleanup-application-and-clean-command-modules-as-migration-stage-e.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-extract-cleanup-planning-and-deletion-modules-as-migration-stage-d.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-extract-orientation-and-vault-command-modules-as-migration-stage-b.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-extract-shared-cli-core-as-migration-stage-a.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-fixed-cohort-and-blind-acceptance-for-token-economy-comparison.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-freeze-and-guard-the-cli-namespace-before-modularization.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-keep-brief-folder-descriptions-behind-full-mode.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-keep-cli-reference-out-of-standing-instructions.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-map-cli-dependencies-and-shared-state-ownership-before-migration.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-offline-codex-token-accounting-with-explicit-coverage.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-pin-team-bound-story-refusal-before-cli-modularization.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-prepare-dependency-and-loader-guards-for-the-cli-split.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-recognize-explicit-inherited-parent-headers-in-codex-accounting.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-scope-unknown-prefix-diagnostics-to-the-requested-period.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | epics/WP-21/stories/story-targeted-evidence-reads-and-reproducible-role-handoffs.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | ops/paired-token-economy-experiment-with-blind-acceptance.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | ops/proposed-revision-3-of-the-sealed-source-token-pilot.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | ops/revision-3-compatibility-controls-under-the-unchanged-allowance.md |
| research/token-measurement-pilot-and-cli-split-record-of-wp-21.md | wikilink | research/post-integration-token-accounting-checkpoint.md |
| specs/cross-harness-team-coordination-protocol.md | mdlink | epics/WP-20/epic.md |
| specs/cross-harness-team-coordination-protocol.md | spec-covers | epics/WP-20/stories/story-addressed-messages-and-verified-harness-delivery.md |
| specs/cross-harness-team-coordination-protocol.md | spec-covers | epics/WP-20/stories/story-assignments-supervision-and-stronger-model-handover.md |
| specs/cross-harness-team-coordination-protocol.md | spec-covers | epics/WP-20/stories/story-automatic-model-routing-by-task-complexity-and-expected-cost.md |
| specs/cross-harness-team-coordination-protocol.md | spec-covers | epics/WP-20/stories/story-independent-strongest-model-review-of-immutable-evidence.md |
| specs/cross-harness-team-coordination-protocol.md | spec-covers | epics/WP-20/stories/story-live-claude-and-opencode-coordination-on-one-task.md |
| specs/cross-harness-team-coordination-protocol.md | spec-covers | epics/WP-20/stories/story-local-authority-log-and-crash-safe-mutations.md |
| specs/cross-harness-team-coordination-protocol.md | spec-covers | epics/WP-20/stories/story-participant-identity-and-owner-approved-model-policy.md |
| specs/cross-harness-team-coordination-protocol.md | spec-covers | epics/WP-20/stories/story-quota-exhaustion-redistributes-leadership-and-independent-review-safely.md |
| specs/cross-harness-team-coordination-protocol.md | spec-covers | epics/WP-20/stories/story-reviewed-integration-and-team-aware-story-gates.md |
| specs/cross-harness-team-coordination-protocol.md | spec-covers | epics/WP-20/stories/story-team-cli-orientation-and-deterministic-diagnostics.md |
| specs/cross-harness-team-coordination-protocol.md | spec-implements-adr | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| specs/cross-harness-team-coordination-protocol.md | wikilink | adr/0003-agent-roles-across-harnesses.md |
| specs/cross-harness-team-coordination-protocol.md | wikilink | adr/0005-harness-registry.md |
| specs/cross-harness-team-coordination-protocol.md | wikilink | adr/0006-commit-protocol.md |
| specs/cross-harness-team-coordination-protocol.md | wikilink | adr/0007-shared-vault-presence.md |
| specs/cross-harness-team-coordination-protocol.md | wikilink | adr/0010-coordination-follows-the-repository.md |
| specs/cross-harness-team-coordination-protocol.md | wikilink | adr/automatic-model-strength-discovery-with-expiring-evidence-and-periodic-revalidation.md |
| specs/cross-harness-team-coordination-protocol.md | wikilink | adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md |
| specs/cross-harness-team-coordination-protocol.md | wikilink | adr/model-aware-teams-across-harness-sessions-with-one-authority-and-independent-review.md |
| specs/cross-harness-team-coordination-protocol.md | wikilink | adr/owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md |
| specs/cross-harness-team-coordination-protocol.md | wikilink | adr/subscription-cli-token-accounting-with-separate-strict-billing-enforcement.md |
| specs/heavy-job-watchdog-contracts-stall-detection-kill-and-stall-record.md | mdlink | adr/a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told.md |
| specs/heavy-job-watchdog-contracts-stall-detection-kill-and-stall-record.md | spec-covers | epics/WP-18/stories/story-a-heavy-job-that-stalls-is-detected-killed-with-diagnostics-and-reported-to-the-agent.md |
| specs/heavy-job-watchdog-contracts-stall-detection-kill-and-stall-record.md | spec-implements-adr | adr/a-heavy-job-that-stops-using-cpu-is-killed-with-its-diagnostics-and-the-agent-is-told.md |
| specs/objective-native-configuration-calibration-for-protocol-roles.md | spec-covers | epics/WP-20/stories/story-automatic-model-routing-by-task-complexity-and-expected-cost.md |
| specs/objective-native-configuration-calibration-for-protocol-roles.md | spec-covers | epics/WP-20/stories/story-participant-identity-and-owner-approved-model-policy.md |
| specs/objective-native-configuration-calibration-for-protocol-roles.md | spec-implements-adr | adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md |
| specs/objective-native-configuration-calibration-for-protocol-roles.md | wikilink | adr/automatic-task-aware-model-routing-with-capability-floors-and-cost-budgets.md |
| specs/objective-native-configuration-calibration-for-protocol-roles.md | wikilink | adr/native-configuration-profiles-ranked-by-fresh-role-specific-calibration.md |
| specs/objective-native-configuration-calibration-for-protocol-roles.md | wikilink | adr/owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md |
| specs/objective-native-configuration-calibration-for-protocol-roles.md | wikilink | specs/cross-harness-team-coordination-protocol.md |
| specs/verified-handoff-continuation-with-measured-usage-bounded-retrieval-and-confirmed-deltas.md | spec-implements-adr | adr/bounded-handoff-retrieval-and-content-addressed-receiver-snapshots.md |
