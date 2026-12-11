# Codex CLI

**Status: MCP setup follows OpenAI's documented config; not yet tested against a HAL-M server.**

## Install

`~/.codex/config.toml`:

```toml
[mcp_servers.hal-m-memory]
url = "<server-url>/mcp"
bearer_token_env_var = "HALM_KEY"
startup_timeout_sec = 15
```

Export `HALM_KEY` with the device key; the key stays out of the file. HAL-M has no OAuth, so if Codex tries OAuth first, check Codex's `auth` setting for the server. Codex reads the `instructions` field from the server's `initialize` reply, so it receives the memory rules without extra setup. Add the rules snippet from [concepts.md](concepts.md) to `~/.codex/AGENTS.md` as a fallback.

Per repo memory: add `http_headers = { "HAL-M-Owner" = "project-<id>" }` to a project-level config.

## Check

`codex mcp list`, then ask for something you saved earlier. Recall at the start of a session (a `SessionStart` or `UserPromptSubmit` hook) is planned, not shipped.
