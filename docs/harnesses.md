# Harnesses

Waypost renders one set of agent roles into whatever the harness in front of you
understands. A harness is **data**, not code: `harnesses/<id>.json` says where
its role files live, what shape they are and whether they can carry a model.
Adding support for one more agent CLI is a JSON file.

```bash
waypost harnesses                       # what is known, where roles land, how to invoke
waypost agents install --harness cursor # render into one
waypost agents install                  # …or into whatever this project uses
```

## What ships

| id | Harness | Vendor | Roles land in | Shape | Confidence |
|----|---------|--------|---------------|-------|------------|
| `antigravity` | Google Antigravity | Google | `.agents/agents/waypost-<role>/agent.md` | subagent/rule | documented |
| `claude` | Claude Code | Anthropic | `.claude/agents/waypost-<role>.md` | subagent/rule | verified |
| `cline` | Cline | Cline | `.clinerules/workflows/waypost-<role>.md` | prompt/rule | documented |
| `codebuddy` | CodeBuddy Code (腾讯云代码助手) | Tencent | `.codebuddy/agents/waypost-<role>.md` | subagent/rule | documented |
| `codex` | Codex CLI | OpenAI | `.codex/agents/waypost-<role>.toml` | agent (TOML) | verified |
| `copilot` | GitHub Copilot (VS Code) | GitHub / Microsoft | `.github/agents/waypost-<role>.agent.md` | subagent/rule | documented |
| `cursor` | Cursor | Anysphere | `.cursor/rules/waypost-<role>.mdc` | subagent/rule | documented |
| `dsh` | DeepSeek Harness (dsh) | DeepSeek | `— (no role files)` | routing block only | documented |
| `gemini` | Gemini CLI | Google | `.gemini/agents/waypost-<role>.md` | subagent/rule | documented |
| `grok` | Grok Build | xAI | `.grok/agents/waypost-<role>.md` | subagent/rule | documented |
| `kimi` | Kimi Code CLI | Moonshot AI | `.kimi-code/agents/waypost-<role>.md` | subagent/rule | documented |
| `lingma` | Tongyi Lingma (通义灵码) | Alibaba Cloud | `.lingma/rules/waypost-<role>.md` | prompt/rule | documented |
| `opencode` | OpenCode | SST | `.opencode/agents/waypost-<role>.md` | subagent/rule | documented |
| `pi` | Pi | Earendil | `— (no role files)` | routing block only | documented |
| `qm` | QM | Y Combinator | `— (no role files)` | routing block only | documented |
| `qwen` | Qwen Code | Alibaba | `.qwen/agents/waypost-<role>.md` | subagent/rule | documented |
| `roo` | Roo Code | Roo Code | `.roomodes` | custom mode | documented |
| `windsurf` | Windsurf | Cognition | `.windsurf/workflows/waypost-<role>.md` | prompt/rule | documented |
| `zcode` | ZCode (Z.ai / Zhipu) | Zhipu AI | `.zcode/agents/waypost-<role>.md` | subagent/rule | documented |
| `iflow` | iFlow CLI (心流) | iFlow | `.iflow/agents/waypost-<role>.md` | subagent/rule | inferred |
| `trae` | Trae (ByteDance) | ByteDance | `.trae/rules/waypost-<role>.md` | prompt/rule | inferred |

Three levels, and they are about **evidence**, not about how good the tool is:

- **verified** — the format is documented *and* has been exercised in that harness.
- **documented** — taken from the vendor's own documentation; the entry records
  the URL in its `docs` field (`waypost harnesses --json`), but it has not been run
  here.
- **inferred** — guessed from a directory convention or from a sibling CLI in the
  same family. The entry's `notes` say exactly what was assumed and what to check.

Being wrong here is cheap and local: override the entry (below), and nothing
else changes.

