import type { Config } from "../lib/config.js";
import type { ConnectorRegistry } from "./types.js";
import { MockDeadlineConnector, MockSocialConnector } from "./mock-data.js";
import { InstagramConnector } from "./instagram.js";
import { YouTubeConnector } from "./youtube.js";
import { GitHubConnector } from "./github.js";
import { CalendarConnector } from "./calendar.js";
import { cachedDeadlines, cachedSocial } from "./cached.js";

export type { ConnectorRegistry, DeadlineConnector, SocialConnector } from "./types.js";
export { MOCK_LABEL } from "./mock-data.js";

/**
 * Mock mode (default): labelled sample data, no network.
 * Real mode: official API clients wrapped in a TTL cache. Construction never throws; a missing
 * credential surfaces as a MISSING_CREDENTIAL ConnectorError when a tool actually calls it.
 */
export function createConnectors(config: Config): ConnectorRegistry {
  if (config.mock) {
    return {
      instagram: new MockSocialConnector("instagram"),
      youtube: new MockSocialConnector("youtube"),
      github: new MockDeadlineConnector("github"),
      calendar: new MockDeadlineConnector("calendar"),
      mock: true,
    };
  }
  const ttl = config.cacheTtlMs;
  return {
    instagram: cachedSocial(new InstagramConnector(config.instagram), ttl),
    youtube: cachedSocial(new YouTubeConnector(config.youtube), ttl),
    github: cachedDeadlines(new GitHubConnector(config.github), ttl),
    calendar: cachedDeadlines(new CalendarConnector(config.calendar), ttl),
    mock: false,
  };
}

/** Whether each real connector has the env it needs. Booleans only: never expose values. */
export function credentialStatus(config: Config): Record<"instagram" | "youtube" | "github" | "calendar", boolean> {
  return {
    instagram: !!(config.instagram.accessToken && config.instagram.userId),
    youtube: !!(config.youtube.apiKey && config.youtube.channelId),
    github: !!config.github.username, // GITHUB_TOKEN optional (public repos only without it)
    calendar: !!(config.calendar.calendarId && config.calendar.serviceAccountJson),
  };
}
