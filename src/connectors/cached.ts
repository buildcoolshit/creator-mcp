/**
 * Read-through TTL cache for real connectors, so repeated tool calls within a minute don't
 * spend API quota. Only successful results are cached; errors always propagate and are retried
 * on the next call. Concurrent identical calls share one in-flight request.
 */
import type { Comment, DeadlineItem, Post } from "../types.js";
import type { DeadlineConnector, SocialConnector } from "./types.js";

class MiniTtlCache {
  private readonly store = new Map<string, { value: unknown; expiresAt: number }>();
  private readonly inflight = new Map<string, Promise<unknown>>();

  constructor(private readonly ttlMs: number) {}

  async wrap<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const hit = this.store.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.value as T;
    if (hit) this.store.delete(key);
    const pending = this.inflight.get(key);
    if (pending) return pending as Promise<T>;

    const p = fn().then(
      (value) => {
        if (this.ttlMs > 0) this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs });
        this.inflight.delete(key);
        return value;
      },
      (err) => {
        this.inflight.delete(key);
        throw err;
      },
    );
    this.inflight.set(key, p);
    return p;
  }
}

/** Stable key: method + JSON args (Dates serialise to ISO). */
const key = (method: string, ...args: unknown[]) => `${method}:${JSON.stringify(args)}`;

export function cachedSocial(inner: SocialConnector, ttlMs: number): SocialConnector {
  const cache = new MiniTtlCache(ttlMs);
  return {
    name: inner.name,
    isMock: inner.isMock,
    listPosts: (opts): Promise<Post[]> => cache.wrap(key("listPosts", opts), () => inner.listPosts(opts)),
    listComments: (postId, opts): Promise<Comment[]> =>
      cache.wrap(key("listComments", postId, opts), () => inner.listComments(postId, opts)),
  };
}

export function cachedDeadlines(inner: DeadlineConnector, ttlMs: number): DeadlineConnector {
  const cache = new MiniTtlCache(ttlMs);
  return {
    name: inner.name,
    isMock: inner.isMock,
    listDeadlines: (opts): Promise<DeadlineItem[]> =>
      // `now` is rounded to the minute in the key so callers that pass a fresh Date still hit the cache.
      cache.wrap(key("listDeadlines", opts.withinDays, opts.now ? Math.floor(opts.now.getTime() / 60_000) : null), () =>
        inner.listDeadlines(opts),
      ),
  };
}
