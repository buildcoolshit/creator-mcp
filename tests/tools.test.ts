import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createConnectors } from "../src/connectors/index.js";
import { loadConfig } from "../src/lib/config.js";
import {
  bestTimeToPostTool,
  draftCaptionTool,
  getPostAnalyticsTool,
  summarizeCommentsTool,
  tools,
  trackDeadlinesTool,
} from "../src/tools/index.js";
import type { ToolContext, ToolDefinition } from "../src/tools/registry-types.js";
import type {
  BestTimeData,
  CaptionDraftData,
  CommentSummaryData,
  DeadlinesData,
  PostAnalyticsData,
  ToolResult,
  ToolSuccess,
} from "../src/types.js";

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const URGENCIES = ["overdue", "today", "this_week", "later"];

function mockCtx(): ToolContext {
  const config = loadConfig({ CREATOR_MCP_MOCK: "1" });
  return { config, connectors: createConnectors(config) };
}

async function run<T>(tool: ToolDefinition, raw: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult<T>> {
  const input = tool.inputSchema.parse(raw);
  return (await tool.handler(input, ctx)) as ToolResult<T>;
}

function expectMockSuccess<T>(r: ToolResult<T>): asserts r is ToolSuccess<T> {
  if (!r.ok) throw new Error(`expected ok:true, got error: ${r.error} / ${r.hint}`);
  expect(r.ok).toBe(true);
  expect(r.source).toBe("mock");
  expect(r.mock).toBe(true);
  expect(typeof r.note).toBe("string");
  expect(r.note).toMatch(/mock/i);
  expect(r.generated_at).toMatch(ISO_RE);
  expect(Number.isNaN(Date.parse(r.generated_at))).toBe(false);
}

describe("tool registry", () => {
  it("exports exactly the 5 spec tools, all read-only", () => {
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["best_time_to_post", "draft_caption", "get_post_analytics", "summarize_comments", "track_deadlines"].sort(),
    );
    for (const t of tools) {
      expect(t.readOnly).toBe(true);
      expect(t.description.length).toBeGreaterThan(20);
      expect(t.title.length).toBeGreaterThan(0);
    }
  });
});

