#!/bin/sh
# deploy/deploy-poll.sh: cron every minute, under flock (deploy/crontab.example). Asks GHCR where
# :production points, web first: promote moves api before web, so a new web digest means api has
# moved too. Runs deploy/deploy.sh when web points at a build that is neither deployed nor failed.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
state="${DEPLOY_STATE_DIR:-$HOME/deploy/state}"
ns=$(grep -m1 '^IMAGE_NAMESPACE=' "$here/../.env.prod" | cut -d= -f2- || true)
[ -n "$ns" ] || { echo "IMAGE_NAMESPACE is not set in .env.prod" >&2; exit 1; }
# A failed lookup means "no change": never compare an empty digest.
web=$("$here/ghcr-digest.sh" "$ns-web" production) || exit 0
api=$("$here/ghcr-digest.sh" "$ns-api" production) || exit 0
[ "$web" = "$(cat "$state/deployed-web" 2>/dev/null || true)" ] && exit 0
if [ "$web" = "$(cat "$state/failed-web" 2>/dev/null || true)" ]; then
  exit 0 # delete $state/failed-web to retry the same build
fi
exec "$here/deploy.sh" "$api" "$web"
