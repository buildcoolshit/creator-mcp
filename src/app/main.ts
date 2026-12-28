/**
 * npm run app: start the Creator MCP app on http://127.0.0.1:${CREATOR_MCP_APP_PORT:-8788} and open it.
 * Pass --no-open to skip opening the browser.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { loadConfig } from "../lib/config.js";
import { loadDotEnv } from "../lib/dotenv.js";
import { logger, setLogLevel } from "../lib/logger.js";
import { createAppHandler } from "./handler.js";

function openBrowser(url: string): void {
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  try {
    spawn(cmd, args, { stdio: "ignore", detached: true })
      .on("error", () => undefined)
      .unref();
  } catch {
    // No browser available (e.g. a headless dot): the URL is printed below.
  }
}

async function main(): Promise<void> {
  loadDotEnv(process.env.CREATOR_MCP_ENV_FILE || undefined);
  const config = loadConfig();
  setLogLevel(config.logLevel);
  const port = Number(process.env.CREATOR_MCP_APP_PORT ?? 8788) || 8788;
  const handler = createAppHandler({ config, port });
  const server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve());
  });
  const url = `http://127.0.0.1:${port}/`;
  logger.info("app_listening", { url, mode: config.mock ? "mock" : "real" });
  process.stderr.write(
    `\n  Creator MCP app: ${url}\n  (${config.mock ? "sample data" : "real data"} · Ctrl+C to stop)\n\n`,
  );
  if (!process.argv.includes("--no-open")) openBrowser(url);
  const stop = () => server.close(() => process.exit(0));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  if (process.env.CREATOR_MCP_EXIT_WITH_PARENT === "1") {
    // Started by the Mac app: its pipe closes when it quits, so never outlive it.
    process.stdin.on("end", () => process.exit(0));
    process.stdin.on("error", () => process.exit(0));
    process.stdin.resume();
  }
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  process.stderr.write(
    msg.includes("EADDRINUSE")
      ? `Port in use. Is the app already open? Or set CREATOR_MCP_APP_PORT to another port.\n`
      : `Could not start the app: ${msg}\n`,
  );
  process.exit(1);
});