describe("tools in mock mode", () => {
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

  it("get_post_analytics: rows + best/worst + observation", async () => {
    for (const platform of ["instagram", "youtube"] as const) {
      const r = await run<PostAnalyticsData>(getPostAnalyticsTool, { platform }, mockCtx());
      expectMockSuccess(r);
      const d = r.data;
      expect(d.platform).toBe(platform);
      expect(d.posts.length).toBeGreaterThan(0);
      expect(d.posts.length).toBeLessThanOrEqual(5); // default limit
      for (const p of d.posts) {
        expect(p.title.length).toBeLessThanOrEqual(80);
        expect(p.engagement_rate).toBeGreaterThanOrEqual(0);
        expect(p.engagement_rate).toBeLessThanOrEqual(1);
        expect(p.url).toMatch(/example\.com/);
      }
      expect(d.summary.post_count).toBe(d.posts.length);
      expect(d.summary.total_views).toBe(d.posts.reduce((s, p) => s + p.views, 0));
      expect(d.summary.best_post).not.toBeNull();
      expect(d.summary.worst_post).not.toBeNull();
      expect(d.summary.observation.trim().length).toBeGreaterThan(0);
    }
  });

  it("get_post_analytics honours limit", async () => {
    const r = await run<PostAnalyticsData>(getPostAnalyticsTool, { platform: "instagram", limit: 10 }, mockCtx());
    expectMockSuccess(r);
    expect(r.data.posts.length).toBeLessThanOrEqual(10);
    expect(r.data.posts.length).toBeGreaterThan(5);
  });

  it("best_time_to_post: 3 ranked slots in requested timezone", async () => {
    const r = await run<BestTimeData>(bestTimeToPostTool, { platform: "instagram" }, mockCtx());
    expectMockSuccess(r);
    expect(r.data.platform).toBe("instagram");
    expect(r.data.timezone).toBe("Asia/Kolkata");
    expect(r.data.ranked_slots).toHaveLength(3);
    expect(["low", "medium", "high"]).toContain(r.data.confidence);
    expect(r.data.ranked_slots[0]).toEqual(r.data.best_slot);
  });

  it("summarize_comments: sentiment counts sum to analyzed, <=3 representative comments", async () => {
    const r = await run<CommentSummaryData>(summarizeCommentsTool, { platform: "instagram" }, mockCtx());
    expectMockSuccess(r);
    const d = r.data;
    expect(d.platform).toBe("instagram");
    expect(d.post_id.length).toBeGreaterThan(0);
    expect(d.analyzed).toBeGreaterThan(0);
    expect(d.sentiment.positive + d.sentiment.neutral + d.sentiment.negative).toBe(d.analyzed);
    expect(d.method).toMatch(/heuristic|keyword/i);
    expect(d.themes.length).toBeGreaterThan(0);
    expect(d.representative_comments.length).toBeLessThanOrEqual(3);
    for (const c of d.representative_comments) {
      expect(c.text.length).toBeLessThanOrEqual(140);
      expect(["positive", "neutral", "negative"]).toContain(c.sentiment);
    }
    expect(d.reply_angles.length).toBeGreaterThan(0);
  });

  it("track_deadlines: sorted ascending, includes a hackathon, valid urgency", async () => {
    const r = await run<DeadlinesData>(trackDeadlinesTool, { within_days: 30 }, mockCtx());
    expectMockSuccess(r);
    const d = r.data;
    expect(d.within_days).toBe(30);
    expect(d.count).toBe(d.deadlines.length);
    expect(d.deadlines.length).toBeGreaterThan(0);
    const times = d.deadlines.map((x) => Date.parse(x.due_at));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(d.deadlines.some((x) => /hackathon/i.test(x.title))).toBe(true);
    for (const x of d.deadlines) {
      expect(URGENCIES).toContain(x.urgency);
      expect(["calendar", "github"]).toContain(x.source);
      expect(Number.isInteger(x.days_left)).toBe(true);
    }
  });

  it("track_deadlines: source filter", async () => {
    const gh = await run<DeadlinesData>(trackDeadlinesTool, { source: "github", within_days: 30 }, mockCtx());
    expectMockSuccess(gh);
    for (const x of gh.data.deadlines) expect(x.source).toBe("github");
    const cal = await run<DeadlinesData>(trackDeadlinesTool, { source: "calendar", within_days: 30 }, mockCtx());
    expectMockSuccess(cal);
    for (const x of cal.data.deadlines) expect(x.source).toBe("calendar");
  });

  it("draft_caption: exactly 3 variants, 5-8 hashtags, hook is not the topic", async () => {
    const topic = "5 AI tools that save creators 10 hours a week";
    const r = await run<CaptionDraftData>(draftCaptionTool, { topic, platform: "instagram", cta: "save" }, mockCtx());
    if (!r.ok) throw new Error(r.error);
    expect(r.ok).toBe(true);
    expect(r.generated_at).toMatch(ISO_RE);
    const d = r.data;
    expect(d.topic).toBe(topic);
    expect(d.cta).toBe("save");
    expect(d.tone).toBe("hinglish-creator");
    expect(d.engine).toBe("template");
    expect(d.variants).toHaveLength(3);
    expect(new Set(d.variants.map((v) => v.style)).size).toBe(3);
    for (const v of d.variants) {
      expect(v.hashtags.length).toBeGreaterThanOrEqual(5);
      expect(v.hashtags.length).toBeLessThanOrEqual(8);
      for (const h of v.hashtags) expect(h.startsWith("#")).toBe(true);
      expect(v.hook.trim().length).toBeGreaterThan(0);
      expect(v.hook.toLowerCase().startsWith(topic.toLowerCase())).toBe(false);
      expect(v.comment_question.trim().length).toBeGreaterThan(0);
      expect(v.seed_comment.trim().length).toBeGreaterThan(0);
      expect(v.full_caption).toContain(v.hook);
      for (const h of v.hashtags) expect(v.full_caption).toContain(h);
    }
  });

  it("draft_caption is deterministic for the same topic", async () => {
    const input = { topic: "morning routine for coders", platform: "youtube" };
    const a = await run<CaptionDraftData>(draftCaptionTool, input, mockCtx());
    const b = await run<CaptionDraftData>(draftCaptionTool, input, mockCtx());
    if (!a.ok || !b.ok) throw new Error("draft_caption failed");
    expect(b.data).toEqual(a.data);
  });
});

