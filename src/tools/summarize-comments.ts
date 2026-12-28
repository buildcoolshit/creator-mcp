import { z } from "zod";
import { fail, ok, toFailure } from "../lib/result.js";
import type { ToolDefinition } from "./registry-types.js";
import { summarizeComments } from "./comment-logic.js";

export const summarizeCommentsInput = z.object({
  platform: z.enum(["instagram", "youtube"]).describe('Platform of the post: "instagram" or "youtube".'),
  post_id: z
    .string()
    .min(1)
    .optional()
    .describe("ID of the post/video to analyse (as returned by get_post_analytics). Omit to use the latest post."),
  latest: z
    .boolean()
    .default(true)
    .describe("When post_id is omitted, analyse the newest post. Default true. Ignored when post_id is given."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(200)
    .default(50)
    .describe("Maximum number of most recent comments to analyse (1-200). Default 50."),
});

export const summarizeCommentsTool: ToolDefinition<typeof summarizeCommentsInput> = {
  name: "summarize_comments",
  title: "Summarize comments",
  description:
    "Summarise what the audience is saying on a post: sentiment split (deterministic keyword heuristic, English + Hinglish), recurring themes with counts, up to 3 representative comments and suggested reply angles. Use it to understand reactions to the latest or a specific post; it never profiles individual commenters. Results are labelled mock:true when served from sample data.",
  inputSchema: summarizeCommentsInput,
  readOnly: true,
  async handler(input, ctx) {
    const connector = ctx.connectors[input.platform];
    const label = connector?.isMock ? "mock" : input.platform;
    try {
      let postId = input.post_id;
      let totalComments: number | undefined;
      if (!postId) {
        if (input.latest === false) {
          return fail(
            label,
            "No post selected: post_id is missing and latest is false.",
            "Pass a post_id (from get_post_analytics) or set latest: true to use your newest post.",
          );
        }
        const [latest] = await connector.listPosts({ limit: 1 });
        if (!latest) {
          return fail(
            label,
            `No ${input.platform} posts found for this account.`,
            "Publish a post first, or pass a post_id explicitly.",
          );
        }
        postId = latest.id;
        totalComments = latest.comments;
      }
      const comments = await connector.listComments(postId, { limit: input.limit });
      const data = summarizeComments({
        platform: input.platform,
        postId,
        comments: comments.slice(0, input.limit),
        totalComments,
      });
      return ok(input.platform, data, connector.isMock);
    } catch (err) {
      return toFailure(label, err);
    }
  },
};
