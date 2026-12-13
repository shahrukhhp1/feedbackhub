<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Protected client APIs

Mobile and website clients call `/api/v1/*` only. **Never modify client API routes, mobile validation, or client-facing service behavior unless the user explicitly asks** — even when refactoring admin features or shared services.

Protected paths and endpoints: `docs/CLIENT_APIS.md`. Cursor rule: `.cursor/rules/client-api-protected.mdc`.

Use the [API Contract Guard skill](.agents/skills/api-contract-guard/SKILL.md) when implementing or reviewing changes that could affect deployed API clients.

## Protected tests

Core flow integration tests in `tests/integration/core-flow.test.ts` are protected end-to-end coverage.
Run manually in GitHub Actions (**Core flow integration** → Run workflow) or with `pnpm test:integration:core`.
**Do not modify them unless explicitly requested.** See `tests/PROTECTED_TESTS.md`.

## Reading order and current behavior

Read `README.md`, then `docs/architecture.md` and the documentation relevant to the task. For client work, read `docs/CLIENT_APIS.md` and `docs/openapi.yaml`; for authorization, read `docs/roles-permissions.md`.

The development plan is a historical specification, not an instruction to rebuild or restore old behavior. Use current code and tests to verify implemented behavior. If documentation conflicts with code, report the discrepancy rather than silently changing behavior. Explicit user instructions and the protected boundaries above govern changes.

## Verification and documentation

Use pnpm (version pinned in `package.json`). Run checks appropriate to the change: `pnpm typecheck`, `pnpm lint`, and `pnpm test` for code changes. Database integration tests require a separate `TEST_DATABASE_URL`; read `tests/PROTECTED_TESTS.md` before running them. `pnpm ci` also includes the core integration suite and production build. GitHub workflows currently run manually.

Update relevant documentation when behavior, configuration, or commands change. Check shared service callers before changing admin behavior because client APIs also use shared services.

## Public repository

Use fictional examples, localhost, and reserved example domains in documentation. Never copy real environment values, credentials, personal account details, infrastructure addresses, or private hosting paths into tracked files. Keep operator-specific configuration in private environment settings. `.env.example` must contain dummy values only.
