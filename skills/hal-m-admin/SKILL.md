---
name: hal-m-admin
description: Maintain a HAL-M memory store. Use when the user asks to check memory health, back up or clean up memories, preview or apply the unused-memory expiry, change HAL-M settings, manage the tag vocabulary, fill or rebuild embeddings, or update HAL-M. Not for saving or recalling memories (use the memory_* tools).
license: MIT
compatibility: Needs Bun on PATH and the HAL-M plugin or a checkout of it. Local store maintenance only; a HAL-M server is administered from its dashboard or its own host.
metadata:
  project: hal-m
  repository: https://github.com/Interstellar-code/hal-m
---

# HAL-M admin

Upkeep of HAL-M's own store, settings and tags. It sits next to the six MCP tools (`memory_remember`, `_recall`, `_update`, `_forget`, `_stats`, `_get`) and does not replace them. Saving and recalling stay with those tools.

## Rules (always)

1. Look before you change. Every operation below has a read-only form: run it first and show the user the result.
2. These need the user's explicit yes in this conversation, naming what will change: `expire --apply`, `settings.ts reset-all`, `tags.ts apply`, `embed.ts apply` or `rebuild`, `/hal-m-embed rebuild`, any `vocab.ts --force`, anything that deletes. A yes to one does not cover another.
3. Take a backup before any bulk change (`memories.ts backup`). Say where it landed.
4. Never call `memory_forget` unless the user asked to delete that specific memory. For "clean up", retire or expire (reversible); never delete.
5. Never print, ask for or store a server key or dashboard password. Never edit `config.json` by hand: use `settings.ts`, which checks the value and keeps `config.json.bak`.
6. Do not touch a HAL-M server, its container or its data unless the user asks. See "Server mode".
7. If something is not covered here, say so and point to the docs. Do not improvise a write against the store.

## Set up (once per task)

