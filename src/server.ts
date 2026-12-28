/**
 * Creator MCP server factory.
 *
 * createServer() wires the five read-only tools and the status resource onto an McpServer.
 * It never touches a transport, so the same server works over stdio, Streamable HTTP, or in-memory tests.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { createConnectors } from "./connectors/index.js";
import type { ConnectorRegistry } from "./connectors/types.js";
import { loadConfig, type Config } from "./lib/config.js";
import { logger, setLogLevel } from "./lib/logger.js";
import { fail, toFailure } from "./lib/result.js";
import { formatZodError, RateLimiter } from "./lib/validation.js";
import { tools } from "./tools/index.js";
import type { ToolContext, ToolDefinition } from "./tools/registry-types.js";
import type { SourceLabel, ToolResult } from "./types.js";

export const SERVER_NAME = "creator-mcp";
export const STATUS_URI = "creator-mcp://status";

export interface CreateServerOptions {
  config?: Config;
  connectors?: ConnectorRegistry;
  /** Injectable clock, passed to tools (tests). */
  now?: () => Date;
  /** Override the per-tool rate limiter (default: 30 calls/minute per tool). */
  rateLimiter?: RateLimiter;
}

let cachedVersion: string | undefined;

/** Version from package.json, found by walking up from this file (works from src/ and dist/src/). */
export function serverVersion(): string {
  if (cachedVersion) return cachedVersion;
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    const candidate = join(dir, "package.json");
    if (existsSync(candidate)) {
      try {
        const pkg = JSON.parse(readFileSync(candidate, "utf8")) as { name?: string; version?: string };
        if (pkg.name === SERVER_NAME && pkg.version) return (cachedVersion = pkg.version);
      } catch {
        // keep walking
      }
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return (cachedVersion = "0.0.0");
}

/** Status snapshot: booleans only, never credential values. */
export function statusSnapshot(config: Config) {
  return {
    name: SERVER_NAME,
    version: serverVersion(),
    mode: config.mock ? "mock" : "real",
    allow_writes: config.allowWrites,
    read_only: true,
    caption_engine: config.captionEngine,
    credentials_configured: {
      instagram: Boolean(config.instagram.accessToken && config.instagram.userId),
      youtube: Boolean(config.youtube.apiKey && config.youtube.channelId),
      github: Boolean(config.github.token && config.github.username),
      calendar: Boolean(config.calendar.calendarId && config.calendar.serviceAccountJson),
    },
    tools: tools.map((t) => t.name),
  };
}

/** Best-effort source label for failures that happen before a tool runs (validation, rate limit). */
function failureSource(toolName: string, rawArgs: unknown, config: Config): SourceLabel {
  if (config.mock) return "mock";
  if (toolName === "track_deadlines") {
    const src = (rawArgs as { source?: unknown } | undefined)?.source;
    return src === "github" || src === "calendar" ? src : "github+calendar";
  }
  const p = (rawArgs as { platform?: unknown } | undefined)?.platform;
  return p === "youtube" ? "youtube" : "instagram";
}

/**
 * Run one tool end to end: rate limit -> validate -> handler. Never throws.
 * Exported so tests and the demo can exercise the exact path the MCP server uses.
 */
export async function runTool(
  tool: ToolDefinition,
  rawArgs: unknown,
  ctx: ToolContext,
  limiter?: RateLimiter,
): Promise<ToolResult<unknown>> {
  const started = Date.now();
  let result: ToolResult<unknown>;
  if (limiter && !limiter.take(tool.name)) {
    result = fail(
      failureSource(tool.name, rawArgs, ctx.config),
      `Rate limit: too many ${tool.name} calls.`,
      `Wait about ${limiter.retryAfterSeconds(tool.name)}s and try again. The limit protects your API quotas.`,
    );
  } else {
    const parsed = tool.inputSchema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      result = fail(
        failureSource(tool.name, rawArgs, ctx.config),
        `Invalid input for ${tool.name}: ${formatZodError(parsed.error)}`,
        "Fix the listed field(s) and call again. See the tool's input schema for allowed values.",
      );
    } else {
      try {
        result = await tool.handler(parsed.data, ctx);
      } catch (err) {
        // Handlers should never throw; this is the last line of defence.
        result = toFailure(failureSource(tool.name, rawArgs, ctx.config), err);
      }
    }
  }
  // Log the outcome only: never inputs (they may hold user text) and never config.
  logger.info("tool_call", {
    tool: tool.name,
    ok: result.ok,
    source: result.source,
    duration_ms: Date.now() - started,
  });
  return result;
}

/** Shape a ToolResult into an MCP CallToolResult (text for every client, structuredContent for capable ones). */
export function toCallToolResult(result: ToolResult<unknown>): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    structuredContent: result as unknown as Record<string, unknown>,
    isError: !result.ok,
  };
}

export function createServer(opts: CreateServerOptions = {}): McpServer {
  const config = opts.config ?? loadConfig();
  setLogLevel(config.logLevel);
  const connectors = opts.connectors ?? createConnectors(config);
  const limiter = opts.rateLimiter ?? new RateLimiter(30, 60_000);
  const ctx: ToolContext = { connectors, config, now: opts.now };

  const server = new McpServer(
    { name: SERVER_NAME, version: serverVersion() },
    {
      capabilities: { tools: {}, resources: {} },
      instructions:
        "Creator MCP: read-only tools over a creator's Instagram, YouTube, GitHub and Google Calendar. " +
        "Results carry source/mock labels: when mock is true the numbers are sample data, say so to the user. " +
        "Read creator-mcp://status for the current mode.",
    },
  );

  for (const tool of tools as ToolDefinition[]) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema.shape,
        annotations: {
          title: tool.title,
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      async (args: unknown) => toCallToolResult(await runTool(tool, args, ctx, limiter)),
    );
  }

  server.registerResource(
    "status",
    STATUS_URI,
    {
      title: "Creator MCP status",
      description:
        "Mode (mock/real), which connectors have credentials configured (booleans only), and the write flag.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [
        { uri: uri.href, mimeType: "application/json", text: JSON.stringify(statusSnapshot(config), null, 2) },
      ],
    }),
  );

  return server;
}
