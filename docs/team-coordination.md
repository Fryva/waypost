# Team coordination: implementation status

The `team` CLI is experimental WP-20 coordination on one local host. Addressed
inboxes and managed native endpoints use the same immutable authority. Native
receipts, protected handover, independent review and dedicated Git publication
have versioned transitions and host operations. Their availability depends on
observed adapter capabilities. A mailbox acknowledgement alone does not prove
that a model processed a message; CLI/backend receipts do not prove desktop delivery.

## Managed host operations

Enroll each participant with its own credential, then bind an owner-approved
descriptor in a private endpoint file. Use separate endpoint paths for different
participants. Descriptors never attach implicitly to personal conversations.

```sh
waypost team host TEAM --operation bootstrap --participant PARTICIPANT \
  --descriptor-file native.json --endpoint-file endpoint.json
waypost team host TEAM --operation inspect --participant PARTICIPANT \
  --endpoint-file endpoint.json --action EXACT_ACTION_TOKEN
waypost team host TEAM --operation relay --participant PARTICIPANT \
  --endpoint-file endpoint.json --credential participant.json \
  --limit 10 --max-polls 20 --poll-ms 1000
```

Codex descriptors use `managed: true`, `harness: "codex"`, an absolute `cwd`,
`mode: "read-only"` and optional exact `model_id`/`reasoning`. Claude uses the
same shape, with tools and MCP disabled. OpenCode can use `spawn_server: true`
to start a separate authenticated loopback server with deny-all permissions.
All secret descriptor and credential files must be private. The host closes only
its own processes. An existing desktop socket without a verified protocol is refused.

Relay keeps one native context throughout a bounded polling invocation. It consumes
each addressed question before inference, captures the unedited answer and actual
model metadata, then sends a correlated participant answer and acknowledgement.
Uncertain inference is retained and never silently retried. Budget-required teams
refuse unbudgeted relay calls.

Host operations `checkout`, `candidate`, `review`, `publish`, and
`recover-publication` assemble and publish from a dedicated owned worktree/ref.
Candidate reconciliation precedes immutable review. A candidate without collected
tests explicitly records `tests_status: not-executed`; missing acceptance evidence
must be rejected by the critic. Review requires a collector-verified fresh read-only
native context, exact actual model and the historical strongest review floor.
Publication requires current supervision/review and a persisted project fence;
recovery requires confirmation that the Git child stopped and exact Git facts.

Versioned handover records stopped old contexts, exact retained work, candidate
identity and worker adoption acknowledgements. A revoked previous member needs
collector stop evidence. Legacy story writes, claims and attributed commits are
serialized with task binding and refused while that artifact belongs to an active
team. Close the resolved team before using the legacy artifact lifecycle again.

Invocation reservations retain confirmed spend and uncertain liabilities across
the project pool and task budget. A grant binds the exact model, incarnation,
manifest, route, attempt and policy; the whole provider-quoted maximum is reserved.
Provider pricing/maximum-liability adapters remain necessary for strict dispatch.
An unknown subscription price or unverified maximum cannot authorize a free call.

## Assigning roles as the owner

The owner can set roles without a calibration run. Calibration stays an optional check.

1. Probe each participant's identity: `waypost team host TEAM --operation subscription-bootstrap --participant ID`
   (once per participant, with its own endpoint).
2. List what was observed: `waypost team roles TEAM` (`--json` for machines). It shows harness, model,
   tool surface and the latest identity observation (profile, native model, version, reasoning, expiry) of
   each participant, and the current policy. `--cohort ID` adds advisory calibration hints, nothing more.
   Each bound participant also gets a `binary` line from `--version` (no session, no tokens): `verified`
   (a Claude version with a verified preflight; a Codex version and pinned catalog the surface probed),
   `not pinned` (no version list, e.g. OpenCode) or `UNVERIFIED (<blocker>)` after a harness update. An
   unverified one needs a new probe before it can act; `--assign` refuses it (`native-binary-unverified`).
3. Assign: `waypost team roles TEAM --assign --coordinator a,b --reviewers c,d --executors e --reason "<why>" --yes`.
   Order in a list is priority. Without `--yes` and `--reason` the command refuses. The owner credential
   is required. `--expires-at ISO` is optional; the default is the earliest identity observation of the
   listed participants plus 7 days, the longest the policy allows.

The assignment grants no protected action. When it expires, `team refresh` reports `owner-assignment-expired`
and `policy_stale` is true; assign again after fresh identity probes.

The order is fixed: identity probe of every participant, then `team roles`, then
`team roles --assign … --yes --reason`. An agent runs the last step only after the owner's explicit answer
in chat. Every listed coordinator, alternate and executor needs an independent listed reviewer, or the
assignment is refused. A team keeps one mode for its life.

What the roles mean afterwards:

- Owner order replaces ranking. A stronger participant that joins later gets no role and no handover.
- A reviewer differs from the work's executor and from the leader as a participant, and its native
  configuration differs from the executor's; it may share the leader's. The top listed independent reviewer
  gates publication; a busy or out-of-quota one keeps the floor and review waits, a revoked, departed or
  rebound one drops out and the next listed reviewer becomes the top.
- If the coordinator loses its role (revoke, leave, rebinding, profile mismatch, expiry, or quota with no
  listed alternate), the team pauses and cannot resume, unfinished work is cancelled, and the owner closes
  the team (`close-v1`) once every call has settled. A new team needs a new assignment. A lost executor
  cancels its own unfinished work; a lost reviewer voids its unpublished approvals.
- On quota exhaustion the coordinator role passes only to a listed alternate that still has an independent
  reviewer, and does not return to the primary.
- Work is labelled `owner-assigned-unmeasured` and its review `owner-assigned-review`: nothing measures
  role strength. The leadership audit is done by the top listed reviewer independent of the leader (it may share the leader's
  configuration); a negative audit blocks new work and integration, as in calibrated teams.
- Calibration stays an optional check: run a cohort when the owner wants measured evidence, and use
  `--cohort ID` on `team roles` for advisory hints.

Design record: `docs/vault/adr/owner-assigned-team-roles-by-default-with-calibration-as-an-optional-check.md`.

### Planning works with the leader (owner-assigned teams)

Instead of writing each manifest, the owner can ask the confirmed leader to propose a set of works for a goal.
The leader proposes; only the owner installs, whole or not at all. Calibrated teams refuse it
(`native-work-plan-owner-assigned-only`).

1. Add a `plan` ceiling to the work policy (`native-work-enable`): `"ceilings":{"execution":...,"review":...,"plan":{"max_calls":2,"max_estimate_tokens":"16000"}}`.
   The plan call shares the unit token cap with execution and review.
2. Open a request: `waypost team plan TEAM --request --plan-id ID --goal "..." --base SHA --scope a.js,b.js --max-works 3 [--forbidden "x,y"]`.
   The scope is the only thing the leader will see: those files from the base commit (plain files, 32 KiB each, 48 KiB in all),
   no file tree, no tools. Commas separate list items.
3. Ask the leader on its own Host: `waypost team host TEAM --operation native-work-plan --participant LEADER --plan-id ID`
   (`--operation native-work-plan-recover --invocation ID` after an interruption). Nothing is installed by this call.
4. Read it: `waypost team plan TEAM` prints each plan with its state (`requested`, `proposed`, `rejected`, `refused`, `installed`),
   the exact works, the digest and the checks. `rejected` lists the named reasons (`native-work-plan-too-many-works`,
   `-path-outside-scope`, `-path-overlap`, `-path-overlap-unfinished`, `-ceiling-exhausted`); a malformed answer is not
   captured and the request stays `requested`. `voided` means the leader or epoch changed since the answer.
5. Install the exact proposal: `waypost team plan TEAM --install --plan-id ID --digest D --yes --reason "<why>"`. Every work
   (`ID-1`, `ID-2`, ...) is installed with your base and forbidden actions and the first fit executor in your order, or none is.
   An agent runs this only after the owner's explicit answer in chat. Each work then runs, is reviewed and published as usual.

Critic of the plan (optional, your choice at the request): add `--critic` to step 2. The critic is the top independent participant of
your reviewer list, never the leader or a participant of the leader's native configuration; if there is none, or the plan ceiling
allows fewer than 2 calls (leader and critic count together), the request is refused. After step 3, ask the critic on its own Host:
`waypost team host TEAM --operation native-work-plan-review --participant CRITIC --plan-id ID` (`--operation native-work-plan-review-recover
--invocation ID` after an interruption). It reads the proposal and the same files and judges whether the works cover your whole goal,
match it and the files, and are sensibly split; it does not judge code. `team plan` then shows `review-approved` or `review-rejected`
with `review.verdict` and `review.findings`. With a critic, step 5 works only on `review-approved` for this proposal
(`native-work-plan-critic-approval-required` before the verdict); `changes-requested` or `reject` is final for this proposal
(`native-work-plan-critic-rejected`): ask a new plan, with the findings in the goal if you like, or write the manifests yourself. The
decision to install stays yours.

Dependencies (the leader may give a work `depends_on`, 1 to 3 other works of the same plan, as a chain): the plan is approved
whole, so only the works without dependencies are installed by step 5. A dependent work waits in the plan (`pending`), and
the authority installs it itself when all its dependencies are integrated, with the base at the commit of the last of them, so
it sees their result and may change the same files. `team plan` shows what is left: `pending` (waiting),
`pending_refusals` (a passing obstacle such as an overlapping new work or no free executor, retried on the next event),
`abandoned` (a final refusal such as a changed leader, or a cancelled dependency; ask a new plan). Cancel the dependency to
drop a dependent work. The review-size check at step 5 for a dependent work is only an approximation; the exact one is made
when it is executed.

No revision of a plan (ask a new one), and nobody checks that the works cover the whole goal.

## Periodic model-strength checks

For an enrolled team, run:

```sh
waypost team refresh <team-id>
waypost team watch <team-id> --interval 300
waypost team status <team-id>
```

These commands use the local owner credential created during team creation.
`watch` remains in the foreground until interrupted. It runs a pass every `--interval`
seconds (default 300), but at most 30-60 seconds apart for protocol 1 (renewal of
provider permission), and each pass checks
the enrolled and historically required review-model cohort. Public source requests
are cached for 24 hours; publication evidence expires after seven days. Source
limits are in `models/strength-sources.json`. Cached reads do not advance retrieval
or expiry. Watch is not installed as a background daemon: without it, evidence
still expires and protected actions cannot use it.

Freshness-only refresh preserves priority revision and current work. Changed ranks
invalidate the policy and require acknowledged handover. Source outage records a
failed check without extending expiry. Authority contention retries; cohort changes
during fetch discard the old result. Bounded source cache and row proofs persist
in the immutable authority history for restart and audit.

