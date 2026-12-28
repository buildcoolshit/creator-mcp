/**
 * The Creator MCP desktop app (npm run app): a local web UI plus a small JSON API.
 *
 * It runs the exact same five read-only tools as the MCP server (via runTool), so the app and your AI
 * always see the same numbers. It only ever listens on 127.0.0.1, checks the Host header (blocks DNS
 * rebinding) and refuses cross-site POSTs. It never returns credential values, only "configured: yes/no".
 */
import { existsSync, readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createConnectors } from "../connectors/index.js";
import type { ConnectorRegistry } from "../connectors/types.js";
import type { Config } from "../lib/config.js";
import { RateLimiter } from "../lib/validation.js";
import { runTool, statusSnapshot } from "../server.js";
import { engagementRate, isValidTimeZone, WEEKDAYS, zonedParts } from "../tools/best-time-logic.js";
import { tools } from "../tools/index.js";
import type { ToolContext, ToolDefinition } from "../tools/registry-types.js";
import type { Platform } from "../types.js";

export interface AppOptions {
  config: Config;
  port: number;
  connectors?: ConnectorRegistry;
  now?: () => Date;
  /** Folder holding index.html, app.css, app.js. Defaults to <package root>/app. */
  staticDir?: string;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

/** Walk up from this file to the package root (works from src/app and dist/src/app). */
export function packageRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, "package.json")) && existsSync(join(dir, "app"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage, maxBytes = 100_000): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > maxBytes) throw new SyntaxError("Request body too large");
    chunks.push(chunk as Buffer);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

/** Only our own origin may talk to the API: blocks DNS rebinding and cross-site requests. */
export function isAllowedRequest(req: Pick<IncomingMessage, "headers" | "method">, port: number): boolean {
  const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!allowedHosts.includes(String(req.headers.host ?? ""))) return false;
  const origin = req.headers.origin;
  if (req.method !== "GET" && origin !== undefined && !allowedHosts.map((h) => `http://${h}`).includes(origin)) {
    return false;
  }
  return true;
}

/** Engagement by weekday x hour, for the heatmap. Counts and averages only, no post text. */
export async function buildHeatmap(
  connectors: ConnectorRegistry,
  platform: Platform,
  timezone: string,
): Promise<{ cells: { weekday: string; hour: number; posts: number; avg_engagement: number }[]; posts: number }> {
  const posts = await connectors[platform].listPosts({ limit: 50 });
  const map = new Map<string, { weekday: string; hour: number; posts: number; sum: number }>();
  for (const p of posts) {
    const d = new Date(p.published_at);
    if (Number.isNaN(d.getTime())) continue;
    const z = zonedParts(d, timezone);
    const key = `${z.weekday}-${z.hour}`;
    const cell = map.get(key) ?? { weekday: z.weekday, hour: z.hour, posts: 0, sum: 0 };
    cell.posts += 1;
    cell.sum += engagementRate(p);
    map.set(key, cell);
  }
  const cells = [...map.values()]
    .map((c) => ({
      weekday: c.weekday,
      hour: c.hour,
      posts: c.posts,
      avg_engagement: Math.round((c.sum / c.posts) * 10000) / 10000,
    }))
    .sort((a, b) => WEEKDAYS.indexOf(a.weekday as never) - WEEKDAYS.indexOf(b.weekday as never) || a.hour - b.hour);
  return { cells, posts: posts.length };
}

/** True when running from inside the Mac app bundle (Creator MCP.app/Contents/Resources/server). */
export function inMacApp(root: string): boolean {
  return root.includes(".app/Contents/Resources/");
}

/**
 * Copy-ready setup snippets for each AI, using this install's real path. No secrets inside.
 * From the Mac app they use the app's own bundled Node and its settings file, so nothing else is needed.
 */
