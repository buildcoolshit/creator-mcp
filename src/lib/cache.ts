/**
 * Tiny in-memory TTL cache for read-only connector calls.
 * Only successful results are cached; a rejected promise is never stored,
 * so a transient upstream error does not stick for the TTL.
 */
interface Entry {
  value: unknown;
  expiresAt: number;
}

export class TtlCache {
  private readonly store = new Map<string, Entry>();
  private readonly inflight = new Map<string, Promise<unknown>>();

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  get<T>(key: string): T | undefined {
    const e = this.store.get(key);
    if (!e) return undefined;
    if (e.expiresAt <= this.now()) {
      this.store.delete(key);
      return undefined;
    }
    return e.value as T;
  }

  set(key: string, value: unknown): void {
    if (this.ttlMs <= 0) return;
    this.store.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }

  /** Return the cached value for key, or run fn once (concurrent callers share the call) and cache it on success. */
  async wrap<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const hit = this.get<T>(key);
    if (hit !== undefined) return hit;
    const pending = this.inflight.get(key);
    if (pending) return pending as Promise<T>;
    const p = (async () => {
      try {
        const v = await fn();
        this.set(key, v);
        return v;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, p);
    return p;
  }

  clear(): void {
    this.store.clear();
    this.inflight.clear();
  }

  get size(): number {
    return this.store.size;
  }
}
