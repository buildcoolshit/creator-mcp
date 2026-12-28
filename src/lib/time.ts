/**
 * Timezone helpers built on Intl only (no date library).
 */
import type { Weekday } from "../types.js";

export const WEEKDAYS: Weekday[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_MS = 86_400_000;

export interface ZonedParts {
  weekday: Weekday;
  hour: number;
  minute: number;
  year: number;
  month: number; // 1..12
  day: number;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      weekday: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

export function isValidTimeZone(tz: string): boolean {
  if (typeof tz !== "string" || tz.trim() === "") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock parts of `date` in timezone `tz`. Throws RangeError for an invalid tz. */
export function zonedParts(date: Date, tz: string): ZonedParts {
  const parts = formatter(tz).formatToParts(date);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? "";
  const hour = Number(get("hour")) % 24;
  return {
    weekday: get("weekday") as Weekday,
    hour,
    minute: Number(get("minute")),
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
  };
}

/** Offset of tz from UTC at `date`, in minutes (e.g. +330 for Asia/Kolkata). */
export function tzOffsetMinutes(date: Date, tz: string): number {
  const p = zonedParts(date, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  const truncated = Math.floor(date.getTime() / 60_000) * 60_000;
  return Math.round((asUtc - truncated) / 60_000);
}

/** UTC instant for a wall-clock time (y, m 1..12, d, hour:00) in tz. Handles DST by re-checking the offset. */
export function zonedTimeToUtc(year: number, month: number, day: number, hour: number, tz: string): Date {
  const guess = Date.UTC(year, month - 1, day, hour, 0, 0);
  let ts = guess - tzOffsetMinutes(new Date(guess), tz) * 60_000;
  const second = guess - tzOffsetMinutes(new Date(ts), tz) * 60_000;
  if (second !== ts) ts = second;
  return new Date(ts);
}

/**
 * Next time (strictly after `now`) that falls on `weekday` at `hour`:00 local time in tz,
 * within `daysAhead` days. Returns null if none falls in the window.
 */
export function nextOccurrence(weekday: Weekday, hour: number, tz: string, now: Date, daysAhead: number): Date | null {
  const limit = now.getTime() + daysAhead * DAY_MS;
  const today = zonedParts(now, tz);
  // Walk calendar days in the target zone (noon UTC anchor avoids DST edge cases on the date itself).
  const anchor = Date.UTC(today.year, today.month - 1, today.day, 12);
  for (let i = 0; i <= daysAhead + 1; i++) {
    const d = new Date(anchor + i * DAY_MS);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const candidate = zonedTimeToUtc(y, m, day, hour, tz);
    if (zonedParts(candidate, tz).weekday !== weekday) continue;
    const t = candidate.getTime();
    if (t > now.getTime() && t <= limit) return candidate;
  }
  return null;
}

/** Whole days from a to b (b - a), floored. Negative when b is before a. */
export function daysBetween(a: Date, b: Date): number {
  return Math.floor((b.getTime() - a.getTime()) / DAY_MS);
}

/** Calendar-day difference between a and b as seen in tz (b - a). */
export function calendarDaysBetween(a: Date, b: Date, tz: string): number {
  const pa = zonedParts(a, tz);
  const pb = zonedParts(b, tz);
  return Math.round((Date.UTC(pb.year, pb.month - 1, pb.day) - Date.UTC(pa.year, pa.month - 1, pa.day)) / DAY_MS);
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}
