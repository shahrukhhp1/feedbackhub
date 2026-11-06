# Deployment bundles and workflows

These instructions describe the checked-in tooling. Use placeholders in public documentation and keep real deployment values in private environment settings or repository secrets.

## Build and local verification

Use Node.js 22 and the pnpm version pinned in `package.json`. Configure the environment described in the README, then run:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

`postbuild` copies `.next/static` and `public` into `.next/standalone`. `pnpm start` launches that standalone server through `scripts/start-standalone.mjs`.

## Full and lite bundles

| Mode | Command after build | When to use |
|------|---------------------|-------------|
| Full | `bash scripts/prepare-standalone.sh` | Initial deployment and dependency changes |
| Lite | `bash scripts/prepare-standalone-lite.sh` | App updates when compatible dependencies already exist on the server |

Both create `deploy/` with the standalone server, static/public assets, migrations, `web.config`, build ID, and static file manifest. Both invoke `scripts/verify-deploy-bundle.sh`. Bundle preparation replaces the local `deploy/` directory.

The full bundle replaces traced dependencies with a production dependency install and checks required runtime packages, including the Windows SWC package used by the hosting target. The lite bundle omits `node_modules` and relies on the previous full deployment. Deploy a full bundle whenever dependencies change.

`web.config` starts `node server.js` using the host-provided port through HTTP Platform Handler. The runtime bundle does not provide the repository's maintenance scripts or a complete development checkout.

## Manual GitHub workflows

All checked-in workflows use `workflow_dispatch`; none currently run automatically on push or pull request.

| Workflow | Purpose |
|----------|---------|
| Deploy via FTP | Build, prepare full bundle, upload |
| Deploy via FTP (lite) | Build, prepare lite bundle, verify static assets, upload while preserving server dependencies |
| Core flow integration | Run protected API coverage against a disposable PostgreSQL service |

Deployment secret names are `DATABASE_URL`, `APP_BASE_URL`, `AUTH_SECRET`, `FTP_SERVER`, `FTP_USERNAME`, and `FTP_PASSWORD`. Optional repository variables `FTP_SERVER_DIR` and `FTP_SERVER_DIR_LITE` configure upload destinations. Store values privately; do not put them in this document.

The build steps receive database/base URL/auth settings. Configure the running host separately with its required environment, including `COOKIE_SECURE=true` for HTTPS and `TRUST_PROXY=true` where appropriate. Deployment workflows do not run lint, unit tests, migrations, or bootstrap; perform relevant checks before deploying.

## Database changes and verification

Run migrations as a controlled step from a trusted checkout with dependencies installed and the intended `DATABASE_URL` configured:

```bash
pnpm db:migrate
```

For initial administrator creation, configure local private bootstrap variables and run `pnpm bootstrap:superadmin`. This creates the configured email if absent, even when other admins exist. For an existing enabled administrator, `pnpm reset-superadmin-password` uses the same private variables to set a temporary password.

After deployment, check `/api/health/live`, `/api/health/ready`, dashboard login, and the client feedback flow on staging. See [runbook.md](runbook.md) for backup, restore, and rollback procedures. Keep operator-specific addresses and access instructions outside this public repository.
