import type { Comment, DeadlineItem, Post } from "../types.js";

/** Social platforms (Instagram, YouTube). Read-only. */
export interface SocialConnector {
  readonly name: "instagram" | "youtube";
  readonly isMock: boolean;
  /** Newest first. */
  listPosts(opts: { limit: number; sinceDays?: number }): Promise<Post[]>;
  /** Newest first. */
  listComments(postId: string, opts: { limit: number }): Promise<Comment[]>;
}

/** Deadline sources (Google Calendar, GitHub). Read-only. */
export interface DeadlineConnector {
  readonly name: "calendar" | "github";
  readonly isMock: boolean;
  /** Items due from (now - 7 days) to (now + withinDays). Unsorted is fine. */
  listDeadlines(opts: { withinDays: number; now?: Date }): Promise<DeadlineItem[]>;
}

export interface ConnectorRegistry {
  instagram: SocialConnector;
  youtube: SocialConnector;
  github: DeadlineConnector;
  calendar: DeadlineConnector;
  mock: boolean;
}
