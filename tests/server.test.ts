import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createConnectors } from "../src/connectors/index.js";
import { loadConfig } from "../src/lib/config.js";
import { createServer } from "../src/server.js";

/**
 * End-to-end over the real MCP protocol, in-process.
 * SDK 1.32 McpServer: invalid arguments throw McpError(InvalidParams) inside the
 * CallTool handler, which is caught and returned as { isError: true, content:[text] }.
 * A low-level Server may instead reject the request. Both are accepted below.
 */

type CallResult = {
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content?: { type: string; text?: string }[];
};

function payload(r: CallResult): Record<string, unknown> | undefined {
  if (r.structuredContent) return r.structuredContent;
  const text = r.content?.find((c) => c.type === "text")?.text;
  if (!text) return undefined;
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

describe("MCP server over in-memory transport", () => {
  let client: Client;
  let close: () => Promise<void>;

  beforeAll(async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        throw new Error("network disabled in tests");
      }),
    );
    const config = loadConfig({ CREATOR_MCP_MOCK: "1", CREATOR_MCP_LOG_LEVEL: "warn" });
    const connectors = createConnectors(config);
    // createServer may return McpServer or a wrapper exposing .server; may be sync or async.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tolerant of sync/async factory shapes
    const created: any = await (createServer as any)({ config, connectors });
    const connectable = typeof created?.connect === "function" ? created : (created?.server ?? created?.mcp);
    expect(typeof connectable?.connect).toBe("function");

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await connectable.connect(serverTransport);
    client = new Client({ name: "creator-mcp-test", version: "0.0.0" });
    await client.connect(clientTransport);
    close = async () => {
      await client.close();
      await connectable.close?.();
    };
  });

  afterAll(async () => {
    await close?.();
    vi.unstubAllGlobals();
  });

  it("lists exactly the 5 tools with input schemas", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["best_time_to_post", "draft_caption", "get_post_analytics", "summarize_comments", "track_deadlines"].sort(),
    );
    for (const t of tools) {
      expect(t.inputSchema.type).toBe("object");
      expect((t.description ?? "").length).toBeGreaterThan(0);
      // read-only hint should be advertised when annotations are present
      if (t.annotations && "readOnlyHint" in t.annotations) expect(t.annotations.readOnlyHint).toBe(true);
    }
    const gpa = tools.find((t) => t.name === "get_post_analytics")!;
    expect(Object.keys(gpa.inputSchema.properties ?? {})).toEqual(expect.arrayContaining(["platform", "limit"]));
  });

  it("best_time_to_post returns ok:true mock data", async () => {
    const r = (await client.callTool({
      name: "best_time_to_post",
      arguments: { platform: "instagram", timezone: "Asia/Kolkata" },
    })) as CallResult;
    expect(r.isError ?? false).toBe(false);
    const p = payload(r);
    expect(p).toBeDefined();
    expect(p!.ok).toBe(true);
    expect(p!.source).toBe("mock");
    expect(p!.mock).toBe(true);
    const data = p!.data as { ranked_slots: unknown[]; timezone: string };
    expect(data.ranked_slots).toHaveLength(3);
    expect(data.timezone).toBe("Asia/Kolkata");
  });

  it("invalid args produce an error result and the server stays alive", async () => {
    let errored: boolean;
    try {
      const r = (await client.callTool({
        name: "get_post_analytics",
        arguments: { platform: "instagram", limit: 99 },
      })) as CallResult;
      const p = payload(r);
      errored = r.isError === true || p?.ok === false;
      const text = r.content?.map((c) => c.text ?? "").join(" ") ?? "";
      expect(text).toMatch(/limit/i);
    } catch (e) {
      errored = true; // protocol-level InvalidParams error is also acceptable
      expect(String(e)).toMatch(/limit|invalid/i);
    }
    expect(errored).toBe(true);

    const ok = (await client.callTool({
      name: "get_post_analytics",
      arguments: { platform: "instagram", limit: 3 },
    })) as CallResult;
    expect(ok.isError ?? false).toBe(false);
    const p = payload(ok);
    expect(p!.ok).toBe(true);
    expect((p!.data as { posts: unknown[] }).posts).toHaveLength(3);
  });

  it("every tool answers over the protocol", async () => {
    const calls: [string, Record<string, unknown>][] = [
      ["get_post_analytics", { platform: "youtube" }],
      ["summarize_comments", { platform: "instagram" }],
      ["track_deadlines", { within_days: 30 }],
      ["draft_caption", { topic: "how I edit reels in 10 minutes", platform: "instagram" }],
    ];
    for (const [name, args] of calls) {
      const r = (await client.callTool({ name, arguments: args })) as CallResult;
      expect(r.isError ?? false, name).toBe(false);
      expect(payload(r)?.ok, name).toBe(true);
    }
  });

  it("unknown tool is an error, not a crash", async () => {
    let errored: boolean;
    try {
      const r = (await client.callTool({ name: "post_to_instagram", arguments: {} })) as CallResult;
      errored = r.isError === true;
    } catch {
      errored = true;
    }
    expect(errored).toBe(true);
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(5);
  });
});
