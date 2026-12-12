import pg from "pg";

/**
 * Runs a callback inside a single transaction with `app.tenant_id` set
 * transaction-locally (`set_config(..., true)`) so pooled Hyperdrive
 * connections never leak tenant identity across requests.
 */
export async function forTenant<T>(
  env: Env,
  orgId: string,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const bindings = env as Env & {
    HYPERDRIVE?: { connectionString: string };
    DATABASE_URL?: string;
  };
  const connectionString =
    bindings.HYPERDRIVE?.connectionString || bindings.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("Neither HYPERDRIVE nor DATABASE_URL is configured.");
  }

  const client = new pg.Client({ connectionString });
  client.on("error", (err) => {
    console.error("pg client error:", err.message);
  });

  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);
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
