/**
 * MOCK DATA: labelled sample data for a fictional tech/AI creator (Hindi + English).
 *
 * - Every id starts with `mock_`, every URL lives on example.com, every handle is `@mock_*`.
 * - Timestamps are generated RELATIVE to `now`, so the demo always looks current.
 * - Numbers are engineered to tell a clear story:
 *     * one breakout reel (~10x average views, shares ≈ 3x likes), posted Thu 19:00 IST
 *     * Tue/Thu 19:00–20:00 IST is the strongest slot; weekday mornings (08–09 IST) are weakest
 *     * the newest reel was posted on a weekday morning, ran long and flopped
 * Nothing here is real account data.
 */
import type { Comment, DeadlineItem, Platform, Post } from "../types.js";
import type { DeadlineConnector, SocialConnector } from "./types.js";
import { ConnectorError } from "../lib/errors.js";

export const MOCK_LABEL = "mock" as const;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Asia/Kolkata has no DST, so a fixed +05:30 offset is exact. */
const IST_OFFSET_MS = 5.5 * HOUR;

/** Epoch ms of `h:m` IST on the IST calendar day `dayOffset` days from `now`'s IST date. */
function istAt(now: Date, dayOffset: number, h: number, m: number): number {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + dayOffset, h, m) - IST_OFFSET_MS;
}

/** 0=Sun … 6=Sat, in IST. */
type Dow = 0 | 1 | 2 | 3 | 4 | 5 | 6;
const SUN = 0,
  MON = 1,
  TUE = 2,
  WED = 3,
  THU = 4,
  FRI = 5,
  SAT = 6;

/** Latest occurrence of weekday `dow` at h:m IST that is <= ref, then `weeksAgo` weeks earlier. */
function weekdayAt(ref: Date, dow: Dow, h: number, m: number, weeksAgo: number): number {
  const istDow = new Date(ref.getTime() + IST_OFFSET_MS).getUTCDay();
  const diff = (istDow - dow + 7) % 7;
  let t = istAt(ref, -diff, h, m);
  if (t > ref.getTime()) t -= 7 * DAY;
  return t - weeksAgo * 7 * DAY;
}

const iso = (ms: number) => new Date(ms).toISOString();

// ---------------------------------------------------------------------------
// Instagram: 24 reels over ~58 days
// ---------------------------------------------------------------------------

/** [weekday, hour, minute, weeksAgo, views, likes, comments, shares, title] */
type Seed = [Dow, number, number, number, number, number, number, number, string];

