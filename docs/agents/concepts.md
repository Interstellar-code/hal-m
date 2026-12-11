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

Recall at the start for agents other than Claude Code needs a small hook or extension per agent. The plan: [HAL-M per-agent install plan](https://claude.ai/artifact/73JpV5GxQxfmsujxN9ukNg). Until it ships, an agent without recall at the start still recalls when the rules tell it to.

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
