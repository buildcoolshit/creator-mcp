/**
 * Shared contract for Creator MCP.
 * Every lane (server, tools, connectors, tests, docs) builds against these types.
 * Do not rename fields: tool names, inputs and output shapes are fixed by the spec.
 */

export type Platform = "instagram" | "youtube";
export type DeadlineSource = "calendar" | "github";

/** "mock" when served from seed data, otherwise the connector name. */
export type SourceLabel = "mock" | "instagram" | "youtube" | "github" | "calendar" | "github+calendar";

// ---------- Raw data returned by connectors ----------

export interface Post {
  id: string;
  platform: Platform;
  /** Title (YouTube) or first line of caption (Instagram). */
  title: string;
  published_at: string; // ISO 8601 UTC
  views: number;
  likes: number;
  comments: number;
  /** null when the platform does not expose shares (e.g. YouTube Data API). */
  shares: number | null;
  url: string;
}

export interface Comment {
  id: string;
  post_id: string;
  /** Public handle only. Never store emails, names, or profile data. */
  author_handle: string;
  text: string;
  published_at: string;
  like_count: number;
}

export interface DeadlineItem {
  id: string;
  title: string;
  due_at: string; // ISO 8601
  source: DeadlineSource;
  url: string;
}

// ---------- Tool result envelope ----------

export interface ToolSuccess<T> {
  ok: true;
  source: SourceLabel;
  generated_at: string;
  data: T;
  /** Present and true whenever data is sample data. */
  mock?: boolean;
  /** Human note, e.g. "MOCK DATA: sample numbers, not your account". */
  note?: string;
}

export interface ToolFailure {
  ok: false;
  source: SourceLabel;
  generated_at: string;
  error: string;
  hint: string;
}

export type ToolResult<T> = ToolSuccess<T> | ToolFailure;

// ---------- Tool output data shapes ----------

// get_post_analytics
export interface PostAnalyticsRow {
  id: string;
  title: string; // excerpt, max 80 chars
  published_at: string;
  views: number;
  likes: number;
  comments: number;
  shares: number | null;
  engagement_rate: number; // (likes+comments+shares)/views, 0..1, 4 decimals
  url: string;
}
export interface PostAnalyticsData {
  platform: Platform;
  posts: PostAnalyticsRow[];
  summary: {
    post_count: number;
    total_views: number;
    average_views: number;
    best_post: { id: string; title: string; views: number; engagement_rate: number } | null;
    worst_post: { id: string; title: string; views: number; engagement_rate: number } | null;
    observation: string;
  };
}

// best_time_to_post
export type Weekday = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";
export type Confidence = "low" | "medium" | "high";
export interface TimeSlot {
  weekday: Weekday;
  hour: number; // 0-23, local to requested timezone
  label: string; // e.g. "Tue 19:00–20:00 (Asia/Kolkata)"
  score: number; // 0..100
  sample_size: number;
  reasoning: string;
  is_default: boolean; // true when this slot is a fallback default, not learned from data
}
export interface BestTimeData {
  platform: Platform;
  timezone: string;
  posts_analyzed: number;
  confidence: Confidence;
  best_slot: TimeSlot;
  ranked_slots: TimeSlot[]; // top 3
  next_occurrence: string | null; // ISO time of next best_slot within days_ahead
  note: string;
}

// summarize_comments
export type Sentiment = "positive" | "neutral" | "negative";
export interface CommentSummaryData {
  platform: Platform;
  post_id: string;
  total_comments: number;
  analyzed: number;
  sentiment: { positive: number; neutral: number; negative: number };
  method: string; // e.g. "keyword heuristic (deterministic)"
  themes: { theme: string; count: number }[];
  representative_comments: { handle: string; text: string; sentiment: Sentiment }[]; // exactly up to 3, text max 140 chars
  reply_angles: string[];
}

// track_deadlines
export type Urgency = "overdue" | "today" | "this_week" | "later";
export interface DeadlineRow {
  title: string;
  due_at: string;
  days_left: number; // negative when overdue, floored
  source: DeadlineSource;
  url: string;
  urgency: Urgency;
}
export interface DeadlinesData {
  within_days: number;
  count: number;
  deadlines: DeadlineRow[];
}

// draft_caption
export type Cta = "comment" | "share" | "follow" | "save";
export interface CaptionVariant {
  style: string; // e.g. "curiosity", "bold-claim", "story"
  hook: string; // first line: viewer benefit or ego, not product name
  body: string;
  comment_question: string;
  hashtags: string[]; // 5-8, each starting with '#'
  seed_comment: string;
  full_caption: string; // hook + body + question + hashtags, ready to paste
}
export interface CaptionDraftData {
  topic: string;
  platform: Platform;
  tone: string;
  cta: Cta;
  engine: "template" | "llm";
  variants: CaptionVariant[]; // exactly 3
}