const IG_SEEDS: Seed[] = [
  // Tue 19:00–20:00 IST: consistently strong
  [TUE, 19, 5, 0, 16_800, 1_420, 96, 310, "Claude se poori website 10 min mein? Let's test it live"],
  [TUE, 19, 20, 1, 14_900, 1_260, 88, 270, "3 AI tools jo har student ko pata hone chahiye"],
  [TUE, 19, 10, 3, 18_200, 1_580, 112, 360, "Stop writing prompts like this (do this instead)"],
  [TUE, 19, 30, 5, 15_600, 1_310, 91, 295, "My exact VS Code + AI setup for 2x faster coding"],
  [TUE, 19, 15, 7, 13_900, 1_150, 79, 240, "Free AI tools vs paid: honest comparison"],
  // Thu 19:00–20:00 IST: strongest, includes the breakout
  [THU, 19, 0, 2, 186_400, 9_800, 640, 29_400, "I built an AI that replies to my DMs in Hinglish"],
  [THU, 19, 25, 0, 17_400, 1_490, 104, 330, "GitHub Copilot ka secret feature nobody uses"],
  [THU, 19, 10, 3, 15_200, 1_290, 86, 280, "How I edit reels with AI in 15 minutes"],
  [THU, 19, 40, 4, 19_100, 1_650, 118, 390, "MCP explained in 60 seconds (Hindi)"],
  [THU, 19, 15, 6, 14_400, 1_210, 82, 260, "Hackathon jeetne ke 3 underrated tips"],
  // Weekend late morning: medium
  [SAT, 11, 0, 1, 11_200, 720, 48, 130, "Weekend project: AI resume reviewer"],
  [SAT, 11, 30, 4, 10_400, 660, 41, 115, "Python vs JavaScript for AI beginners"],
  [SAT, 11, 15, 6, 12_100, 790, 55, 150, "Day in the life of a student developer"],
  [SUN, 18, 0, 2, 9_800, 610, 39, 105, "Notion + AI = second brain? Mera setup"],
  [SUN, 18, 30, 5, 10_600, 650, 44, 120, "Laptop under 60k for coding + editing"],
  // Midweek lunch / Friday night: medium-low
  [WED, 13, 0, 1, 7_400, 410, 27, 60, "ChatGPT vs Claude for coding: quick test"],
  [WED, 13, 30, 5, 8_100, 450, 31, 72, "One shortcut that saves me 1 hour daily"],
  [FRI, 21, 0, 2, 9_300, 560, 36, 90, "Open-source AI models you can run locally"],
  [FRI, 21, 15, 6, 8_800, 530, 33, 84, "Rating my followers' desk setups"],
  // Weekday mornings 08–09 IST: weakest
  [MON, 8, 30, 3, 4_200, 190, 14, 22, "Monday motivation for developers"],
  [WED, 9, 0, 4, 3_900, 170, 12, 18, "AI news this week in 30 seconds"],
  [FRI, 8, 45, 7, 4_600, 210, 16, 25, "Morning routine of a coder (realistic)"],
  [TUE, 9, 15, 2, 5_100, 240, 18, 30, "5 websites every developer should bookmark"],
];

/** The newest reel: weekday-morning post, ~3 min long, flopped. Comment count matches the seed comments. */
const IG_LATEST = {
  title: "I tried 5 AI video editors so you don't have to (full 3-min breakdown)",
  views: 3_100,
  likes: 140,
  shares: 12,
};

export function mockInstagramPosts(now: Date = new Date()): Post[] {
  const latestMs = istAt(now, -1, 9, 10);
  const ref = new Date(now.getTime() - 2 * DAY);
  const older = IG_SEEDS.map(([dow, h, m, w, views, likes, comments, shares, title]) => ({
    ms: weekdayAt(ref, dow, h, m, w),
    views,
    likes,
    comments,
    shares,
    title,
  })).sort((a, b) => b.ms - a.ms);

  const latest: Post = {
    id: "mock_ig_01",
    platform: "instagram",
    title: IG_LATEST.title,
    published_at: iso(latestMs),
    views: IG_LATEST.views,
    likes: IG_LATEST.likes,
    comments: IG_LATEST_COMMENTS.length,
    shares: IG_LATEST.shares,
    url: "https://example.com/mock/instagram/p/mock_ig_01",
  };
  return [
    latest,
    ...older.map((p, i): Post => {
      const id = `mock_ig_${String(i + 2).padStart(2, "0")}`;
      return {
        id,
        platform: "instagram",
        title: p.title,
        published_at: iso(p.ms),
        views: p.views,
        likes: p.likes,
        comments: p.comments,
        shares: p.shares,
        url: `https://example.com/mock/instagram/p/${id}`,
      };
    }),
  ];
}

// ---------------------------------------------------------------------------
// YouTube: 12 videos over ~55 days (shares = null: the Data API does not expose them)
// ---------------------------------------------------------------------------

/** [weekday, hour, minute, weeksAgo, views, likes, comments, title] */
type YtSeed = [Dow, number, number, number, number, number, number, string];

