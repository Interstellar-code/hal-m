# Activity feed back-paging

## Why

`readActivity` (ui/server.ts:2151) returns only the newest `limit` lines:
`lines.slice(-limit).reverse()`. The `.1` rotated file is prepended only while the
current file holds fewer than `limit` lines, so once the current file passes
1,000 lines the backup is never read.

Measured on the live server (2026-12-11): the current log holds 3,292 lines; the
266 `remember` writes from the Hermes migration sit at indices 1,212-2,133. The
newest-1,000 window starts at index 2,292, so those writes are unreachable.
Rotation does not bring them back: after the current file grows past 1,000
lines the `.1` file is never read at all.

The Activity tab therefore cannot show the import writes. The user asked for the
feed to page back so they stay visible.

## Design

### Server: a second cursor, for older pages

The existing `cursor` is `<inode>:<byte offset>` into the current file and is
used by the NDJSON stream to resume (`parseCursor`, `tailActivity`). It cannot
express "the page before this one", so a new, separate cursor is added.

`readActivity` gains an `older` parameter: a byte offset into the current file
from which to start reading backwards. The reply gains `older`, an opaque
token the client sends back to ask for the page before.

Encoding: `<offset>` alone is not enough, because a page may span the `.1`
backup. The cursor carries the byte offset of the oldest line of the page just
returned, plus the file it came from, so the next page can resume there.

    older = "<file>:<offset>"   file is 0 for the current file, 1 for the backup

`file` distinguishes the two files; `offset` is the byte offset just past that
file's line. Both are validated with the same shape as `parseCursor`.

New server behaviour:

- `GET /api/activity?limit=N` — unchanged: newest `N` lines, plus the new
  `older` cursor for the page before them.
- `GET /api/activity?limit=N&older=<cursor>` — the `N` lines immediately
  older than the cursor, plus the `older` cursor for the page before those.
- `older` empty or absent means the newest page (current behaviour).
- `older` at the very start of the log means there is nothing older: the reply
  carries `older: ''` and no lines, and the client hides the button.

`ACTIVITY_MAX` stays 1,000 per page. The number of pages is unbounded; the log
itself is the bound.

### Client: a "Load older" button

A button below the feed list, matching the existing `search-more` pattern
(`<button id="search-more" class="btn" hidden>Show more</button>`):

    <button id="act-older" type="button" class="btn" hidden>Load older</button>

The client keeps `feed.older`, the cursor of the page before the oldest line it
holds. Pressing the button fetches `/api/activity?limit=1000&older=<cursor>`
and appends those lines to the end of `feed.lines` (they are older). The
button hides when the server sends an empty `older`.

The feed keeps its newest-first order: `feed.lines` is newest first, so older
lines are appended at the end. `FEED_KEEP` (1,000) must not truncate them away,
so the keep limit applies to the live tail only, not to paged-in history. The
rendered list is `FEED_SHOW` (300) rows, so `feed.lines` may grow past 1,000
while the view stays at 300 — which is what the user needs.

Filtering must still work over the paged lines: `showLine` filters
`feed.lines`, so a paged line is filtered like any other.

### Files

- `ui/server.ts`: `readActivity` gains the older page; a new parse/format for
  the older cursor; the `/api/activity` route accepts `older`.
- `ui/app.ts`: `Feed` gains `older`; `feedReload` keeps it; a `feedOlder`
  helper appends a page; a "Load older" button and its wiring.
- `ui/index.html`: the button.
- `ui/style.css`: nothing needed if the existing `.btn` class is used.
- `tests/bun/ui-views.spec.ts`: server-side tests for the paged read.
- `tests/bun/feed.spec.ts`: client-side tests for the page append.

## Acceptance

1. `GET /api/activity?limit=1000` on the live server returns the newest 1,000
   lines and an `older` cursor.
2. `GET /api/activity?limit=1000&older=<cursor>` returns the 1,000 lines
   immediately before them, and a cursor for the page before those.
3. Repeating reaches the 266 `remember` rows from the Hermes migration.
4. A cursor at the start of the log returns no lines and an empty `older`.
5. The existing `cursor` (stream resume) and `parseCursor` are untouched.
6. `GET /api/activity?limit=0`, `limit=1001`, `limit=x` still 400.
7. The Activity tab shows a "Load older" button; pressing it appends the older
   page and the list grows.
8. The button hides when the log has nothing older.
