import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { createAuth } from "./auth.js";
import { renderConsentPage, renderLoginPage } from "./login-page.js";
import { forTenant } from "./db.js";
import {
  DEFAULT_SETTINGS,
  resolveTenant,
  tenantKey,
  type CompanySettings,
  type TenantContext,
} from "./tenant.js";
import {
  SUMMARY_GROUPS,
  SUMMARY_QUERIES,
  ensureTenantSeeded,
} from "./queries.js";
import {
  chunkText,
  embedText,
  ensureKnowledgeSeeded,
  toPgVector,
} from "./rag.js";
import {
  MCP_APP_MIME,
  ORDER_FORM_HTML,
  ORDERS_TABLE_HTML,
  SALES_CHART_HTML,
} from "./widgets.js";

async function sha256Base64Url(input: string): Promise<string> {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function resolveOpaqueTokenUserId(
  env: Env,
  rawToken: string,
): Promise<string | null> {
  const hashed = await sha256Base64Url(rawToken);
  const row = await env.DB.prepare(
    `SELECT userId, expiresAt FROM oauthAccessToken
     WHERE (token = ? OR token = ?) AND userId IS NOT NULL LIMIT 1`,
  )
    .bind(rawToken, hashed)
    .first<{ userId: string; expiresAt: number | null }>();
  if (!row || (row.expiresAt !== null && row.expiresAt <= Date.now())) {
    return null;
  }
  return row.userId;
}

function createServer(env: Env, tenant: TenantContext): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-09",
    version: "0.1.0",
  });

  // --- MCP Apps UI Resources (ui://) ---

  const uiWidgets: Array<{ uri: string; name: string; html: string }> = [
    { uri: "ui://stockroom/orders-table.html", name: "Orders Table", html: ORDERS_TABLE_HTML },
    { uri: "ui://stockroom/sales-chart.html", name: "Sales Chart", html: SALES_CHART_HTML },
    { uri: "ui://stockroom/order-form.html", name: "Order Form", html: ORDER_FORM_HTML },
  ];
  for (const w of uiWidgets) {
    server.registerResource(
      w.name,
      w.uri,
      { description: `${w.name} interactive MCP App widget`, mimeType: MCP_APP_MIME },
      async (uri) => ({
        contents: [{ uri: uri.href, mimeType: MCP_APP_MIME, text: w.html }],
      }),
    );
  }

  // --- Multi-tenant company & settings tools ---

  server.registerTool(
    "list_my_companies",
    {
      description:
        "List all companies (tenants) you belong to, with your role and isolation tier.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async () => {
      const rows = await env.DB.prepare(
        `SELECT o.id, o.name, o.slug, m.role
         FROM member m JOIN organization o ON o.id = m.organizationId
         WHERE m.userId = ? ORDER BY o.createdAt ASC`,
      )
        .bind(tenant.userId)
        .all<{ id: string; name: string; slug: string; role: string }>();

      const companies = rows.results ?? [];
      return {
        content: [
          {
            type: "text",
            text: `Active tenant: ${tenant.orgId} (role: ${tenant.role}, tier: ${tenant.tier}). Member of ${companies.length} company(s).`,
          },
        ],
        structuredContent: { active: tenant, companies },
      };
    },
  );

  server.registerTool(
    "get_company_settings",
    {
      description:
        "Read your company's settings (currency, maxOrderItems, tier) cached in Workers KV.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async () => {
      const saved = await env.SETTINGS.get<CompanySettings>(
        tenantKey(tenant.orgId, "settings"),
        "json",
      );
      const settings: CompanySettings = {
        ...DEFAULT_SETTINGS,
        ...saved,
        tier: tenant.tier,
      };
      return {
        content: [{ type: "text", text: JSON.stringify(settings) }],
        structuredContent: { orgId: tenant.orgId, settings },
      };
    },
  );

  server.registerTool(
    "update_company_settings",
    {
      description: "Admin-only: update your company's currency or maxOrderItems.",
      inputSchema: z.object({
        currency: z
          .enum(["PKR", "USD", "EUR", "GBP", "AED", "SAR"])
          .optional()
          .describe("ISO currency code (PKR, USD, EUR, GBP, AED, or SAR)."),
        maxOrderItems: z.number().int().min(1).max(100).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ currency, maxOrderItems }) => {
      if (tenant.role !== "admin" && tenant.role !== "owner") {
        return {
          isError: true,
          content: [{ type: "text", text: "Forbidden: admin role required." }],
        };
      }
      const key = tenantKey(tenant.orgId, "settings");
      const current =
        (await env.SETTINGS.get<CompanySettings>(key, "json")) ??
        DEFAULT_SETTINGS;
      const next: CompanySettings = {
        ...current,
        ...(currency ? { currency: currency.toUpperCase() } : {}),
        ...(maxOrderItems ? { maxOrderItems } : {}),
        tier: tenant.tier,
      };
      await env.SETTINGS.put(key, JSON.stringify(next));
      return {
        content: [{ type: "text", text: `Updated settings for ${tenant.orgId}.` }],
        structuredContent: { orgId: tenant.orgId, settings: next },
      };
    },
  );

  server.registerTool(
    "invite_member",
    {
      description: "Admin-only: add an existing user (by email) to your company.",
      inputSchema: z.object({
        email: z.string().trim().email(),
        role: z.enum(["member", "admin"]).default("member"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
      _meta: { ui: { resourceUri: "ui://stockroom/order-form.html" } },
    },
    async ({ email, role }) => {
      if (tenant.role !== "admin" && tenant.role !== "owner") {
        return {
          isError: true,
          content: [{ type: "text", text: "Forbidden: admin role required." }],
        };
      }
      const user = await env.DB.prepare(
        "SELECT id, name FROM user WHERE email = ? LIMIT 1",
      )
        .bind(email)
        .first<{ id: string; name: string }>();
      if (!user) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `No user with email "${email}" has signed up yet.`,
            },
          ],
        };
      }
      await env.DB.prepare(
        "INSERT OR IGNORE INTO member (id, organizationId, userId, role, createdAt) VALUES (?, ?, ?, ?, ?)",
      )
        .bind(crypto.randomUUID(), tenant.orgId, user.id, role, Date.now())
        .run();
      return {
        content: [{ type: "text", text: `Added ${email} as ${role}.` }],
        structuredContent: { orgId: tenant.orgId, userId: user.id, role },
      };
    },
  );

  server.registerTool(
    "remove_member",
    {
      description: "Admin-only: remove a member from your company.",
      inputSchema: z.object({
        userId: z.string().trim().min(1),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ userId }) => {
      if (tenant.role !== "admin" && tenant.role !== "owner") {
        return {
          isError: true,
          content: [{ type: "text", text: "Forbidden: admin role required." }],
        };
      }
      if (userId === tenant.userId) {
        return {
          isError: true,
          content: [{ type: "text", text: "Cannot remove yourself." }],
        };
      }
      await env.DB.prepare(
        "DELETE FROM member WHERE organizationId = ? AND userId = ?",
      )
        .bind(tenant.orgId, userId)
        .run();
      return {
        content: [{ type: "text", text: `Removed user ${userId} from company.` }],
        structuredContent: { orgId: tenant.orgId, removedUserId: userId },
      };
    },
  );

  // --- Sales tools routed through tenant router + RLS ---

  server.registerTool(
    "list_orders",
    {
      description:
        "List orders for your company with optional status/customer filters and cursor pagination.",
      inputSchema: z.object({
        status: z.enum(["paid", "pending", "cancelled"]).optional(),
        customerId: z.string().trim().min(1).optional(),
        cursor: z.string().trim().min(1).optional(),
        limit: z.number().int().min(1).max(20).default(10),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
      _meta: { ui: { resourceUri: "ui://stockroom/orders-table.html" } },
    },
    async ({ status, customerId, cursor, limit }) => {
      const data = await forTenant(env, tenant, async (client) => {
        await ensureTenantSeeded(client, tenant.orgId);
        const res = await client.query<{
          id: string;
          order_date: string;
          status: string;
          customer_name: string;
          total: string;
        }>(
          `SELECT o.id, o.order_date::text, o.status, c.name AS customer_name,
                  COALESCE(SUM(oi.quantity * oi.unit_price), 0)::numeric(12,2)::text AS total
           FROM public.orders o
           JOIN public.customers c ON c.org_id = o.org_id AND c.id = o.customer_id
           LEFT JOIN public.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.id
           WHERE o.org_id = $1
             AND ($2::text IS NULL OR o.status = $2)
             AND ($3::text IS NULL OR o.customer_id = $3)
             AND ($4::text IS NULL OR o.id > $4)
           GROUP BY o.id, o.order_date, o.status, c.name
           ORDER BY o.id ASC
           LIMIT $5`,
          [tenant.orgId, status ?? null, customerId ?? null, cursor ?? null, limit + 1],
        );
        const hasMore = res.rows.length > limit;
        const orders = res.rows.slice(0, limit);
        const nextCursor = hasMore ? orders[orders.length - 1]?.id ?? null : null;
        return { orders, nextCursor };
      });
      return {
        content: [{ type: "text", text: `Returned ${data.orders.length} order(s).` }],
        structuredContent: data,
      };
    },
  );

  server.registerTool(
    "get_sales_summary",
    {
      description: "Get paid sales totals grouped by month, product, or customer.",
      inputSchema: z.object({ groupBy: z.enum(SUMMARY_GROUPS).default("month") }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
      _meta: { ui: { resourceUri: "ui://stockroom/sales-chart.html" } },
    },
    async ({ groupBy }) => {
      const rows = await forTenant(env, tenant, async (client) => {
        await ensureTenantSeeded(client, tenant.orgId);
        const res = await client.query(SUMMARY_QUERIES[groupBy], [tenant.orgId]);
        return res.rows;
      });
      return {
        content: [{ type: "text", text: JSON.stringify(rows, null, 2) }],
        structuredContent: { groupBy, rows },
      };
    },
  );

  server.registerTool(
    "create_order",
    {
      description: "Create a new order and its line items in a single transaction.",
      inputSchema: z.object({
        customerId: z.string().trim().min(1),
        status: z.enum(["paid", "pending"]).default("pending"),
        items: z
          .array(
            z.object({
              productId: z.string().trim().min(1),
              quantity: z.number().int().min(1).max(10000),
            }),
          )
          .min(1)
          .max(25),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
      _meta: { ui: { resourceUri: "ui://stockroom/order-form.html" } },
    },
    async ({ customerId, status, items }) => {
      try {
        const outcome = await forTenant(env, tenant, async (client) => {
          await ensureTenantSeeded(client, tenant.orgId);
          const cust = await client.query<{ id: string }>(
            "SELECT id FROM public.customers WHERE org_id = $1 AND id = $2",
            [tenant.orgId, customerId],
          );
          if (!cust.rowCount) {
            throw new Error(`Customer "${customerId}" was not found in your workspace.`);
          }
          const orderId = `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
          await client.query(
            "INSERT INTO public.orders (org_id, id, customer_id, order_date, status) VALUES ($1, $2, $3, $4, $5)",
            [tenant.orgId, orderId, customerId, new Date().toISOString().slice(0, 10), status],
          );
          let total = 0;
          for (const item of items) {
            const prod = await client.query<{ catalog_price: string }>(
              "SELECT catalog_price::text FROM public.products WHERE org_id = $1 AND id = $2",
              [tenant.orgId, item.productId],
            );
            if (!prod.rowCount) throw new Error(`Product "${item.productId}" was not found.`);
            const unitPrice = Number(prod.rows[0].catalog_price);
            total += unitPrice * item.quantity;
            await client.query(
              `INSERT INTO public.order_items (org_id, order_id, product_id, quantity, unit_price)
               VALUES ($1, $2, $3, $4, $5)`,
              [tenant.orgId, orderId, item.productId, item.quantity, unitPrice],
            );
          }
          return { orderId, customerId, status, total: total.toFixed(2) };
        });
        return {
          content: [{ type: "text", text: `Created order ${outcome.orderId} (total: ${outcome.total}).` }],
          structuredContent: outcome,
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: "text", text: err instanceof Error ? err.message : "Could not create order." }],
        };
      }
    },
  );

  // --- Semantic search / RAG tools (pgvector + Workers AI bge-m3) ---

  server.registerTool(
    "index_document",
    {
      description:
        "Chunk, embed with Workers AI (@cf/baai/bge-m3), and store a company document in Neon pgvector.",
      inputSchema: z.object({
        title: z.string().trim().min(1).max(160),
        content: z.string().trim().min(10).max(8000),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
      _meta: { ui: { resourceUri: "ui://stockroom/order-form.html" } },
    },
    async ({ title, content }) => {
      const chunks = chunkText(content);
      await forTenant(env, tenant, async (client) => {
        for (let i = 0; i < chunks.length; i++) {
          const vec = await embedText(env, `${title}\n${chunks[i]}`);
          await client.query(
            `INSERT INTO public.knowledge_chunks (org_id, id, doc_title, chunk_index, content, embedding)
             VALUES ($1, $2, $3, $4, $5, $6::vector)`,
            [tenant.orgId, crypto.randomUUID(), title, i, chunks[i], toPgVector(vec)],
          );
        }
      });
      return {
        content: [{ type: "text", text: `Indexed "${title}" (${chunks.length} chunk(s)).` }],
        structuredContent: { title, chunksIndexed: chunks.length },
      };
    },
  );

  server.registerTool(
    "search_knowledge",
    {
      description:
        "Semantic search over your company's knowledge base (pgvector cosine similarity). Returns cited chunks or abstains if nothing is relevant.",
      inputSchema: z.object({
        query: z.string().trim().min(2).max(500),
        limit: z.number().int().min(1).max(10).default(3),
        minScore: z.number().min(0).max(1).default(0.45),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async ({ query, limit, minScore }) => {
      const queryVec = await embedText(env, query);
      const matches = await forTenant(env, tenant, async (client) => {
        await ensureKnowledgeSeeded(env, client, tenant.orgId);
        const res = await client.query<{
          id: string;
          doc_title: string;
          chunk_index: number;
          content: string;
          score: number;
        }>(
          `SELECT id, doc_title, chunk_index, content,
                  (1 - (embedding <=> $2::vector))::float8 AS score
           FROM public.knowledge_chunks
           WHERE org_id = $1
             AND (1 - (embedding <=> $2::vector)) >= $3
           ORDER BY embedding <=> $2::vector ASC
           LIMIT $4`,
          [tenant.orgId, toPgVector(queryVec), minScore, limit],
        );
        return res.rows;
      });

      if (matches.length === 0) {
        return {
          content: [
            {
              type: "text",
              text: `Abstained: no knowledge base chunks matched "${query}" with similarity >= ${minScore}.`,
            },
          ],
          structuredContent: { abstained: true, matches: [] },
        };
      }

      const cited = matches
        .map(
          (m, i) =>
            `[${i + 1}] ${m.doc_title} (chunk #${m.chunk_index}, score ${m.score.toFixed(3)}): ${m.content}`,
        )
        .join("\n\n");

      return {
        content: [{ type: "text", text: cited }],
        structuredContent: { abstained: false, matches },
      };
    },
  );

  return server;
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    const auth = createAuth(env, url.origin);

    if (url.pathname === "/login") {
      const redirectTo =
        url.searchParams.get("redirect") ||
        (url.searchParams.has("client_id")
          ? `/api/auth/oauth2/authorize${url.search}`
          : "/");
      return new Response(renderLoginPage(redirectTo), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (url.pathname === "/consent") {
      return new Response(renderConsentPage(url.search), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (
      url.pathname === "/register" ||
      url.pathname === "/authorize" ||
      url.pathname === "/token"
    ) {
      const targetUrl = new URL(
        `/api/auth/oauth2${url.pathname}${url.search}`,
        url.origin,
      );
      return auth.handler(new Request(targetUrl, request));
    }

    if (
      url.pathname.startsWith("/api/auth") ||
      url.pathname.startsWith("/.well-known/")
    ) {
      return auth.handler(request);
    }

    if (url.pathname === "/mcp" || url.pathname.startsWith("/mcp/")) {
      const serveForUser = async (req: Request, userId: string) => {
        const tenant = await resolveTenant(env, userId);
        const handler = createMcpHandler(() => createServer(env, tenant), {
          route: "/mcp",
        });
        return handler(req, env, ctx);
      };

      const protectedMcp = requireMcpAuth(auth, async (req, claims) => {
        if (!claims.sub) {
          return new Response(
            JSON.stringify({ error: "Missing subject claim" }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          );
        }
        return serveForUser(req, claims.sub);
      });

      const res = await protectedMcp(request);
      if (res.status === 401) {
        const token = request.headers
          .get("authorization")
          ?.match(/^Bearer\s+(.+)$/i)?.[1]
          ?.trim();
        if (token) {
          const userId = await resolveOpaqueTokenUserId(env, token);
          if (userId) return serveForUser(request, userId);
        }
      }
      return res;
    }

    return new Response("Not Found", { status: 404 });
  },
};
