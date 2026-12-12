import { z } from "zod";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { createAuth } from "./auth.js";
import { renderConsentPage, renderLoginPage } from "./login-page.js";

const NoteCategory = z.enum([
  "call",
  "follow_up",
  "pricing",
  "issue",
  "general",
]);

const NoteSchema = z.object({
  id: z.string(),
  account: z.string(),
  title: z.string(),
  body: z.string(),
  category: NoteCategory,
  createdAt: z.string(),
});

type Note = z.infer<typeof NoteSchema>;

interface TenantContext {
  userId: string;
  orgId: string;
  role: string;
}

function tenantPrefix(tenant: TenantContext): string {
  return `org:${tenant.orgId}:user:${tenant.userId}:note:`;
}

function noteKey(tenant: TenantContext, id: string): string {
  return `${tenantPrefix(tenant)}${id}`;
}

async function listTenantNotes(
  env: Env,
  tenant: TenantContext,
): Promise<Note[]> {
  const prefix = tenantPrefix(tenant);
  const listed = await env.NOTES.list({ prefix });
  const rawValues = await Promise.all(
    listed.keys.map((k) => env.NOTES.get<Note>(k.name, "json")),
  );
  return rawValues
    .filter((n): n is Note => n !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Resolves the user's active company (tenant) and role from D1.
 * On first sign-in, automatically creates a personal company with role "admin".
 */
async function resolveTenantContext(
  env: Env,
  userId: string,
): Promise<TenantContext> {
  const existing = await env.DB.prepare(
    "SELECT organizationId, role FROM member WHERE userId = ? LIMIT 1",
  )
    .bind(userId)
    .first<{ organizationId: string; role: string }>();

  if (existing) {
    return {
      userId,
      orgId: existing.organizationId,
      role: existing.role,
    };
  }

  // First sign-in: provision a personal company so every user belongs to a tenant.
  const orgId = crypto.randomUUID();
  const memberId = crypto.randomUUID();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO organization (id, name, slug, createdAt) VALUES (?, ?, ?, ?)",
    ).bind(orgId, "Personal Workspace", `ws-${orgId.slice(0, 8)}`, now),
    env.DB.prepare(
      "INSERT INTO member (id, organizationId, userId, role, createdAt) VALUES (?, ?, ?, ?, ?)",
    ).bind(memberId, orgId, userId, "admin", now),
  ]);

  return { userId, orgId, role: "admin" };
}

/**
 * Builds a fresh stateless McpServer scoped to the authenticated user's tenant.
 */