The first evaluator is the official Arena agent dataset, with confidence-interval
partial-order levels. Its overall results are a proxy for coordination and code
review. Unknown models, unconfirmed reasoning and ambiguous identifiers remain
unclassified; free access never implies a lower rank. Runtime inspection is a separate adapter capability. Bound managed endpoints are
checked on refresh/watch when observations are at least fifteen minutes old;
strict-budget checks require provider-backed control grants. Unbound conversations
remain unverified. Unknown reasoning is unresolved and cannot gain protected rank.
Enrollment of existing personal conversations is unsupported.

## Current commands

`create` binds one vault artifact to one team (`--confirm-local` for first local
authority initialization); `join` enrolls a unique participant with a separate
credential; `leader-ack` acknowledges the strongest eligible candidate. `send`,
`poll` and `ack` provide addressed cooperative messages. `assign`, `work-ack`,
`submit`, `supervise` and `cancel` provide initial assignment transitions with
explicit model evidence. Versioned handover, immutable review and integration
retain exact generation/model/policy bindings. `close-v1` requires integrated or
cancelled work, resolved liabilities and captured or stopped native operations.
An owner may discard a stale deferred command with a recorded reason.

Use `--request-file <json>` for command payloads. Retrying an accepted request
requires the identical request key and original payload, including epoch/time.
Join credentials retain the original enrollment envelope for retry. Credentials
are private machine-local files; do not commit them. Only explicit owner recovery
may release an interrupted authority mutex, after confirming the command stopped.

## Task-aware economical routing foundation

`waypost team route <team-id> --request-file <manifest.json>` validates an immutable
manifest and previews conservative classification. Explicit bounded/reversible
work without risk flags may be routine; missing/unknown risk stays complex.
`models/routing.schema.json` describes the manifest, including exact task-class
qualification floor, concrete scope, criteria digest, tools and whole-cycle budget.

The pure `model-routing.mjs` proposal algorithm chooses the lowest bounded total
cost among qualified routine executors; complex proposals retain the strongest
model cohort even when its price/budget is unavailable. Integer currency units
round upward and include permitted attempts plus reserved coordinator/review cost.
Synthetic collector fixtures test this algorithm; they do not demonstrate billing
or runtime qualification.

The CLI preview has no installed provider billing capabilities,
so it returns concrete blockers and a proposal-only result. It accepts no external
qualification/price file or `trusted: true` admission. `team routing-enable <id>`
requires the owner credential and no unfinished legacy work. It prevents legacy
assignments from bypassing routing. `routing-enable-v2`, collector-sealed grants
and `assign-routed-v2` bind qualifications and reservations. These explicit new
transitions preserve replay of prior non-routing events.

The host API exposes bounded executor dispatch and typed runtime/review/delivery
control grants. Trusted provider adapters must prove the exact endpoint/account/SKU
route and applicable ceiling before dispatch, then reconcile exact invoices.
Worker and control calls consume reservations before inference. Confirmed cost
and uncertain liabilities remain charged; workers protect the unspent control
reserve. Unsupported subscription liability is refused. Native billing adapters
and measured live savings remain unverified. Strongest coordinator/final critics
remain separate from executor cost selection.

## Desktop and cooperative MCP inboxes

Enroll a dedicated participant with `team join ... --surface desktop-code`,
`desktop-chat`, `desktop`, `web` or `cli`. This is descriptive, owner-supplied
metadata. Historical participants report `unknown`. No surface value grants
native delivery, wake or runtime-model capabilities.

The optional zero-dependency stdio MCP server exposes only `waypost_inbox`,
`waypost_send` and `waypost_ack`. Start it with absolute paths:

```sh
waypost team-mcp \
  --project /absolute/project --team TEAM_ID \
  --credential /absolute/private/participant.json
```

The host launches this command as an MCP stdio server. Project, team and
credential are fixed at startup; tool arguments cannot substitute them or set
actor, model, surface or owner authority. The bridge calls `bin/waypost` with
structured argv and no shell. Polling does not acknowledge messages. Send/ack
require a request key, epoch and original ISO timestamp (use `server_time` from
the inbox response); an identical retry retains the same envelope. An uncertain
timeout must be reconciled rather than retried with a fresh key. Peer message
payloads are untrusted data, not system instructions.

Generate a reviewable project configuration without installing it:

```sh
waypost team-mcp-config --harness claude \
  --project /absolute/project --team TEAM_ID \
  --credential /absolute/private/participant.json --name own-team-inbox
```

Use `codex` or `opencode` for their registry formats. The JSON result names the
project target and includes a ready JSON/TOML `snippet` plus structured execution
arguments. The command reads neither credentials nor existing settings and works
without a vault or an existing team. Merge the snippet into settings after checking
the name and participant; preserve other servers. Do not commit a machine-specific
credential path into shared settings. Trust, tool approvals and startup discovery
remain the harness's responsibility. The default preview writes no settings and no native
capability becomes verified. A unique name helps avoid collisions but does not
prove that other chats cannot access the credential.

Add `--write` to create an absent project configuration using the same arguments.
The dispatcher prepares a private file, flushes it and publishes it with an
exclusive hard link. Existing files, directories and symlinks are refused, even
if their content matches the snippet; use the preview for a manual merge instead.
Only project settings are eligible: Git/Waypost metadata and another harness's
`.claude` directory are rejected. Parent directories are checked for symlinks;
these checks assume a trusted local filesystem and do not prevent hostile
concurrent ancestor replacement. Hard-link support is required; POSIX `0600`
does not establish Windows ACL protection. No credentials, approval policy or
native capabilities are changed. A successful result sets `written: true` and
`preview_only: false`; `cleanup_pending` reports a leftover private temporary
file separately from installation success. A crash before publication can leave
a private temporary file; directory durability after power loss is not certified.

This proves only actions by a participant credential holder. A global MCP config
can expose one credential to multiple chats: those chats share an inbox and are
not independently identified. Use dedicated test participants and do not treat
MCP handshake or tool calls as receipts from a particular native conversation.
Stopping the bridge does not leave the team, release claims or remove leases.
It grants no assignment, leader, execution-model attestation or review tools.
Initialization and tool discovery do not authenticate membership: call
`waypost_inbox` to verify current participant access. The authority rechecks the
credential and incarnation for every subsequent action, including after revocation.
Startup accepts exactly one project, team and credential argument; duplicate or
unknown flags fail before protocol output. Invalid UTF-8 frames are parse errors,
not silently repaired messages.

