/**
 * Pure, deterministic comment analysis: keyword-lexicon sentiment (English + common Hinglish,
 * with negation handling) and a fixed theme dictionary. No ML, no network, no profiling of people:
 * only the public handle and comment text are used, and only for the returned examples.
 */
import type { Comment, CommentSummaryData, Platform, Sentiment } from "../types.js";

export const SENTIMENT_METHOD =
  "keyword heuristic (deterministic): English + Hinglish lexicon and emojis, with negation handling; not an ML model";

const POSITIVE_WORDS: Record<string, number> = {
  love: 1,
  loved: 1,
  loving: 1,
  great: 1,
  amazing: 1,
  awesome: 1,
  best: 1,
  helpful: 1,
  useful: 1,
  thanks: 1,
  thank: 1,
  nice: 1,
  good: 1,
  superb: 1,
  brilliant: 1,
  excellent: 1,
  perfect: 1,
  beautiful: 1,
  insane: 1,
  incredible: 1,
  fire: 1,
  lit: 1,
  op: 1,
  goat: 1,
  legend: 1,
  wow: 1,
  clean: 0.5,
  cool: 1,
  valuable: 1,
  informative: 1,
  underrated: 1,
  masterpiece: 1,
  saved: 0.5,
  // Hinglish
  mast: 1,
  badhiya: 1,
  badiya: 1,
  zabardast: 1,
  jabardast: 1,
  shandaar: 1,
  shandar: 1,
  accha: 1,
  acha: 1,
  achha: 1,
  kamaal: 1,
  kamal: 1,
  behtareen: 1,
  sahi: 0.5,
  bhai: 0.5,
  dhamaal: 1,
};

const NEGATIVE_WORDS: Record<string, number> = {
  bad: 1,
  boring: 1,
  worst: 1.5,
  hate: 1.5,
  waste: 1,
  cringe: 1,
  fake: 1,
  clickbait: 1.5,
  useless: 1,
  terrible: 1.5,
  awful: 1.5,
  poor: 1,
  annoying: 1,
  misleading: 1.5,
  scam: 1.5,
  disappointed: 1,
  disappointing: 1,
  overrated: 1,
  lame: 1,
  trash: 1.5,
  unfollow: 1,
  unfollowed: 1,
  // Hinglish
  bekar: 1,
  bekaar: 1,
  bakwas: 1.5,
  bakwaas: 1.5,
  ganda: 1,
  faltu: 1,
  ghatiya: 1.5,
};

const POSITIVE_PHRASES: Record<string, number> = {
  "kya baat": 1.5,
  "too good": 1.5,
  "so good": 1,
  "bahut accha": 1.5,
  "bahut badhiya": 1.5,
  "well done": 1,
  "mind blowing": 1.5,
  "game changer": 1.5,
  "must watch": 1,
};

const NEGATIVE_PHRASES: Record<string, number> = {
  "too long": 1,
  "not worth": 1.5,
  "waste of time": 1.5,
  "time waste": 1.5,
  dislike: 1,
  "mazaa nahi": 1,
  "maza nahi": 1,
};

const POSITIVE_EMOJI: Record<string, number> = {
  "🔥": 1,
  "❤️": 1,
  "❤": 1,
  "😂": 0.5,
  "🤣": 0.5,
  "👏": 1,
  "😍": 1,
  "🙌": 1,
  "💯": 1,
  "🥰": 1,
};
const NEGATIVE_EMOJI: Record<string, number> = { "👎": 1.5, "😡": 1.5, "🤮": 1.5, "😴": 1, "🙄": 1 };

const NEGATORS = new Set([
  "not",
  "no",
  "never",
  "dont",
  "don't",
  "isnt",
  "isn't",
  "wasnt",
  "wasn't",
  "nahi",
  "nahin",
  "nai",
  "hardly",
]);
const POST_NEGATORS = new Set(["nahi", "nahin", "nai"]);

/** Lowercase word tokens (Unicode letters/digits and apostrophes). */
export function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
}

function countOccurrences(hay: string, needle: string): number {
  let count = 0;
  let i = hay.indexOf(needle);
  while (i !== -1) {
    count++;
    i = hay.indexOf(needle, i + needle.length);
  }
  return count;
}

