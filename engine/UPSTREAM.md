# engine/ — where it comes from and what we changed

`engine/` is the Mnemosyne Memory engine: the npm package `@oh-my-pi/pi-mnemopi`, copied in whole so this plugin can change it. `/mnemosyne-setup` installs it from here (`bin/install-engine.ts`), not from npm. This file is the registry of every change; `bun scripts/engine-diff.ts` proves `engine/` is the tarball plus exactly these changes.

## Upstream

- Repo and path: `can1357/oh-my-pi`, `packages/mnemopi` (https://github.com/can1357/oh-my-pi/tree/v18.12.3/packages/mnemopi)
- Package: `@oh-my-pi/pi-mnemopi`, base version `18.12.3`, MIT (`LICENSE`, by Stencil Labs, Inc.)
- Tarball: https://registry.npmjs.org/@oh-my-pi/pi-mnemopi/-/pi-mnemopi-18.12.3.tgz
- Tarball integrity: `sha512-sb5QvCKTD2Je9/u2HcwHkpvFRQZPJB6SDJnx6U4VRwMQ3phf57nZ3HqNElYRQc/yrs0tQxpFqJ5/LIAn89sEbA==` (npm `dist.integrity`, checked against the downloaded file on 2026-10-23)
- Upstream git tag: `v18.12.3`, commit `53a0377db6845e0dae606146130766ec92d407fd` (found with `gh api repos/can1357/oh-my-pi/git/refs/tags/v18.12.3`; the npm manifest carries no `gitHead`). The copy is the tarball, not a checkout of that commit.
- What the tarball holds and so what `engine/` holds: `src/`, `dist/types/`, `package.json`, `LICENSE`, `README.md`, `CHANGELOG.md`, `THIRD-PARTY-NOTICES.txt`.
- The four `@oh-my-pi` dependencies (`pi-ai`, `pi-catalog`, `pi-natives`, `pi-utils`) stay normal npm downloads pinned at exactly `18.12.3`; they are not copied.

Ours, not upstream's (engine-diff ignores them): `UPSTREAM.md`, `bun.lock` (our lockfile for the engine tests), `test/` (our engine tests, `*.spec.ts`), `node_modules/` (git-ignored).

`engine/bun.lock` only pins the engine tests' install. `/mnemosyne-setup` (`bin/install-engine.ts`) runs `bun install --production --omit=peer` in a staging folder that has no lockfile, and Bun saves none under `--production`: the four `@oh-my-pi` packages are pinned at exactly `18.12.3`, but their own dependencies resolve fresh at each setup, through Bun's global cache (`~/.bun/install/cache`) or the registry.

## Builds

`engine/package.json` `version` is the build. Each build records the sha256 of `engine/src`: sha256 over the sorted lines `<path>\0<sha256 of the file>\n`, paths relative to `src/` (`sourceHash` in `scripts/engine-diff.ts`). `hooks/engine-build.ts` `ENGINE_BUILD` must equal the current build (a Bun spec checks it).

| Build | engine/src sha256 |
| --- | --- |
| 18.12.3 | d0695211df102b64fa729ebb6c403c5167971f661f0fbf1693e1823d4245c72d |
| 18.12.3-mnemosyne.1 | 4d196435eec21c5fc1932baa91e5de3a30da6cf9ed224fac2f247a65cdb17e2d |
| 18.12.3-mnemosyne.2 | b6e40fdcd82f7bb7a96ff5be1609944d684337a1b25351736a24419efbef91b6 |
| 18.12.3-mnemosyne.3 | 68cb174dee8ac991c6594c9f9079ca3830e6371b850ebe75edc84fc1832027ef |
| 18.12.3-mnemosyne.4 | 445e8260986ffeb14737f38ce74a7e48a5cb32b367e484c2ace5e369e74a4803 |
| 18.12.3-mnemosyne.5 | e67c4972b298ce2692bad37b377a423881b53d1141390474782f0ce44f8a9b2f |
| 18.12.3-mnemosyne.6 | 0444615859cc5d26331686a86ce458da92c0df9263423a7d04dd410319e78d14 |
| 18.12.3-mnemosyne.7 | 4c6e5c1512eeb225d91d5c733b668860d6b324eea94e31ac302473da44eccb96 |
| 18.12.3-mnemosyne.8 | bb74cd49b07a45c613548b1cedc512b6ebcb3d48d0093b64bcf3dc0e80fa72eb |
| 18.12.3-mnemosyne.9 | bf27822ea047eeb27f4c13db5a58df456ab3e0b9640121ef701d417156be04eb |
| 18.12.3-mnemosyne.10 | 66eece5060a572c5be790528b0e4eedf1b7b898ff228010ca325884c7d14be02 |
| 18.12.3-mnemosyne.11 | 76ae2d7f9d990c8e0809f48a7c35e15e45d6f01c75064b9f92972c92874c7ca9 |
| 18.12.3-mnemosyne.12 | 4f91eb8c87df5678bcda1981a6d76123ad42688994fec87f06506a421fddcfe9 |
| 18.12.3-mnemosyne.13 | c3d440372055b89b60d1eedeccd12062e57b7ca985a2ab17287b5b7973e56177 |
| 18.12.3-mnemosyne.14 | f015d15f218cbeda835b65f4ae3b347bf67ba02bc9077efba07aa22718e4da8b |
| 18.12.3-mnemosyne.15 | 7840532d977bf4b9b7087d9ec73955d34fac3e7613ba60bfd88e0a1854fd9ff7 |
| 18.12.3-mnemosyne.16 | a920529105abee6a7f0bfd0ebb845f8afeb513a8e9522a379d469edaf8be34a5 |
| 18.12.3-mnemosyne.17 | ac1064bc11c5b1460b7388860986c4aa4edd5062ccb32e5b7096efe7fb4f304f |
| 18.12.3-mnemosyne.18 | 2c3cdefb964baa90f40786ccb1bf9d731d45bf7350270cf5fa81b1a79330a4d2 |
| 18.12.3-mnemosyne.19 | 64a9dfb3248d157b06fa92dfc5a9e35cd8629c2634e6380f0e36fd4e4d9c335f |
| 18.12.3-mnemosyne.20 | 6984263eea7fa809f393b777ee9ff949657718116b5ef4acb1bd6e18b4aa62e0 |
| 18.12.3-mnemosyne.21 | 2bcc612a53d9986e4c765167d782d4180702172bca0ce94888d56cd9fdfb05ad |
| 18.12.3-mnemosyne.22 | 1c096a8b060cca5caba459fbb36b79652fcc2156b2c331767b766d6d68fb5141 |
| 18.12.3-mnemosyne.23 | 9ec77157d8bbd625def7e9610b2670278f1957d72497840c19e267690a989918 |
| 18.12.3-mnemosyne.24 | 3db1f0040a31ba70bb569f565d7c4855ff929649df7331af7d1660f4fda95c1c |

The `18.12.3` row is the untouched upstream source, for reference. `.1` had changes 1 to 3; `.2` makes the change 1 merge keep a `__proto__` key as plain data (it was dropped); `.3` adds the two knowledge tools (change 4) and keeps the first author on dedupe with empty author env unset (change 5); `.4` is the review fix round: the knowledge reply is normalised by `parseExtractedFactCategories` (change 4), and the author pair merges as one unit (change 5); `.5` turns embeddings on: fastembed is a real dependency with an onnxruntime override (change 6), the CLI exits naturally on success (change 7), the on-demand runtime install is gone (change 8), and a `reembed` command backfills vectors (change 9); `.6` is the review fix round: `reembed` recounts after the drain and proves the model before a rebuild (change 9), and the API embedding route is refused without an explicit opt-in (change 10); `.7` is the second fix round: the fastembed cache dir is read from the plugin-pinned `PI_CONFIG_DIR` directly, immune to the dotenv/XDG/profile refill (change 11), and the dry run prints the 'apply' hint only when something is missing (change 9). `.8` is phase MODEL (v3): the trim spares every row whose scope is not 'session' (change 12), remember and update store `memory_type`, `trust_tier` and `valid_until` and update can restore a retired row (change 13), the read-only `mnemopi_similar` (change 14), `mnemopi_expire_unused` (change 15), and the audit trail in `memory_validations` that forget purges (change 16). `.9` MODEL.7 fix round: a re-save of the same text by the same owner never lowers a stored scope, keeps the stored trust tier unless the call names one, and never relabels a fact, preference, instruction or decision or gives it an expiry (change 17). `.10` MODEL.8: a re-save also keeps the first writer's `source` and `trust_tier` (change 18). `.11` the `mnemopi_remember` reply says `duplicate` (change 19). `.12` entity questions rank the memories about the thing asked (change 20). `.13` a process can take the owner per call, for the dashboard's warm search engine (change 21). `.14` a query naming a memory kind finds that kind (change 22), and an entity question gets the extracted facts about it (change 23). `.15` an explicit nested `llm.enabled: false` is kept (change 24), and model replies keep their list and `Source:` lines outside summaries (change 25). `.16` a backdated triple is stored as history and no triple range ends before it starts (change 26), a re-save of a retired or expired memory's text leaves it so and says so (change 27), and `mnemopi_validate`'s `private` and `surface` banks reach the real stores (change 28). `.17` bug-hunt batch C: the broken-JSON fallback stores no keys or JSON fragments as facts (change 29), the extraction prompt keeps `$` patterns in the conversation (change 30), percent metrics are extracted (change 31), the `launched` EVENT pattern matches (change 32), and the is / has / uses fact patterns no longer clip the next word (change 33). `.18` bug-hunt batch B: meaning search covers every embedded memory (change 34), the facade passes the recall flags through (change 35), a word in several synonym groups expands to all of them (change 36), the temporal voice matches whole words (change 37), every query word stays in the FTS query (change 38), 'the day before yesterday' is two days back (change 39), and confidence boosters match whole words (change 40). `.19` opens a current bank without the write lock and syncs WAL commits as NORMAL (change 41). `.20` caps graph links per memory and trims older links in slices (changes 42 and 43). `.21` ports the extraction and consolidation fixes: real versions only, whole-word graph facts and Unicode names, 20 plain-line facts, sleep keeps prose, surrogate-safe clipping (changes 44 to 48). `.22` shows the matching passage of a long memory in recall previews and embeds local text unpadded (changes 49 and 50). `.23` makes a model change safe: the whole corpus embeds before any stored vector is replaced, late vectors cannot overwrite newer text or revive deleted memories, and a local encoder is cached per model (changes 51 to 53). `.24` retires the sleep summaries of an invalidated memory (change 54).

## Changes

Status is `open` (ours only) or `merged-upstream` (drop it at the next rebase).

### 1. mnemopi_update merges metadata, in one transaction

- What: `mnemopi_update` takes an optional `metadata` object; `memory_id` is the only required field, and content, importance or metadata must be given. The store's `updateWorking`, `BeamMemory.updateWorking`, `Memory.update` and the CLI (`mnemopi update <id> [content [importance]] --metadata '<json>'`) take it too. It is shallow-merged into the row's `metadata_json`: each named key is replaced, a key set to `null` is removed, other keys stay, a NULL `metadata_json` counts as `{}`. Nested objects are replaced whole, so SQLite `json_patch` (which merges recursively) is not used. The read, the merge and the `UPDATE ... WHERE id = ? AND session_id = ?` run in one `BEGIN IMMEDIATE` transaction, with any content or importance change of the same call. A row whose `metadata_json` is not a JSON object makes the update throw (an MCP `isError` reply) and leaves the row unchanged; metadata that is not a plain object is refused before the store is opened. The merge builds a null-prototype object, so a `__proto__` key is plain data: kept, replaced or removed like any other key, never a prototype change (since build `.2`). A metadata change clears the query caches, as a content change does. The id, `recall_count`, `last_recalled` and `timestamp` never change; the update stays owner-scoped.
- Why: the plugin needs to tag memories that already exist (`metadata.tags`) without deleting and re-saving them, which would lose their id and recall history; upstream can only change content and importance.
- Files: `src/mcp-tools.ts` `src/core/beam/store.ts` `src/core/beam/index.ts` `src/core/memory.ts` `src/cli.ts`
- Tests: `test/update-metadata.spec.ts`
- Upstream issue: placeholder until posted (draft: `~/.matrixkoder/inbox/mnemosyne-ui/upstream-issue.md`)
- Status: open

### 2. mnemopi_recall can leave recall counts alone

- What: `mnemopi_recall` takes an optional `update_recall_counts` boolean, default `true`, passed to the recall code as `updateRecallCounts`. `false` returns the same rows and leaves `recall_count` and `last_recalled` unchanged. The recall code already honoured the option on every path; only the MCP handler could not set it.
- Why: the dashboard's search must look at memories without changing their counts.
- Files: `src/mcp-tools.ts`
- Tests: `test/recall-no-touch.spec.ts`
- Upstream issue: placeholder until posted (a second issue, to be filed once the dashboard uses the flag)
- Status: open

### 3. Packaging: our build number

- What: `package.json` `version` is `18.12.3-mnemosyne.11` (our build number) instead of `18.12.3`, so the plugin can tell its own build from the npm one (`ENGINE_BUILD` in `hooks/engine-build.ts`, the `isCurrent` check in `hooks/register.ts`, the proxy's check in `bin/mcp-proxy.ts`). Nothing else in `package.json` changes here: the dependencies stay pinned at `18.12.3` (the fastembed dependency and the onnxruntime override are change 6).
- Why: a stale engine (the npm one, or an older build of ours) must be spotted and refused for features that need changes 1 and 2.
- Files: `package.json`
- Upstream issue: none (ours only)
- Status: open

### 4. mnemopi_knowledge_prompt and mnemopi_knowledge_store

- What: two engine tools for knowledge extraction. `mnemopi_knowledge_prompt` builds extraction prompt with `buildExtractionPrompt` over content clipped at `DEFAULT_INPUT_CHARS` (8192) via `clipToWindow` and returns `{ prompt, sha256 }` with the sha256 of the stored content. `mnemopi_knowledge_store` first refuses a reply over 256 KB and pre-checks it (JSON object, known kinds only, max 20 per kind, 60 total, item shapes, prototype keys refused), then normalises the accepted reply with `parseExtractedFactCategories(reply, { categoryLimit: 20 })` (the `categoryLimit` option and the exported field-key lists in `src/core/extraction.ts`), then cleans each item (control characters become a space, zero-width and bidi marks removed, whitespace collapsed, max 500 chars, duplicates dropped, kg requires subject, predicate, object; a timeline object keeps all its text fields so its date is found), and in one `BEGIN IMMEDIATE` transaction verifies owner (`session_id = MNEMOPI_SESSION_ID`), verifies content sha256 staleness, deletes prior rows for that memory (`WHERE source_memory_id = ? AND session_id = ?`), and executes direct INSERTs into `memoria_facts`, `memoria_preferences`, `memoria_instructions`, `memoria_timelines`, and `memoria_kg`. Column map: facts have `fact_type = 'fact'` and `key` NULL; timelines have `date` NULL unless the item parses as a date; kg with confidence 0.7. `mnemopi_knowledge_prompt` is a plain read (no write lock). Returns `{ stored: { facts, preferences, instructions, timelines, kg } }` or `{ refused: 'gone' | 'stale' | 'unparseable' | 'invalid' }`.
- Why: the plugin extracts knowledge with Haiku in the background without importing engine code into the hooks; guarded against owner mismatches, stale replies, and invalid outputs.
- Files: `src/mcp-tools.ts` `src/core/beam/knowledge.ts` `src/core/beam/index.ts` `src/core/extraction.ts` `src/core/beam/store.ts`
- Tests: `test/knowledge-guards.spec.ts` `test/knowledge-r2.spec.ts`
- Status: open

### 5. Dedupe keeps first author and veracity; empty author env unset

- What: On a dedupe re-save in `remember()`, `author_id` and `author_type` are kept as one unit: both are set from the new save only when both are NULL on the existing row (`CASE WHEN author_id IS NULL AND author_type IS NULL THEN ? ELSE <column> END`), so a re-save never mixes two authors. `veracity` takes the new veracity unless the new one is 'unknown'. In `mcp-tools.ts`, empty `MNEMOPI_AUTHOR_ID` or `MNEMOPI_AUTHOR_TYPE` environment variables count as unset (`null`).
- Why: a Claude re-save of a user memory must keep the human author and stated veracity; plugin pins author env to empty string.
- Files: `src/core/beam/store.ts` `src/mcp-tools.ts`
- Tests: `test/dedupe-author.spec.ts` `test/knowledge-r2.spec.ts`
- Status: open

### 6. Packaging: fastembed as a dependency, onnxruntime-node overridden to 1.26.0

- What: `fastembed` 3.0.0 moves from an optional peer/dev dependency to a regular `dependencies` entry, so `bun install --production` of the engine installs it. `overrides` pin `onnxruntime-node` to `1.26.0` (fastembed 3.0.0 itself pins 1.21.0, whose `process.exit()` abort after an ONNX session is ORT #24579, fixed from 1.24) and `@anush008/tokenizers` to `0.6.0` (fastembed's `^0.0.0` resolves to a build without the linux-arm64 bindings). `trustedDependencies` lists `onnxruntime-node` so its native postinstall runs. The peer `onnxruntime-node` pin moves to 1.26.0 to match; the dev dependency on it is dropped (the runtime dependency at the override version is the one used). `bin/install-engine.ts` restates the same `overrides` and `trustedDependencies` on the `.next/package.json` it writes, because Bun applies `overrides` only from the install root, and the production install treats the engine as a `file:` dependency.
- Why: the plugin turns local embeddings on; the engine must install an ORT whose exit crash is fixed, so a spawned `bun cli.ts mcp` that embedded does not abort when it exits.
- Files: `package.json`
- Tests: `../../tests/bun/embeddings.spec.ts` (the plugin's spec spawns the installed engine)
- Upstream issue: none (packaging only)
- Status: open

### 7. The CLI exits naturally on success

- What: `src/cli.ts` no longer calls `process.exit(code)` when a command succeeds. A clean run sets `process.exitCode = 0` and lets the event loop drain, so onnxruntime-node's teardown (ORT #24579) does not abort in `process.exit()`. A failing command still calls `process.exit(code)` and exits non-zero.
- Why: a spawned engine that embedded must be able to exit 0; the ORT override alone is not enough on the fastembed path — an explicit `process.exit(0)` after a model session still aborts.
- Files: `src/cli.ts`
- Tests: `../../tests/embed/embed.spec.ts` (a timed < 5 s one-shot run)
- Status: open

### 8. No on-demand fastembed install; a failed import means embeddings off

- What: `src/core/fastembed-runtime.ts` no longer `bun install`s fastembed into a runtime cache when the direct import cannot resolve or its native loader fails. `loadFastembedOnce` throws the resolution error instead; `embeddings.ts` catches it in `getLocalModel`, logs the reason and returns null, so recall is full-text only. The runtime-install plan, `loadFromRuntimeInstall` and the recoverable-error classifier are removed.
- Why: the plugin never installs packages or downloads a model behind the user's back. The old fallback installed fastembed with ORT 1.21.0 (no override), reintroducing the exit crash, over the network, at an arbitrary time.
- Files: `src/core/fastembed-runtime.ts`
- Tests: `test/fastembed-runtime.spec.ts`
- Status: open

### 9. `mnemopi reembed` backfills embeddings

- What: `src/cli.ts` gains a `reembed` command. No argument is a dry run: it counts the live memories with no vector for the active model and writes nothing. `apply` runs the engine's own backfill, `reconcileEmbeddingModel` (`src/core/beam/store.ts`), and drains its background work, so the memories saved before embeddings were on get vectors. `rebuild` is required when the store holds vectors from another model: `reconcileEmbeddingModel` wipes every vector on a model mismatch, which `reembed` refuses without `rebuild`. It never edits or deletes a `working_memory` row; it only writes `memory_embeddings`. After the drain it recounts the still-missing rows and exits non-zero naming how many remain, so a model that failed to load can never report success; `rebuild` first proves the model loads (embeds one probe text) before the wipe.
- Why: the MCP and CLI paths never called the backfill; only the `Mnemopi` library class did. `/mnemosyne-embed` drives this command to fill the older memories' vectors.
- Files: `src/cli.ts` `src/core/beam/store.ts`
- Tests: `test/reembed.spec.ts`
- Status: open

### 10. The API embedding route is refused without an explicit opt-in

- What: `src/core/embeddings.ts` `isApiModel` now returns `false` unless `MNEMOPI_EMBEDDINGS_API_OPT_IN` is a truthy flag. The plugin never sets that flag, so an empty `MNEMOPI_EMBEDDING_API_URL` can no longer fall back to an inherited `OPENROUTER_BASE_URL` (or `OPENROUTER_API_KEY` / `OPENAI_API_KEY`) and route memory text to a remote API. Local-only embeddings are the only route this build takes by default.
- Why: a hostile shell that exports `OPENROUTER_BASE_URL` (which outside agents such as Codex usually carry, with a key) would send every memory and recall query to a remote API despite the plugin's empty `MNEMOPI_EMBEDDING_API_URL` pin, because the engine treated the empty value as unset.
- Files: `src/core/embeddings.ts`
- Tests: `test/embeddings-api-gate.spec.ts` `test/dotenv-guard.spec.ts`
- Status: open

### 11. The fastembed cache dir is read from PI_CONFIG_DIR, ignoring XDG/profile/dotenv

- What: `src/core/embeddings.ts` resolves the fastembed cache from the plugin-pinned `PI_CONFIG_DIR` (`.claude/mnemosyne/model-cache`) directly — `<home>/<PI_CONFIG_DIR>/cache/fastembed` — instead of pi-utils' `getFastembedCacheDir()`, which derives the path from `PI_CONFIG_DIR` plus `XDG_CACHE_HOME` / `OMP_PROFILE` / `PI_PROFILE` / `PI_CODING_AGENT_DIR` and rebuilds it after the dotenv files load. `resolveFastembedCacheDir` is exported for the guard specs. When `PI_CONFIG_DIR` is unset (an engine run outside the plugin) the `~/.omp/cache/fastembed` default is kept.
- Why: pi-utils' dotenv pass (env.ts:288-314) refills every FALSY env key from `~/.env` / `<configRoot>/.env` / `<agentDir>/.env` / `<cwd>/.env` and then rebuilds the dirs resolver, so an empty-string `XDG_CACHE_HOME=''` pin was not a pin: an `XDG_CACHE_HOME` line in `~/.env` still moved the cache and made the engine download the model mid-call. The plugin-pinned `PI_CONFIG_DIR` is non-empty, so the dotenv pass cannot replace it.
- Files: `src/core/embeddings.ts`
- Tests: `test/cache-pin.spec.ts` `test/dotenv-guard.spec.ts`
- Status: open

### 12. The 24-hour trim spares every row whose scope is not 'session'

- What: `trimWorkingMemory` (`src/core/beam/store.ts`) now selects a row for deletion only when `scope = 'session'`, in both the 24-hour age test and the inner query that ranks rows for the 1000-per-owner cap. A row saved as `channel` or `global` (or with a NULL scope) is never trimmed, whatever its trust tier; the existing sparing of `IMPORTED` rows is kept. A STATED `session` row older than 24 h, or past the cap, is still trimmed and its linked artifacts still purged.
- Why: the trim spared only `IMPORTED` rows, so the plugin had to label every durable save `imported` to keep it, which hid where each memory came from. With scope deciding durability, a save can carry its true provenance (`trust_tier`) and still survive. A NULL scope is spared rather than trimmed so that a row with no scope can never be deleted by mistake.
- Files: `src/core/beam/store.ts`
- Tests: `test/trim-scope.spec.ts`
- Status: open

### 13. remember and update store memory_type, trust_tier and valid_until; update can restore a retired row

- What: `mnemopi_remember` forwards three optional arguments to the store: `memory_type` (a non-empty string, stored as given, else the default `unknown`), `trust_tier` (one of `STATED`, `DERIVED`, `EXTERNAL_WRITE`, `IMPORTED`; any other value is ignored and the tier is derived from `source` as before) and `valid_until` (a date or timestamp, stored as a UTC ISO string; a value that is not a date is refused before the store is opened). `mnemopi_update` accepts `memory_type`, `valid_until` (`null` clears it; same date rule) and `restore: true`. `restore` is a separate call (combining it with any other field is an error): in one `BEGIN IMMEDIATE` transaction it finds the row with `session_id = MNEMOPI_SESSION_ID`, and if the row is retired (`superseded_by` set, or `valid_until` already passed) it clears both `valid_until` and `superseded_by` and replies `restored`; a live row (no replacement, no expiry or one still ahead) is left untouched and replies `unchanged`; another owner's row, a global one included, replies `not_found` and is untouched. Restore reaches `working_memory` only. The dedupe path of `remember` keeps its rules (first author kept as one unit, veracity never lowered); one fix: a re-save that names no `memory_type` no longer overwrites the stored kind with `unknown`.
- Why: the plugin must save a memory with its true kind, provenance and expiry now that the trim spares by scope (change 12), and must undo a retire or an expiry sweep without deleting and re-saving the row (which would lose its id and recall history).
- Files: `src/mcp-tools.ts` `src/core/beam/store.ts` `src/core/beam/index.ts`
- Tests: `test/remember-fields.spec.ts`
- Status: open

### 14. mnemopi_similar: a read-only near-duplicate tool

- What: a new engine tool `mnemopi_similar { content, top_k, min_score }`. It embeds `content` with `embedQuery`, then scans `memory_embeddings` joined to `working_memory` (a single SELECT, at most 50000 rows) for rows with a vector of the active model, owned by `MNEMOPI_SESSION_ID` or `scope = 'global'`, not superseded and not expired, and keeps those whose cosine score (`cosineSimilarity`, same dimension only) is at least `min_score` (default 0.88). `top_k` is held to 1-10 (default 3). It returns `{ matches: [{ id, owner, score, preview }], embeddings: true }`, best first, the preview being the first 80 characters; with embeddings off or no vector for the query it returns `{ matches: [], embeddings: false }` and no error. It writes nothing: no insert, no update, no recall-count touch, no annotation. It is not in `bin/mcp-proxy.ts`'s allow-list, so no agent can call it.
- Why: the plugin needs to ask "is this already remembered?" before a save without paying for a recall that bumps counts; the 0.88 default is the threshold chosen in `research/v3-research.md` section 3.5.
- Files: `src/mcp-tools.ts` `src/core/beam/store.ts` `src/core/beam/index.ts`
- Tests: `test/similar.spec.ts` (fixture vectors through a local embeddings stub), `../../tests/embed/similar.spec.ts` (the real model)
- Status: open

### 15. mnemopi_expire_unused: expire memories nobody has recalled for N days

- What: a new engine tool `mnemopi_expire_unused { days, kinds, dry_run, limit }`. `days` defaults to 90 and is held to at least 30; `kinds` (the `memory_type` values) defaults to `context`, `event`, `error`, `artifact`, and `fact`, `preference`, `instruction`, `decision` and `unknown` are removed from any list given (`PROTECTED_KINDS`); `limit` defaults to 50 and is held to 1-200; `dry_run` is true unless the argument is the boolean `false`. Only the caller's own rows are looked at (`session_id = MNEMOPI_SESSION_ID`). A row is a candidate when its scope is set and is not `session`, it has no `valid_until` and no `superseded_by`, its kind is in the list, it is not pinned (`metadata.pinned` true, 1 or "true"; metadata that is not a readable JSON object counts as pinned and the row is spared), and `max(last_recalled, created_at)` is older than `days` (a row with no readable clock is spared). Candidates are taken longest unused first. A dry run returns `{ status, dry_run: true, days, count, candidates: [{ id, kind, last_used, preview }] }` and writes nothing; a real run returns the same rows under `expired`, after one `BEGIN IMMEDIATE` transaction that sets `valid_until` to now on each (guarded again by `valid_until IS NULL AND superseded_by IS NULL`) and nothing else. Nothing is deleted, and `mnemopi_update` with `restore: true` (change 13) brings each row back. `kinds` that is not a list of non-empty strings is refused. It is not in `bin/mcp-proxy.ts`'s allow-list, so no agent can call it. Recalling a row resets its clock, because recall writes `last_recalled`; it only reads the row's own `working_memory` clock, so a recall served by a consolidated episodic copy does not reset it.
- Why: Rohit chose auto-expire (2026-10-24) so unpinned project-state notes fade without anyone retiring them by hand; the guards (own rows, expirable kinds, pinned exempt, dry run by default, no delete, restore) keep it from losing a memory he wants.
- Files: `src/mcp-tools.ts` `src/core/beam/store.ts` `src/core/beam/index.ts`
- Tests: `test/expire-unused.spec.ts`
- Status: open

### 16. An audit trail: retire, restore, update, attest and expire write memory_validations; forget purges it

- What: the `memory_validations` table (it already exists in `src/core/beam/schema.ts`; its `trim_validations_to_3` trigger is unchanged and keeps the last 3 rows per memory) gets a writer. `mnemopi_invalidate` (action `retire`), `mnemopi_update` with `restore: true` (`restore`), `mnemopi_update` with new `content` (`update`), `mnemopi_validate` with `attest` (`attest`; its `update` and `invalidate` actions write `update` and `retire` too) and `mnemopi_expire_unused` with `dry_run` false (`expire`, one row per expired memory) each insert one row `{ memory_id, validator, action }`, in the same transaction as the change and only when it actually changed or attested a row; a no-op, refused or not-found call writes nothing, and an update that sets only importance, metadata, kind or expiry writes none. `new_content` and `note` are always NULL, so the trail never holds memory text. Each of those tools takes an optional `validator` string (default `unknown`, at most 64 characters; a longer value or a non-string is an `{ error }` before the store is opened). `attest` is owner-checked: it writes only for a working memory of `MNEMOPI_SESSION_ID`, and `mnemopi_validate` now answers `not_found` for any other row instead of `validation_attest`. `purgeWorkingMemoryArtifacts` also deletes the memory's `memory_validations` rows, so `forgetWorking`, `mnemopi_validate` `delete` and the 24-hour trim purge the trail in the same transaction as the row.
- Why: the plugin must show who retired, restored, edited or expired a memory (the Review tab and the expiry sweep) without ever copying memory text into a second table, and forgetting a memory must leave nothing of it behind.
- Files: `src/mcp-tools.ts` `src/core/beam/store.ts` `src/core/beam/index.ts`
- Tests: `test/audit-trail.spec.ts`
- Status: open

### 17. A re-save never lowers scope or trust tier, and never relabels a protected kind
- What: when `remember` finds the same text already saved by the same owner (the dedupe update in `src/core/beam/store.ts`), it now changes less. Scope only widens or stays: a stored `session` row takes the scope the call names, a `channel` row takes only `global`, a `global` row, a NULL scope or a custom scope stays as stored; a call that names no scope (the engine default is `session`) never lowers anything. The trust tier was kept unless the call named a valid `trust_tier` (build `.9`; since `.10` it is always kept, change 18). A stored `memory_type` of `fact`, `preference`, `instruction` or `decision` is never changed by a re-save and gets no `valid_until`; other kinds, including `unknown`, keep today's behaviour (a named value wins, an unnamed one keeps the stored value). The first author and the rule that veracity is never lowered (KSTORE.2) are unchanged.
- Why: MODEL.1 made scope the only thing keeping a `STATED` row alive past 24 h, and MODEL.2 let a re-save write a kind and an expiry. Without this, a second `remember` of identical text with default arguments turned a `global` `IMPORTED` row into a `session` `STATED` row that the next trim deleted, and a re-save as `context` with an expiry made a fact expirable by the unused-expiry sweep. Found in the MODEL data-loss review (NB1, NB2).
- Files: `src/core/beam/store.ts`
- Tests: `test/dedupe-scope.spec.ts`, `test/trim-scope.spec.ts` (full tier x scope matrix and the 1000-per-owner cap)
- Status: open

### 18. A re-save keeps the first writer's source and trust tier
- What: in the dedupe update of `remember` (same text, same owner; `src/core/beam/store.ts`) the stored `source` and `trust_tier` are no longer overwritten by the second call's values. They keep what the first writer stored, the same rule the engine already applies to the author pair (KSTORE.2) and to veracity; a NULL `source` or `trust_tier` is filled from the call. Everything else a re-save does is unchanged: `importance` takes the higher value, `timestamp` is refreshed, scope only widens and a fact, preference, instruction or decision keeps its kind and gets no expiry (change 17).
- Why: since META.2 every plugin and proxy save names its `source` and `trust_tier`. A human `STATED` row (source `user`, author human, veracity stated) re-saved by an outside agent with identical text became source `mcp:cursor` and `EXTERNAL_WRITE` while its author and veracity stayed: the provenance contradicted itself. Found in the META data-loss review (NB1).
- Files: `src/core/beam/store.ts`
- Tests: `test/dedupe-provenance.spec.ts`; `test/dedupe-scope.spec.ts` (a4 now expects the tier to stay)
- Status: open

### 19. mnemopi_remember says when the text was already stored
- What: the `mnemopi_remember` reply carries `duplicate`, `true` when this owner already held exactly this text (the dedupe re-save of `remember`), `false` for a new memory. `status` stays `stored` and the id is the existing one, so nothing that reads the reply today changes. `store.ts` exports `hasDuplicate` (the same lookup `remember` uses), `BeamMemory.hasDuplicate` wraps it, and `handleRemember` asks before it saves.
- Why: callers outside Claude Code (Switch, claude-mnemosyne#44) could not tell a re-save from a new memory.
- Files: `src/mcp-tools.ts` `src/core/beam/store.ts` `src/core/beam/index.ts`
- Tests: `test/remember-duplicate.spec.ts`
- Status: open

Not changed: `dist/types/*.d.ts` still describe upstream 18.12.3 (no `metadata` on `updateWorking`). Nothing in the plugin reads them; regenerating them needs upstream's monorepo build.

## Rebase onto a new upstream version

1. Download the new tarball (`https://registry.npmjs.org/@oh-my-pi/pi-mnemopi/-/pi-mnemopi-<version>.tgz`), note its `dist.integrity` from `https://registry.npmjs.org/@oh-my-pi/pi-mnemopi/<version>`, and find its git tag (`gh api repos/can1357/oh-my-pi/git/refs/tags/v<version>`).
2. Copy the new upstream version in: replace everything in `engine/` except `UPSTREAM.md`, `bun.lock`, `test/` and `node_modules/` with the tarball's `package/` contents.
3. For each change above: if upstream merged it, mark it `merged-upstream` and drop it; if it is still open, re-apply it to the new source and update its file list.
4. Bump the build number: `<version>-mnemosyne.1` on a new base, or `.N+1` on the same base, in `engine/package.json` and `hooks/engine-build.ts`; update the tarball URL, integrity and tag above, and add a Builds row with the new `engine/src` hash (`bun -e "import { sourceHash } from './scripts/engine-diff'; console.log(sourceHash('engine/src'))"`).
5. Update the four pinned `@oh-my-pi` dependencies to the new version, run `bun install --lockfile-only` in `engine/` to refresh `bun.lock`.
6. Rerun the engine tests and engine-diff: `bun run test:bun` and `bun scripts/engine-diff.ts`; both must exit 0.

### 20. Entity questions rank the memories about the thing asked

- What: four rules for questions such as "who is X", "tell me about X", "what do you know about X" (issue #56).
  1. `mnemopi_recall` reads the question's intent by default (`use_intent`, boolean, default `true`; `false` gives the old ranking). The recall code already had intent weights; nothing turned them on.
  2. `classifyIntent`: "who is X" matched factual and entity once each and factual won on list order; entity now wins that tie. Other intents are unchanged.
  3. `searchTextOf`: a leading question phrase ("tell me about", "what do you know about", "do you remember", "remind me of", "info on") is removed before the keyword search and candidate lookup, so its words do not match memories that merely contain "tell" or "know". Only a leading phrase goes; the intent and the query embedding still use the whole question.
  4. For an entity question, a memory whose opening words name every query word group (`namesSubject`) is a full keyword match, so a memory about X beats one that mentions X often (a name inside a file path counts every time). For entity and factual questions without a time in them, recency moves a score by 10% instead of 30% (`recencyFactor`).
- Why: "who is <owner>" returned the newest notes that mention the name, not the profile memories (role, company, location).
- Measured (bin/eval.ts, author's store, 112 queries, 33 labelled, hybrid): recall@5 76.8% to 86.9%, MRR 0.759 to 0.798; top-1 same on 98.2% of all queries, and no labelled non-entity query changed rank.
- Files: `src/core/beam/recall.ts` `src/core/query-intent.ts` `src/mcp-tools.ts`
- Tests: `test/entity-recall.spec.ts`
- Upstream issue: placeholder until posted
- Status: open

### 21. One process can answer as the owner each call names (opt-in)

- What: `createBeam` in `src/mcp-tools.ts` takes the owner of a call from its `owner` argument (also as its channel, as one process per owner had it) when the process runs with `MNEMOPI_OWNER_PER_CALL=1` (`callOwner`). Without the flag the argument is ignored. The plugin clears the flag for every engine it starts (`hooks/engine.ts` `engineEnv`, both MCP launchers) and sets it only for the dashboard's one warm search engine (`ui/warm-engine.ts`).
- Why: a meaning search loads the embedding model once per process. The dashboard searched each project in its own process, loading the model about ten times per search (about 20 s); one warm process answering every project takes about 1 s after the first search, with identical results.
- Files: `src/mcp-tools.ts`
- Tests: `tests/bun/warm-engine.spec.ts` (a real engine answers each owner; without the flag a call cannot pick another owner)
- Upstream issue: none (plugin-specific)
- Status: open

### 22. A query that names a memory kind finds memories of that kind

- What: `kindQuery` in `src/core/beam/recall.ts` reads kind words in the query (preference, decision, instruction, fact, event, error, singular or plural). For such a query: memories of that kind are candidates even without a text or meaning hit (up to 50 per kind, visible to the caller), a memory of that kind matches the kind word in keyword scoring (`kindWordsOf` is added to its searchable text), and owner words next to a kind word ("user", "my", "our", "your") are not searched. A query without a kind word is unchanged.
- Why: "user preferences" found none of the 11 preference memories: their text never says "preference", and their meaning score stayed under the cut-off.
- Measured (bin/eval.ts, author's store, 112 queries, 33 labelled, hybrid, against build .13): MRR 0.798 to 0.828, hit@k 97.0% to 100%; "user preferences" from no hit to ranks 1, 5, 6, 7, 9; only the four queries naming a kind changed their top hit.
- Files: `src/core/beam/recall.ts`
- Tests: `test/kind-and-card.spec.ts`
- Upstream issue: placeholder until posted
- Status: open

### 23. An entity question gets the extracted facts about what it names

- What: `entityCard` in `src/core/beam/recall.ts` (and `BeamMemory.entityCard`): for an entity question ("who is X", "tell me about X"), the `memoria_kg` rows whose subject names X (`subjectNames`: its words all in the name, or the name's words all in it with at most one more, never a possessive like "X's boat"), from source memories the caller can see (the recall visibility rules), most confident first, then from the most important memories, one per predicate and object, at most 12, and only when at least 2 are known. `mnemopi_recall` adds it as an optional `entity: {name, facts: [{predicate, object, source}]}` when intent is on and the query is an entity question. Without `memoria_kg` or a match the reply is unchanged.
- Why: issue #56 part 2: the store already holds a clean profile as extracted triples, which recall never read.
- Files: `src/core/beam/recall.ts` `src/core/beam/index.ts` `src/mcp-tools.ts`
- Tests: `test/kind-and-card.spec.ts`
- Upstream issue: placeholder until posted
- Status: open

### 24. An explicit nested `llm.enabled: false` is kept

- What: preserve an explicit `llm.enabled: false` when resolving instance options, including when a model or completion is configured. Explicit top-level `llmEnabled` retains precedence. Extraction uses the same instance-aware host selection as consolidation.
- Why: losing `false` fell back to the enabled default and could invoke a model the caller disabled.
- Files: `src/core/memory.ts` `src/core/local-llm.ts` `src/core/extraction.ts` `dist/types/core/local-llm.d.ts`
- Tests: `test/llm-enabled.spec.ts`
- Upstream issue: none yet
- Contributed by: mikemikimike (claude-mnemosyne#42, fixes claude-mnemosyne#6)
- Status: open

### 25. Model replies keep their list and `Source:` lines; a summary drops only what repeats the prompt

- What: `cleanOutput` no longer removes every `- item` / `* item` line and the first `Source:` line. `cleanSummaryOutput` (used by `summarizeChunk` only) removes a leading `Source:` line and the `- item` lines that are exactly one of the memories being summarised, which is what a model repeating the prompt writes (`buildPrompt` lists the memories as `- item` lines after a header naming the source).
- Why: `cleanOutput` also cleans fact extraction and `complete` replies, where those lines are the answer: a list of extracted facts came back empty (claude-mnemosyne#8).
- Files: `src/core/local-llm.ts` `dist/types/core/local-llm.d.ts`
- Tests: `test/llm-output.spec.ts`
- Upstream issue: none yet
- Contributed by: mikemikimike (claude-mnemosyne#41, fixes claude-mnemosyne#8); the summary-only stripping added at merge
- Status: open

### 26. A backdated triple is history, and no range ends before it starts

- What: `TripleStore.add` reads the open (subject, predicate) rows in one transaction with the insert. An open row that starts strictly after the new `valid_from` is newer and stays open, and the new row is inserted already closed at the earliest such start. Every other open row is closed at the new `valid_from`, or at its own start when that is later. A date-only `valid_from` (the default, today) counts as the same day as a timestamp on that day, not as earlier.
- Why: an older fact closed the current row at its own date, giving `valid_until < valid_from`; `query()` never matched that row and the older fact showed as current (claude-mnemosyne#15). Several open rows for one pair are possible (`insertKg`, imports), and extraction rows carry timestamps.
- Files: `src/core/triples.ts`
- Tests: `test/triples-backdated.spec.ts`
- Upstream issue: none yet
- Status: open

### 27. A re-save of a retired or expired memory's text leaves it so and says so

- What: `remember` leaves a duplicate row that is retired (`superseded_by` set) or expired (`valid_until` passed) unchanged and returns its id; `duplicateState(content)` (`store.ts`, `BeamMemory.duplicateState`) gives `live`, `retired`, `expired` or none. `mnemopi_remember` then answers `status` `retired` or `expired` (not `stored`) with the existing `memory_id`, `duplicate: true` and a restore hint. A live duplicate is unchanged (change 19).
- Why: the re-save rewrote a hidden row and answered `stored` while recall kept hiding it (claude-mnemosyne#16). Retiring is a decision; a re-save does not undo it, and the caller is told.
- Files: `src/core/beam/store.ts` `src/core/beam/index.ts` `src/mcp-tools.ts`
- Tests: `test/remember-duplicate.spec.ts`
- Upstream issue: none yet
- Status: open

### 28. `mnemopi_validate`'s banks reach the real stores

- What: in `handleValidate`, bank `private` opens the main store (the bank the other tools use when none is given: `MNEMOPI_MCP_BANK` or default) and bank `surface` the shared surface store (`withSharedBeam`, as `mnemopi_shared_*`). Other bank names are handled as before.
- Why: the schema offers only `private` and `surface`, and both opened a new empty `banks/<name>` store: validation always answered `memory_not_found` and left a stray bank (claude-mnemosyne#13). A bank created by hand under either name can no longer be validated through this tool.
- Files: `src/mcp-tools.ts`
- Tests: `test/validate-bank.spec.ts`
- Upstream issue: none yet
- Status: open

### 29. The broken-JSON fallback stores no keys or JSON fragments as facts

- What: the broken-JSON fallback in `parseExtractedFactCategories` no longer stores JSON object keys or structural JSON lines as facts, and from a broken line keeps only the cut-off trailing value, so compact one-line truncated JSON (`{"key": ["value...`) is no longer stored as a raw fragment. Salvaged strings still all go to `facts`; plain-text replies take the same path as before.
- Why: a truncated or malformed extractor reply (one cut off by the output token limit, for example) stored keys like "instructions" and lines like `"facts": [` as facts (claude-mnemosyne#14).
- Files: `src/core/extraction.ts`
- Tests: `test/extraction-parse.spec.ts`
- Upstream issue: none yet
- Status: open

### 30. The extraction prompt keeps `$` patterns in the conversation

- What: the extraction prompt carries the conversation text exactly as written, `$` substitution patterns included, through a replacer function instead of a replacement string.
- Why: `String.replace` with a string replacement expanded `$$`, `$&`, `` $` `` and `$'` in the conversation text, corrupting what the fact extractor saw (claude-mnemosyne#11). `PatternCompressor.decompress` (`src/core/patterns.ts`) has the same shape with dictionary phrases, not conversation text; not changed.
- Files: `src/core/extraction/client.ts`
- Tests: `test/extraction-prompt-dollar.spec.ts`
- Upstream issue: none yet
- Status: open

### 31. Percent metrics are extracted

- What: in the metric regex of `extractAndStoreFacts`, only the `%` alternative stops needing a trailing word boundary (`(%|(?:ms|…|tickets?)\b)`), so a percent followed by a space, punctuation or the end of the text matches. Every other unit matches as before.
- Why: `\b` after `%` held only when a word character followed directly, so the pct branch never ran (claude-mnemosyne#10).
- Files: `src/core/beam/consolidate.ts`
- Tests: `test/metric-percent.spec.ts`
- Upstream issue: none yet
- Status: open

### 32. The `launched` EVENT pattern matches

- What: a stray leading space is removed from the launched/released/shipped/deployed EVENT pattern (`\b( launched|` to `\b(launched|`).
- Why: with the space, `\b` held only after a word character, so a note starting with "launched on", or with "launched" after punctuation, was not classified as an EVENT (claude-mnemosyne#24).
- Files: `src/core/typed-memory.ts`
- Tests: `test/typed-memory-event.spec.ts`
- Upstream issue: none yet
- Status: open

### 33. The is / has / uses fact patterns no longer clip the next word

- What: in `EpisodicGraph.extractFacts` the article matches only as a whole word followed by whitespace, `(?:(?:a|an|the)\s+)?`, in all three patterns.
- Why: `(?:a|an|the)?\s*` matched a leading a/an/the inside the next word, so "amazing" became "mazing" and "another" became "nother", and the clipped facts passed the length check (claude-mnemosyne#25).
- Files: `src/core/episodic-graph.ts`
- Tests: `test/fact-article.spec.ts`
- Upstream issue: none yet
- Status: open

### 34. Meaning search covers every embedded memory

- What: with a query embedding, recall computes vector similarity over every visible row that has a stored embedding (`embeddedVisibleIds`, in chunks of 500), with the same visibility, scope, date and kind filters, not only the 500 newest per tier. Without an embedding nothing changes; the result limit and weights are unchanged. The cost is a linear cosine scan of the embedded rows; `vec_episodes` is not used (never created by `schema.ts`, episodic only, and its top-k cannot apply the filters).
- Why: an older memory with no keyword overlap but the best embedding match was never found (claude-mnemosyne#19).
- Files: `src/core/beam/recall.ts`
- Tests: `test/vector-recall-coverage.spec.ts`
- Upstream issue: none yet
- Status: open

### 35. The facade passes the recall flags through

- What: `toRecallOptions` in `src/core/memory.ts` passes `useSynonyms`, `useIntent`, `useMmr` and `mmrLambda` from `recall()` / `recallEnhanced()` to beam recall; unset stays unset.
- Why: the flags were dropped, so the caller's settings were silently ignored (claude-mnemosyne#7).
- Files: `src/core/memory.ts`
- Tests: `test/recall-facade-options.spec.ts`
- Upstream issue: none yet
- Status: open

### 36. A word in several synonym groups expands to all of them

- What: `getSynonyms` covers every group a word is in, deduped, in group order (built on the new `getSynonymGroups`). Recall's `expandedTokens` lists the literal query words first, then one variant per synonym group in turn, so the 12-term FTS query and the fact fallback reach every word and every meaning; the token set is unchanged, only the order. `normalizeQuery` and `expandQuery` keep one canonical.
- Why: recall for 'token', 'push', 'setup', 'check' and similar words missed memories using the other meaning's words (claude-mnemosyne#12).
- Files: `src/core/synonyms.ts` `src/core/beam/recall.ts`
- Tests: `test/synonyms.spec.ts`
- Upstream issue: none yet
- Status: open

### 37. The temporal voice matches whole words

- What: `looksTemporal` (now exported) matches its keywords on word boundaries; the list is unchanged. `recently` and `lastly` no longer fire it.
- Why: 'Chicago', 'Elasticsearch', 'plastic' and 'beforehand' switched the temporal voice on and mixed unrelated recent notes into results (claude-mnemosyne#17).
- Files: `src/core/polyphonic-recall.ts`
- Tests: `test/temporal-trigger.spec.ts`
- Upstream issue: none yet
- Status: open

### 38. Every query word stays in the FTS query

- What: `ftsQuery` keeps every distinct query word (more than 12 for a longer query) and adds synonyms only in the room left under the 12-term cap.
- Why: early query words with many synonyms pushed later query words out of the FTS MATCH (claude-mnemosyne#26).
- Files: `src/core/beam/recall.ts`
- Tests: `test/fts-query-terms.spec.ts`
- Upstream issue: none yet
- Status: open

### 39. 'The day before yesterday' is two days back

- What: the two-day branch is checked before `/\byesterday\b/`.
- Why: the yesterday check matched the phrase first, so it resolved to one day back (claude-mnemosyne#9).
- Files: `src/core/temporal-parser.ts`
- Tests: `test/temporal-day-before-yesterday.spec.ts`
- Upstream issue: none yet
- Status: open

### 40. Confidence boosters match whole words

- What: boosters in `classifyMemory` match as whole words or phrases (`\b`-bounded, regex-escaped); the lists and the +0.05 step are unchanged.
- Why: the EVENT boosters 'at' and 'on' matched inside nearly every note, a false +0.10 that could flip the type to EVENT (claude-mnemosyne#23).
- Files: `src/core/typed-memory.ts`
- Tests: `test/confidence-boosters.spec.ts`
- Upstream issue: none yet
- Status: open

### 41. Opening a current bank only reads; WAL commits sync as NORMAL

- What: `initBeam` runs its schema work through a new `initializeSqliteSchema` (`src/db.ts`): first in a read transaction under `PRAGMA query_only`, so a bank that is already current takes no write lock; only if a statement needs to write does it rerun under `BEGIN IMMEDIATE`. The `wm_ai` and `wm_au` triggers are installed by `replaceTrigger`, which compares the stored SQL and recreates a trigger only when it differs, instead of `DROP TRIGGER` + `CREATE` on every open. File stores also get `PRAGMA synchronous=NORMAL` after WAL.
- Why: every open of a bank took the write lock, so a client opening the shared bank waited behind (or failed against) another process's writer ("database is locked"). Ported from upstream 19.x (oh-my-pi `@oh-my-pi/pi-mnemopi` 19.4.0 and `@oh-my-pi/pi-utils` `initializeSqliteSchema`, MIT), written locally so the four `@oh-my-pi` dependencies stay at 18.12.3. `synchronous=NORMAL` can lose the newest commits on power loss, never corrupt the bank.
- Files: `src/db.ts` `src/core/beam/schema.ts`
- Tests: `test/schema-open-no-lock.spec.ts`
- Upstream issue: none needed; upstream already has it (merged-upstream from 19.4.0 on)
- Status: open (drop at the rebase onto 19.x)

### 42. A memory keeps at most 8 links of each type, and links only to live memories

- What: `EpisodicGraph.ingestMemory` links a new memory to the strongest `MAX_LINKS_PER_TYPE` (8) memories for each of `related_to`, `references` and `ctx` (its own gist `ctx` edge is not counted), and trims earlier links of a re-ingested memory to the same cap. Link candidates come from bounded lookups (the 128 best full-text matches in `fts_working` / `fts_episodes`, and up to 128 memories sharing a fact subject or object), not from a scan of every memory in the bank, and only memories live in some tier (not superseded, not expired) qualify. `findRelatedMemories` follows at most 64 edges per node and hop, strongest first. The `idx_edges_type` index is dropped and a `graph_meta` table is created (change 43 uses it).
- Why: every new memory was linked to every similar memory, so the edge table grew quadratically with the bank and each save and recall slowed with it (upstream #22061, and #14427 for links to retired memories). Measured with `scripts/graph-link-bench.ts` on 2,000 similar notes: median save time 20 ms rising to 142 ms and 4.57 million edges before; 4 ms rising to 7 ms and 52 thousand edges after. Ported from upstream 19.4.8 (`episodic-graph.ts`).
- Files: `src/core/episodic-graph.ts`
- Tests: `test/graph-link-cap.spec.ts`
- Upstream issue: none needed; upstream has it (19.4.8)
- Status: open (drop at the rebase onto 19.x)
- Kept, unlike upstream: the public methods `getGist`, `getEdges` and `scoreMemoryLink` (and their private helpers), which upstream 19.x removed. Not ported here: upstream's fact-pattern and proper-noun rewrites in the same file (change 44 onward).

### 43. Older over-linked memories are trimmed in small slices, on writes and after a sleep

- What: `EpisodicGraph.compactLinks(budgetMs)` applies the cap of change 42 to links written before it existed: it visits sources in key order, one transaction each, remembering its place in `graph_meta` (`link_compaction_cursor`, then `link_compaction_done`), and stops when the budget is spent. `remember` and `rememberBatch` run a 20 ms slice (`compactGraphLinks` in `src/core/beam/store.ts`), and `sleep` and `sleepAllSessions` run a 250 ms slice (not on a dry run). A finished store pays one key lookup. Errors are logged at debug level and never fail the write.
- Why: banks that already grew past the cap would otherwise keep their millions of edges. **This deletes graph edges** (`related_to`, `references`, and `ctx` links to other memories, never the memory rows or the gist and fact edges); only the strongest 8 of each type per memory stay.
- Files: `src/core/beam/store.ts` `src/core/beam/index.ts` `src/core/episodic-graph.ts`
- Tests: `test/graph-link-cap.spec.ts`
- Upstream issue: none needed; upstream has it (19.4.8)
- Status: open (drop at the rebase onto 19.x)

### 44. Only real versions become `version` facts, and metric keys keep letters, not symbols

- What: in `extractAndStoreFacts` a dotted number is a `version` fact only when it is `v`-prefixed or has three parts (`1.2.3`, `1.2.3-beta.1`) and is not a slice of a longer dotted run (an IP address), or when a bare `x.y` follows a version word (`version`, `release`, `upgraded to`, ...). Metric keys are built from the words before the unit with `[^\p{L}\p{N}-]` removed and need at least one letter, so `→` and similar symbols no longer land in keys.
- Why: decimals, prices and IP fragments were stored as `version` facts (upstream #18886, 18.20.0). Ported from upstream 18.20.0.
- Files: `src/core/beam/consolidate.ts`
- Tests: `test/upstream-extraction-fixes.spec.ts`
- Upstream issue: none needed; upstream has it (18.20.0)
- Status: open (drop at the rebase onto 19.x)

### 45. Graph fact objects are whole words; names in any script are participants

- What: the `is`, `has`, `uses` and `works_at` fact patterns in `EpisodicGraph.extractFacts` capture a whole phrase up to punctuation, a line break, a clause connector or the next clause, with the article matched only as a whole word; this replaces our change 33 pattern edit with upstream's wider one. `extractProperNouns` is exported, and pronoun detection for gist participants uses `\p{L}` boundaries, so a Vietnamese `tôi` is no longer stored as the participant `I`.
- Why: facts such as `Drafting is active.` stored the fragment `ctive`, truncated multiword objects, or nothing for `has an ...` (upstream #17511, 18.14.2); names such as `Hà Nội` and words such as `tôi` were mishandled (upstream #16723, 18.13.0). Ported from upstream 18.13.0 and 18.14.2.
- Files: `src/core/episodic-graph.ts`
- Tests: `test/upstream-extraction-fixes.spec.ts` `test/fact-article.spec.ts`
- Upstream issue: none needed; upstream has it (18.13.0, 18.14.2)
- Status: open (drop at the rebase onto 19.x)

### 46. A plain-line extractor answer keeps up to 20 facts

- What: `parseExtractedFactCategories` keeps up to 20 facts (`PLAIN_LINE_FACT_LIMIT`, the same total as the JSON path's four string categories) from a plain-line model answer, not 5. The flat-list helpers that still slice to 5 are unchanged.
- Why: background extraction stored only the first 5 facts of a plain-line answer (upstream #16377, 18.12.4). Ported from upstream 18.12.4.
- Files: `src/core/extraction.ts`
- Tests: `test/upstream-extraction-fixes.spec.ts`
- Upstream issue: none needed; upstream has it (18.12.4)
- Status: open (drop at the rebase onto 19.x)

### 47. Sleep keeps prose as written

- What: `buildSleepSummary` runs AAAK encoding only on single-line memories whose `memory_type` is `fact`; every other memory is joined into the episode verbatim. `eligibleWorkingRows` selects `memory_type` for this. The sleep result `method` and the `consolidation_log` line say `verbatim`, `mixed` or `aaak` (they said `aaak` for every sleep).
- Why: AAAK rewrote punctuation, commands and prose, so consolidated transcripts and notes were altered (upstream 19.4.1, PR #21142). Ported from upstream 19.4.1.
- Files: `src/core/beam/consolidate.ts`
- Tests: `test/upstream-extraction-fixes.spec.ts`
- Upstream issue: none needed; upstream has it (19.4.1)
- Status: open (drop at the rebase onto 19.x)
- Differs from upstream: upstream also narrows the SELECT to drop `timestamp`, `importance` and `metadata_json`; we keep all columns.

### 48. Clipping never splits a surrogate pair

- What: new `clipHead` and surrogate-safe cut points in `clipToWindow` (`src/core/text-window.ts`); the sleep truncation marker uses `clipHead`.
- Why: a cut inside an emoji left a lone surrogate, which JSON-serializes as `\ud83d` and which strict OpenAI-compatible servers reject with HTTP 400 (upstream 18.22.1). Ported from upstream 18.22.1 and 19.4.1.
- Files: `src/core/text-window.ts` `src/core/beam/consolidate.ts`
- Tests: `test/upstream-extraction-fixes.spec.ts`
- Upstream issue: none needed; upstream has it (18.22.1)
- Status: open (drop at the rebase onto 19.x)

### 49. A recall preview of a long memory shows the passage that matches the query

- What: `clipRecallContent(content, limit, query?)` keeps the head preview unless another stretch of the row covers more of the query's words (synonym groups included, CJK matched by substring); then the preview is the window around that stretch, each cut end marked with `…`, never splitting a surrogate pair. `recall` and `recallEnhanced` clip with the query's groups. `truncated` and `full_length` are set exactly as before, and a preview is still at most the cap (500 by default) characters. `Mnemopi.embedQuery(query)` returns the vector `recallEnhanced` would compute, so a caller can bound the wait and pass it as `queryEmbedding`.
- Why: a memory recalled for a passage past its first 500 characters showed only its head (upstream PR #21203, 19.4.1) and a recall caller could not bound the embedding wait (upstream #21173). Ported from upstream 19.4.1.
- Files: `src/core/beam/recall.ts` `src/core/memory.ts`
- Tests: `test/recall-preview-and-embed.spec.ts`
- Upstream issue: none needed; upstream has it (19.4.1)
- Status: open (drop at the rebase onto 19.x)
- Differs from upstream: none in this file; upstream's other `recall.ts` edit (dense search only on vectors stamped with the active embedding model) is change 51.

### 50. Local embeddings run unpadded, one text per pass

- What: `defaultLocalModelInitializer` wraps fastembed's `FlagEmbedding` in `unpadded`, which turns off the tokenizer's padding and embeds each text in its own pass. Vectors are unchanged (pooling ignores padded positions).
- Why: fastembed 3.0.0 pads every input to its 512-token window, so a short recall query cost a whole window of compute and automatic recall timed out into keyword-only results (upstream #22355, 19.4.10). Ported from upstream 19.4.10.
- Files: `src/core/embeddings.ts`
- Tests: `test/recall-preview-and-embed.spec.ts`
- Upstream issue: none needed; upstream has it (19.4.10)
- Status: open (drop at the rebase onto 19.x)
- Not ported: upstream's embedding thread budget (18.13.2, `withEmbedSessionBudget`, about 200 lines in `fastembed-runtime.ts` that patch onnxruntime session creation to stop one recall spinning a thread per core). It depends on our `fastembed-runtime.ts` rewrite (change 8) and on pi-utils, so it is left out pending a decision.

### 51. A model change embeds the whole corpus before it replaces any stored vector

- What: on a model mismatch `reconcileEmbeddingModel` first embeds one probe text with the active model; if the provider answers it embeds every live memory in batches of 128, in memory, and only when every batch came back replaces the stale vectors in one transaction (only rows stamped with another model go; a vector stamped under the active model meanwhile survives). A provider that does not answer, or a failed batch, keeps the old vectors and the next open retries. Rows with no text id or no text are skipped with a logged warning instead of stopping the open or the rebuild. The resume of an interrupted rebuild uses `NOT EXISTS` instead of `NOT IN`, so a stray vector row without a memory id cannot hide every missing memory. Dense recall scores only vectors stamped with the active model (`model IS ?`).
- Why: the old rebuild deleted every vector first, then re-embedded in the background, so a missing key, an unreachable endpoint or a rejected batch left the store with no vectors at all (upstream 18.18.0 and 18.18.1; #18278, #18442). Ported from upstream 18.18.0, 18.18.1 and 19.0 to 19.4.2.
- Files: `src/core/beam/store.ts` `src/core/beam/recall.ts`
- Tests: `test/embedding-rebuild-safety.spec.ts`, and `test/vector-recall-coverage.spec.ts` now stamps its vectors with the active model (they were stamped `test`, which dense recall no longer scores)
- Upstream issue: none needed; upstream has it (18.18.0, 18.18.1)
- Status: open (drop at the rebase onto 19.x)
- Not ported: upstream's `embedding_refusals` table and `null` rows from `embed()` (a hosted provider refusing one input); our `embed()` has no per-input refusals. Also not ported: the hosted-API batch size, oversize-input refit and `onRequestFailed` options.

### 52. A late vector never overwrites newer text or revives a deleted memory

- What: every background embedding write goes through `insertLiveEmbeddings` (`src/core/beam/helpers.ts`), which stores a vector only if its memory is still live and its effective text (`COALESCE(embed_text, content)` for working memories, `content` for episodic ones) still equals the text that was embedded; otherwise the vector is dropped. The query cache is cleared only when a vector was written.
- Why: a slow `embed()` call could finish after the memory was edited or deleted and then store a vector for the old text, or for a memory that no longer exists (upstream #18441, #18503; 18.18.1 and 18.18.4). Ported from upstream 18.18.1 and 18.18.4.
- Files: `src/core/beam/helpers.ts`
- Tests: `test/embedding-rebuild-safety.spec.ts`
- Upstream issue: none needed; upstream has it (18.18.1, 18.18.4)
- Status: open (drop at the rebase onto 19.x)
- Risk: a caller that passes `scheduleEmbedding` text different from the stored effective text silently gets no vector. The spec covers `remember`, `remember` with embed text, `rememberBatch`, `updateWorking` and sleep's episodic summary.

### 53. A local encoder is cached per model

- What: `getLocalModel` keeps one loaded fastembed encoder per model name instead of one for the process.
- Why: a second instance configured for another local model reused the first instance's encoder while stamping its vectors with its own model name (upstream #18562, 18.18.4). Ported from upstream 18.18.4.
- Files: `src/core/embeddings.ts`
- Tests: none of its own (the existing `fastembed-runtime` and `reembed` specs still pass); one process with two local models is not something HAL-M does today.
- Upstream issue: none needed; upstream has it (18.18.4)
- Status: open (drop at the rebase onto 19.x)

### 54. Invalidating a memory also retires the sleep summaries built from it

- What: `invalidate` (`src/core/beam/store.ts`), when it retires a working memory, also sets `valid_until` and `superseded_by` (the replacement id, if any) on every episodic summary of the same session, or global, whose `summary_of` list names that memory (matched as a whole id in the comma list). The other memories such a summary covered stay recallable through their own working rows, which sleep marks consolidated and never trims.
- Why: recall hides an episodic summary only while the working memories it covers are visible; once one was retired the summary came back with the retired memory's text (upstream 18.18.2, "recall returning episodic summaries for working memories that had been invalidated"). Ported from upstream 18.18.2 (the `invalidate` change in `core/beam/store.ts`).
- Files: `src/core/beam/store.ts`
- Tests: `test/invalidate-retires-summaries.spec.ts`
- Upstream issue: none needed; upstream has it (18.18.2)
- Status: open (drop at the rebase onto 19.x)
- Consequence: a summary that covers several memories is retired as a whole when any one of them is invalidated, so its wording about the others is no longer recalled; those others come from their own working rows. Not audited: the retirement of a summary writes no `memory_validations` row (upstream does not either; our `retire` audit row is still written for the invalidated memory).
- Differs from upstream: upstream also wraps `invalidate` in a transaction; ours already runs inside `immediateTransaction`, so nothing was added.
