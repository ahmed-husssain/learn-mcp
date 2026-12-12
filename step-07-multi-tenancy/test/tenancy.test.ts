/// <reference types="@cloudflare/vitest-pool-workers" />
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { tenantKey, tenantObjectName } from "../src/tenant.js";

describe("learn-mcp-step-07 multi-tenancy", () => {
  it("scopes KV keys and Durable Object names to orgId", () => {
    expect(tenantKey("org-a", "settings")).toBe("org:org-a:settings");
    expect(tenantKey("org-b", "settings")).toBe("org:org-b:settings");
    expect(tenantKey("org-a", "settings")).not.toBe(
      tenantKey("org-b", "settings"),
    );
    expect(tenantObjectName("org-a", "session")).toBe("org:org-a:session");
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
