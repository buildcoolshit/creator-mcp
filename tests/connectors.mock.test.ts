import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createConnectors } from "../src/connectors/index.js";
import { loadConfig } from "../src/lib/config.js";
import type { DeadlineItem } from "../src/types.js";

function mockRegistry() {
  return createConnectors(loadConfig({ CREATOR_MCP_MOCK: "1" }));
}

describe("mock connectors", () => {
  let fetchSpy: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchSpy = vi.fn(() => {
      throw new Error("network disabled in tests");
    });
    vi.stubGlobal("fetch", fetchSpy);
  });
  afterEach(() => {
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("mock is the default when CREATOR_MCP_MOCK is unset", () => {
    expect(loadConfig({}).mock).toBe(true);
    expect(loadConfig({ CREATOR_MCP_MOCK: "0" }).mock).toBe(false);
  });

  it("registry and every connector are labelled mock", () => {
    const r = mockRegistry();
    expect(r.mock).toBe(true);
    for (const c of [r.instagram, r.youtube, r.github, r.calendar]) expect(c.isMock).toBe(true);
    expect(r.instagram.name).toBe("instagram");
    expect(r.youtube.name).toBe("youtube");
    expect(r.github.name).toBe("github");
    expect(r.calendar.name).toBe("calendar");
  });

  for (const platform of ["instagram", "youtube"] as const) {
    describe(platform, () => {
      it("posts are labelled (mock_ ids, example.com urls), honour limit, newest first", async () => {
        const c = mockRegistry()[platform];
        for (const limit of [1, 3, 10]) {
          const posts = await c.listPosts({ limit });
          expect(posts.length).toBe(limit);
          for (const p of posts) {
            expect(p.id.startsWith("mock_")).toBe(true);
            expect(new URL(p.url).hostname).toMatch(/(^|\.)example\.com$/);
            expect(p.platform).toBe(platform);
            expect(p.views).toBeGreaterThanOrEqual(0);
            expect(Number.isNaN(Date.parse(p.published_at))).toBe(false);
          }
          const t = posts.map((p) => Date.parse(p.published_at));
          expect(t).toEqual([...t].sort((a, b) => b - a));
        }
      });

      it("youtube shares are null (not exposed by the Data API); instagram shares are numbers", async () => {
        const posts = await mockRegistry()[platform].listPosts({ limit: 5 });
        for (const p of posts) {
          if (platform === "youtube") expect(p.shares).toBeNull();
          else expect(typeof p.shares).toBe("number");
        }
      });

      it("comments are labelled, honour limit, newest first, carry only a public handle", async () => {
        const c = mockRegistry()[platform];
        const [latest] = await c.listPosts({ limit: 1 });
        const comments = await c.listComments(latest.id, { limit: 5 });
        expect(comments.length).toBeGreaterThan(0);
        expect(comments.length).toBeLessThanOrEqual(5);
        for (const cm of comments) {
          expect(cm.id.startsWith("mock_")).toBe(true);
          expect(cm.post_id).toBe(latest.id);
          expect(cm.author_handle.length).toBeGreaterThan(0);
          expect(Object.keys(cm).sort()).toEqual(
            ["author_handle", "id", "like_count", "post_id", "published_at", "text"].sort(),
          );
        }
        const t = comments.map((x) => Date.parse(x.published_at));
        expect(t).toEqual([...t].sort((a, b) => b - a));
      });

      it("is deterministic across registries", async () => {
        const a = await mockRegistry()[platform].listPosts({ limit: 8 });
        const b = await mockRegistry()[platform].listPosts({ limit: 8 });
        expect(b.map((p) => [p.id, p.views, p.likes])).toEqual(a.map((p) => [p.id, p.views, p.likes]));
      });
    });
  }

  it("deadlines include a hackathon, a GitHub milestone/issue and a posting slot", async () => {
    const r = mockRegistry();
    const now = new Date();
    const gh = await r.github.listDeadlines({ withinDays: 30, now });
    const cal = await r.calendar.listDeadlines({ withinDays: 30, now });
    expect(gh.length).toBeGreaterThan(0);
    expect(cal.length).toBeGreaterThan(0);
    for (const d of gh) expect(d.source).toBe("github");
    for (const d of cal) expect(d.source).toBe("calendar");

    const all: DeadlineItem[] = [...gh, ...cal];
    expect(all.some((d) => /hackathon/i.test(d.title))).toBe(true);
    expect(gh.some((d) => /milestone|release|v\d|issue|pr\b|submission|demo/i.test(d.title))).toBe(true);
    expect(cal.some((d) => /post|reel|upload|publish|video/i.test(d.title))).toBe(true);

    for (const d of all) {
      expect(d.id.startsWith("mock_")).toBe(true);
      expect(new URL(d.url).hostname).toMatch(/(^|\.)example\.com$/);
      const due = Date.parse(d.due_at);
      expect(Number.isNaN(due)).toBe(false);
      // contract: from (now - 7d) to (now + withinDays)
      expect(due).toBeGreaterThanOrEqual(now.getTime() - 7 * 86_400_000 - 1000);
      expect(due).toBeLessThanOrEqual(now.getTime() + 30 * 86_400_000 + 1000);
    }
  });
});
