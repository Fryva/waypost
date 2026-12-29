# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `waypost commit` keeps protected zones (the same ADR as `scope` below, proposed): where an ADR holds `protect`, or the audit's pin has landed, the commit is judged before it is made, and a change of a protected path without a story the zone allows is refused with exit 4, `--dry-run` as well; the index stays as it was, and `--force` opens no zone. The story is `--story`, else the one the session claims, so there a claim puts `Waypost-Story` on every commit; a claim on a story that is done, that a team works on, or that the vault does not have is left out, and the commit says so. A `Waypost-*` trailer written by hand in the message is refused. The commit is compared with what was judged once it is made: one that a hook changed is judged again and, when refused, stays with exit 4. A protected path put back as the base has it passes, with a warning that names the commits it undoes unless the story is one the zone allows. A check that cannot run warns and lets the commit through. A `proposed` ADR refuses nothing; the commit says what it would refuse. A project with neither `protect` nor the pin commits as before, about 0.3 s slower.

- `waypost merge` is judged the same way. A refusal leaves the merge in progress and prints the `git restore` command that puts the refused paths, and no others, back as the base has them; `waypost commit` then finishes the merge. A file that the owner signed is not among them, and a path that only the index changed, which another session may have staged, gets a command of its own that leaves its text in the working tree. `git merge --abort` is never suggested, since it would also reset what other sessions staged.

- A story can say which paths it means to touch, and why (ADR "A story's scope and protected zones: a reminder at every entry, a refusal at commit", proposed): `waypost story scope add <story> --touches <path> [--touches <path>]… --why "<text>"` previews the one line it changes in the story's frontmatter and writes it with `--write`. `waypost doctor` reports a `scope` it cannot read, one in block form included, and a `why` that is missing, over 160 characters or holds a character a screen may hide. A `scope:` the project keeps for itself is one note for all its stories, and a project without the field sees no change.

- `waypost scope check [--story <story>] <path…>` (the same ADR, proposed): before an edit, whether each path is free, allowed to the story (with the zone that allows it), outside the story's `scope` or protected by an ADR's zone, with the ADR's reason and whom it allows; exit 0, 3 (some outside) or 4 (some protected). The story is the one the session claims unless `--story` names another. `waypost scope audit --range <base>..<head>` runs the scope rule over commits already made and exits 4 when it refuses. With `--keys <file> --repository <id>` an owner's approval or fence commit counts only when a key of that `allowed_signers` file signed it for the repository with that id; without it, by its form alone. A list with no key or with a line of another form is exit 2; a signature that names a listed key and does not verify is exit 1, neither passed nor refused. Under a refusal the audit names a commit that a squash has put on the base already, with the commands that carry the later ones to a new branch. In what these commands and `waypost commit` print, a `why` and any name that is not plain stand between quotes that nothing inside them can end, and a `why` is cut at 160 characters (WP-26).

- `waypost doctor` checks protected zones, the `protect` of an ADR (the same ADR, proposed): one the scope rule could not read, a `why` it could not show, an `allow` that names no epic and no story, and, against the files git tracks, an entry that covers none or lies inside a submodule, two paths a disk may take for one, an `allow` over the audit's own zone, a vault or an ADR the project's checkout does not track, and a path that is not valid UTF-8. The first two are issues at any status, the third once the ADR is accepted; what git shows is a warning. An ADR the disk will not let it read is a warning; otherwise a project with neither `protect` nor the audit's pin sees no change and no git process.

- `waypost setup --projects` (ADR "Existing projects are offered Waypost after install, never connected without the owner's yes", accepted): lists the git projects on this computer that do not use Waypost — from Claude Code's, Codex's and OpenCode's own project lists, whichever exist, and the folders beside them — and connects all, none or the ones the owner picks; under a harness only with `--yes --reason "<who agreed, when>"`. Bare `waypost`, `brief` and the end of `setup` remind in one line until it is answered (`WAYPOST_NO_OFFER=1` hides it). Every command that finds no vault now says how the project stands: not connected yet and the owner has to agree, declined (a plain `waypost setup` by an agent is then refused), or a fresh clone that only lacks its binding.

- `waypost ask` and `waypost inbox` (ADR "Find and ask", stage 2): a session that cannot commit leaves the holder a message — `waypost ask <session> -m "<text>" [--path <p>]… [--story <id>] [--release]`, or `--path <p>` alone for whoever holds a lease on it — and the holder sees one line at the end of its next working command, reads it with `waypost inbox` and answers with `waypost ask --reply-to <id>`. Messages are bounded, escaped, not authenticated and never acted on by Waypost. The refusals of `waypost lease` and `waypost commit`, a claimed story and another session's merge print the `ask` line to use. `waypost sessions --prune` removes the inboxes of sessions long gone.

- `waypost who <path…>` (ADR "Find and ask", stage 1): who holds a path — exact, directory and nested leases, across the vault boundary — with the holder's liveness, the lease's age and the working tree it is in (`this tree`, `this tree (via <host>)`, a sibling or removed worktree), and who else worked here in the last 24 h. It does not beat. Presence records and leases now carry `git_dir`. The refusals of `waypost lease` and `waypost commit`, and `waypost brief`, name the next command (WP-15).

- `waypost doctor --memory` reports a lost Memory index (ADR "Project Memory at scale: pointers grouped in one index, volume reduced by the owner", accepted): `memory-index-lost`, an `issue` (exit 1), for `MEMORY.md` absent beside at least 10 topics, fewer than 10 % of at least 10 topics pointed, or — when the Memory directory is itself a git work tree — at least 5 fewer pointers than `MEMORY.md` at its `HEAD` or `HEAD`'s `Format:` line gone. `HEAD` is only read (`git --no-optional-locks show`); any git failure is silent. In a live run an OpenCode session had replaced a 294-pointer index with a 321-byte one and doctor exited 0. More than half of the topics with no pointer is now a `warn`; a part `<name>--NN-*.md` counts as pointed when `<name>.md` is pointed and links it within its first 20 000 characters; both size findings end with a sentence for the owner.

### Changed

- The reviewer role checks a story's diff against protected zones and the story's `scope` with `waypost scope check`, and commits already made with `waypost scope audit`: a protected path is a blocker, one outside the scope is either added to it or creep. Run `waypost agents install` to renew the installed copies.

- `waypost prompt heavy` says a full test run goes to the end: `cargo test --no-fail-fast`, `./gradlew test --continue`, so one red test does not hide the suites after it and cost another full run.

- A span of time is read the same way wherever one is typed: `run --heavy --wait`, `--stall` and `--max-time`, `capacity --stall`, `WAYPOST_HEAVY_WAIT` and `sessions --older-than` take `90s`, `30m`, `2h`, `1.5h`, `1h30m`, `1d` and the words (`2 hours`). `run --heavy` knew only whole seconds and minutes, so agents kept passing `--wait 2h` and nothing was started. A number with no unit is still refused, never guessed, and a refusal now prints a whole command that works. A `--stall` longer than the standing value stays the owner's in any unit. `--max-time 0s` is refused, where it killed the job at once, and `capacity --stall=<dur>`, which was ignored without a word, is read (WP-18).

### Fixed

- Several co-authors in `WAYPOST_COAUTHOR`, a line each, are a trailer each.

- `waypost merge` records `--story` and `--task`, which it used to drop without a word; a story it does not know, or one another live session claims, is refused before the merge starts. A merge that stops, whatever the reason, names them in the `waypost commit` that finishes it. A merge that leaves this side as it was can be finished: it used to end in "nothing staged", with the merge still in progress.

- `waypost merge <ref> --dry-run` no longer merges. The option was ignored without a word and a real merge was made; now it prints the message and the files, or what would stop the merge (conflicts, a change here that git would overwrite, a lease; a protected path with exit 4, the rest with 1), and changes neither the files nor the index (git 2.38 or later; an older one is told so, and nothing is merged). Any option `waypost merge` does not take, and a second ref, is refused before the merge, and `--force` now reaches the commit of the merge.

