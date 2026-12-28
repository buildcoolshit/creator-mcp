import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadDotEnv } from "../src/lib/dotenv.js";

function envFile(text: string): string {
  const dir = mkdtempSync(join(tmpdir(), "creator-mcp-env-"));
  const p = join(dir, ".env");
  writeFileSync(p, text);
  return p;
}

describe("loadDotEnv", () => {
  it("lets a later line fill a blank value copied from .env.example", () => {
    const env: NodeJS.ProcessEnv = {};
    loadDotEnv(envFile("CREATOR_MCP_HTTP_TOKEN=\nCREATOR_MCP_HTTP_TOKEN=abc123\n"), env);
    expect(env.CREATOR_MCP_HTTP_TOKEN).toBe("abc123");
  });

  it("never overrides a variable that is already set", () => {
    const env: NodeJS.ProcessEnv = { CREATOR_MCP_MOCK: "1" };
    loadDotEnv(envFile("CREATOR_MCP_MOCK=0\n"), env);
    expect(env.CREATOR_MCP_MOCK).toBe("1");
  });

  it("handles quotes, export and comments", () => {
    const env: NodeJS.ProcessEnv = {};
    const n = loadDotEnv(envFile("# c\nexport A=\"x y\"\nB=z # trailing\nC='q'\n"), env);
    expect(env).toMatchObject({ A: "x y", B: "z", C: "q" });
    expect(n).toBe(3);
  });

  it("returns 0 when the file does not exist", () => {
    expect(loadDotEnv("/nonexistent/creator-mcp/.env", {})).toBe(0);
  });
});
