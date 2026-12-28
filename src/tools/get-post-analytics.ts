import { z } from "zod";
import type { Platform, Post, PostAnalyticsData, PostAnalyticsRow } from "../types.js";
import { ok, toFailure } from "../lib/result.js";
import type { ToolDefinition } from "./registry-types.js";
import { engagementRate } from "./best-time-logic.js";
import { truncate } from "./comment-logic.js";

export const getPostAnalyticsInput = z.object({
  platform: z
    .enum(["instagram", "youtube"])
    .describe('Which platform to analyse: "instagram" (Reels/posts) or "youtube" (videos/Shorts).'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(20)
    .default(5)
    .describe("How many of the most recent posts to analyse (1-20). Default 5."),
  since_days: z
    .number()
    .int()
    .min(1)
    .max(365)
    .optional()
    .describe("Only include posts published in the last N days (1-365). Omit for no date filter."),
});

function fmtX(x: number): string {
  return `${x.toFixed(1)}x`;
}
function pct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}
function quote(t: string): string {
  return `"${truncate(t, 40)}"`;
}

/** Rank best/worst: engagement_rate, then views as tiebreak. */
function compareRows(a: PostAnalyticsRow, b: PostAnalyticsRow): number {
  return b.engagement_rate - a.engagement_rate || b.views - a.views || a.id.localeCompare(b.id);
}

/**
 * One-line observation: the most striking TRUE fact in the data. Each candidate has a magnitude
 * (a multiple >= 1); the largest wins. Nothing here is canned: every number is computed.
 */
export function computeObservation(rows: PostAnalyticsRow[]): string {
  if (rows.length === 0) return "No posts found in this window, so there is nothing to compare yet.";
  if (rows.length === 1) {
    const r = rows[0]!;
    return `Only 1 post in range: ${r.views.toLocaleString("en-US")} views at ${pct(r.engagement_rate)} engagement. Analyse more posts to compare.`;
  }
  const sorted = [...rows].sort(compareRows);
  const best = sorted[0]!;
  const worst = sorted[sorted.length - 1]!;
  const avgViews = rows.reduce((s, r) => s + r.views, 0) / rows.length;
  const candidates: { magnitude: number; text: string }[] = [];

  // 1. Top post by views vs average views.
  const topViews = [...rows].sort((a, b) => b.views - a.views || a.id.localeCompare(b.id))[0]!;
  if (avgViews > 0) {
    const m = topViews.views / avgViews;
    candidates.push({
      magnitude: m,
      text: `Your top post by views (${quote(topViews.title)}) got ${fmtX(m)} your average views.`,
    });
  }

  // 2. Shares vs likes on the best post, compared with the other posts.
  if (best.shares !== null && best.shares > 0 && best.likes > 0) {
    const ratio = best.shares / best.likes;
    const others = rows.filter((r) => r.id !== best.id && r.shares !== null && r.likes > 0);
    const otherRatio =
      others.length > 0 ? others.reduce((s, r) => s + (r.shares ?? 0) / r.likes, 0) / others.length : 0;
    const share = ratio >= 1 ? `Shares are ${fmtX(ratio)} likes` : `Shares equal ${pct(ratio)} of likes`;
    if (otherRatio > 0) {
      candidates.push({
        magnitude: ratio / otherRatio,
        text: `${share} on your best post (${quote(best.title)}), vs ${otherRatio.toFixed(2)}x on your other posts: people are sending it around.`,
      });
    } else if (others.length > 0) {
      candidates.push({
        magnitude: 2 + ratio,
        text: `${share} on your best post (${quote(best.title)}), while your other posts got almost no shares.`,
      });
    }
  }

  // 3. Comment-rate gap best vs worst.
  const cr = (r: PostAnalyticsRow) => r.comments / Math.max(r.views, 1);
  if (cr(worst) > 0 && cr(best) > cr(worst)) {
    const m = cr(best) / cr(worst);
    candidates.push({
      magnitude: m,
      text: `Your best post drew ${fmtX(m)} the comment rate of your weakest (${pct(cr(best))} vs ${pct(cr(worst))} of viewers commented).`,
    });
  }

  // 4. Engagement-rate gap best vs worst.
  if (worst.engagement_rate > 0 && best.engagement_rate > worst.engagement_rate) {
    const m = best.engagement_rate / worst.engagement_rate;
    candidates.push({
      magnitude: m,
      text: `Engagement ranges ${fmtX(m)} from best to worst: ${quote(best.title)} at ${pct(best.engagement_rate)} vs ${quote(worst.title)} at ${pct(worst.engagement_rate)}.`,
    });
  }

  const top = candidates.filter((c) => c.magnitude >= 1.2).sort((a, b) => b.magnitude - a.magnitude)[0];
  if (top) return top.text;
  return `Performance is fairly even across these ${rows.length} posts: engagement between ${pct(worst.engagement_rate)} and ${pct(best.engagement_rate)}.`;
}

/** Pure: shape raw posts into the get_post_analytics data object. */
export function buildPostAnalytics(platform: Platform, posts: Post[]): PostAnalyticsData {
  const rows: PostAnalyticsRow[] = posts.map((p) => ({
    id: p.id,
    title: truncate(p.title, 80),
    published_at: p.published_at,
    views: p.views,
    likes: p.likes,
    comments: p.comments,
    shares: p.shares,
    engagement_rate: engagementRate(p),
    url: p.url,
  }));
  const total = rows.reduce((s, r) => s + r.views, 0);
  const sorted = [...rows].sort(compareRows);
  const brief = (r: PostAnalyticsRow | undefined) =>
    r ? { id: r.id, title: r.title, views: r.views, engagement_rate: r.engagement_rate } : null;
  return {
    platform,
    posts: rows,
    summary: {
      post_count: rows.length,
      total_views: total,
      average_views: rows.length ? Math.round(total / rows.length) : 0,
      best_post: brief(sorted[0]),
      worst_post: brief(sorted.length > 1 ? sorted[sorted.length - 1] : undefined),
      observation: computeObservation(rows),
    },
  };
}

export const getPostAnalyticsTool: ToolDefinition<typeof getPostAnalyticsInput> = {
  name: "get_post_analytics",
  title: "Get post analytics",
  description:
    "Fetch recent Instagram or YouTube posts with views, likes, comments, shares and engagement rate, plus the best and worst post and one computed observation. Use it to answer questions like 'why did my last reel flop?' or 'what's working lately?'. Results are labelled mock:true when served from sample data.",
  inputSchema: getPostAnalyticsInput,
  readOnly: true,
  async handler(input, ctx) {
    const connector = ctx.connectors[input.platform];
    try {
      const posts = await connector.listPosts({ limit: input.limit, sinceDays: input.since_days });
      return ok(input.platform, buildPostAnalytics(input.platform, posts.slice(0, input.limit)), connector.isMock);
    } catch (err) {
      return toFailure(connector?.isMock ? "mock" : input.platform, err);
    }
  },
};
