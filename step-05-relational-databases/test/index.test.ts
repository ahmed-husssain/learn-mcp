/// <reference types="@cloudflare/vitest-pool-workers" />
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { BUSINESS_QUERIES, QUESTION_NAMES } from "../src/queries.js";

describe("learn-mcp-step-05 auth and query safety", () => {
  it("rejects unauthenticated /mcp with 401 and serves login/consent", async () => {
    const mcp = await SELF.fetch("https://example.com/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    expect(mcp.status).toBe(401);

    const login = await SELF.fetch("https://example.com/login");
    expect(login.status).toBe(200);
    const consent = await SELF.fetch("https://example.com/consent");
    expect(consent.status).toBe(200);
  });

  it("scopes all 10 fixed business queries to org_id ($1)", () => {
    expect(QUESTION_NAMES).toHaveLength(10);
    for (const name of QUESTION_NAMES) {
      expect(BUSINESS_QUERIES[name].sql).toContain("$1");
    }
  });
});