Claude Desktop Code reads project `.mcp.json` alongside CLI configuration.
Current [official desktop documentation](https://code.claude.com/docs/en/desktop)
also says local Code sessions receive servers from Chat's
`claude_desktop_config.json`; that definition wins a same-name conflict. The
standalone CLI does not read that Chat file. A shared server may therefore expose
one participant credential to several conversations and surfaces. Configuration
discovery is not native identity or delivery verification. MCP framing
follows the [stdio transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
and [tools protocol](https://modelcontextprotocol.io/specification/2025-11-25/server/tools).
No global desktop config has been modified automatically.

Live macOS observation (2026-10-01): a dedicated Claude Desktop Code conversation
returned a test token, then recalled it on a second turn without the token in
that prompt. No visible tool calls occurred. The weekly all-model badge showed
100% during both successful replies; that badge is not provider exhaustion
evidence. This verifies interactive desktop continuity only, not Waypost MCP
exchange, native execution reasoning, independent review or unattended wake.

Confirmed on macOS: fixture MCP clients exchange addressed questions/answers
through the real CLI, retain idempotent retries and reject foreign/stale acks.
Native CLI-only probes separately completed two turns in newly created Claude,
Codex and OpenCode contexts. Claude reported `claude-opus-5-5`; Codex reported
`gpt-6.1-sol`, OpenAI, low reasoning; OpenCode CLI frames did not report an exact
model. These probes are not desktop delivery evidence. Claude Desktop's Code UI
was observed, but no message was sent to an existing user conversation.

Live macOS observation (2026-10-02, Claude Desktop 2.19675.0): a new local Code
conversation in an empty synthetic project discovered its project `.mcp.json`
server. With one-call approvals in Manual mode, it read an addressed question,
acknowledged it, refreshed the inbox and sent an answer with the original
`reply_to`. The random token was absent from the user prompt. The peer's real CLI
poll confirmed the returned token and sender at authority revision 6, epoch 0.
This verifies a cooperative desktop MCP round trip in that observed conversation.
Its 65.5k context and displayed model/effort are not fresh-context or execution-model
attestations. The fixture used unknown models and granted no protected roles.

Pending: independently bound native session addresses, unattended wake,
actual-model inspection and the full cross-harness execution/review/integration
loop. OpenCode on this laptop is CLI-only, as confirmed by the owner.

## Provider quota and role redistribution

New CLI teams opt into versioned automatic quota redistribution. Existing teams
can enable it with the owner-authorized `quota-policy-enable-v1` transition once outstanding legacy work has been reconciled. The transition refuses unfinished work rather than stranding existing review approvals.
The host `observeQuota` callback admits provider observations, and automatically
drives `driveQuotaHandover` when a strongest available successor exists. Neither
operation invokes the exhausted coordinator to obtain permission to stop.

Only an explicit provider account/model or pool exhaustion proof can exclude a
model. Task budgets, local allocations, reservations, generic 429, timeouts and
UI usage percentages do not establish this fact. Historical strength and stable
review admissions remain intact; status exposes historical/effective floors and
quota revision. Review/grant/publication bindings reject stale quota revisions.
Reset time and expiry do not restore quota; a fresh positive proof is required.

Codex has a default nonbillable collector: a dedicated owned app-server reads
account and rate-limit metadata twice, checks authorization continuity, and
closes without creating a thread. Account identifiers are hashed; emails are not
persisted. Exact model scope is required for model-level permission. Backend
workspace exhaustion can establish account scope only when all reported credit
alternatives are explicitly depleted. Unknown model aliases, credits or account
metadata produce named blockers, never inferred exhaustion. Availability is a
fresh permission to attempt, not an invoice or a guaranteed call allocation.
Other providers still require injected trusted observers.

With automatic redistribution enabled, watch waits at most 30s between inspection
passes; slow probes can outlive permission TTL and checkpoint renewal then blocks
stale dispatch.
cached strength discovery retains its source freshness rules. Before inference,
hosts renew existing positive permission within 15s of expiry. Failed renewal
blocks dispatch. Expired negatives stay exhausted until a fresh positive proof.
Register each participant explicitly with its own credential:
`waypost team host <team> --operation register-participant-host --participant <id> --credential <file> --collector-credential <file> --endpoint-file <file>`.
The owner-bound private manifest fixes the participant's credentials and runtime
directory. The resolver never searches for credentials or imports personal chats.

Standard managed read-only CLI hosts now supervise whole operations. A private
authenticated loopback stop capability waits for native closure and the outer
callback, including invoice and patch handling. Durable epoch barriers fence new
work before enumeration. Consumed ids require ledger coverage even after invoice
settlement. Missing records, vanished parents, legacy unsupervised running work,
external servers, workspace-write backends and custom executables block automatic
stop. Candidate handover checks use authority-bound read-only control in the target
epoch; they do not reopen old work admission. A negative quota record observed
within an operation defers redistribution until that operation drains.
If fencing arrives before callback entry, the still-live launcher records an
unstarted closure with no consumptions or native processes. An abandoned intent
cannot receive that proof from recovery, age or a missing PID; it stays blocked.
A start refused before its spawn (a live heavy job, a slot table that could not
be read, a peer that could not register) closes its operation too: the refusal
carries the proof that nothing was started, or, when Codex restarts, that its
previous process stopped. So does
a tool surface whose model is not in `models_cache.json`, and a start that failed
after its spawn (Codex rejected `thread/start`, the OpenCode server failed its
health check) once the stop of its process is confirmed. The caller sees the
failure's own code. Without a confirmed stop the operation stays open; on Windows
a failure after the spawn always does.

A spawn that finds no file descriptors left (`EMFILE`, `ENFILE`) creates no
process and closes its operation with the same proof.

POSIX closure verifies held roots and their original process groups. Escaped
descendants are outside that proof; the default contract is limited to the standard
read-only adapters with isolated tools. Windows process-tree closure remains
unverified and blocked. Uncertain dispatches and unresolved invoices remain held
during redistribution. CLI `redistribute` reports the exact missing capability.
Desktop quota badges alone are not provider evidence.

On macOS, 2026-10-01, an independent owned Codex CLI
probe exercised whole-operation closure with actual `gpt-6.1-sol / low`, verified
context isolation and a durable stopped receipt after the callback/process ended.

## Subscription token accounting increment

The owner may explicitly select the versioned `subscription-tokens` mode with
`waypost team subscription-accounting-enable-v1 <team-id> --request-file <policy.json>`.
The request contains `{"policy":{"bootstrap":true},"revision":1}`; this is an owner
operation, not a participant assertion. Existing strict monetary admission remains
a separate mode. Unfinished invocations, active work and unreconciled reviews
prevent migration. Token estimates do not enforce a provider monetary cap.

The authority records allocations per authenticated account/origin/SKU/native
counter schema, shared across teams within that authority. Bootstrap reservations
allow only bounded identity or synthetic calibration attempts, never worker,
coordinator or reviewer privileges. Collector-bound terminal receipts preserve
actual overshoot, stale-epoch usage and uncertain outcomes. Missing usage retains
the reservation; duplicate native counter spans cannot be charged twice.

Historical subscription v1 provides the journal and migration gates. Its default native
execution-context collector is still unavailable: `team status` reports
`native_dispatch: "blocked"`, and host inference refuses before launch with
`host-subscription-execution-context-collector-unavailable`. User-supplied JSON
cannot establish execution account/mode or complete token telemetry. Native
collectors, calibrated routing and the executable team driver remain pending.
See the proposed ADR **Subscription CLI token accounting with separate strict
billing enforcement** and the coordination protocol specification.

Codex transport additionally returns `usage_span` with the exact owned native
thread and correlated turn, native counter schema, baseline/terminal boundaries
and the difference of `totalTokens`. Cached and reasoning subsets are not added
again. `coverage: complete` describes a continuous observed native counter span;
it is not a provider invoice or an assertion that every billing charge is exposed.
Missing, conflicting, decreasing or foreign-turn counters remain partial/absent
and break baseline continuity. This path has fixture coverage and independent
review; the inherited-native v2 host below connects this telemetry to subscription admission.

The preferred owner-selected mode is subscription v2, enabled by
`team subscription-accounting-enable-v2` with
`{"policy":{"bootstrap":true,"billing_policy":"inherited-native"},"revision":1}`.
It inherits existing native billing policy and reports unavailable fields as
unknown. It does not enable credits, alter provider settings or add API fallback.
Historical subscription v1 keeps its stricter account-route checks for replay.

A v2 owned Codex, Claude or OpenCode host provides `--operation subscription-bootstrap --nonce <unique-id>`
with explicit `--estimate-tokens` and `--max-tokens` local advisory bounds. This
performs one fixed read-only synthetic identity-token probe, consuming its ledger
attempt before inference. It neither calibrates model strength nor promotes any
role. Reusing an invocation ID refuses without another native call. Native token
usage shares a team/schema allocation across its own contexts, never an invented
provider-global account pool. Billing changes preserve usage and quarantine the
context. Economical worker dispatch and strongest final review remain pending.

An owned Codex CLI synthetic probe on 2026-10-03 returned the requested token,
reported `gpt-6.1-sol / low`, and settled an observed cumulative span of 18,516
tokens. Reusing its nonce refused before another native call; no model or role
was promoted. Owned-runtime closure confirmed child stop and callback drain.
An account initialization notification made the first metadata read inconsistent,
so that receipt honestly quarantined the context while retaining usage. The host
now permits one nonbillable recapture before admission; continuing instability
still remains explicit. This is bootstrap evidence, not model calibration,
provider billing verification or a complete reviewed cross-harness task.
After that correction, a second owned synthetic probe settled 19,207 native
tokens with consistent metadata and no quarantine; nonce replay again refused,
the context was retired, and no model or role was promoted.

The OpenCode CLI collector uses a separate owned server and local
`opencode-native-normalized-step-total-v1` unit. Its native normalized buckets
are disjoint: input + output + reasoning + cache.read + cache.write. The final
assistant's `info.tokens` is only the last step; it cannot stand for the whole
request. The collector must correlate its caller message ID, terminal assistant
parent, message/part IDs and bounded own history, and verify deny permissions
before and after inference. Coverage describes observed completed step buckets,
not provider attempts or billing. Missing/zero/conflicting counters retain the
hold; a gap permanently breaks continuity in that context. Route provider IDs
remain routing observations, not model authorship or strongest-role proof.
The counter semantics are checked against OpenCode 1.18.33; other versions must
remain unverified until checked rather than inheriting that evidence by shape.
On 2026-10-03 an owned OpenCode 1.18.33 host using the already connected
`opencode-go / longcat-2.5-preview-free` route returned the fixed synthetic token
and settled 5,469 observed normalized step tokens. Nonce replay refused before
another native call; the context was retired, remained unresolved and granted no
protected roles. Read-only deny rules passed before and after the call. Provider
route and effective reasoning remain distinct; reasoning is unknown.

Earlier successful output retained an uncertain hold because native POST and
stored history JSON had different object key order. Structural comparison now
checks exact values and array order while allowing object key reordering; altered
counters, parent IDs, text or part order still fail. That earlier receipt is not
retroactively declared complete. An earlier default `opencode / big-pickle` call
returned APIError 403 with no completed step; it remains failed with unknown
usage, not zero usage or a verified quota-exhaustion event.
Primary sources: [native normalization](https://github.com/anomalyco/opencode/blob/v1.18.33/packages/opencode/src/session/session.ts),
[step accounting](https://github.com/anomalyco/opencode/blob/v1.18.33/packages/opencode/src/session/processor.ts),
and [prompt correlation](https://github.com/anomalyco/opencode/blob/v1.18.33/packages/opencode/src/session/prompt.ts).

### Claude terminal token telemetry

The Claude transport reports `claude-native-first-turn-total-v1` separately
from subscription admission. Complete telemetry requires the first owned fresh
turn, exact native session and terminal UUID, one turn, an observed empty native
tool set and no nested/tool activity. The four mandatory terminal buckets are
input, output, cache creation input and cache read input. Their sum uses integer
arithmetic; reasoning output is already included and is not added again.
The corresponding buckets in the bounded flat `modelUsage` map must match.
Native model web-search and terminal server-tool counters, when present, must
explicitly report zero activity; malformed buckets cannot hide tool activity.
Missing, malformed, conflicting, foreign, late or repeated-turn evidence cannot
be repaired by a later frame or interpreted as zero usage.

A terminal failure retains its bounded original receipt when counters are
available. Complete describes observed terminal token buckets, not an invoice,
provider-global quota or every hidden provider attempt. Native dollar estimates and the documented `costBasis` pricing-table marker
are ignored. Optional native `thinkingTokens` must be a nonnegative safe integer
within output tokens and is never added to the total. The distinction between per-turn main-loop `usage` and accumulated
whole-call `modelUsage` makes the fresh single-turn boundary essential.
See [Claude SDK usage tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking).

Until 2026-10-04 Claude subscription Host admission was unsupported because no
nonbillable pre-inference isolation inspection was verified; the same-peer
preflight below admits it (identity probe first, calibration trials and
protocol control actions since a later change). Transport telemetry alone does
not enable calibration, coordinator acknowledgement or protected task execution.
Desktop telemetry requires its own observation. On 2026-10-03, a separate owned
Claude Code 2.1.286 CLI session returned `OK` with observed
`anthropic / claude-opus-5-5`, unknown reasoning, empty native tools and a complete
first-turn span of 1,851 tokens (2 input, 4 output, 0 cache creation, 1,845 cache
read). Owned process-group closure was confirmed. Two earlier smoke calls stayed
partial until the observed `thinkingTokens` and documented `costBasis` fields were
handled; their receipts were not reclassified. This verifies transport telemetry,
not Host subscription admission, calibrated strength, role election or desktop
execution.


### Native configuration observation foundation (protocol 2)

After an already admitted and accounted successful owned bootstrap, the host
can return a detached `native_profile` observation and explicit
`native_profile_status: retired-observation`. This does not make the retired
context eligible or alter enrollment, policy, ranking or protected roles.
Validation failure leaves settled token usage intact and reports a profile
blocker. The collector never performs another inference or extends a receipt's
original observation time.

A process-local trusted collector binds participant/incarnation/model revision,
caller token, invocation and native/context IDs. Its immutable canonical profile
fingerprint separates requested configuration from observed native route/model,
version provenance and isolation/environment scope. Effective reasoning and model
authorship remain unknown where the native route does not prove them. OpenCode
version evidence comes from native health; a descriptor's requested version alone
is not observed runtime evidence. Detached JSON cannot mint trusted observations
or calibration. The proposed reviewed native-configuration ADR remains proposed;
role-specific common-cohort calibration, versioned policy/action admissions,
historical review identity migration and periodic discovery are still pending.


Live on 2026-10-03, a separate owned OpenCode host probe settled 5,484 observed
native step tokens and returned a protocol 2 retired observation with native
health version 1.18.33, unknown effective reasoning and `rank_eligible: false`.
The nonce retry refused and no enrollment or protected role changed. This proves
capture compatibility, not calibration or a protected cross-harness task.


The installed `team-role-suite.mjs` now generates 24 coordinate and 24 review
cases with fixed prompts, answer keys and grader digests. A bounded parser rejects
nested duplicate JSON member names, including escaped equivalents. Exact grading,
per-family/total/safety gates and finite-suite Wilson intervals are tested.
`qualified` is a mathematical result from raw answers; `authority_granted` is
always false. Caller-built answers cannot become authenticated model scores.
Authenticated native measurement admission and sealed receipts are available
through the host operations below. Complete common cohorts and policy activation
remain pending; these trials do not grant roles.


### Authenticated single-call calibration trials (protocol 2)

An owner opens an immutable cohort after collecting its members' native profile
IDs and setting token allocations for each native counter schema. The bounded
request contains only `id`, `seed`, `members`, `roles`, `unit_allocations`,
`expires_at` (at most fifteen minutes ahead, or two hours when
`calibration_expires_at` is set) and optionally
`calibration_expires_at` (see Calibration validity and leader resume). Roles
are `coordinate`, `review` and `implement`; role `implement` is measured by the
separate `waypost-bounded-edit` suite, and the Host pins its digest pair in the
cohort. An installed policy then carries `calibration.implement` and the
coverage `waypost-bounded-edit` as a gate only: implement priority stays null and
the gate grants no dispatch or write right yet. Each member binds participant,
incarnation, model revision, descriptor digest and profile ID. Each allocation
binds its existing unit digest, token limit and allocation revision. Different
native counter schemas retain separate limits. The host derives installed suite
and grading digests; the request cannot supply prompts, answers or scores.

```sh
waypost team host TEAM --operation calibration-cohort-open --request-file cohort.json
waypost team host TEAM --operation calibration-trial --participant PARTICIPANT \
  --endpoint-file endpoint.json --cohort COHORT --case INSTALLED_CASE \
  --nonce UNIQUE_NONCE --estimate-tokens 16000
waypost team host TEAM --operation calibration-summary --cohort COHORT
```

Each trial consumes its installed prompt and immutable profile/role/case slot
before one inference in a separate owned empty read-only context. Another case
cannot reuse a consumed native context. Another nonce cannot retry the consumed
slot, including failed or uncertain calls. Undispatched aborted reservations do
not consume a slot. Trial admission never expands native or cohort allocations.

The bound collector seals the original bounded answer, native receipt and clocks.
The reducer regrades that sealed answer using installed criteria, then retains an
immutable capture. Incorrect or duplicate-member JSON is an accounted failure,
not a reason to retry. A missing answer or invalid optional measurement seal
leaves known exact-bound native token accounting intact, with no usable capture.
Incomplete native counters retain an uncertain hold; billing or isolation changes
quarantine the context. Retirement and historical capture do not extend expiry.

`calibration-summary` regrades authenticated journal captures, reports incomplete
or expired role coverage and sets `policy_applied: false`. It does not classify
an architecture-capable model or authorize protected work. The finite suite
covers only Waypost protocol coordination and review; implement remains untested.


Live on 2026-10-03, a fresh OpenCode 1.18.33 `opencode-go / longcat-2.5-preview-free`
owned host first accounted 5,471 native identity-probe tokens, then 5,729 native
trial tokens. The terminal original JSON was captured and locally graded passing;
the same case with a different nonce refused before inference. The summary retained
one coordinate sample and no review samples, both unqualified, with no policy or
roles applied. This verifies one authenticated trial, not a completed cohort.


### Diagnostic role-specific policy proposal

`waypost team host TEAM --operation calibration-policy-proposal --cohort COHORT`
reads the authenticated authority snapshot through the installed host. It verifies
sealed captures again on a clone and regrades original answers. The compiler accepts
only the process-local minted summary, rejects detached JSON/copies and preserves
original calibration expiry. It reports snapshot authority revision and capture,
suite and grading digests; no source URL or owner score substitutes for those facts.

Coordinate and review priorities are computed separately from qualified common
role coverage and Wilson intervals. Disjoint intervals alone establish a stronger
edge. Overlap retains the entire uncertainty frontier; 22/24 and 24/24 qualified
results in this finite suite overlap and cannot prove an order. Missing, incomplete,
failed-family or changed-enrollment coverage yields `null`. Reaching the earliest
bound expiry blocks the proposal and requires fresh measurements. Implement is
always `null` because this suite does not test it. No Arena proxy score is copied
into these priorities. The output is `automatic-calibration-proposal`, with
`activation: false` and `authority_granted: false`; existing policy/action gates
refuse it. Fresh execution admissions, historical review requirements, protected
token routing and complete calibrated native cohorts remain separate work.

### Applying protocol calibration to candidate election

Create a separate owner-selected team with `waypost team create TASK --id TEAM
--native-policy-bootstrap` to prepare native calibration without the legacy automatic
quota policy. Ordinary team creation retains automatic quota redistribution. This
new creation marker avoids recording unknown legacy tuples as review requirements;
existing historical requirements are never removed.

After settled authenticated trials, the owner can run `waypost team host TEAM
--operation native-policy-install --cohort COHORT --policy-revision CURRENT`.
The authority recomputes the summary from its own immutable captures and installs
qualified role coverage, participant identity admissions and the entire strongest
review frontier atomically. The store supplies its actual revision. Imported policy
or summary JSON grants no admission. Active work, unresolved accounting, pending
native operations, automatic quota policies or uncovered historical identities
block installation. Publication defers the operation.

This selects protocol coordinator and independent critic candidates. The critic
must be a different ready participant at or above the retained review frontier;
installation without one is refused. Installation does not acknowledge a leader,
execute work or create an independent review context. Architecture and implementation
coverage remain absent; legacy protected actions and policy downgrade are refused.
New action admission, typed quota handover and full native execution remain separate
work. Original capture expiry applies unless the cohort set an owner calibration
validity, and recompilation does not renew observations.

### Bounded native coordinator acknowledgement

For an idle forming protocol-v2 team, the owner may explicitly enable
`--operation protocol-control-enable --request-file control.json`. The request
contains `revision` and `policy`: `kind: "protocol-leader-ack"`,
`allow_unknown_quota: true`, `max_calls`, decimal-string `max_estimate_tokens`,
`timeout_ms`, `expires_at`, and `unit_allocations` with `unit_digest`,
decimal-string `max_tokens` and the existing `allocation_revision`.
These ceilings must fit existing native allocations and calibration expiry.
Known exhausted quota refuses dispatch; unknown quota remains unknown. This
explicit policy neither expands allocations nor changes inherited billing.

`waypost team host TEAM --operation native-leader-ack --participant PARTICIPANT
--action-id ACTION --nonce NONCE --estimate-tokens TOKENS` sends one fixed
no-tools request in a fresh owned Codex, Claude or OpenCode context. The request binds
the strongest current coordinator, strongest independent critic, native profiles,
original calibration, policy revision and exact current/next epoch. The response
must be a strict JSON object with exactly `ack: true`, `action_id` and
`request_digest`. Duplicate keys, extra fields and foreign bindings are refused.

Usage is settled before admission. Malformed responses, changed profiles,
partial counters or failed closure retain their charges or unresolved holds.
A consumed semantic election slot cannot be retried with a new nonce or action ID;
the one exception is a call reconciled from its owned closure with no answer on
the ledger (see Reconciling a lost subscription call below).
The authority applies the epoch change only after the owned callback drains and
the process group closes, then rechecks the original source and current frontier.
`--operation native-leader-ack-recover --invocation INVOCATION` derives that same
owned completion from its journal without sending another model turn or renewing
source clocks. An active team's critic is recomputed when readiness, revocation
or freshness changes; historical review requirements remain retained.

This acknowledgement grants only protocol coordinator election. It does not
authorize architecture, implementation, worker dispatch, integration or review
execution, and the selected critic still needs a separate verified context.
The current Codex transport reports a read-only shell capability; native profile
admission requires an empty tool set and therefore refuses that configuration.
Codex token accounting alone does not establish eligibility for this action.

### Independent native audit of stored leadership ACK facts

A separate `protocol-leadership-audit` action runs one current strongest qualified
independent protocol critic in an owned fresh no-tools context. Its target is the
authority's own immutable applied ACK: request bindings, native counter charge,
original profile observation and closed operation. Phase IDs are stable audit
labels, not store event IDs. The scope is `stored-ack-binding-accounting-closure`;
historical strongest-at-election and project architecture/work are not verified.
The original ACK participant and native/context IDs are excluded. Current review
calibration and the retained review floor are mandatory, even for a historical
ACK whose original profile has since expired.

Enable its separate owner ceiling with `waypost team host TEAM --operation
protocol-review-enable --request-file audit-policy.json`. The request uses the
same bounded policy shape as ACK control with `kind: protocol-leadership-audit`.
Both actions still consume the same existing native unit allocation. Run
`--operation native-leadership-audit --participant REVIEWER --action-id AUDIT
--source-invocation ACK_INVOCATION --nonce NONCE --estimate-tokens TOKENS`. The
host derives the target; imported snapshots, answers and caller scores are refused.

The exact response binds verdict, action ID, request digest, target digest and
sorted unique known phase/rule findings. Approve has no findings; changes-requested
or blocked has findings. The prompt carries rules and a schema, never an expected
verdict. Original tokens and holds survive malformed, failed or changed-profile
responses. Capture waits for settled original usage, actual profile matching,
callback drain and owned group closure. `--operation native-leadership-audit-recover
--invocation INVOCATION` uses the original seal and closure without a new call.

Reviews stay outside `work.reviews`. A negative audit remains unresolved by target
digest across later positive audits and policy/reviewer/epoch changes. This action
supplies no negative-resolution transition and grants no protected task rights.
Legacy generic review and project integration remain gated.
Independent design/code review and focused ledger/owned-runtime tests verify this
installed path with mocked native transports. They do not establish a live native
critic verdict or a complete calibrated native cohort.

### Periodic native model inventory

`waypost team host TEAM --operation model-inventory` gathers advisory model
metadata through a separate owned Codex app-server, OpenCode server or Claude CLI.
Codex uses `model/list`, including every page; OpenCode uses health and `/provider`.
Claude sends one SDK `initialize` control request and reads its advertised models;
it never sends a user frame or starts a model turn. Selected execution models and
reasoning settings are omitted from this metadata descriptor. Claude selectors
(including aliases) and supported effort levels remain advertised candidates,
with unknown effective model, author, price and runtime version. A metadata-only
live adapter/projection run on macOS with Claude Code 2.1.286 returned 12 selectors
at 2026-10-03T23:30:50Z and confirmed
closure of its own process group; this is not evidence of execution admission.
All metadata snapshots are published only after owned transport shutdown; late
frames or stream errors refuse capture and preserve the previous snapshot.

`waypost team refresh TEAM` and `watch` check each due bound descriptor scope at
most once per cycle. Inventory is due every 15 minutes, including after a failed
attempt; successful observations expire after one hour. Failed, oversized,
malformed, partial or late replies preserve the previous successful snapshot and
its original expiry. Catalogue removals require a complete valid response in the
same descriptor, adapter/schema and filter scope. A disconnected provider remains
advertised, with its connection status recorded separately.

`waypost team status TEAM --model-inventory` includes candidate details; ordinary
status shows candidate counts. Entries contain native route/model IDs, advertised
requested reasoning/variant options and explicit native input/output price hints.
Unknown currency, price units, authorship and effective reasoning remain unknown.
An advertised zero price is neither quota availability nor permission to run.
Raw credentials, provider options, descriptions and responses are not published.

Inventory cannot change policy, calibration expiry, retained strongest review
requirements or role admission. Protocol-v2 periodic refresh only checks original
calibration freshness and reselects candidates; it does not run identity inference,
fetch proxy scores or silently purchase a new calibration cohort. Fresh calibrated
execution admission and economical worker dispatch still require their own gates.


### Native protocol quota handover

Native configuration policy 2 uses a separate opt-in quota and transfer protocol;
the legacy tuple-based quota adapter cannot authorize it. Host operations
`native-quota-enable` and `native-handover-enable` accept separate owner policies.
`native-quota-observe --source-invocation ID` requires an installed trusted provider
observer and an own settled action with its admitted profile and known, unchanged
native billing observations. The CLI currently has no verified typed provider
observer; it returns `host-native-protocol-provider-observer-unsupported` before
native inference. Source rules bind collector, HTTPS source/method, interpretation
documentation, exact provider code, scope and status. They cannot substitute local
allocation exhaustion, generic 429, price hints, reset time or UI percentages for
provider-confirmed exhaustion.

Only an account-wide provider scope is supported here. Model and shared-pool
scopes require verified bucket membership and are refused. A newer observation
with the same binding and interpretation during a prepared transfer updates the
latest observation log without changing the frozen election sample or its original
expiry. This lets an interrupted settled ACK recover without another inference.
A material change after consumption invalidates the transition and retains the
charge; automatic replacement of that ACK is not supported. If the old leader
recovers before transfer, the default protocol pauses. The optional recovery path
below advances into a new epoch.
Account-wide exhaustion excludes every participant with a matching own verified
billing account, regardless of model, SKU or account generation. Actual billing is
checked again before context admission and consumption; bounded unknown-quota
permission cannot override a known exhausted account.

A confirmed exhausted leader fences the old epoch. `native-quota-handover` stops
all enrolled native scopes through their registered own Host/collector, including
subscription calls after settlement. It requires the actual whole callback,
process-group closures and a durable epoch barrier. Unknown historical journal
coverage, unsettled tokens or pending generic work block preparation. The strongest
current surviving calibrated coordinator and a separate critic must qualify at
the retained historical review floor; this increment does not waive that floor
when a stronger critic is exhausted.

`native-handover-ack` is a fixed single fresh no-tools protocol call under separate
owner ceilings and the shared team token allocation. Its accounting authority
epoch stays old; its owned runtime runs in the provisional target epoch. Exact
settlement, actual profile and complete own closure precede atomic epoch advance.
`native-handover-recover --invocation ID` uses saved accounting/seal/closure without
another call. A renamed action, nonce or refreshed policy cannot retry a consumed
semantic transfer. These operations grant no generic work, review or integration
permission. Unknown candidate quota requires the explicit bounded owner opt-in.
Provider refusal/recovery, complete live native cohort and desktop transfer remain
separate runtime evidence requirements.

An owner may enable `same_leader_reactivation: true` in the native quota policy
before the first exhaustion freeze. That freeze records the original leader's
complete admission and account binding once. Enabling the option afterwards
cannot reconstruct this evidence. Recovery requires a separately ordered positive
provider observation for the same account, with its original 30-second freshness
and expiry checked at every admission and recovery gate. A currently admitted
account alias may supply that observation through its own settled billing proof.

The recovered leader must still qualify as the strongest coordinator with a
separate qualified critic at the retained review floor. All enrolled old scopes
must stop before a fixed ACK runs in the new target epoch. The transition and ACK
bind the exhaustion basis and positive observation; an equivalent refresh records
history without extending this evidence or reopening the ACK. In this opt-in
scope, any consumed handover ACK closes the entire old epoch to a second ACK,
even if the candidate, nonce or policy changes. Only recovery of the original
matching settled invocation remains possible. Disabling the option, changed
admission or expired proof blocks pending recovery and retains consumed charges.

### Incremental verified authority replay

Every Host load and mutation reads the authority log. Full replay re-ran the
reducer over the whole log on each read, cloning, re-serializing and digesting
the entire state per event. On the registered recovery fixture that cost 47 of
52 CPU seconds, so recovery could not meet the original 30-second proof age
with real clocks. `scripts/team-store.mjs` now keeps, per process, the last
verified prefix of each authority (at most four roots): reducer, identity host,
state and a SHA-256 of every verified event file's raw bytes. Each read still
checks paths, symlinks, identity and sequence and re-hashes every event file;
an unchanged prefix skips its per-event checks and reducer, which byte
identity already settles. Any changed byte, gap,
symlink, identity change, different reducer or failed read discards the entry
and falls back to full replay; it refuses the same logs (two error codes
differ: a null event and the order of several faults). Readers get a cloned state;
cached request results are frozen and idempotent replies are cloned.

`replayAuthorityUncached` performs the cold replay. Host fixtures compare it
with the warm read at teardown, so a reducer that reads the wall clock instead of
the event time still fails. Proof age, refresh and expiry rules are unchanged.
The two same-leader recovery Host cases now run on real wall clocks and assert
completion within 15 seconds of the positive observation (about 5 seconds per
case locally). A synthetic ledger of 1,000 events with a 3 MB state replays
cold in 4.8 s and reads warm in 26 ms. This is hermetic evidence with mocked
provider transport, not live provider recovery.

A new process no longer pays the cold cost either (live 2026-10-08: 46 s per CLI
call at 1,368 events). The locked snapshot `state.json`, written after every
publication, also records a key of the code that wrote it: every
`scripts/*.mjs` as loaded, the Node version, ICU and collation locale the
reducer sorts with, and the reducer's source. A process whose key matches starts
from it: every event of the snapshot's prefix still passes the same structural
and chain checks as a full replay (protocol, sequence, previous hash, host, event
hash, request digest, duplicate request, event time); only the reducer step is
skipped, and the snapshot state must equal the recorded state digest of the
verified last event, whose hash must equal the snapshot's. A damaged prefix fails
with the same code as a full replay; any other mismatch replays from the first
event. Requests are rebuilt from the event files. Readers never write. The
assumption is a module-level pure reducer: two closures with the same source and
different captured data on one root would share the key. The key reflects the
files on disk when `team-store.mjs` is evaluated (loader hooks are not
reflected); when it cannot be computed the snapshot is never used. After a code
or runtime change every read is cold until a mutation under the new key
completes and rewrites the snapshot; at live sizes run one CLI mutation outside
the MCP server (whose 15-second child limit a cold read can exceed) to re-key it.
A snapshot is a cache, not proof: someone who rewrites the last event with a
recomputed hash and edits `state.json` to match is accepted where a full replay
would report `authority-replay-mismatch`; the store makes no guarantee against a
hostile user on the same host, and `replayAuthorityUncached` stays the check.

### Claude same-peer pre-inference preflight

The Claude CLI reports its tools in `system/init` only after the user frame, so
the Host could not see a fresh no-tools context before reserve, consume and
send. The transport now asks the inference process itself, before any user
frame, through native control requests: `initialize` (`hooks: null`; its `pid`
must be the spawned child and its account route `firstParty` without an API key
source; email and organization are discarded), `get_binary_version` (semantics
pinned to 2.1.289), `get_hooks_listing` (no hooks) and `get_context_usage` with
`detail: "summary"`. The default `full` detail calls the authenticated
token-count API and inserts a placeholder message, so it is never used. The
summary must show one `used` row (System prompt) and only `buffer`/`free` rows
otherwise, no memory files, MCP tools or agents, every message bucket zero and
`apiUsage: null`; unknown fields, kinds or versions refuse, and a refusal is
sticky for that process. Gateway, Bedrock, Vertex, Foundry, API-key and bridge
environment routes refuse before any request. Any unsolicited control frame,
duplicate answer, output or turn breaks the bound evidence.

The Host inspects before context capture and again between reserve and consume,
where a refusal aborts the reservation instead of leaving an uncertain charge.
The receipt is isolated only when its manifest carries the evidence digest of
that last inspection and the turn's `system/init` carries empty tools, empty
`mcp_servers`, `apiKeySource: "none"` and the preflighted binary version; an
absent field refuses. Any account key beyond email, organization, subscription
type and `apiProvider` (such as `tokenSource`) refuses, and the route is judged
on the spawn-time environment as well as at inspection. Other Claude contexts
(`inspect`, `review`) that skip the preflight are reported as not isolated. Billing metadata
stays unavailable: no account, quota or paid-fallback claim.

Calibration trials and protocol control actions (leader acknowledgement,
leadership audit, handover acknowledgement) are admitted for Claude through the
same path as OpenCode: every call is a fresh owned context with the preflight
before context capture and again between reserve and consume, and its receipt
yields a native profile only when the manifest is isolated and bound to the
last inspection. Claude's effective reasoning stays `unknown` in the profile, as OpenCode's
reasoning does; its binary version is the `get_binary_version` answer of the same
preflighted peer bound into the receipt manifest (`version_provenance:
"native-binary-version"`), and `unknown` when that binding is absent or malformed; a receipt with more than one model
in `modelUsage` has no exact model and gets no profile. Host tests run a Claude identity
profile and a coordinate trial, and a leader acknowledgement through the owned
runtime, each with a preflight pair; a malformed answer spends its slot without
a leader, and a second preflight refused before consume aborts the reservation
without taking the slot. A live Claude identity probe through a real Host ledger (2026-10-04, Claude
Code 2.1.289) passed with a complete 1,916-token span, an isolated settled
receipt and a profile for `anthropic/claude-opus-5-5` at `2.1.289`
(`native-binary-version`). A live coordinate trial then passed with a clean
JSON answer and 2,229 settled tokens. No live Claude control action has been run;
a fenced or malformed live control answer would use up its action slot, and an
estimate below Claude's per-call baseline (about 1.85K tokens observed) would
leave an overshoot that blocks applying it.

Claude's billing metadata is always unavailable, so Claude can never be a
provider-account quota source: it holds no quota lease, stays quota-eligible,
its own exhaustion cannot trigger an automatic handover, and it can be chosen as
a handover candidate whose quota is unobservable. OpenCode is in the same
position. Allocations still bound the tokens a team spends through it.

Live on macOS with Claude Code 2.1.289 (2026-10-04): with `--tools ''`, strict
empty MCP, `--safe-mode` and `--restricted` the summary showed System prompt
1,428 tokens, buffer and free rows only and `apiUsage: null`; with default tools
it adds System tools, deferred tools and Skills rows. One owned transport call
verified the preflight twice, returned `OK` from `claude-opus-5-5` with a
complete 1,852-token first-turn span, an isolated manifest bound to the second
inspection, and closed its process group. This is direct transport evidence,
not Host ledger capture on a live authority, calibration, desktop behaviour or
model strength.

### Built-in Codex provider-account observer (protocol 2)

A protocol-2 quota source must be an own settled admitted call with known
billing. The Codex transport now reports it only when the thread's own
`modelProvider` is `openai`, `getAuthStatus` says `chatgpt` with
`requiresOpenaiAuth`, the plan is personal (`free`, `go`, `plus`, `pro`,
`prolite`, `promax`; workspace plans share a routing id between members whose
limits differ, so they stay unknown), the app-server version read from the
`initialize` user agent is pinned (0.160.0), the same peer's `config/read`
shows `openai_base_url` unset (it reroutes the built-in provider without
changing its id or login) and no other model provider, and its
`account/rateLimits/read` returns the routed account with no credits on the
`codex` account bucket (other buckets carry `credits: null`). Then `mode` is `subscription` (or `free`), `paid_fallback` false and
`credit_availability` unavailable; otherwise all three stay unknown. A failed or mismatched read aborts the
observation: before the call that refuses the call, and after it the context
is quarantined through `billing_after`, retaining its charge.

`observeCodexProtocolAccountQuota` (`scripts/team-quota-native.mjs`) is the
Host's default observer for Codex participants; other harnesses still refuse
with `host-native-protocol-provider-observer-unsupported`. It runs its own
metadata-only app-server (no thread or turn), reads account and rate limits
twice (with `excludeResetCreditDetails`) with an unchanged login and the same
status and code in both reads, and requires the hashed
account, origin and plan of the source binding. Account scope only: `available`
needs `ordinaryUsageAllowed: true`, no reached bucket, no spend control or
individual limit, no credits; `exhausted` needs `ordinaryUsageAllowed: false`,
the `codex` account bucket reached with `rate_limit_reached` or a workspace
usage/credit reason, no credits and no reset credits; other reached buckets
neither block nor replace it (no "exactly one blocking bucket" rule). Percentages and
reset times are never evidence. A positive proof is dated at the start of its
reads and a negative at the end. `codexAccountQuotaSourceRules(collector)`
returns exactly the owner rules that match its proofs (documentation:
the 0.160.0 `account.rs` protocol definition).

Live on this Mac (2026-10-04, Codex 0.160.0, ChatGPT Plus, no inference): the
transport reported known subscription billing and the observer returned an
`available` proof. Live exhaustion and recovery are not demonstrated.
Ordering across hosts relies on their clocks.

### Codex under the tool surface `codex-no-exec-r1` (protocol 2)

A Codex participant takes part in calibration, control actions, work, review
and delivery only under the evidence-bound tool surface of the ADR "Harness
tool surfaces bound by evidence instead of an empty tool list"; without it its
contexts carry tools and nothing it answers is captured. It runs the Codex the
user already has (owner decision 2026-10-08): the CLI inside ChatGPT.app, the
user's `~/.codex` and its login. Nothing in them is edited; every change is a
session flag or a file Waypost writes under `~/.waypost`.

Bind the participant with an endpoint descriptor `{harness: "codex", managed:
true, mode: "read-only", cwd: "~/.waypost/codex-cwd" (an empty directory),
executable: "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex",
tool_surface: "codex-no-exec-r1", model_id, reasoning}`; `codex_home` is optional
and defaults to `~/.codex`. On each launch the transport:

- writes the pinned model catalog: the model's entry from
  `~/.codex/models_cache.json` without `tool_mode`, `multi_agent_version`,
  `apply_patch_tool_type` and `web_search_tool_type`, with `shell_type =
  "disabled"` and the other tool fields off, content-addressed under
  `~/.waypost/codex-catalog/`;
- switches every tool-bearing feature, web search and the plan tool off, and
  switches the user's MCP servers, plugins and skills off after discovering
  them;
- reads the setup back after thread start and fails closed
  (`native-surface-*` blockers name what differs); the user's
  `~/.codex/AGENTS.md` may load, and its content digest is bound;
- guards the turn on raw events and withdraws isolation for a receipt with
  any tool frame.

The profile binds the Codex version, package, catalog, definition, a
projection of the effective config and the instructions digest: editing
`~/.codex/AGENTS.md`, the user's MCP or feature settings, a ChatGPT.app update
or a catalog refresh makes a new configuration that needs recalibration, and
a version other than the definition's (`0.162.0-alpha.2`) stays unverified until
the definition is re-read.

### Calibration validity and leader resume (protocol 2)

A calibration cohort opened with an owner `calibration_expires_at` (a strict
ISO-8601 time after the trial window, at most 7 days ahead; owner
decision 2026-10-06; with it the trial window may reach 2 hours, owner decision
2026-10-07) keeps
its measured capability valid until that time: summaries, the installed policy
and the participants' admissions expire then instead of 15 minutes after the
trials. Identity is still proven on every action, because each action captures
its own fresh profile and must equal the calibrated one; elections, a resume and
the critic named in acknowledgement and handover requests rest on the
calibrated identity and are not re-proven until that critic or leader acts. A
harness update changes the profile and so ends the validity early (fails
closed). A cohort without the
field keeps the old rule, so existing ledgers replay unchanged. Pass it in the
`calibration-cohort-open` request.

A protocol 2 team leaves `active` when its only critic or its leader goes busy
(paused, or handover to another coordinator); when it comes back, the election
puts the team into `handover` with its own leader as candidate, which no
acknowledgement can complete. The owner resumes it with `waypost team host
<team> --operation native-leader-resume`
(`native-leader-resume-v2`): allowed only while the team has a leader and is
`paused` or in `handover`, with no quota freeze or handover pending, and only if
the unchanged election again selects the incumbent with an independent critic.
Epoch, leader, audits and slots stay as they were; nothing is granted.

### Protocol 2 work, review and publication (slice 1)

One owner-written work runs end to end on a protocol 2 team, in this order (each
step is a `waypost team host <team> --operation <op>` on the named Host):

1. `native-work-enable` (owner) installs the work ceiling.
2. `native-work-manifest` (owner) writes the work.
3. `native-work-execute --work <id>` on the worker's Host (the leader's under
   `leader-baseline`): one owned no-tools call; the patch is sealed as a
   private ref.
4. `native-work-capture --work <id>` on the same Host: the candidate is built
   on the dedicated checkout.
5. `native-work-review --work <id>` on the selected critic's Host: the
   strongest independent critic of another native configuration reviews the
   exact diff.
6. `native-work-publish --work <id> --request-file <json>` on the leader's
   Host: approved work becomes one commit on the checkout's private ref.
7. The owner merges that ref into their branch; `close-v1` closes the team.

After a negative review, `native-work-revise --work <id> --reason <text>`
(owner, slice 2) opens the next generation instead of cancelling: back to step
3 with the findings, until the attempt total runs out.

With executor `calibrated-bounded-edit` (slice 4) the manifest names
`executor_participant`, a participant whose installed policy carries the
`waypost-bounded-edit` gate, or leaves it out: the authority then picks one
deterministically from the participants passing every executor check (slice 5;
the strongest critic only when it is the sole candidate, otherwise the first
other id in sorted order)
and records the candidates under `assignment`. The executor may differ from the
leader, whose quota lease
must stay live meanwhile (`team watch`). The work must fit the measured class:
1-2 assigned paths, each file at most 1.5 KiB and 40 lines of printable ASCII
with LF, goal and 1-2 criteria of at most 600 printable ASCII characters, and
no `forbidden_actions`; the files must also end with one LF and carry no
trailing spaces, as in the calibration suite. The executor's quota lease must be
live when the manifest is written, and its counter unit must be in the work
policy's allocations (checked by its Host before any process starts). The
executor answers in the calibration format; a missing final newline is added,
as the gate graded it. A scope
refusal, a write outside the assigned paths or an answer over 8 KiB ends the
work's dispatching (`execution-refused`): the owner cancels. Revise is not
available for calibrated work.

`native-work-cancel` stops unfinished work at any point; recovery operations
exist for each interruption (`native-control-reconcile`,
`native-work-review-recover`, `native-work-publish-recover`). Not in this slice:
a model writing the manifest or deciding a revise, an executor other than the
leader, project tests, and adoption of in-flight work by a new leader. Everything is proven hermetically
(`tests/native-protocol-publication-host.test.mjs` runs steps 1-7); no live
cohort has yet qualified a coordinator.

#### Revision loop (slice 2)

`native-work-revise` (`native-work-revise-v2 {work_id, generation,
findings_digest, reason}`, owner) needs work in `changes-requested` or `blocked`
whose current target has an unresolved negative of the current generation, an
active leader that is still the pinned worker with an independent critic of
another configuration, no unresolved negative audit of its acknowledgement, no
execution or review call for the work outside settled, aborted or reconciled,
an attempt left (`max_attempts` is a per-work total across generations) and one
execution and one review call left under the work ceiling. The generation's
result, author contexts, supervision, sealed dispatch, verdict and review
invocations are archived in `generations`; its negatives stay with its target.
The next generation is executed from the base again with execution template
revision 2, which carries the latest negative's findings as a reviewer's
unverified claims that never change the instructions; the Host refuses a revise
whose template-2 prompt would exceed 64 KiB or whose next review request could
exceed the 24 KiB action limit, and a retry finds a revise already applied.
Revise checks the remaining call counts, not tokens: size the work token cap for
the whole loop at enable. It waits behind a publication fence.

Capturing a later generation first returns every manifest path in the dedicated
checkout to the base (an unlink for paths the base lacks, then `git checkout
<base> --` for `.gitattributes` files and then the other paths, since path
checkout reads attributes from the working tree), so a file only the rejected
generation wrote never leaks into the new candidate; a revise is refused when a
manifest path lies inside another (`native-work-path-prefix`). A
candidate whose tree equals any archived generation's tree is not reviewable:
the attempt fails as `native-work-rejected-candidate-repeated` and another
attempt may follow. The critic of a later generation gets review template
revision 2: the request carries `prior` (the source target digest, findings
digest and findings), and the prompt asks it to check whether each prior
finding still applies, as unverified claims, while judging the whole change
independently. A publication of a later generation carries a
`Waypost-Generation` trailer.

#### Owner manifest, ceiling and cancel (increment 1)

The owner enables a work ceiling with `waypost team host <team> --operation
native-work-enable --request-file <json>` (`native-work-enable-v2`: kind
`protocol-work`, executor `leader-baseline` or `calibrated-bounded-edit` (see the
slice 4 note in the runbook above), `allow_unknown_quota`,
attempt ceiling, timeout, expiry within the team policy, execution and review
call and estimate ceilings, unit allocations pinned to their revision) and
writes each work as a manifest (`native-work-manifest`, `native-work-manifest-v2`:
goal, criteria with their digest, relative normalised paths without
case-insensitive duplicates, base commit, forbidden actions). A manifest needs
an active team under a current policy with an independent critic, no quota
freeze or handover, no unresolved negative audit of the current leader
acknowledgement, and no unfinished protocol 2 work on overlapping paths (several works may be
unfinished at once; paths overlap when they are equal after lower-casing or one
is a directory prefix `a/` of the other; refused with `native-work-path-overlap`;
cancelled and integrated work free their paths, `execution-refused` and every
other status hold them). The policy ceilings (calls, estimate and unit tokens) are
shared by all works of one policy revision, `max_attempts` counts per work, and a
new ceiling still needs every work finished or cancelled
(`native-work-unfinished-policy-migration`), as does a quota handover. Publications go one at
a time: while another work's reservation is open, `publish` answers
`host-native-publication-other-work-reserved` (naming the reservation and the work);
while a publication fence is held, the Host refuses the manifest, execute,
capture and review of every other work with `host-native-publication-fence-held`
before it writes anything, and the owner events that did reach the authority wait
in the deferred queue and are discarded (`deferred-discard-v1`), not applied, if
the owner so decides. When an executor loses its role only its works are
cancelled; losing the coordinator cancels all. A manifest may carry `depends_on` (1 to 16 work ids): each must be
protocol 2 work already integrated, the `base` must be the commit that work
published, and several dependencies must form one chain, with the base at its
tip (the owner decides and writes this; no model is called). Merge the ref of
the tip of the chain: it contains every dependency. The acknowledged leader is recorded as the worker with the label
`unqualified-strongest-baseline` (under `leader-baseline`). `native-work-cancel` cancels unfinished work in
any team status unless a call for it is consumed or uncertain (reconcile it
first). Protocol 1 rewrites (revoke, attest) leave protocol 2 work alone, and the
owner events are deferred under a publication fence.

Execution (increment 2): `waypost team host <team> --operation
native-work-execute --work <id>` on the worker's Host reads the manifest's
paths from Git objects of its base, which must be a commit (never the working
tree). Paths resolve from the top of the base tree one directory at a time:
each existing parent must be a directory (not a symlink, file or submodule), no
sibling may differ only by case or Unicode normalisation, and an existing path
must be a plain file of bounded UTF-8 text; inputs are capped at 48 KiB in total
and the prompt at 64 KiB, refused before any reservation or native process. One
prompt goes to a fresh owned no-tools context (purpose `work`; Codex refused):
a frozen instruction head with the manifest, then the inputs as data. The
reducer recomputes the prompt digest from the manifest and the declared inputs
digest, checks the attempt (next one, within `max_attempts`, its slot unused),
the worker's pinned model revision and identity, the execution ceilings and
quota, and records the dispatch in the same event as the consume. The answer
must be strict JSON `{"files":[{"path","content"}]}` with at least one listed
path (no deletions); the Host validates it as a whole and writes it as a blob
behind the unpublished ref
`refs/waypost/patches/<team>/<work>/<generation>-<attempt>-<nonce>` before
settlement, and the reducer requires exactly that ref. A complete, isolated
receipt seals the patch digest and paths (`sealed`); an invalid or empty patch
(`native-work-invalid-patch`, `native-work-empty-patch`), a failed turn or a
failed seal write (`native-work-seal-write-failed`) settles the tokens and fails
the attempt with that reason (retryable within the ceiling); partial usage
leaves it `uncertain` until reconciled. Nothing writes the project tree, HEAD or
branches.

Material capture (increment 3): `waypost team host <team> --operation
native-work-capture --work <id>` reads the sealed patch from its private ref
(digest checked) and applies it to the dedicated team checkout of the manifest's
base (a separate worktree on a private ref, never the project tree). Files the
executor echoed back unchanged were already dropped at sealing. Each target must
hold its base blob (compared with the repository's own conversions, such as
`eol` attributes) or be absent, or already hold the patched content after an
interruption; parents are checked for links before they are created (on POSIX
the new file is also opened without following links), and each file is written
to a fresh sibling and renamed into place. The candidate tree is pinned behind
`refs/waypost/candidates/<team>/<work>/<generation>-<attempt>` so garbage
collection keeps it, and its diff is produced with every presentation setting
pinned (full object ids, three lines of context, no order file, quoted paths).
`native-work-material-capture-v2` is recorded through the bound collector with
the execution operation's owned closure; the work becomes a `candidate` with its
tree, paths, candidate and diff digests, the patch binding, tests marked
`not-run` and a deterministic supervision record (the manifest scope). Every
step can be rerun after an interruption without a model call: the checkout is
adopted if it already exists (a directory left without its ownership record is
reported as `host-native-work-checkout-incomplete`), the apply is idempotent per
file with its temporary files outside the checkout, and records must match when
present. A new path that the base ignores through `.gitignore` is not
collected and fails the capture by name (`host-native-work-candidate-paths-differ`);
the owner cancels such work.

Review (increment 4): `waypost team host <team> --operation native-work-review
--work <id>` runs on the critic's Host; `--operation native-work-review-recover
--invocation <id>` records the verdict of an interrupted review from its owned
closure. The authority selects the strongest independent critic on the
protocol-review scale, excluding the worker, the leader and any participant
admitted under their native configuration, and never weakened to fit (a Codex
critic is refused rather than replaced); because that scale measures no code
review, the verdict is labelled `unqualified-strongest-protocol-review-baseline`.
The request pins the work, generation, manifest and criteria digests, base,
tree, paths, candidate, diff, patch and tests digests, the patch ref, the review
floor, the excluded participants and author contexts, the critic's profile and
review calibration digest, epoch and policy revisions. The Host renews its quota
lease, recomputes the diff from Git objects with the same pinned flags
(`--text`, so attributes cannot hide a change) and refuses if its digest
differs from the captured one, or if the prompt would exceed 64 KiB, before any
reservation. The prompt is template revision 1: a fixed instruction head with
the request and a response schema (no verdict is suggested), then a newline and
`{"diff":…}` as data; its digest binds the template, the head and the diff
digest. The answer is strict JSON under 8 KiB with exactly `verdict`
(`approve`, `changes-requested` or `blocked`), `action_id`, `request_digest`,
`target_digest` and `findings` (at most 16; `path` among the target paths or
empty, `severity`, `text` up to 240 characters without control characters;
approve if and only if there are none). The review runs in a fresh owned
no-tools context outside the author contexts and is applied
(`native-work-review-capture-v2`) only after settlement, the critic's own
calibrated profile and the owned closure. Only one review of a target is
pending at a time (`native-work-review-pending-for-target`), so a negative
verdict cannot be overtaken by a parallel approval. Review calls count against
the review call ceiling and share the per-unit work token cap with execution;
like execution, they are checked against the current unit allocation rather
than the revision pinned at enable. A negative verdict stays with its target:
the work becomes `changes-requested` or `blocked` and only the owner's cancel
ends it in this slice (cancel waits while a review call is consumed or
uncertain); an approval makes the work `approved` only while no negative exists
for that target. A malformed, oversized or partial answer is not applied: it
uses up that critic's slot, and while it is neither recorded nor released by a
reconcile it blocks every review of the target, so the owner cancels. The manifest and execution gates require such a critic of another native
configuration to exist, so leader work is not executed when it could not be
reviewed. Approved work is not reviewed again
in this slice: a stronger admission before publication means cancelling and a
new manifest.

Publication (increment 5): `waypost team host <team> --operation
native-work-publish --work <id> --request-file <json>` runs on the acknowledged
leader's Host, with `{"message": "...", "story": "<story id>",
"commit_identity": {"name", "email", "date": "<unix seconds> +0000"}}`. The Host
renews its own quota lease first; the approving critic's lease must also be live
(run `team watch`), otherwise (also for an exhausted or excluded account) the
publication is refused as
`native-integration-approving-critic-quota-ineligible`. It needs `approved` work
whose current target has approvals at this epoch, policy revision and generation
and no negative; the approving critic must still be bound, at or above the
floor, under the profile and review calibration it reviewed with, and not
outranked by a now stronger independent critic (otherwise the owner cancels and
writes a new manifest). Before anything is reserved, the Host refuses while any
publication fence is held, unless the work's private ref is still at the base,
and while a live foreign session leases a work path. It writes one commit of the
approved tree on the base, with the owner's message and trailers
`Waypost-Contributors` (leader and critic), `-Harness`, `-Label`, `-Provider`,
`-Reservation`, `-Review`, `-Session`, `-Story`, `-Team`, `-Tests: not-run` and
`-Work`, without hooks or signing, so its id is known before anything moves. The
reservation (`native-integration-prepare-v2`) pins the gate fields, the reviews,
the critic's profile and calibration digest, the leader's bound collector, the
checkout's private ref `refs/waypost/teams/<team>/<work>/<nonce>`, the commit
id, the message digest and the identity; `native-integration-start-v2` rechecks
them and raises the publication fence, under which other owner and collector
events of the team wait as in protocol 1 (quota lease renewals and the
publication events themselves are not deferred). The Host then moves only that
private ref from the base to the pinned commit by compare-and-swap, and the
leader's bound collector acknowledges it (`native-integration-ack-v2`); the work
becomes `integrated` with its evidence. The user's branch and working tree are
never written: the owner merges the ref. A retry after an interrupted start
resumes the prepared reservation with the authority's pinned values and the
commit text from the Host's record, after the same fence, ref and lease checks.
The story is resolved against the vault when the Host has one, as for
`waypost commit --story`. While the team's fence is held, `team watch` skips
its owner check rather than queue it. After an interruption
past start, `--operation native-work-publish-recover
--git-child-confirmed-stopped` acknowledges a ref already at the pinned commit
(rewriting the same commit and the checkout index) or releases the fence for a
ref still at the base (`native-integration-reconcile-v2`), and aborts a
reservation left prepared. Any other ref value fails as
`integration-publication-conflict` and keeps the fence: the owner puts the ref
back to the base or the pinned commit with `git update-ref` and recovers again.
`--operation native-work-publish-abort --reservation <id>` aborts a prepared
reservation, and cancel waits for that. `close-v1` accepts integrated work of a
protocol 2 team only with its own evidence: the commit, tree, digests, tests
recorded as not run and approvals that still stand. Resolving a merge conflict
in the owner's branch is outside the approval.

### Concurrent Hosts

Each participant's Host writes the same authority. The store serializes writes
with a non-blocking lock and an expected revision, so a Host that loses a race
gets `authority-locked` or `authority-stale-revision`, and nothing is recorded.
The Host then resends it under the same request key, taking actor, epoch, time
and expected revision from the current state and the payload unchanged, within
a 2.5-second total budget (0.5 s once its operation was asked to stop), because
the wait blocks the Host's event loop. The reducer revalidates each attempt, so
a command that is no longer valid is refused by the reducer, not retried; any
other refusal returns at once. A lock held by a dead process is not stolen: the
budget runs out and the owner's lock recovery is needed. This is what lets
participants of different harnesses run their Hosts at the same time.

### Addressed delivery for subscription v2 teams

Under spec 2.13 as amended by the owner (2026-10-06), a protocol 2 team with
inherited-native subscription accounting can relay addressed questions once the
owner enables a delivery ceiling with `team host <team> --operation
native-delivery-enable --request-file <json>`:
`{"revision":1,"policy":{"kind":"addressed-delivery","allow_unknown_quota":true,
"max_calls":N,"max_estimate_tokens":"T","timeout_ms":ms,"expires_at":"...",
"unit_allocations":[{"unit_digest":"...","max_tokens":"..."}]}}`
(`native-protocol-delivery-enable-v2`). Without a current ceiling, `relay`
starts no new delivery and reports `host-native-delivery-owner-ceiling-required`;
it still forwards answers received earlier.

`relay` on the recipient's Host then takes each current-epoch, unacknowledged
question for that participant and runs it in its own fresh owned context: one
owned operation per message, the quota lease renewed before each, the Claude
preflight pair where it applies, and the usual context capture, reservation
(purpose `delivery`), consume, send, usage settlement and retirement. The
reducer recomputes the prompt digest from the stored message with the frozen
revision 1 wording, checks the ceiling's call count and per-unit tokens and the
participant's quota eligibility at reserve and consume, and creates the
delivery record in the same event as the consume, so a charged question always
has a record and is never sent twice. Codex recipients are refused: their
contexts carry a read-only shell, and a peer payload is untrusted data.

A complete, isolated receipt seals the answer into the record (`received`).
Anything else settles the tokens but marks the record `failed` with a reason
(isolation unverified, a changed binding, a failed native turn, an invalid
answer, an answer whose envelope would exceed the message limit, a changed epoch
or incarnation); partial or absent usage
marks it `uncertain`, and a call reconciled from its owned closure marks it
`stopped`. Only `received` answers are forwarded, with the participant's own
credential, as an `answer` message with the original `reply_to` and the payload
`{text, delivery_nonce, stand_in: true}`, followed by the acknowledgement. The
stand-in context is not the participant's own conversation, and the label says
so. The answer text is stored once in the delivery record (the receipt
keeps its digest) and once in the forwarded message. A forwarding failure is
reported for that message and never stops the loop; an answer received before a
crash is forwarded by the next relay without another inference, even after the
ceiling lapsed, and an answer to a question of an earlier epoch is reported
`stale-epoch` instead of forwarded. A question with a live reservation (a crash
between reserve and consume) is skipped; `waypost doctor` names such an expired
reservation with the owner `subscription-abort-v2` that releases it. A lost
delivery call is reconciled like any other (`native-control-reconcile`), which
marks its record `stopped`. Legacy v1 delivery commands cannot touch v2
records. A sender who left or was revoked gets no answer, but the
question is still acknowledged. Deliveries grant no protected role.

### Reconciling a lost subscription call

A consumed v2 subscription call that never gets a terminal receipt (a timeout,
a transport error, a quota-handover stop of its process) stays `uncertain`. It
blocks every admission on its team counter and every quota handover. For a
protocol control call (leader acknowledgement, leadership audit, handover
acknowledgement), the participant Host operation `native-control-reconcile
--invocation <id>` submits the owned runtime closure of the call's ledger-bound
operation (`subscription-reconcile-v2`, by the call's bound collector; it works
after epoch, policy or quota changes and for a revoked or departed participant
while its collector is not revoked, so reconcile before revoking a collector).
The closure must match the scope, operation, kind, invocation, nonce and native
id, be stopped and drained, and close after consume. The call becomes
`reconciled`: usage `unknown`, the reserved estimate charged, its native
context counted as used, its control slot freed when no answer reached the
authority, and nothing granted. A call whose answer reached the authority in
a partial receipt (partial or absent usage coverage) is reconciled the same way
but keeps its slot, so a recorded answer, such as a negative audit, cannot be
asked again. Unknown usage may exceed the estimate, so new
admissions on that counter wait until the owner accepts a charge of at least
the estimate with `unknown-usage-accept --invocation <id> --charged-tokens <n>`
(`subscription-unknown-usage-accept-v2`); no allocation revision moves, so
control policies stay valid. A quota handover whose acknowledgement was
reconciled without an answer, or aborted before consume, is driven again with
a new attempt nonce. An accepted charge above a control policy's token ceiling
blocks that policy's calls until a new policy revision. Per-call owner acceptance is
part of spec 2.14 and the subscription accounting ADR (owner decision
2026-10-06), because raising the allocation would invalidate the control
policies pinned to its revision. `waypost doctor` names
each unsettled or unaccepted call with the step that clears it.

Identity probes and calibration trials started by an owned Host since this
change carry their runtime operation id in the reservation (`operation_id`),
so the same operation reconciles them from the closure of that operation
(`subscription-bootstrap` or `calibration-trial`). Identity calls have no slot;
a reconciled calibration trial keeps its measurement slot, so the case is not
run again, and because a role qualifies only with every case of the suite, that
profile and role cannot qualify in that cohort; the owner opens a new cohort.
The operation id is recorded only while an owned operation runs. Calls reserved
before this change, and calls of an injected trusted transport without
`ownedSubscriptionCalls`, have no ledger-bound operation; a call whose closure
is missing is refused with `host-reconcile-owned-closure-unavailable`.

An interrupt (SIGINT from Ctrl-C, the SIGTERM a harness sends when a command
times out, or SIGHUP from a closed terminal) while owned operations run stops
every one of them, nested or concurrent, the way an authenticated stop does:
native processes are stopped, callbacks drain (a consumed call is marked
uncertain), each closure is written and no new operation starts. Then the
process dies by the same signal, unless another listener was registered for it:
`team watch`, for example, aborts the Host operation of its current pass (a
consumed call there needs reconciliation), skips the remaining Host operations
of that pass, and exits as it already did. A second signal, or operations that do not drain within 15
seconds, exit at once without closures.

Limits: SIGKILL, a crash or a lost machine writes no closure, so its call cannot
be reconciled this way and keeps blocking (the native child may outlive the
Host); Windows has no owned process-group closure, so no handler is installed
there and Ctrl-C keeps its default. A SIGTERM sent only to the `waypost`
dispatcher process does not reach the Host it started.

### Renewing a positive provider-account lease

An `available` proof is a lease of at most 60 seconds from its observation.
`native-protocol-quota-renew-v2` (a new command; stored events replay as before)
replaces it with a fresh same-meaning positive from the participant's bound
collector without changing `native_quota_revision`, `quota_revision`, the
election or review state. It is refused for a lapsed lease, another status or
meaning (binding, policy revision, source rule), a reused observation id, an
observation not later than every stored participant and account observation,
an exhausted account record (stickiness), a freeze or unapplied handover, and
any change in any participant's account keys, available keys or eligibility.
Refusal has no fallback.

The Host routes a positive to this command when the reducer, tried on a copy of
the current state, would accept it (so `native-quota-observe` can renew on a
schedule and keep idle Hosts eligible); any other positive is captured as
before. Before its subscription bootstrap, calibration trial, leader
acknowledgement and leadership audit it renews its own lease when 50 seconds or
less are left, outside any operation. There it never captures a positive: a
lease that has lapsed, including one that lapses while the observer runs, is
`host-native-quota-lease-lapsed`, and any other refusal (for example a reused
observation id) is `host-native-quota-lease-not-renewable`. Under a freeze or
unapplied handover it starts no observer. An exhaustion found while renewing is
captured through the existing command, which freezes as before, and the call is
refused with `host-native-quota-exhausted`; the entry does not drive the
handover. A protocol turn and its capture must finish within the renewed lease;
a longer one is refused at capture with its charge retained, unless the lease was
renewed meanwhile.

`team watch` keeps idle Hosts eligible: for a protocol 2 team with a native
quota policy, each pass asks every bound, present participant holding an
`available` lease to renew it through its own Host with the same renew-only
rule (`maintainNativeQuotaLease`), whenever the lease is unexpired, and starts
the next pass 30 seconds after this one began. A renewal that loses to a
concurrent one from another process reports `renewed-concurrently`; other
skips name their reason. An exhaustion found on a pass is captured and the
frozen team's handover is then driven, as an explicit `native-quota-observe`
would; only a compact summary (status, leader, epoch or blocker code) is kept.
A failed drive is not retried by later passes, which skip a frozen team; the
owner runs `native-quota-handover`. The owner `strength_check`, with
`native_quota_inspections`, is written at the owner's `--interval`, or at once
when a pass has an inventory result or its non-routine findings (blockers,
exhaustions, skip reasons) differ from the last written check, so routine
renewals add one event per leased participant per pass and no check. Teams
without a native quota policy keep the previous cadence. A lapsed
lease is not revived by a pass: it needs a new positive through
`native-quota-observe`. Each pass starts one provider observer per leased
participant; provider limits on that rate are unverified.

## Run budget across teams

The owner's token budget for a live run is one file per machine (`run-budget.json` in the machine state directory), covering every team in every project:

```
waypost team budget set --name <run> --cap <counter-schema>=<tokens> [--cap ...] [--total <tokens>] --yes --reason "<why>"
waypost team budget status [--json]
waypost team budget clear --yes --reason "<why>"
```

`set` creates, raises or lowers the caps and keeps the admitted calls; `set` and `clear` need `--yes --reason` after the owner answered in chat. At least one cap is required. `--total` sums tokens of different adapters and is labelled "not quota-equivalent". `status` shows cap, spent, reserved and remaining per schema and in total.

Before the native endpoint starts, the Host admits each v2 call against the cap of its counter schema and the total, and refuses with `run-budget-exhausted` (schema, cap, remainder) when the estimate does not fit. A refusal writes no team event. Spending is not written to the budget: it is derived from each admitted call's invocation in its team authority (settled or reconciled charges, open calls their estimate, aborted nothing), so usage, reconciliation and accepting unknown usage settle it. A call whose invocation never reached the ledger counts zero only once its Host process is gone, so a crash can only over-count.

It fails closed: a budget file that cannot be read or validated, a schema with no cap while schema caps exist, or a failed lock or write refuses the call. While a budget exists, native calls outside the v2 ledger (`inspect`, `relay`, `review`, `dispatch`, handover control) are refused in every team (`run-budget-uncounted-native-call`). Without a file nothing changes.

Limits: an admission cap, not a hard spending limit; calls in flight finish and may overshoot. Exhaustion also stops leader and handover acknowledgements, so the team stalls until the owner raises the cap or clears the budget. Only calls admitted by this machine's Waypost are counted: other machines, other clients and the harness sessions that drive a run are not. Estimates are uncalibrated, so leave room in the caps. An authority that is moved or deleted counts its entries at their estimates.
