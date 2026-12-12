/// <reference types="@cloudflare/vitest-pool-workers" />
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { SUMMARY_GROUPS, SUMMARY_QUERIES } from "../src/queries.js";

describe("learn-mcp-step-06 production RLS & auth", () => {
  it("rejects unauthenticated /mcp with 401 and serves login/consent", async () => {
    const mcp = await SELF.fetch("https://example.com/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    expect(mcp.status).toBe(401);

    const login = await SELF.fetch("https://example.com/login");
    expect(login.status).toBe(200);
  });

  it("scopes all summary queries by org_id ($1)", () => {
    for (const group of SUMMARY_GROUPS) {
      expect(SUMMARY_QUERIES[group]).toContain("$1");
    }
  });
});
