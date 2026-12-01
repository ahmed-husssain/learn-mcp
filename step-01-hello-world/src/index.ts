import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

/**
 * Builds a fresh stateless McpServer instance for a single request.
 * No request state is ever stored at module scope.
 */
function createServer(): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-01",
    version: "0.1.0",
  });

  server.registerTool(
    "greet",
    {
      description: "Return a friendly greeting for the given name.",
      inputSchema: z.object({
        name: z
          .string()
          .trim()
          .min(1, "Name is required")
          .describe("The name of the person to greet."),
      }),
    },
    async ({ name }) => ({
      content: [
        {
          type: "text",
          text: `Hello, ${name}! Welcome to Stockroom's MCP server.`,
        },
      ],
    }),
  );

  server.registerTool(
    "get_time",
    {
      description:
        "Return the current date and time, optionally formatted for an IANA timezone (e.g., Asia/Karachi, UTC, America/New_York).",
      inputSchema: z.object({
        timezone: z
          .string()
          .trim()
          .optional()
          .describe(
            "Optional IANA timezone name such as 'Asia/Karachi' or 'UTC'. Defaults to UTC.",
          ),
      }),
    },
    async ({ timezone }) => {
      const tz = timezone && timezone.length > 0 ? timezone : "UTC";
      try {
        const formatted = new Intl.DateTimeFormat("en-US", {
          timeZone: tz,
          dateStyle: "full",
          timeStyle: "long",
        }).format(new Date());

        return {
          content: [
            {
              type: "text",
              text: `Current time (${tz}): ${formatted}`,
            },
          ],
        };
      } catch {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid IANA timezone: "${tz}". Please provide a valid timezone like "UTC" or "Asia/Karachi".`,
            },
          ],
        };
      }
    },
  );

  return server;
}

const mcpHandler = createMcpHandler(() => createServer(), {
  route: "/mcp",
});

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    return mcpHandler(request, env, ctx);
  },
};
