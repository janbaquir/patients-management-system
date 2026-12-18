#!/bin/sh
# deploy/deploy.sh <api-digest> <web-digest>: deploys one promoted build, health-gated.
# backup -> pull -> migrate -> up --wait -> smoke test through NGINX. On failure it puts the previous
# images back and records the failed build so the poller doesn't retry it every minute.
# A rollback restores images, not the schema: migrations stay additive; the dump is the way back.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
env_file="$here/../.env.prod"
state="${DEPLOY_STATE_DIR:-$HOME/deploy/state}"
smoke_url="${SMOKE_URL:-http://127.0.0.1:9081/api/health/ready}"
dcp="$here/dcp.sh"
log() { echo "$(date -Is) $*"; }

for d in "$1" "$2"; do
  echo "$d" | grep -Eq '^sha256:[0-9a-f]{64}$' || { log "not a digest: $d" >&2; exit 2; }
done
ns=$(grep -m1 '^IMAGE_NAMESPACE=' "$env_file" | cut -d= -f2-)
new_api="$ns-api@$1"
new_web="$ns-web@$2"
old_api=$(grep -m1 '^API_IMAGE=' "$env_file" | cut -d= -f2- || true)
old_web=$(grep -m1 '^WEB_IMAGE=' "$env_file" | cut -d= -f2- || true)
mkdir -p "$state"

# Rewrites the API_IMAGE and WEB_IMAGE lines; empty values remove them (back to the local build).
# The overlay reads them, so a manual deploy/dcp.sh call later keeps the deployed images.
set_images() {
  tmp="$env_file.tmp"
  (umask 077 && grep -Ev '^#? ?(API_IMAGE|WEB_IMAGE)=' "$env_file" > "$tmp") || return 1
  if [ -n "$1" ]; then printf 'API_IMAGE=%s\nWEB_IMAGE=%s\n' "$1" "$2" >> "$tmp"; fi
  mv "$tmp" "$env_file"
}
smoke() { curl -fsS -o /dev/null --retry 10 --retry-delay 2 --retry-all-errors "$smoke_url"; }
# The app services only (migrate and seed run only when named). --no-deps leaves db alone.
up_app() { "$dcp" up -d --wait --no-deps api web nginx; }
# --no-recreate: by default `run` recreates a db whose config changed in the checkout, which would
# restart the database mid-release. db config changes go through the runbook's planned step.
migrate() { "$dcp" run --rm --no-recreate migrate; }
# Explicit && chains: set -e doesn't apply inside a function called as an if condition.
run_pair() {
  set_images "$1" "$2" && "$dcp" pull --quiet api web && migrate && up_app && smoke
}

log "deploying api $1, web $2"
"$here/backup.sh"
if run_pair "$new_api" "$new_web"; then
  printf '%s\n' "$2" > "$state/deployed-web"
  rm -f "$state/failed-web"
  log "deployed web $2"
  exit 0
fi

log "deploy failed; rolling back to ${old_web:-the local build}"
printf '%s\n' "$2" > "$state/failed-web"
if set_images "$old_api" "$old_web" && up_app && smoke; then
  log "rolled back"
else
  log "ROLLBACK FAILED: check deploy/dcp.sh ps and logs"
fi
exit 1
