import Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createConnectors } from "../src/connectors/index.js";
import { loadConfig } from "../src/lib/config.js";
import {
  createClaudeCaptionLlm,
  type CaptionLlm,
  type ClaudeLikeClient,
  type LlmCaptionOutput,
} from "../src/tools/caption-llm.js";
import { draftCaptionInput, draftCaptionTool } from "../src/tools/draft-caption.js";
import type { CaptionDraftData, ToolSuccess } from "../src/types.js";

const TOPIC = "5 AI tools that save creators 10 hours a week";

function goodOutput(): LlmCaptionOutput {
  return {
    variants: [
      {
        style: "curiosity",
        hook: "Tumhara aadha editing time kahan ja raha hai? 👀",
        body: "Ye 5 tools wo kaam karte hain jo tum abhi haath se karte ho.",
        comment_question: "Kaunsa tool pehle try karoge?",
        hashtags: ["#AITools", "creatortips", "#follow4follow", "#aitools", "#reels"],
        seed_comment: "Tool list pinned comment mein hai 👇",
      },
      {
        style: "bold-claim",
        hook: "Smart creators kaam kam karte hain, results zyada.",
        body: "Ye list tumhe har hafte ke ghante wapas degi.",
        comment_question: "Save kar lo, baad mein kaam aayega?",
        hashtags: ["#ai", "#productivity", "#creators", "#reels", "#tools", "#instagram"],
        seed_comment: "Number 3 sabse underrated hai.",
      },
      {
        style: "story",
        hook: "Pichle mahine main raat 2 baje tak edit kar raha tha.",
        body: "Phir ye 5 tools mile, aur workflow badal gaya.",
        comment_question: "Tumhara sabse lamba editing session kitna tha?",
        hashtags: ["#creatorlife", "#ai", "#editing", "#reels", "#tools"],
        seed_comment: "Tumhara favourite tool kaunsa hai?",
      },
    ],
  };
}

function fakeLlm(impl: () => Promise<LlmCaptionOutput>): CaptionLlm & { calls: number } {
  const f = { model: "claude-test", calls: 0, draft: async () => (f.calls++, impl()) };
  return f;
}

async function run(llm: CaptionLlm | undefined, env: Record<string, string> = {}) {
  const config = loadConfig({ CREATOR_MCP_MOCK: "1", CREATOR_MCP_CAPTION_ENGINE: "llm", ...env });
  const input = draftCaptionInput.parse({ topic: TOPIC, platform: "instagram", cta: "save" });
  return draftCaptionTool.handler(input, { connectors: createConnectors(config), config, captionLlm: llm });
}

const fetchStub = vi.fn(async () => {
  throw new Error("network must not be used in tests");
});
beforeEach(() => {
  fetchStub.mockClear();
  vi.stubGlobal("fetch", fetchStub);
});
afterEach(() => vi.unstubAllGlobals());