A front end over another harness is not an entry of its own. OpenWork — the
open-source Cowork alternative — is a desktop UI driving OpenCode and reading
OpenCode's own `.opencode/` config, so `--harness opencode` already covers it;
QM is the other side of that coin, an orchestrator that runs Pi, OpenCode, Codex
or Claude Code in a sandbox, so its entry installs nothing and routes to the
harness it drives. Pi is a third shape of the same question: it has no
sub-agents at all by design, so a role there is simply a second pi session —
until you install the pi-subagents package, at which point agent types become
files and the entry is worth overriding (its `notes` carry the JSON).

Several of these vendors ship a CLI *and* models — Moonshot (Kimi Code CLI +
Kimi models), Zhipu (ZCode + GLM), Alibaba (Qwen Code + DashScope), xAI (Grok
Build + the Grok models). The tool is a harness entry, the model is a provider
entry, and they carry different ids so one project can use one without the
other.

## Vendors are not harnesses

Some vendors ship a CLI, some ship only models, and most of the big ones now
ship both. Moonshot (`kimi`), Zhipu (`zcode`), Alibaba (`qwen`), Tencent
(`codebuddy`), DeepSeek (`dsh`) and xAI (`grok`) all have their own harness
*and* an endpoint you can point another harness at. MiniMax is models only — its
MMX-CLI generates media rather than driving a codebase. The entries below are
the model side, which is what `Waypost-Provider` records:

```bash
export ANTHROPIC_BASE_URL=https://api.moonshot.ai/anthropic   # Kimi, for example
waypost agents install --harness claude    # install for the harness you actually run
waypost commit -m "…"                      # records Waypost-Provider: kimi
```

So there is nothing to install for a provider. What waypost does instead is
**record which one produced the work**: `waypost commit` detects the provider from
the endpoint override or a vendor key and writes an `Waypost-Provider` trailer, and
`waypost log --provider deepseek` reads it back. The same harness behaves very
differently behind a different model, and six months later that is not
recoverable from anything else.

| id | Vendor | Detected by | Usually driven from |
|----|--------|-------------|---------------------|
| `dashscope` | Alibaba Cloud | `DASHSCOPE_API_KEY`, a `dashscope.aliyuncs.com` endpoint | qwen, cline, roo, opencode |
| `deepseek` | DeepSeek | `DEEPSEEK_API_KEY`, a `deepseek.com` endpoint | cline, roo, continue, opencode |
| `glm` | Zhipu AI | `ZHIPUAI_API_KEY`, a `bigmodel.cn` endpoint | zcode, claude, cline, roo |
| `minimax` | MiniMax | `MINIMAX_API_KEY`, a `minimax.io` endpoint | claude, cline, opencode |
| `moonshot` | Moonshot AI | `MOONSHOT_API_KEY`, a `moonshot.cn` endpoint | kimi, claude, cline, roo |
| `xai` | xAI | `XAI_API_KEY`, an `api.x.ai` endpoint | grok, cline, roo, opencode |

`WAYPOST_PROVIDER` overrides the detection; with no evidence, nothing is recorded —
a guess in a permanent record is worse than a blank. Add your own provider as a
JSON file in `.waypost/harnesses/providers/`.

Any harness not in the table still works, with no adapter at all:

```bash
<your-cli> "$(waypost agents show critic) docs/vault/adr/0003-….md"
```

That is the floor the whole design rests on — a role is a prompt, and every
adapter is a convenience on top of it.

The lazy registry loader and shared metadata state live in
`scripts/agents-registry.mjs`; `scripts/agents.mjs` retains their public imports
and the existing role and CLI operations. Shape rendering, model resolution and
provenance live in `scripts/agents-render.mjs`, with the same public functions
re-exported by the facade. Filesystem/process discovery and the separate consent
evidence loader live in `scripts/agents-detection.mjs`; their facade exports stay
the same. Role definitions, their shared cache, metadata/paths and installed-role
lifecycle live together in `scripts/agents-roles.mjs`; routing and CLI stay in the
facade.

## Adding or overriding one

