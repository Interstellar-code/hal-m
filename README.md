# Claude HAL-M

Long-term memory for Claude Code. A fact you save in one session is there in the next one, in any repo. HAL-M was called Mnemosyne before 0.38.0.

![How memory flows](docs/architecture.png)

Memories live in a local SQLite store, run by HAL-M's own copy of the memory engine (`engine/`). Optionally, one HAL-M server on your tailnet can hold the memory for every PC.

## Install

You need [Bun](https://bun.sh) on your `PATH`. Works on macOS, Linux and Windows (on Windows, `~` means `%USERPROFILE%`).

```sh
claude plugin install hal-m --marketplace Interstellar-code/hal-m
```

Or, inside a session: `/plugin install hal-m --marketplace Interstellar-code/hal-m`. Pick user scope to use it in every project. Then, in a Claude Code session, run once:

```
/hal-m-setup
```

Setup installs the engine into `~/.hal-m/engine/` (about 135 MB, plus about 280 MB when embeddings are on), downloads the local embedding model, and creates the store at `~/.hal-m/store/`. A failed setup leaves the old engine working.

> The marketplace install has not been tested end to end. If it fails, load the plugin from a checkout (`claude --plugin-dir <repo>`) and [open an issue](https://github.com/Interstellar-code/hal-m/issues).

On a PC that runs only Claude Desktop or the standalone install, the data folder stays at `~/.claude/mnemosyne`; read `~/.hal-m` in these docs as that folder, or run `bun bin/migrate-root.ts <your home folder>` once to make the link. `HALM_NO_MIGRATE=1` turns the link off.

## Use

| You type | What happens |
|---|---|
| `remember that we deploy on Fridays` | Claude saves the fact. |
| `what do you remember about deploys?` | Matching memories are looked up. |
| the first prompt of a session | Related memories, the last session's summary and pinned memories are added. |
| `we now deploy on Thursdays` | Claude updates the saved fact in place. |
| `forget the memory about deploys` | Claude finds it and deletes it. |

Claude also saves and recalls on its own: lasting preferences, conventions, decisions. Every save names its kind and passes a save guard that refuses secrets and flags chatter and near-duplicates. See [How the memory works](docs/memory.md).

Claude's tools are `mcp__hal-m__memory_remember`, `_recall`, `_update`, `_forget`, `_stats` and `_get`.

### Commands

| Command | What it does |
|---|---|
| `/hal-m-setup` | Install or repair the engine and the embedding model. |
| `/hal-m-ui` | Open the local dashboard (see [Dashboard](docs/dashboard.md)). |
| `/hal-m-tags` | Propose topic tags for memories (dry run); `apply` writes them, `retag` redoes all. |
| `/hal-m-knowledge` | Extract facts and relations from older memories; `apply` to run. |
| `/hal-m-embed` | Fill missing meaning vectors; `apply` to run, `rebuild` after a model change. |
| `/hal-m-import` | Import a document (`doc <path>`) or a past session (`session <id\|last>`). |

Every command that changes the store in bulk starts with a dry run and backs the store up before `apply`. The old `/mnemosyne-*` names still work.

### Admin skill

The plugin also ships a `hal-m-admin` skill (`skills/hal-m-admin/SKILL.md`, plain Agent Skills format). It lets a coding agent do HAL-M upkeep on this PC's store: health checks, backups, previewing the unused-memory expiry, settings, the tag vocabulary, filling embeddings and tagging memories through two scripts inside the skill (`scripts/embed.ts`, `scripts/tags.ts`, each refusing to write without `--confirm`), and telling you which slash command to type for knowledge extraction and imports. It reads first, asks before anything that changes or removes data, and does not touch a HAL-M server. Other agents can load the same folder.

## Update

```sh
claude plugin update hal-m@hal-m
```

Restart Claude Code afterwards. When an update brings a newer engine build, the next session start installs it in the background; if that fails, saves are refused until you run `/hal-m-setup`, and recall keeps working. Restart other MCP clients (Cursor, Codex) after an update too.

On a machine without Claude Code (Claude Desktop only), see [Standalone install and update](docs/server.md#standalone-install-without-claude-code).

### Upgrading from 0.37 (mnemosyne)

0.38.0 renamed the plugin id and the marketplace from `mnemosyne` to `hal-m`, so each PC switches once. Your memories stay where they are: `~/.hal-m` becomes a link to the old `~/.claude/mnemosyne` folder. The old `MNEMOSYNE_*` variables and `/mnemosyne-*` commands are still read. Plugin options start unset under the new id: the script below copies the ones you set, except `serverKey`, which you enter again (ideally a new device key). If you use a HAL-M server, rebuild it first, then switch the PCs.

Run the switch from your normal account (the `serverKey` goes to the macOS keychain) with no Claude Code session open.

1. Back up: `tar -czf ~/hal-m-backup-$(date +%F).tgz -C ~/.claude mnemosyne`.
2. `claude plugin marketplace add Interstellar-code/hal-m`
3. `claude plugin disable mnemosyne@mnemosyne`
4. `claude plugin install hal-m@hal-m`, then set the options again (`/plugin` → hal-m → configure).
5. Start one session and check that a recall and a save work.
6. Only then: `claude plugin uninstall mnemosyne@mnemosyne` and `claude plugin marketplace remove mnemosyne`.

From a checkout of v0.38.1, `bun scripts/migrate-hal-m.ts switch --apply` does steps 1 to 4, and `finish --apply` does step 6 (`rollback --apply` undoes it; without `--apply` each is a dry run). The full checklist, roll back included, is [docs/plans/hal-m-stage2-runbook.md](docs/plans/hal-m-stage2-runbook.md). Do not refresh the old `mnemosyne` marketplace before you switch: it would stop the 0.37 plugin from loading.

## Uninstall

```sh
claude plugin uninstall hal-m@hal-m
```

This keeps the engine and your memories in `~/.hal-m`. To erase them too (permanent), check what `~/.hal-m` is first with `ls -ld ~/.hal-m`:

1. Starts with `d` (a real folder): `rm -rf ~/.hal-m`.
2. Starts with `l` (a link, on PCs upgraded from 0.37): `rm -rf "$(readlink ~/.hal-m)"`, then `rm ~/.hal-m`.

On Windows, remove the junction with `rmdir %USERPROFILE%\.hal-m` from cmd. Never run `rm -r` on the link or with a trailing slash: it goes through the link and empties the real folder.

## Settings

Change them on the dashboard's Settings tab. They live in two places:

1. `~/.hal-m/config.json`: guard limits, recall counts and weights, expiry, tags, which tools exist. Applies on the next call.
2. Plugin options (`/plugin` → hal-m → configure): `scope` (one global memory, or per-project), `memoryDir`, `guardMode`, `embeddings`, `extractionModel`, `sessionSummary`, `serverUrl` and others. Applies after a restart.

Every setting, with defaults and ranges: [docs/settings.md](docs/settings.md).

## Other MCP clients

Turn on the `externalMcp` option and start a new session. The plugin writes `~/.hal-m/bin/hal-m-mcp` (`hal-m-mcp.cmd` on Windows), a stdio MCP server with the same six tools:

```sh
claude mcp add hal-m-memory -- ~/.hal-m/bin/hal-m-mcp
```

Per-agent setup for Claude Desktop, OMP, Codex, Antigravity and OpenCode is in [docs/agents](docs/agents/README.md). Use the same path as the server command in Cursor, Codex and others. Saves pass the same guard and are recorded as `mcp:<client name>`. Details: [docs/memory.md](docs/memory.md#other-mcp-clients).

## Run it as a server

One HAL-M server (Docker, behind Tailscale) can hold the memory for every PC: each PC sets `serverUrl` and its own `serverKey`, and needs no local engine. Setup with Dokploy, compose or a plain Unraid container, plus moving an existing store over: [docs/server.md](docs/server.md).

## How it works

The plugin hooks into Claude Code at four points:

1. Session start: registers the memory tools and commands, and warns when the engine is out of date.
2. System prompt: adds a short set of rules on when to save and recall.
3. Your prompt: on the first prompt (and after a compaction), or one that starts with a remember or recall term, looks up memories and attaches them.
4. Tool calls: checks a save with the guard, runs the engine and returns the answer.

A dim line in the conversation shows when HAL-M recalls; the `showActivity` option quiets it. Where an organization manages Claude Code, the system-prompt rules are skipped unless it lists this plugin in its managed settings.

## More

1. [How the memory works](docs/memory.md): the save guard, kinds, expiry, tags, embeddings, knowledge extraction, importers, privacy.
2. [Dashboard](docs/dashboard.md): the local web page and its tabs.
3. [Settings](docs/settings.md): every setting and plugin option.
4. [Server and standalone install](docs/server.md).
5. [DESIGN.md](DESIGN.md): design notes. [CHANGELOG.md](CHANGELOG.md): what changed in each version.

## License

MIT
