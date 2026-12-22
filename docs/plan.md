# FeedbackHub implementation handoff — organizations and cross-promotions

## Planned follow-up for client error reporting and game scoring

- **App and website error reporting.** Add a client submission endpoint under `/api/v1` and durable storage for reports scoped to the reporting app. Define the accepted diagnostics, sensitive-data redaction, payload limits, and retention before implementation.
- **Game scoring.** Add a client score submission endpoint under `/api/v1` and durable storage for scores scoped to the game. Confirm player identity, score validation, duplicate submission handling, and any score retrieval or leaderboard requirements before defining the contract.

Evaluate reusing `handleMobileRoute` for installation authentication, app scoping, rate limits, and CORS. Both features require database changes and new endpoints. Preserve existing client API contracts and obtain explicit approval before writing database code or migrations. Database access requires separate approval for the specific target and operation.

## Planned follow-up for API request analytics

- Add an `installation_api_requests` table with one row per authenticated API request. Store only a generated ID, the installation ID, the stable endpoint name supplied to `handleMobileRoute`, and the server-recorded time as `timestamptz`. Return timestamps in UTC. Exclude request bodies, headers, tokens, IP addresses, and raw URLs.
- Chart request counts by hour or day in the selected time zone. Support an optional endpoint filter and a view for either one user or all users within the viewer’s authorized app or organization. For an individual user, resolve the installation using the app ID and user GUID.
- Start with indexes on the timestamp, installation ID plus timestamp, and endpoint plus timestamp. Decide retention and whether authenticated requests rejected by rate limits count before implementation. Consider hourly summaries if query volume warrants them.

Reuse `handleMobileRoute` for collection and preserve existing client response contracts. Obtain explicit approval before writing database code or generating a migration. Migration application is a separate operator action.

## Outcome and scope

An operator groups apps under an organization in the dashboard and publishes a promotion either to every eligible sibling or to one specific receiving app. A client opens More Apps & Games, sends its existing installation token, and receives ready-to-render cards. Operators can change membership, artwork and offers without a deployment. Deliver the backend, dashboard, tests and client integration documentation in FeedbackHub. Integrate a mobile client as a separate pilot.

Example acceptance scenario: Atlas owns Journal, Puzzle and Runner. Publishing Puzzle to all Atlas apps makes it visible to Journal and Runner. Publishing Runner specifically to Journal makes it visible only there. Puzzle never receives its own card. Another publisher receives neither promotion.

## Implementation rules from $HOME/.codex/AGENTS.md

Read the global instructions and the repository instructions at the start of implementation. This handoff authorizes planning only. Obtain Shahrukh’s explicit approval before editing database code (including schema, repository queries or migration files), editing database tests, or accessing any database. Specify which activities the approval would cover. Work on the contract, UI and mocked examples independently while database work is pending.

Start with the smallest direct change in the existing request path. Keep related rules together and extract a helper only for real duplication or a clearer caller. The two proposed tables serve distinct requirements: current app records cannot represent a named organization shared across apps, and they cannot store several independently published cards with different audiences and platform links. Use one nullable foreign key for membership. Use existing Next.js, Drizzle, validation and testing dependencies. Explain any additional service, dependency or schema object before introducing it and ask first for scope expansions.

## Existing code to reuse

Read AGENTS.md, README.md, docs/architecture.md, docs/roles-permissions.md, docs/CLIENT_APIS.md, docs/openapi.yaml and tests/PROTECTED_TESTS.md before editing. Follow the installed Next.js guidance called out in AGENTS.md.

- src/server/db/schema.ts defines apps, app_members and installations. Keep user access app-scoped. Only global superadmins manage organization assignments and promotions for this release.
- src/server/auth/installation.ts authenticates the installation token and loads the active app. src/server/repositories/apps.ts already loads the complete app for authentication. Its other projections use explicit columns with AppPublic currently aliased to App. Narrow that type to the actual projected fields when adding organizationId so existing projections and contracts still agree.
- Use src/server/api/handler.ts handleMobileRoute with a distinct promotions endpoint key. It supplies app, installation, rate limits, CORS, request ID and error handling. Responses from src/server/api/response.ts use the returned object directly.
- The current canManageApps helper admits global admins as well as superadmins. Wrap admin routes with handleAdminRequest, call requireSession(), then assertPermission(isGlobalSuperadmin(session.user.role)). Reuse isGlobalSuperadmin from src/server/auth/app-access.ts. Verify with mocked sessions that an ordinary admin or viewer receives a denial and a superadmin succeeds. Keep grouping out of ordinary app-edit payloads. Follow existing admin session, service, validation and audit patterns.

