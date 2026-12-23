# SnapServe

SnapServe is a local-service booking platform. Customers discover professionals such as
electricians and plumbers, review their service offerings, and request appointments.
Professionals publish fixed-price or hourly offerings and accept or decline booking requests.

The project is intentionally a monorepo with one Spring Boot backend and one React frontend.
The backend is a modular monolith: domain boundaries are kept inside one deployable application,
so the code can be split later only if there is a real need.

## Stack

- Java 25, Spring Boot 4.2.0, Spring MVC, Spring Security JWT
- PostgreSQL with Flyway migrations and Spring Data JPA
- React, TypeScript, Vite, Bun, Tailwind CSS
- Docker Compose (nginx, API, PostgreSQL, Mailpit) for one-command runs

## Architecture

One deployable Spring Boot application backed by PostgreSQL; the React app calls it at `/api`.
Docker Compose runs the whole stack on one origin (see Quick start). Domain boundaries are Java package
boundaries inside that application:

| Module | Responsibility |
| --- | --- |
| `shared` | Security, CORS, API errors, OpenAPI and cross-cutting concerns |
| `account` | Sign-up, login, sessions (access + refresh tokens), account settings (name, phone, photo, password), customer profiles, first-admin bootstrap |
| `notification` | Outgoing email: the `Mailer` other modules call (HTML and plain text, sent after commit, best effort), and booking and review notifications, in-app and by email |
| `media` | Stored images (profile photos): content-type sniffing, the 5 MB limit, and the file-system storage behind a `MediaStorage` interface |
| `catalog` | Service categories and cities (reference data) |
| `provider` | Professional profile, onboarding, offerings, availability |
| `booking` | Free slots (the slot finder), booking requests, accept, decline, cancel and complete, and expiry of unanswered requests |
| `review` | Reviews of completed bookings, the pro's replies, and rating summaries |
| `admin` | The admin console's API: overview, pro approval, suspension, catalog and review moderation, orchestrating the modules above through their services |

`shared`, `account`, `media`, `catalog` and `provider` (profile, onboarding, offerings, working
hours and pro search) exist, with `booking`, `admin` and `review`; the
rest is planned under `backend/snapserve-api/src/main/java/com/snapserve`. Modules expose use cases
to each other through application services rather than reaching into another module's repositories
or persistence models.

One deliberate exception: **read-model queries**. Pro search (`ProviderDirectory`) filters, sorts and
pages on data several modules own (the account's name and suspension, the pro's offerings and
cities, and review ratings), which can't be done through per-module services without N+1 queries or
paging in memory. So it is a single read-only SQL query. It writes nothing, and each rule it applies
comes from the module that owns it as a SQL fragment next to the Java version:
`ProviderProfileService.VISIBLE_SQL` (who is listed, with a test proving it matches
`isPubliclyVisible`) and `ReviewService.VISIBLE_RATINGS_SQL` (which reviews count). Writes always go
through the owning module's service. The admin's approval queue (`ProviderApprovalService`)
is the same kind of query.

PostgreSQL is the source of truth. Flyway owns schema changes and JPA owns object mapping; runtime
schema generation is disabled with `ddl-auto=validate`. The first migration creates the core
marketplace tables and deliberately installs no PostgreSQL extensions, so it can run on managed
PostgreSQL services with restricted permissions.

MVP decisions: the product is booking-first; an account has exactly one role (`CUSTOMER`,
`PROVIDER` or `ADMIN`); an admin approves a professional before customers see them; an offering
is `FIXED` or `HOURLY`; booking addresses are snapshotted so later profile edits do not change
historical appointments.

### Planned API surface

Base path `/api/v1`; identifiers are UUIDs; timestamps are ISO-8601 UTC; errors use Spring's
`application/problem+json` shape including the request path. These endpoints are the contract
target for the next slices; rows marked built exist.

