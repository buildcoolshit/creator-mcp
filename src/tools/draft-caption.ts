import { z } from "zod";
import { ok, toFailure } from "../lib/result.js";
import type { ToolDefinition } from "./registry-types.js";
import { draftCaptions } from "./caption-logic.js";
import { CaptionLlmError, defaultCaptionLlm, toCaptionDraft } from "./caption-llm.js";
import { logger } from "../lib/logger.js";

export const draftCaptionInput = z.object({
  topic: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .describe(
      'What the post is about, in a few words, e.g. "editing reels on a phone" or "my hackathon project demo" (2-120 chars).',
    ),
  platform: z
    .enum(["instagram", "youtube"])
    .describe(
      'Target platform: "instagram" (full hashtag set in caption) or "youtube" (max 3 hashtags in the description text).',
    ),
  tone: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .default("hinglish-creator")
    .describe(
      'Voice of the caption. "hinglish-creator" (default) writes natural Hinglish; anything else (e.g. "casual", "professional") writes English. "professional" also drops emojis.',
    ),
  cta: z
    .enum(["comment", "share", "follow", "save"])
    .default("comment")
    .describe('Call to action that shapes the closing question: "comment" (default), "share", "follow" or "save".'),
  keywords: z
    .array(z.string().trim().min(1).max(40))
    .max(8)
    .optional()
    .describe(
      'Optional keywords (max 8) to mention in the body and turn into hashtags, e.g. ["capcut", "transitions"].',
    ),
});

export const draftCaptionTool: ToolDefinition<typeof draftCaptionInput> = {
  name: "draft_caption",
  title: "Draft caption",
  description:
    "Draft exactly 3 caption variants (curiosity, bold-claim, story) for a post topic, each with a hook, body, comment question, 5-8 hashtags, a seed comment and a ready-to-paste full caption. Use it when the creator wants caption ideas; by default output is deterministic template text (no account data needed); with CREATOR_MCP_CAPTION_ENGINE=llm it is written by Claude and falls back to templates on any error. The creator should review captions before posting.",
  inputSchema: draftCaptionInput,
  readOnly: true,
  async handler(input, ctx) {
    const mock = ctx.connectors?.mock ?? false;
    const label = input.platform;
    try {
      const req = {
        topic: input.topic.replace(/\s+/g, " ").trim(),
        platform: input.platform,
        tone: input.tone,
        cta: input.cta,
        keywords: (input.keywords ?? [])
          .map((k) => k.trim())
          .filter(Boolean)
          .slice(0, 8),
      };
      if (ctx.config?.captionEngine === "llm") {
        const llm = ctx.captionLlm ?? defaultCaptionLlm(ctx.config);
        try {
          const data = toCaptionDraft(req, await llm.draft(req));
          const result = ok(label, data, mock);
          const llmNote = `Captions written by Claude (${llm.model}). Review before posting.`;
          result.note = result.note ? `${result.note} ${llmNote}` : llmNote;
          return result;
        } catch (err) {
          const e = err instanceof CaptionLlmError ? err : new CaptionLlmError("The LLM caption engine failed.", "");
          logger.warn("caption_llm_fallback", { reason: e.message });
          const result = ok(label, draftCaptions(req), mock);
          const llmNote = `LLM caption engine unavailable (${e.message}${e.hint ? ` ${e.hint}` : ""}), so these are template drafts (engine: template).`;
          result.note = result.note ? `${result.note} ${llmNote}` : llmNote;
          return result;
        }
      }
      return ok(label, draftCaptions(req), mock);
    } catch (err) {
      return toFailure(mock ? "mock" : label, err);
    }
  },
};
