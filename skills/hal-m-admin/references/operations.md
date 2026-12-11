# HAL-M admin: operations reference

Read only when SKILL.md points here. Source of truth: `docs/settings.md`, `docs/memory.md`, `docs/dashboard.md` and `docs/server.md` in the HAL-M repository; where this file and those disagree, they win.

## Scripts (all take `--store <dir>` or `--root <dir>`; none has a default, so a script never reaches the real folder by accident)

| Script | Use | Writes? |
|---|---|---|
| `bin/settings.ts get/set/reset/reset-all` | `config.json` settings | yes, `config.json` (+ `.bak`) |
| `bin/memories.ts backup` | consistent copy of the store | yes, `<root>/backups/` |
| `bin/memories.ts expire [--apply]` | unused-memory sweep | only with `--apply` (backs up first) |
| `bin/memories.ts list/get` | read memories as JSON (`--all`, `--untagged`) | no |
| `bin/guard-audit.ts` | how today's save guard would treat the store | no |
| `bin/vocab.ts list/candidates/admit/alias/init` | tag vocabulary | yes, `vocabulary.json` (not the store) |
| `bin/eval.ts capture/gold-draft/run/compare/report` | measure recall quality; replays against a snapshot copy, never the live store | writes under `<root>/eval/` |
| `bin/owner.ts <path>` | prints the owner id for a folder | no |
| `bin/update.ts` | update without Claude Code | yes, engine and plugin copy; store untouched |
| `skills/hal-m-admin/scripts/tags.ts list/save/apply` | tag backfill with tags the agent proposes; `apply` needs `--confirm`, backs up first | `save`: `<root>/tags-proposed.json`; `apply`: the store |
| `skills/hal-m-admin/scripts/embed.ts [status\|apply\|rebuild]` | the `/hal-m-embed` work; `apply` and `rebuild` need `--confirm`, back up first | store vectors |

## Slash commands (user types them; an agent cannot run them, though `tags.ts` and `embed.ts` above do the tags and embed work)

| Command | Dry run | Writes |
|---|---|---|
| `/hal-m-setup` | none | installs or repairs the engine and downloads the model |
| `/hal-m-ui` | none | starts the local dashboard on 127.0.0.1 |
| `/hal-m-tags` | proposes tags | `apply` writes them; `retag` redoes all |
| `/hal-m-knowledge` | counts pending | `apply` extracts |
| `/hal-m-embed` | counts memories without a vector | `apply` fills; `rebuild` wipes and redoes all |
| `/hal-m-import` | checks and writes nothing | `apply` backs up, then saves (`doc <path>` or `session <id\|last>`) |

The old `/mnemosyne-*` names still work. These are registered by the plugin's hook module (`hooks/register.ts`), not by files in a `commands/` folder.

## Settings keys (`config.json`, written `group.name`)

guard: `warnLength`, `maxLength`, `minLength`, `nearDuplicate`, `nearDuplicateScore`, `chatter`, `neverSave`. tags: `maxPerMemory`, `autoAdmitCount`. recall: `defaultLimit`, `maxLimit`, `firstPrompt`, `firstPromptCount`, `firstPromptSentences`, `vectorWeight`, `keywordWeight`, `importanceWeight`. expiry: `contextDays`. tools: `memory_*` on/off, `externalAllow`. storage: `activityLogMaxBytes`, `backupsKeep`. map: `stationMin`, `linkScore`, `linkMinPairs`.

Values are JSON: `set recall.defaultLimit 8`, `set guard.chatter '"strict"'`. Ask `settings.ts get <key>` for the default and `docs/settings.md` for ranges. Cross-rules are checked together (min below warn below max length; default limit not above max limit; ranking weights not all 0).

## Cannot be changed by any setting
Built-in secret rules, the empty-text block, the engine's relevance floors, the embedding model, the tag format, and the engine's own 27 tools (hidden from agents).

## Dashboard-only today
Review tab (retire, restore, never-recalled lists), Health tab, Settings tab's plugin options and Back up now, device keys (server). An agent asks the user to open these.
