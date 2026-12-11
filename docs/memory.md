# How the memory works

## The save guard

Every save, from Claude, the dashboard, an importer or an outside agent, is checked before it reaches the engine:

| Rule | Looks for | What happens |
|---|---|---|
| G1 secret | an AWS key, GitHub token, `sk-` API key, Slack token, JWT, private key header, `Bearer` token, a URL with `user:password@`, or `password`, `secret`, `api_key` or `token` set to a value of 12 or more characters | refused, always |
| G2 size | empty text, or under 15 characters | refused, always |
| G2 size | over 4000 characters | refused, always |
| G2 size | over 1500 characters | warning |
| G3 near-duplicate | a stored memory that says almost the same (cosine score 0.88 or more) | warning |
| G4 chatter | text that reads like dated progress (a date next to `released`, `merged`, `done`, `next`, `overnight` or `round`, or the words `today`, `tonight`, `this session`) | warning |

The size, near-duplicate and chatter limits can be changed in [Settings](settings.md); the secret rules and the empty-text block cannot. A refusal names the rule and never repeats the matched text. G4 stays silent when the save's kind is `context`, `event`, `instruction`, `preference` or `decision`.

The `guardMode` option decides what a warning does:

1. `strict` (default): the save is refused until it is sent again with `confirm: true`.
2. `warn`: the save goes in at once, flagged in its metadata (`guard`).

Secret and size refusals cannot be confirmed. G3 needs embeddings and applies to Claude's and the dashboard's saves only. The rules are patterns: an unusual secret can pass, and some prose is refused. `bun bin/guard-audit.ts --store ~/.hal-m/store` counts what the guard would say about your existing store, without printing any text.

## Kinds

Every save names its kind; a save without one is refused.

| Kind | Meaning |
|---|---|
| `fact` | fact |
| `preference` | preference |
| `instruction` | rule or runbook |
| `decision` | decision |
| `context` | project state (expires) |
| `error` | bug note |
| `artifact` | reference |
| `event` | session summary |

Memories saved before kinds existed read `unknown`. `fact`, `preference`, `instruction` and `decision` are protected: saving the same text again never relabels them or gives them an expiry.

## Who wrote a memory

| Path | source | trust tier |
|---|---|---|
| Claude, on its own | `claude-code` | `DERIVED` |
| You, with a remember phrase | `user` | `STATED` |
| The dashboard | `dashboard` | `STATED` |
| An outside agent | `mcp:<client name>` | `EXTERNAL_WRITE` |
| Importers | `import:doc`, `import:session` | `IMPORTED` |

When the same text is saved again, the first writer's source and trust tier stay. A memory you stated ranks a little higher in recall.

## How long a memory lasts

1. Plugin saves are never trimmed by the engine.
2. A `context` note gets an expiry 14 days after the save (`expiry.contextDays`). Any save can pass `expires_in_days` (1 to 365).
3. A daily sweep expires `context`, `event`, `error` and `artifact` memories nobody recalled for `expireUnusedDays` (90 by default, `0` turns it off, 1 to 29 is refused). It handles at most 50 per run and backs the store up first. Preview it with `bun bin/memories.ts --store ~/.hal-m/store expire`.
4. Pinned memories (`memory_update` with `pinned: true`, or the dashboard) never expire and are never retire candidates.

Expiring or retiring never deletes: the memory stops being recalled, and the dashboard's Review tab can restore it. Only Forget deletes.

## Replacing and updating

To change a fact, Claude uses `memory_update`: the memory keeps its id and recall history. When a new fact supersedes an old one, Claude saves it with `replaces` (the old id), and the old memory is retired once the new one is saved.

Each retire, restore, text update and expiry writes an audit row (which memory, who, what, when; never text). The engine keeps the last 3 per memory.

Recall shows at most 500 characters of a memory. A longer one is marked `truncated: true`, and Claude reads the full text with `memory_get`.

## Tags

A tag is `value` or `ns:value`, where `ns` is `entity`, `agent` or `asset`. Values are lowercase and hyphenated, 1 to 31 characters (`Code Review` becomes `code-review`); a memory keeps at most 5 tags, and a tag that is just the project's name is dropped.

The shared vocabulary is `~/.hal-m/vocabulary.json`. Create it once from your existing tags, then manage it with the same tool or the dashboard's Vocabulary tab:

```sh
bun bin/vocab.ts --store ~/.hal-m/store init     # then: list, admit <tag>, alias <from> <to>
```

`/hal-m-tags` proposes tags for untagged memories (dry run, saved to `~/.hal-m/tags-proposed.json` without text); `/hal-m-tags apply` writes them; `/hal-m-tags retag` re-proposes tags and a kind for every memory. A new tag proposed for 3 memories joins the vocabulary.

## Embeddings (meaning-based recall)

A small local model, BAAI/bge-small-en-v1.5 (about 63 MB), lets recall match meaning, not only words. It runs on your machine; the plugin pins the engine so memory text is never sent to an embedding API.

