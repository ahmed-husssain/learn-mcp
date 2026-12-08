Live MCP URL: `https://learn-mcp-step-03.aptech356.workers.dev/mcp`

# Step 03 Notes: Resources and Prompts

## What This Server Exposes
1. **Tools (Model-controlled)**:
   - `list_notes`, `get_note`, `create_note`, `delete_note` — the model chooses and calls these when it needs to search, read, create, or delete Stockroom account notes in Workers KV (`NOTES`).
2. **Resources (App/User-controlled)**:
   - `note://{id}` (`ResourceTemplate`) — exposes each saved note as a read-only `text/plain` resource (`resources/list` and `resources/read`) so a user or host app can attach a specific note directly to a chat.
   - `create_note` and `delete_note` call `server.sendResourceListChanged()`. In stateless Streamable HTTP, this only reaches clients with an active `subscriptions/listen` stream on the same handler, which is expected here.
3. **Prompts (User-controlled)**:
   - `summarize_notes` — a user-selected template (with an optional `category` argument) that instructs the model to gather notes and summarize them by customer account.

## Why Prompts Are Rarely Used Today (vs. Skills in Step 10)
MCP prompts are user-triggered slash templates, so they only work when the user remembers to pick them and client support varies. Modern MCP servers ship reusable procedures as **Skills over MCP** (`skill://` resources, covered in Step 10), which the model discovers and loads automatically when needed.

## Local Development & Testing
- Type-check: `npm run typecheck`
- Automated tests: `npm test` (2/2 passing via Vitest Workers pool: `resources/list`, `resources/read`, `prompts/list`, `prompts/get`)
- Note: Tested via Vitest and MCP Inspector (no paid Claude/ChatGPT subscription available for custom web connectors).
