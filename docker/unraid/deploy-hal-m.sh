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
  if [ -n "$prev" ]; then
    WANT="$prev"
    say "== rolling back to $WANT =="
  elif docker image inspect hal-m:rollback-running >/dev/null 2>&1; then
    # The pointer is gone, but the image the container had before the last
    # deploy is kept: rolling back to it again works as often as needed.
    WANT="rollback-running"
    say "== rolling back to the image kept from the last deploy =="
  else
    die "no previous release recorded at /mnt/cache/appdata/hal-m-deployed-previous, and no kept image to roll back to"
  fi
fi

# ---- pull ------------------------------------------------------------------

say "== pulling $IMAGE:$WANT =="
if [ "$WANT" = "rollback-running" ]; then
  # The kept image is already here; there is nothing to pull.
  docker tag hal-m:rollback-running "$IMAGE:rollback-live"
  WANT="rollback-live"
else
  docker pull "$IMAGE:$WANT" || die "cannot pull $IMAGE:$WANT (is the package public, and the tag published?)"
fi

# The version the image declares, so the container and the backup are named after the release.
NEW=$(docker image inspect "$IMAGE:$WANT" --format '{{index .Config.Labels "org.opencontainers.image.version"}}' 2>/dev/null || true)
[ -n "$NEW" ] || NEW="$WANT"
OLD=$(current_version)
OLD_IMAGE=$(docker inspect "$NAME" --format '{{.Image}}' 2>/dev/null || true)
say "   release $NEW (running: ${OLD:-unversioned ${OLD_IMAGE:-none}})"
[ "$NEW" = "$OLD" ] && say "   already running $NEW; recreating anyway"

# ---- keep the running one, and remember what to roll back to ---------------

# The image the running container uses is kept by id, not by release name: an
# image built before releases carried no release label, and there is still one
# to go back to. The release name, when there is one, names the backup too.

if [ -n "$OLD_IMAGE" ]; then
  docker tag "$OLD_IMAGE" hal-m:rollback-running >/dev/null 2>&1 || true
  if [ -n "$OLD" ]; then
    docker tag "$OLD_IMAGE" "hal-m:rollback-$OLD" >/dev/null 2>&1 || true
    # The previous release is only the one before this one: recording the
    # release that is running now would make --rollback redeploy it.
    if [ "$OLD" != "$NEW" ]; then
      printf '%s\n' "$OLD" > /mnt/cache/appdata/hal-m-deployed-previous
      say "   kept hal-m:rollback-$OLD as the rollback"
    else
      say "   kept hal-m:rollback-running (already on $NEW)"
    fi
  else
    say "   kept hal-m:rollback-running (the running image had no release label)"
  fi
fi

# ---- recreate with the config the container already has --------------------
# The container's environment, written out in full. The Unraid hook needs
# TAILSCALE_* and HOST_* to bring Tailscale up, and the server needs its own
# keys; reading them back from the running container loses them, because a
# container this script made only has what the script last gave it.

ENVFILE=$(mktemp)
{
  echo "HOST_OS=Unraid"
  echo "HOST_CONTAINERNAME=$NAME"
  echo "HOST_HOSTNAME="
  echo "TZ="
  echo "PUID=99"
  echo "PGID=100"
  echo "ORG_ENTRYPOINT=/bin/sh"
  echo "ORG_CMD=/app/docker/entrypoint.sh"
  echo "TAILSCALE_STATE_DIR=/var/lib/tailscale-state"
  echo "TAILSCALE_HOSTNAME=hal-m"
  echo "TAILSCALE_SERVE_PORT=8787"
  echo "TAILSCALE_USERSPACE_NETWORKING=true"
  echo "TAILSCALE_USE_SSH=false"
  # The server's own settings, read from the Unraid template: it is the source
  # of truth, and a deploy must not depend on the container it is replacing.
  # The template names them HALM_* or MNEMOSYNE_* depending on its age, so
  # each setting is looked up by its Target, whichever prefix it carries.
  if [ -f "$TEMPLATE" ]; then
    for setting in UI_PASSWORD BIND PUBLIC_URL EXPIRE_UNUSED_DAYS; do
      value=$(sed -n "s/.*Target=\"[A-Z_]*${setting}\"[^>]*>\([^<]*\)<.*/\1/p" "$TEMPLATE" | head -1)
      [ -n "$value" ] || continue
      case "$setting" in
        UI_PASSWORD) echo "MNEMOSYNE_UI_PASSWORD=$value" ;;
        BIND) echo "MNEMOSYNE_BIND=$value" ;;
        PUBLIC_URL) echo "MNEMOSYNE_PUBLIC_URL=$value" ;;
        EXPIRE_UNUSED_DAYS) echo "MNEMOSYNE_EXPIRE_UNUSED_DAYS=$value" ;;
      esac
    done
  fi
} > "$ENVFILE"

