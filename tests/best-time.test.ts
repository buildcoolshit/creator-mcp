import { describe, expect, it } from "vitest";
import { rankPostingSlots } from "../src/tools/best-time-logic.js";
import type { Post } from "../src/types.js";

/**
 * Synthetic data, built in IST (UTC+05:30, no DST).
 * Week anchor: Monday 2026-11-30 00:00 IST == 2026-11-29T18:30:00Z.
 * Winning slot posts go out at Tue 19:30 IST == Tue 14:00 UTC, so the same
 * post lands in bucket Tue/19 in Asia/Kolkata and Tue/14 in UTC (exact, no half-hour ambiguity).
 */
const WEEK_ANCHOR_UTC_MS = Date.parse("2026-11-29T18:30:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-28T06:00:00.000Z"); // Monday 11:30 IST

const DAYS = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 } as const;
type Day = keyof typeof DAYS;

let seq = 0;
function postAtIST(
  day: Day,
  hour: number,
  minute: number,
  weeksAgo: number,
  m: { views: number; likes: number; comments: number; shares: number },
): Post {
  const t = WEEK_ANCHOR_UTC_MS - weeksAgo * 7 * DAY + DAYS[day] * DAY + (hour * 60 + minute) * 60 * 1000;
  seq += 1;
  return {
    id: `test_${seq}`,
    platform: "instagram",
    title: `post ${seq}`,
    published_at: new Date(t).toISOString(),
    views: m.views,
    likes: m.likes,
    comments: m.comments,
    shares: m.shares,
    url: `https://example.com/p/${seq}`,
  };
}

const STRONG = { views: 60_000, likes: 7_200, comments: 540, shares: 1_100 };
const WEAK = { views: 6_000, likes: 120, comments: 8, shares: 10 };

const OTHER_SLOTS: [Day, number][] = [
  ["Mon", 10],
  ["Wed", 12],
  ["Thu", 8],
  ["Fri", 15],
  ["Sat", 21],
  ["Sun", 9],
  ["Wed", 22],
  ["Thu", 17],
  ["Fri", 7],
  ["Sat", 13],
  ["Sun", 18],
  ["Mon", 16],
  ["Wed", 6],
  ["Thu", 23],
];

/** n winning posts at Tue 19:30 IST + m weak posts spread over other slots. */
function dataset(winners: number, others: number): Post[] {
  const posts: Post[] = [];
  for (let i = 0; i < winners; i++) posts.push(postAtIST("Tue", 19, 30, i, STRONG));
  for (let i = 0; i < others; i++) {
    const [d, h] = OTHER_SLOTS[i % OTHER_SLOTS.length];
    posts.push(postAtIST(d, h, 30, i % 4, WEAK));
  }
  return posts;
}