export function connectSnippets(root: string, httpPort: number) {
  const entry = join(root, "dist", "src", "index.js");
  const mac = inMacApp(root);
  const command = mac ? process.execPath : "node";
  const env: Record<string, string> = mac
    ? { CREATOR_MCP_ENV_FILE: process.env.CREATOR_MCP_ENV_FILE ?? "" }
    : { CREATOR_MCP_MOCK: "1" };
  const envFlags = Object.entries(env)
    .map(([k, v]) => `-e ${k}=${JSON.stringify(v)}`)
    .join(" ");
  const tomlEnv = Object.entries(env)
    .map(([k, v]) => `${k} = ${JSON.stringify(v)}`)
    .join(", ");
  const serverJson = JSON.stringify({ mcpServers: { "creator-mcp": { command, args: [entry], env } } }, null, 2);
  return {
    entry,
    mac_app: mac,
    built: existsSync(entry),
    claude_desktop: serverJson,
    claude_desktop_config_path:
      process.platform === "win32"
        ? "%APPDATA%\\Claude\\claude_desktop_config.json"
        : "~/Library/Application Support/Claude/claude_desktop_config.json",
    claude_code: `claude mcp add creator-mcp --scope user ${envFlags} -- ${mac ? JSON.stringify(command) : "node"} ${JSON.stringify(entry)}`,
    codex: `[mcp_servers.creator-mcp]\ncommand = ${JSON.stringify(command)}\nargs = [${JSON.stringify(entry)}]\nenv = { ${tomlEnv} }`,
    cursor: serverJson,
    hosted: {
      start: mac
        ? `CREATOR_MCP_ENV_FILE=${JSON.stringify(env.CREATOR_MCP_ENV_FILE)} ${JSON.stringify(command)} ${JSON.stringify(entry)} --http`
        : "npm run start:http",
      env_file: mac ? env.CREATOR_MCP_ENV_FILE : ".env",
      funnel: `tailscale funnel --bg ${httpPort}`,
      url_template: "https://<machine>.<tailnet>.ts.net/mcp/<your CREATOR_MCP_HTTP_TOKEN>",
      token_configured: Boolean(process.env.CREATOR_MCP_HTTP_TOKEN?.trim()),
    },
  };
}

export function createAppHandler(opts: AppOptions) {
  const { config, port } = opts;
  const connectors = opts.connectors ?? createConnectors(config);
  const ctx: ToolContext = { connectors, config, now: opts.now };
  const limiter = new RateLimiter(60, 60_000);
  const root = packageRoot();
  const staticDir = opts.staticDir ?? join(root, "app");
  const byName = new Map((tools as ToolDefinition[]).map((t) => [t.name, t]));
  const httpPort = Number(process.env.CREATOR_MCP_HTTP_PORT ?? 8787) || 8787;

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (!isAllowedRequest(req, port)) return sendJson(res, 403, { error: "Forbidden." });
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    const path = url.pathname;
    try {
      if (path === "/api/status" && req.method === "GET") {
        return sendJson(res, 200, {
          ...statusSnapshot(config),
          now: (opts.now?.() ?? new Date()).toISOString(),
          // Where settings live (a path, never the contents).
          env_file: process.env.CREATOR_MCP_ENV_FILE || join(process.cwd(), ".env"),
          mac_app: inMacApp(root),
        });
      }
      if (path === "/api/connect" && req.method === "GET") {
        return sendJson(res, 200, connectSnippets(root, httpPort));
      }
      if (path === "/api/heatmap" && req.method === "GET") {
        const platform = url.searchParams.get("platform") === "youtube" ? "youtube" : "instagram";
        const tz = url.searchParams.get("timezone") ?? "Asia/Kolkata";
        if (!isValidTimeZone(tz)) return sendJson(res, 400, { ok: false, error: "Invalid timezone." });
        try {
          const data = await buildHeatmap(connectors, platform, tz);
          return sendJson(res, 200, { ok: true, source: config.mock ? "mock" : platform, data });
        } catch (err) {
          return sendJson(res, 200, {
            ok: false,
            source: config.mock ? "mock" : platform,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      const m = /^\/api\/tools\/([a-z_]+)$/.exec(path);
      if (m) {
        if (req.method !== "POST") return sendJson(res, 405, { error: "Use POST." });
        const tool = byName.get(m[1]!);
        if (!tool) return sendJson(res, 404, { error: "Unknown tool." });
        const result = await runTool(tool, await readBody(req), ctx, limiter);
        return sendJson(res, 200, result);
      }
      if (path.startsWith("/api/")) return sendJson(res, 404, { error: "Not found." });

      // Static files (single-page app: unknown paths fall back to index.html).
      if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed." });
      const rel = path === "/" ? "index.html" : decodeURIComponent(path.slice(1));
      const file = normalize(join(staticDir, rel));
      const safe = file.startsWith(staticDir + sep) && existsSync(file) ? file : join(staticDir, "index.html");
      res.writeHead(200, {
        "content-type": MIME[extname(safe)] ?? "application/octet-stream",
        "cache-control": "no-store",
        "content-security-policy":
          "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
        "x-content-type-options": "nosniff",
      });
      res.end(readFileSync(safe));
    } catch (err) {
      const bad = err instanceof SyntaxError || err instanceof URIError;
      if (!res.headersSent) sendJson(res, bad ? 400 : 500, { error: bad ? "Bad request." : "Internal error." });
    }
  };
}
