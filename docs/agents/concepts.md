# What "automatic" means for each agent

For memory to feel automatic, four things have to be true:

1. **Tools**: the agent can call `memory_remember`, `memory_recall`, `memory_update`, `memory_forget`, `memory_stats` and `memory_get`.
2. **Rules**: the model knows when to use them (recall before answering about past decisions, save lasting facts, always give a `kind`, never save secrets).
3. **Recall at the start**: relevant memories are put in front of the model on the first prompt and after the context is compacted, so it does not have to remember to ask.
4. **A key**: each device has its own, sent as `Authorization: Bearer <key>`.

| | Tools | Rules | Recall at start | How |
|---|---|---|---|---|
| Claude Code | yes | yes | yes | the plugin's hook module |
| Other agents | yes (MCP) | partly | not yet | the server sends rules in its `initialize` reply (`instructions`); agents that show them to the model pick them up. A rules file in the repo or user folder is the fallback |

Recall at the start for agents other than Claude Code needs a small hook or extension per agent. The shared piece is the server route `POST /api/plugin/context` and the script `bin/hal-m-hook.mjs`; the per-agent setup pages say how to wire it in as each one ships. The plan: [HAL-M per-agent install plan](https://claude.ai/artifact/73JpV5GxQxfmsujxN9ukNg). Until an agent is wired, it still recalls when the rules tell it to.

## The context route and the hook script

`POST <server-url>/api/plugin/context` (Bearer key, optional `HAL-M-Owner` header) takes `{ "prompt": "..." }` and returns `{ text, ids, count, ok }`. `text` is what an agent should put in front of the model on the first prompt of a session: the last session's summary, pinned memories, and memories related to the prompt's first sentences. The caller's own (project) memories are listed before global ones; the engine itself ranks by relevance only, and that ranking is not changed. An empty prompt returns only the summary and pinned memories. It reads and never saves; each call is one `recall` line in the Activity tab under the device name.

`bin/hal-m-hook.mjs` is a hook script with no dependencies (Node 18+ or Bun) that calls it:

| Command | Use it as | What it does |
|---|---|---|
| `hal-m-hook.mjs prompt` | a `UserPromptSubmit` hook | on a session's first prompt, prints `{"hookSpecificOutput":{"hookEventName":"UserPromptSubmit","additionalContext":"..."}}`; later prompts print nothing |
| `hal-m-hook.mjs reset` | a `PostCompact` hook | the next prompt gets the context again |

It reads `HALM_URL`, `HALM_KEY` (environment only, never an argument), optional `HALM_OWNER` and `HALM_HOOK_TIMEOUT_MS` (default 4000). It never blocks the agent: with no URL or key, a slow or failing server or a bad answer it prints nothing and exits 0. It writes one empty marker file per session under the temp folder and never prints the key.

The rules text is the same everywhere and is static: it never contains memory content. Do not put generated memory dumps into `AGENTS.md` or similar files; a stale dump there is read at every session.

Transport: the server's `/mcp` is Streamable HTTP, POST only, stateless, with a Bearer key. It has no OAuth, so an agent that tries OAuth first must be told not to.

## The rules snippet

Copy this into `AGENTS.md`, a rules file or your preferences where an agent page asks for it. It is what the server sends in its `initialize` reply with every tool on and the default tag count:

```md
# Long-term memory (HAL-M)
HAL-M keeps facts across sessions and repos. Recall before answering about past decisions, preferences or conventions. Save lasting preferences, conventions, decisions and runbooks the user states, one self-contained fact per call. Never save secrets, credentials or one-off task details.
- memory_remember needs kind (required, a save without it is refused): fact, preference, instruction (a rule or runbook), decision, context (project state), error (a bug note), artifact (a reference) or event.
- With each fact, pass tags: 2 to 5 short lowercase topic words (for example ["git", "ci"]).
- Never save a near-duplicate: memory_recall first, and if a close memory exists, change it with memory_update (by id and owner) instead of saving another.
- memory_recall covers this project's memories and the shared global ones.
- Use memory_forget only to delete.
```

## The usage skill

`skills/hal-m-memory/SKILL.md` is the long version of the rules: when to recall, what to save and with which kind, how to avoid duplicates, project versus global memory, and what to do when the guard refuses a save. It is plain Agent Skills format, so any agent that loads skills can use it. The Claude Code plugin ships it (the plugin's `skills/` folder is loaded automatically). For other agents, copy the `hal-m-memory` folder into the folder where that agent looks for skills; OMP reads skills from `.claude/`, `.codex/` and `.agents/`. The always-on rules above stay the thing that makes recall and saving happen; the skill only adds detail when the agent decides it is needed. Store upkeep (backups, expiry, tags, embeddings) is the separate `hal-m-admin` skill.
