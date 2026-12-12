Live MCP URL: `https://learn-mcp-step-04.aptech356.workers.dev/mcp`

# Step 04 Notes: Authorization with Better Auth and Cloudflare D1

## What This Server Does
Protects the Stockroom notes MCP server behind OAuth 2.1 using **Better Auth** (`@better-auth/mcp`, `jwt()`, `organization()`) and **Cloudflare D1** (`learn-mcp-auth`).

### Multi-Tenancy & Role Enforcement
- **Tenant Isolation**: On first sign-in, `resolveTenantContext` provisions a personal company (`organization` + `member` with `admin` role) in D1. All Workers KV note keys are prefixed by `org:<orgId>:user:<userId>:note:<noteId>`, so one company/user can never read or delete another's notes.
- **Role Check**: New admin-only tool `list_company_members` verifies `tenant.role === "admin" || tenant.role === "owner"` before querying D1 `member` + `user` tables.
- **OAuth Endpoints**:
  - `/login` and `/consent`: HTML sign-in / sign-up and OAuth consent pages.
  - `/api/auth/*` and `/.well-known/oauth-*`: Handled by Better Auth (`auth.handler`).
  - `/mcp`: Protected by `requireMcpAuth`, returning `401` with `WWW-Authenticate` when unauthenticated.

## Local Development & Testing
- Type-check: `npm run typecheck`
- Automated tests: `npm test` (2/2 passing via Vitest Workers pool)
- D1 Migration: `migrations/0001_auth.sql` applied locally and remotely.
- Secrets: `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` stored in `.dev.vars` locally (gitignored) and via `wrangler secret put` in production.
