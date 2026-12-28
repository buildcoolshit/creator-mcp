import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connectSnippets, createAppHandler, isAllowedRequest } from "../src/app/handler.js";
import { loadConfig } from "../src/lib/config.js";

const SECRET = "ghp_" + "x".repeat(36);
let server: Server;
let base: string;
let port: number;

beforeAll(async () => {
  const config = loadConfig({ CREATOR_MCP_MOCK: "1", GITHUB_TOKEN: SECRET, GITHUB_USERNAME: "someone" });
  server = createServer();
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  port = (server.address() as AddressInfo).port;
  base = `http://127.0.0.1:${port}`;
  const handler = createAppHandler({ config, port, now: () => new Date("2026-12-28T06:00:00Z") });
  server.on("request", (req, res) => void handler(req, res));
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe("Creator MCP app", () => {
  it("serves the app shell with a strict content security policy", async () => {
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(await res.text()).toContain("<title>Creator MCP</title>");
  });

  it("reports status with booleans only, never credential values", async () => {
    const res = await fetch(`${base}/api/status`);
    const body = await res.json();
    expect(body.mode).toBe("mock");
    expect(body.credentials_configured.github).toBe(true);
    expect(JSON.stringify(body)).not.toContain(SECRET);
  });

  it("runs the same tools as the MCP server, labelled mock", async () => {
    const res = await fetch(`${base}/api/tools/best_time_to_post`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ platform: "instagram", timezone: "Asia/Kolkata" }),
    });
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.source).toBe("mock");
    expect(body.data.best_slot.label).toMatch(/Asia\/Kolkata/);
  });

  it("returns a clear error for invalid tool input and unknown tools", async () => {
    const bad = await fetch(`${base}/api/tools/get_post_analytics`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ platform: "tiktok" }),
    }).then((r) => r.json());
    expect(bad.ok).toBe(false);
    expect((await fetch(`${base}/api/tools/post_to_instagram`, { method: "POST", body: "{}" })).status).toBe(404);
  });

  it("builds the engagement heatmap from posts", async () => {
    const body = await fetch(`${base}/api/heatmap?platform=instagram&timezone=Asia/Kolkata`).then((r) => r.json());
    expect(body.ok).toBe(true);
    expect(body.data.posts).toBeGreaterThan(0);
    expect(body.data.cells[0]).toHaveProperty("avg_engagement");
    expect((await fetch(`${base}/api/heatmap?timezone=Mars/Base`)).status).toBe(400);
  });

  it("gives setup snippets with this install's path and no secrets", async () => {
    const body = await fetch(`${base}/api/connect`).then((r) => r.json());
    expect(body.claude_desktop).toContain("dist/src/index.js");
    expect(body.claude_code).toContain("claude mcp add creator-mcp");
    expect(JSON.stringify(body)).not.toContain(SECRET);
  });

  it("does not serve files outside the app folder", async () => {
    const res = await fetch(`${base}/..%2f..%2fpackage.json`);
    expect(await res.text()).not.toContain('"devDependencies"');
  });

  it("blocks other hosts (DNS rebinding) and cross-site POSTs", () => {
    expect(isAllowedRequest({ method: "GET", headers: { host: `127.0.0.1:${port}` } }, port)).toBe(true);
    expect(isAllowedRequest({ method: "GET", headers: { host: `evil.example:${port}` } }, port)).toBe(false);
    expect(
      isAllowedRequest(
        { method: "POST", headers: { host: `localhost:${port}`, origin: "https://evil.example" } },
        port,
      ),
    ).toBe(false);
    expect(
      isAllowedRequest(
        { method: "POST", headers: { host: `localhost:${port}`, origin: `http://localhost:${port}` } },
        port,
      ),
    ).toBe(true);
  });

  it("points AI setup at the Mac app's own Node and settings file when bundled", () => {
    const root = "/Applications/Creator MCP.app/Contents/Resources/server";
    const prev = process.env.CREATOR_MCP_ENV_FILE;
    process.env.CREATOR_MCP_ENV_FILE = "/Users/x/Library/Application Support/Creator MCP/.env";
    try {
      const c = connectSnippets(root, 8787);
      expect(c.mac_app).toBe(true);
      const cfg = JSON.parse(c.claude_desktop).mcpServers["creator-mcp"];
      expect(cfg.command).toBe(process.execPath);
      expect(cfg.env.CREATOR_MCP_ENV_FILE).toContain("Application Support/Creator MCP/.env");
      expect(connectSnippets("/Users/x/creator-mcp", 8787).claude_code).toContain("-- node ");
    } finally {
      if (prev === undefined) delete process.env.CREATOR_MCP_ENV_FILE;
      else process.env.CREATOR_MCP_ENV_FILE = prev;
    }
  });
});
