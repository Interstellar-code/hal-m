# Connect an agent to HAL-M

HAL-M is one memory for every coding agent. Pick your agent below. Each page says what you get, how to install it, and how to check that it works.

| Agent | What you get today | Page |
|---|---|---|
| Claude Code | The plugin: tools, automatic recall on the first prompt and after compaction, rules, commands | [claude-code.md](claude-code.md) |
| Claude Desktop | Tools through a custom connector | [claude-desktop.md](claude-desktop.md) |
| OMP (oh-my-pi) | Tools through MCP, automatic recall on the first prompt (hook), OMP's own memory switched off | [omp.md](omp.md) |
| Codex CLI | Tools through MCP, automatic recall on the first prompt and after a compaction (hooks) | [codex.md](codex.md) |
| Google Antigravity | Tools through MCP, rules as an always-on file; no recall at the start yet | [antigravity.md](antigravity.md) |
| OpenCode | Tools through MCP | [opencode.md](opencode.md) |

How it fits together, and what "automatic" means for each agent: [concepts.md](concepts.md). What has been checked on which agent version: [test-matrix.md](test-matrix.md).

## What you need

1. A running HAL-M server ([docs/server.md](../server.md)) reachable from the PC, for example over Tailscale or Funnel.
2. A device key: dashboard, Settings, MCP connection, create a key. It is shown once, with a copy block for each agent below. Make one per agent per PC if you want a readable activity log (a save is recorded as `mcp:<device name>`); one key for several agents works too.
3. Keep the key out of files you commit. Where an agent can read it from an environment variable, use that.

In every snippet in these pages, `<server-url>` is your server's address (for example `https://hal-m.<tailnet>.ts.net`) and `<device-key>` is the key. Nothing here holds a real key.

## The memory scope

Every agent can reach both kinds of memory:

1. **Project memory**: one owner per repo (`project-<id>`).
2. **Global memory**: shared by every repo (`global`).

A request names one owner in the `HAL-M-Owner` header. Recall returns that owner's memories plus the global ones; a save or edit only touches the caller's own owner. With no header the owner is `global`. So a config inside a repo can add `HAL-M-Owner: project-<id>`, and a user-level config leaves it out. The Claude Code plugin does this for you through its `scope` option.

## Checking that it works

Each agent page ends with a short check. The common version:

1. Ask the agent something you saved earlier, without saying "memory". It should call `memory_recall` by itself.
2. Say "remember that ..." and see a `memory_remember` call. The save needs a `kind`.
3. In the dashboard's Activity tab the call shows under the device name.

## When something is wrong

1. **401 or "unauthorized"**: the key is wrong or revoked. Make a new one. Too many bad keys in a minute pauses the server for that minute.
2. **Tools do not show up**: the agent may load tools lazily or need a restart; see its page. Check `tools.externalAllow` in `config.json` ([settings](../settings.md)).
3. **The agent never recalls on its own**: the rules did not reach the model. The server sends short rules in its `initialize` reply, but not every agent shows them to the model; add the rules snippet from the agent's page.
4. **A save is refused**: it needs `kind`, and the guard refuses secrets, very short text and text over 4000 characters ([memory.md](../memory.md)).
5. **The server is unreachable**: use the server's Tailscale or Funnel name, never a LAN IP. Some runtimes fail on LAN addresses while Tailscale is up.