/** Signed sentiment score; > 0 positive, < 0 negative. Exposed for tests. */
export function sentimentScore(text: string): number {
  const lower = text.toLowerCase();
  const tokens = tokenize(text);
  let score = 0;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    const w = (POSITIVE_WORDS[t] ?? 0) - (NEGATIVE_WORDS[t] ?? 0);
    if (w === 0) continue;
    const negatedBefore = [tokens[i - 1], tokens[i - 2]].some((x) => x !== undefined && NEGATORS.has(x));
    const negatedAfter = tokens[i + 1] !== undefined && POST_NEGATORS.has(tokens[i + 1]!);
    score += negatedBefore || negatedAfter ? -w : w;
  }

  const normalised = ` ${tokens.join(" ")} `;
  for (const [phrase, w] of Object.entries(POSITIVE_PHRASES)) {
    const c = countOccurrences(normalised, ` ${phrase} `);
    if (c > 0) score += w * c;
  }
  for (const [phrase, w] of Object.entries(NEGATIVE_PHRASES)) {
    const c = countOccurrences(normalised, ` ${phrase} `);
    if (c > 0) score -= w * c;
  }

  for (const [e, w] of Object.entries(POSITIVE_EMOJI)) {
    if (e === "❤" && lower.includes("❤️")) continue; // avoid double count
    if (lower.includes(e)) score += w;
  }
  for (const [e, w] of Object.entries(NEGATIVE_EMOJI)) if (lower.includes(e)) score -= w;

  return score;
}

export function classifySentiment(text: string): Sentiment {
  const s = sentimentScore(text);
  if (s > 0) return "positive";
  if (s < 0) return "negative";
  return "neutral";
}

// ---------- Themes ----------

interface ThemeDef {
  theme: string;
  keywords: string[]; // single words match whole tokens; phrases/emoji match as substrings
  test?: (text: string, tokens: string[]) => boolean;
}

const QUESTION_STARTERS = new Set([
  "what",
  "how",
  "why",
  "which",
  "where",
  "when",
  "kya",
  "kaise",
  "kaisa",
  "kyu",
  "kyun",
  "kaunsa",
  "konsa",
  "kab",
  "kahan",
]);

export const THEMES: ThemeDef[] = [
  {
    theme: "editing/visuals",
    keywords: [
      "edit",
      "editing",
      "edited",
      "transition",
      "transitions",
      "visuals",
      "visual",
      "color grading",
      "colour grading",
      "grading",
      "cinematic",
      "shot",
      "shots",
      "camera",
      "lighting",
      "b-roll",
      "broll",
      "lens",
      "frame",
      "aesthetic",
    ],
  },
  {
    theme: "audio/music",
    keywords: ["song", "songs", "music", "audio", "bgm", "sound", "voice", "voiceover", "gaana", "track name", "mic"],
  },
  {
    theme: "wants tutorial/part 2",
    keywords: [
      "part 2",
      "part2",
      "part two",
      "tutorial",
      "how did you",
      "how do you",
      "how to",
      "explain",
      "sikhao",
      "sikha do",
      "please make",
      "next video",
      "more videos",
      "full video",
      "step by step",
      "breakdown",
    ],
  },
  {
    theme: "pricing/where to buy",
    keywords: [
      "price",
      "pricing",
      "cost",
      "costs",
      "kitne",
      "kitna",
      "where to buy",
      "where can i buy",
      "buy",
      "link",
      "kahan se",
      "amazon",
      "flipkart",
      "discount",
      "affordable",
      "expensive",
    ],
  },
  {
    theme: "relatable/humour",
    keywords: [
      "relatable",
      "😂",
      "🤣",
      "lol",
      "lmao",
      "haha",
      "hahaha",
      "funny",
      "so true",
      "literally me",
      "me fr",
      "same here",
    ],
  },
  {
    theme: "criticism/too long",
    keywords: [
      "too long",
      "boring",
      "slow",
      "clickbait",
      "skip",
      "skipped",
      "bakwas",
      "bakwaas",
      "bekar",
      "bekaar",
      "waste",
      "dragged",
      "repetitive",
      "👎",
    ],
  },
  {
    theme: "questions",
    keywords: [],
    test: (text, tokens) => text.includes("?") || (tokens[0] !== undefined && QUESTION_STARTERS.has(tokens[0])),
  },
];

function matchesTheme(def: ThemeDef, text: string): boolean {
  const lower = text.toLowerCase();
  const tokens = tokenize(text);
  const tokenSet = new Set(tokens);
  const joined = ` ${tokens.join(" ")} `;
  if (def.test?.(lower, tokens)) return true;
  return def.keywords.some((k) => {
    if (/^[\p{L}\p{N}]+$/u.test(k)) return tokenSet.has(k);
    if (/[\p{L}\p{N}]/u.test(k) && !k.includes("-")) return joined.includes(` ${k} `);
    return lower.includes(k);
  });
}

