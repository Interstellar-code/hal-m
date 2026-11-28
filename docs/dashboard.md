# Dashboard

```
/hal-m-ui
```

Starts a local web page for your memories and opens it in your browser. The link (with its key after `#`) is shown in the reply and copied to the clipboard. One dashboard runs at a time; it stops when every session that opened it has ended.

## Tabs

1. Map: your memories as a solar system (see below), with live recalls and saves.
2. Memories: every memory, filterable by text, tag, project, reach and kind. Open one to edit it or forget it. New memory (key N) creates one.
3. Activity: the activity log, live, with today's counts and an hourly chart.
4. Search: the same recall Claude uses, as seen from any project, by keyword or keyword + meaning. Searching does not count as a recall.
5. Knowledge: the facts, preferences, instructions, events and relations extracted from your memories.
6. Review: memories worth a second look (never recalled, untagged, stale, low importance), retire candidates with reasons, and a Not live list with Restore. Retire works one memory at a time.
7. Health: what needs action, usage numbers, recalls per day, projects, storage and the version, with an Update button when a release is out.
8. Vocabulary: the shared tags with counts, and proposed tags to admit or alias.
9. Settings: every setting (see [Settings](settings.md)).

Dashboard writes go through the same save guard as Claude's. A memory is `live`, `retired`, `expired` or `lapsed` (its own expiry passed); only Forget deletes.

## The map

| On the map | From the store |
|---|---|
| Sun | the memory store (all live memories) |
| Writer nodules | the writers (claude-code, dashboard, …), sized by count |
| Planets (gas 30+, ice 10–29, rocky, dwarf <3) | git repos, styled by live memory count |
| Crafts (space station at 50+ memories, starship below; the Settings tab's `map.stationMin`) | plain folders (no git repo) |
| Land masses / bands | a project's tags (top 12 by uses) |
| Moons | memory kinds present (one per kind; none for dwarfs and crafts, never for kind unknown; at most 8; size = count) |
| Asteroids | that kind's memories (size = importance, brightness = recalls, colour = writer or recalls or age) |
| Planet asteroid belt | memories of kind `unknown` (old untyped rows; a dwarf's memories) |
| Sun asteroid belt | the true global memories (owner global, saved for every project), gold; the card's "Global (sun belt)" |
| Gold beads (tethers) | a string of gold beads on an arc above the orbit plane, from a global memory to each project it is close to in meaning (up to 3, from the same pairs as the black holes, so `map.linkScore` applies; brighter = closer). Folded to a short stub at both ends until you hover or open that project; then its strings draw in full |
| Probes | a project's memory shared with every project (scope global): a small blue probe circling its planet, station or starship on a dashed blue ring just outside the moons (up to 48 per body); the memory also stays in its kind's swarm; hover names it, a click selects it; the card's "Probes (shared from projects)" |
| Outer galaxy belt | retired, expired, lapsed memories, in ash grey (faded; Restore brings them back) |
| Black-hole pair | similar memories across two projects: two black holes joined by twin violet strands with an "N pairs" label (2+ pairs, cosine ≥ 0.80 by default; the Settings tab's `map.linkMinPairs` and `map.linkScore`) |
| Satellites | the knowledge items mined from the selected memory |
| Recall comet / save comet | a live recall (planet → sun nodule, gold) / a live save (sun nodule → planet, blue) |
| Update beam / forget laser | a live update (green beam) / a live forget (red laser; the memory fades) |
| Clouds / ice cap | needs review / idle 30+ days (clouds when more than a quarter of live memories are kind unknown) |

With embeddings on, a "meaning nebula" under the planets places every memory by what it says, so similar memories cluster across projects. Arrange by reorders the orbits; Find dims everything but matches; Demo plays simulated events without touching the store.

## Security

The server binds `127.0.0.1` only and makes a new random token each start. The link carries it after `#`, which browsers never send; every data route needs it. The page loads no outside files and reads the database read-only; writes go through the engine. Tested on macOS and Linux, not Windows.

## Working on the dashboard

From a checkout, `bun run dev:ui` starts a second dashboard on `127.0.0.1:47175` (`HALM_UI_PORT` changes it) against the same store, reloading on every change in `ui/`.
