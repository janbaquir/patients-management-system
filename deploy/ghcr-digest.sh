#!/bin/sh
# deploy/ghcr-digest.sh <[ghcr.io/]owner/image> <tag>: prints the digest a public GHCR tag points to.
# Anonymous: no Docker daemon and no login. Prints nothing and exits 1 when the package is private,
# missing or unreachable, so callers treat any failure as "no change". Needs curl and jq.
set -eu
repo="${1#ghcr.io/}" # owner/image; a leading ghcr.io/ is accepted
tag="$2"
timeout_s="${GHCR_TIMEOUT_SECONDS:-10}"
# The tag can be an index (provenance makes it one) or a single manifest: accept all four types.
accept='application/vnd.oci.image.index.v1+json,application/vnd.docker.distribution.manifest.list.v2+json'
accept="$accept,application/vnd.oci.image.manifest.v1+json,application/vnd.docker.distribution.manifest.v2+json"
token=$(curl -fs --max-time "$timeout_s" "https://ghcr.io/token?scope=repository:$repo:pull" | jq -r '.token // empty')
[ -n "$token" ] || exit 1
digest=$(curl -fsI --max-time "$timeout_s" -H "Authorization: Bearer $token" -H "Accept: $accept" \
  "https://ghcr.io/v2/$repo/manifests/$tag" | tr -d '\r' | awk -F': ' 'tolower($1) == "docker-content-digest" { print $2 }')
case "$digest" in
  sha256:*) echo "$digest" ;;
  *) exit 1 ;;
esac
