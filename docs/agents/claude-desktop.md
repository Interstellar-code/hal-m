# Claude Desktop (and claude.ai connectors)

**Status: works with the same device key as every other client; setup steps below follow Anthropic's connector docs and have not been re-run for this page.**

## What you get

The six tools. Claude Desktop has no hooks, so there is no automatic recall at the start of a chat; the model decides from the tool descriptions, the server's rules and any instructions you add.

## Install: custom connector

1. In Claude, open Customize, Connectors, Add custom connector.
2. URL: `<server-url>/mcp`.
3. Authentication: No sign-in. Open Request headers and add `Authorization` with the value `Bearer <device-key>`. Type the word `Bearer`, a space and the key: Claude sends the value exactly as entered.
4. Add. Turn the connector on for a chat from the + menu, Connectors.

Request headers is a beta that not every plan has. If it is missing, use the next option.

## Install: local, over stdio

Claude Desktop can also run a local server from `claude_desktop_config.json`. The `mcp-remote` bridge forwards to the HAL-M server:

```json
{
  "mcpServers": {
    "hal-m-memory": {
      "command": "npx",
      "args": ["mcp-remote", "<server-url>/mcp", "--header", "Authorization:${AUTH_HEADER}"],
      "env": { "AUTH_HEADER": "Bearer <device-key>" }
    }
  }
}
```

Restart Claude Desktop afterwards. This file holds the key: keep it private.

## Tell Claude when to use it

Add a line to your preferences or a Project's instructions, for example: "Use the HAL-M memory tools: call memory_recall before answering about past decisions or preferences, and memory_remember (with a kind) for lasting facts. Never save secrets."

## Check

In a new chat ask something you saved earlier. You should see a memory tool call. The Activity tab shows the device name.

## Limits

The dashboard's "MCP connection" card now has a "Claude Desktop and claude.ai" block with the connector settings. Its "Cursor" block is the `mcpServers` JSON with `type: http` that the card used to label "Cursor or Claude Desktop"; that shape suits Cursor and Claude Code, not Claude Desktop's config file.
