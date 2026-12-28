import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { redact } from "../src/lib/logger.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCAN_TARGETS = ["src", "examples", "docs", "README.md", ".env.example", "package.json"];
const TEXT_EXT = /\.(ts|js|mjs|cjs|json|md|txt|yml|yaml|example|env)$/i;

const TOKEN_PATTERNS: [string, RegExp][] = [
  ["GitHub PAT", /ghp_[A-Za-z0-9]{20,}/],
  ["GitHub fine-grained PAT", /github_pat_[A-Za-z0-9_]{20,}/],
  ["Google API key", /AIza[0-9A-Za-z_-]{30,}/],
  ["Meta/Instagram token", /EAA[A-Za-z0-9]{30,}/],
  ["Private key", /-----BEGIN (RSA |EC )?PRIVATE KEY-----/],
];

function walk(p: string, out: string[] = []): string[] {
  if (!existsSync(p)) return out;
  const st = statSync(p);
  if (st.isDirectory()) {
    for (const name of readdirSync(p)) {
      if (name === "node_modules" || name === "dist" || name.startsWith(".git")) continue;
      walk(join(p, name), out);
    }
  } else if (TEXT_EXT.test(p) || p.endsWith(".env.example")) {
    out.push(p);
  }
  return out;
}

const files = SCAN_TARGETS.flatMap((t) => walk(join(ROOT, t)));

describe("secrets hygiene", () => {
  it("scans a non-trivial set of files", () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it("no token-looking strings in src, examples, docs, README, .env.example", () => {
    const hits: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      for (const [label, re] of TOKEN_PATTERNS) if (re.test(text)) hits.push(`${relative(ROOT, f)}: ${label}`);
    }
    expect(hits).toEqual([]);
  });

  it(".env is gitignored and .env.example holds no values for secrets", () => {
    const gi = readFileSync(join(ROOT, ".gitignore"), "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim());
    expect(gi).toContain(".env");
    const example = join(ROOT, ".env.example");
    if (existsSync(example)) {
      for (const line of readFileSync(example, "utf8").split(/\r?\n/)) {
        const m = /^(INSTAGRAM_ACCESS_TOKEN|YOUTUBE_API_KEY|GITHUB_TOKEN|GOOGLE_SERVICE_ACCOUNT_JSON)=(.*)$/.exec(
          line.trim(),
        );
        if (m) expect(m[2].trim(), `${m[1]} must be empty in .env.example`).toBe("");
      }
    }
  });

  it("server code never writes to stdout (stdio transport safety) and never logs config/env wholesale", () => {
    for (const f of files.filter((x) => relative(ROOT, x).startsWith("src") && x.endsWith(".ts"))) {
      const text = readFileSync(f, "utf8");
      expect(text, `${relative(ROOT, f)} uses console.log`).not.toMatch(/console\.log\(/);
      expect(text, `${relative(ROOT, f)} logs process.env`).not.toMatch(
        /(log|info|debug|warn|error)\([^)]*process\.env\s*\)/,
      );
    }
  });
});

describe("logger redaction", () => {
  it("masks secret-looking keys at any depth and keeps safe fields", () => {
    const input = {
      access_token: "tok-should-not-leak-1",
      platform: "instagram",
      nested: { GITHUB_TOKEN: "gh-should-not-leak-2", count: 3, deeper: { apiKey: "key-should-not-leak-3" } },
      headers: { Authorization: "Bearer bearer-should-not-leak-4" },
    };
    const out = redact(input) as Record<string, Record<string, unknown> & { deeper?: Record<string, unknown> }>;
    const s = JSON.stringify(out);
    for (const secret of [
      "tok-should-not-leak-1",
      "gh-should-not-leak-2",
      "key-should-not-leak-3",
      "bearer-should-not-leak-4",
    ]) {
      expect(s).not.toContain(secret);
    }
    expect(out.platform).toBe("instagram");
    expect(out.nested.count).toBe(3);
    // must not mutate the caller's object
    expect(input.access_token).toBe("tok-should-not-leak-1");
  });
});
