# Server and standalone install

## Run it as a server

A 0.38 server also accepts 0.37 PCs: rebuild the server first, then switch the PCs.

One HAL-M store can live on an always-on machine and serve every PC over Tailscale: each Claude Code install points at it instead of keeping its own memory, and other MCP clients can use it too. The repo has the template: `Dockerfile`, `docker-compose.yml`, `docker/` and `.env.example`.

The compose file runs two containers. `tailscale` joins your tailnet as `hal-m` and serves HTTPS on port 443 with a Tailscale certificate (`docker/tailscale/serve.json`, Funnel off). `hal-m` runs `bun ui/server.ts --server` inside the Tailscale container's network, so nothing is published on the host's own network. The image is Debian with Bun 1.4.3; the engine and, by default, the local embedding model are installed when it is built. Data lives in one volume, `/data` (store, settings, vocabulary, activity log, device keys, backups).

## Set up with Dokploy

1. In the Tailscale admin console, make an auth key (Settings, Keys). A tagged key (for example `tag:server`, defined in your ACL policy) keeps the node from expiring with your login. Turn on HTTPS certificates (DNS, HTTPS Certificates) if you have not.
2. In Dokploy, create a Compose app from this GitHub repository (branch or release tag), compose path `docker-compose.yml`.
3. In its Environment tab set `HALM_UI_PASSWORD` (8 or more characters) and `TS_AUTHKEY`. Optional: `HALM_EXPIRE_UNUSED_DAYS` (the daily sweep that expires unused notes, 90 by default, 0 off), `HALM_PUBLIC_URL` (`https://hal-m.<tailnet>.ts.net`, the address shown in copied settings), `HALM_HOSTS`, `HALM_DATA` and `TS_STATE` (host folders), `HALM_BUILD_EMBEDDINGS=0` (no model in the image), `TS_EXTRA_ARGS`. `.env.example` lists them all.
4. Deploy. The first build downloads the engine's packages and the model, so it takes a few minutes.
5. Open `https://hal-m.<tailnet>.ts.net` from a machine on the tailnet and sign in with the password.
6. Settings, MCP connection: create a key for each device. A key is shown once; revoke one there when a device is gone.

7. On each PC, set the plugin's `serverUrl` (the address above) and `serverKey` (that device's key), in Claude Code (`/plugin`, hal-m, configure), and start a new session.
8. Other MCP clients use `POST <address>/mcp` with `Authorization: Bearer <key>`; the dashboard copies the JSON for you. A save is recorded as `mcp:<device name>`. Clients that speak only stdio, such as Claude Desktop, may need the `mcp-remote` bridge (`npx mcp-remote <address>/mcp --header "Authorization: Bearer <key>"`).

Without Dokploy, copy `.env.example` to `.env`, fill it in and run `docker compose up -d --build` in the checkout.

## Unraid notes

