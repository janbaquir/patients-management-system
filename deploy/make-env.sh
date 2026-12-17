#!/bin/sh
# deploy/make-env.sh <public IPv4>: writes .env.prod once, with fresh secrets and mode 0600.
# Never overwrites. It starts on the Let's Encrypt staging issuer; deploy/README.md says when to switch.
# The demo logins are SEED_ADMIN_PASSWORD and SEED_USER_PASSWORD in the file: share them privately.
set -eu
cd "$(dirname "$0")/.."
public_ip="${1:?usage: deploy/make-env.sh <public IPv4>}"
out=.env.prod
# GHCR images are ghcr.io/<owner>/pms-api and pms-web; the owner comes from this checkout's remote.
# Works for https://github.com/<owner>/<repo>.git and SSH forms, including host aliases.
owner=$(git remote get-url origin | sed -E 's#\.git$##; s#^.*[:/]([^/:]+)/[^/]+$#\1#' | tr '[:upper:]' '[:lower:]')
if ! echo "$owner" | grep -Eq '^[a-z0-9][a-z0-9-]*$'; then
  echo "Can't read the GitHub owner from the origin remote (got '$owner')" >&2
  exit 1
fi
if [ -e "$out" ]; then
  echo "$out already exists; not overwriting it" >&2
  exit 1
fi
secret() { openssl rand -base64 "$1" | tr -d '/+=\n'; }
umask 077
cat > "$out" <<ENV
# Production settings for deploy/dcp.sh. Secrets: never commit or share this file.
POSTGRES_USER=pms
POSTGRES_PASSWORD=$(openssl rand -hex 24)
POSTGRES_DB=pms

JWT_SECRET=$(secret 48)
JWT_TTL=30m
SEED_ADMIN_EMAIL=admin@example.com
SEED_ADMIN_PASSWORD=$(secret 18)
SEED_USER_EMAIL=user@example.com
SEED_USER_PASSWORD=$(secret 18)
CHAOS_ENABLED=true

APP_ORIGIN=https://$public_ip:9443
COOKIE_SECURE=true
FAULTS_BADGE=true

# NGINX and Let's Encrypt. Staging first; then the production directory and a new state directory:
# ACME_DIRECTORY=https://acme-v02.api.letsencrypt.org/directory
# ACME_STATE_DIR=/var/lib/nginx-acme/production
PUBLIC_IP=$public_ip
ACME_DIRECTORY=https://acme-staging-v02.api.letsencrypt.org/directory
ACME_STATE_DIR=/var/lib/nginx-acme/staging

# Images: deploy/deploy.sh adds API_IMAGE and WEB_IMAGE (digests) on the first CI deploy. Until
# then the stack runs the local build (deploy/dcp.sh up -d --build --wait).
IMAGE_NAMESPACE=ghcr.io/$owner/pms
ENV
echo "Wrote $out (mode 0600)."