function createServer(env: Env, tenant: TenantContext): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-04",
    version: "0.1.0",
  });

  server.registerTool(
    "list_notes",
    {
      description:
        "List your company's account notes. Optionally filter by customer account name or category.",
      inputSchema: z.object({
        account: z.string().trim().min(1).max(100).optional(),
        category: NoteCategory.optional(),
        limit: z.number().int().min(1).max(50).default(20),
      }),
      outputSchema: z.object({
        count: z.number(),
        notes: z.array(NoteSchema),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ account, category, limit }) => {
      let notes = await listTenantNotes(env, tenant);
      if (account) {
        const needle = account.toLowerCase();
        notes = notes.filter((n) => n.account.toLowerCase().includes(needle));
      }
      if (category) {
        notes = notes.filter((n) => n.category === category);
      }
      const sliced = notes.slice(0, limit);
      const summary =
        sliced.length === 0
          ? "No matching account notes found."
          : `Found ${sliced.length} note(s):\n` +
            sliced
              .map(
                (n) => `- [${n.id}] (${n.category}) ${n.account}: ${n.title}`,
              )
              .join("\n");

      return {
        content: [{ type: "text", text: summary }],
        structuredContent: { count: sliced.length, notes: sliced },
      };
    },
  );

  server.registerTool(
    "get_note",
    {
      description:
        "Retrieve a single account note by its exact ID (scoped to your company and user).",
      inputSchema: z.object({
        id: z.string().trim().min(1, "Note ID is required"),
      }),
      outputSchema: z.object({ note: NoteSchema }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ id }) => {
      const note = await env.NOTES.get<Note>(noteKey(tenant, id), "json");
      if (!note) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Note "${id}" was not found in your workspace. Call list_notes to see available note IDs.`,
            },
          ],
        };
      }
      return {
        content: [
          {
            type: "text",
            text: `[${note.id}] ${note.account} — ${note.title} (${note.category}, ${note.createdAt})\n\n${note.body}`,
          },
        ],
        structuredContent: { note },
      };
    },
  );

  server.registerTool(
    "create_note",
    {
      description:
        "Create and save a new sales account note in your company's isolated KV namespace.",
      inputSchema: z.object({
        account: z.string().trim().min(1).max(100),
        title: z.string().trim().min(1).max(120),
        body: z.string().trim().min(1).max(2000),
        category: NoteCategory.default("general"),
      }),
      outputSchema: z.object({
        created: z.boolean(),
        note: NoteSchema,
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
    },
    async ({ account, title, body, category }) => {
      const note: Note = {
        id: crypto.randomUUID(),
        account,
        title,
        body,
        category,
        createdAt: new Date().toISOString(),
      };
      await env.NOTES.put(noteKey(tenant, note.id), JSON.stringify(note));

      return {
        content: [
          {
            type: "text",
            text: `Created note [${note.id}] for ${note.account}: "${note.title}" (${note.category}).`,
          },
        ],
        structuredContent: { created: true, note },
      };
    },
  );

  server.registerTool(
    "delete_note",
    {
      description:
        "Permanently delete an account note by ID (scoped to your company and user).",
      inputSchema: z.object({
        id: z.string().trim().min(1, "Note ID is required"),
      }),
      outputSchema: z.object({
        deleted: z.boolean(),
        id: z.string(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
      },
    },
    async ({ id }) => {
      const existing = await env.NOTES.get<Note>(noteKey(tenant, id), "json");
      if (!existing) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Cannot delete note "${id}" because it does not exist in your workspace. Call list_notes first.`,
            },
          ],
        };
      }
      await env.NOTES.delete(noteKey(tenant, id));
      return {
        content: [
          {
            type: "text",
            text: `Deleted note [${id}] (${existing.account}: "${existing.title}").`,
          },
        ],
        structuredContent: { deleted: true, id },
      };
    },
  );

  server.registerTool(
    "list_company_members",
    {
      description:
        "Admin-only tool: list all members and their roles in your company (tenant).",
      inputSchema: z.object({}),
      outputSchema: z.object({
        orgId: z.string(),
        members: z.array(
          z.object({
            userId: z.string(),
            name: z.string(),
            email: z.string(),
            role: z.string(),
          }),
        ),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async () => {
      if (tenant.role !== "admin" && tenant.role !== "owner") {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Forbidden: only company admins can list company members (your role is "${tenant.role}").`,
            },
          ],
        };
      }

      const rows = await env.DB.prepare(
        `SELECT m.userId as userId, u.name as name, u.email as email, m.role as role
         FROM member m
         JOIN user u ON u.id = m.userId
         WHERE m.organizationId = ?`,
      )
        .bind(tenant.orgId)
        .all<{ userId: string; name: string; email: string; role: string }>();

      const members = rows.results ?? [];
      const text =
        members.length === 0
          ? "No members found in this company."
          : `Company (${tenant.orgId}) members:\n` +
            members
              .map((m) => `- ${m.name} <${m.email}> [${m.role}]`)
              .join("\n");

      return {
        content: [{ type: "text", text }],
        structuredContent: { orgId: tenant.orgId, members },
      };
    },
  );

  server.registerResource(
    "account-note",
    new ResourceTemplate("note://{id}", {
      list: async () => {
        const notes = await listTenantNotes(env, tenant);
        return {
          resources: notes.map((n) => ({
            uri: `note://${n.id}`,
            name: `${n.account}: ${n.title}`,
            description: `[${n.category}] Account note created ${n.createdAt}`,
            mimeType: "text/plain",
          })),
        };
      },
    }),
    {
      description: "Read-only Stockroom sales account note.",
      mimeType: "text/plain",
    },
    async (uri, { id }) => {
      const noteId = Array.isArray(id) ? id[0] : id;
      const note = await env.NOTES.get<Note>(noteKey(tenant, noteId), "json");
      if (!note) {
        throw new Error(`Note not found: ${noteId}`);
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/plain",
            text: `Account: ${note.account}\nTitle: ${note.title}\nCategory: ${note.category}\nCreated: ${note.createdAt}\n\n${note.body}`,
          },
        ],
      };
    },
  );

  server.registerPrompt(
    "summarize_notes",
    {
      description:
        "Summarize your company's sales account notes, optionally filtered by category.",
      argsSchema: {
        category: NoteCategory.optional(),
      },
    },
    async ({ category }) => {
      const filterClause = category
        ? `Filter for category "${category}".`
        : "Include all categories.";
      return {
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Please summarize my company's recent sales account notes. ${filterClause} Use list_notes to gather them and group key takeaways by customer account.`,
            },
          },
        ],
      };
    },
  );

  return server;
}

async function sha256Base64Url(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const bin = String.fromCharCode(...new Uint8Array(hash));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function resolveOpaqueAccessTokenUserId(
  env: Env,
  rawToken: string,
): Promise<string | null> {
  const hashed = await sha256Base64Url(rawToken);
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT userId, expiresAt FROM oauthAccessToken
     WHERE (token = ? OR token = ?) AND userId IS NOT NULL
     LIMIT 1`,
  )
    .bind(rawToken, hashed)
    .first<{ userId: string; expiresAt: number | null }>();

  if (!row) return null;
  if (row.expiresAt !== null && row.expiresAt <= now) return null;
  return row.userId;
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
        const tenant = await resolveTenantContext(env, userId);
        const handler = createMcpHandler(() => createServer(env, tenant), {
          route: "/mcp",
        });
        return handler(req, env, ctx);
      };

      const protectedMcp = requireMcpAuth(auth, async (req, claims) => {
        const userId = claims.sub;
        if (!userId) {
          return new Response(
            JSON.stringify({ error: "Missing subject claim in access token" }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          );
        }
        return serveForUser(req, userId);
      });

      const res = await protectedMcp(request);
      if (res.status === 401) {
        const authHeader = request.headers.get("authorization") ?? "";
        const match = authHeader.match(/^Bearer\s+(.+)$/i);
        if (match?.[1]) {
          const opaqueUserId = await resolveOpaqueAccessTokenUserId(
            env,
            match[1].trim(),
          );
          if (opaqueUserId) {
            return serveForUser(request, opaqueUserId);
          }
        }
      }
      return res;
    }

    return new Response("Not Found", { status: 404 });
  },
};
