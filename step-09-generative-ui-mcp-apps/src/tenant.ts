export type TenantTier = "shared" | "enterprise";

export interface TenantContext {
  userId: string;
  orgId: string;
  role: string;
  tier: TenantTier;
}

export interface TenantEnvelope<T = unknown> {
  orgId: string;
  userId: string;
  tier: TenantTier;
  payload: T;
}

export interface CompanySettings {
  currency: string;
  maxOrderItems: number;
  tier: TenantTier;
}

export const DEFAULT_SETTINGS: CompanySettings = {
  currency: "PKR",
  maxOrderItems: 25,
  tier: "shared",
};

/** Tenant-scoped KV key helper. Prevents cross-tenant key collisions. */
export function tenantKey(orgId: string, ...parts: string[]): string {
  return `org:${orgId}:${parts.join(":")}`;
}

/** Tenant-scoped Durable Object name helper (used in Step 11+). */
export function tenantObjectName(orgId: string, name: string): string {
  return `org:${orgId}:${name}`;
}

/**
 * Resolves the caller's active company (`orgId`), role, and isolation tier
 * from D1 on every request. Auto-provisions a personal company on first sign-in.
 */
export async function resolveTenant(
  env: Env,
  userId: string,
): Promise<TenantContext> {
  const existing = await env.DB.prepare(
    `SELECT m.organizationId AS orgId, m.role AS role, o.metadata AS metadata
     FROM member m
     JOIN organization o ON o.id = m.organizationId
     WHERE m.userId = ?
     LIMIT 1`,
  )
    .bind(userId)
    .first<{ orgId: string; role: string; metadata: string | null }>();

  if (existing) {
    let tier: TenantTier = "shared";
    if (existing.metadata) {
      try {
        const parsed = JSON.parse(existing.metadata) as { tier?: string };
        if (parsed.tier === "enterprise") tier = "enterprise";
      } catch {
        // Ignore malformed metadata and keep shared tier.
      }
    }
    return { userId, orgId: existing.orgId, role: existing.role, tier };
  }

  const orgId = crypto.randomUUID();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO organization (id, name, slug, createdAt) VALUES (?, ?, ?, ?)",
    ).bind(orgId, "Personal Workspace", `ws-${orgId.slice(0, 8)}`, now),
    env.DB.prepare(
      "INSERT INTO member (id, organizationId, userId, role, createdAt) VALUES (?, ?, ?, ?, ?)",
    ).bind(crypto.randomUUID(), orgId, userId, "admin", now),
  ]);
  return { userId, orgId, role: "admin", tier: "shared" };
}