describe("rankPostingSlots (pure, deterministic)", () => {
  it("picks Tue 19:00 IST when that slot clearly wins (>=20 posts -> high confidence)", () => {
    const posts = dataset(6, 14);
    expect(posts).toHaveLength(20);
    const r = rankPostingSlots(posts, "Asia/Kolkata", { now: NOW, daysAhead: 7 });
    expect(r.timezone).toBe("Asia/Kolkata");
    expect(r.posts_analyzed).toBe(20);
    expect(r.confidence).toBe("high");
    expect(r.best_slot.weekday).toBe("Tue");
    expect(r.best_slot.hour).toBe(19);
    expect(r.best_slot.is_default).toBe(false);
    expect(r.best_slot.sample_size).toBe(6);
    expect(r.best_slot.reasoning.length).toBeGreaterThan(0);
    expect(r.best_slot.label).toContain("Asia/Kolkata");
    expect(r.ranked_slots[0]).toEqual(r.best_slot);
  });

  it("next_occurrence is the next Tue 19:00 IST within days_ahead", () => {
    const r = rankPostingSlots(dataset(6, 14), "Asia/Kolkata", { now: NOW, daysAhead: 7 });
    expect(r.next_occurrence).not.toBeNull();
    // Tue 2026-12-29 19:00 IST == 13:30 UTC
    expect(new Date(r.next_occurrence as string).getTime()).toBe(Date.parse("2026-12-29T13:30:00.000Z"));
  });

  it("medium confidence for 8..19 posts", () => {
    for (const [w, o] of [
      [4, 4],
      [4, 10],
      [5, 14],
    ] as const) {
      const r = rankPostingSlots(dataset(w, o), "Asia/Kolkata", { now: NOW });
      expect(r.posts_analyzed).toBe(w + o);
      expect(r.confidence).toBe("medium");
      expect(r.best_slot.weekday).toBe("Tue");
      expect(r.best_slot.hour).toBe(19);
    }
  });

  it("low confidence for 5..7 posts but still learned from data", () => {
    const r = rankPostingSlots(dataset(3, 4), "Asia/Kolkata", { now: NOW });
    expect(r.posts_analyzed).toBe(7);
    expect(r.confidence).toBe("low");
    expect(r.best_slot.weekday).toBe("Tue");
    expect(r.best_slot.hour).toBe(19);
    expect(r.best_slot.is_default).toBe(false);
  });

  it("fewer than 5 posts -> sensible defaults, all labelled is_default, low confidence", () => {
    for (const n of [0, 1, 4]) {
      const r = rankPostingSlots(dataset(Math.min(n, 2), Math.max(0, n - 2)), "Asia/Kolkata", { now: NOW });
      expect(r.confidence).toBe("low");
      expect(r.ranked_slots).toHaveLength(3);
      for (const s of r.ranked_slots) expect(s.is_default).toBe(true);
      expect(r.best_slot.is_default).toBe(true);
      expect(r.ranked_slots.map((s) => `${s.weekday} ${s.hour}`)).toEqual(["Tue 19", "Thu 19", "Sat 11"]);
    }
  });

  it("respects the requested timezone (Tue 19:30 IST == Tue 14:00 UTC)", () => {
    const posts = dataset(6, 14);
    const utc = rankPostingSlots(posts, "UTC", { now: NOW });
    expect(utc.timezone).toBe("UTC");
    expect(utc.best_slot.weekday).toBe("Tue");
    expect(utc.best_slot.hour).toBe(14);

    // EST (UTC-5, no DST in Nov/Dec): Tue 14:00 UTC == Tue 09:00 New York
    const ny = rankPostingSlots(posts, "America/New_York", { now: NOW });
    expect(ny.best_slot.weekday).toBe("Tue");
    expect(ny.best_slot.hour).toBe(9);
  });

  it("is deterministic: same input twice -> deep equal", () => {
    const posts = dataset(6, 14);
    const a = rankPostingSlots(posts, "Asia/Kolkata", { now: NOW, daysAhead: 7 });
    const b = rankPostingSlots(
      posts.map((p) => ({ ...p })),
      "Asia/Kolkata",
      { now: NOW, daysAhead: 7 },
    );
    expect(b).toEqual(a);
    // input order must not matter either
    const c = rankPostingSlots([...posts].reverse(), "Asia/Kolkata", { now: NOW, daysAhead: 7 });
    expect(c).toEqual(a);
  });

  it("returns exactly 3 distinct ranked slots, scores in 0..100, descending", () => {
    for (const posts of [dataset(6, 14), dataset(4, 6), dataset(3, 3), dataset(1, 1)]) {
      const r = rankPostingSlots(posts, "Asia/Kolkata", { now: NOW });
      expect(r.ranked_slots).toHaveLength(3);
      const keys = new Set(r.ranked_slots.map((s) => `${s.weekday}-${s.hour}`));
      expect(keys.size).toBe(3);
      for (const s of r.ranked_slots) {
        expect(s.score).toBeGreaterThanOrEqual(0);
        expect(s.score).toBeLessThanOrEqual(100);
        expect(s.hour).toBeGreaterThanOrEqual(0);
        expect(s.hour).toBeLessThanOrEqual(23);
      }
      for (let i = 1; i < 3; i++) expect(r.ranked_slots[i - 1].score).toBeGreaterThanOrEqual(r.ranked_slots[i].score);
    }
  });
});

describe("rankPostingSlots: breakout outliers do not distort the baseline", () => {
  it("a single weak post never outranks a consistent mid slot, even with a huge breakout elsewhere", () => {
    const MID = { views: 10_000, likes: 650, comments: 40, shares: 110 }; // ~8% ER
    const FLOP = { views: 3_000, likes: 120, comments: 40, shares: 12 }; // ~5.7% ER
    const BREAKOUT = { views: 190_000, likes: 9_800, comments: 640, shares: 29_400 }; // ~21% ER
    const posts: Post[] = [
      postAtIST("Thu", 19, 0, 0, BREAKOUT),
      ...[1, 2, 3, 4].map((w) => postAtIST("Thu", 19, 0, w, STRONG)),
      ...[0, 1, 2].map((w) => postAtIST("Sat", 11, 0, w, MID)),
      postAtIST("Sun", 9, 0, 0, FLOP), // lone flop
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((w) => postAtIST("Mon", 8, 0, w, WEAK)),
    ];
    const r = rankPostingSlots(posts, "Asia/Kolkata", { now: NOW });
    const keys = r.ranked_slots.map((s) => `${s.weekday}/${s.hour}`);
    expect(keys[0]).toBe("Thu/19");
    expect(keys[1]).toBe("Sat/11");
    const sat = r.ranked_slots.find((s) => s.weekday === "Sat")!;
    const sun = r.ranked_slots.find((s) => s.weekday === "Sun");
    if (sun) expect(sun.score).toBeLessThan(sat.score);
  });
});
