# Deployment

The app runs on one Ubuntu VM with Docker Compose, behind NGINX, which gets and renews its own Let's Encrypt certificate for the server's public IP. GitHub builds the images; the VM pulls and deploys them itself, so GitHub holds no credential to the server and no SSH port is open to the internet.

```text
Browser ─HTTPS─▶ <PUBLIC_IP>:9443 ─▶ NGINX (TLS, ACME, login flood guard) ─▶ web :9300 ─▶ api :9301 ─▶ PostgreSQL
                 <PUBLIC_IP>:80   ─▶ NGINX :9080 (ACME http-01 challenges, otherwise a redirect to :9443)
On the VM:       127.0.0.1:9081   ─▶ NGINX (on-box checks and the deploy smoke test). Nothing else is published.

PR         → ci.yml: format, lint, typecheck, unit tests, build | API integration + migration drift | Docker builds | commitlint
merge      → deploy.yml: CI → build once → GHCR :sha-<commit> (attested) → approval (environment "production")
             → :production moves to that build → wait until /api/health reports the commit for 60 s
VM cron    → deploy-poll.sh sees :production move → deploy.sh: backup → pull → migrate → up → smoke test → or roll back
rollback   → Actions › Deploy › Run workflow with an earlier commit: promotes that build again, no rebuild
```

## Files

| File                               | What it does                                                                                  |
| ---------------------------------- | --------------------------------------------------------------------------------------------- |
| `compose.prod.yaml`                | Overlay on `../compose.yaml`: adds NGINX, publishes only its ports, log rotation, image names |
| `nginx/`                           | `nginx.conf` (loads the ACME module), the server template, shared proxy headers               |
| `dcp.sh`                           | `docker compose` for production: project `pms-prod`, `.env.prod`, both Compose files          |
| `make-env.sh`                      | Writes `.env.prod` once, mode 0600, with fresh secrets and the demo passwords                 |
| `deploy-poll.sh`, `ghcr-digest.sh` | Cron poller: asks GHCR anonymously where `:production` points                                 |
| `deploy.sh`                        | Deploys one build by digest; rolls back to the previous images if the smoke test fails        |
| `backup.sh`, `tls-check.sh`        | Nightly `pg_dump` (keeps 7); alerts when the certificate has less than 48 h left              |
| `crontab.example`                  | The backup, certificate check, cache prune and deploy poller lines                            |

## One-time setup

1. **Network.** Forward public TCP 80 and 9443 to the VM's 9080 and 9443, and allow only those two in the firewalls. Port 80 must stay open to everyone: Let's Encrypt validates IP certificates over HTTP from several places, every few days.
2. **VM checkout**, separate from any working copy:
   ```bash
   git clone https://github.com/janbaquir/patients-management-system.git ~/deploy/pms
   mkdir -p ~/deploy/backups ~/deploy/logs && cd ~/deploy/pms
   deploy/make-env.sh <PUBLIC_IP>                      # starts on the Let's Encrypt staging issuer
   deploy/dcp.sh build && deploy/dcp.sh run --rm migrate && deploy/dcp.sh run --rm seed
   deploy/dcp.sh up -d --wait                          # /api/health reports sha "dev" until CI deploys
   curl -fsS http://127.0.0.1:9081/api/health/ready    # then, from outside: https://<PUBLIC_IP>:9443
   ```
   Once the staging certificate appears, switch `.env.prod` to production: `ACME_DIRECTORY=https://acme-v02.api.letsencrypt.org/directory` and `ACME_STATE_DIR=/var/lib/nginx-acme/production` (a new directory, or NGINX keeps serving the cached staging certificate). Then `deploy/dcp.sh up -d --wait` and `deploy/tls-check.sh`.