const YT_SEEDS: YtSeed[] = [
  [THU, 19, 0, 1, 92_300, 6_100, 812, "I built a Hinglish AI assistant in one weekend (full build)"],
  [THU, 19, 30, 3, 10_800, 760, 94, "Claude MCP servers: complete beginner guide (Hindi)"],
  [THU, 19, 15, 6, 9_600, 690, 81, "How I prepare for hackathons: 48-hour plan"],
  [TUE, 19, 30, 2, 9_100, 640, 72, "Build a portfolio site with AI: step by step"],
  [TUE, 19, 0, 5, 8_700, 610, 66, "Git & GitHub in one video (for absolute beginners)"],
  [SAT, 11, 0, 0, 7_200, 450, 48, "Top 10 VS Code extensions for 2026"],
  [SAT, 11, 30, 4, 6_900, 430, 44, "Prompt engineering is dead? Let's discuss"],
  [SAT, 11, 15, 7, 6_400, 400, 39, "My AI workflow for college assignments (ethical)"],
  [SUN, 18, 0, 2, 5_800, 350, 31, "Answering your coding career questions"],
  [SUN, 18, 30, 6, 5_500, 330, 29, "Desk setup tour 2026"],
  [WED, 9, 0, 4, 2_900, 150, 12, "Weekly AI news recap"],
];

const YT_LATEST = {
  title: "Cursor vs Copilot vs Claude Code: 30-day honest review",
  views: 4_800,
  likes: 290,
};

