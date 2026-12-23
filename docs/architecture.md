# Architecture and code map

Feedback Hub is one Next.js App Router application. It serves an administrator dashboard and a separate bearer-token API for mobile and website clients. PostgreSQL stores application data and administrator sessions. Clients poll for questions and replies; there are no background workers or WebSockets.

## Request flow

```text
Admin UI → /api/admin/* → session + global/app authorization → services → repositories → PostgreSQL
Client   → /api/v1/*    → installation authentication       → services → repositories → PostgreSQL
Login    → /api/auth/*  → Better Auth + Drizzle adapter     → PostgreSQL
```

Routes parse and validate requests and delegate business logic to services. Services enforce business rules and app access, coordinate writes, and record audit actions. Repositories implement database queries. Shared service changes can affect both client and admin callers; inspect callers before editing.

## Source map

| Area | Location |
|------|----------|
| Auth pages / dashboard | `src/app/(auth)`, `src/app/(dashboard)` |
| UI components / admin HTTP helpers | `src/components`, `src/lib/admin-api.ts` |
| API routes | `src/app/api/admin`, `src/app/api/v1`, `src/app/api/auth` |
| Request/error/response helpers | `src/server/api` |
| Admin sessions / app authorization | `src/server/auth/session.ts`, `permissions.ts`, `app-access.ts` |
| Client token authentication | `src/server/auth/installation.ts` |
| Validation | `src/server/validation` |
| Business logic / queries | `src/server/services`, `src/server/repositories` |
| Schema / migration history | `src/server/db/schema.ts`, `drizzle` |
| Shared API types / limits | `src/shared/contracts/api.ts`, `src/shared/constants` |
| Environment parsing | `src/server/env.ts` |
| Request middleware / CORS | `src/middleware.ts`, `src/server/api/cors.ts` |
| Logging / rate limiting | `src/server/logging`, `src/server/security` |
| Maintenance / deployment scripts | `scripts` |

## Important behavior

- Global roles and per-app membership are distinct; see [roles-permissions.md](roles-permissions.md).
- Client keys are plaintext in the database. Installation bearer tokens are hashed; re-registration rotates them.
- Answers can reference a remote question or an app-defined external key, and create a linked conversation.
- On the Answers page, clicking a cell filters by its value across all accessible answers. Filters from different columns combine, and submitted times match the displayed minute. Use **View details** to inspect a row. CSV export uses the selected app and date range.
- The app’s Installations table shows when each installation was last seen and its age in elapsed days since it first registered. Re-registration keeps the original age.
- Sync uses message sequence cursors and batches of up to 100 admin replies from general feedback conversations. Questions are filtered by eligibility, schedule, and previous answers.
- Inbox and the client conversation list show general feedback. Questionnaire conversations and system receipts stay in storage for historical access, and the admin reply endpoint rejects questionnaire conversations.
- Inbox shows the app name and User GUID. **Send message** matches a GUID to active installations in apps the operator can manage. After app selection when needed, it opens the most recent non-closed feedback conversation or creates an empty one. The existing reply action sends the first message.
- The Inbox badge counts accessible, non-closed feedback conversations whose latest message by sequence is from the mobile user. Matching rows show a red indicator. Opening a conversation leaves the count alone. The dashboard loads the count on refresh and updates it after a reply, close, or reopen.
- App managers can edit published questions from the Questions list. Once a question has answers, managers can correct its title, description, or schedule and can duplicate it to change choices or answer requirements. Edits preserve the question ID, publication status, and existing answer snapshots.
- Rate limits are process-local fixed windows, keyed by endpoint and IP or installation; they reset on process restart and are not shared across replicas.
- Operational logging uses a custom JSON logger; business/security actions go to `audit_logs`.
- **Site Activity** shows app-scoped API request counts for the last 60 minutes and app-scoped errors for developers and app admins. Global superadmins also see website counts, recently active GUIDs, and errors without an app. API request counts use the app and endpoint identified at installation registration or authentication. Website counts use anonymous browser cookies and existing signed-in session checks. The page lists app user GUIDs seen within five minutes and API failures from the shared route handlers for up to 24 hours. Failures include the GUID when installation authentication established it. Each Node process tracks its own data in memory, and restarting the process clears it. Limits are 500 API counters and 500 website IDs per category per minute, 13,000 active app-user pairs, and 2,000 errors. The activity page itself is excluded.
- API errors can be searched by code, exception type, or message. Superadmins can filter the last hour of website page visits by account or browser ID and page path. The server keeps up to 2,000 visits, with one record per ID and path per minute. Only the pathname is recorded.
- The Team page uses organization memberships for scoped roster access, invitations, role changes, and suspensions. App management uses organization Admin and Developer access and per-app memberships. Developer access excludes changes to app membership. Organization suspension blocks access to affected apps.
- With SMTP configured, the Next.js auth handler sends signup and password reset emails after responding. Signup stores a hash tied to the email in Better Auth’s existing verification table and consumes it before account creation.

## Documentation precedence

Start with [AGENTS.md](../AGENTS.md) for editing boundaries, then [README.md](../README.md) for setup. Read task-specific guides and compare them with current code and tests. The original development plan is historical; [DECISIONS.md](../DECISIONS.md) records implementation choices. Report discrepancies rather than changing behavior merely to match old prose.

The client API source map and protection rules are in [CLIENT_APIS.md](CLIENT_APIS.md). Integration database safety and protected coverage are in [tests/PROTECTED_TESTS.md](../tests/PROTECTED_TESTS.md).