| Area | Endpoints | Access |
| --- | --- | --- |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password` | Public (built) |
| Account | `GET/PUT /me`, `PUT/DELETE /me/photo`, `POST /me/password` | Authenticated (built) |
| Media | `GET /media/{id}` | Public (built) |
| Catalog | `GET /categories`, `GET /cities` | Public (built) |
| Pro profile | `GET/PUT /providers/me/profile`, `POST /providers/me/profile/review` (send again after being sent back) | Provider (built) |
| Offerings | `GET/POST /providers/me/offerings`, `PATCH /providers/me/offerings/{id}` | Provider (built) |
| Professionals | `GET /providers` (search: `category`, `city`, `q`, `sort`, `page`, `size`), `GET /providers/{id}` | Public (built) |
| Free slots | `GET /providers/{id}/slots?durationMinutes=` | Public (built) |
| Availability | `GET/PUT /providers/me/availability` | Provider |
| Bookings | `POST /bookings` (customers), `GET /bookings` (by `group`), `GET /bookings/{id}` (the booking's customer or pro), `GET /me/address` (customers) | Authenticated (built) |
| Booking actions | `POST /bookings/{id}/accept`, `/decline`, `/cancel`, `/complete` | The booking's customer or pro (built) |
| Notifications | `GET /notifications` (newest first, paged), `GET /notifications/unread-count`, `POST /notifications/{id}/read`, `POST /notifications/read-all` | The recipient only (built) |
| Reviews | `POST /bookings/{id}/review` (the customer), `POST /bookings/{id}/review/reply` and `GET /providers/me/reviews` (the pro), `GET /providers/{id}/reviews` (public) | Role-dependent/public (built) |
| Admin | `GET /admin/overview`; `GET /admin/pros`, `PUT /admin/pros/{id}/approval`, `POST /admin/pros/{id}/send-back`; `GET /admin/accounts`, `PUT/DELETE /admin/accounts/{id}/suspension`; `GET /admin/reviews`, `PUT/DELETE /admin/reviews/{id}/hidden`; `GET/POST /admin/categories` and `/admin/cities`, `PATCH .../{id}`, `PUT .../order` | Admin (built) |

A booking's customer reviews it once, after it is completed (a rating from 1 to 5 and an optional
comment), and its pro replies once; neither can be edited or deleted. A hidden review is left out of
the public page and the rating, and can't be replied to, since nobody would see the reply.

A pro's onboarding is complete once the profile (name, headline, bio, phone, at least one city)
and at least one active offering are in place. It is recorded once in
`provider_profiles.onboarding_completed_at` and never undone. A pro is publicly visible only with
onboarding complete, at least one active offering and an account that isn't suspended. Offerings
are `FIXED` (price and duration) or `HOURLY` (rate and minimum duration), with durations in
30-minute steps up to 12 hours, positive INR amounts (returned with two decimals), a title unique
per pro ignoring case, and an active category. Sign-up publishes an `AccountRegistered` event; the
provider module creates the pro's profile from it inside the sign-up transaction, so the account
module does not depend on the provider module. Only the owning pro can change an offering; another pro gets
403.

### Sessions

Login and sign-up return a short-lived access JWT (HS512, 15 minutes, `sub` = account id plus one
`role` claim) that the web app keeps in memory only. A refresh token (256 random bits, stored as a
SHA-256 hash, 14 days) is set as an `httpOnly`, `Secure`, `SameSite=Strict` cookie scoped to
`/api/v1/auth`. Each `POST /auth/refresh` retires the presented token and issues a new one in the
same family; presenting a retired token again revokes the whole family. `POST /auth/logout` revokes
the current family. Sign-up can only create `CUSTOMER` or `PROVIDER` accounts.

The first admin is created at startup from `ADMIN_EMAIL`, `ADMIN_PASSWORD` (10 to 72 bytes) and
`ADMIN_NAME`, only while no admin exists. Leave `ADMIN_EMAIL` unset to skip it; the password is
never logged. Optional: `JWT_ACCESS_TOKEN_TTL` (default `15m`), `REFRESH_TOKEN_TTL` (default
`14d`) and `REFRESH_COOKIE_SECURE` (default `true`; browsers accept Secure cookies from
`http://localhost`).

Auth endpoints (`/api/v1/auth/**`) ignore any `Authorization` header, so an expired access token
never blocks a refresh or logout; the web app does not send one there.

Each session records the client IP. By default the API takes it from the TCP connection and ignores
`X-Forwarded-*`, which any client can forge. Only the `prod` profile trusts those headers
(`server.forward-headers-strategy: framework`), because in production the API belongs behind the
Compose nginx, which overwrites them with what it saw. `docker-compose.yml` therefore never
publishes the API's port: only nginx (`WEB_PORT`) is reachable from other machines, and the Mailpit
inbox from this one.

Changing the password (`POST /me/password`) needs the current one and ends every session of the
account, then starts a fresh one for the device that asked, so that device stays signed in. The
access token doesn't say which session it came from, so "every other device" is done as "every
device, then this one again". Other devices can no longer refresh; their access tokens lapse
within the 15 minute TTL. A wrong current password counts toward the same login throttle below.

### Forgotten passwords and email