# Funnel (public access) is opt-in: only when the Unraid template says so. The Tailscale hook resets serve and
# funnel at every start, so a recreated container without this would be tailnet-only again.
if [ -f "$TEMPLATE" ] && grep -q '<TailscaleServe>funnel</TailscaleServe>' "$TEMPLATE"; then
  echo "TAILSCALE_FUNNEL=true" >> "$ENVFILE"
fi

grep -q '^MNEMOSYNE_UI_PASSWORD=.' "$ENVFILE" \
  || die "no dashboard password in $TEMPLATE; set one in Unraid and try again"
grep -q '^MNEMOSYNE_BIND=.' "$ENVFILE" \
  || die "no bind address in $TEMPLATE; set one in Unraid and try again"
# The Tailscale state directory is what holds the approved device identity.
# Without it the container registers a new node and needs approving by hand,
# so a deploy stops here rather than quietly losing the identity.
grep -q '^TAILSCALE_STATE_DIR=.' "$ENVFILE" \
  || die "no Tailscale state directory in the environment; refusing to replace the container"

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
    say "!! $NEW is not healthy; putting the previous image back"
    docker logs "$NAME" 2>&1 | tail -30 >&2 || true
    # The image the container had before this deploy, kept by id: there is
    # always one, whether or not it carried a release label.
    if [ -n "$OLD_IMAGE" ] && docker image inspect "$OLD_IMAGE" >/dev/null 2>&1; then
      docker rm -f "$NAME" >/dev/null 2>&1 || true
      docker tag "$OLD_IMAGE" "$IMAGE:rollback-live"
      docker run -d --name "$NAME" --hostname HAL-M --network br0 --ip 192.168.0.60 \
        --entrypoint /opt/unraid/tailscale --env-file "$ENVFILE" \
        -v "$DATA:/data:rw" -v "$TS_STATE:/var/lib/tailscale-state:rw" \
        -v /usr/local/share/docker/tailscale_container_hook:/opt/unraid/tailscale \
        --log-opt max-size=50m --log-opt max-file=3 --shm-size 67108864 \
        --label net.unraid.docker.managed=dockerman \
        --label net.unraid.docker.tailscale.hostname=hal-m \
        --label net.unraid.docker.tailscale.webui='https://[hostname][magicdns]/' \
        "$IMAGE:rollback-live" >/dev/null
      say "   rolled back to ${OLD:-$OLD_IMAGE}"
    else
      say "!! no previous image to roll back to; the server is down"
    fi
    exit 1
    ;;
esac

# ---- the template points at what just ran ----------------------------------
# Unraid's Update button pulls <Repository> and recreates: keep it on the tag
# this script deployed, so Update never silently reverts the release.

if [ -f "$TEMPLATE" ] && [ "$WANT" != "rollback-live" ]; then
  sed -i "s|<Repository>[^<]*</Repository>|<Repository>$IMAGE:$WANT</Repository>|" "$TEMPLATE"
  say "   template now points at $IMAGE:$WANT"
fi

printf '%s\n' "$NEW" > /mnt/cache/appdata/hal-m-deployed
# After a rollback the release it pointed at is the one running now, so the
# pointer is cleared: rolling back again would redeploy the same release.
if [ "$ROLLBACK" = 1 ]; then
  rm -f /mnt/cache/appdata/hal-m-deployed-previous
fi
say "== done: $NAME runs release $NEW =="
