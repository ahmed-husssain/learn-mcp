import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

interface JsonRpcResponse {
  jsonrpc: string;
  id: number | string | null;
  result?: {
    content: Array<{ type: string; text: string }>;
    isError?: boolean;
  };
  error?: { code: number; message: string };
}

async function callTool(
  id: number,
  name: string,
  args: Record<string, unknown>,
): Promise<JsonRpcResponse> {
  const response = await SELF.fetch("https://example.com/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: {
        name,
        arguments: args,
      },
    }),
  });

  expect(response.status).toBe(200);
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream")) {
    const raw = await response.text();
    const dataLine = raw
      .split("\n")
      .find((line) => line.startsWith("data: "));
    expect(dataLine).toBeDefined();
    return JSON.parse(dataLine!.slice("data: ".length)) as JsonRpcResponse;
  }
  return (await response.json()) as JsonRpcResponse;
}

describe("learn-mcp-step-01 stateless MCP server", () => {
  it("handles 20 concurrent greet calls without leaking state between requests", async () => {
    const calls = Array.from({ length: 20 }, (_, i) => {
      const userName = `User-${i}`;
      return callTool(i + 1, "greet", { name: userName }).then((res) => ({
        userName,
        res,
      }));
    });

    const results = await Promise.all(calls);
    for (const { userName, res } of results) {
      expect(res.error).toBeUndefined();
      expect(res.result?.isError).not.toBe(true);
      const text = res.result?.content[0]?.text ?? "";
      expect(text).toContain(`Hello, ${userName}!`);
    }
  });

  it("returns current time for a valid IANA timezone and errors cleanly for an invalid one", async () => {
    const valid = await callTool(100, "get_time", { timezone: "Asia/Karachi" });
    expect(valid.result?.isError).not.toBe(true);
    expect(valid.result?.content[0]?.text).toContain("Asia/Karachi");

    const invalid = await callTool(101, "get_time", {
      timezone: "Invalid/Zone",
    });
    expect(invalid.result?.isError).toBe(true);
    expect(invalid.result?.content[0]?.text).toContain("Invalid IANA timezone");
  });
});
