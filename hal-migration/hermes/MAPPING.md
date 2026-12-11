# Hermes → HAL-M migration mapping

**Status: imported.** 266 rows are in HAL-M, written through `/mcp` on 2026-12-10 under each row's project owner's `HAL-M-Owner` header and verified with `memory_get` under that same owner: 15 from an earlier pass, 185 project rows, and 66 personal-topic rows (custody, lifeplan42, travel, health). The catalog and the snapshots stay local and untracked (`.gitignore` keeps them out of git); only this mapping and `import-ledger.json` are meant to be readable in the repo. The catalog is not a backup. Keep the original Hermes stores until a separate, verified backup exists.

| Source | Catalog treatment | Proposed HAL-M treatment |
|---|---|---|
| Matrix Switch `working_memory`: current `fact` or `decision` | Keep identity, provenance, scope and lifecycle; group identical trimmed text with a keyed fingerprint. | Review, check for destination duplicates, then consider `fact` / `decision` with `IMPORTED` provenance. A shortlist is not approval. |
| `instruction`, `preference` | Preserve original kind and flag for reaffirmation when otherwise eligible. | Only activate instructions or preferences that are explicitly reaffirmed. |
| `episodic_memory`; `event`, `error`, `artifact`, `context` | Keep original dates and available episode/source links. | Keep historical by default; selectively promote using the corresponding HAL kind, without presenting the event as new. |
| `goal`, `commitment`, `learning`, `observation`, `relationship` | Preserve original kind and flag for explicit mapping. | No automatic conversion. Map reviewed items to an appropriate HAL kind, or leave them in the archive. |
| Older Switch profile | Link overlapping primary IDs to Matrix and flag text/scope differences. Keep unique rows separately. | Matrix lifecycle wins for matching IDs; never restore a retired Matrix row from an older profile copy. |
| Root-default and Neo banks | Retain separate store identity and apply the same review gates. | Review distinct additions; do not silently make them shared. |
| Expired or superseded primary rows | Keep expiry and supersession metadata; archive only. | Do not reactivate or import for ordinary recall. |
| Extracted/canonical/consolidated facts; timelines, instructions, preferences, KG, gists, annotations, edges and conflicts | Catalog separately with available source links, link status, and fact version metadata. Fingerprint free-text references; do not store their values. | Do not replay automatically as standalone memories. Review unique claims against their sources before promoting. |
| Scratchpad and legacy `memories` | Catalog for coverage, without copying text. | No automatic promotion. |
| Embeddings, indexes, logs and other operational tables | Inventory only, where countable without loading a SQLite extension. | Do not copy. Build HAL search data from approved entries as needed. |
| Mental models, Tier-3 wiki, shared surface | Pending separate file inventory; not covered by the four database catalogs. | No import without review. |

## Catalog contract

- `catalog.jsonl`: one entry per cataloged source row. Identity is `source_store` + `source_table` + `source_id`; if an opaque source ID cannot safely be printed, use the SQLite row locator and fingerprint the original ID. Structural references use the same ID treatment. `inventory.json` lists coverage and reconciled counts.
- `content_fingerprint` is HMAC-SHA-256 with a key held only in memory during generation. It supports equality grouping within this catalog, not cross-run comparison. Use the source identity to locate originals; re-read and compare source content locally for a later HAL deduplication pass.
- Dispositions are mutually exclusive. Rules run in this order: overlapping ID, inactive lifecycle, invalid row, admission block, sensitivity screen, reaffirmation, kind mapping, admission warning, scope review, historical context, shortlist. The sensitivity screen is heuristic and the admission pass uses local defaults, not the live HAL configuration.
- A source `global` flag does not authorize HAL-wide visibility. `hal_owner` and `hal_id` stay null until separately approved and written, respectively. Prefer an isolated HAL owner for any future pilot.
- The connected HAL MCP write surface does not accept original IDs or original row timestamps as native write fields. Keep originals here; if native timestamp fidelity is required in HAL, validate an operator-side JSON import in staging before choosing it. Neither route is run by this catalog.

## The read-only archive

The 14 snapshots are also preserved as one read-only archive, separate from every HAL store: `<root>/archive/hermes-history.db` (the root HAL-M resolves). One row per source row, the original payload kept verbatim, plus a coverage ledger that reconciles archived rows against source rows per table. The engine never opens this file, so no archived row can reach recall.

- Built by `bin/archive-build.ts` from the snapshots and the inventory; read by `bin/archive.ts` (`summary`, `search`, `get`, `verify`) and by the dashboard's Archive tab.
- Operational tables are inventory-only and never copied: FTS shadows, vector and embedding tables, `memory_banks`, `sync_meta`, `meta`.
- A row whose text trips the guard's secret rules is stored with its content and payload emptied and a `restricted` marker; it is never indexed, so search cannot surface it. The plaintext stays in the encrypted snapshot only.
- The archive is a preservation record, not an import path: promoting a row into HAL still needs the review and approval above.

## What was imported

266 rows in total. `import-ledger.json` maps each source id to the HAL id it became.

| Destination owner | Rows |
|---|---|
| `project-hermes-switchui-1b34ozs` (SwitchUI) | 116 |
| `project-custody-2026-1uib87b` (custody-2026) | 47 |
| `project-hermes-agent-17c8aue` (Hermes Agent) | 35 |
| `project-switch-agent-zl8ybt` (Switch Agent) | 23 |
| `project-rohits-128whgc` (personal: travel and health) | 13 |
| `project-tool-catalog-r81pz2` (Tool Catalog) | 14 |
| `project-claude-mnemosyne-13x8a59` (Claude Mnemosyne) | 7 |
| `project-servers-12geqxl` (Servers) | 5 |
| `project-lifeplan42-1tmwlcs` (lifeplan42) | 6 |

The route is the MCP write surface, so the proxy's rules apply: the owner comes from the `HAL-M-Owner` header, not from the call; `valid_until` is dropped, `trust_tier` becomes `EXTERNAL_WRITE`, and the source reads `mcp:<client>`. Durable rows were therefore mapped to `fact` or `decision` only, never `context`, `event`, `error` or `artifact`: those four are the kinds the 90-day unused sweep expires, and `context` would have expired after 14 days.

The write carries the row's own text, not the archive's search digest: the digest prefixes every row with `id:`, `content:`, `source:` and `session_id:` lines, which are the archive's bookkeeping and not part of the memory.

The personal-topic rows (custody, lifeplan42, travel, health) were selected from the active reviewable set only, then screened with the same guard as the project rows: the guard's secret rules never tripped, and the only personal data in them is contact details (an email address, a phone number) that belongs with the record.

Rows that were not imported and why:

- **6,798 expired or superseded** rows and **1,466 older duplicates** of Matrix rows: archived only, never reactivated.
- **127 instructions and preferences** that were never reaffirmed: archived only.
- **216 operational errors, 119 raw transcripts** and other transient text: archived only.
- **77 generated `[MODEL_REFRESH_PROPOSAL]` claims** whose source was not verified: archived only.
- **7 `Manifest M302` model-availability errors**, smoke-test markers and one-word replies: noise, not imported.

Everything not imported is preserved whole in the read-only archive below.

