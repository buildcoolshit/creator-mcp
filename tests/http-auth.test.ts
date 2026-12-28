import { describe, expect, it } from "vitest";
import { checkHttpAuth, httpStartupError, isMcpPath } from "../src/lib/http-auth.js";

const TOKEN = "a".repeat(16) + "b".repeat(16); // 32 chars

describe("HTTP auth", () => {
  it("serves plain /mcp when no token is configured, nothing else", () => {
    expect(checkHttpAuth("/mcp", undefined, undefined)).toEqual({ ok: true });
    expect(checkHttpAuth(`/mcp/${TOKEN}`, undefined, undefined).ok).toBe(false);
  });

  it("accepts a correct bearer header and rejects a wrong or missing one with 401", () => {
    expect(checkHttpAuth("/mcp", `Bearer ${TOKEN}`, TOKEN)).toEqual({ ok: true });
    expect(checkHttpAuth("/mcp", `bearer ${TOKEN}`, TOKEN)).toEqual({ ok: true });
    const wrong = checkHttpAuth("/mcp", "Bearer nope", TOKEN);
    expect(wrong).toMatchObject({ ok: false, status: 401 });
    expect(checkHttpAuth("/mcp", undefined, TOKEN)).toMatchObject({ ok: false, status: 401 });
  });

  it("accepts the /mcp/<token> URL form and hides a wrong token as a 404", () => {
    expect(checkHttpAuth(`/mcp/${TOKEN}`, undefined, TOKEN)).toEqual({ ok: true });
    expect(checkHttpAuth("/mcp/guess", undefined, TOKEN)).toMatchObject({ ok: false, status: 404 });
    expect(checkHttpAuth("/mcp/%E0%A4%A", undefined, TOKEN)).toMatchObject({ ok: false, status: 404 }); // malformed escape
  });

  it("never echoes the token in error messages", () => {
    const r = checkHttpAuth("/mcp", "Bearer wrong", TOKEN);
    expect(JSON.stringify(r)).not.toContain(TOKEN);
  });

  it("recognises MCP paths", () => {
    expect(isMcpPath("/mcp")).toBe(true);
    expect(isMcpPath("/mcp/abc")).toBe(true);
    expect(isMcpPath("/mcp/a/b")).toBe(false);
    expect(isMcpPath("/health")).toBe(false);
  });

  it("refuses to start real-data HTTP mode without a token, and rejects short tokens", () => {
    expect(httpStartupError({ mock: true, token: undefined })).toBeNull();
    expect(httpStartupError({ mock: false, token: TOKEN })).toBeNull();
    expect(httpStartupError({ mock: false, token: undefined })).toMatch(/needs CREATOR_MCP_HTTP_TOKEN/);
    expect(httpStartupError({ mock: true, token: "short" })).toMatch(/too short/);
  });
});
