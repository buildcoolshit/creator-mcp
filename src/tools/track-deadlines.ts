import { z } from "zod";
import type { DeadlineConnector } from "../connectors/types.js";
import type { DeadlineItem, DeadlinesData, SourceLabel } from "../types.js";
import { fail, ok, toFailure } from "../lib/result.js";
import type { ToolDefinition } from "./registry-types.js";
import { buildDeadlineRows } from "./deadline-logic.js";

export const trackDeadlinesInput = z.object({
  within_days: z
    .number()
    .int()
    .min(1)
    .max(90)
    .default(14)
    .describe(
      "Include deadlines due within the next N days (1-90). Default 14. Items overdue by up to 7 days are also shown.",
    ),
  source: z
    .enum(["calendar", "github", "all"])
    .default("all")
    .describe(
      'Where to look: "calendar" (Google Calendar events), "github" (issue/milestone due dates) or "all" (default).',
    ),
});

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export const trackDeadlinesTool: ToolDefinition<typeof trackDeadlinesInput> = {
  name: "track_deadlines",
  title: "Track deadlines",
  description:
    "List upcoming hackathon, posting and project deadlines from Google Calendar and/or GitHub, sorted by due date with days left and urgency (overdue, today, this_week, later; computed in Asia/Kolkata calendar days). Use it for 'what's due soon?' or 'remind me before the hackathon deadline'. Results are labelled mock:true when served from sample data.",
  inputSchema: trackDeadlinesInput,
  readOnly: true,
  async handler(input, ctx) {
    const selected: DeadlineConnector[] =
      input.source === "all" ? [ctx.connectors.github, ctx.connectors.calendar] : [ctx.connectors[input.source]];
    const isMock = selected.every((c) => c?.isMock);
    const label: SourceLabel = isMock ? "mock" : input.source === "all" ? "github+calendar" : input.source;
    try {
      const now = ctx.now?.() ?? new Date();
      const settled = await Promise.allSettled(
        selected.map((c) => c.listDeadlines({ withinDays: input.within_days, now })),
      );
      const items: DeadlineItem[] = [];
      const failures: { name: string; err: unknown }[] = [];
      settled.forEach((r, i) => {
        if (r.status === "fulfilled") items.push(...r.value);
        else failures.push({ name: selected[i]!.name, err: r.reason });
      });
      if (failures.length === selected.length) {
        if (failures.length === 1) return toFailure(label, failures[0]!.err);
        const first = toFailure(label, failures[0]!.err);
        return fail(label, failures.map((f) => `${f.name}: ${errMessage(f.err)}`).join(" | "), first.hint);
      }
      const deadlines = buildDeadlineRows(items, now, input.within_days);
      const data: DeadlinesData = { within_days: input.within_days, count: deadlines.length, deadlines };
      const result = ok(label, data, isMock);
      if (failures.length > 0) {
        const partial = `Partial results: ${failures.map((f) => `${f.name} failed (${errMessage(f.err)})`).join("; ")}. Showing the sources that succeeded.`;
        result.note = result.note ? `${result.note} ${partial}` : partial;
      }
      return result;
    } catch (err) {
      return toFailure(label, err);
    }
  },
};
