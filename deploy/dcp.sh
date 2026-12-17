#!/bin/sh
# deploy/dcp.sh: docker compose for the production stack. Run from anywhere; it works in the prod
# checkout (~/deploy/pms), whose .env.prod deploy/make-env.sh writes. Example: deploy/dcp.sh ps
set -eu
cd "$(dirname "$0")/.."
exec docker compose -p pms-prod --env-file .env.prod -f compose.yaml -f deploy/compose.prod.yaml "$@"