1. Scripts. They live in the plugin's `bin/` folder. In Claude Code this reads `${CLAUDE_PLUGIN_ROOT}/bin`; if that shows up as literal text, use the folder two levels above this file (`skills/hal-m-admin/SKILL.md` to the plugin root), or the checkout's `bin/`. Check `bun --version` works; if not, tell the user to install Bun (https://bun.sh).
2. Data root `<root>`: `$HALM_ROOT`, else `~/.hal-m`, else `~/.claude/mnemosyne`. It holds `config.json`, `vocabulary.json`, `activity.jsonl`, `backups/` and `store/`. The store is `<root>/store` unless the plugin option `memoryDir` says otherwise.
3. Mode. If the plugin option `serverUrl` is set, memory lives on a server: go to "Server mode". Otherwise this PC holds the store.
4. Then `memory_stats` for a quick picture of what is stored.

In the commands below, `$BIN` means the plugin's `bin/` folder from step 1, and `$SKILL` means the folder holding this file (`skills/hal-m-admin`).

## Local operations

### Health and review (read-only)
- `memory_stats`: counts of what is stored.
- `bun $BIN/guard-audit.ts --store <root>/store`: how many stored memories today's save guard would allow, warn about or block. Counts only, no text.
- `bun $BIN/memories.ts --store <root>/store expire`: dry run of the unused-memory sweep: which memories would expire and why.
- Reviewing individual memories (never recalled, untagged, stale, low importance), retiring and restoring them: the dashboard's Review tab (`/hal-m-ui`). No script does this; ask the user to open it.

### Backups
- `bun $BIN/memories.ts --store <root>/store backup` writes a consistent copy to `<root>/backups/`, keeping the newest `storage.backupsKeep` (10). Safe to run any time.
- Restoring a backup is a manual file swap with HAL-M closed. Describe the steps and let the user do it; do not overwrite the live store.

### Cleanup
- Preview with `expire`; apply with `expire --apply` (backs up first) only after the user agrees to the list. Flags: `--days N`, `--owner O`, `--limit N`, `--json`. It sets an end date on unused project-state, session-summary, bug-note and reference memories; nothing is deleted and the dashboard's Review tab restores them. Pinned memories, facts, preferences, rules and decisions are never touched.
- One memory out of the way: `memory_update` to correct it, or save its replacement with `memory_remember` and `replaces: <old id>` (the old one is retired, not deleted).
- Deleting for good is `memory_forget`, rule 4.

### Settings
- Read: `bun $BIN/settings.ts get [<key>] --root <root>` (JSON: current value, default, warnings).
- Change one: `bun $BIN/settings.ts set <key> <json value> --root <root>`; back to default: `reset <key>`. A bad value is refused with the reason. Most apply at once; `tools.*` apply next session.
- `reset-all` puts every `config.json` setting back to default (rule 2).
- Keys, allowed values and what each does: `docs/settings.md`, summarised in `references/operations.md`.
- Plugin options (`scope`, `embeddings`, `guardMode`, `extractionModel`, `expireUnusedDays`, `serverUrl`, ...) are stored by Claude Code, not in `config.json`. Tell the user to change them in `/plugin` (hal-m, configure) or `/config`; they apply after a reload. `memoryDir` and `scope` change which memories are seen, and nothing is moved: warn before suggesting either.

### Tags
- Vocabulary: `bun $BIN/vocab.ts --root <root> list`; `candidates`, `admit <tag>`, `alias <from> <to>`. `init` creates it from existing tags once; it refuses to overwrite without `--force` (rule 2).
- Tagging existing memories, which you can do yourself with `$SKILL/scripts/tags.ts`:
  1. `bun $SKILL/scripts/tags.ts --root <root> list` (add `--all` for a retag): untagged memories as JSON, with `id`, `owner`, `sha256`, `content`.
  2. You propose 1 to 5 kebab-case tags per memory, preferring tags already in `vocab.ts list`. Show the user a short sample of the proposals.
  3. `bun $SKILL/scripts/tags.ts --root <root> save` with `{"mode":"tags","proposals":[{"id","owner","sha256","tags":[...]}]}` on stdin (copy id, owner, sha256 from `list`; a retag also sets `"mode":"retag"`, `prior` = `tagsSha256` and may add `kind`). Never put memory text in a proposal. This writes nothing to the store.
  4. After the user says yes: `... tags.ts --root <root> apply --confirm`. It backs up first, skips any memory that changed since `list`, writes only tags, and counts new tags toward the vocabulary.
- Or the user types `/hal-m-tags` (a model proposes the tags), then `apply`.

### Embeddings
- The model is fixed (BAAI/bge-small-en-v1.5, local, 384 dimensions) so memory text can never go to an embedding service. No setting changes it. If the user wants a different model, say that is not supported today and is a code change, not a setting.
- `embeddings` (auto, on, off) is a plugin option; do not run the script below when it is `off`. `/hal-m-setup` (typed by the user) downloads the model once; the script stops with that instruction if it is missing.
- Memories saved before embeddings were on have no vector. `bun $SKILL/scripts/embed.ts --root <root>` is a dry run: it counts them. After the user agrees, `... embed.ts --root <root> apply --confirm` fills them (backs up first; it can take minutes, and continues where it stopped). `rebuild --confirm` wipes and redoes every vector: rule 2, and say it takes a while. Both refuse to run without `--confirm`.

### Knowledge and import
`/hal-m-knowledge` and `/hal-m-import` are slash commands only the user can type (a dry run first, `apply` to write); there is no script for them. Tell the user what to type. See `references/operations.md`.

### Update and repair
- In Claude Code: `claude plugin update hal-m@hal-m`, then restart. If the engine is out of date, the user runs `/hal-m-setup`.
- Without Claude Code: `bun $BIN/update.ts` (plans first; `--from <checkout>` to install a checkout). Tell the user to restart other MCP clients afterwards.

## Server mode

When `serverUrl` is set, the store is on the server. From a PC a device key reaches only `/mcp` (the six tools) and a few plugin routes, and that is all you have. The server's other controls (Settings, Review, Health, backups, device keys) need the dashboard password, which you must never ask for.

- You can: `memory_stats`, `memory_recall`, `memory_get`, `memory_update`, `memory_remember` against the server as the user's device.
- Everything else (settings, expiry, tags, embeddings, backups, update): tell the user to open the server's dashboard (its Settings, Review, Health tabs), or to run the same `bun` scripts on the server host, for example `docker compose exec hal-m bun /app/bin/vocab.ts --root /data list`. `/hal-m-tags`, `-import`, `-knowledge` and `-embed` answer that they run on the server, and the skill's scripts do not work against a server.
- Do not SSH, `docker exec`, redeploy or edit the server's volume yourself unless the user explicitly asks for that action on that server.

More detail and the full settings table: `references/operations.md`.
