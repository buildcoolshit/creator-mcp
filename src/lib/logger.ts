/**
 * JSON-lines logger that writes to STDERR only.
 * stdout is the MCP stdio channel: writing anything else there corrupts the protocol.
 * Every field passes through redact(), so secrets never reach the log.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;

const LEVELS: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

// Matches token, accessToken, apiKey, YOUTUBE_API_KEY, secret, password, authorization, service_account...
// Keys are matched on "key" at the end so harmless fields like "keywords" are not masked.
const SECRET_KEY = /token|secret|passw|authorization|service_?account|credential|cookie|key$|keys$/i;
const SECRET_VALUE =
  /(bearer\s+[A-Za-z0-9._~+/=-]+|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{20,}|EAA[A-Za-z0-9]{20,}|ya29\.[A-Za-z0-9._-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----)/gi;
const MASK = "[REDACTED]";

function redactString(s: string): string {
  return s.replace(SECRET_VALUE, MASK);
}

/** Deep-copies a value, masking secret-looking keys and token-looking strings. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[depth-limit]";
  if (typeof value === "string") return redactString(value);
  if (value instanceof Error) {
    return { name: value.name, message: redactString(value.message) };
  }
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] =
        SECRET_KEY.test(k) && v !== undefined && v !== null && typeof v !== "boolean" ? MASK : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

function initialLevel(): LogLevel {
  const v = (process.env.CREATOR_MCP_LOG_LEVEL ?? "info").toLowerCase();
  return (v in LEVELS ? v : "info") as LogLevel;
}

let currentLevel: LogLevel = initialLevel();

export function setLogLevel(level: LogLevel): void {
  if (level in LEVELS) currentLevel = level;
}

export function getLogLevel(): LogLevel {
  return currentLevel;
}

function write(level: LogLevel, msg: string, fields?: LogFields): void {
  if (LEVELS[level] < LEVELS[currentLevel]) return;
  const line: LogFields = { ts: new Date().toISOString(), level, msg: redactString(msg) };
  if (fields) Object.assign(line, redact(fields) as LogFields);
  try {
    process.stderr.write(JSON.stringify(line) + "\n");
  } catch {
    // Logging must never take the server down.
  }
}

export const logger = {
  debug: (msg: string, fields?: LogFields) => write("debug", msg, fields),
  info: (msg: string, fields?: LogFields) => write("info", msg, fields),
  warn: (msg: string, fields?: LogFields) => write("warn", msg, fields),
  error: (msg: string, fields?: LogFields) => write("error", msg, fields),
};
