# CLI reference

Use `waypost help` for the installed CLI. Required project procedures remain in
[AGENTS.md](../AGENTS.md); consult this page for command and option details.

| Command | What it does |
|---------|--------------|
| `waypost setup` | the whole install in one command (`--dry-run` to look first) |
| `waypost next` | what needs doing now, ranked; adjacent actions sharing a command show it once beneath a counted group |
| `waypost brief` | orientation packet at the start of work (compact cleanup status; `--full` for the tutorial and expanded cleanup labels); adjacent foreign editing leases share owners only when shorter; `--full` keeps expanded rows |
| `waypost draft <kind> "<title>" [--write]` | draft an artifact; `--write` creates it and reconciles |
| `waypost story plan\|close <path> [--write]` | story lifecycle gates |
| `waypost ready [--all]` | stories that are planned, unblocked (`blocked_by`, a draft spec, a proposed ADR) and unclaimed, with the exact claim command; headings show epic and title (`--all` retains full story references and blockers) |
| `waypost kanban` / `graph` / `codemap` | regenerate one derived view; `--json` streams a full generator preview without writing (`graph --for` remains a query) |
| `waypost graph --for <path>` | exact node metadata inherits the header path; up to 60 typed edges with `in`/`out`/`self` relative to that path, incoming first past the bound (`--all` lifts it); adjacent runs of at least five equal direction/type edges share a label when shorter, with full endpoints indented below; full count and remainder retained |
| `waypost search "<text>"` | vault-wide search returning pointers; retains only `--limit` results while counting all matches; finds the first matching line without splitting the whole document; excludes exact derived-view paths, not same-named source artifacts; automatic filename titles are omitted because the path already contains the name; explicit titles remain visible; exact title matches include their line number without repeating the title, and exact status matches put the locator beside the status instead of repeating its snippet; hidden matches get a centered excerpt within 120 UTF-16 units including truncation markers (long matches may be clipped) |
| `waypost reconcile [--write]` | rebuild every view and index; unchanged targets are counted together, pending dry-run changes say `would change`; an exact path used as the row label is shown once; `--json` streams complete per-target records even on partial failure; prose retains failure details and child exit status |
| `waypost doctor [--install\|--vault [<path>]] [--fix] [--full]` | consistency diagnostics; compact group headings retain severity totals, empty groups use named clean lines, repeated declarative checks are counted and summaries retain exact totals/repair commands; repeat with `--full` for expanded groups, summary, commands and reasons; all findings stay complete; `--vault <path>` checks a vault with no binding (CI on a fresh clone) |
| `waypost diff-refs` | changed files as evidence for `code_refs` |
| `waypost handoff continue --packet <relative-json> --task <json> --config <route-json> --state <new-json>` | opt-in bounded host-mediated data requests, at most three admitted native rounds; [details](handoffs.md#request-additional-data) |
| `waypost handoff transfer <operation> --config <route-json> ...` | explicit receiver content objects, authenticated availability hints, verified delta reconstruction and full fallback; [details](handoffs.md#transfer-verified-content-objects) |
| `waypost handoff prepare --packet <relative-json> --route <json>` | nonbillable packet/route/policy/native readiness check; can generate an exclusive private route from existing participants; [details](handoffs.md#prepare-managed-delivery) |
| `waypost handoff create --input <json> --output <new-json>` | experimental portable task state and selected-file hashes; no overwrite, vault or model required; [schema and limits](handoffs.md) |
| `waypost handoff deliver --packet <relative-json> --task <json> --config <route-json> --state <new-json>` | bounded one-shot managed receiver delivery over existing team authorization; `--config <route-json> --resume <state-json>` recovers the same question; [details](handoffs.md#deliver-a-packet-once-experimental) |
| `waypost handoff capture --input <json> --output-dir <new-relative-dir> -- <executable> [args]` | capture explicit command under the existing heavy slot with selected before/after hashes and full bounded stdout/stderr; packet v1 remains unchanged; [details](handoffs.md#capture-a-command-experimental) |
| `waypost handoff show <packet> [--json]` | inspect caller context and file freshness; exit 2 for changed/unreadable inputs or an unchecked empty set; claims and test execution remain unverified |
| `waypost agents …` | roles: `list`/`show`/`install`/`uninstall`/`register`/`model` |
| `waypost skills …` | Agent Skills: `install`/`list`/`uninstall`/`validate` — the bundled procedures as standard `SKILL.md`, in the directory each harness discovers |
| `waypost harnesses` | which harnesses are supported, where roles land, how to invoke them |
| `waypost commit -m "<what>" [--task <id>] [-- <paths>]` | commit with harness/session/story trailers; `--task` adds an external tracker's id; with `-- <paths>` only those paths are committed and anything else staged stays staged (inside one's own merge or rebase the paths are staged and the whole index is committed); refused while a merge, cherry-pick, revert or rebase in this working tree belongs to another session (its recorded starter, or any live session in this working tree when none is recorded) |
| `waypost merge <ref>` | merge, re-derive the views, then commit; records this session as the merge's starter; nothing is committed when the ref is already merged; refused while another operation is in progress |
| `waypost log [--story\|--task\|--harness]` | history through trailers; adjacent records share date/harness/provider/OS headings, with story/tasks kept per commit; `--json` retains full records; filtered history is paged at one pinned HEAD until `-n` matches or exhaustion, shrinking overflowing pages without raising the capture limit (`-n`: nonnegative safe integer, default 20) |
| `waypost sessions [--touch] [--claim/--release] [--prune [--older-than <span>]]` | active sessions and story claims; adjacent editing rows share identical raw owners when shorter, with full paths and all safety warnings retained; `--json` stays complete |
| `waypost watch` | stay live and see other devices' events |
| `waypost lease <path…>` | announce the files you are editing right now; `lease list` groups adjacent identical owners when shorter, retaining every path and mine/live flag; `--json` retains full records |
| `waypost storage` | what the vault is stored on and how far behind presence can be |
| `waypost prompt [name]` / `waypost skill [name]` | loop procedures and skills |
| `waypost capacity [--json] [--release <id>]` | the machine's real free resources right now (cores, memory, free disk on every filesystem a job usually writes to: the working directory, `/`, home, the temp directory and `CARGO_TARGET_DIR`/`CARGO_HOME`/`RUSTUP_HOME`/`GRADLE_USER_HOME` when set, one reading per filesystem, network and `tmpfs` paths other than the working directory skipped), and how many more heavy jobs it can take; on each filesystem a job needs a system reserve of min(30 GiB, 15 %) plus min(20 GiB, 20 %) per job, live holders included, and the tightest one binds; JSON `disk` is the tightest, `disks` lists all |
| `waypost capacity --disk [<reserve>,<share>\|default]` | the owner's disk floor in GB for heavy-work admission, instead of the default reserve and share; no value shows it; raising works from anywhere, lowering only from the owner's own terminal with no harness detected, after a [y/N] |
| `waypost run --heavy [--wait <Ns\|Nm>] [--beside-agents] -- <cmd…>` | the rule: heavy work (a build, a full test suite, a simulator/emulator boot, a whole-disk scan, a background agent that builds or tests) always runs through this, never directly; refused = exit 75 (`waypost prompt heavy`). The job sees its own slot as `WAYPOST_HEAVY_SLOT`; while another job is live, `brief` and `status` name it and `waypost team` starts no peer (`heavy-job-live`) unless the owner allows it with `WAYPOST_BESIDE_HEAVY=1`; in the other order, a job is refused while `waypost team` peers run (`agents live`; `capacity` lists them) unless the owner passes `--beside-agents` |
| `waypost status`, `waypost help` | summary and full help |

## Additional commands

| Command | What it does |
|---|---|
| `waypost bind <vault>` | bind a vault and scaffold the layout (`--layout`, `--lang`, `--force`, `--self-install off\|on`) |
| `waypost scaffold` | create any missing layout folders and index READMEs |
| `waypost tokens` | offline token evidence: Claude by default, separate native Codex spans with `--harness codex`; long one-line `--sessions` lists share an id/role/observed-tokens header when shorter |

## Option notes

- `waypost brief`: session-start orientation packet (`--full` for the descent tutorial); installs the running harness's roles when they are missing (`--no-install` to only read; `"self_install": "off"` in the vault policy for every clone)
- `waypost ready [--all]`: planned, unblocked, unclaimed stories with the claim command (WP-15); a story whose spec is not `active` or whose spec's ADR is not `accepted` is blocked
- `waypost status`: bind summary, live sessions, role state
- `waypost doctor --memory`: read-only; runs in any directory, bound or not, and answers only for Claude Code's auto Memory of the project root (`--memory --fix` is refused, exit 2). The first line of stdout is always `memory: exists <dir>`, `memory: absent <dir>` (create it there), `memory: overridden — <source>` or `memory: off — <source>`; with the last two there is no usable path and nothing is read or written. The state follows Claude Code's order: a settings `env` switch (`CLAUDE_CODE_DISABLE_AUTO_MEMORY`, later files and the legacy `~/.claude.json` `env` below them), the same switch in this process (towards `off` only), `autoMemoryEnabled: false`, then a source that moves Memory (`CLAUDE_CONFIG_DIR` other than `~/.claude`, `CLAUDE_CODE_PROJECT_DIR_NAME`, `CLAUDE_COWORK_MEMORY_PATH_OVERRIDE`, any `CLAUDE_CODE_REMOTE_MEMORY_DIR`, a valid `autoMemoryDirectory`; the variables from this process or from the `env` of `~/.claude/settings.json` and `~/.claude.json`, never a project's) is reported, not followed. A settings file that exists but is not strict JSON gives `off — <file> unreadable`. Findings: `issue` (exit 1) for an index over Claude Code's limit (characters after trim, or lines) and a pointer to a missing topic; `warn` for an index over 80 % of the limit and a topic over 50 000 characters; `info` for the longest pointer lines, topics with no pointer, a `MEMORY.md` under the older `/` → `-` key, limits unknown (no `memory` field in the harness record), and `CLAUDE_CODE_SIMPLE`, `_SAFE_MODE`, `_REMOTE` when true. `--json` prints `{state, dir, source, findings}` and exits 0. Not visible to it: `--settings`, `--setting-sources`, session toggles, and managed, flag and server-side settings.

The commit protocol is ADR-0006; presence and leases follow ADR-0007.
