/// <reference types="@cloudflare/vitest-pool-workers" />
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

interface JsonRpcResponse {
  jsonrpc: string;
  id: number | string | null;
  result?: {
    content: Array<{ type: string; text: string }>;
    structuredContent?: Record<string, unknown>;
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
      params: { name, arguments: args },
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

describe("learn-mcp-step-02 notes toolset", () => {
  it("creates, lists, gets, and deletes a note in Workers KV", async () => {
    const created = await callTool(1, "create_note", {
      account: "Karachi Foods",
      title: "Price list follow-up",
      body: "Called Ali at Karachi Foods; wants updated wholesale price list on Friday.",
      category: "follow_up",
    });

    expect(created.result?.isError).not.toBe(true);
    const note = (created.result?.structuredContent as { note: { id: string } })
      ?.note;
    expect(note?.id).toBeTruthy();

    const listed = await callTool(2, "list_notes", {
      account: "karachi",
    });
    expect(listed.result?.isError).not.toBe(true);
    const listData = listed.result?.structuredContent as {
      count: number;
      notes: Array<{ id: string }>;
    };
    expect(listData.count).toBe(1);
    expect(listData.notes[0].id).toBe(note.id);

    const fetched = await callTool(3, "get_note", { id: note.id });
    expect(fetched.result?.isError).not.toBe(true);
    expect(fetched.result?.content[0]?.text).toContain("Karachi Foods");

    const deleted = await callTool(4, "delete_note", { id: note.id });
    expect(deleted.result?.isError).not.toBe(true);

    const afterDelete = await callTool(5, "get_note", { id: note.id });
    expect(afterDelete.result?.isError).toBe(true);
    expect(afterDelete.result?.content[0]?.text).toContain("list_notes");
  });

  it("returns a recoverable error when deleting a missing note", async () => {
    const res = await callTool(6, "delete_note", { id: "non-existent-id" });
    expect(res.result?.isError).toBe(true);
    expect(res.result?.content[0]?.text).toContain("list_notes");
  });
});
