/// <reference types="@cloudflare/vitest-pool-workers" />
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import {
  MCP_APP_MIME,
  ORDER_FORM_HTML,
  ORDERS_TABLE_HTML,
  SALES_CHART_HTML,
} from "../src/widgets.js";

describe("learn-mcp-step-09 generative UI widgets", () => {
  it("bundles valid MCP App HTML widgets with ui/initialize bridge", () => {
    expect(MCP_APP_MIME).toBe("text/html;profile=mcp-app");
    for (const html of [ORDERS_TABLE_HTML, SALES_CHART_HTML, ORDER_FORM_HTML]) {
      expect(html).toContain("ui/initialize");
      expect(html).toContain("ui/notifications/tool-result");
    }
  });

  it("rejects unauthenticated /mcp requests with 401", async () => {
    const res = await SELF.fetch("https://example.com/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    expect(res.status).toBe(401);
  });
});
