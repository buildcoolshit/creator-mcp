#!/usr/bin/env node
/**
 * Creator MCP entry point.
 *
 *   node dist/src/index.js            stdio transport (Claude Desktop, most MCP clients)
 *   node dist/src/index.js --http     Streamable HTTP on 127.0.0.1:${CREATOR_MCP_HTTP_PORT:-8787}/mcp
 *                                     (CREATOR_MCP_HTTP_TOKEN: bearer header or /mcp/<token>; required with real data)
 *
 * stdout belongs to the MCP protocol in stdio mode; all logs go to stderr.
 */
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { loadConfig, type Config } from "./lib/config.js";
import { loadDotEnv } from "./lib/dotenv.js";
import { checkHttpAuth, httpStartupError, isMcpPath } from "./lib/http-auth.js";
import { logger, setLogLevel } from "./lib/logger.js";
import { createServer, SERVER_NAME, serverVersion } from "./server.js";

async function startStdio(config: Config): Promise<() => Promise<void>> {
  const server = createServer({ config });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  logger.info("listening", { transport: "stdio" });
  return () => server.close();
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage, maxBytes = 1_000_000): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > maxBytes) throw new Error("Request body too large");
    chunks.push(chunk as Buffer);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : undefined;
}

async function startHttp(config: Config): Promise<() => Promise<void>> {
  const port = Number(process.env.CREATOR_MCP_HTTP_PORT ?? 8787) || 8787;
  const host = "127.0.0.1"; // never bind publicly: reach it only through Tailscale serve/funnel (docs/SETUP.md, docs/DOT.md)
  const token = process.env.CREATOR_MCP_HTTP_TOKEN?.trim() || undefined;
  const startupError = httpStartupError({ mock: config.mock, token });
  if (startupError) throw new Error(startupError);

  const http = createHttpServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://${host}:${port}`);
    try {
      if (url.pathname === "/health" && req.method === "GET") {
        return sendJson(res, 200, {
          status: "ok",
          name: SERVER_NAME,
          version: serverVersion(),
          mode: config.mock ? "mock" : "real",
        });
      }
      if (!isMcpPath(url.pathname)) return sendJson(res, 404, { error: "Not found. MCP endpoint is POST /mcp." });
      const auth = checkHttpAuth(url.pathname, req.headers.authorization, token);
      if (!auth.ok) {
        // Never log the path: it may contain the token.
        logger.warn("http_auth_rejected", { status: auth.status });
        return sendJson(res, auth.status, { error: auth.message });
      }
      if (req.method !== "POST") {
        // Stateless mode: no server-initiated SSE stream and no sessions to delete.
        res.setHeader("allow", "POST");
        return sendJson(res, 405, {
          jsonrpc: "2.0",
          error: { code: -32000, message: "Method not allowed (stateless server: use POST)." },
          id: null,
        });
      }
      const body = await readJsonBody(req);
      // Stateless: a fresh server + transport per request, closed when the response ends.
      const server = createServer({ config });
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (err) {
      const level = err instanceof SyntaxError ? "warn" : "error";
      logger[level]("http_request_failed", { error: err instanceof Error ? err.message : String(err) });
      if (!res.headersSent) {
        sendJson(res, err instanceof SyntaxError ? 400 : 500, {
          jsonrpc: "2.0",
          error: {
            code: err instanceof SyntaxError ? -32700 : -32603,
            message: err instanceof SyntaxError ? "Parse error" : "Internal error",
          },
          id: null,
        });
      }
    }
  });

  await new Promise<void>((resolveListen, reject) => {
    http.once("error", reject);
    http.listen(port, host, () => resolveListen());
  });
  logger.info("listening", {
    transport: "http",
    url: `http://${host}:${port}/mcp`,
    auth: token ? "token (bearer header or /mcp/<token>)" : "none (mock data only)",
    health: `http://${host}:${port}/health`,
  });
  return () => new Promise<void>((r) => http.close(() => r()));
}

async function main(): Promise<void> {
  loadDotEnv(process.env.CREATOR_MCP_ENV_FILE || undefined);
  const config = loadConfig();
  setLogLevel(config.logLevel);

  process.on("uncaughtException", (err) => {
    logger.error("uncaught_exception", { error: err.message, stack: err.stack });
  });
  process.on("unhandledRejection", (reason) => {
    logger.error("unhandled_rejection", { error: reason instanceof Error ? reason.message : String(reason) });
  });

  const useHttp = process.argv.includes("--http") || (process.env.CREATOR_MCP_TRANSPORT ?? "").toLowerCase() === "http";
  logger.info("starting", {
    name: SERVER_NAME,
    version: serverVersion(),
    mode: config.mock ? "mock" : "real",
    transport: useHttp ? "http" : "stdio",
  });

  const close = useHttp ? await startHttp(config) : await startStdio(config);

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("shutting_down", { signal });
    const force = setTimeout(() => process.exit(0), 2000);
    force.unref();
    close()
      .catch((err: unknown) => logger.warn("close_failed", { error: err instanceof Error ? err.message : String(err) }))
      .finally(() => process.exit(0));
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  if (!useHttp) process.stdin.on("end", () => shutdown("stdin-closed"));
}

main().catch((err: unknown) => {
  logger.error("fatal", { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
