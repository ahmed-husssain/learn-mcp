import pg from "pg";

/**
 * Runs a callback with a short-lived Neon Postgres client.
 * Attaches an error listener so dropped connections never crash the Worker,
 * and always closes the client in `finally`.
 */
export async function withPg<T>(
  env: Env,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const connectionString = env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL secret is not configured.");
  }

  const client = new pg.Client({ connectionString });
  client.on("error", (err) => {
    console.error("pg client error:", err.message);
  });

  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end().catch(() => {});
  }
}