- `waypost capacity` no longer answers "can start" when it could not read who holds the heavy slots. Out of file descriptors (`ENFILE`, `EMFILE`) it took an unread slot table for an empty one and said "can start 1" beside a running job. It now says `can start 0` with the reason, for the `waypost team` peers too; `--json` carries the same `reason`, and what was not read is `null` there (`holders` and `holders_live`, or `agents_live`). While the slot table cannot be read a `waypost team` peer does not start (`heavy-jobs-unread`), not even with `WAYPOST_BESIDE_HEAVY=1`, and `brief` and `status` say the table could not be read, where silence means no heavy job (WP-18).

- A `waypost team` start that fails after its peer was spawned closes its managed operation once the peer is proved stopped: a Codex that rejects `thread/start`, an OpenCode server that fails its health check. So does a Codex tool surface whose model is not in `models_cache.json`, where nothing is spawned. The caller sees the failure's own code instead of `owned-runtime-stop-unconfirmed`, and a later stop of the epoch, an automatic handover included, is no longer blocked. A peer whose stop is not confirmed still leaves its operation open, on Windows every one that was spawned, and so does an operation left open by an earlier version (WP-20).

- On macOS a moved clock no longer frees the slot of a running heavy job. A record was tied to the boot by `kern.boottime`, compared to the second, and that value moves: it read four values within one boot of one Mac. After a move `waypost capacity` answered "can start", the next `run --heavy` deleted the running job's record and started beside it, a machine lock could be taken from its owner, and a run budget counted a live reservation as free. `kern.bootsessionuuid` now identifies the boot, and a boot time alone no longer deletes a record. An older Waypost on the same Mac still does: update every copy (WP-18).

- `waypost capacity`, `brief` and `status` see live heavy jobs from inside a macOS sandbox that hides the boot time, as Codex's does. They read none, and `capacity` answered "can start" beside a running job (WP-18).

- Stopping a `waypost team` peer that never started no longer signals waypost's own process group. A stop in the same tick as the failed spawn (a Claude Code peer with `claude` missing from PATH, a managed OpenCode server with no file descriptors left) sent SIGTERM to a pid that was never set, normally 0: waypost itself and every process that shared its group. Now nothing is signalled, and the peer is reported stopped once Node closes the failed child. Windows was not affected (WP-20).

- A `waypost team` start refused beside a heavy job no longer leaves its managed operation open for good. Nothing had been started, but the caller saw `owned-runtime-stop-unconfirmed`, and every later stop of that epoch failed, an automatic handover included. The operation now closes and the caller sees the refusal itself (`heavy-job-live`), the model inventory's record included. An operation left open by an earlier version stays open (WP-20).

- waypost survives a `spawn` that finds no file descriptors left (EMFILE, ENFILE). Node then returns a child without `stdin`, `stdout` and `stderr`, and the code threw "Cannot read properties of undefined (reading 'on')"; a team MCP call, a handoff command or capture and the Claude Code and Codex model inventories also ended waypost on the later `error` event. Each now fails with the error it already had for a failed start, and such a `waypost team` start closes its managed operation (WP-20).

- `waypost commit` keeps its trailers after a message whose last paragraph begins with an indented line, or one with blank lines on top: git took the `Waypost-*` lines for prose there, so `waypost log` found neither session nor story. A message of nothing but blanks is refused (WP-26).

- `waypost commit --all` and `waypost commit -- <paths>` work with `GIT_LITERAL_PATHSPECS` set, where git refused both; the paths you name are still read literally. A commit that names files already removed with `git rm` or `git mv` asks git once, not four times for each, and a list of names over 1 MiB is no longer cut short before the lease check (WP-26).

- `waypost log`, `waypost brief` and `waypost diff-refs` read a history with signed commits when git's `log.showSignature` is on: `waypost log` crashed, and the others took git's report on the signature for data (WP-26).

- `waypost sessions` refuses an option or a word it does not know. `waypost sessions --release --session foo` exited 0 and dropped the caller's own claim, `--end --session foo` ended the caller's own session, and `--prune --older-than=6h` pruned at the default 24 h. `--claim` together with `--release` or `--end` is refused too: it left the caller with no claim (WP-15).

- `waypost team create <story> --id <team>` takes `--id` for the team only. It was read as the session too, so the command refused the lead's own claimed story with `foreign-story-claim-requires-handoff` and recorded a live session named after the team; a team named after the session that holds the story passed that refusal (WP-15).

- Every command refuses `--id` without an id after it: nothing, an empty value or an option in its place, and `--id=<id>`, which nothing read. With `SID` empty, `waypost sessions --release --id $SID` dropped the caller's own claim, `--end` ended its session, and an option that followed was recorded as a live session of that name. The refusal comes before anything is recorded (WP-15).

- `waypost lease --id $SID --json <path>` with `SID` empty took `--json` for the session id, exited 0 and leased the path to a session of that name, which then refused the caller's own commit. An option where `--id` expects a session is now refused (WP-15).

- `waypost lease <path> --json` exits 1 when a path is refused, as the text form does; it exited 0, so a script took the path for leased. `waypost lease` refuses an option it does not know: `waypost lease --harness codex` leased a file named `codex`. A path that starts with `-` is written `./-name`, or goes after `--` (WP-15).

- Launching from another directory no longer hides a full or unreadable project disk from heavy-work admission, when the project root is known (`WAYPOST_PROJECT_DIR`, `CLAUDE_PROJECT_DIR` or `--project <dir>`): `waypost capacity` and `run --heavy` read that disk too, network and shared drives included, and refuse when it cannot be read. On Windows a mapped drive whose `statfs` fails is read through `System.IO.DriveInfo`, so a project on `Y:` is no longer refused with "free space unknown"; a `\\server\share` path, or one behind a link to a share, still is: open the project by its drive letter. Such a refusal names the path and says not to launch from elsewhere. With none of the three set, as in the shell Claude Code gives an agent, a launch from a directory in no project reads the project of this harness session's last Waypost command: every command of a session, lookups included, leaves that root in the machine state directory for 24 hours. The owner's `capacity --disk` setting and `WAYPOST_DISK_SHARE_GB` now hold for the project's disk uncapped, as they do for the working directory's.

- `waypost lease` reads flags in any position. `waypost lease --force <path>` ran `lease list` and exited 0, so the caller took the path for leased; `waypost lease a.ts --id foo` also leased a file named `foo`, and `waypost lease release --id foo` looked for that file and released nothing. `--id` without a session id is refused, so an empty variable cannot release the caller's own leases. A path after a bare `--` is now literal here too, as `waypost help` says; `waypost lease --json` with no path still lists (WP-15).

- Two sessions whose ids share their first 40 characters no longer write one lease file for one path, where `waypost lease --force` replaced the other session's record. The file name of a longer id now ends in a hash of the whole id; an id of 40 characters or fewer keeps the name it had, and a lease written under the old name is still read, released and taken over (WP-15).

- `waypost run --heavy --wait` no longer dies when the machine is out of file descriptors for a moment. `ENFILE` or `EMFILE` while claiming a slot is now "not now": the wait names it, goes on polling and exits 75 at its deadline; without `--wait` it is a refusal with exit 75 instead of a raw error. Any other error still ends the command. The machine-wide lock is no longer left behind in that state, where it refused every other session for up to five minutes: a claim that fails after creating the lock removes it, and the removal needs no descriptor of its own (WP-18).

- A live heavy job no longer loses its slot because another command ran out of file descriptors. When `sysctl` could not be spawned the boot identity fell back to a time estimate, every record then read as one from another boot, and the next claim deleted the live holder's record or broke a live lock and started a second job beside it; a failed probe now proves nothing, and the process, the uptime and the 24-hour cap decide. A slot, a holder's record or a `waypost team` peer that cannot be read for lack of descriptors refuses the claim ("not now", as above) instead of counting as free (WP-18).

- One session is one id everywhere. An exported `WAYPOST_SESSION_ID` such as `dev:1` was used as it is by presence and leases and rewritten by `sessions` and `commit`, so a session's own lease refused its own commit; a long id lost its worktree tag the same way. An exported id outside `[A-Za-z0-9_.-]`, or longer than 64 characters (55 in a linked worktree), therefore changes once with this version, and a lease taken under the old spelling is someone else's until it goes quiet; where the rewriting would lose letters or a tail, the id ends in a short hash of the original, so two sessions never become one. A native team peer and the managed OpenCode server no longer run `waypost` under the lead's id.