## One additive Drizzle migration

| Object | Fields and rules |
|---|---|
| New organizations table | UUID primary key and required display name. Use the stable ID for references so renaming is safe. |
| Existing apps table | Add nullable organization_id referencing organizations. Index it. Existing apps start unassigned. Add a unique constraint on (organization_id, id) to support the two composite foreign keys below. |
| New promotions table | UUID primary key, required organization_id referencing organizations, required promoted_app_id, nullable audience_app_id, required platform, required store_url and icon_url, optional image_url, is_published default false, created_at. Use existing app.name for the card title. Index (organization_id, platform, is_published). |

One row represents one destination app, platform and audience. Create separate rows for different platform links. Use android, ios and web for this release. A null audience means all eligible apps in that organization. Add composite foreign keys from (organization_id, promoted_app_id) and (organization_id, audience_app_id) to apps(organization_id,id), using default MATCH SIMPLE so a null audience is valid. Forbid a specific audience equal to the promoted app. Restrict deletion or reassignment of referenced records. Never turn an audience into null when removing an app because that would widen distribution.

Prevent duplicate rows for the same org, platform, destination and scope using two partial unique indexes, one for null audience and one for non-null audience. Allow a targeted card and a general card for the same destination. When both are published, return the targeted card to its audience once. Unpublishing the targeted card restores the general card if eligible. This is an explicit product choice for a catalog with one card per destination.

After database-code approval, generate the migration and metadata with pnpm db:generate and review the generated SQL as text. Check nullable defaults, foreign keys and indexes against the contract. No automatic assignment by creator, name or role. No new user roles, organization membership table, asset uploads, scheduling or analytics in this milestone.

## Client contract

GET /api/v1/promotions with Authorization: Bearer <installation-token>. No app, organization, audience or platform parameter. Resolve those values from authenticated server records.

1. Authenticate with the existing wrapper. For an installation with missing or unsupported platform (including other), return HTTP 200 with an empty items array.
2. Start the catalog query from the receiving app identified by the authenticated app ID. In the same SQL statement, require the receiver to be active and join promotions on its current organization_id. An unassigned receiver matches no rows. Test a move between authentication and selection: only the new organization can supply cards. Deactivation in that interval must yield no cards. Select only published rows for the exact installation platform where the audience is null or equals the caller’s app ID. Join the destination app and require active status and the same org. Exclude the caller as destination before returning cards.
3. Prefer the targeted row for overlapping destinations, then order by destination name and app ID for stable results. Use an explicit output projection. Do not serialize app rows, client keys, installation information or admin fields. Set Cache-Control: no-store on all responses from this endpoint and assert it in route tests, including empty and error responses. Always include imageUrl as an HTTPS URL or JSON null.
4. Preserve existing authentication, inactive-app, rate-limit and error behavior. A database failure follows the normal server error path so clients can distinguish failure from an empty catalog.

Example successful body:
```json
{"items":[{"appId":"00000000-0000-4000-8000-000000000002","name":"Puzzle","iconUrl":"https://assets.example.com/puzzle/icon.png","imageUrl":null,"storeUrl":"https://play.google.com/store/apps/details?id=com.example.puzzle"}]}
```

On screen open, render name and icon and optionally the wider image. Open storeUrl on tap. Use a placeholder for failed artwork, an empty state for zero cards, and a retry action on network failure. Existing clients can continue using the current endpoints.

## Admin workflow and validation

1. Add a superadmin-only Organizations page. Create or rename an organization and assign existing apps. Show unassigned apps explicitly. Require a deliberate action to move or unassign an app. If any draft or published promotion references it, return a conflict listing the dependency and require the operator to edit or remove those rows first. Unpublishing alone retains the reference.
2. On the organization detail page, list promotions and provide create/edit, publish/unpublish and remove actions. Destination and optional audience selectors show same-org apps. Default to draft. Label the scope “All other apps in this organization” or “Only this app.” Preview the name, icon, optional image, platform and destination before publishing.
3. Add narrowly scoped admin routes under /api/admin/organizations following existing route conventions. Validate session and superadmin permission server-side on all reads and writes. Scope nested record lookups by both organization and record ID. Reject mismatched app IDs and self-targeting in the service, with database constraints as the final guard. Map duplicates and membership conflicts to actionable errors.
4. Accept only HTTPS URLs. Parse them with a URL parser, reject embedded credentials, validate Android and iOS destinations against their official store hosts and listing paths, and use approved publisher website hosts for web destinations. Artwork uses approved asset hosts. Configure those trusted hosts separately from the editable promotion records. Store URLs as strings without fetching remote assets on the server.
5. Call the existing logAction service, which delegates to createAuditLog, for assignment and publication changes. Check the audit action and target using a mock. When updating or moving a record, validate and write atomically. Existing app admins and viewers retain their current per-app permissions.

