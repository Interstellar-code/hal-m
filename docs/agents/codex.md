# Codex CLI

**Status: the MCP config and hooks follow OpenAI's documented formats; not yet run against a real Codex and a HAL-M server. Run the check at the end and record the result in [test-matrix.md](test-matrix.md).**

## What you get

1. The six memory tools, over MCP.
2. The rules: Codex reads the `instructions` field from the server's `initialize` reply. The `AGENTS.md` snippet below is the fallback.
3. Memories in front of the first prompt of each session, and again after a compaction, from a small hook script.

## Install

### 1. The MCP server

`~/.codex/config.toml`:

```toml
[mcp_servers.hal-m-memory]
url = "<server-url>/mcp"
bearer_token_env_var = "HALM_KEY"
startup_timeout_sec = 15
```

Put the key in your shell profile, not in the file: `export HALM_KEY=<device-key>`. HAL-M has no OAuth; if Codex tries OAuth first, check its `auth` setting for this server. For one repo's own memory add `http_headers = { "HAL-M-Owner" = "project-<id>" }` to a project-level config.

### 2. The hook script

```sh
mkdir -p ~/.hal-m/bin
curl -fsSL https://raw.githubusercontent.com/Interstellar-code/hal-m/main/bin/hal-m-hook.mjs -o ~/.hal-m/bin/hal-m-hook.mjs
```

It needs Node 18 or later (or Bun) and no packages. Also export `HALM_URL=<server-url>` in your profile. For a repo's own memory export `HALM_OWNER=project-<id>` there; without it the owner is `global`. See [concepts.md](concepts.md#the-context-route-and-the-hook-script) for what it does and what it never does.

### 3. The hooks

`~/.codex/hooks.json` (add these entries to an existing file's `hooks` object if you already have one):

```json
{
  "hooks": {
    "UserPromptSubmit": [
      { "hooks": [{ "type": "command", "command": "node ~/.hal-m/bin/hal-m-hook.mjs prompt", "timeout": 10, "statusMessage": "HAL-M memory" }] }
    ],
    "PostCompact": [
      { "hooks": [{ "type": "command", "command": "node ~/.hal-m/bin/hal-m-hook.mjs reset", "timeout": 5 }] }
    ]
  }
}
```

Codex asks you to review and trust a new hook before it runs: in the CLI run `/hooks` and trust both. A changed hook file needs trust again. A project's `.codex/hooks.json` needs the project to be trusted too.

### 4. Rules fallback

Add the rules snippet from [concepts.md](concepts.md#the-rules-snippet) to `~/.codex/AGENTS.md`. Keep it static text: never paste generated memory content there.

## Check

1. `codex mcp list` shows `hal-m-memory`.
2. In a new session, ask about something you saved earlier without saying "memory". The Activity tab should show a `recall` from your device name before the model answers, and the answer should use it.
3. Ask a second question: no second recall line from the hook.
4. Run `/compact`, then ask again: the hook recalls once more.
5. Stop the server and start a session: Codex starts normally, with no memory text.

## Limits

1. Hooks are skipped until trusted. With `[features] hooks = false` in `config.toml` they do not run at all; the rules and tools still work.
2. A hook cannot add text after a compaction itself (`PostCompact` output is ignored); `reset` makes the next prompt do it.
3. `PreCompact`, `Stop` and `SessionEnd` are not used.
