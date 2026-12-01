Live MCP URL: `https://learn-mcp-step-01.aptech356.workers.dev/mcp`

# Step 01 Notes: Hello World Remote MCP Server

## What This Server Does
A minimal stateless remote MCP server running on Cloudflare Workers using `createMcpHandler` (`agents/mcp/server`) and `@modelcontextprotocol/server` (MCP SDK v2). Every request creates a fresh `McpServer` instance with zero module-level state.

### Tools
- `greet`: Takes a required `name` string (validated with Zod) and returns a greeting.
- `get_time`: Takes an optional IANA `timezone` string (defaults to `UTC`) and returns the formatted current time, or a clean `isError: true` message if the timezone is invalid.

## Local Development & Testing
- Run locally: `npm run dev` (serves `/mcp` at `http://127.0.0.1:8787/mcp`)
- Type-check: `npm run typecheck` (`wrangler types && tsc`)
- Run automated tests: `npm test` (Vitest Workers pool — sends 20 concurrent `greet` calls and validates `get_time`)

## Deployment
- Deployed to Cloudflare Workers via `npx wrangler deploy`
- Live endpoint: `https://learn-mcp-step-01.aptech356.workers.dev/mcp`
