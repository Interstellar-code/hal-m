# OpenCode

**Status: lowest priority. The MCP setup follows OpenCode's documented config and has not been tested against a real OpenCode yet.**

What you get: the six memory tools, plus the usage rules in `AGENTS.md`. What you do not get: recall before the first prompt. OpenCode has a plugin API with a context hook, but this page does not rely on it because it is unverified.

## 1. Add the server

Put this in `opencode.json` in the repo, or in `~/.config/opencode/opencode.jsonc` for every repo:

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

Export `HALM_KEY` with the device key, for example in your shell profile. The key stays out of the file. `oauth: false` stops OpenCode from starting an OAuth flow; HAL-M uses the key.

## 2. Add the rules

Copy the rules snippet from [concepts.md](concepts.md) into `AGENTS.md` in the repo, or into `~/.config/opencode/AGENTS.md` for every repo. Keep it static: do not paste memory content into it.

## 3. Check

1. Run `opencode mcp list`. `hal-m-memory` should show as connected.
2. Run `opencode run "Save a memory: opencode install check, kind fact"`. It should call `memory_remember`.
3. Start a new session and ask `opencode run "What do you remember about the opencode install check?"`. It should call `memory_recall` and find it.

If step 1 shows the server as failed, check that `HALM_KEY` is exported in the shell that starts OpenCode and that the URL ends in `/mcp`.

## Limits

- Recall depends on the model following the `AGENTS.md` rules. There is no hook that forces it.
- Saves from OpenCode are recorded as `mcp:<device>` and cannot pin or replace memories. See [concepts.md](concepts.md).
