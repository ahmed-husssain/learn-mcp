import { McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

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

const NOTE_KEY_PREFIX = "note:";

function noteKey(id: string): string {
  return `${NOTE_KEY_PREFIX}${id}`;
}

async function listAllNotes(env: Env): Promise<Note[]> {
  const listed = await env.NOTES.list({ prefix: NOTE_KEY_PREFIX });
  const rawValues = await Promise.all(
    listed.keys.map((k) => env.NOTES.get<Note>(k.name, "json")),
  );
  return rawValues
    .filter((n): n is Note => n !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Builds a fresh stateless McpServer instance per request, exposing:
 * - Tools (model-controlled): list_notes, get_note, create_note, delete_note
 * - Resources (app/user-controlled): note://{id}
 * - Prompts (user-controlled): summarize_notes
 */
function createServer(env: Env): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-03",
    version: "0.1.0",
  });

  // --- Tools (model-controlled) ---

  server.registerTool(
    "list_notes",
    {
      description:
        "List account notes for Stockroom sales reps. Optionally filter by customer account name or category. Use this first when you need to find a note ID before calling get_note or delete_note.",
      inputSchema: z.object({
        account: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe(
            "Optional case-insensitive substring filter for customer account name (e.g. 'Karachi Foods').",
          ),
        category: NoteCategory.optional().describe(
          "Optional category filter: call, follow_up, pricing, issue, or general.",
        ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(20)
          .describe("Maximum number of notes to return (1-50, default 20)."),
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
      let notes = await listAllNotes(env);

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
                (n) =>
                  `- [${n.id}] (${n.category}) ${n.account}: ${n.title}`,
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
        "Retrieve the full details of a single account note by its exact note ID. If you do not know the ID, call list_notes first.",
      inputSchema: z.object({
        id: z
          .string()
          .trim()
          .min(1, "Note ID is required")
          .describe("The exact note ID returned by list_notes or create_note."),
      }),
      outputSchema: z.object({
        note: NoteSchema,
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ id }) => {
      const note = await env.NOTES.get<Note>(noteKey(id), "json");
      if (!note) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Note "${id}" was not found. Call list_notes to see available note IDs, or check that the ID was copied without extra characters.`,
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
        "Create and save a new sales account note in Stockroom's shared KV store. Use this when a sales rep wants to record a call, follow-up, pricing request, or issue for a customer account.",
      inputSchema: z.object({
        account: z
          .string()
          .trim()
          .min(1, "Account name is required")
          .max(100)
          .describe("Customer company name, e.g. 'Karachi Foods'."),
        title: z
          .string()
          .trim()
          .min(1, "Title is required")
          .max(120)
          .describe("Short one-line summary of the note."),
        body: z
          .string()
          .trim()
          .min(1, "Note body is required")
          .max(2000)
          .describe("Detailed note content (max 2000 characters)."),
        category: NoteCategory.default("general").describe(
          "Category of the note: call, follow_up, pricing, issue, or general.",
        ),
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

      await env.NOTES.put(noteKey(note.id), JSON.stringify(note));

      // Notify connected clients that the resource list changed (no-op if no stream is open).
      try {
        await server.sendResourceListChanged();
      } catch {
        // Stateless HTTP requests without an active subscription stream ignore this.
      }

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
        "Permanently delete an account note by its exact ID. Only call this when the user explicitly asks to delete a specific note. Call list_notes first if you need to confirm the ID.",
      inputSchema: z.object({
        id: z
          .string()
          .trim()
          .min(1, "Note ID is required")
          .describe("The exact ID of the note to delete."),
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
      const existing = await env.NOTES.get<Note>(noteKey(id), "json");
      if (!existing) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Cannot delete note "${id}" because it does not exist. Call list_notes first to verify the exact note ID.`,
            },
          ],
        };
      }

      await env.NOTES.delete(noteKey(id));

      try {
        await server.sendResourceListChanged();
      } catch {
        // Stateless HTTP requests without an active subscription stream ignore this.
      }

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

  // --- Resources (app/user-controlled) ---

  server.registerResource(
    "account-note",
    new ResourceTemplate("note://{id}", {
      list: async () => {
        const notes = await listAllNotes(env);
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
      const note = await env.NOTES.get<Note>(noteKey(noteId), "json");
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

  // --- Prompts (user-controlled) ---

  server.registerPrompt(
    "summarize_notes",
    {
      description:
        "Summarize Stockroom sales account notes, optionally filtered by category.",
      argsSchema: {
        category: NoteCategory.optional().describe(
          "Optional category filter: call, follow_up, pricing, issue, or general.",
        ),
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
              text: `Please summarize Stockroom's recent sales account notes. ${filterClause} Use the list_notes tool (or any attached note:// resources) to gather the notes, then group key takeaways by customer account and highlight any pending follow-ups.`,
            },
          },
        ],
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
    const handler = createMcpHandler(() => createServer(env), {
      route: "/mcp",
    });
    return handler(request, env, ctx);
  },
};
