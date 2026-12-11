# Claude Code

**Status: supported, the reference install.** The marketplace install has not been run end to end on a clean machine; see the README note.

## What you get

Six tools, rules in the system prompt, recall of related memories on the first prompt and after a compaction, session summaries, the dashboard and the `/hal-m-*` commands. See the [README](../../README.md).

## Install

```sh
claude plugin marketplace add Interstellar-code/hal-m
claude plugin install hal-m@hal-m
```

Then in a session: `/plugin`, hal-m, configure. For a shared server set `serverUrl` and `serverKey` (the key goes to your keychain), and leave the engine off the PC. Restart Claude Code. Bun must be on the `PATH`.

Without the plugin, plain MCP works too (tools only, no automatic recall):

```sh
claude mcp add --transport http hal-m-memory <server-url>/mcp --header "Authorization: Bearer <device-key>"
```

## Check

Ask something you saved earlier without saying "memory". The first prompt should show related memories, and the Activity tab should show a recall. Stop the server and ask again: the session should say memory is offline and carry on.

## Limits

The plugin needs Bun, and client mode does no knowledge extraction or session summaries on the PC; see [server.md](../server.md).