1. `/hal-m-setup` downloads the model once from `huggingface.co` into `~/.hal-m/model-cache/`, and checks it works before swapping the engine in.
2. The `embeddings` option is `auto` (on for macOS on Apple Silicon, the tested platform; off elsewhere), `on` or `off`. Linux and Windows are not verified; Intel Macs are not supported.
3. Recall blends 0.8 × keyword score with 0.2 × similarity, and surfaces a memory with similarity 0.65 or more even without word overlap.
4. Older memories have no vector until you run `/hal-m-embed apply` (about 0.2 to 0.3 s and a few GB of memory per run; it continues where it stopped). `/hal-m-embed rebuild` redoes every vector after a model change.

## Knowledge extraction

After each save, HAL-M asks the `extractionModel` (Haiku by default) in the background to pull out the facts, preferences, instructions, dated events and relations in it. The dashboard's Knowledge tab and Map show them. Set `extractionModel` to `off` to stop it.

Outside agents' saves, and saves whose background call was cancelled, get no extraction. `/hal-m-knowledge` counts them (dry run) and `/hal-m-knowledge apply` extracts them, one model call per memory. Try `apply` on a copy of the store first.

## Importing documents and sessions

Both importers start with a dry run, then `/hal-m-import apply` backs the store up and saves what passes the guard (`apply confirm` also saves warned items in strict mode).

1. `/hal-m-import doc <path>`: a `.md` or `.txt` file under 1 MB, split at headings into chunks of at most 1500 characters (200 chunks at most), saved as `artifact`. Importing an unchanged file again adds nothing; a changed chunk replaces the old one.
2. `/hal-m-import session <id|last>`: reads one finished session of this project and asks the model for at most 5 durable memories.

## Session summaries

Off by default (`sessionSummary`). When on, a session that ends leaves a marker; on a later session's first prompt, in the background, its redacted conversation (newest 30,000 characters) goes to the `extractionModel`, and the summary (at most 600 characters) is saved as one `event` memory, kept 30 days. The next session's first prompt shows the newest summary and up to 5 pinned memories.

## What leaves your machine

Memory text goes to one place: the `extractionModel` (Haiku by default), through Claude Code's own model channel, for knowledge extraction, `/hal-m-tags`, `/hal-m-import session` and session summaries. Session text is redacted first (key and token shapes become `[redacted]`). `extractionModel` set to `off` stops all of it.

The dashboard's Health tab asks GitHub for the latest release once a day, with no memory data. Everything else (the guard, embeddings, backups, the audit trail, document imports) runs locally.

## Backups

`bun bin/memories.ts --store ~/.hal-m/store backup` copies the database to `~/.hal-m/backups/` and keeps the newest 10 (`storage.backupsKeep`). Every bulk command backs up first and stops if the backup fails. The Settings tab has a Back up now button.

## Activity log

With `activityLog` on (default), each memory call adds a line to `~/.hal-m/activity.jsonl`: the action, the app and session, and at most 200 characters of the query or text, with secret-looking text replaced by `[redacted]`. The file is owner-only and capped at 1 MB with one older copy. The dashboard's Activity tab shows it live.

## Other MCP clients

With `externalMcp` on, `~/.hal-m/bin/hal-m-mcp` serves the six memory tools over stdio (no network port). `tools.externalAllow` picks which ones it serves.

1. Saves pass G1, G2 and G4 (no near-duplicate check), and are recorded as `mcp:<client name>`. A refusal is JSON-RPC error `-32602` with `rules` and `verdict` (`block`, or `warn`: resend with `confirm: true`).
2. It uses `global` memories by default; set `HALM_OWNER` to a `project-…` owner to use a project's. It recalls every `global`-scope memory but can change only its own owner's.
3. Outside agents cannot pin, use `replaces`, set a trust tier or get automatic extraction.
4. After a plugin update, run `/hal-m-setup` and restart the client.
5. The server's `initialize` reply carries short rules (`instructions`): when to recall and save, that `kind` and tags are required, and no secrets. Clients that show server instructions to the model, such as Codex, pass them on without any plugin. They name the tools plainly (`memory_remember`) and follow `tools.externalAllow`. The Claude Code plugin keeps its own rules block and is unchanged.

The plugin keeps `~/.hal-m` owner-only (`700`) on macOS and Linux. Do not wrap the server in an HTTP bridge without authentication.

## Measuring recall

`bin/eval.ts` replays your real recall queries against a snapshot of the store, to check a ranking change. Output stays in `~/.hal-m/eval/`.

```sh
bun bin/eval.ts capture                         # real queries from the activity log
bun bin/eval.ts run --mode hybrid --name base   # replay them
bun bin/eval.ts gold-draft                      # draft a labelled set
bun bin/eval.ts compare <run a> <run b>         # recall@k / MRR
```
