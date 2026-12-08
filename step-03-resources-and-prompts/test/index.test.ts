/// <reference types="@cloudflare/vitest-pool-workers" />
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

interface JsonRpcResponse {
  jsonrpc: string;
  id: number | string | null;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

async function rpcCall(
  id: number,
  method: string,
  params: Record<string, unknown> = {},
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
      method,
      params,
    }),
  });

  expect(response.status).toBe(200);
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream")) {
    const raw = await response.text();
    const dataLine = raw
      .split("\n")
      .find((line: string) => line.startsWith("data: "));
    expect(dataLine).toBeDefined();
    return JSON.parse(dataLine!.slice("data: ".length)) as JsonRpcResponse;
  }
  return (await response.json()) as JsonRpcResponse;
}

describe("learn-mcp-step-03 resources and prompts", () => {
  it("exposes created notes as note://{id} resources", async () => {
    const created = await rpcCall(1, "tools/call", {
      name: "create_note",
      arguments: {
        account: "Lahore Traders",
        title: "Q1 Restock",
        body: "Needs 200 cartons next Monday.",
        category: "pricing",
      },
    });
    const note = (
      created.result?.structuredContent as { note: { id: string } }
    )?.note;
    expect(note?.id).toBeTruthy();

    const listed = await rpcCall(2, "resources/list");
    const resources = listed.result?.resources as Array<{
      uri: string;
      name: string;
    }>;
    expect(resources.some((r) => r.uri === `note://${note.id}`)).toBe(true);

    const read = await rpcCall(3, "resources/read", {
      uri: `note://${note.id}`,
    });
    const contents = read.result?.contents as Array<{ text: string }>;
    expect(contents[0]?.text).toContain("Lahore Traders");
    expect(contents[0]?.text).toContain("Needs 200 cartons next Monday.");
  });

  it("returns the summarize_notes prompt with optional category", async () => {
    const prompts = await rpcCall(4, "prompts/list");
    const list = prompts.result?.prompts as Array<{ name: string }>;
    expect(list.some((p) => p.name === "summarize_notes")).toBe(true);

    const prompt = await rpcCall(5, "prompts/get", {
      name: "summarize_notes",
      arguments: { category: "follow_up" },
    });
    const messages = prompt.result?.messages as Array<{
      content: { text: string };
    }>;
    expect(messages[0]?.content.text).toContain("follow_up");
  });
});
