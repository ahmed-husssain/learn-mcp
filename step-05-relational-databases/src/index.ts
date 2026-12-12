import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { createAuth } from "./auth.js";
import { renderConsentPage, renderLoginPage } from "./login-page.js";
import { withPg } from "./db.js";
import {
  BUSINESS_QUERIES,
  QUESTION_NAMES,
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
    name: "learn-mcp-step-05",
    version: "0.1.0",
  });

  server.registerTool(
    "describe_schema",
    {
      description:
        "Inspect the normalized 3NF sales database schema (tables, columns, primary/foreign keys) and staging flat table.",
      inputSchema: z.object({}),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async () => {
      const result = await withPg(env, async (client) => {
        const cols = await client.query(
          `SELECT table_schema, table_name, column_name, data_type, is_nullable
           FROM information_schema.columns
           WHERE table_schema IN ('public', 'staging')
             AND table_name IN ('flat_sales','customers','categories','products','orders','order_items')
           ORDER BY table_schema, table_name, ordinal_position`,
        );
        return cols.rows;
      });

      return {
        content: [
          {
            type: "text",
            text: `Schema columns (${result.length} columns across staging.flat_sales and 3NF public tables). Every normalized table uses composite (org_id, id) keys for tenant isolation, and order_items.unit_price is copied on purpose to preserve historical sale prices.`,
          },
        ],
        structuredContent: { columns: result },
      };
    },
  );

  server.registerTool(
    "answer_business_question",
    {
      description:
        "Answer one of 10 predefined Stockroom sales questions using fixed, parameterized SQL scoped to your company. Never takes raw SQL.",
      inputSchema: z.object({
        question: z
          .enum(QUESTION_NAMES)
          .describe("Named business question to answer."),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ question }) => {
      const q = BUSINESS_QUERIES[question];
      const rows = await withPg(env, async (client) => {
        await ensureTenantSeeded(client, orgId);
        const res = await client.query(q.sql, [orgId]);
        return res.rows;
      });

      return {
        content: [
          {
            type: "text",
            text: `${q.description} (${rows.length} row(s)):\n${JSON.stringify(rows, null, 2)}`,
          },
        ],
        structuredContent: { question, description: q.description, rows },
      };
    },
  );

  server.registerTool(
    "compare_designs",
    {
      description:
        "Compare city sales and multi-item order totals between the unnormalized staging.flat_sales table and the 3NF tables to expose anomalies.",
      inputSchema: z.object({}),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async () => {
      const comparison = await withPg(env, async (client) => {
        await ensureTenantSeeded(client, orgId);
        const flatCities = await client.query(
          `SELECT customer_name, ARRAY_AGG(DISTINCT customer_city) AS cities_in_flat_table
           FROM staging.flat_sales
           WHERE org_id = 'demo-stockroom'
           GROUP BY customer_name
           HAVING COUNT(DISTINCT customer_city) > 1`,
        );
        const multiItemCells = await client.query(
          `SELECT order_code, product_cell
           FROM staging.flat_sales
           WHERE org_id = 'demo-stockroom' AND product_cell LIKE '%,%'`,
        );
        const normalizedCities = await client.query(
          `SELECT name, city FROM public.customers WHERE org_id = $1 ORDER BY name`,
          [orgId],
        );
        return {
          flatCityAnomalies: flatCities.rows,
          flat1nfViolations: multiItemCells.rows,
          normalizedCustomers: normalizedCities.rows,
        };
      });

      return {
        content: [
          {
            type: "text",
            text: `Flat table anomalies found: ${comparison.flatCityAnomalies.length} customer(s) with conflicting cities, ${comparison.flat1nfViolations.length} row(s) breaking 1NF with comma-separated products. Normalized 3NF customers store one canonical city per customer.`,
          },
        ],
        structuredContent: comparison,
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
