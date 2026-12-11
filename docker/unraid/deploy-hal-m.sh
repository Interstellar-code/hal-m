#!/bin/sh
# Deploy a published HAL-M release on the Unraid box.
#
#   ./deploy-hal-m.sh                 the newest release (:stable)
#   ./deploy-hal-m.sh 0.39.0          that release exactly
#   ./deploy-hal-m.sh --rollback      the release that ran before the current one
#
# It pulls the image, keeps the running one as hal-m:rollback-<version>, recreates
# the container with the same run config it had, and health-checks it. A container
# that does not come up healthy puts the previous release back by itself.
#
# The data folder is a bind mount, so it is never copied, moved or deleted here.
set -eu

IMAGE=ghcr.io/interstellar-code/hal-m
NAME=HAL-M
DATA=/mnt/cache/appdata/hal-m
TS_STATE=/mnt/cache/appdata/hal-m-tailscale
TEMPLATE=/boot/config/plugins/dockerMan/templates-user/my-HAL-M.xml
HEALTH_WAIT=90

# ---- the release to deploy -------------------------------------------------

ROLLBACK=0
WANT='stable'
case "${1:-}" in
  --rollback) ROLLBACK=1 ;;
  '') ;;
  *) WANT="$1" ;;
esac

say() { printf '%s\n' "$*"; }
die() { printf 'hal-m deploy: %s\n' "$*" >&2; exit 1; }


# The release the running container came from, from its image label. Only a
# label that looks like a release counts: an image built before releases
# carried the label (hal-m:local, built from the Dockerfile's base) reports the
# base image's version, and that is not a release to roll back to.
current_version() {
  v=$(docker inspect "$NAME" --format '{{index .Config.Labels "org.opencontainers.image.version"}}' 2>/dev/null || true)
  case "$v" in
    ''|*[!0-9.]*) return 0 ;;
  esac
  printf '%s\n' "$v"
}

if [ "$ROLLBACK" = 1 ]; then
  prev=$(cat /mnt/cache/appdata/hal-m-deployed-previous 2>/dev/null || true)
  [ -n "$prev" ] || die "no previous release recorded at /mnt/cache/appdata/hal-m-deployed-previous"
  WANT="$prev"
  say "== rolling back to $WANT =="
fi

# ---- pull ------------------------------------------------------------------

say "== pulling $IMAGE:$WANT =="
docker pull "$IMAGE:$WANT" || die "cannot pull $IMAGE:$WANT (is the package public, and the tag published?)"

# The version the image declares, so the container and the backup are named after the release.
NEW=$(docker image inspect "$IMAGE:$WANT" --format '{{index .Config.Labels "org.opencontainers.image.version"}}' 2>/dev/null || true)
[ -n "$NEW" ] || NEW="$WANT"
OLD=$(current_version)
say "   release $NEW (running: ${OLD:-unknown})"
[ "$NEW" = "$OLD" ] && say "   already running $NEW; recreating anyway"

# ---- keep the running one, and remember what to roll back to ---------------

if [ -n "$OLD" ]; then
  docker tag "$NAME" "hal-m:rollback-$OLD" 2>/dev/null || true
  printf '%s\n' "$OLD" > /mnt/cache/appdata/hal-m-deployed-previous
  say "   kept hal-m:rollback-$OLD as the rollback"
fi

# ---- recreate with the config the container already has --------------------
# Read from the running container, so this script never drifts from the template.

ENVFILE=$(mktemp)
docker inspect "$NAME" --format '{{range .Config.Env}}{{println .}}{{end}}' \
  | grep -v -e '^PATH=' -e '^HOME=' -e '^HOSTNAME=' -e '^BUN_INSTALL_BIN=' > "$ENVFILE"

trap 'rm -f "$ENVFILE"' EXIT

say "== recreating $NAME on $NEW =="
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d \
  --name "$NAME" \
  --hostname HAL-M \
  --network br0 \
  --ip 192.168.0.60 \
  --entrypoint /opt/unraid/tailscale \
  --env-file "$ENVFILE" \
  -v "$DATA:/data:rw" \
  -v "$TS_STATE:/var/lib/tailscale-state:rw" \
  -v /usr/local/share/docker/tailscale_container_hook:/opt/unraid/tailscale \
  --log-opt max-size=50m --log-opt max-file=3 \
  --shm-size 67108864 \
  --label net.unraid.docker.managed=dockerman \
  --label net.unraid.docker.tailscale.hostname=hal-m \
  --label net.unraid.docker.tailscale.webui='https://[hostname][magicdns]/' \
  "$IMAGE:$WANT" >/dev/null

# ---- health ----------------------------------------------------------------

say "== waiting for health (up to ${HEALTH_WAIT}s) =="
i=0
while [ "$i" -lt "$HEALTH_WAIT" ]; do
  st=$(docker inspect "$NAME" --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' 2>/dev/null || echo gone)
  case "$st" in
    *"running healthy"*) say "   healthy"; break ;;
    *"exited"*|*"dead"*|gone) say "   the container did not stay up: $st"; st=bad; break ;;
  esac
  i=$((i + 1))
  sleep 1
done
case "${st:-}" in
  *"running healthy"*) ;;
  *)
    say "!! $NEW is not healthy; putting ${OLD:-the previous release} back"
    docker logs "$NAME" 2>&1 | tail -30 >&2 || true
    if [ -n "$OLD" ] && docker image inspect "hal-m:rollback-$OLD" >/dev/null 2>&1; then
      docker rm -f "$NAME" >/dev/null 2>&1 || true
      docker tag "hal-m:rollback-$OLD" "$IMAGE:rollback-live"
      docker run -d --name "$NAME" --hostname HAL-M --network br0 --ip 192.168.0.60 \
        --entrypoint /opt/unraid/tailscale --env-file "$ENVFILE" \
        -v "$DATA:/data:rw" -v "$TS_STATE:/var/lib/tailscale-state:rw" \
        -v /usr/local/share/docker/tailscale_container_hook:/opt/unraid/tailscale \
        --log-opt max-size=50m --log-opt max-file=3 --shm-size 67108864 \
        --label net.unraid.docker.managed=dockerman \
        --label net.unraid.docker.tailscale.hostname=hal-m \
        --label net.unraid.docker.tailscale.webui='https://[hostname][magicdns]/' \
        "$IMAGE:rollback-live" >/dev/null
      say "   rolled back to $OLD"
    fi
    exit 1
    ;;
esac

# ---- the template points at what just ran ----------------------------------
# Unraid's Update button pulls <Repository> and recreates: keep it on the tag
# this script deployed, so Update never silently reverts the release.

if [ -f "$TEMPLATE" ]; then
  sed -i "s|<Repository>[^<]*</Repository>|<Repository>$IMAGE:$WANT</Repository>|" "$TEMPLATE"
  say "   template now points at $IMAGE:$WANT"
fi

printf '%s\n' "$NEW" > /mnt/cache/appdata/hal-m-deployed
say "== done: $NAME runs release $NEW =="