Drop a JSON file in `<project>/.waypost/harnesses/<id>.json`. A project entry with
the same id replaces the bundled one, so this is also how you fix a format that
changed under you without waiting for a release.

```json
{
  "id": "myagent",
  "name": "My Agent",
  "detect": [".myagent", "MYAGENT.md"],
  "instructions": [".myagent/rules.md"],
  "invoke": "/waypost-<role> <target>",
  "roles": {
    "shape": "prompt-md",
    "dir": ".myagent/roles",
    "file": "{prefix}{role}.md",
    "model": false,
    "fields": [["description", "{description}"]]
  }
}
```

### Fields

| Key | Meaning |
|-----|---------|
| `id` | registry key; the value `--harness <id>` takes |
| `detect` | paths that mean "this project uses this harness" (directory or file) — one source of that claim; see *Two sources of evidence* |
| `instructions` | files the routing block is written into by `waypost agents register` |
| `invoke` | one line telling a human (and the block) how to reach a role there |

`instructions_shared_ok` (optional, default `true`) says whether the shared file
in that list — `AGENTS.md` — is one the harness is documented to read. Set it to
`false` when the vendor's docs do not establish that support: the routing block
then goes into the harness's own path even in a project that already has
`AGENTS.md`, instead of being considered delivered. Today it is `false` for
windsurf, cline, trae, lingma and roo, each for the reason recorded in its `notes`.

| `after_install` | printed after install — for a manual step the CLI cannot do |
| `confidence` | `verified` / `documented` / `inferred` — see above |
| `skills` | where the harness discovers project-level Agent Skills (`SKILL.md`): `dir` is the install target (`.agents/skills` whenever the harness reads it, so tools sharing that directory share one copy), `reads` every directory it discovers, plus `confidence`, `docs` and `notes` under the same evidence rules as the entry itself; `null` with a `skills_note` when the harness has no project-level discovery |
| `memory` | `claude` only: the auto Memory index limit Claude Code loads, `index_lines` and `index_chars` (characters after trim), plus `confidence`, `docs` and `notes` under the same evidence rules; read by `waypost doctor --memory`, which reports "limits unknown" when it is missing |
| `projects` | optional: where the harness keeps its own list of projects, read by `waypost setup --projects`. `paths` are tried in order (`~/…` or `$VAR/…`, skipped when the variable is unset); `format` is `json-keys` or `toml-tables` with `key`, or `sqlite-column` with `table` and `column`; plus `confidence` and `notes`. Read from the shipped registry only: an entry in a project's `.waypost/harnesses/` is ignored here. Without it the harness's projects are found only beside another project |
| `mcp` | optional cooperative config preview: `format` is `json-mcp-servers`, `toml-mcp-servers` or `json-local-mcp`; `project_file` stays relative inside the project; `confidence` is `documented` or `verified`, with an HTTPS `docs` source. `team-mcp-config` renders a snippet only. This metadata does not grant native delivery, model inspection, wake or review capabilities. |
| `vendor` | who makes it, shown in the listing |
| `kind` | `provider` for a model vendor: it is listed, detected and recorded, never installed into |
| `runs_in` / `match` | provider entries only: which harnesses drive it, and the env that identifies it |
| `roles.shape` | `frontmatter-md`, `prompt-md`, `toml` or `aggregate-json` (see Shapes) |
| `roles.dir` / `roles.file` | where a role lands; `{prefix}` and `{role}` substitute, and `file` may carry a directory segment where the unit of a role is a directory (`{prefix}{role}/agent.md`) |
| `roles.model` | `false` if the format carries no model, else `{ "tiers": {…} }` |
| `roles.effort` | optional `{ "map": {…} }` translating a role's neutral effort (`max`/`high`/`medium`/`low`) into this harness's own vocabulary for the `{effort}` template; omitted passes the neutral word through unchanged |
| `roles.tools` | `{ "style": "claude" \| "opencode-map" \| "copilot-list" }`, or omitted |
| `roles.fields` | ordered `[key, template]` frontmatter; empty values are dropped |
| `roles.entry` | `aggregate-json` only: the object written per role |

