# Settings

Change every setting on the dashboard's Settings tab (`/hal-m-ui`, last tab). Each row shows the current value, the default, an editor and "Reset to default"; a change is checked before it is saved, and the row says when it takes effect.

Settings live in two places:

1. `~/.hal-m/config.json`: read on every save and recall, so a change applies at once (the tool on/off switches apply next session). Only values that differ from the default are stored. The file is owner-only, the previous version is kept as `config.json.bak`, and a hand-edited value of the wrong type or range is ignored with a warning in the tab.
2. Plugin options: stored by Claude Code (`/plugin` → hal-m → configure, or `/config`). The tab changes them through `claude plugin configure`. A change applies after the plugin reloads or Claude Code restarts. A `--plugin-dir` checkout has read-only options.

### The settings in `config.json`

Defaults and ranges are the ones in the schema (`hooks/settings.ts`); a spec (`tests/bun/readme-settings.spec.ts`) fails when this table and the schema disagree. A key is written `group.name`, which is where it sits in `config.json` (`{ "guard": { "maxLength": 6000 } }`).

| Setting | Default | Allowed | Applies | What it does |
|---|---|---|---|---|
| `guard.warnLength` | 1500 | 200 to 7999 | now | Text longer than this is saved with a warning to split it into one fact per call. |
| `guard.maxLength` | 4000 | 201 to 8000 | now | Text longer than this is refused. The ceiling is 8000 because the embedding model reads at most 8192 characters. |
| `guard.minLength` | 15 | 5 to 100 | now | Text shorter than this is refused. Empty text is always refused. |
| `guard.nearDuplicate` | on | on, off | now | Look for a stored memory that says almost the same before a save. Needs embeddings. |
| `guard.nearDuplicateScore` | 0.88 | 0.8 to 0.99 | now | How close two memories must be to count as near-duplicates. Higher flags fewer. |
| `guard.chatter` | warn | strict, warn, off | now | The dated-progress check. `warn`: flag it, and `guardMode` decides whether a flag needs a confirm. `strict`: always ask for a confirm. `off`: no check. |
| `guard.neverSave` | none | up to 100 entries of 3 to 80 characters | now | Extra words or phrases that block a save, like a secret. Plain text, not patterns. It can only add to the built-in rules. |
| `tags.maxPerMemory` | 5 | 1 to 10 | now | A memory keeps at most this many tags. |
| `tags.autoAdmitCount` | 3 | 1 to 10 | now | A new tag proposed for this many memories joins the vocabulary on its own. |
| `recall.defaultLimit` | 5 | 1 to 20 | now | How many memories `memory_recall` returns when the call gives no limit. |
| `recall.maxLimit` | 50 | 20 to 100 | now | The most one `memory_recall` may return. |
| `recall.firstPrompt` | on | on, off | now | Look up related memories on the first prompt of a session. Off means no automatic recall; the remember and recall terms still work. |
| `recall.firstPromptCount` | 5 | 1 to 10 | now | How many memories the first-prompt recall adds. |
| `recall.firstPromptSentences` | 4 | 1 to 6 | now | How many sentences of the first prompt are searched. |
| `recall.vectorWeight` | 0.5 | 0 to 1 | now | Advanced. How much closeness in meaning counts in a ranking. |
| `recall.keywordWeight` | 0.3 | 0 to 1 | now | Advanced. How much matching words count in a ranking. |
| `recall.importanceWeight` | 0.2 | 0 to 1 | now | Advanced. How much the saved importance counts in a ranking. |
| `expiry.contextDays` | 14 | 1 to 365 | now | A project-state (`context`) note stops being recalled this many days after it is saved, unless the save names another number. It is not deleted. |
| `tools.memory_remember` | on | on, off | next session | Saves a memory. Off also removes the remember trigger and the rules block from the session, so Claude is never told to call a missing tool. |
| `tools.memory_recall` | on | on, off | next session | Looks memories up. |
| `tools.memory_update` | on | on, off | next session | Changes a saved memory. |
| `tools.memory_forget` | on | on, off | next session | Deletes a memory for good. |
| `tools.memory_stats` | on | on, off | next session | Shows counts of what is stored. |
| `tools.memory_get` | on | on, off | next session | Reads one memory in full, by id (recall cuts long ones). |
| `tools.externalAllow` | all 6 tools | any of the 6 tool names | now | Which of the six tools the outside-agent wrapper serves (see [Other MCP clients](memory.md#other-mcp-clients)). Needs `externalMcp` on. |
| `storage.activityLogMaxBytes` | 1048576 | 262144 to 16777216 | now | The activity log rolls over to its one backup file past this many bytes (1 MiB by default; 256 KiB to 16 MiB). |
| `storage.backupsKeep` | 10 | 3 to 50 | now | A backup keeps this many of the newest files and removes older ones. |
| `map.stationMin` | 50 | 2 to 1000 | now | On the map, a plain folder with at least this many live memories is a space station; with fewer, a starship. Git repos are always planets. |
| `map.linkScore` | 0.8 | 0.65 to 0.95 | now | How close in meaning a memory of one project must be to a memory of another for the pair to count toward a black hole between them. Lower draws more links. Needs the embeddings. |
| `map.linkMinPairs` | 2 | 1 to 50 | now | How many such pairs two projects need before the map draws a black hole between them. A small store with few close pairs may show none until this is 1. |

Rules between settings are checked together: `guard.minLength` must stay below `guard.warnLength`, and that below `guard.maxLength`; `recall.defaultLimit` cannot be above `recall.maxLimit`; the three ranking weights cannot all be 0, and they are scaled to add up to 1. A change that would break a rule is refused and the message names the setting.

The ranking weights are sent with every recall and also pinned in the engine's environment, so a shell variable can no longer change a ranking without you knowing.

### The plugin options

| Option | Default | Allowed | What it does |
|---|---|---|---|
| `scope` | global | global, per-project | `global`: one memory for every repo. `per-project`: each repo keeps its own; ask for "global" to share a fact. |
| `showActivity` | on | on, status, off | `on`: a dim line in the conversation when HAL-M recalls, plus a status line under the prompt. `status`: the status line only. `off`: silent. |
| `activityLog` | on | on, off | `on`: each memory call adds one line to `~/.hal-m/activity.jsonl` (see [Activity log](memory.md#activity-log)). `off`: nothing is written. |
| `guardMode` | strict | strict, warn | `strict`: a save the guard warns about is refused until it is sent again with `confirm: true`. `warn`: it is saved at once, flagged, and the reply shows the warnings (see [The save guard](memory.md#the-save-guard)). Secrets and empty, very short or over-length text are refused in both. |
| `memoryDir` | ~/.hal-m/store | text | Where memories are stored: an absolute path or one starting with `~/`. |
| `rememberTerms` | remember:, remember that, note that, save to memory | list of terms | A prompt that starts with one of these is saved. `none` turns it off. |
| `recallTerms` | recall:, what do you remember about, check memory | list of terms | A prompt that starts with one of these looks up memories. `none` turns it off. |
| `externalMcp` | off | on, off | Lets other MCP clients use the same memory (see [Other MCP clients](memory.md#other-mcp-clients)). |
| `extractionModel` | haiku | text | The model that pulls facts, preferences, instructions, dated events and relations out of each saved memory in the background (an alias or a full model id). It also drives `/hal-m-tags`. `off` turns extraction off: no model call, and `/hal-m-tags` and `/hal-m-knowledge` say so. |
| `embeddings` | auto | auto, on, off | `auto`: meaning-based recall on only on macOS on Apple Silicon, off elsewhere. `on`: always on. `off`: keyword-only recall. Local only; `/hal-m-setup` downloads the model once (see [Embeddings](memory.md#embeddings-meaning-based-recall)). |
| `sessionSummary` | off | off, on | `off`: nothing. `on`: when a session ends (exit, `/clear` or resume) a small marker is left (the session id, its owner and its transcript path; no text). On a later session's first prompt, after the reply and in the background, Haiku (the `extractionModel`) summarises that session's redacted conversation (at most 30,000 characters leave this machine) into one session-summary memory of at most 600 characters, kept 30 days. The next session's first prompt shows the newest summary and the pinned memories. |
| `expireUnusedDays` | 90 | text | Once a day, in the background, a memory of the kinds project state, session summary, bug note or reference that nobody has recalled for this many days gets an end date and stops being recalled. Nothing is deleted and it can be restored in the dashboard's Review tab. Pinned memories, facts, preferences, rules and decisions are never touched, and the store is backed up first. `0` turns the sweep off; 1 to 29 are refused. Preview it: `bun bin/memories.ts --store <store> expire`. |
| `serverUrl` |  | text | Empty: memory stays on this PC. Your HAL-M server (for example `https://hal-m.<tailnet>.ts.net`): every PC uses that one memory. Recall, saves, the owner lookup and the first-prompt block go to the server, no local engine is needed, and the store-wide commands (`/hal-m-tags`, `-import`, `-knowledge`, `-embed`) run there. A server that does not answer turns memory off for 60 seconds at a time ("memory offline"). |
| `serverKey` |  | text | The key from the server dashboard (Settings, MCP connection). Sent only to `serverUrl`, on stdin to a short Bun process, never on a command line. |

The tab draws the plugin options from the schema the `claude` command reports, so an option a later version adds appears there by itself, in an "Other plugin options" group.

Changing `memoryDir` or `scope` changes which memories you see, and the memories already saved are not moved to the new place. So the tab asks you to type the new value again before it saves, and warns you.

## Which project a memory belongs to

With `scope: per-project`, a repo keeps one memory wherever it is opened: a second clone, a worktree, the repo moved to another folder, or a fresh checkout in a cloud session all share it.

1. A folder already in use keeps its owner (`project-<folder>-<hash of its path>`), so nothing saved before moves or is hidden.
2. A new folder whose git remote is already known joins that project's owner. The remote is matched in every form: `git@github.com:Org/Repo.git`, `https://github.com/org/repo` and `ssh://git@github.com:22/org/repo` are one repo (case is ignored on GitHub, GitLab and Bitbucket).
3. A repo seen nowhere before gets `project-<repo>-<hash of its remote>`, the same id on every machine. A repo without a remote, and a plain folder, keep the path id as before.

`projects.json` records a hash of each remote, never the remote, its owner or org. Known limits: two copies that each have their own memories from before this change stay apart (neither is merged into the other); a project learns its remote's hash the first time a session starts in it after the update, so open the original folder once before a new clone or worktree, or the clone starts its own memory; a repo without a remote is still tied to its path.

## Reset and backup

1. "Reset to default" on a row sends that one setting back to its default; for a `config.json` setting this removes its key from the file.
2. "Reset all" (at the top, after a confirm) puts every `config.json` setting back to its default and keeps the old file as `config.json.bak`. It does not touch the plugin options; reset those one at a time.
3. "Back up now" copies the database to `~/.hal-m/backups/` (see [Backups](memory.md#backups)) and lists the backups; it keeps the newest `storage.backupsKeep`.
4. The Setup card shows whether the engine is installed and current, whether the embedding model is downloaded, whether the outside-agent wrapper exists and which Bun runs, with a button that copies each setup command. Running setup and rebuilding vectors stay commands (`/hal-m-setup`, `/hal-m-embed`); the page never runs them.
5. Theme and the search mode are per browser and live in that browser only.

Every change from the tab adds one `settings` line to the activity log, naming the setting and only the kind of value before and after (for example `guard.maxLength number>default`), never a value or a list item.

## What cannot be changed

1. The built-in secret rules (an AWS key, a GitHub token, an `sk-` API key, a Slack token, a JWT, a private key header, a `Bearer` token, a URL with a password, and `password`, `secret`, `api_key` or `token` set to a value). The tab lists them read-only. No setting can switch one off or weaken it, and nothing can override a secret refusal; the `guard.neverSave` list can only add words.
2. The block on empty text. Empty text is refused whatever `guard.minLength` says.
3. The engine's relevance floors and its 0.8/0.2 blend of keyword and meaning scores. They are engine code, and the plugin does not change the engine. The three ranking weights above are the part that is yours to set.
4. The embedding model (BAAI/bge-small-en-v1.5, running on your machine). It is pinned so that memory text can never be sent to an embedding service (see [Embeddings](memory.md#embeddings-meaning-based-recall)).
5. The tag format (length, the namespaces `entity`, `agent` and `asset`) and the tag vocabulary's contents. The tab shows their counts; tag aliases are edited with `bun bin/vocab.ts` (see [Tags](memory.md#tags)).
6. The engine's own 27 tools. They are hidden from Claude and from outside agents; the tab lists them read-only.
