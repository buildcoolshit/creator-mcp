/**
 * Pure logic for best_time_to_post (and shared helpers for timezone math and engagement rate).
 * No clock reads, no I/O: everything time-dependent takes `now` as a parameter.
 */
import type { BestTimeData, Confidence, Post, TimeSlot, Weekday } from "../types.js";

export const WEEKDAYS: Weekday[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// ---------- Timezone helpers (Intl only, no dependencies) ----------

/** True when `tz` is an IANA zone this runtime understands (e.g. "Asia/Kolkata"). */
export function isValidTimeZone(tz: string): boolean {
  if (typeof tz !== "string" || tz.trim() === "") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
  weekday: Weekday;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();
function formatterFor(tz: string): Intl.DateTimeFormat {
  let f = formatterCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    });
    formatterCache.set(tz, f);
  }
  return f;
}

/** Wall-clock parts of `date` in timezone `tz`. */
export function zonedParts(date: Date, tz: string): ZonedParts {
  const parts = formatterFor(tz).formatToParts(date);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? "";
  const hour = Number(get("hour")) % 24;
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour,
    minute: Number(get("minute")),
    weekday: get("weekday") as Weekday,
  };
}

/** Local calendar-day key "YYYY-MM-DD" in tz. */
export function localDayKey(date: Date, tz: string): string {
  const p = zonedParts(date, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

// ---------- Engagement ----------

/** (likes + comments + shares) / max(views, 1), rounded to 4 decimals. */
export function engagementRate(p: Pick<Post, "views" | "likes" | "comments" | "shares">): number {
  const interactions = p.likes + p.comments + (p.shares ?? 0);
  return Math.round((interactions / Math.max(p.views, 1)) * 10_000) / 10_000;
}

// ---------- Slot ranking ----------

export const DEFAULT_SLOTS: { weekday: Weekday; hour: number }[] = [
  { weekday: "Tue", hour: 19 },
  { weekday: "Thu", hour: 19 },
  { weekday: "Sat", hour: 11 },
];

/** Prior weight (in posts) pulling each bucket toward the global mean. Matters most for n=1. */
const SHRINK_PRIOR = 2;
const MIN_POSTS_TO_LEARN = 5;

export function confidenceFor(postCount: number): Confidence {
  if (postCount >= 20) return "high";
  if (postCount >= 8) return "medium";
  return "low";
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function slotLabel(weekday: Weekday, hour: number, tz: string): string {
  return `${weekday} ${pad2(hour)}:00–${pad2((hour + 1) % 24)}:00 (${tz})`;
}

function pct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

/**
 * Next instant (ISO, UTC) at which local time in tz is `weekday hour:00`, strictly after `now`
 * and within `daysAhead` days. Steps in 15-minute increments so half/quarter-hour offsets work.
 */
export function nextOccurrence(
  weekday: Weekday,
  hour: number,
  tz: string,
  now: Date,
  daysAhead: number,
): string | null {
  const step = 15 * 60_000;
  const start = Math.floor(now.getTime() / step) * step + step;
  const end = now.getTime() + daysAhead * 86_400_000;
  for (let t = start; t <= end; t += step) {
    const p = zonedParts(new Date(t), tz);
    if (p.weekday === weekday && p.hour === hour && p.minute === 0) return new Date(t).toISOString();
  }
  return null;
}

interface Bucket {
  weekday: Weekday;
  hour: number;
  n: number;
  views: number;
  weightedEr: number; // views-weighted mean engagement rate in this bucket
  score: number; // shrunk score before normalisation
}

function compareSlots(a: { score: number; sample_size: number; weekday: Weekday; hour: number }, b: typeof a): number {
  return (
    b.score - a.score ||
    b.sample_size - a.sample_size ||
    WEEKDAYS.indexOf(a.weekday) - WEEKDAYS.indexOf(b.weekday) ||
    a.hour - b.hour
  );
}

function defaultSlot(weekday: Weekday, hour: number, tz: string, why: string): TimeSlot {
  return {
    weekday,
    hour,
    label: slotLabel(weekday, hour, tz),
    score: 0,
    sample_size: 0,
    reasoning: `General default (${why}): weekday evenings and weekend late mornings are common high-attention windows. Not learned from your data.`,
    is_default: true,
  };
}

/**
 * Rank (weekday, hour) posting slots in `timezone` by past engagement.
 *
 * Per bucket: views-weighted mean engagement rate, shrunk toward the global views-weighted mean with
 * a prior of 1 post (so a single lucky post keeps half its lift vs the mean, 3 posts keep 3/4), then
 * normalised 0..100 against the best bucket. Ties: score desc, sample desc, Mon..Sun, hour asc.
 * < 5 posts: all defaults. < 3 learned buckets: remaining slots filled with defaults (is_default:true).
 */
export function rankPostingSlots(
  posts: Post[],
  timezone: string,
  opts: { now?: Date; daysAhead?: number } = {},
): Omit<BestTimeData, "platform"> {
  const now = opts.now ?? new Date(0);
  const daysAhead = opts.daysAhead ?? 7;
  const n = posts.length;
  const confidence = confidenceFor(n);

  // Baseline = MEDIAN per-post engagement rate. A views-weighted mean would let one breakout post
  // inflate the baseline, and shrinkage would then lift weak single-post slots above solid ones.
  const sortedEr = posts.map(engagementRate).sort((a, b) => a - b);
  const globalEr = n === 0 ? 0 : n % 2 === 1 ? sortedEr[(n - 1) / 2]! : (sortedEr[n / 2 - 1]! + sortedEr[n / 2]!) / 2;

  let ranked: TimeSlot[] = [];
  let learnedCount = 0;

  if (n >= MIN_POSTS_TO_LEARN) {
    const buckets = new Map<string, Bucket & { erViewSum: number; erSum: number }>();
    for (const p of posts) {
      const d = new Date(p.published_at);
      if (Number.isNaN(d.getTime())) continue;
      const z = zonedParts(d, timezone);
      const key = `${z.weekday}-${z.hour}`;
      let b = buckets.get(key);
      if (!b) {
        b = { weekday: z.weekday, hour: z.hour, n: 0, views: 0, weightedEr: 0, score: 0, erViewSum: 0, erSum: 0 };
        buckets.set(key, b);
      }
      const er = engagementRate(p);
      b.n += 1;
      b.views += Math.max(p.views, 0);
      b.erViewSum += er * Math.max(p.views, 0);
      b.erSum += er;
    }
    const list = [...buckets.values()];
    for (const b of list) {
      b.weightedEr = b.views > 0 ? b.erViewSum / b.views : b.erSum / b.n;
      b.score = (b.n * b.weightedEr + SHRINK_PRIOR * globalEr) / (b.n + SHRINK_PRIOR);
    }
    const maxScore = Math.max(...list.map((b) => b.score), 0);
    const slots: TimeSlot[] = list.map((b) => {
      const lift = globalEr > 0 ? b.weightedEr / globalEr : 1;
      const comparison =
        lift >= 1.05
          ? `${lift.toFixed(1)}x your typical rate`
          : lift <= 0.95
            ? `below your typical rate`
            : `about your typical rate`;
      const reasoning =
        b.n === 1
          ? `1 post here hit ${pct(b.weightedEr)} engagement vs your typical ${pct(globalEr)} (${comparison}); single data point, so its score is shrunk toward your typical post.`
          : `${b.n} posts here averaged ${pct(b.weightedEr)} engagement vs your typical ${pct(globalEr)} (${comparison}).`;
      return {
        weekday: b.weekday,
        hour: b.hour,
        label: slotLabel(b.weekday, b.hour, timezone),
        score: maxScore > 0 ? Math.round((b.score / maxScore) * 100) : 0,
        sample_size: b.n,
        reasoning,
        is_default: false,
      };
    });
    // Sort on unrounded score so rounding cannot create artificial ties.
    const rawScore = new Map(list.map((b) => [`${b.weekday}-${b.hour}`, b.score]));
    slots.sort((a, b) =>
      compareSlots(
        { ...a, score: rawScore.get(`${a.weekday}-${a.hour}`) ?? 0 },
        { ...b, score: rawScore.get(`${b.weekday}-${b.hour}`) ?? 0 },
      ),
    );
    ranked = slots.slice(0, 3);
    learnedCount = slots.length;
  }

  if (ranked.length < 3) {
    const why =
      n < MIN_POSTS_TO_LEARN
        ? `only ${n} post${n === 1 ? "" : "s"} to learn from`
        : "not enough distinct posting slots yet";
    for (const d of DEFAULT_SLOTS) {
      if (ranked.length >= 3) break;
      if (ranked.some((s) => s.weekday === d.weekday && s.hour === d.hour)) continue;
      ranked.push(defaultSlot(d.weekday, d.hour, timezone, why));
    }
  }

  const best = ranked[0]!;
  const next = nextOccurrence(best.weekday, best.hour, timezone, now, daysAhead);

  let note: string;
  if (n < MIN_POSTS_TO_LEARN) {
    note = `Low confidence: only ${n} post${n === 1 ? "" : "s"} analysed, so these are general defaults, not learned from your data. Post at least ${MIN_POSTS_TO_LEARN} times (ideally 20+) at varied times to get personalised slots.`;
  } else {
    const label = confidence === "high" ? "High" : confidence === "medium" ? "Medium" : "Low";
    note = `${label} confidence: ${n} posts across ${learnedCount} weekday/hour slot${learnedCount === 1 ? "" : "s"}. Best slot is backed by ${best.sample_size} post${best.sample_size === 1 ? "" : "s"}.`;
    if (best.sample_size === 1) note += " Treat it as a promising experiment, not a rule.";
    if (ranked.some((s) => s.is_default))
      note += " Some slots are general defaults because your posts cluster in few time slots.";
    if (confidence !== "high") note += " Confidence rises to high at 20+ posts.";
  }
  if (next === null)
    note += ` No occurrence of the best slot within the next ${daysAhead} day${daysAhead === 1 ? "" : "s"}.`;

  return {
    timezone,
    posts_analyzed: n,
    confidence,
    best_slot: best,
    ranked_slots: ranked,
    next_occurrence: next,
    note,
  };
}
