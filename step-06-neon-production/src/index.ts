import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { createAuth } from "./auth.js";
import { renderConsentPage, renderLoginPage } from "./login-page.js";
import { forTenant } from "./db.js";
import {
  SUMMARY_GROUPS,
  SUMMARY_QUERIES,
  ensureTenantSeeded,
} from "./queries.js";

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

async function resolveOrgId(env: Env, userId: string): Promise<string> {
  const existing = await env.DB.prepare(
    "SELECT organizationId FROM member WHERE userId = ? LIMIT 1",
  )
    .bind(userId)
    .first<{ organizationId: string }>();
  if (existing) return existing.organizationId;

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
  return orgId;
}

function createServer(env: Env, orgId: string): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-06",
    version: "0.1.0",
  });

  server.registerTool(
    "list_orders",
    {
      description:
        "List orders for your company with optional status/customer filters and cursor pagination.",
      inputSchema: z.object({
        status: z.enum(["paid", "pending", "cancelled"]).optional(),
        customerId: z.string().trim().min(1).optional(),
        cursor: z.string().trim().min(1).optional().describe("Last order id from previous page."),
        limit: z.number().int().min(1).max(20).default(10),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ status, customerId, cursor, limit }) => {
      const data = await forTenant(env, orgId, async (client) => {
        await ensureTenantSeeded(client, orgId);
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
          [orgId, status ?? null, customerId ?? null, cursor ?? null, limit + 1],
        );
        const hasMore = res.rows.length > limit;
        const orders = res.rows.slice(0, limit);
        const nextCursor = hasMore ? orders[orders.length - 1]?.id ?? null : null;
        return { orders, nextCursor };
      });

      return {
        content: [
          {
            type: "text",
            text: `Returned ${data.orders.length} order(s)${data.nextCursor ? ` (nextCursor: ${data.nextCursor})` : ""}.\n${JSON.stringify(data.orders, null, 2)}`,
          },
        ],
        structuredContent: data,
      };
    },
  );

  server.registerTool(
    "get_sales_summary",
    {
      description:
        "Get paid sales totals grouped by month, product, or customer for your company.",
      inputSchema: z.object({
        groupBy: z.enum(SUMMARY_GROUPS).default("month"),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ groupBy }) => {
      const rows = await forTenant(env, orgId, async (client) => {
        await ensureTenantSeeded(client, orgId);
        const res = await client.query(SUMMARY_QUERIES[groupBy], [orgId]);
        return res.rows;
      });

      return {
        content: [
          {
            type: "text",
            text: `Sales summary by ${groupBy} (${rows.length} row(s)):\n${JSON.stringify(rows, null, 2)}`,
          },
        ],
        structuredContent: { groupBy, rows },
      };
    },
  );

  server.registerTool(
    "create_order",
    {
      description:
        "Create a new order and its line items in a single transaction, copying current catalog prices into order_items.unit_price.",
      inputSchema: z.object({
        customerId: z.string().trim().min(1, "customerId is required"),
        status: z.enum(["paid", "pending"]).default("pending"),
        items: z
          .array(
            z.object({
              productId: z.string().trim().min(1),
              quantity: z.number().int().min(1).max(10000),
            }),
          )
          .min(1, "At least one item is required")
          .max(25),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
    },
    async ({ customerId, status, items }) => {
      try {
        const outcome = await forTenant(env, orgId, async (client) => {
          await ensureTenantSeeded(client, orgId);

          const cust = await client.query<{ id: string }>(
            "SELECT id FROM public.customers WHERE org_id = $1 AND id = $2",
            [orgId, customerId],
          );
          if (!cust.rowCount) {
            throw new Error(`Customer "${customerId}" was not found in your workspace.`);
          }

          const orderId = `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
          const today = new Date().toISOString().slice(0, 10);
          await client.query(
            "INSERT INTO public.orders (org_id, id, customer_id, order_date, status) VALUES ($1, $2, $3, $4, $5)",
            [orgId, orderId, customerId, today, status],
          );

          let total = 0;
          for (const item of items) {
            const prod = await client.query<{ catalog_price: string }>(
              "SELECT catalog_price::text FROM public.products WHERE org_id = $1 AND id = $2",
              [orgId, item.productId],
            );
            if (!prod.rowCount) {
              throw new Error(`Product "${item.productId}" was not found.`);
            }
            const unitPrice = Number(prod.rows[0].catalog_price);
            total += unitPrice * item.quantity;
            await client.query(
              `INSERT INTO public.order_items (org_id, order_id, product_id, quantity, unit_price)
               VALUES ($1, $2, $3, $4, $5)`,
              [orgId, orderId, item.productId, item.quantity, unitPrice],
            );
          }

          return { orderId, customerId, status, total: total.toFixed(2) };
        });

        return {
          content: [
            {
              type: "text",
              text: `Created order ${outcome.orderId} for ${outcome.customerId} (${outcome.status}, total: ${outcome.total}).`,
            },
          ],
          structuredContent: outcome,
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: err instanceof Error ? err.message : "Could not create order.",
            },
          ],
        };
      }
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
        const orgId = await resolveOrgId(env, userId);
        const handler = createMcpHandler(() => createServer(env, orgId), {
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
