import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * DELIBERATELY BADLY DESIGNED TOOL (for Step 02 comparison only — not registered in production).
 *
 * Problems:
 * 1. Vague name (`do_note`) — model does not know if this reads, creates, updates, or deletes.
 * 2. Missing description — model has zero guidance on when to pick this tool.
 * 3. Loose schema (`data: z.string()`) — no required fields, no length limits, no category enum.
 * 4. Missing annotations — host cannot tell if it is read-only or destructive.
 * 5. No structuredContent and raw thrown error instead of recoverable error guidance.
 */
export function registerBadToolExample(server: McpServer): void {
  server.registerTool(
    "do_note",
    {
      inputSchema: z.object({
        action: z.string().optional(),
        data: z.string().optional(),
      }),
    },
    async ({ action, data }) => {
      if (!action) {
        throw new Error("bad input");
      }
      return {
        content: [{ type: "text", text: `ok: ${action} ${data ?? ""}` }],
      };
    },
  );
}
