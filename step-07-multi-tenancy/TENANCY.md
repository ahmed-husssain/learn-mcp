# Tenancy Architecture Decision (`step-07-multi-tenancy`)

## Isolation Models Compared
| Model | Isolation | Migrations | Cost | Chosen For |
| --- | --- | --- | --- | --- |
| **Shared tables + Forced RLS** | Row-level (`org_id` + `app.tenant_id`) | Single migration run | Lowest | Default `shared` tier (small distributors) |
| **Schema per tenant** | Postgres schema per org | Loop over schemas | Medium | Not used (harder pooling/migrations) |
| **Database per tenant** | Dedicated Neon DB + Hyperdrive | Run per DB | Higher | `enterprise` tier (large retailers requiring physical isolation) |

## Invariants
1. `orgId`, `userId`, `role`, and `tier` are resolved once per request from the verified token + D1 (`src/tenant.ts`), never from tool arguments.
2. Every KV key uses `tenantKey(orgId, ...)` (`org:<orgId>:<key>`), every Durable Object uses `tenantObjectName(orgId, ...)`, and every async message carries `TenantEnvelope`.
3. Pooled Hyperdrive connections have query caching **OFF** and set `set_config('app.tenant_id', $1, true)` inside each transaction (`forTenant`).
