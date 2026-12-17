#!/bin/sh
# deploy/backup.sh: nightly from cron and before every deploy. pg_dump runs inside the db container
# (it matches server 18). Keeps the newest 7 dumps, outside the checkout.
set -eu
umask 077 # dumps hold patient records: owner-only, like .env.prod
dir="${BACKUP_DIR:-$HOME/deploy/backups}"
keep="${BACKUP_KEEP:-7}"
mkdir -p "$dir"
f="$dir/pms-$(date +%F-%H%M%S).dump"
"$(dirname "$0")/dcp.sh" exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$f.tmp"
mv "$f.tmp" "$f"
ls -1t "$dir"/pms-*.dump | tail -n +"$((keep + 1))" | xargs -r rm --
echo "$(date -Is) backup $f"
