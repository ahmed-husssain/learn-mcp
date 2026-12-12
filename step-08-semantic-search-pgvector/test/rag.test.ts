/// <reference types="@cloudflare/vitest-pool-workers" />
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { chunkText, toPgVector } from "../src/rag.js";

describe("learn-mcp-step-08 semantic search & RAG", () => {
  it("chunks long documents cleanly and formats pgvector literals", () => {
    const long = "a".repeat(900);
    const chunks = chunkText(long, 450);
    expect(chunks.length).toBeGreaterThan(1);
    expect(toPgVector([0.1, -0.2, 0.3])).toBe("[0.1,-0.2,0.3]");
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
