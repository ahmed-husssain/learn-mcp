Live MCP URL: `https://learn-mcp-step-07.aptech356.workers.dev/mcp`

# Step 07 Notes: Multi-Tenant MCP Servers and Databases

## What This Server Does
Makes multi-tenancy the architecture of the entire server (see [TENANCY.md](TENANCY.md)):
- **Single Tenant Context (`src/tenant.ts`)**: `resolveTenant(env, userId)` resolves `{ userId, orgId, role, tier }` from D1 on every request, never from tool input.
- **Tenant-Scoped Helpers (`src/tenant.ts`)**: `tenantKey(orgId, ...)` for KV (`SETTINGS`), `tenantObjectName(orgId, ...)` for Durable Objects, and `TenantEnvelope` for async messages.
- **Tenant Router (`src/db.ts`)**: `forTenant(env, tenant, fn)` routes `shared` tenants through `HYPERDRIVE` (with forced RLS + `set_config('app.tenant_id', $1, true)`) and `enterprise` tenants through `ENTERPRISE_HYPERDRIVE` when configured.
- **Company & Sales Tools (`src/index.ts`)**: `list_my_companies`, `get_company_settings`, `update_company_settings` (admin-only), `invite_member` (admin-only), `remove_member` (admin-only), plus `list_orders`, `get_sales_summary`, `create_order`.

## Verification
- `npm run typecheck`: Pass
- `npm run migrate`: Applied `0001`, `0002`, `0003` on Neon `step-07`
- `npm test`: Passing via Vitest Workers pool (`test/tenancy.test.ts`)
