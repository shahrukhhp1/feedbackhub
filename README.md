# Feedback Hub

Feedback Hub is a Next.js application for collecting mobile app feedback, managing remote survey questions, and operating an admin inbox for replies. Mobile clients use a bearer-token API under `/api/v1`; administrators use a web dashboard with session-based authentication.

The public home page, `/features`, and `/developers` are available without signing in. The sitemap uses `APP_BASE_URL` for public page URLs.

## Prerequisites

- **Node.js** — use 22.x to match the checked-in workflows
- **pnpm** — `pnpm@11` (see `packageManager` in `package.json`)
- **PostgreSQL** — 15+ (Docker Compose uses 15; the integration workflow uses 16)

## Local setup

1. Clone the repository and install dependencies:

```bash
pnpm install
```

2. Copy environment variables:

```bash
cp .env.example .env
```

For the optional local database, run `docker compose up -d postgres` first. Compose starts PostgreSQL only, not the application. Its credentials are local development defaults.

Edit `.env` with your local values (see [Environment variables](#environment-variables) below). Set `DATABASE_URL` to your PostgreSQL instance.

3. Ensure the database exists and run migrations:

```bash
pnpm db:migrate
```

4. Bootstrap the first superadmin (creates the configured email if it does not already exist):

```bash
pnpm bootstrap:superadmin
```

5. Start the development server:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). Sign in with `SUPERADMIN_EMAIL` and `SUPERADMIN_INITIAL_PASSWORD` from your `.env` file. You will be prompted to change the password on first login.

## Environment variables

### Application settings

| Variable | Description |
|----------|-------------|
| `NODE_ENV` | `development`, `test`, or `production`; defaults to `development` |
| `DATABASE_URL` | PostgreSQL connection string, e.g. `postgresql://postgres:postgres@localhost:5432/feedbackhub` |
| `APP_BASE_URL` | Public base URL of the app, e.g. `http://localhost:3000` |
| `AUTH_SECRET` | Secret for Better Auth sessions; at least 32 random characters |
| `LOG_LEVEL` | `fatal`, `error`, `warn`, `info`, `debug`, or `trace`; defaults to `info` |

### Bootstrap (required for `bootstrap:superadmin`)

| Variable | Description |
|----------|-------------|
| `SUPERADMIN_EMAIL` | Email for the initial superadmin account |
| `SUPERADMIN_INITIAL_PASSWORD` | Temporary password (user must change on first login) |

### Optional

| Variable | Description |
|----------|-------------|
| `TRUST_PROXY` | Set to `true` when behind a reverse proxy (required on SmarterASP.NET) |
| `COOKIE_SECURE` | Set to `true` when serving HTTPS; defaults to `false` independently of `NODE_ENV` |
| `AUTH_TRUSTED_ORIGINS` | Additional trusted admin auth origins, comma-separated; base URL and its alternate www origin are included automatically (except localhost) |
| `CORS_ALLOWED_ORIGINS` | Parsed but currently unused by client API CORS; does not enforce an allowlist |
| `SMTP_HOST` | SMTP server hostname for signup and password reset emails |
| `SMTP_PORT` | Defaults to 587 (STARTTLS). Port 465 uses implicit TLS. |
| `SMTP_USER` | SMTP username |
| `SMTP_PASSWORD` | SMTP password |
| `SMTP_FROM` | From address for outbound email |

Application environment validation runs when `getEnv()` is first used. `DATABASE_URL`, `APP_BASE_URL`, and `AUTH_SECRET` must be supplied; `NODE_ENV` and `LOG_LEVEL` have defaults. CLI scripts read their own required variables.

Promotion artwork and destination URLs accept any HTTPS hostname. Choose **All** on a promotion to use the same card and destination URL on Android, iOS, and web.

See `.env.example` for a template. Never commit real secrets.

## Database setup and migrations

Schema is managed with [Drizzle ORM](https://orm.drizzle.team/). Migration files live in `./drizzle` (generated via `pnpm db:generate`).

**Apply migrations:**

```bash
pnpm db:migrate
```

**Generate a new migration** (after schema changes):

```bash
pnpm db:generate
pnpm db:migrate
```

**Open Drizzle Studio** (optional):

```bash
pnpm db:studio
```

## Bootstrap superadmin

The bootstrap script creates a superadmin for `SUPERADMIN_EMAIL`. It is idempotent for that email:

- Creates the configured email even when other admin users already exist
- Skips if a user with `SUPERADMIN_EMAIL` already exists
- Never overwrites an existing password

```bash
pnpm bootstrap:superadmin
```

Run once after migrations on a fresh installation, or after a controlled recovery (see `docs/runbook.md`).

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm dev` | Start Next.js development server |
| `pnpm build` | Production build (standalone output) |
| `pnpm start` | Start production server |
| `pnpm typecheck` | TypeScript check |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:watch` | Unit tests in watch mode |
| `pnpm test:integration` | Integration tests |
| `pnpm test:e2e` | Playwright end-to-end tests |
| `pnpm ci` | Typecheck, lint, unit tests, core integration tests, build (integration tests skip without test DB configuration) |
| `pnpm db:migrate` | Run database migrations |
| `pnpm db:generate` | Generate Drizzle migrations |
| `pnpm bootstrap:superadmin` | Create initial superadmin |

## Tests

**Unit tests** — answer validation, permissions, cursor parsing, token hashing, and related server logic:

```bash
pnpm test
```

**Integration tests** — database-backed API flows:

```bash
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/feedback_test pnpm test:integration
```

Create a separate test database first. Read [tests/PROTECTED_TESTS.md](tests/PROTECTED_TESTS.md) for database safety rules; integration tests skip without `TEST_DATABASE_URL`.

**End-to-end tests** — browser tests via Playwright:

```bash
pnpm test:e2e
```

## Build

Production builds use Next.js **standalone** output for deployment to Node.js hosts:

```bash
pnpm build
```

After build, standalone artifacts are in `.next/standalone`. The `postbuild` script automatically copies static assets and `public` into the standalone output (see [Deployment](#deployment-to-smarteraspnet)).

Verify locally (production mode):

```bash
pnpm build && pnpm start
```

Open http://localhost:3000. For UI work, prefer `pnpm dev` (no build step).

## Deployment to SmarterASP.NET

Feedback Hub targets SmarterASP.NET Node.js hosting with their PostgreSQL service.

For the checked-in full and lite FTP workflows, required secret **names**, and bundle commands, see [docs/deployment.md](docs/deployment.md). Keep actual hosting values in private configuration.

### 1. Prepare the database

1. Create a PostgreSQL database and user with only the permissions required for the application.
2. Note the connection string for `DATABASE_URL`.

### 2. Configure the Node.js site

1. Create a Node.js site and select a supported current Node.js LTS runtime.
2. Set environment variables in the hosting control panel (never commit production secrets):

```text
NODE_ENV=production
DATABASE_URL=<from hosting panel>
APP_BASE_URL=https://your-domain.example
AUTH_SECRET=<long random string, 32+ characters>
SUPERADMIN_EMAIL=<your email>
SUPERADMIN_INITIAL_PASSWORD=<temporary password>
LOG_LEVEL=info
TRUST_PROXY=true
COOKIE_SECURE=true
```

To enable **Create an account**, **Forgot password**, and organization invitations, set `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` in the hosting environment. Set `SMTP_PORT` if your provider uses a port other than 587. Use a sender address authorized by your SMTP provider and set `APP_BASE_URL` to the public HTTPS URL so email links lead back to your deployment. Signup links expire after 30 minutes. After verifying their email and choosing a password, new users can create one organization and up to five apps.

### 3. Build and deploy

1. Build locally or in CI:

```bash
pnpm install
pnpm build
```

2. Deploy the standalone bundle:
   - Copy `.next/standalone` contents to the site root
   - Copy `.next/static` to `.next/static` relative to the standalone server
   - Copy `public` to `public` relative to the standalone server

3. Set the start command to run the standalone server, e.g.:

```bash
node server.js
```

Use the port provided by the host environment variable; do not hardcode a production port.

### 4. Post-deploy steps

The runtime bundle does not include the repository maintenance scripts. Run these commands from a separate trusted checkout with dependencies installed and the intended database configured; the FTP workflows do not run them.

1. Run migrations as a controlled deployment step:

```bash
pnpm db:migrate
```

2. Run superadmin bootstrap once:

```bash
pnpm bootstrap:superadmin
```

3. Configure HTTPS, public base URL, secure cookies, and proxy trust (`TRUST_PROXY=true`).

### 5. Verify

- `GET /api/health/live` — process is running
- `GET /api/health/ready` — database connectivity
- Admin login and dashboard
- Mobile registration → sync → answer → reply flow on staging before production

Configure scheduled PostgreSQL backups and verify one restore (see `docs/runbook.md`).

## Documentation

| Document | Description |
|----------|-------------|
| [AGENTS.md](AGENTS.md) | AI instructions and protected boundaries |
| [docs/architecture.md](docs/architecture.md) | Code map, request flow, and source-of-truth references |
| [docs/deployment.md](docs/deployment.md) | Full/lite bundles and manual workflows |
| [docs/CLIENT_APIS.md](docs/CLIENT_APIS.md) | Protected client API boundaries |
| [docs/openapi.yaml](docs/openapi.yaml) | OpenAPI 3.1 for mobile `/api/v1` endpoints |
| [docs/mobile-integration-guide.md](docs/mobile-integration-guide.md) | Mobile client integration guide |
| [docs/database-schema.md](docs/database-schema.md) | Database tables and relationships |
| [docs/roles-permissions.md](docs/roles-permissions.md) | Admin roles and permissions |
| [docs/runbook.md](docs/runbook.md) | Backup, restore, key rotation, recovery |
| [DECISIONS.md](DECISIONS.md) | Implementation decisions |

## Health endpoints

| Endpoint | Purpose |
|----------|---------|
| `GET /api/health/live` | Liveness — returns `{ "status": "ok" }` |
| `GET /api/health/ready` | Readiness — checks database; returns 503 if unavailable |

Both endpoints include an `x-request-id` response header.