3. **Cron:** `(crontab -l; cat deploy/crontab.example) | crontab -`.
4. **GitHub**, before the first merge that runs `deploy.yml`: Settings › Actions › General › workflow permissions read-only. Create the environment `production` with yourself as required reviewer, deployment branch `main`, self-review allowed, and the variable `APP_URL=https://<PUBLIC_IP>:9443`.
5. **GHCR, on the first deploy run:** if the build job says the image isn't publicly pullable, open each package (`pms-api`, `pms-web`), change its visibility to public (the images hold no secrets) and re-run the failed jobs.
6. After the first green run, protect `main` with a ruleset: pull request required, linear history, required checks, no force-push.

## Everyday use

- **Release:** merge a pull request, then approve the waiting deployment in Actions. The VM picks it up within a minute; the run turns green when the server reports the new commit. A run approved after a newer merge refuses to promote; approve the newest one. Logs: `~/deploy/logs/deploy.log`.
- **Roll back:** Actions › Deploy › Run workflow, with the commit SHA of an earlier build on `main`. Images are rolled back, not the schema, so migrations stay additive; the pre-deploy dump in `~/deploy/backups` is the way back for data.
- **Retry a failed build:** the poller skips a build that failed once. Delete `~/deploy/state/failed-web` to try it again.
- **Change `compose.yaml`, `deploy/` or NGINX:** the poller ships images, not files. On the VM, `flock /tmp/pms-deploy.lock bash`, then `deploy/backup.sh && git pull --ff-only && deploy/dcp.sh up -d --wait` (add `--force-recreate --no-deps nginx` for NGINX files, which are bind mounts). Never `--build` once `.env.prod` names digests. A change to the `db` service (its image line included) recreates the database container: plan it, and expect `/api/health/ready` to return 503 for a few seconds. Releases never restart `db`; they wait for this step.
- **Never** run `deploy/dcp.sh down -v`: the `acme` volume holds the certificate account (Let's Encrypt rate limits) and `pgdata` the database.

## When something is wrong (top down)

1. **From outside:** `curl -sSI https://<PUBLIC_IP>:9443/api/health`. A timeout points at the forward or a firewall; a certificate error at step 3.
2. **On the VM:** `deploy/dcp.sh ps` (all healthy?) and `curl -fsS http://127.0.0.1:9081/api/health/ready` (NGINX → web → api → database). Works here but not from outside: the network path again.
3. **Certificate:** `deploy/tls-check.sh; echo $?` and `deploy/dcp.sh logs nginx | grep -i acme`. Issuance and renewal need port 80 reachable from the internet.
4. **App:** `deploy/dcp.sh logs --since 10m web api`. Every request has an id: the `rid` in NGINX's log is the `requestId` in the API's log and the reference users see in error toasts.
5. **Deploy:** `~/deploy/logs/deploy.log`, `~/deploy/state/`, and the `API_IMAGE`/`WEB_IMAGE` lines in `.env.prod` (what runs now).
6. **A migration failed** (`deploy.log` shows a Prisma P3018 or P3009): the previous build keeps running, but Prisma has recorded the failure and refuses every later migration. Restore the dump `deploy.sh` took just before (step 7), which also removes that record; then fix the migration in a new pull request.
7. **Restore a dump.** It replaces all data, and the schema goes back to the dump's, so afterwards run the build that matches it (Roll back above):
   ```bash
   deploy/dcp.sh stop nginx web api
   deploy/dcp.sh exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"'
   deploy/dcp.sh exec -T db sh -c 'pg_restore --single-transaction --exit-on-error -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < ~/deploy/backups/<file>.dump
   deploy/dcp.sh up -d --wait --no-deps api web nginx
   ```

## Limits of a bare-IP deployment

There is no domain, so no HSTS (browsers ignore it for IP addresses) and no CDN. The certificate lasts about six days and renews itself, which `tls-check.sh` and an external uptime monitor on `/api/health/ready` watch. A release recreates `web` in place, so app requests can get a 502 for about ten seconds while the new container starts; zero-downtime releases would need a second `web` and a switch-over. One VM is one point of failure; the same Compose file runs unchanged on a cloud VM, where a load balancer and managed PostgreSQL would be the next steps.
