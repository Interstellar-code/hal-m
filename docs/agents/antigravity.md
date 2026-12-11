# Google Antigravity

**Status: MCP setup follows Antigravity's documented config; not yet tested against a HAL-M server.**

## Install

`~/.gemini/config/mcp_config.json` (all workspaces) or `<workspace>/.agents/mcp_config.json`:

```json
{
  "mcpServers": {
    "hal-m-memory": {
      "serverUrl": "<server-url>/mcp",
      "headers": { "Authorization": "Bearer <device-key>" }
    }
  }
}
```

This file holds the key. Keep it out of git (`chmod 600` on macOS and Linux). Remote servers must be Streamable HTTP, which `/mcp` is.

Antigravity loads MCP tools lazily by default, so the model may not see the memory tools until it looks for them. Mark `memory_recall` and `memory_remember` eager if you want them always in view (see Antigravity's MCP page for the setting).

## Rules

Put the rules snippet from [concepts.md](concepts.md) in `~/.gemini/config/rules/hal-m.md` with the frontmatter `trigger: always_on`, or in `AGENTS.md` or `GEMINI.md`. Files over 24,000 bytes are cut.

## Check

Ask for something you saved earlier and watch for a memory tool call. Hooks beyond tool-call checks are not confirmed, so there is no recall at the start yet.
