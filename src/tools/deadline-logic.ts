/**
 * Pure deadline logic: urgency in local calendar days, filtering and sorting.
 * `now` is always passed in; nothing here reads the clock.
 */
import type { DeadlineItem, DeadlineRow, Urgency } from "../types.js";
import { localDayKey } from "./best-time-logic.js";

export const DEFAULT_DEADLINE_TZ = "Asia/Kolkata";
const DAY_MS = 86_400_000;
/** Overdue items are kept for this many days so recently-missed deadlines stay visible. */
export const OVERDUE_LOOKBACK_DAYS = 7;

function toDate(d: Date | string): Date {
  return d instanceof Date ? d : new Date(d);
}

/** Whole days until due, floored (negative when overdue). */
export function daysLeft(dueAt: Date | string, now: Date): number {
  return Math.floor((toDate(dueAt).getTime() - now.getTime()) / DAY_MS);
}

/**
 * overdue: due before now; today: same local calendar day in tz; this_week: due within 7 days; later: beyond.
 */
export function classifyUrgency(dueAt: Date | string, now: Date, tz: string = DEFAULT_DEADLINE_TZ): Urgency {
  const due = toDate(dueAt);
  if (due.getTime() < now.getTime()) return "overdue";
  if (localDayKey(due, tz) === localDayKey(now, tz)) return "today";
  if (due.getTime() - now.getTime() <= 7 * DAY_MS) return "this_week";
  return "later";
}

/**
 * Keep items due within [now - 7 days, now + withinDays], drop unparseable dates,
 * de-duplicate by source+id, and sort ascending by due_at (title as tiebreak).
 */
export function buildDeadlineRows(
  items: DeadlineItem[],
  now: Date,
  withinDays: number,
  tz: string = DEFAULT_DEADLINE_TZ,
): DeadlineRow[] {
  const start = now.getTime() - OVERDUE_LOOKBACK_DAYS * DAY_MS;
  const end = now.getTime() + withinDays * DAY_MS;
  const seen = new Set<string>();
  const rows: (DeadlineRow & { t: number })[] = [];
  for (const it of items) {
    const due = new Date(it.due_at);
    const t = due.getTime();
    if (Number.isNaN(t) || t < start || t > end) continue;
    const key = `${it.source}:${it.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      title: it.title,
      due_at: due.toISOString(),
      days_left: daysLeft(due, now),
      source: it.source,
      url: it.url,
      urgency: classifyUrgency(due, now, tz),
      t,
    });
  }
  rows.sort((a, b) => a.t - b.t || a.title.localeCompare(b.title));
  return rows.map(({ t: _t, ...row }) => row);
}
