# Contributing to snapserve

snapserve is a two-language monorepo: a Spring Boot API under `backend/` and a React + TypeScript
app under `frontend/`.

## Setup

- Any JDK 17+ to launch Gradle; it downloads the JDK 25 toolchain automatically (foojay resolver). No `JAVA_HOME` setup needed.
- Bun for the frontend and root scripts.
- Copy `.env.example` to `.env` and set `POSTGRES_PASSWORD` and `JWT_SECRET`, then start PostgreSQL
  with Docker Compose (`docker compose up db`, with its `ports` entry uncommented), or run the whole
  stack with `docker compose up --build`.

The API runs at `http://localhost:8080`; Vite serves the frontend at `http://localhost:5173`.

## Quality gate

Run `bun run verify` from the repo root before handoff. It is the only gate that covers both the
Java backend and the React frontend. Add focused tests for what you touched; CI owns the full
suite.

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
- Stay a modular monolith. A new domain module is a package under `com.snapserve`, not a Gradle
  subproject, and cross-module calls go through application services, never another module's
  repositories or entities.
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