`POST /auth/forgot-password` always answers 202, and does its work after answering, so neither the
reply nor its timing says whether the address has an account. It allows 3 requests per address and
10 per client IP in 15 minutes (429 beyond that, known address or not). The email links to
`APP_PUBLIC_URL/reset-password#token=…`. The token is 256 random bits, stored as a SHA-256 hash,
works once, lasts 30 minutes and is replaced by any newer request. Suspended accounts are sent
nothing, and a link issued before a suspension stops working.

`POST /auth/reset-password` takes the token and a new password, ends every session of the account
(access tokens already issued keep working until they expire, within 15 minutes by default)
and lifts its login lockout (not the per-IP one). Unknown, used, replaced and expired tokens all get
the same 410. Changing the password while signed in also cancels any outstanding link. Expired
tokens are deleted when the next link is requested.

Email is sent after the database commit, on a small bounded pool, with SMTP timeouts and no
retries. A failure is logged without the link or full address and never fails the request. The mail
health check is off, so a mail server that is down doesn't mark the API unhealthy.

### Booking notifications

Once a booking change or a new review has committed, the `notification` module writes an in-app notification and
sends an email to each person who should hear of it, never the one who made the change:

| Event | Customer | Pro |
| --- | --- | --- |
| Requested | | ✓ |
| Accepted, declined, completed | ✓ | |
| Cancelled by the customer | | ✓ |
| Cancelled by the pro | ✓ | |
| Expired | ✓ | ✓ |
| Reviewed by the customer | | ✓ |
| Approved or sent back by an admin | | ✓ |

This runs on a thread of its own, each notification in its own transaction, so the booking action
neither waits for it nor fails with it. It is best effort: a failure is logged, and news queued when
the process stops is lost. The web app's header bell asks for the unread count every 30 seconds
while the tab is visible and again when it regains focus.

### Administration

Everything under `/api/v1/admin` needs the `ADMIN` role.

- **Approval** is what puts a pro in front of customers. Finishing onboarding leaves them under
  review: left out of search, their page a 404 and not bookable. The admin approves them, or sends
  them back with a reason; the pro fixes it and sends the profile for review again. Either decision
  is emailed to them. Approval survives later edits and is never taken away; suspension is the tool
  for that. Approving twice is harmless, while a decision that doesn't fit the pro's state, or any
  change to a suspended pro's, is a 409.
- **Suspension** revokes every refresh-token family in the same transaction, so the person can't
  log in or refresh. An access token issued before it lasts up to 15 minutes, but cannot buy a new
  session, create a booking or change the pro set-up. A suspended pro is left out of search, their
  page is a 404 and they can't be booked, including by a request racing the suspension. Open
  bookings are left as they are: reinstating restores everything, and the other side can still act
  on them meanwhile. Admins can't be suspended.
- **Categories and cities** are never deleted. A slug is made once from the first name and never
  changes. A deactivated entry drops out of search filters, the landing page and new choices; a pro
  who already uses one keeps it, and existing bookings are untouched. Reordering sends the whole
  list, and a list that no longer matches is refused with a 409.

### Photos

`PUT /me/photo` takes a multipart `file`: a JPEG, PNG or WebP of at most 5 MB. The type is read
from the file's first bytes, never its name or declared type; anything else is a 400 problem, and
over 5 MB a 413. Replacing or removing a photo deletes the old row and file. Files live in
`MEDIA_STORAGE_PATH` (`./data/media` by default; the `media_data` volume at
`/var/lib/snapserve/media` under Compose); `GET /media/{id}` is public so a
plain `<img>` can load it, and is cached for a year because a replaced photo gets a new id.
A body over nginx's `client_max_body_size 7m` is answered by nginx itself with a problem+json 413
(`@too_large` in the nginx config); anything nginx lets through is checked by the API (Spring caps
files at 6 MB, the service at 5 MB), which answers with its own problem+json. Uploads are decoded
and re-encoded: metadata such as GPS is dropped, the copy is a JPEG (a PNG when transparent) of at
most 1024 px on its long edge, and images over 40 megapixels (16 for WebP) are refused from the header. Large
images are decoded subsampled and at most two at a time, so memory stays bounded; running out
anyway is a 503.

Failed logins are throttled in memory per account and per client IP (5 and 20 failures per 15
minutes by default, then a 15 minute lockout that refuses even the right password with a 429 and
`Retry-After`; tune under `app.auth.login-throttle`). The IP is the one above, so the per-IP limit
shares that trust boundary.

### Typed API client