describe("draft_caption with CREATOR_MCP_CAPTION_ENGINE=llm", () => {
  it("uses the LLM output when it meets the contract, normalising hashtags", async () => {
    const llm = fakeLlm(async () => goodOutput());
    const r = (await run(llm)) as ToolSuccess<CaptionDraftData>;
    expect(r.ok).toBe(true);
    expect(llm.calls).toBe(1);
    expect(r.data.engine).toBe("llm");
    expect(r.note).toMatch(/written by Claude \(claude-test\)/);
    expect(r.data.variants.map((v) => v.style)).toEqual(["curiosity", "bold-claim", "story"]);
    for (const v of r.data.variants) {
      expect(v.hashtags.length).toBeGreaterThanOrEqual(5);
      expect(v.hashtags.length).toBeLessThanOrEqual(8);
      for (const h of v.hashtags) expect(h).toMatch(/^#[\p{Ll}\p{N}]+$/u);
      expect(v.full_caption.startsWith(v.hook)).toBe(true);
    }
    const first = r.data.variants[0]!.hashtags;
    expect(first).not.toContain("#follow4follow"); // spam tag dropped
    expect(first.filter((h) => h === "#aitools")).toHaveLength(1); // deduped after lowercasing
  });

  it("falls back to templates when the LLM returns the wrong number of variants", async () => {
    const llm = fakeLlm(async () => ({ variants: goodOutput().variants.slice(0, 2) }));
    const r = (await run(llm)) as ToolSuccess<CaptionDraftData>;
    expect(r.ok).toBe(true);
    expect(r.data.engine).toBe("template");
    expect(r.data.variants).toHaveLength(3);
    expect(r.note).toMatch(/LLM caption engine unavailable \(Expected 3 variants/);
  });

  it("falls back when a hook opens with the topic name", async () => {
    const out = goodOutput();
    out.variants[1]!.hook = "5 AI tools that save creators time, ranked.";
    const r = (await run(fakeLlm(async () => out))) as ToolSuccess<CaptionDraftData>;
    expect(r.data.engine).toBe("template");
    expect(r.note).toMatch(/opens with the topic name/);
  });

  it("falls back with a sign-in hint when Claude rejects credentials, and never leaks the error body", async () => {
    const client: ClaudeLikeClient = {
      beta: {
        messages: {
          parse: (async () => {
            throw new Anthropic.AuthenticationError(401, { secret: "do-not-leak" }, "invalid x-api-key", new Headers());
          }) as unknown as ClaudeLikeClient["beta"]["messages"]["parse"],
        },
      },
    };
    const llm = createClaudeCaptionLlm({ llmModel: "claude-opus-5-6", llmEffort: "low" }, client);
    const r = (await run(llm)) as ToolSuccess<CaptionDraftData>;
    expect(r.ok).toBe(true);
    expect(r.data.engine).toBe("template");
    expect(r.note).toMatch(/ant auth login/);
    expect(r.note).toMatch(/ANTHROPIC_API_KEY/);
    expect(JSON.stringify(r)).not.toMatch(/do-not-leak|invalid x-api-key/);
  });

  it("never calls the LLM when the engine is the default template", async () => {
    const llm = fakeLlm(async () => goodOutput());
    const config = loadConfig({ CREATOR_MCP_MOCK: "1" });
    const input = draftCaptionInput.parse({ topic: TOPIC, platform: "instagram" });
    const r = (await draftCaptionTool.handler(input, {
      connectors: createConnectors(config),
      config,
      captionLlm: llm,
    })) as ToolSuccess<CaptionDraftData>;
    expect(llm.calls).toBe(0);
    expect(r.data.engine).toBe("template");
    expect(fetchStub).not.toHaveBeenCalled();
  });
});

describe("createClaudeCaptionLlm request shape", () => {
  function capture(stop_reason = "end_turn") {
    const calls: Record<string, unknown>[] = [];
    const client: ClaudeLikeClient = {
      beta: {
        messages: {
          parse: (async (params: Record<string, unknown>) => {
            calls.push(params);
            return { stop_reason, parsed_output: stop_reason === "end_turn" ? goodOutput() : null };
          }) as unknown as ClaudeLikeClient["beta"]["messages"]["parse"],
        },
      },
    };
    return { calls, client };
  }

  it("sends model, effort, a structured output format, server-side fallbacks, and the request as data", async () => {
    const { calls, client } = capture();
    const llm = createClaudeCaptionLlm({ llmModel: "claude-opus-5-6", llmEffort: "low" }, client);
    await llm.draft({
      topic: TOPIC,
      platform: "instagram",
      tone: "hinglish-creator",
      cta: "save",
      keywords: ["capcut"],
    });
    const p = calls[0]!;
    expect(p.model).toBe("claude-opus-5-6");
    expect(p.fallbacks).toBe("default");
    expect(p.betas).toEqual(["server-side-fallback-2026-07-01"]);
    const oc = p.output_config as { effort: string; format: unknown };
    expect(oc.effort).toBe("low");
    expect(oc.format).toBeTruthy();
    expect(p).not.toHaveProperty("thinking"); // Opus 5.6: thinking is always on; never send "disabled"
    const msg = (p.messages as { content: string }[])[0]!.content;
    expect(msg).toContain("<request>");
    expect(msg).toContain(`topic: ${TOPIC}`);
    expect(msg).toContain("keywords: capcut");
  });

  it("omits server-side fallbacks for models that do not support them", async () => {
    const { calls, client } = capture();
    await createClaudeCaptionLlm({ llmModel: "claude-haiku-5-5", llmEffort: "low" }, client).draft({
      topic: TOPIC,
      platform: "youtube",
      tone: "casual",
      cta: "comment",
      keywords: [],
    });
    expect(calls[0]).not.toHaveProperty("fallbacks");
    expect(calls[0]).not.toHaveProperty("betas");
  });

  it("treats a non end_turn stop (e.g. refusal) as a failure, not as captions", async () => {
    const { client } = capture("refusal");
    const llm = createClaudeCaptionLlm({ llmModel: "claude-opus-5-6", llmEffort: "low" }, client);
    await expect(
      llm.draft({ topic: TOPIC, platform: "instagram", tone: "casual", cta: "save", keywords: [] }),
    ).rejects.toThrow(/stop_reason: refusal/);
  });
});
