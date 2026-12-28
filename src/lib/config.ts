/**
 * Config from environment only. Secrets are read here and nowhere else.
 * Never log this object.
 */
export interface Config {
  mock: boolean;
  allowWrites: boolean; // ASTRO_ALLOW_WRITES, off by default; v1 has no write tools
  cacheTtlMs: number;
  logLevel: "debug" | "info" | "warn" | "error";
  captionEngine: "template" | "llm";
  /** Claude model for the optional LLM caption engine (ASTRO_LLM_MODEL). */
  llmModel: string;
  /** Effort for the LLM caption engine (ASTRO_LLM_EFFORT): captions are short, so "low" by default. */
  llmEffort: "low" | "medium" | "high";
  instagram: { accessToken?: string; userId?: string };
  youtube: { apiKey?: string; channelId?: string };
  github: { token?: string; username?: string };
  calendar: { calendarId?: string; serviceAccountJson?: string };
}

function flag(v: string | undefined, dflt: boolean): boolean {
  if (v === undefined || v === "") return dflt;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

function str(v: string | undefined): string | undefined {
  return v && v.trim() !== "" ? v.trim() : undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const lvl = (env.ASTRO_LOG_LEVEL ?? "info").toLowerCase();
  return {
    // Mock is ON unless explicitly turned off, so a clean clone always works.
    mock: flag(env.ASTRO_MOCK, true),
    allowWrites: flag(env.ASTRO_ALLOW_WRITES, false),
    cacheTtlMs: Number(env.ASTRO_CACHE_TTL_MS ?? 60_000) || 60_000,
    logLevel: (["debug", "info", "warn", "error"].includes(lvl) ? lvl : "info") as Config["logLevel"],
    captionEngine: env.ASTRO_CAPTION_ENGINE === "llm" ? "llm" : "template",
    llmModel: str(env.ASTRO_LLM_MODEL) ?? "claude-opus-5-6",
    llmEffort: (["low", "medium", "high"].includes(env.ASTRO_LLM_EFFORT ?? "")
      ? env.ASTRO_LLM_EFFORT
      : "low") as Config["llmEffort"],
    instagram: { accessToken: str(env.INSTAGRAM_ACCESS_TOKEN), userId: str(env.INSTAGRAM_USER_ID) },
    youtube: { apiKey: str(env.YOUTUBE_API_KEY), channelId: str(env.YOUTUBE_CHANNEL_ID) },
    github: { token: str(env.GITHUB_TOKEN), username: str(env.GITHUB_USERNAME) },
    calendar: { calendarId: str(env.GOOGLE_CALENDAR_ID), serviceAccountJson: str(env.GOOGLE_SERVICE_ACCOUNT_JSON) },
  };
}
