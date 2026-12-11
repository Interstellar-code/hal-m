# OpenCode

**Status: lowest priority. MCP setup follows OpenCode's documented config; not yet tested against a HAL-M server.**

## Install

`opencode.json` (or `~/.config/opencode/opencode.jsonc`):

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "hal-m-memory": {
      "type": "remote",
      "url": "<server-url>/mcp",
      "headers": { "Authorization": "Bearer {env:HALM_KEY}" },
      "oauth": false
    }
  }
}
```

Export `HALM_KEY` with the device key. `oauth: false` stops OpenCode trying an OAuth flow; HAL-M uses the key. Add the rules snippet from [concepts.md](concepts.md) to `AGENTS.md`.

## Check

`opencode run` with a question about something you saved earlier. A plugin for recall at the start is possible later and not planned yet.
