/**
 * Input-validation helpers and a per-key token-bucket rate limiter.
 */
import type { z } from "zod";

type Issue = z.core.$ZodIssue;

/** Concise, human-readable summary of a zod error, e.g. "limit: must be <= 20; platform: expected one of instagram|youtube". */
export function formatZodError(err: { issues: readonly Issue[] } | unknown): string {
  const issues: readonly Issue[] =
    err && typeof err === "object" && "issues" in err && Array.isArray((err as { issues: unknown }).issues)
      ? (err as { issues: Issue[] }).issues
      : [];
  if (issues.length === 0) return err instanceof Error ? err.message : "Invalid input";
  return issues
    .slice(0, 5)
    .map((i) => {
      const path = i.path.length ? i.path.map(String).join(".") : "input";
      return `${path}: ${describeIssue(i)}`;
    })
    .join("; ");
}

function describeIssue(i: Issue): string {
  const anyI = i as Issue & { values?: unknown[]; maximum?: unknown; minimum?: unknown; keys?: string[] };
  switch (i.code) {
    case "invalid_value":
      return anyI.values ? `expected one of ${anyI.values.map(String).join("|")}` : i.message;
    case "too_big":
      return `must be <= ${String(anyI.maximum)}`;
    case "too_small":
      return `must be >= ${String(anyI.minimum)}`;
    case "unrecognized_keys":
      return `unknown field(s) ${(anyI.keys ?? []).join(", ")}`;
    default:
      return i.message;
  }
}

/** Token bucket per key. Default: 30 calls per minute per tool, refilled continuously. */
export class RateLimiter {
  private readonly buckets = new Map<string, { tokens: number; updated: number }>();

  constructor(
    private readonly capacity = 30,
    private readonly windowMs = 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  /** Consume one token for key. Returns false when the bucket is empty. */
  take(key: string): boolean {
    const t = this.now();
    const b = this.buckets.get(key) ?? { tokens: this.capacity, updated: t };
    const refill = ((t - b.updated) / this.windowMs) * this.capacity;
    b.tokens = Math.min(this.capacity, b.tokens + refill);
    b.updated = t;
    if (b.tokens < 1) {
      this.buckets.set(key, b);
      return false;
    }
    b.tokens -= 1;
    this.buckets.set(key, b);
    return true;
  }

  /** Seconds until key has a token again (0 if available now). */
  retryAfterSeconds(key: string): number {
    const b = this.buckets.get(key);
    if (!b || b.tokens >= 1) return 0;
    return Math.ceil(((1 - b.tokens) * this.windowMs) / this.capacity / 1000);
  }

  reset(): void {
    this.buckets.clear();
  }
}