The OpenAPI spec is committed at `frontend/src/shared/api/generated/openapi.json`, with TypeScript
types generated from it (`schema.ts`, via `openapi-typescript`) and called through `openapi-fetch`.
Backend tests rewrite the spec on every run (`OpenApiSpecExportTest`, which boots the app against a
Testcontainers Postgres). After changing the API, run `bun run api:generate` from the repo root and
commit both files; CI regenerates them and fails on any difference.

Bookings move through:

```text
REQUESTED -> CONFIRMED -> COMPLETED
     |            |
     |            v
     |         CANCELLED
     v
  DECLINED | CANCELLED | EXPIRED
```

Only the customer can create a request. Only the selected professional can confirm or decline one.
Cancellation rules and who may cancel at each state are encoded in the booking application service,
not inferred by controllers.

While a booking is `CONFIRMED`, and until 7 days after its scheduled end, `GET /bookings/{id}`
gives its customer the pro's phone number and its pro the customer's, if they saved one, read from
the account. Lists, every other status and later reads leave it out.

## Quick start

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD and JWT_SECRET in .env (and ADMIN_EMAIL/ADMIN_PASSWORD for an admin login).
docker compose up --build
```

With Podman instead of Docker, run `podman-compose up --build` (tested with podman-compose 1.0.6).

- App: `http://localhost:8080` (change with `WEB_PORT`, and set `APP_PUBLIC_URL` to match so links
  in emails follow). nginx serves the web app and proxies `/api` to the API, so the browser sees one
  origin and needs no CORS setup.
- Mailpit inbox: `http://localhost:8025` (`MAILPIT_PORT`). It catches the app's email, such as password reset links, so it
  listens on this machine only.
- The API, PostgreSQL and Mailpit's SMTP port are internal to the Compose network. To reach the
  database from the host, uncomment the `ports` entry on `db` in `docker-compose.yml`.
- Data lives in the `postgres_data` and `media_data` volumes and survives `docker compose restart`
  and `down`; `docker compose down -v` deletes it.

Every variable is documented in `.env.example`.

### Demo data

Compose starts the API with the `demo` Spring profile, which fills an empty marketplace with about
24 pros (three waiting for approval, one sent back) in Bengaluru, Pune and Hyderabad, 10 customers, bookings in every state and reviews. All
the people in it are invented. Three logins, all with the password `snapserve-demo`:

| Role | Email |
| --- | --- |
| Customer | `customer@demo.snapserve.test` |
| Pro | `pro@demo.snapserve.test` |
| Admin | `admin@demo.snapserve.test` |

Every other demo account (`firstname.lastname@demo.snapserve.test`) uses the same password.

**These credentials are public. Never run the demo profile on a public deployment**: set
`DEMO_PROFILE=` (empty) in `.env` first. That stops seeding, but does not remove accounts already
seeded, so start such a deployment on a new database.

- It seeds only while there are no customer or pro accounts, so it never changes what you did in
  the app. An admin from `ADMIN_EMAIL` is created as usual, alongside the demo admin.
- Dates are relative to the first seed and stay put across restarts. Days later, requests will have
  passed their start time and upcoming jobs will be in the past.
- To start fresh, with new dates: `docker compose down -v`, then `docker compose up`. This deletes
  the whole database and uploaded photos.
- Outside Compose it is off; turn it on with `SPRING_PROFILES_ACTIVE=demo`.

This stack speaks plain http. To add TLS, terminate it in front of nginx and make nginx pass that
proxy's `X-Forwarded-Proto` to the API (see the comment in `frontend/deploy/default.conf.template`); until
then the API sees every request as http.

## Run for development

Start only PostgreSQL and Mailpit (`docker compose up db mailpit`, after uncommenting the `ports`
entry of `db` and the SMTP line under `mailpit`'s) and run the API
with `./gradlew :backend:snapserve-api:bootRun`, with the `DATABASE_*` and `JWT_SECRET` values from
`.env`. Swagger UI is then at `http://localhost:8080/swagger-ui.html`.

Run the frontend separately during development:

```bash
cd frontend
bun install --frozen-lockfile
bun run dev
```

Vite serves the frontend on `http://localhost:5173` and proxies `/api` to `http://localhost:8080`
(set `VITE_API_PROXY_TARGET` to change the target), so no CORS setup is needed in development.
`CORS_ALLOWED_ORIGINS` (default `http://localhost:5173`) only matters for direct cross-origin calls.

Backend tests start a PostgreSQL container with Testcontainers, so a running Docker-compatible
engine is required for `./gradlew test`.

## Build and test

```bash
bun run verify        # backend: ./gradlew build; API client regen; frontend: lint, type-check, test, build
bun run api:generate  # re-export the OpenAPI spec and regenerate the TypeScript types
```
