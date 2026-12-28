/**
 * Minimal JSON-over-HTTP helper shared by the real connectors.
 *
 * - 10 s timeout via AbortController -> TIMEOUT
 * - one retry (short backoff) on network error or 5xx
 * - 429 -> RATE_LIMITED, 401/403 -> AUTH_FAILED (hint names the env vars), 404 -> NOT_FOUND
 * - error messages never contain the query string (where API keys / tokens live) or headers.
 */
import { ConnectorError } from "../lib/errors.js";

export interface FetchJsonOptions {
  connector: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  method?: "GET" | "POST";
  body?: string;
  /** Env vars to mention when the upstream rejects the credentials. */
  authEnvVars?: string[];
  /** Backoff before the single retry; tests may set 0. */
  retryDelayMs?: number;
}

/** host + path only: drops query string and fragment so keys/tokens never leak into errors. */
export function redactUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname}`;
  } catch {
    return "<invalid url>";
  }
}

/** Remove anything that looks like a credential from upstream text before surfacing it. */
function scrub(text: string): string {
  return text
    .replace(/(access_token|key|token|assertion|client_secret)=[^&\s"]+/gi, "$1=<redacted>")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/g, "Bearer <redacted>")
    .replace(/[A-Za-z0-9_-]{40,}/g, "<redacted>")
    .slice(0, 200);
}

/** Pull a short human message out of common API error bodies (Meta, Google, GitHub). */
function upstreamMessage(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const b = body as Record<string, unknown>;
  const err = b.error;
  if (typeof err === "string") return scrub(String(b.error_description ?? err));
  if (err && typeof err === "object" && typeof (err as Record<string, unknown>).message === "string") {
    return scrub((err as Record<string, string>).message);
  }
  if (typeof b.message === "string") return scrub(b.message);
  return "";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class RetryableError extends Error {
  constructor(public readonly final: ConnectorError) {
    super(final.message);
  }
}

export async function fetchJson<T = unknown>(url: string, opts: FetchJsonOptions): Promise<T> {
  const { connector, timeoutMs = 10_000, retryDelayMs = 400 } = opts;
  const where = redactUrl(url);
  const envText = opts.authEnvVars?.length ? opts.authEnvVars.join(" / ") : "your credentials";

  const attempt = async (): Promise<T> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(url, {
        method: opts.method ?? "GET",
        headers: { Accept: "application/json", ...opts.headers },
        body: opts.body,
        signal: controller.signal,
      });
    } catch (e) {
      if (controller.signal.aborted) {
        throw new ConnectorError(
          connector,
          "TIMEOUT",
          `${connector}: request to ${where} timed out after ${timeoutMs} ms.`,
          "The upstream API is slow or unreachable. Try again shortly.",
        );
      }
      const cause = e instanceof Error ? e.message : String(e);
      throw new RetryableError(
        new ConnectorError(
          connector,
          "UPSTREAM_ERROR",
          `${connector}: network error calling ${where} (${scrub(cause)}).`,
          "Check your internet connection or proxy settings.",
        ),
      );
    } finally {
      clearTimeout(timer);
    }

    const text = await res.text();
    let body: unknown = undefined;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = undefined;
      }
    }
    if (res.ok) {
      if (body === undefined) {
        throw new ConnectorError(
          connector,
          "UPSTREAM_ERROR",
          `${connector}: ${where} returned non-JSON.`,
          "Unexpected upstream response; try again later.",
        );
      }
      return body as T;
    }

    const detail = upstreamMessage(body);
    const suffix = detail ? `: ${detail}` : "";
    const status = res.status;
    if (status === 401 || status === 403) {
      throw new ConnectorError(
        connector,
        "AUTH_FAILED",
        `${connector}: ${status} from ${where}${suffix}`,
        `Check that ${envText} is valid, not expired, and has the required read permissions.`,
        opts.authEnvVars ?? [],
      );
    }
    if (status === 429) {
      const retryAfter = res.headers.get("retry-after");
      throw new ConnectorError(
        connector,
        "RATE_LIMITED",
        `${connector}: rate limited by ${where}${suffix}`,
        retryAfter
          ? `Rate limit hit; retry after ${retryAfter} seconds.`
          : "Rate limit hit; wait a minute and try again.",
      );
    }
    if (status === 404) {
      throw new ConnectorError(
        connector,
        "NOT_FOUND",
        `${connector}: not found (${where})${suffix}`,
        "Check the configured account/channel/calendar id and that the item still exists.",
      );
    }
    const err = new ConnectorError(
      connector,
      "UPSTREAM_ERROR",
      `${connector}: HTTP ${status} from ${where}${suffix}`,
      status >= 500
        ? "The upstream API had a server error; try again later."
        : "The upstream API rejected the request.",
    );
    if (status >= 500) throw new RetryableError(err);
    throw err;
  };

  try {
    return await attempt();
  } catch (e) {
    if (!(e instanceof RetryableError)) throw e;
    await sleep(retryDelayMs);
    try {
      return await attempt();
    } catch (e2) {
      if (e2 instanceof RetryableError) throw e2.final;
      throw e2;
    }
  }
}
