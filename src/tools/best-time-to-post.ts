import { z } from "zod";
import type { BestTimeData } from "../types.js";
import { ok, toFailure } from "../lib/result.js";
import type { ToolDefinition } from "./registry-types.js";
import { isValidTimeZone, rankPostingSlots } from "./best-time-logic.js";

/** How many past posts to learn from. */
export const BEST_TIME_HISTORY_LIMIT = 50;

export const bestTimeToPostInput = z.object({
  platform: z
    .enum(["instagram", "youtube"])
    .describe('Platform whose past posts are analysed: "instagram" or "youtube".'),
  timezone: z
    .string()
    .refine(isValidTimeZone, {
      message:
        'timezone must be a valid IANA time zone name, e.g. "Asia/Kolkata", "America/New_York" or "Europe/London".',
    })
    .default("Asia/Kolkata")
    .describe('IANA time zone for the returned slots, e.g. "Asia/Kolkata" (default), "America/New_York".'),
  days_ahead: z
    .number()
    .int()
    .min(1)
    .max(30)
    .default(7)
    .describe("Look this many days ahead (1-30) for the next occurrence of the best slot. Default 7."),
});

export const bestTimeToPostTool: ToolDefinition<typeof bestTimeToPostInput> = {
  name: "best_time_to_post",
  title: "Best time to post",
  description:
    "Rank the best weekday + hour slots to post, learned from how your past posts performed in a given time zone, with a 0-100 score, sample size, reasoning and an honest confidence level. Use it when the creator asks when to post next. With few posts it returns clearly marked defaults; results are labelled mock:true when served from sample data.",
  inputSchema: bestTimeToPostInput,
  readOnly: true,
  async handler(input, ctx) {
    const connector = ctx.connectors[input.platform];
    try {
      const posts = await connector.listPosts({ limit: BEST_TIME_HISTORY_LIMIT });
      const now = ctx.now?.() ?? new Date();
      const ranked = rankPostingSlots(posts, input.timezone, { now, daysAhead: input.days_ahead });
      const data: BestTimeData = { platform: input.platform, ...ranked };
      return ok(input.platform, data, connector.isMock);
    } catch (err) {
      return toFailure(connector?.isMock ? "mock" : input.platform, err);
    }
  },
};
