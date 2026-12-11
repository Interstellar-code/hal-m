---
name: hal-m-memory
description: Use HAL-M long-term memory well. Use when the user asks to remember, recall, update or forget something, when past decisions, preferences or conventions would change an answer, or when deciding whether a fact is worth saving across sessions. Covers when to recall, what to save, kinds, tags, replacing instead of duplicating, project versus global memory, and what the save guard refuses.
license: MIT
compatibility: Needs the HAL-M MCP tools (memory_remember, memory_recall, memory_update, memory_forget, memory_stats, memory_get), from the HAL-M plugin or a HAL-M server connected over MCP. Tool names may carry a client-specific prefix.
metadata:
  project: hal-m
  repository: https://github.com/Interstellar-code/hal-m
---

# Using HAL-M memory

HAL-M keeps facts across sessions and repos. This skill is the detailed guide behind the short rules the server sends with its tools. Store upkeep (health, backups, expiry, tags, embeddings) is the `hal-m-admin` skill, not this one.

## Rules (always)

1. Never save secrets, keys, passwords, tokens or credentials. The guard refuses the common ones; do not rely on it.
2. Never save one-off task chatter ("today I ran the tests", "next I will..."). Save what will still matter in a month.
3. Call `memory_forget` only when the user asks to delete that specific memory. To change a fact, use `memory_update`. Never delete to tidy up.
4. When the user says "remember ...", save it without asking again, unless it is a secret: then say so and do not save it.
5. Say what you saved or recalled in one line, with the kind. Do not paste long memories back.

## When to recall

1. Before answering about a past decision, a preference, a convention, or "how do we usually...".
2. At the start of work in a repo, when no memories were put in front of you: one `memory_recall` with the repo or task name.
3. When the user says "what do you remember about ...", "recall ..." or "check memory".

Ask with natural words from the topic, not the whole prompt: a long query matches nothing. Try a second, shorter query before saying nothing was found. A result marked `truncated: true` is cut to 500 characters: read it whole with `memory_get` (id and owner).

## What to save, and how

Save one self-contained fact per call: it should make sense with no other context. Always give `kind`; a save without one is refused.

| Kind | Use it for |
|---|---|
| `preference` | how the user likes things done |
| `instruction` | a rule or a runbook to follow |
| `decision` | a choice made, with the reason |
| `fact` | something true about the user, a system, a person or a project |
| `context` | project state; expires in 14 days |
| `error` | a bug and its cause or fix |
| `artifact` | where something lives (a link, a path, a document) |
| `event` | a dated happening or a session summary |

Also pass:
1. `tags`: 2 to 5 short lowercase topic words (for example `["deploy", "ci"]`). The server tidies them.
2. `importance`: 0 to 1, default 0.5. Use 0.8 or more only for rules the user stated.
3. `expires_in_days` (1 to 365) for anything with a known end date, if the tool offers it.

## Do not duplicate

1. `memory_recall` first. If a close memory exists, change it with `memory_update` (by id and owner) so it keeps its history.
2. Where your tool has a `replaces` argument (the Claude Code plugin does; other MCP clients do not), a new fact that supersedes an old one is saved with `replaces: <old id>`, and the old memory is retired, not deleted.
3. If the guard warns about a near-duplicate, update the existing memory instead of resending with `confirm: true`.

## Project versus global memory

A request runs as one owner: a project's (`project-...`) or `global`. Recall returns that owner's memories and the global ones. A save goes to the owner you are running as, and only that owner's memories can be updated or retired. So:

1. Facts about this repo belong to the project; if the client runs as a project, a plain save lands there.
2. Facts that hold everywhere (the user's habits, tools, accounts they use) belong in global memory. The plugin's tool has `global: true`; another MCP client passes `scope: "global"` on the save. If your tool offers neither and you are running as a project, tell the user that the fact will stay with this project.
3. Never move a memory between owners by saving it again; ask the user.

## When a save is refused

The reply names a rule and never repeats the text.

| Rule | Meaning | What to do |
|---|---|---|
| G1 secret | text looks like a key, token or password | do not retry; tell the user it was refused |
| G2 size | under 15 or over 4000 characters (over 1500 warns) | rewrite shorter and self-contained |
| G3 near-duplicate | a close memory exists | update that one |
| G4 chatter | reads like dated progress | save as `context`, `event` or `decision` if it is truly that, otherwise do not save |

A warning in strict mode needs `confirm: true` on the resend. Use it only when the text is right and the user wants it. A secret or size refusal can never be confirmed.

## Check your work

After a save, the reply has a `memory_id` and `status: stored`. If `status` says `retired` or `expired`, the same text exists hidden: tell the user it can be restored from the dashboard's Review tab, and do not save it again.

More detail: `docs/memory.md` in the HAL-M repository (the save guard, kinds, expiry) and `docs/agents/` (connecting each agent).
