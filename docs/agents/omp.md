# OMP (oh-my-pi)

**Status: MCP setup follows OMP's documented config; not yet tested against a HAL-M server.**

HAL-M's engine is the vendored mnemopi package from OMP, so memories use the same ideas.

## Turn OMP's own memory off

OMP has a built-in memory (`memory.backend`: `local`, `Hindsight` or `Mnemopi`). Running it next to HAL-M duplicates memories and each recall sees only part of them. HAL-M is meant to be the one memory, so disable OMP's backend in `~/.omp/agent/config.yml` (check OMP's docs for the exact key and value for your version). If you keep both, expect duplicates.

## Install

`~/.omp/agent/mcp.json` (user) or `.omp/mcp.json` (one repo):

```json
{
  "mcpServers": {
    "hal-m-memory": {
      "type": "http",
      "url": "<server-url>/mcp",
      "headers": { "Authorization": "Bearer ${HALM_KEY}" }
    }
  }
}
```

Export `HALM_KEY` with the device key. `"type": "http"` is required: without it OMP reads the entry as a stdio server. For a repo's own memory add `"HAL-M-Owner": "project-<id>"` to `headers` in that repo's `.omp/mcp.json`.

Add the rules snippet from [concepts.md](concepts.md) to your `AGENTS.md`. Use the Funnel or Tailscale name, not a LAN IP.

## Check

`/mcp test hal-m-memory` in OMP, then ask for something you saved earlier. `/mcp list` shows which file the server came from.