- In a project with no `AGENTS.md`, the routing block for Codex went into `.codex/AGENTS.md`, which Codex does not read (its source collects `AGENTS.md` from the project root down); it now creates `AGENTS.md`. `brief` under Codex, `setup` and `agents register` write it in a project set up earlier; `agents unregister` removes the block from the old file. An `AGENTS.md` that holds only Waypost's block now points at the project's `CLAUDE.md`, which OpenCode skips once an `AGENTS.md` exists.

- `waypost setup` ignored words it did not know and connected the current project; it now refuses them before writing anything.

- In a worktree git refuses over its owner (`dubious ownership`, as on Windows for a repository on a network share) every command that said `no bound vault — run waypost bind`, or `waypost setup`, now gives git's reason and the `safe.directory` command git suggests. The binding was there all along; only git could name the main worktree that holds it. `waypost bind` and `waypost setup` (`--dry-run` too) refuse there and write nothing: the separate binding they used to write stopped the worktree from inheriting the main one for good.

- `waypost commit` refuses a path, or an option it does not know, placed before `--` (or with no `--` at all) instead of ignoring it and committing the whole index. PowerShell drops a bare `--` when it calls the npm `.ps1` shim, which turned `waypost commit -m x -- a.md` into a commit of everything another session had staged; the refusal says to quote it, `'--'` (WP-15).

- `waypost commit -- <paths>` commits only those paths. It used to stage them and then commit the whole index, so whatever another session had staged in a shared checkout entered this commit under this session's trailers; it now stays staged and is named. A merge, cherry-pick or revert left in progress in the working tree is no longer completed by another session's commit: `waypost merge` records who started it, and `waypost commit` refuses everyone else before staging anything while that session is still there; a merge, cherry-pick, revert, rebase or `git am` with no recorded starter is refused while another live session works in the same working tree (a linked worktree nested in the checkout is not the same tree). A rename with only one side named is refused; a path already staged as deleted can be named beside others; an ignored path stops the commit; `waypost merge` of a branch already merged commits nothing. The merge-in-progress check finds `MERGE_HEAD` in a linked worktree too (WP-15).

- A `waypost` command run under a live session's id from another process — a wrapper such as `make` or a git hook, a child CLI that inherited the session variable, `waypost run --heavy -- <cli>` — no longer ends that session. Its presence record used to name only the process that beat last, so once that process exited the holder read as ended while its harness still ran: its story claim disappeared and a third session could take its leases. The record now keeps the earlier processes still alive on this host beside the latest one and ends only when all of them are gone (WP-15).

- A refused `waypost commit` no longer leaves what it staged in the shared index. It used to run `git add` first and check afterwards, so a commit refused over another session's live lease, or for a rename named by one side, left those paths staged — for another session's plain `git commit` to take while this one waited. It now stages into a copy of the index, runs every waypost check there, and writes the real index only after they pass — under the team gate, so a held authority lock leaves it untouched as well. A sweep the real index refuses (`index.lock` held) is now a refusal rather than a commit of whatever the index held. A git hook that refuses the commit itself still leaves the named paths staged, as plain git does (WP-15).

- A lease on a vault file no longer refuses another session's lease or commit of a root file with the same relative name, and the reverse: `docs/vault/kanban.md` and a root `kanban.md` were both recorded as `kanban.md`, so the refusal named a holder who never touched the file. A lease now records its base (`vault`, `project` or `abs`). Where git says the filesystem ignores case (`core.ignorecase`), a lease on `readme.md` now covers `README.md`. A lease written before this change matches as it did (WP-15).

- `waypost doctor` reads a file named by an evidence anchor up to 32 MiB instead of 4 MiB, and a file over the bound is now reported as unchecked — a warning at any status — rather than as "names a file that does not resolve inside the project", an issue for a done story. A project's 4.3 MiB Rust `lib.rs` turned two valid anchors into two doctor issues although the file was there and held both tests (WP-16).

## [0.17.0] — 2026-11-19

### Added

- Heavy work is admitted against free disk space too (ADR "Disk space for heavy work", proposed): `waypost capacity` and `run --heavy` keep a system reserve, the smaller of 30 GiB and 15 % of the filesystem holding the working directory, and on top of it a share per job, the smaller of 20 GiB and 20 %, one share per live holder (a 460 GB disk: 50 GB free for the first job, 70 GB for a second); they refuse with `disk: <free> GB free, a heavy job needs <N> GB free (…)`. `WAYPOST_DISK_SHARE_GB` can only raise the share. A disk refusal of `run --heavy` runs the automatic cleanup once and asks again; `waypost clean`, `size --global` and `setup --audit` are never refused for disk. `capacity` prints the disk figure, and `--json` carries `disk`. `waypost capacity --disk <reserve>,<share>` sets the reserve and the share in GB for this machine (`default` returns to the defaults, no value shows them); raising works from anywhere, lowering only from the owner's own terminal with no harness detected, after a [y/N].
- The automatic cleanup at the end of `run --heavy` treats a repository as one project (ADR "Disk space for heavy work", Decision 2): after the job's own tree it walks every other work tree of the repository (`git worktree list`), the main one included, under the same rules and the same 60 s deadline (also on a disk refusal); a GB limit counts all trees together, and idle output is picked oldest first across them. A tree that is missing or prunable, on another filesystem than the git directory, protected, not on local storage, held by a heavy job, where a live session works, or under a live session that holds a lease is skipped; the other trees' walks leave a third of the time for the renames; the log record's `trees` names each one walked or skipped and why. Worktrees, their sources and branches are never touched.
- Story evidence can name a test by an anchor instead of a line number: `<path>#"<literal>"`, a project-relative path (no spaces) and text that occurs in the file — normally the test's title or a prefix of it. It survives insertions above the test and works in any language. `waypost doctor` checks every anchor outside fenced blocks and HTML comments (`evidence-anchor`): a missing file or a literal the file no longer contains is an issue for an in-progress or done artifact and a warning otherwise. The story templates, the story prompt, the `waypost-story` skill and the reviewer role name the anchor for tests; `file:line` stays legal and unchecked.
- `waypost commit --task <id>` writes a `Waypost-Task: <id>` trailer for an external tracker's task id (YouTrack, Jira, Linear…), with or without a vault; it is never looked up, only checked for shape, and may repeat. `waypost log --task <id>` matches it exactly and shows it; `--json` carries `tasks`. `--story` still rejects an id the vault does not know (ADR-0006). An older CLI ignores `--task` silently.
- `waypost doctor --vault <path>` checks a vault with no binding, so CI on a fresh clone needs no `waypost bind`; the generators behind the kanban, graph and code-map checks see the same vault, so a stale view still fails. A path that is not a directory, or holds none of the layout's folders, is an issue. The layout is `engineering` and the language English unless a binding says otherwise, so a non-English vault checked with no binding reports its views as stale (red, not a false green).
- `"self_install": "off"` in `<vault>/.projectstore.json` stops `waypost brief` from installing roles, skills and the routing block in every clone; `waypost bind <vault> --self-install off` writes it and `on` removes it, keeping the other policy keys (a policy file that is not valid JSON is refused, not overwritten). With it off, `doctor` and `next` stop advising role installation; explicit `agents install`/`register`/`skills install` and `setup` still install. An unreadable policy file means "do not install"; a value other than on/off is a doctor warning.

### Changed