- Keep both host folders on a pool disk path such as `/mnt/cache/appdata/...` (the defaults), not `/mnt/user/...`. SQLite's write-ahead log needs shared memory and locking that the `/mnt/user` FUSE layer does not handle reliably, which can corrupt the store.
- The container starts as root, gives the data folder to uid 99, gid 100 (`nobody:users`, the owner of appdata on Unraid) and runs the server as that user. Elsewhere, set `PUID` and `PGID` (environment or build args) to the owner you want; 0 is refused. Started with `--user`, it runs as that user and exits with a message when it cannot write to the data folder.
- Without Dokploy or compose, see [Plain Unraid container](#plain-unraid-container) below.
- Back up the appdata folder (for example with the Appdata Backup plugin). The server also backs its store up once a day into `/data/backups` (keeping the newest 10, setting `storage.backupsKeep`); a copy off the cache drive is still yours to keep.

## Upgrade

Redeploy (pull the new tag and rebuild). The data volume is kept; the Health tab's Update button is hidden in server mode.

## What the server does

For every PC: once a day it backs the store up and runs the unused-expiry sweep for every project; each PC's saves and recalls land in the server's activity log (the Activity tab and the live map show them as Claude's, with the device name in the line); and each project's name and kind reach the server's registry at a session start, so the map names them.

Client mode does not do everything: on a PC with `serverUrl` set there is no knowledge extraction, no session summaries, and `/hal-m-tags`, `/hal-m-import`, `/hal-m-knowledge` and `/hal-m-embed` answer that they run on the server. Run those on the server, for example `docker compose exec hal-m bun /app/bin/vocab.ts --root /data list`. When the server does not answer, the session marks memory offline for 60 seconds ("HAL-M · memory offline") and Claude works without it.

## Security

The dashboard needs the password (30-day cookie, a pause after 5 wrong tries), and `/api/plugin/*` and `/mcp` need a device key; the server stores only each key's SHA-256. Reach it only through Tailscale: do not publish port 8787 or turn on Funnel.

## Names since 0.38

Since 0.38.0 the server reads `HALM_*` and, as a fallback, the old `MNEMOSYNE_*` names (the new name wins when both are set), and the image bakes no default an operator can set. The owner header is `HAL-M-Owner` (`Mnemosyne-Owner` still works) and the sign-in cookies are `halm_session` and `__Host-halm_session` (the old names are still accepted). `.env.example` shows the new names; an existing `.env` or Unraid container with `MNEMOSYNE_*` keeps working unchanged.

## Plain Unraid container

This runs the server as one ordinary Unraid container, editable in the Docker tab, with its own LAN address and its own Tailscale name (`https://hal-m.<tailnet>.ts.net` on port 443, a real certificate), using Unraid's built-in Tailscale option instead of the compose file's sidecar. No auth key is needed: you approve the device once through a link. The template is `docker/unraid/my-HAL-M.xml`.

Set up in an Unraid terminal (or `ssh root@<unraid>`):

1. A published release is pulled, not built: no checkout, no Bun install, no embedding model download on the box.
   ```sh
   docker pull ghcr.io/interstellar-code/hal-m:stable
   ```
   Each release also publishes `ghcr.io/interstellar-code/hal-m:X.Y.Z`, so a version can be pinned. Building locally is still there for a checkout under test: `cd /mnt/cache/appdata/hal-m-src && docker build -t hal-m:local .`, then point the template at `hal-m:local`.
2. Copy the template and fill in three values: `MyIP` (a free address on your `br0` LAN, or leave it empty), the dashboard password (8 or more characters), and the public URL (`https://hal-m.<tailnet>.ts.net`):
   ```sh
   cp docker/unraid/my-HAL-M.xml /boot/config/plugins/dockerMan/templates-user/
   nano /boot/config/plugins/dockerMan/templates-user/my-HAL-M.xml
   ```
   You can also leave the values empty and fill them in the web UI (Docker, Add Container, template "HAL-M", Apply).
3. Create the folders and start it (the web UI's Apply does the same):
   ```sh
   mkdir -p /mnt/cache/appdata/hal-m /mnt/cache/appdata/hal-m-tailscale
   php /usr/local/emhttp/plugins/dynamix.docker.manager/scripts/rebuild_container HAL-M
   ```
   `rebuild_container` leaves a container stopped when it is not set to autostart: turn autostart on in the Docker tab, or run `docker start HAL-M`.
4. `docker logs HAL-M` prints `To authenticate, visit: https://login.tailscale.com/a/...` the first time. Open it and approve the device `hal-m`. In the Tailscale admin console (Machines), use the device's menu to Disable key expiry, or it drops off the tailnet after 180 days. Tailscale must have MagicDNS and HTTPS certificates turned on.
5. Open `https://hal-m.<tailnet>.ts.net`, sign in, and go on with step 6 of the Dokploy steps above (device keys, then each PC's `serverUrl` and `serverKey`).

### What the template sets

- Unraid's Tailscale option installs Tailscale into the container at start, which needs root; the image starts as root and drops to `PUID:PGID` (99:100) before the server starts.
- Settings are `HALM_*`. A container made from the 0.37 template keeps its `MNEMOSYNE_*` keys and works as it is; the 0.38 template (`docker/unraid/my-HAL-M.xml`) has the new key names for a fresh install.
- `HALM_BIND=127.0.0.1`: only Tailscale Serve (userspace networking, port 8787) reaches the app; the LAN address answers nothing.
- `ORG_ENTRYPOINT=/bin/sh` and `ORG_CMD=/app/docker/entrypoint.sh`: the web UI's Apply passes the image's start command to the Tailscale hook, but a command-line `rebuild_container` does not, and without these the container exits right after Tailscale starts.
- `TailscaleStateDir` on its own appdata folder, so a rebuild stays logged in.

### Deploying a release

A release is a tag `vX.Y.Z` on `main` whose `.claude-plugin/plugin.json` already says `X.Y.Z`. Pushing the tag runs `.github/workflows/release.yml`, which refuses to publish when the two disagree, then builds and pushes `ghcr.io/interstellar-code/hal-m:X.Y.Z` and moves `:stable` to it. After the image and compatibility checks pass, the workflow creates a GitHub Release with generated notes; an existing release is left unchanged on reruns.

On the server, `docker/unraid/deploy-hal-m.sh` deploys one:

```sh
./deploy-hal-m.sh              # the newest release (:stable)
./deploy-hal-m.sh 0.39.0       # that release exactly
./deploy-hal-m.sh --rollback   # the release that ran before this one
```

It pulls the image, keeps the running one as `hal-m:rollback-<version>`, recreates the container with the config it already has, and health-checks it. A container that does not come up healthy puts the previous release back by itself. The data folder is a bind mount, so it is never copied, moved or deleted. The Unraid template's `Repository` is rewritten to the tag that was deployed, so Unraid's Update button pulls that release rather than silently reverting to what it held before.

The script keeps Tailscale Funnel on only when the template's Tailscale Serve setting is `funnel` (`<TailscaleServe>funnel</TailscaleServe>`). Funnel puts the dashboard and `/mcp` on the public internet, behind the password and the device keys; leave the setting at `serve` unless you need that.

## Move a PC's memory to the server

Once, before that PC switches to `serverUrl`:

1. On the PC, take a consistent copy of the store with `sqlite3` (without it, from a checkout, `bun bin/memories.ts --store ~/.hal-m/store backup /tmp/mnemo` writes `/tmp/mnemo/backups/mnemopi-<stamp>.db`; copy that file in step 3 instead):
   ```sh
   sqlite3 ~/.hal-m/store/mnemopi.db "VACUUM INTO '/tmp/mnemopi.db'"
   ```
2. On Unraid, stop the server and keep a copy of its data:
   ```sh
   docker stop HAL-M
   cp -a /mnt/cache/appdata/hal-m /mnt/cache/appdata/hal-m-premigrate
   rm -f /mnt/cache/appdata/hal-m/store/mnemopi.db*
   ```
3. From the PC, copy the store and the files that go with it (project names, tags, activity, map layout). Leave out `config.json` and `embeddings.json` (they hold the PC's own paths) and never overwrite the server's `server-secret` or `keys.json`:
   ```sh
   scp /tmp/mnemopi.db root@<unraid>:/mnt/cache/appdata/hal-m/store/
   cd ~/.hal-m && scp projects.json vocabulary.json tags-proposed.json activity.jsonl* activity-daily.json meaning.json root@<unraid>:/mnt/cache/appdata/hal-m/
   ```
4. On Unraid, give the files to the server's user and start it; the Health tab's total should match the PC's:
   ```sh
   chown -R 99:100 /mnt/cache/appdata/hal-m && docker start HAL-M
   ```

### Upgrade the Unraid container

```sh
cd /mnt/cache/appdata/hal-m-src && git fetch --tags && git checkout v<new version>
docker build -t hal-m:local .
php /usr/local/emhttp/plugins/dynamix.docker.manager/scripts/rebuild_container HAL-M
```

The data and the Tailscale login are kept; the dashboard password stays in the template.

## Coming from a Mnemosyne server (0.36 / 0.37)

The server address changes from `https://mnemosyne.<tailnet>.ts.net` to `https://hal-m.<tailnet>.ts.net`, so set the new address as `serverUrl` on every PC and as `HALM_PUBLIC_URL` (and in `HALM_HOSTS` if you set it).
- Unraid: stop the old container, move `appdata/mnemosyne` to `appdata/hal-m` (and `mnemosyne-src` to `hal-m-src`), install `my-HAL-M.xml` with your password copied over, remove the old container and its template, then build and rebuild as above. The new Tailscale name logs in again: approve the device, turn off its key expiry, and remove the old `mnemosyne` device.
- Compose or Dokploy: the data folder defaults stay as they were. Run `docker compose up -d --build --remove-orphans` so the old `mnemosyne` container is removed, and approve the `hal-m` device in Tailscale.

## Standalone install (without Claude Code)

The engine and the MCP proxy can be installed without Claude Code, all under one folder you name. From a checkout of a release tag, with Bun on the PATH:

```sh
bun bin/install-engine.ts --root ~/.switch/memory            # embeddings off
bun bin/install-engine.ts --root ~/.switch/memory --embeddings   # also downloads the local model once
```

`--root` must be an absolute path to a new or empty folder, or to one an earlier install made (it holds `.hal-m-root`); any other non-empty folder is refused. `--store <abs dir>` puts the store somewhere else (default `<root>/store`), but not inside `<root>/engine` or `<root>/plugin`, which each install replaces. It prints one JSON line (`ok`, `root`, `engine`, `build`, `cli`, `store`, `launcher`, `proxy`) and creates what is missing:

| Path | What | Mode |
|---|---|---|
| `engine/` | the engine, staged and swapped in | 700 |
| `store/` | the memory store | 700 |
| `model-cache/` | the local model (`PI_CONFIG_DIR`) | 700 |
| `plugin/bin`, `plugin/hooks` | the proxy and the files it imports | folders 700, files 644 |
| `bin/hal-m-mcp` | the launcher | 700 |
| `config.json`, `vocabulary.json` | settings and tags | 600 |
| `activity.jsonl` | the activity log | 600 |
| `activity-daily.json` | per-day counts for the dashboard, written beside the log | 600 |
| `.hal-m-root` | marks the folder as a root | 600 |

Point an MCP client at `<root>/bin/hal-m-mcp`, as in [Other MCP clients](memory.md#other-mcp-clients). The checkout is not needed after the install. The engine, the launcher and the proxy files are replaced at each run (a run with the same tag is a full reinstall); an existing store, `config.json`, `vocabulary.json` and `activity.jsonl` are kept as they are. The new engine is swapped in only after it answers `initialize` and `tools/list` (and, with `--embeddings`, a remember and a recall), so a failed install leaves the previous engine working and exits 1.

Known limits: Bun keeps its caches under `$HOME` unless you set `BUN_INSTALL_CACHE_DIR` and `BUN_RUNTIME_TRANSPILER_CACHE_PATH=0`, and the engine's logger may write under `$HOME` when it logs an error. Two installs at once share `<root>/engine.lock`: the second waits up to 10 minutes, then exits 3.

## Update without Claude Code

It updates the data folder in `HALM_ROOT`, else `~/.hal-m`, else `~/.claude/mnemosyne` (set `HALM_ROOT` for a standalone root such as `~/.switch/memory`). With Bun on the PATH, from any checkout of 0.28.0 or later:

```sh
bun bin/update.ts               # install the latest release
bun bin/update.ts --from .      # install this checkout instead
```

It stages the new engine and plugin copy beside the old ones and swaps them in only when they work; your store, `config.json`, vocabulary and activity log are never touched. Options: `--tag vX.Y.Z`, `--force` (reinstall or downgrade), `--wait 600` (wait for running engines), `--stop-engines`. Exit codes: 0 done, 1 failed, 2 engines still running, 3 another install holds the lock.

On Windows, each update adds an Update HAL-M Start Menu entry, and the dashboard's Health tab offers an Update button. Restart Claude Desktop and other MCP clients afterwards; open chats keep the old engine until then.