Templates substitute `{prefix}`, `{role}`, `{name}`, `{description}`, `{mode}`,
`{effort}`, `{model}`, `{tools}`, `{body}`. A field whose value comes out empty
is omitted entirely — that is how "this harness has no model" and "this role
declares no effort" end up being the same rule.

### Shapes

- **`frontmatter-md`** — one file per role: YAML frontmatter, then the prompt.
  Claude Code, OpenCode, Cursor, Copilot.
- **`prompt-md`** — one file per role, plus a preamble carrying `$ARGUMENTS` and
  the read-only contract in prose. Codex, Windsurf, Cline.
- **`toml`** — TOML with the prompt in a multi-line block: Codex agents
  (`developer_instructions`, plus `sandbox_mode = "read-only"`, which is the one
  place a harness enforces the roles' contract rather than asking for it).
- **`aggregate-json`** — every role is an entry in one shared JSON array, merged
  rather than overwritten: entries whose key starts with `waypost-` are ours,
  everything else in the file is left alone. Roo Code.
- **`none`** — the harness has no per-role file format at all. DeepSeek Harness
  registers subagents in code, QM delegates to whichever harness it runs in its
  sandbox, Pi ships no sub-agents by design, and some editors only read a rules
  file. The
  entry still earns its place: it is detected, it receives the routing block,
  and it says how a role is reached instead — `waypost agents show <role>`, or a
  harness it can spawn. Install writes nothing and says so; doctor does not ask
  why the roles are missing.

## Two sources of evidence

`detect` paths answer one question: *does this project show evidence of using
that harness?* They cannot answer "which CLI is running here", and a harness may
leave nothing on disk. Measured 2026-09-30 inside a live `codex` session
(`codex-cli 0.159.2`): codex creates no project-local `.codex/` of its own, and
`waypost setup` in a repo holding only a README answered "no harness detected"
while `detectHarness()` answered `codex`.

So the harness a command is **running inside** is the second source, read by
`WAYPOST_HARNESS`, then the process table, then the env markers a registry entry
declares. `setup` and direct `agents install` / `skills install` union it with
`detect`; `doctor` counts it; `brief` repairs
from it on a first run. No precedence between the sources — a file says the
project uses that harness, a running process says someone is in it now, and both
can be true. An explicit `--harness` overrides both. Uninstall remains based on
project markers unless an explicit harness is supplied.

Codex desktop can provide `CODEX_THREAD_ID` without `CODEX_SESSION_ID`. Waypost
uses that thread id before terminal/PID fallback, preserving claims and leases
across separate command shells. Explicit `--id` / `WAYPOST_SESSION_ID` and
existing harness session ids retain their precedence.

`brief` reads roles, skills and the registry from its own executable tree even
when an ambient `WAYPOST_HOME` points elsewhere. It checks only the running
harness for self-install, and not at all when the vault policy says
`"self_install": "off"`; a failed repair reports the cause on stderr and keeps
the orientation available. Partial writes may precede a failure; rerun after
fixing the cause.

## Guarantees that hold for every harness

- **Provenance.** Every generated file (or entry) carries a line naming the
  source role and a hash of the render. `waypost doctor` compares against what
  install would write *now*, so a changed role, model or adapter shows up as
  stale.
- **Nothing of yours is overwritten.** A file under the `waypost-` prefix without
  that provenance line is skipped by install, skipped by `doctor --fix`, and
  never deleted by uninstall.
- **No harness is conjured.** With nothing detected and no `--harness`, install
  refuses rather than scattering directories. Uninstall removes the directories
  it emptied, so detection cannot resurrect a harness you removed.
- **Read-only is a contract.** Where the harness has a tool map, edits are
  denied there; the shell stays available because these roles need `git diff`,
  so "never write" is also carried by the prompt itself.
