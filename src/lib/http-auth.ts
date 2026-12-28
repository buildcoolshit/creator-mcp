/**
 * Access control for HTTP mode (dots, tunnels, Claude Duet / claude.ai custom connectors).
 *
 * With CREATOR_MCP_HTTP_TOKEN set, a request to the MCP endpoint must prove it knows the token, either:
 *   - header  `Authorization: Bearer <token>`   (Claude Code, Codex, Cursor, curl), or
 *   - path    `/mcp/<token>`                     (clients that only take a URL, e.g. custom connectors).
 * Without a token, only plain `/mcp` is served, and real-data mode refuses to start (see httpStartupError).
 */
import { createHash, timingSafeEqual } from "node:crypto";

export type HttpAuthResult = { ok: true } | { ok: false; status: 401 | 404; message: string };

function sameSecret(a: string, b: string): boolean {
  // Hash first so lengths match and timing does not leak the token length.
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Is this path an MCP endpoint path at all? ("/mcp" or "/mcp/<something>") */
export function isMcpPath(pathname: string): boolean {
  return pathname === "/mcp" || /^\/mcp\/[^/]+$/.test(pathname);
}

export function checkHttpAuth(
  pathname: string,
  authorization: string | undefined,
  token: string | undefined,
): HttpAuthResult {
  const notFound: HttpAuthResult = { ok: false, status: 404, message: "Not found." };
  if (!token) {
    return pathname === "/mcp" ? { ok: true } : notFound;
  }
  if (pathname.startsWith("/mcp/")) {
    // Path-token form. A wrong token looks exactly like an unknown path.
    let given: string;
    try {
      given = decodeURIComponent(pathname.slice("/mcp/".length));
    } catch {
      return notFound; // malformed %-escape
    }
    return sameSecret(given, token) ? { ok: true } : notFound;
  }
  if (pathname === "/mcp") {
    const m = /^Bearer\s+(.+)$/i.exec(authorization ?? "");
    if (m && sameSecret(m[1]!.trim(), token)) return { ok: true };
    return {
      ok: false,
      status: 401,
      message: "Unauthorized. Send `Authorization: Bearer <CREATOR_MCP_HTTP_TOKEN>` or use the /mcp/<token> URL.",
    };
  }
  return notFound;
}

/** Returns an error message when HTTP mode must not start, else null. */
export function httpStartupError(opts: { mock: boolean; token: string | undefined }): string | null {
  if (opts.token !== undefined && opts.token.length < 24) {
    return "CREATOR_MCP_HTTP_TOKEN is too short (min 24 characters). Generate one with: openssl rand -hex 24";
  }
  if (!opts.mock && !opts.token) {
    return "HTTP mode with real data (CREATOR_MCP_MOCK=0) needs CREATOR_MCP_HTTP_TOKEN. Generate one with: openssl rand -hex 24";
  }
  return null;
}