- Inside a git repository presence and leases are written and read only in the git common dir (ADR-0010 addendum, 2026-11-06). 0.15.0 and 0.16.0 also wrote and read `<vault>/.projectstore/{presence,leases}` so that an older peer kept seeing new sessions; that window is over. `waypost sessions --prune` sweeps the old place: a copy of a record in the git common dir goes at once, any other record once its own timestamp is past the prune threshold (24h, `--older-than` lowers it), never a presence record whose harness process still runs on this host nor that session's leases, and nothing at all when `coordination_dir` names the vault's own `.projectstore` under another spelling; emptied directories are removed, and the stale-record hint of `waypost sessions` counts them. `--end` and `waypost lease release` still remove the session's own old copy. The legacy session registry `.projectstore/sessions/` is untouched. A peer on 0.14 or earlier and this version no longer see each other.
- Build output must now be idle for 1 day, not 7, before the cleanup limit removes it automatically and before `waypost clean` calls a project item `should` (owner's decision, 2026-11-06). On 2026-11-06 the 7-day rule had kept a 20 GB limit from removing anything from a 99 GB project.
- With a cleanup limit set, `waypost clean`'s plan says what the limit would take now: a `limit` line under `root` (how many items and GB, or "would take nothing now") and `<- limit` on each such item; `--json` carries the active `limit` (null without one). No line without a limit or with `off`. The automatic cleanup at the end of `waypost run --heavy` now bounds every git call by its 60 s deadline, including the ignored/tracked check after the walk and the re-check before each rename, and a run whose git calls were cut by the deadline is reported as stopped by it rather than as having nothing to do.
- The dispatcher itself no longer links the team code; `story --write` loads it lazily. A syntax error in team work in progress can no longer break `run --heavy`, `capacity`, `size`, `clean`, `profile`, `help` or `version`; commands that run `doctor`, `reconcile`, `sessions`, `commit`, `brief`, `ready` or `status` still load it in their own process. The CLI entry moved to `bin/waypost.mjs` so extension-based tools (a code index) see it; `bin/waypost` stays as a small shim, and every path that invokes it is unchanged.
- Waypost keeps its machine state (heavy-work slots, the run budget, the cleanup limit, the machine profile) in `~/.local/state/waypost` on every OS, found from the home directory alone. On Windows the old `%LOCALAPPDATA%\Waypost` was one directory per packaged harness — the Claude and Codex apps each saw a private copy — so the "machine-wide" heavy-work slot and the run budget were not machine-wide; and a GUI app never saw a shell's `XDG_STATE_HOME`. The first command after upgrading moves whatever earlier versions left behind, from every old location; a run budget that is still in an old location refuses live runs until it has moved, and one found with two different contents refuses until the owner sets it again. Slot records an older Waypost still holds keep counting for this release (one way only: an older Waypost does not see a holder in the new location). A run budget's old copy is overwritten with a marker an older Waypost refuses, so a process still running the old code stops live runs instead of reading "no budget". A GUI app that never saw `XDG_STATE_HOME` cannot see a budget left there until a command run from a shell moves it. Inside a packaged Windows app (MSIX) the old `%LOCALAPPDATA%\Waypost` shows that app's own copy first, so a budget set from a terminal with an older version can stay hidden from it: run one waypost command from a terminal to finish the move. After upgrading, restart long-running Waypost processes (a team MCP server, a `team watch` loop) on every machine: one whose budget moved refuses with `run-budget-invalid`, and one that had no budget never sees a budget set afterwards.

### Fixed

- A `git cherry-pick` or `git rebase` of several commits that touch the vault's derived views no longer stops partway with "Your local changes … would be overwritten by merge" (WP-15). The merge driver regenerated the view by writing it into the worktree in the middle of the sequence, and the board it built came from the vault as it was before the merge, so it missed the commit being applied. The driver now writes only the result git asked for: `kanban.md`, `graph.md` and `code-map.md` keep our side; a layout folder's index README keeps our table and merges the prose around it three-way (a prose conflict is left with markers); any other README merges as plain text, as git would without the driver — and any README under the vault is no longer taken for a view. `waypost merge`, `waypost commit` and `waypost reconcile --write` re-derive the views, `waypost doctor` reports a stale board, code map or folder index as an issue (a folder index whose table differs from what reconcile would write was at most a warning before), and `waypost commit -- <paths>` says when a view it rewrote is not among the paths. A commit that changed only derived views becomes empty in a sequence: `git cherry-pick --skip`. The `git -c merge.waypost-derived.driver=true …` workaround is no longer needed.
- `waypost team` no longer starts peers beside a live heavy job, and `waypost brief` and `waypost status` name one (command, host, since) — nothing when there is none. A peer start is refused with `heavy-job-live` naming the job; the owner's go-ahead is `WAYPOST_BESIDE_HEAVY=1`. `waypost run --heavy` exports its slot id to the job as `WAYPOST_HEAVY_SLOT`, so what the job starts itself is not taken for something beside it.
- `waypost run --heavy` keeps the wrapped command's exit status even when the background deleter cannot be started at all. A failed spawn (the node binary moved mid-run, the machine out of processes or descriptors) arrives as an asynchronous `'error'` event, and with no listener it was an uncaught exception: the wrapper died with code 1 and the command's own status was lost. The event is handled now, a deleter that never started is logged with no pid, and whatever was already renamed stays in `waypost-removing/` for the next `waypost clean` to adopt. The same spawn is used by `waypost clean`'s own purge of leftovers.
- A live heavy job whose working directory is the filesystem root no longer fails to block the automatic cleanup of projects beneath it: `/` compared as `"//"` and so counted as an ancestor of nothing. The same comparison decides whether two sessions share a checkout.
- `waypost commit`, `story plan` and `story close` work from a second machine that sees the checkout over a share (a VM on the host's disk), as long as no team was ever created: an empty team-authority directory the host left on its local disk no longer refuses as `authority-nonlocal`. One that holds a team still does.
- On Linux under a systemd user manager, `waypost run --heavy` starts the job in a scope of its own (`systemd-run --user --scope`). A kernel out-of-memory kill no longer takes the harness down with the job: systemd stops the unit the killed process sat in, and that used to be the harness's own. 0.15.0 said `oom_score_adj` alone did this; it did not. Only the job gets `oom_score_adj` 1000 now — the wrapper, which stays in the harness's unit, goes back to its own value, so it is never the victim instead. The slot record names the job's pid, so a job that outlives a killed wrapper keeps its slot; a command that is not on `PATH` still exits 127. Without a user manager the job runs as before. systemd-oomd, which kills whole cgroups, is not covered.
- `waypost tokens` prices the Claude 5.5 generation (`claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`), including the 5% cache-read fraction Opus and Sonnet 5.5 use. The table was a 2026-09-03 snapshot, and a model it does not know prices at $0 behind a `⚠ unpriced models` warning — so once a machine's transcripts moved to 5.5, the cost column, `cost/run`, the cost-ordered bucket list and `vault share: cost …%` all read zero. Haiku 5.5's higher >100k-prompt tier, Fast mode and US-only inference are documented blind spots, priced at the standard global rate. A message Claude Code synthesizes itself (`"model": "<synthetic>"`, every usage counter zero) is no longer counted as a request nor reported as an unpriced model, so that warning now means a real price gap.

## [0.16.0] — 2026-10-12

### Added

- `waypost team budget set|status|clear`: the owner's token budget for live runs, one per machine across teams and projects, with caps per counter schema and an optional raw total. The Host refuses a native call that would pass a cap (`run-budget-exhausted`) before the endpoint starts, and refuses native calls it cannot count while a budget exists. An admission cap, not a hard limit; spending is derived from the team ledgers. See `docs/team-coordination.md`.
- `waypost commit` writes a `Waypost-OS: <platform>-<major>` trailer (e.g. `darwin-27`), and `waypost log` shows it, carries `os` in `--json` and filters with `--os <darwin|linux|win32>`.
- `waypost brief` lists vault commits by others since your own last commit (by `user.email`; up to five, then a count), and `--json` carries them as `vault_changes`. It keeps no state: the reference point is git history.

### Changed

- The package description and README now say what Waypost covers today: project memory, one source of rules, several tools working together, and the machine's resources (`capacity`, `run --heavy`, `clean --limit`).
- A version tag also creates a GitHub Release, with this changelog's section as its notes.

### Fixed

- A team operation that closed itself while the Host asked it to stop is no longer reported as an unconfirmed stop: a failed stop request re-checks the operation's closure proof.

## [0.15.0] — 2026-10-11

### Added
- `waypost launcher [--write]`: the command on `PATH`, when it is npm's symlink
  into a checkout that another operating system edits. Every save from a system
  without an executable bit (a Windows VM over a network share) writes
  `bin/waypost` back without one, and `waypost` answers "permission denied"
  until someone runs `chmod` again — `core.fileMode=false`, which such a
  checkout needs anyway, means git never restores it. The command reports the
  setup (`none` / `exposed` / `broken`); `--write` replaces the symlinks with
  node shims that do not need the bit, touching only symlinks that resolve to
  this checkout. `doctor` warns while the setup is exposed and reports an issue
  once it is broken; it never repairs it, because the repair writes into a
  directory on `PATH`. Runbook: `ops/run-waypost-from-a-checkout-another-operating-system-edits.md`.
- Decisions that check themselves (ADR-0011): an ADR may carry `guards`
  (`forbid`/`require` regexes over `in`/`not_in` globs, with a mandatory
  `why`); `doctor` evaluates them over the project's files — issue for an
  accepted decision, "would fail" for a proposed one — and names the file and
  line; a `check` guard names the project's fitness command and is never
  executed. `draft adr --write` records `drafted_by`; the ADR templates carry
  both fields.
- Ready work: a story may declare `blocked_by: ["<epic>/<stem>", …]`;
  `waypost ready` lists stories that are planned, unblocked and unclaimed
  with the command that claims each, `--all` says why the rest are not;
  `waypost next` ranks the first three ready stories above warnings; the
  board tags blocked stories `#blocked`; `doctor` reports a `blocked_by`
  that names no story, a dependency cycle, block-form `blocked_by`, and two
  ADRs sharing one number.
- Disk hygiene, first slice (WP-17, ADR "Disk hygiene by discovery"):
  `waypost size` measures a project's build artifacts (`--project`) and the
  machine's tool caches (`--global`), read-only, with `--budget` for a
  bounded run. What counts as a tool's output or cache is data:
  `toolchains/*.json`, one file per tool, with per-OS paths, the evidence
  behind each (`verified` only where measured) and whether it is
  regenerable. A project's own `.waypost/toolchains/` entries are data only:
  they never run anything and never reach outside the project.
  `docs/toolchains.md` describes the format.
- Heavy work sized to the machine, first slice (WP-18, ADR "Heavy work sized
  to the machine"): `waypost capacity` measures the machine's real free
  resources on every call, and says how many more heavy jobs it can take,
  with the reason when none. It measures:
  - cores, capped by a cgroup CPU quota;
  - load, from a CPU sample on Windows;
  - memory available to new work, by each OS's own measure:
    `vm_stat` pages by the kernel's pressure level on macOS, and
    `MemAvailable` capped by cgroup limits on Linux.

  The machine-wide slot that makes sessions queue behind this limit comes
  next.
- Heavy work sized to the machine, the slot (WP-18):
  `waypost run --heavy [--wait <Ns|Nm>] -- <argv…>` claims a slot shared by
  every session, harness and project on the machine.
  - The claim happens under an exclusive lock, so two jobs started in the
    same second cannot both pass the limit.
  - The command runs at lowered priority (nice +10, below-normal on
    Windows). Signals and the exit code pass through, and the slot is
    released on exit.
  - When the machine cannot take the job, it refuses at once with exit 75,
    the reason, and a retry line that pastes back. `--wait` retries until a
    deadline.
  - A holder is judged alive by boot identity and process start time (the
    image name on Windows), so a restart never leaves a stale slot behind.

  `waypost capacity` lists the holders. `waypost capacity --release <id>` is
  the recovery path; it refuses a live-looking holder unless `--force` is
  given.
- Heavy work sized to the machine, the rest of it (WP-18): the routing block
  `waypost agents register` installs (v2) now carries "Heavy work: `waypost
  run --heavy -- <cmd>`.", and `waypost prompt heavy` gives the full
  procedure. `npm test` runs through a small runner (`scripts/test.mjs`)
  that holds a slot and sizes `--test-concurrency` from `waypost capacity`;
  `WAYPOST_HEAVY_WAIT` waits for one instead of failing at once. `waypost
  size --global` holds a slot for the whole-disk scan the same way, exit 75
  when refused.
- Disk hygiene, discovery and the profile (WP-17): `waypost profile
  [--refresh] [--json]` builds and keeps the scheme of what waypost works
  with — which registry tools are present on `PATH`, where their caches
  really are, and the project's own ecosystems — asking each present tool
  first (its shipped `ask` argv, no shell, stdin closed, home directory as
  cwd, a 3s timeout), then falling back to the environment, then a per-OS
  default; every path carries its `source`. `ask` is now shipped for go,
  node/npm, python (pip/uv/poetry), yarn (classic and Berry), pnpm,
  Homebrew, conda, dotnet/NuGet, Deno, Bun, PHP/Composer and ccache — each
  with the command's own documentation and, where the tool documents one, a
  switch that keeps asking from reaching the network or checking for
  updates. `machine.<host>.json` lives in the machine state directory (per
  OS convention); `.waypost/state/project.<host>.json` is project-local; a
  profile is rebuilt when missing, older than 30 days, or on `--refresh`.
  `waypost setup` runs discovery under the same rule (`--dry-run` says
  whether each profile would be refreshed or kept), and a discovery failure
  is reported without stopping the rest of setup. Outside a project,
  `waypost profile` writes the machine profile only. The profile holds facts
  only — which tool, which registry item, the path and how it was found;
  `waypost size --global` measures a fresh profile's paths and takes `clean`,
  `regenerable` and the rest from the current registry, so a registry fix
  shows at once. Without a fresh profile it falls back to the registry's
  own defaults with a hint. The whole registry is resolved, so caches of
  tools not on `PATH` are still measured; only the tools found are asked.
  Discovery is a `PATH` stat plus a handful of short subprocess calls, not
  heavy work — it takes no machine-wide slot.
- Disk hygiene, classified cleanup (WP-17, ADR "Disk hygiene by discovery",
  Decisions 4–6, amended by "Cleanup to a machine-wide limit"): `waypost
  clean [--json]` classifies every project and machine item into
  `keep`/`should`/`can`, with its own reason and route. A project artifact
  holding a tracked file or a nested repository, leased by another session,
  or in use (touched in the last 10 minutes, or the registry's own process
  names running) is always `keep`; a generic name (`build`, `dist`, …) or a
  machine-wide cache/directory-of-versions (`manual`) never rises above
  `can`; everything else is `should` once idle past its `stale_days` (7 days
  for a project artifact, 30 for a machine cache). `waypost clean --apply
  <id…>|should` removes exactly those — `can` only by id, `keep` and manual
  always refused — re-checking each item's fresh git status, the live
  process table and leases right before touching it, one failure never
  stopping the rest. Consent: `--yes --reason "<who agreed, when>"`
  anywhere; a terminal with no harness detected asks `[y/N]` (60s, no
  otherwise, via the new `askYesNo` in `scripts/lib.mjs`); a harness or no
  terminal refuses and names `waypost prompt cleanup`. Removal itself runs
  the shipped `clean_argv` when the whole directory is the tool's own
  output, `git clean -X -d -f` for a confirmed-ignored directory, or
  waypost's own removal for a tag or a shipped match holding nothing
  tracked or nested — never a manual machine cache, and never a cache's own
  prose `clean` text. Every `--apply` is logged to `cleanup.<host>.jsonl`
  with the reason, every item's result, and the space freed per filesystem.
  `waypost setup`'s own last step audits the project (and the machine, when
  discovery just refreshed its profile) the same way and offers the same
  one `[y/N]` when there is something to remove; a slot refusal or any
  other audit failure is reported without stopping the rest of setup.
  `waypost prompt cleanup` is the procedure for an agent driving this.
- The machine-wide limit (WP-17, ADR "Cleanup to a machine-wide limit: set
  by the owner, idle artifacts oldest first"): `waypost clean --limit
  [<N>|free:<P>%|off]` sets a per-project GB ceiling or a disk-free-space
  floor for automatic cleanup, one setting per machine. With no value it
  prints the current setting, the last automatic outcome, and the choices.
  Setting a limit where none is set, tightening it, or switching between a
  GB limit and `free:` needs a person in their own terminal — no harness
  detected, by the whole ancestor process chain and every harness's own
  env markers (never `WAYPOST_HARNESS`/`WAYPOST_PROC`) — with a preview of
  what it would remove right now and a `[y/N]` (60s, no otherwise); `off`
  and loosening the limit work from anywhere, with the gate's own view
  still recorded. At the end of every `waypost run --heavy`, once the
  wrapped command has exited on its own (never after a signal), the
  automatic path renames idle, exactly-identified project output — never a
  generic name, an item holding a distributable package, or one marked
  `auto: false` (`.terraform`) — oldest first, only as many as bring the
  project back under its limit, only inside a local, non-shared git
  working tree with no other live heavy job overlapping it. Each renamed
  item moves into `<git common dir>/waypost-removing/` and is deleted by a
  detached, low-priority `waypost` process, so the run returns without
  waiting for a multi-gigabyte tree to actually vanish; any `waypost
  clean` first adopts whatever an interrupted run or a dead deleter left
  there. One 60s deadline covers the whole sweep; a short stderr report
  and one `cleanup.<host>.jsonl` log line (rotated at 1 MiB) cover every
  outcome, including why nothing could be freed. `waypost size --project`
  reports `waypost-removing/`'s own size; `waypost status`/`waypost brief`
  show the active setting and the last automatic outcome.
- Teams across harnesses and models (WP-20, **experimental**): `waypost team …`
  lets Claude Code, Codex and OpenCode work on one task under one leader, with
  an independent reviewer. Runbook: `docs/team-coordination.md`; spec
  `docs/vault/specs/cross-harness-team-coordination-protocol.md`; ADR
  "Model-aware teams across harness sessions with one authority and independent
  review". Checked by live runs on macOS (a three-harness team from
  calibration to a published commit, role loss, dependent and parallel works,
  a leader plan with a critic); not verified on Windows or Linux, and process
  closure on Windows is blocked.
  - An authority journal and a local Host: `team create|join|status|send|poll|ack`,
    `team host`, `team watch`. The authority replays its log from a
    byte-verified prefix and a new process starts from the locked snapshot
    instead of replaying everything. Cooperative MCP inboxes: `team-mcp` and
    `team-mcp-config` (preview, or `--write` for an absent project config).
  - Managed native endpoints for Claude Code, Codex and OpenCode (fresh,
    read-only, no tools; OpenCode on a private loopback server; closed only by
    the Host that opened them), with subscription token accounting and a quota
    handover of leadership (by measured rank in calibrated teams, to a listed
    alternate in owner-assigned ones).
  - Roles assigned by the owner (ADR "Owner-assigned team roles by default,
    with calibration as an optional check"): `waypost team roles <team>` lists
    participants with their observed identity, tool surface and binary status
    (`verified`, `not pinned`, `UNVERIFIED`); `--assign --coordinator a,b
    --reviewers c --executors d --reason "<why>" --yes` sets them in priority
    order. No calibration run is needed. Calibration of roles against a measured
    cohort (`docs/vault/specs/objective-native-configuration-calibration-for-protocol-roles.md`)
    stays an optional check, with advisory `--cohort` hints.
  - Codex runs under the evidence-bound tool surface `codex-no-exec-r1`
    (ADR "Harness tool surfaces bound by evidence instead of an empty tool
    list"), revised for 0.162.0-alpha.17.2. Claude Code is admitted only after
    a same-peer preflight (verified on 2.1.289, 2.1.294 and 2.1.296).
  - Protocol 2 work: the owner writes a manifest; the leader executes it and
    seals the patch on a private ref; the strongest independent critic reviews
    it; an approved work is published as one pinned commit on the team's
    private branch. The owner can revise a rejected work into a new
    generation. Work is labelled `owner-assigned-unmeasured` and its review
    `owner-assigned-review`, because nothing measures role strength. The
    top listed independent reviewer also audits the leadership.
  - Role lifecycle: a lost coordinator pauses the team and cancels unfinished
    work; a lost executor cancels its own work; a lost reviewer voids its
    unpublished approvals; on quota exhaustion the coordinator role passes to
    the listed alternate.
  - Several works at once when their paths do not overlap, and `depends_on`
    (1–3 works of a chain) with the tip rule: a dependent work starts from the
    commit of its last dependency.
  - Decomposition by the leader: `waypost team plan <team> --request --goal …
    --base SHA --scope …` asks the leader for a set of works; `team plan
    <team>` shows the proposal and `--install --plan-id ID --digest D --yes
    --reason "<why>"` installs it whole, including `depends_on` works, which
    the authority installs itself once their dependencies are integrated.
    `--critic` adds an optional independent review of the plan before install.

### Changed
- Coordination follows the repository (ADR-0010): inside a git repository,
  presence and leases now live in the git common dir (`.git/waypost/<vault>/`),
  which every worktree shares and `git clean` never touches, so two agents in
  two worktrees see each other's claims, leases and presence. A linked worktree
  inherits the main worktree's binding (`git worktree add` needs no setup), a
  session id that arrives from the environment is qualified per linked
  worktree, and `brief`/`sessions` name sibling worktrees instead of
  mistaking them for a shared checkout (the vault-offset signal is retired).
  Outside a repository the records stay in `<vault>/.projectstore/`;
  `coordination_dir` in the binding overrides both; `waypost storage` names
  the directory in use. For one minor version both places are written and
  read, so a peer on 0.14 keeps its protection. The legacy session registry
  stays in the vault (ADR-0004).
- `waypost log` counts commits without Waypost trailers over the latest N
  commits before applying `--story`/`--harness`/`--provider`, and still prints
  the count when a filter matches nothing; before, an untagged commit could
  never match a filter and the count was always 0 when it mattered.
- `waypost doctor --vault` with no usable vault is an issue (with the bind hint)
  and exit 1; before, a fresh clone printed "healthy" and exited 0. The repo's
  CI binds `docs/vault` and runs `doctor --vault` after `npm test`. The
  acceptance gate (`acceptance_gate: on` in the vault policy) is turned on for
  this repository's own vault as an example of the option; it is not on by
  default.

### Fixed
- Story plan/close now report failed claim/release writes instead of silently
  presenting a partially completed gate as coordinated. The story remains
  written; the warning names the coordination permission needed to retry.
- Direct `agents install` and `skills install` now include the running harness
  alongside project markers, matching setup and the action suggested by next.
  Explicit harness selection still wins; uninstall keeps marker-only selection.
- Codex desktop's `CODEX_THREAD_ID` supplies a stable session when no existing
  harness session id is exported, preserving claims and leases across shells.
- `brief` pins self-install to its executable's own registry and checks only
  the current harness. Failed repairs report their cause and possible partial
  writes on stderr without suppressing the orientation.
- `waypost setup` asked the filesystem alone which harnesses a project uses, so
  a project that shows no evidence of any was reported as evidence of none — and
  the harness you were standing in was not asked. Measured 2026-09-30 inside a
  live `codex` session (`codex-cli 0.159.2`): codex creates no project-local
  `.codex/`, and `waypost setup --dry-run` in a repo holding only a README said
  "no harness detected" while `detectHarness()` said `codex`. `setup` now unions
  the running harness with the file markers, as `doctor` already did, and passes
  the list to `agents install` explicitly so a harness found that way is really
  installed and not merely named. An explicit `--harness` still overrides both.
  - Escape for an earlier wrong guess, in the two cases that are not the same
    (both measured 2026-09-30; `agents uninstall` removes waypost's own role
    files, the `agents/` directory when nothing else is left in it, and the
    `.codex/` directory when that is all it held — a user's `.codex/config.toml`
    survives):
    - `setup` wrote `.codex/` into a project that only kept a **shared**
      `AGENTS.md`. The routing block went into that root `AGENTS.md`, not into
      `.codex/AGENTS.md`; and `waypost agents uninstall --harness codex` removes
      the role files, the emptied `agents/` directory and the `.codex/`
      directory itself, so `rm -rf .codex` is not needed and would only risk the
      user's own files. That `AGENTS.md` does keep the routing block —
      `waypost agents unregister` is what takes it out. `setup` will keep offering codex while `AGENTS.md` remains a codex
      marker; that over-count is deliberate (it is the vendor's primary project
      instruction file) and costs one extra install, not a wrong project.
    - `setup` wrote `.codex/` into a project with **no** marker, found only
      through the running harness. It writes `.codex/AGENTS.md` with waypost's
      routing block, which `uninstall` leaves behind — and then `setup` offers
      codex again. The honest reset there is to remove waypost's own file:
      ```
      waypost agents uninstall --harness codex
      rm -rf .codex                     # only in the marker-less case; check for a .codex/config.toml first
      ```
      A marker-less project cannot ask for that state again, so this is a
      one-time cleanup. `doctor` will not flag any of it, because waypost
      cannot tell an unjustified install from a justified one.
  - Reading the harness registry in-process — which is what lets `setup` detect
    once instead of twice — used to lose both halves of the answer when
    `WAYPOST_HOME` or `CLAUDE_PLUGIN_ROOT` pointed elsewhere: every spawned
    script is given this executable's own root, but an in-process import had no
    such pin, so a project with real markers was told it had no harness, with no
    reason given. The registry is now read under that pin, and a registry that
    cannot be read is named on stderr instead of being turned into a silent
    "no harness detected".
  - A project holding only waypost's own routing block used to make `setup`
    promise an install and then fail: the child re-detects, strips the block
    (E-1), finds nothing, and exits 1 mid-command, leaving the project half
    configured. The explicit harness list removes that hard abort.
- `waypost capacity` asked too little memory of a heavy job and, on macOS,
  saw too much of it free. On a 3.8 GB Linux VM a Rust test build ran beside
  background agents with a memory share of 0.95 GB (a quarter of the
  machine), and the harness was killed with it. Now:
  - a job's share is the smaller of 2 GB and half the memory;
  - each running heavy job reserves one share, so a second job is not
    admitted into memory the first has not allocated yet;
  - on Linux, `waypost run --heavy` makes the job the OOM killer's first
    choice (`oom_score_adj` 1000), so the build dies, not the harness;
  - inside a cgroup, inactive page cache no longer counts as used;
  - on macOS `kern.memorystatus_level` counted resident anonymous memory as
    available (8.0 of 16 GB with 8 of 9 GB of swap in use). Available memory
    now follows the kernel's pressure level: `vm_stat` free + inactive +
    speculative + purgeable at normal, free + file-backed + purgeable at
    warning, 0 at critical;
  - the routing block (v3) says "no agents beside it" in the heavy-work rule.
    `waypost doctor` reports an issue in every project until
    `waypost agents register` is re-run.
- A record from a previous boot is recognised for free, which matters most in
  the minutes right after a restart. A slot record now carries the
  `os.uptime()` it was claimed at, and a later reading below that (less a
  five-second margin) confirms another boot with certainty and no subprocess:
  uptime never decreases within one boot, pausing and resuming across a
  suspend and resetting only on a restart. It answers in that one direction
  only — a boot that has been up longer than the claim proves nothing — so
  it never keeps a record by itself, and where it cannot answer the authority
  is asked as before. Measured by a real Windows restart: in the first minutes
  after boot that read takes 4–9 s (one call 74 s) against a two-second
  timeout, so every read there came back "unconfirmable" and kept the record —
  which is exactly the window where previous-boot records exist, and on
  Windows always, since a restart there does not let a running holder release
  its own record (WP-18).
- `waypost doctor` no longer counts the vault's own artifacts as untracked work
  on Windows. "Is this file inside the vault?" was spelled
  ``vaultAbs.startsWith(`${resolve(proj)}/`)`` — a template-literal spelling of the
  same question fixed everywhere else, and one no path on Windows answers yes
  to, so every file the vault owns was classified as source work with no story
  behind it (WP-18).
- A cache path is reported in the platform's own spelling. A registry template
  is written `$HOME/.cargo/registry`, and substituting a Windows home into it
  left `C:\Users\x/.cargo/registry`: one path in two spellings, which then
  failed to dedupe against the same path asked from the tool itself, and was
  printed to the user like that (WP-18).
- A heavy job's slot survives the machine sleeping on Windows too. The boot
  identity there is `now − os.uptime()`, and a host suspending the VM freezes
  the tick count while the wall clock is corrected forward on resume: 534 s of
  measured suspend moved it 535 s, every record written before it read as
  another boot, `waypost capacity` reported the slot free while a three-hour
  job still held it, and the next claim deleted that record on its way in. On
  the epoch path a mismatch is now a reason to ask, never a reason to delete
  (an amendment to the heavy-work ADR): a claim records the boot value the
  kernel keeps as an absolute time — the System process's creation time, which
  survives a suspend where `LastBootUpTime` does not — and only a confirmed
  other boot may prune a record. One nobody can confirm is kept and counted
  rather than pruned, bounded by the 24-hour cap on every platform now, with
  `waypost capacity --release <id> --force` named in the refusal itself. The
  authority is read at most once per command, only when an epoch actually
  disagrees, with a two-second timeout whose expiry means "unconfirmable",
  never "gone" (WP-18).
- Windows: "is this path inside that directory?" is now asked on both
  separators. Five checks spelled it `p.startsWith(base + "/")`, which no path
  on Windows answers yes to, and each broke in its own way on the owner's
  Windows VM: `waypost story plan|close --write` refused every story in the
  vault with "refusing to write outside the vault"; `doctor` warned that a
  vault the repository already versions had no history of its own, and `--fix`
  would have answered that warning with `git init`, making a nested repository
  of it; the merge driver called the vault's own `kanban.md` "not a derived
  view" and left git's conflict markers in a file ADR-0006 exists to keep out
  of conflict resolution; `doctor` never ran the merge-driver check there at
  all; and `waypost commit` stopped seeing a lease another session held over a
  staged vault file. One predicate, `pathUnder()`, now answers for all of them
  — comparing on `/`, and folding case only where the filesystem itself does
  — and `merge-derived` no longer splits a path on `/` to identify a folder
  index either (WP-18).
- Inside a container, `waypost capacity` sizes a heavy job to the container.
  A job's share is a fraction of the machine, and a cgroup memory limit is the
  machine as far as anything inside it is concerned — but the total came from
  the host, so inside a 256 MB container a job was said to need 1.0 GB (a
  quarter of the host's 3.8 GB) and nothing could ever start. A v2
  `memory.max` or v1 `memory.limit_in_bytes` below the host's own total is now
  the total the share is computed from; a limit above it still is not (WP-18).
- A sleeping machine no longer kills every live session and frees the heavy
  slot under a running job. Liveness compared `ps -o lstart`, a wall-clock
  start time that is the machine's estimate of its boot time plus the
  process's own offset — and that estimate moves when the machine is suspended
  without the kernel counting the time, as a host suspending a VM does.
  Measured on the Linux VM: 368 s of suspend moved every live process's
  `lstart` by 368 s, `waypost capacity` dropped a holder whose job was still
  running, and a second `run --heavy` was let through. Records now also carry
  the start time in clock ticks since boot (`/proc/<pid>/stat` field 22),
  which does not move, and that decides wherever both sides have it. Linux
  only: macOS keeps a real per-process start timestamp, Windows never used
  this path, and records written by an older version still read (WP-18).
- An explicit `--id` outranks an inherited `WAYPOST_SESSION_ID` again, and one
  reader of the flag decides everywhere: the worktree qualification that skips
  a session named by `--id` (ADR-0010) now honours the `--` terminator too, so
  `run --heavy -- cmd --id X` no longer looks like a session id to it. Under a
  harness that exports its own session id — which this project's protocol asks
  for — `waypost sessions --touch --id X` registered two live sessions: X, and
  the ambient one beaten on top of it, because `main()` kept a pre-set
  variable instead of letting the flag win. The documented precedence
  (`--id`, then the variable) now holds in both places. Found verifying the
  heavy-work slot on the Linux VM (WP-18).
- `waypost commit --dry-run` no longer stages anything. The preview ran the
  same `git add` as a real commit against the real index, and left the files
  staged: a later plain `git commit` would take them, and a plain `git diff`
  no longer showed them. It now stages into a temporary copy of the index
  and prints the same list.
- Stopping a native process group no longer fails when every member is an
  unreaped zombie: Darwin answers `EPERM` to `kill(-pgid, 0)` then, and the stop
  was refused as `native-process-group-stop-unpermitted`. On `EPERM` the group's
  `ps` rows are read; with no running member the group has ended. An
  unsignalable group is also named, and a group whose children outlive the root
  is finished and given longer to end before it is killed.

## [0.14.0] — 2026-09-04

### Added
- Waypost's procedures ship as standard Agent Skills (`SKILL.md`): ten bundled
  `waypost-*` skills — draft, story, review, search, doctor, commit, and the
  four proactive ones — installed with `waypost skills install` into the
  directory each harness discovers (one copy in `.agents/skills/` for the
  eleven harnesses that read it), checked by `doctor` (stale, missing,
  foreign), repaired by `--fix`, installed by `setup` and by the running
  harness's first `brief`. Descriptions are pinned to a standing-context
  budget by a test. `waypost skill <name>` accepts the short name.
- A harness started from inside another (OpenCode from a Claude Code session)
  is detected by its own process, not by the inherited env markers, so it no
  longer records itself as the outer harness or installs the outer harness's
  roles. Found by the first live OpenCode run; the README now carries a
  verified-live matrix and the vault a runbook for running one.
- `doctor` checks instruction-file hygiene: an `AGENTS.md`/`CLAUDE.md` over
  300 lines is a warning, and a project that uses Claude Code with the routing
  block only in `AGENTS.md` gets a `claude-bridge` warning that `--fix`
  answers with a `CLAUDE.md` importing it (`@AGENTS.md`). `agents register`
  no longer writes the block into a root `CLAUDE.md` that already imports
  `AGENTS.md`.
- The harness registry records where each tool discovers project-level Agent
  Skills (`skills.dir`, `skills.reads`, with the evidence discipline of the
  entry itself); `waypost harnesses` shows the directory and `--json` carries
  the object. Twenty of twenty-one harnesses read skills; eleven of them read
  the shared `.agents/skills/`, which is the install target wherever a harness
  reads it. First story of WP-14.

## [0.13.1] — 2026-09-04

### Added
- `waypost sessions --prune --older-than <span>` (`6h`, `90m`, `2d`) lowers
  the 24h reaping threshold explicitly. A record whose harness process is
  still running on this host is never reaped by age, whatever the threshold:
  that would drop its story claim.

## [0.13.0] — 2026-09-04

### Added
- On the same host, a session whose harness process has exited is `ended` at
  once, not after 24h: a beat records the harness process (the nearest
  non-shell ancestor of the CLI) with its start time, and a reader on that host
  checks the process table. `waypost sessions --prune` reaps such records
  immediately; other hosts' records and records without process information
  are judged as before (ADR-0007 amendment).

## [0.12.2] — 2026-09-04

### Fixed
- One session, one id: the harness is detected before the session id is
  derived, so the id's harness prefix no longer depends on whether
  `WAYPOST_HARNESS` happened to be pinned already. One Claude Code session used
  to leave two presence records (`8-48df-…` and `claude-8-48df-…`) and stamp
  commits with either (ADR-0006 amendment).

## [0.12.1] — 2026-09-04

### Fixed
- `waypost bind <the same vault>` reset `language` and `layout` to their
  defaults unless both flags were repeated; a re-bind now keeps what the
  project already chose, and an explicit flag still changes it.

## [0.12.0] — 2026-09-04

### Added
- This changelog.
- A harness that opens the project for the first time installs itself:
  `waypost brief` renders the roles of the harness it runs in when they are
  missing or stale, puts the routing block into that harness's own instruction
  file, and says what it wrote so it gets committed (`--no-install` or
  `WAYPOST_NO_INSTALL=1` reads only). `waypost doctor` and `next` count the
  harness running them as in use, so a fresh session is told to install its
  roles even before its first brief.
- A shared *checkout* is named while it matters: when a session on another
  host is live and reports this project root, or a vault at the same offset
  inside its checkout (presence records now carry `vault_rel`), or the project
  root is on a cloud/network drive, `waypost brief`, `sessions` and
  `status` say so and repeat the one rule that helps — commit verified work at
  once, check leases before any revert — because git runs no hook before
  `checkout`/`restore`/`stash`/`reset`/`clean` (ADR-0007 addendum).
- `waypost commit --all`/`--tracked` refuses in a shared checkout without
  `--force`: a sweep would stage the other session's half-finished edits under
  this session's trailers. Explicit paths still work.

### Changed
- The binding stores `vault_path` relative to the project root when the vault
  lives inside the project, and resolves a relative path against the project
  root of the machine reading it. One checkout mounted under different paths
  on two machines now keeps one binding instead of each `bind --force`
  breaking the other's. An absolute path written by an earlier version still
  works and is rewritten the next time the tool saves the config.

### Fixed
- `waypost sessions` and `waypost status` no longer hide live peers behind the
  "no session registry yet" hint: presence beats by itself, and a session on
  another device was invisible there until someone ran `--touch`.
- `waypost lease <path>` outside the vault stored the path as typed, so an
  absolute path, or one carrying the vault's own prefix, never matched a staged
  path in `waypost commit`. Lease paths are now vault-relative inside the vault
  and project-relative outside it.

## [0.11.2] — 2026-09-03

### Changed
- Rewrote the README landing page for a first-time reader: a plain-language
  intro, the problem it solves, `npm install`, and a simpler quick start.
- Added a "How it compares" section positioning Waypost against rule syncers,
  spec-driven toolkits and agent-memory services.

No code changes from 0.11.1.

## [0.11.1] — 2026-09-03

### Added
- A tag-triggered Release workflow that runs the tests and publishes to npm with
  build provenance, gated on the tag matching `package.json`'s version.

Maintenance release; no functional changes from 0.11.0.

## [0.11.0] — 2026-09-03

Initial public release.

### Added
- **Harness-agnostic core**: one `waypost` CLI (alias `wyp`) that owns every
  write — no hooks, status line or slash commands required. Pure Node, no
  dependencies.
- **A project vault** of markdown-in-git artifacts: ADRs, specs, epics, stories
  and a kanban board, in the `engineering` layout.
- **Agent roles in 21 tools**: five roles (critic, planner, reviewer, librarian,
  archaeologist) defined once and rendered into each tool's format — Claude
  Code, Codex, OpenCode, Cursor, Windsurf, Gemini CLI, Copilot, Cline, Roo, and
  more — plus six model-provider records.
- **A deterministic `doctor`** that checks vault and install consistency with no
  AI, and `--fix` for the mechanical repairs.
- **Derived views** (`kanban`, `graph`, `codemap`) and `reconcile`, with scoped
  reads (`graph --for`, `search`) that keep context spend flat as the vault grows.
- **Multi-session / multi-device coordination**: commit trailers, advisory file
  leases, and skew-immune presence for vaults shared over cloud or network
  drives — `commit`, `merge`, `log`, `sessions`, `lease`, `watch`, `storage`.
- Nine accepted architecture decision records (0001–0009).

Hardened before release by a multi-agent audit and independent critic passes.

[Unreleased]: https://github.com/Fryva/waypost/compare/v0.17.0...HEAD
[0.17.0]: https://github.com/Fryva/waypost/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/Fryva/waypost/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/Fryva/waypost/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/Fryva/waypost/compare/v0.13.1...v0.14.0
[0.13.1]: https://github.com/Fryva/waypost/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/Fryva/waypost/compare/v0.12.2...v0.13.0
[0.12.2]: https://github.com/Fryva/waypost/compare/v0.12.1...v0.12.2
[0.12.1]: https://github.com/Fryva/waypost/compare/v0.12.0...v0.12.1
[0.12.0]: https://github.com/Fryva/waypost/compare/v0.11.2...v0.12.0
[0.11.2]: https://github.com/Fryva/waypost/compare/v0.11.1...v0.11.2
[0.11.1]: https://github.com/Fryva/waypost/compare/v0.11.0...v0.11.1
[0.11.0]: https://github.com/Fryva/waypost/releases/tag/v0.11.0
