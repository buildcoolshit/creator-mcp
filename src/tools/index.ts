import { getPostAnalyticsTool } from "./get-post-analytics.js";
import { bestTimeToPostTool } from "./best-time-to-post.js";
import { summarizeCommentsTool } from "./summarize-comments.js";
import { trackDeadlinesTool } from "./track-deadlines.js";
import { draftCaptionTool } from "./draft-caption.js";

export { getPostAnalyticsTool, bestTimeToPostTool, summarizeCommentsTool, trackDeadlinesTool, draftCaptionTool };

/** All Creator MCP tools, in the order they are listed to clients. All are read-only. */
export const tools = [
  getPostAnalyticsTool,
  bestTimeToPostTool,
  summarizeCommentsTool,
  trackDeadlinesTool,
  draftCaptionTool,
];
