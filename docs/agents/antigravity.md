# Google Antigravity

**Status: the MCP config, the eager-tool setting and the rules file follow Antigravity's current docs (read 2026-12-10). Not yet run against a HAL-M server. Run the check at the end and record it in [test-matrix.md](test-matrix.md).**

## What you get

1. The six memory tools, over MCP (Streamable HTTP, which `/mcp` is).
2. The rules, as an always-on rule file. This is the main way Antigravity learns when to recall and save.
3. No automatic recall at the start of a session: the only Antigravity hook I could confirm is `PreToolUse`, so there is nothing to put memories in front of the first prompt yet. The rules tell the model to recall first.

## 1. The MCP server

`~/.gemini/config/mcp_config.json` for every workspace, or `<workspace>/.agents/mcp_config.json` for one:

```json
{
  "mcpServers": {
    "hal-m-memory": {
      "serverUrl": "<server-url>/mcp",
      "headers": { "Authorization": "Bearer <device-key>" },
      "tools": {
        "memory_recall": { "eager": true },
        "memory_remember": { "eager": true }
      }
    }
  }
}
```

Or from a shell: `agy mcp add --type http -H "Authorization: Bearer <device-key>" hal-m-memory <server-url>/mcp`. Then `agy mcp list`.

Two things to know:

1. **The file holds the key.** The docs show only literal header values and do not say that `${VAR}` works, so this is the one agent where the key sits in a file. Keep it out of git (`chmod 600` on macOS and Linux). A workspace file under `.agents/` must not be committed: add it to `.gitignore`, or use the global file.
2. **Tools load lazily by default.** A tool the model has not looked up is not in its context, so it may never call it. `"eager": true` keeps the two tools you need most in view. Without it, the always-on rule below still names them, which helps.

For a repo's own memory, add `"HAL-M-Owner": "project-<id>"` to `headers` in that workspace's file.

## 2. The rules file

`~/.gemini/config/rules/hal-m.md`:

```md
---
trigger: always_on
description: HAL-M long-term memory rules
---
```

followed by the rules snippet from [concepts.md](concepts.md#the-rules-snippet). Files in `rules/` with no frontmatter or an unknown `trigger` are silently dropped, and a file is cut at 24,000 bytes. Instead of a rules file you can put the snippet in `~/.gemini/AGENTS.md` (always active, no frontmatter needed). Keep it static text: never paste generated memory content into either.

## Check

1. `agy mcp list` shows `hal-m-memory` connected.
2. In a new agent chat ask about something you saved earlier, without saying "memory". It should call `memory_recall` first, and the Activity tab shows the call under your device name.
3. Say "remember that ..." and see a `memory_remember` call with a `kind`.
4. Stop the server: the agent should say the memory server is unreachable and carry on.

## Limits

1. No recall at the start of a session (see above).
2. Not confirmed: whether Antigravity passes a server's `instructions` field to the model. The rules file does not depend on it.
3. Tool-call limits and timeouts follow Antigravity's defaults (300 s to connect, 180 s per call); HAL-M answers in well under a second.