### Operator visibility and acceptance checks

Show the effect beside the assignment and publish controls. Verify that assigning an active receiver immediately exposes eligible general cards on its next fetch. Renaming a promoted app through ordinary app administration changes the displayed title. Deactivation hides its cards. Test targeted-card unpublish with a published general card for the same destination: the general card becomes visible on the next fetch. To withdraw the destination completely, unpublish every eligible card for it and confirm the receiver no longer sees it.

## Delivery order and verification

1. Before coding, inspect existing test setup and run affected database-free tests, starting with pnpm exec vitest run tests/unit/permissions.test.ts tests/unit/cors.test.ts. Record commands, pass counts and existing failures. Where existing behavior lacks coverage, add a passing regression test first (for example, build a mocked fixture of the current mobile response). Preserve existing tests, assertions, fixtures and snapshots. If requested behavior conflicts with an existing test, describe the conflict and ask before editing it.
2. After scoped approval, implement the proposed schema and repository changes. Check unassigned legacy app behavior and active-app authentication using synthetic fixtures. Reuse authenticateInstallation and getAppByIdForAuth through handleMobileRoute. Check that the caller supplies no organization selector and the response contains only the documented fields.
3. Implement organization and promotion repositories, service validation and the new GET route. Add tests before building dashboard screens so eligibility rules are independently verifiable.
4. Implement admin routes and dashboard forms. Check denied access both by direct API request and dashboard navigation. Verify assigning an app to an org grants no access to another app’s feedback or conversations.
5. Exercise policy and card selection with mocked repositories in tests/unit. Add database tests only with explicit approval and only with mocks or isolated synthetic fixtures. Cover all-org and targeted scope, cross-org isolation, self-exclusion, overlap precedence, inactive destination, unassigned and unsupported platform, draft and unpublished rows, absent/revoked token, present imageUrl with null or a URL, invalid URLs, unauthorized writes, mismatched nested IDs, and membership moves that conflict with existing rows. Check duplicate and conflicting concurrent writes leave valid records.
6. Update docs/openapi.yaml, docs/CLIENT_APIS.md, docs/mobile-integration-guide.md, docs/database-schema.md and docs/roles-permissions.md. Correct the installation platform list in docs/database-schema.md to include web alongside ios, android and other. After coding, rerun the exact baseline tests first. Then run pnpm typecheck, pnpm lint, pnpm test and pnpm build after checking their setup for database access. Report baseline failures, new failures, and skipped checks separately. Investigate new failures in the implementation.
7. Inspect all suite setup before attempting full-suite verification. The current integration helpers include a migration call. Never migrate, reset, truncate, delete or overwrite data as verification, or use real app data for tests. A separate TEST_DATABASE_URL alone is insufficient. Leave the protected core suite intact. Run only suites whose setup complies, with approval for any database access. Record remaining integration coverage explicitly, including database-enforced constraints and concurrent writes that mocks cannot prove.
8. Before rollout, obtain explicit approval for database testing on an already-provisioned isolated database with the proposed constraints installed. Use fresh synthetic fixtures and a test setup that performs no migrations or destructive cleanup. Exercise cross-org destination and audience writes, reassignment of referenced apps, and simultaneous duplicate inserts from independent sessions for both general and targeted scopes. Assert invalid writes fail, each duplicate pair yields exactly one committed row, and a general and targeted row can coexist. Record results. Keep rollout pending until these checks pass.
9. Deployment is a separate operator action requiring explicit database approval. The approved migration precedes the server release. Pilot with two sibling apps, a separate organization for isolation checks, and one client screen. Confirm the existing pilot installation has a supported platform before checking results. Verify a platform-specific card and live unpublish on next fetch. To roll back exposure, unpublish the organization’s cards or disable the pilot screen. Leave the additive schema in place during an application rollback.

Done when a superadmin can change audience and publication from the dashboard, an existing client token retrieves the correct cards, a sibling relationship grants no additional feedback access, and the verification report identifies every passing, failing and unverified check. Database-enforced behavior stays marked unverified until it has been checked within the approved limits.
