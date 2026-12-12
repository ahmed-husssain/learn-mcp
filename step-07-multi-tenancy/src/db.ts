import pg from "pg";
import type { TenantContext } from "./tenant.js";

/**
 * Tenant router + transaction-scoped RLS guard.
 * Routes `enterprise` tenants to `ENTERPRISE_HYPERDRIVE` when configured,
 * otherwise uses the shared `HYPERDRIVE` pool with `app.tenant_id` set per transaction.
 */
export async function forTenant<T>(
  env: Env,
  tenant: TenantContext,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const bindings = env as Env & {
    HYPERDRIVE?: { connectionString: string };
    ENTERPRISE_HYPERDRIVE?: { connectionString: string };
    DATABASE_URL?: string;
  };
  const connectionString =
    (tenant.tier === "enterprise"
      ? bindings.ENTERPRISE_HYPERDRIVE?.connectionString
      : undefined) ||
    bindings.HYPERDRIVE?.connectionString ||
    bindings.DATABASE_URL?.trim();

  if (!connectionString) {
    throw new Error("No database binding configured for tenant.");
  }

  const client = new pg.Client({ connectionString });
  client.on("error", (err) => {
    console.error("pg client error:", err.message);
  });

  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [
      tenant.orgId,
    ]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    await client.end().catch(() => {});
  }
}