describe("input validation (zod schemas)", () => {
  function issuesOf(tool: ToolDefinition, raw: unknown) {
    const res = tool.inputSchema.safeParse(raw);
    expect(res.success).toBe(false);
    if (res.success) return [];
    expect(res.error.issues.length).toBeGreaterThan(0);
    for (const i of res.error.issues) expect(typeof i.message).toBe("string");
    return res.error.issues;
  }

  it("rejects limit 0 and 21", () => {
    for (const limit of [0, 21]) {
      const issues = issuesOf(getPostAnalyticsTool, { platform: "instagram", limit });
      expect(issues.some((i) => i.path.includes("limit"))).toBe(true);
    }
  });

  it("rejects unknown platform", () => {
    const issues = issuesOf(getPostAnalyticsTool, { platform: "tiktok" });
    expect(issues.some((i) => i.path.includes("platform"))).toBe(true);
  });

  it("rejects an invalid IANA timezone with a readable message", () => {
    const issues = issuesOf(bestTimeToPostTool, { platform: "instagram", timezone: "Mars/Olympus" });
    const tz = issues.find((i) => i.path.includes("timezone"));
    expect(tz).toBeDefined();
    expect(tz!.message.length).toBeGreaterThan(5);
  });

  it("rejects out-of-range within_days and too-short topic", () => {
    issuesOf(trackDeadlinesTool, { within_days: 0 });
    issuesOf(trackDeadlinesTool, { within_days: 91 });
    issuesOf(draftCaptionTool, { topic: "x", platform: "instagram" });
    issuesOf(draftCaptionTool, { topic: "ok topic", platform: "instagram", keywords: Array(9).fill("k") });
  });

  it("applies documented defaults", () => {
    expect(getPostAnalyticsTool.inputSchema.parse({ platform: "instagram" })).toMatchObject({ limit: 5 });
    expect(bestTimeToPostTool.inputSchema.parse({ platform: "instagram" })).toMatchObject({ timezone: "Asia/Kolkata" });
    expect(summarizeCommentsTool.inputSchema.parse({ platform: "instagram" })).toMatchObject({
      latest: true,
      limit: 50,
    });
    expect(trackDeadlinesTool.inputSchema.parse({})).toMatchObject({ within_days: 14, source: "all" });
    expect(draftCaptionTool.inputSchema.parse({ topic: "hello world", platform: "instagram" })).toMatchObject({
      tone: "hinglish-creator",
      cta: "comment",
    });
  });
});

describe("real mode without credentials: honest failure, no fake data, no network", () => {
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

  function realCtx(): ToolContext {
    const config = loadConfig({ CREATOR_MCP_MOCK: "0" });
    expect(config.mock).toBe(false);
    return { config, connectors: createConnectors(config) };
  }

  const cases: [string, ToolDefinition, Record<string, unknown>, RegExp][] = [
    ["get_post_analytics/instagram", getPostAnalyticsTool, { platform: "instagram" }, /INSTAGRAM_ACCESS_TOKEN/],
    ["get_post_analytics/youtube", getPostAnalyticsTool, { platform: "youtube" }, /YOUTUBE_API_KEY/],
    ["best_time_to_post/instagram", bestTimeToPostTool, { platform: "instagram" }, /INSTAGRAM_ACCESS_TOKEN/],
    ["best_time_to_post/youtube", bestTimeToPostTool, { platform: "youtube" }, /YOUTUBE_API_KEY/],
    ["summarize_comments/instagram", summarizeCommentsTool, { platform: "instagram" }, /INSTAGRAM_ACCESS_TOKEN/],
    ["summarize_comments/youtube", summarizeCommentsTool, { platform: "youtube" }, /YOUTUBE_API_KEY/],
    ["track_deadlines/github", trackDeadlinesTool, { source: "github" }, /GITHUB_/],
    ["track_deadlines/calendar", trackDeadlinesTool, { source: "calendar" }, /GOOGLE_/],
    ["track_deadlines/all", trackDeadlinesTool, { source: "all" }, /GITHUB_|GOOGLE_/],
  ];

  it.each(cases)("%s -> ok:false naming the env var, with hint and no data", async (_n, tool, raw, envRe) => {
    const r = await run<unknown>(tool, raw, realCtx());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(envRe);
    expect(r.hint.trim().length).toBeGreaterThan(0);
    expect(r).not.toHaveProperty("data");
    expect(r).not.toHaveProperty("mock");
    expect(r.source).not.toBe("mock");
    expect(r.generated_at).toMatch(ISO_RE);
  });

  it("draft_caption needs no credentials and still works with mock off", async () => {
    const r = await run<CaptionDraftData>(
      draftCaptionTool,
      { topic: "editing workflow", platform: "instagram" },
      realCtx(),
    );
    expect(r.ok).toBe(true);
  });
});
