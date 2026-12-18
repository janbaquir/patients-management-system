# Patients Management System

[![Deploy](https://github.com/janbaquir/patients-management-system/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/janbaquir/patients-management-system/actions/workflows/deploy.yml)

A NestJS API (JWT auth, role-based access, a deliberately flaky data layer) and a Next.js web app that reaches it through its own backend-for-frontend.

**Live:** https://95.217.110.93:9443, deployed from `main` by the [pipeline](#cicd-and-deployment), with the [simulated faults](#resilience-demo) on. The demo sign-ins come with the submission.

## Run with Docker

Needs only Docker. Builds both apps, migrates and seeds the database, and waits until everything is healthy:

```bash
git clone https://github.com/janbaquir/patients-management-system.git && cd patients-management-system
cp .env.example .env
docker compose up --build --wait   # web http://localhost:9300, API http://localhost:9301
```

## Run for development

Needs Node 24, pnpm 12 and Docker (Postgres runs in Compose; the apps run on your machine with hot reload).

```bash
git clone https://github.com/janbaquir/patients-management-system.git && cd patients-management-system
pnpm install
cp .env.example .env && cp apps/api/.env.example apps/api/.env && cp apps/web/.env.example apps/web/.env
pnpm -F @pms/contracts build && pnpm -F @pms/api db:generate
pnpm db:up
pnpm -F @pms/api db:deploy && pnpm -F @pms/api db:seed
pnpm dev        # web http://localhost:9300, API http://localhost:9301
```

The seed adds 120 synthetic patients and two users: `admin@example.com` (read and write) and `user@example.com` (read only). Passwords are `SEED_ADMIN_PASSWORD` and `SEED_USER_PASSWORD` in `apps/api/.env.example`. Every endpoint with example bodies: [`docs/api.http`](docs/api.http).

## How it fits together

```text
Browser ──(httpOnly cookie, same origin)──▶ Next.js 16 :9300
   pages check the session on the server; /api/patients/* is a BFF that turns the cookie into
   a Bearer token, checks the origin on writes, caps bodies at 64 KiB and times out after 8 s
        │
        ▼
NestJS 12 API :9301
   JWT guard → permission guard (deny by default) → zod validation → service (checks again)
   → timeout + circuit breaker → chaos (simulated latency and failures) → Prisma
        │
        ▼
PostgreSQL 18 (CHECK constraints, unique email, trigram indexes for search)
```

`packages/contracts` holds the zod schemas shared by the API and the form, plus roles, permissions and error codes. Every error is `application/problem+json` with an `errorCode` and a `requestId`.

## Decisions

| Decision                                             | Why                                                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------------------- |
| BFF with the JWT in an httpOnly cookie               | Page scripts never see the token, no CORS, pages are gated before they render   |
| Role in the JWT, re-read from the DB on each request | The brief asks for the claim; a demotion still applies on the next request      |
| Shared zod contracts                                 | One definition for API validation, form validation and types                    |
| Chaos in the repository, under a timeout and breaker | Fails where a real database would; the API answers 503 with `Retry-After`       |
| Retries only in the browser, reads only              | One retry layer; writes are never repeated automatically                        |
| Optimistic edit and delete, pending row on create    | Instant feedback; each failed save rolls back only its own change               |
| tablecn Data Table with state in the URL             | Server-side paging, sorting and search; links and the back button keep the view |
| Offset pagination, count and page in one transaction | Numbered pages whose total always matches; keyset pagination would scale better |

## Assumptions

- Two roles, admin and user, created by the seed; no sign-up.
- Phones are stored in E.164. The form reads numbers without a `+country` code as US numbers.
- Date of birth is a calendar date between 1900-01-01 and today.
- `PUT` replaces the whole record; unknown keys such as `id` or `version` are a 400. Delete is permanent.

## Resilience demo

About 1 in 10 patient calls fail on purpose (`CHAOS_*` in `apps/api/.env.example`); login and health checks never do. Reads retry with backoff, so the list rarely fails. A failed save rolls back and shows a toast with Retry and a reference you can find in the API's JSON logs. Set `CHAOS_FAILURE_RATE=1` and restart to watch every save roll back.

## Tests

```bash
pnpm test        # unit: contracts (27) and API (67)
pnpm test:int    # API integration (114) against real Postgres in Testcontainers; needs Docker
pnpm check       # format, lint, typecheck and unit tests (run before every commit)
```

The integration suite covers every endpoint for every role (the RBAC matrix), each error status, paging and search edge cases, the login rate limit, the claims of a real login token, and 503s under simulated faults. The web app was checked by hand: keyboard, 375 px and desktop, light and dark.

## CI/CD and deployment

1. Every pull request is checked automatically before it can merge: format, lint, types, unit tests, the API integration suite on PostgreSQL 18, a migration drift check, both Docker builds and the commit messages.
2. A merge builds each image once and publishes it. It reaches the server only after an approval in GitHub, as the exact image the checks built.
3. The server pulls approved versions itself, backs up the database, migrates, and switches over only if the health check passes; otherwise it goes back to the previous version. Any earlier version can be redeployed from GitHub without rebuilding.
4. GitHub holds no password or key to the server, and no SSH port is open to the internet.

Setup, release steps and the troubleshooting runbook: [`deploy/README.md`](deploy/README.md).

## Time

The core (everything above) took 3 h 38 min, from creating the repository to this README; the `timebox-core` tag marks it. Work after that tag is listed in the commit history.

## What I cut

- **Stale-write protection** (ETag / If-Match): the last save wins today; the `version` column is ready.
- **Frontend tests:** Vitest + Testing Library + MSW for the form and rollback, and a Playwright journey with an axe scan.
- **Hosting and CI/CD** were not part of the core timebox; they were added after it.
- **A card layout on phones and a session-expiry warning:** the table drops columns instead, and an expired session goes to login.

## Known limitations

- A search uses its first 5 words; a spaced number (`+1 415 555`) needs to be typed as `415555`.
- The login limit and the circuit breaker are in memory, so they are per API instance.
- The session cookie holds the API token signed but not encrypted: users can read their own email and role from it.
- The live site has no domain, so its certificate names the IP. Browsers ignore HSTS for an IP, so only the HTTP-to-HTTPS redirect protects a first visit typed as `http://`.
- The Content Security Policy covers framing, `base-uri`, forms and plugins. It has no nonce-based `script-src`: React escapes output and the app renders no raw HTML.
- The API connects to Postgres with the same role that runs the migrations (a superuser here). A role limited to reading and writing rows is the next step.
- Backups stay on the same VM disk as the database; there is no off-host copy.