export function mockYoutubePosts(now: Date = new Date()): Post[] {
  const latestMs = istAt(now, -3, 18, 30);
  const ref = new Date(now.getTime() - 4 * DAY);
  const older = YT_SEEDS.map(([dow, h, m, w, views, likes, comments, title]) => ({
    ms: weekdayAt(ref, dow, h, m, w),
    views,
    likes,
    comments,
    title,
  })).sort((a, b) => b.ms - a.ms);

  const latest: Post = {
    id: "mock_yt_01",
    platform: "youtube",
    title: YT_LATEST.title,
    published_at: iso(latestMs),
    views: YT_LATEST.views,
    likes: YT_LATEST.likes,
    comments: YT_LATEST_COMMENTS.length,
    shares: null,
    url: "https://example.com/mock/youtube/watch/mock_yt_01",
  };
  return [
    latest,
    ...older.map((p, i): Post => {
      const id = `mock_yt_${String(i + 2).padStart(2, "0")}`;
      return {
        id,
        platform: "youtube",
        title: p.title,
        published_at: iso(p.ms),
        views: p.views,
        likes: p.likes,
        comments: p.comments,
        shares: null,
        url: `https://example.com/mock/youtube/watch/${id}`,
      };
    }),
  ];
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

/** [handle number, text, like_count]: newest first. */
type CommentSeed = [number, string, number];

const IG_LATEST_COMMENTS: CommentSeed[] = [
  // editing praise
  [7, "Editing next level hai bhai 🔥 transitions were so smooth", 42],
  [12, "The editing on this is insane, how long did it take?", 31],
  [3, "Love the clean cuts and captions, very professional", 18],
  [21, "Bhai ka editing game strong 💯", 15],
  [34, "Those zoom transitions are so good, great work", 11],
  [9, "Amazing video, the b-roll is beautiful", 9],
  [27, "Best edited tech reel I've seen this week 👏", 8],
  [40, "Mast video bana hai, quality top notch", 6],
  // part 2 / tutorial asks
  [15, "Please make a part 2 with the paid tools!", 37],
  [5, "Full tutorial chahiye on the second editor please 🙏", 29],
  [18, "Part 2 kab aayega? Waiting", 22],
  [29, "Can you make a step by step tutorial for beginners?", 14],
  [11, "Please do a detailed tutorial on the auto-caption feature", 12],
  [38, "Bhai iska part 2 banao with mobile apps", 7],
  [44, "Need a full tutorial video on YouTube for this", 5],
  // audio complaints
  [22, "Audio is too low, couldn't hear properly 😕", 26],
  [16, "Background music is louder than your voice, bad audio", 19],
  [31, "Awaaz sahi se nahi aa rahi, audio fix karo", 13],
  [2, "The audio quality dropped in the middle, mic issue?", 8],
  [47, "Sound mixing is off, music too loud", 4],
  // too long
  [24, "Too long for a reel yaar, I skipped halfway", 23],
  [13, "Could be 60 seconds, felt too long and slow", 17],
  [36, "Bahut lamba ho gaya, get to the point faster", 10],
  [8, "Good info but way too long, boring in the middle", 7],
  [42, "3 minutes on a reel is too much honestly", 5],
  // which tool?
  [19, "Which tool did you use for the subtitles?", 34],
  [26, "Konsa tool best hai for free users?", 21],
  [4, "Which app is the first one? Name please", 16],
  [33, "What tool did you use for the voice?", 9],
  [10, "Which editor would you recommend for a beginner?", 6],
  [45, "Link to the tools? Which one is free?", 3],
  // humour
  [17, "Mera laptop yeh dekh ke hi hang ho gaya 😂", 28],
  [28, "AI is editing videos and I'm still editing my resume 😂", 20],
  [39, "Bhai ne 5 editors try kiye, maine 5 baar video pause kiya lol", 12],
  [6, "Me watching this instead of doing my assignment 😅", 9],
  // neutral / misc
  [23, "Saved for later", 4],
  [35, "Watched till the end", 2],
  [14, "First comment from Pune", 3],
  [30, "Interesting comparison", 2],
  [48, "Noted", 1],
];

const YT_LATEST_COMMENTS: CommentSeed[] = [
  [51, "Most honest review on YouTube, thank you! Really helpful", 64],
  [52, "Great breakdown, the comparison table was super useful", 41],
  [53, "Bhai mast video, Claude Code wala section best tha 🔥", 33],
  [54, "Please make a full tutorial on Claude Code setup", 29],
  [55, "Part 2 with pricing comparison please!", 22],
  [56, "Which tool would you pick for a college project?", 19],
  [57, "Konsa tool free mein best hai students ke liye?", 15],
  [58, "Video too long, add chapters please", 12],
  [59, "Audio thoda low hai beech mein, fix it next time", 9],
  [60, "30 days of testing and I can't even test my code for 30 minutes 😂", 27],
  [61, "Copilot is still better for me, disagree with the ranking", 8],
  [62, "Bad take on Cursor, it's way better than you showed", 5],
  [63, "Watched full video", 3],
  [64, "Interesting results", 2],
  [65, "Timestamp please for the verdict", 4],
];

/** Short generic set used for any older post (so every mock post id works). */
const GENERIC_COMMENTS: CommentSeed[] = [
  [70, "Great video, very useful 🔥", 12],
  [71, "Which tool is this?", 8],
  [72, "Please make a part 2", 7],
  [73, "Bhai kamaal ka content", 5],
  [74, "Audio thoda low tha", 3],
  [75, "Saved for later", 2],
];

function buildComments(postId: string, postMs: number, seeds: CommentSeed[], now: Date): Comment[] {
  const n = seeds.length;
  const span = Math.max(HOUR, Math.min(now.getTime() - postMs, 20 * HOUR));
  return seeds.map(([handle, text, like_count], i) => {
    // newest first: comment i is (i+1)/(n+1) of the way back from the end of the span toward the post time
    const ms = postMs + span * (1 - (i + 1) / (n + 1));
    return {
      id: `mock_c_${postId.replace(/^mock_/, "")}_${String(i + 1).padStart(2, "0")}`,
      post_id: postId,
      author_handle: `@mock_viewer_${String(handle).padStart(2, "0")}`,
      text,
      published_at: iso(ms),
      like_count,
    };
  });
}

export function mockComments(platform: Platform, postId: string, now: Date = new Date()): Comment[] | null {
  const posts = platform === "instagram" ? mockInstagramPosts(now) : mockYoutubePosts(now);
  const post = posts.find((p) => p.id === postId);
  if (!post) return null;
  const postMs = Date.parse(post.published_at);
  const seeds =
    postId === "mock_ig_01" ? IG_LATEST_COMMENTS : postId === "mock_yt_01" ? YT_LATEST_COMMENTS : GENERIC_COMMENTS;
  return buildComments(postId, postMs, seeds, now);
}

// ---------------------------------------------------------------------------
// Deadlines
// ---------------------------------------------------------------------------

export function mockCalendarDeadlines(now: Date = new Date()): DeadlineItem[] {
  return [
    {
      id: "mock_cal_01",
      title: "Mock Hackathon 2026: final project submission",
      due_at: iso(istAt(now, 3, 23, 59)),
      source: "calendar",
      url: "https://example.com/mock/calendar/event/mock_cal_01",
    },
    {
      id: "mock_cal_02",
      title: 'Posting slot: reel "MCP demo in 60 seconds"',
      due_at: iso(istAt(now, 1, 19, 0)),
      source: "calendar",
      url: "https://example.com/mock/calendar/event/mock_cal_02",
    },
    {
      id: "mock_cal_03",
      title: "Creator meetup talk: slides due",
      due_at: iso(istAt(now, 20, 18, 0)),
      source: "calendar",
      url: "https://example.com/mock/calendar/event/mock_cal_03",
    },
  ];
}

export function mockGithubDeadlines(now: Date = new Date()): DeadlineItem[] {
  return [
    {
      id: "mock_gh_milestone_01",
      title: "creator-mcp: v1.0 launch (milestone)",
      due_at: iso(istAt(now, 9, 12, 0)),
      source: "github",
      url: "https://example.com/mock/github/mock_creator/creator-mcp/milestone/1",
    },
    {
      id: "mock_gh_issue_12",
      title: "#12 Handle YouTube quota errors gracefully (creator-mcp)",
      due_at: iso(istAt(now, -1, 18, 0)),
      source: "github",
      url: "https://example.com/mock/github/mock_creator/creator-mcp/issues/12",
    },
  ];
}

// ---------------------------------------------------------------------------
// Mock connectors
// ---------------------------------------------------------------------------

export class MockSocialConnector implements SocialConnector {
  readonly isMock = true;
  constructor(readonly name: "instagram" | "youtube") {}

  async listPosts(opts: { limit: number; sinceDays?: number }): Promise<Post[]> {
    const now = new Date();
    let posts = this.name === "instagram" ? mockInstagramPosts(now) : mockYoutubePosts(now);
    if (opts.sinceDays !== undefined) {
      const cutoff = now.getTime() - opts.sinceDays * DAY;
      posts = posts.filter((p) => Date.parse(p.published_at) >= cutoff);
    }
    return posts.slice(0, Math.max(0, opts.limit));
  }

  async listComments(postId: string, opts: { limit: number }): Promise<Comment[]> {
    const comments = mockComments(this.name, postId);
    if (!comments) {
      throw new ConnectorError(
        this.name,
        "NOT_FOUND",
        `${this.name}: no mock post with id "${postId}".`,
        `Mock ${this.name} post ids look like ${this.name === "instagram" ? "mock_ig_01" : "mock_yt_01"}; omit post_id to use the latest post.`,
      );
    }
    return comments.slice(0, Math.max(0, opts.limit));
  }
}

export class MockDeadlineConnector implements DeadlineConnector {
  readonly isMock = true;
  constructor(readonly name: "calendar" | "github") {}

  async listDeadlines(opts: { withinDays: number; now?: Date }): Promise<DeadlineItem[]> {
    const now = opts.now ?? new Date();
    const items = this.name === "calendar" ? mockCalendarDeadlines(now) : mockGithubDeadlines(now);
    const from = now.getTime() - 7 * DAY;
    const to = now.getTime() + opts.withinDays * DAY;
    return items.filter((d) => {
      const t = Date.parse(d.due_at);
      return t >= from && t <= to;
    });
  }
}
