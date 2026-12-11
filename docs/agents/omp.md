# OMP (oh-my-pi)

**Status: written against `@oh-my-pi/pi-coding-agent` 19.4.11 (its source was read for the setting, the hook events and the MCP file format). The `hal-m-omp-hook` file is tested against a fake OMP hook API, not yet inside a real OMP. Run the check at the end and record it in [test-matrix.md](test-matrix.md).**

HAL-M's engine is the vendored mnemopi package from OMP, so the two share ideas but not data.

## What you get

1. The six memory tools, over MCP.
2. The rules (the server's `instructions`, plus the `AGENTS.md` snippet as a fallback).
3. Memories in front of the first prompt of each session, and again after a switch, clear or compaction.

## 1. Turn OMP's own memory off

HAL-M is meant to be the one memory. OMP's built-in memory (setting `memory.backend`, with the values `off`, `local`, `hindsight`, `mnemopi` and `sharpshooter`) would run beside it: two stores, duplicated saves, and each recall seeing only part. The default is `off`. Check yours:

```sh
omp config get memory.backend
```

If it prints anything but `off`, switch it off and write down what it was, so you can switch it back:

```sh
omp config set memory.backend off
```

Your existing OMP memories are not deleted by this; they just stop being used. Import into HAL-M is a separate step (`/hal-m-import` in Claude Code). If you want to keep OMP's own memory as well, expect duplicates and leave the setting alone.

## 2. The MCP server

`~/.omp/agent/mcp.json` for every repo, or `.omp/mcp.json` inside one repo:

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

Put the key in your shell profile: `export HALM_KEY=<device-key>`. `"type": "http"` is required; without it OMP reads the entry as a stdio server and says it needs a `command`. For a repo's own memory, add `"HAL-M-Owner": "project-<id>"` to `headers` in that repo's `.omp/mcp.json`. Use the Funnel or Tailscale name for `<server-url>`, never a LAN IP: Bun-based OMP can fail on LAN addresses while Tailscale is up.

## 3. The hook

```sh
mkdir -p ~/.omp/agent/hooks/pre
curl -fsSL https://raw.githubusercontent.com/Interstellar-code/hal-m/main/bin/hal-m-omp-hook.ts -o ~/.omp/agent/hooks/pre/hal-m.ts
```

Also export `HALM_URL=<server-url>` in your profile, and `HALM_OWNER=project-<id>` for a repo's own memory (without it the owner is `global`). The file has no imports and reads only these variables. On the first prompt of a session it asks `POST /api/plugin/context` and adds the answer as a hidden message; after `session_switch`, `session_clear`, `session_start` or `session_compact` it does so again. With no URL or key, or on any error or a slow server (4 s), it adds nothing. See [concepts.md](concepts.md#the-context-route-and-the-hook-script).

## 4. Rules fallback

Add the rules snippet from [concepts.md](concepts.md#the-rules-snippet) to `AGENTS.md` (OMP reads it and `CLAUDE.md`). Keep it static text: never paste generated memory content there. Optionally copy the `skills/hal-m-memory` folder into a skills folder OMP reads (`.claude/skills`, `.codex/skills` or `.agents/skills`).

## Check

1. Start OMP; `/mcp test hal-m-memory` passes and `/mcp list` shows `~/.omp/agent/mcp.json` (or the repo file) as the source.
2. Ask about something you saved earlier without saying "memory". The Activity tab shows a `recall` from your device name before the model answers.
3. Ask a second question: no new recall line from the hook.
4. `/compact` (or switch session), then ask again: it recalls once more.
5. Stop the server and start OMP: it starts normally with no memory text.

## Limits

1. Not verified: that `/compact` fires `session_compact` in every OMP version, and the hook folder name for versions other than 19.4.11.
2. The hook adds context only; saving is the model's job through `memory_remember`, guided by the rules.
3. `omp config set` changes the global config; a repo can still override `memory.backend` in its `.omp` folder, so check `omp config get memory.backend` inside the repo too.
