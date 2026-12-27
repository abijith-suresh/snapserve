# Contributing to snapserve

snapserve is a two-language monorepo: a Spring Boot API under `backend/` and a React + TypeScript
app under `frontend/`.

## Setup

- Any JDK 17+ to launch Gradle; it downloads the JDK 25 toolchain automatically (foojay resolver). No `JAVA_HOME` setup needed.
- Bun for the frontend and root scripts.
- Copy `.env.example` to `.env` and set `POSTGRES_PASSWORD` and `JWT_SECRET`, then start PostgreSQL
  and Mailpit with Docker Compose (`docker compose up db mailpit`, with the `ports` entry of `db`
  and the SMTP line under `mailpit`'s uncommented), or run the whole stack with
  `docker compose up --build`. Mail then shows up at `http://localhost:8025`.

The API runs at `http://localhost:8080`; Vite serves the frontend at `http://localhost:5173`.

## Quality gate

Run `bun run verify` from the repo root before handoff. It is the only gate that covers both the
Java backend and the React frontend. Add focused tests for what you touched; CI owns the full
suite.

## End-to-end test

`bun run test:e2e` drives one journey in a browser, from sign-up to an admin hiding the review
(`frontend/e2e/`). It needs a running stack with the demo data, so it is not part of
`bun run verify`; CI runs it on pull requests as "End-to-end".

```bash
docker compose up -d --build --wait                              # needs .env, see Setup
cd frontend && bunx playwright install --only-shell chromium && cd ..   # once
bun run test:e2e
```

It can run again on the same database. It moves its own booking into the past with SQL, so that the
job can be completed. For another setup, set `E2E_BASE_URL` (default `http://localhost:8080`),
`E2E_MAILPIT_URL` (`http://localhost:8025`) and `E2E_COMPOSE`, the Compose command that reaches the
`db` service (`docker compose`; add `-p <name>` for a renamed project). A failed run leaves traces
and screenshots in `frontend/test-results/`.

## Local checks and memory

Several agents often work at once, each in its own worktree, on a 15 GB laptop. The repo's
commands are bounded by default, so use them as they are:

- `bun run verify`, `bun run test:backend`, `bun run api:spec` and the frontend's `bun run test`
  take turns through one per-user lock. A second run prints one waiting line and starts when the
  first ends. Ctrl+C releases the lock, and a lock left by a killed run is taken over
  automatically. CI never takes it; `SNAPSERVE_NO_CHECK_LOCK=1` skips it locally.
- `bun run verify` and `bun run api:spec` use Gradle's local build cache. A fresh worktree
  can restore backend test results and the generated OpenAPI snapshot when the task inputs
  match. Run `./gradlew test --rerun-tasks` for a fresh run, for example after changing
  your container setup. Backend CI still runs Gradle directly.
- JVMs are capped: the Gradle daemon at 512 MB of heap (it exits after 15 idle minutes), the test
  JVM at 512 MB, and `bootRun` at 1 GB (enough for two large photo decodes at once). A Gradle
  build runs at most four worker processes.
- Integration tests share one Postgres container per test run (512 MB cap) and keep at most four
  Spring contexts. Vitest runs at most four workers locally.
- In Docker Compose the API is limited to 1.5 GB, Postgres to 512 MB, and nginx and Mailpit to
  128 MB each. The API's heap is 75% of its own limit.

Agents run at most one dev stack and one browser at a time, and stop both when done.

## Commits and pull requests

- Branch from the latest `main`; never commit directly to `main`.
- Use Conventional Commits. Allowed types live in `commitlint.config.js`, and Husky enforces them.
- Keep each PR focused and leave merging to the owner. The expected merge strategy is squash.
- Secrets are environment variables only, documented in `.env.example`; never hardcode a value.

## Terminology

A **customer** books; a **provider** publishes offerings and accepts or declines. An **offering**
is `FIXED` or `HOURLY`. A **booking** is the appointment request and its state.

## Traps

- Booking transitions belong in the booking application service, never in controllers.
- Stay on Spring MVC: never WebFlux, `Mono`, or `Flux`.
- A page's width and side padding come from `<Page>` (`frontend/src/components/layout/page.tsx`),
  never from its own `mx-auto max-w-*`; a test fails if one does.
- Stay a modular monolith. A new domain module is a package under `com.snapserve`, not a Gradle
  subproject, and cross-module calls go through application services, never another module's
  repositories or entities. The one writer outside this rule is the `demo` profile's seeder, which
  inserts a history (past bookings, back-dated reviews) that no service would accept.
- Flyway owns schema changes; Hibernate never owns the schema.
- CORS lives in the security configuration; never add `@CrossOrigin` to controllers.
- The frontend calls the API at the relative path `/api/v1`. In development Vite proxies `/api` to
  `http://localhost:8080` (override with `VITE_API_PROXY_TARGET`), so the browser never makes
  cross-origin calls.
- Strict TypeScript is non-negotiable; never relax compiler settings to get code through.
- The frontend calls the API only through the generated client in `frontend/src/shared/api/`.
  After changing an endpoint or DTO, run `bun run api:generate` and commit the regenerated
  `openapi.json` and `schema.ts`; CI fails when they are stale.
- The access token lives in memory only. Never put tokens in `localStorage` or `sessionStorage`.

## Changelog

This repo has no changelog; do not add one.
