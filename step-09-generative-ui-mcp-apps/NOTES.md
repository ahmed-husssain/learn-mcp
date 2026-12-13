Live MCP URL: `https://learn-mcp-step-09.aptech356.workers.dev/mcp`

# Step 09 Notes: Generative UI with MCP Apps

## What This Server Does
Adds interactive **MCP Apps** (`ui://` resources with `mimeType: "text/html;profile=mcp-app"`) on top of Step 08's multi-tenant Neon + pgvector + Workers AI server:
- `ui://stockroom/orders-table.html` (linked to `list_orders`): Interactive orders table with live status filter calling `list_orders` over JSON-RPC `postMessage`.
- `ui://stockroom/sales-chart.html` (linked to `get_sales_summary`): Interactive bar chart switching between `month`, `product`, and `customer`.
- `ui://stockroom/order-form.html` (linked to `create_order`): Interactive order entry form calling `create_order` from inside the sandboxed frame.

## Portability & Fallbacks
Uses only standard MCP Apps `ui/initialize` + `ui/notifications/tool-result` + `tools/call` over `window.parent.postMessage` (no Claude-only or ChatGPT-only APIs), while every tool continues returning `content` text + `structuredContent` for non-UI clients.

## Verification
- `npm run typecheck`: Pass
- `npm test`: Passing via Vitest Workers pool (`test/widgets.test.ts`, `test/rag.test.ts`, `test/tenancy.test.ts`)
