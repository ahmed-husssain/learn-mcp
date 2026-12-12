/// <reference types="@cloudflare/vitest-pool-workers" />
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("learn-mcp-step-04 OAuth and protection", () => {
  it("rejects unauthenticated /mcp requests with 401 and WWW-Authenticate header", async () => {
    const res = await SELF.fetch("https://example.com/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });

    expect(res.status).toBe(401);
    const wwwAuth = res.headers.get("www-authenticate") ?? "";
    expect(wwwAuth.toLowerCase()).toContain("bearer");
  });

  it("serves login and consent HTML pages", async () => {
    const login = await SELF.fetch("https://example.com/login");
    expect(login.status).toBe(200);
    expect(await login.text()).toContain("Stockroom MCP Sign In");

    const consent = await SELF.fetch("https://example.com/consent");
    expect(consent.status).toBe(200);
    expect(await consent.text()).toContain("Authorize Stockroom MCP");
  });
});
