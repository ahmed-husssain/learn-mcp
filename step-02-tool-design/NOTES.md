Live MCP URL: `https://learn-mcp-step-02.aptech356.workers.dev/mcp`

# Step 02 Notes: Designing Good Tools (Stockroom Account Notes)

## What This Server Does
Refactors Step 01 into a stateless account-notes MCP server for Stockroom's sales reps, backed by Cloudflare Workers KV (`NOTES` binding, namespace ID `afac8ba1289b4abe8165332750e0b6f8`).

### Tools (`src/index.ts`)
- `list_notes` (`readOnlyHint: true`): Lists saved notes, with optional `account`, `category`, and `limit` filters.
- `get_note` (`readOnlyHint: true`): Fetches a single note by exact ID; returns a recoverable error telling the model to call `list_notes` if the ID is not found.
- `create_note` (`readOnlyHint: false`, `destructiveHint: false`): Creates a note with strict Zod validation (`account`, `title`, `body`, `category` enum).
- `delete_note` (`destructiveHint: true`): Deletes a note by ID, returning a recoverable error if missing.

### Why Workers KV Instead of Memory
Cloudflare Workers run across multiple isolates/regions; anything kept in module memory disappears between requests or isolates. Workers KV shares notes across all copies of the Worker.

### Bad vs. Good Design Comparison
See [TOOL-DESIGN-COMPARISON.md](TOOL-DESIGN-COMPARISON.md) and [src/bad-tool-example.ts](src/bad-tool-example.ts).

## Local Development & Testing
- Type-check: `npm run typecheck`
- Automated tests: `npm test` (2/2 passing via Vitest Workers pool)
- Note: Tested via Vitest and MCP Inspector (no paid Claude/ChatGPT subscription available for custom web connectors).