/** Themes of a single comment, in dictionary order. */
export function themesOf(text: string): string[] {
  return THEMES.filter((d) => matchesTheme(d, text)).map((d) => d.theme);
}

/** Count comments per theme (each comment counts at most once per theme). Sorted count desc, dictionary order on ties; zero counts dropped. */
export function extractThemes(comments: Pick<Comment, "text">[]): { theme: string; count: number }[] {
  const counts = THEMES.map((d) => ({ theme: d.theme, count: 0 }));
  for (const c of comments) {
    THEMES.forEach((d, i) => {
      if (matchesTheme(d, c.text)) counts[i]!.count++;
    });
  }
  return counts
    .map((c, i) => ({ ...c, i }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count || a.i - b.i)
    .map(({ theme, count }) => ({ theme, count }));
}

export function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(clean);
  if (chars.length <= max) return clean;
  return (
    chars
      .slice(0, max - 1)
      .join("")
      .trimEnd() + "…"
  );
}

const REPLY_ANGLES: Record<string, string> = {
  "editing/visuals":
    "People noticed the edit: reply with one behind-the-scenes detail (app, transition or setting) and tease a full editing breakdown.",
  "audio/music": "Audio is getting attention: pin a reply naming the track or voice setup so people stop asking.",
  "wants tutorial/part 2":
    "Pin a reply promising Part 2 and ask what to cover, then use the top answer as the next hook.",
  "pricing/where to buy":
    "Pricing/where-to-buy questions: pin one clear answer (or say where the link lives) instead of replying one by one.",
  "relatable/humour":
    "It landed as relatable: reply in the same playful tone and invite people to tag a friend who does this.",
  "criticism/too long":
    "Some viewers found it slow or long: thank them, and tell them the next one will be tighter (a test worth running).",
  questions: "Several open questions: answer the most-liked one publicly; it doubles as an FAQ for everyone else.",
};

export interface SummarizeCommentsInput {
  platform: Platform;
  postId: string;
  comments: Comment[];
  /** Total comment count on the post if known (may exceed analysed comments). Defaults to comments.length. */
  totalComments?: number;
}

function byLikes(a: Comment, b: Comment): number {
  return b.like_count - a.like_count || a.published_at.localeCompare(b.published_at) || a.id.localeCompare(b.id);
}

export function summarizeComments(input: SummarizeCommentsInput): CommentSummaryData {
  const { platform, postId, comments } = input;
  const total = Math.max(input.totalComments ?? comments.length, comments.length);
  const classified = comments.map((c) => ({ c, s: classifySentiment(c.text) }));
  const sentiment = { positive: 0, neutral: 0, negative: 0 };
  for (const x of classified) sentiment[x.s]++;

  const themes = extractThemes(comments);

  // Representative: top-liked per sentiment (positive, negative, neutral), then fill by likes. Max 3.
  const picked: { c: Comment; s: Sentiment }[] = [];
  for (const s of ["positive", "negative", "neutral"] as Sentiment[]) {
    const top = classified.filter((x) => x.s === s).sort((a, b) => byLikes(a.c, b.c))[0];
    if (top) picked.push(top);
  }
  if (picked.length < 3) {
    for (const x of [...classified].sort((a, b) => byLikes(a.c, b.c))) {
      if (picked.length >= 3) break;
      if (!picked.includes(x)) picked.push(x);
    }
  }
  const representative_comments = picked.slice(0, 3).map((x) => ({
    handle: x.c.author_handle,
    text: truncate(x.c.text, 140),
    sentiment: x.s,
  }));

  const reply_angles: string[] = [];
  if (comments.length === 0) {
    reply_angles.push("No comments yet: post a seed comment with a direct question to start the thread.");
  } else {
    for (const t of themes) {
      const angle = REPLY_ANGLES[t.theme];
      if (angle && reply_angles.length < 3) reply_angles.push(angle);
    }
    if (sentiment.negative > sentiment.positive && !reply_angles.includes(REPLY_ANGLES["criticism/too long"]!)) {
      reply_angles.push(
        "Negative comments outnumber positive ones: reply calmly to the top criticism and say what you will change.",
      );
    }
    if (reply_angles.length === 0) {
      reply_angles.push(
        "No strong theme yet: heart the top comments and reply to the most-liked one with a follow-up question.",
      );
    }
  }

  return {
    platform,
    post_id: postId,
    total_comments: total,
    analyzed: comments.length,
    sentiment,
    method: SENTIMENT_METHOD,
    themes,
    representative_comments,
    reply_angles,
  };
}
