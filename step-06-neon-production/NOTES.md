Live MCP URL: `https://learn-mcp-step-06.aptech356.workers.dev/mcp`

# Step 06 Notes: Production Data Tools on Neon (Hyperdrive, Writes & RLS)

## What This Server Does
Production-hardened Stockroom sales MCP server connected to Neon `step-06` via **Cloudflare Hyperdrive** (`28959b71daf84062bf89a2f53683728f`, query caching disabled) using the least-privilege `stockroom_app` role (`NOBYPASSRLS`).

### Tools (`src/index.ts`)
- `list_orders` (`readOnlyHint: true`): Filter by `status` or `customerId` with cursor pagination (`limit` max 20).
- `get_sales_summary` (`readOnlyHint: true`): Parameterized totals grouped by `month`, `product`, or `customer`.
- `create_order` (`readOnlyHint: false`, `destructiveHint: false`): Transactional insert into `orders` + `order_items`, copying `products.catalog_price` into `unit_price`.

### Row-Level Security & Pooling Safety
- `0003_rls_and_role.sql` enables and **forces** RLS on `customers`, `categories`, `products`, `orders`, and `order_items` using `org_id = current_setting('app.tenant_id', true)`.
- `forTenant(env, orgId, fn)` in `src/db.ts` wraps every tool call in `BEGIN ... SELECT set_config('app.tenant_id', $1, true) ... COMMIT`, ensuring pooled Hyperdrive connections never leak `app.tenant_id` across requests and unset tenant fails closed (0 rows).
- Hyperdrive query caching is **off** so cached responses are never shared across tenants.

## Verification
- `npm run typecheck`: Pass
- `npm run migrate`: Applied `0001`, `0002`, `0003_rls_and_role.sql` on Neon `step-06`
- `npm test`: 2/2 passing via Vitest Workers pool
