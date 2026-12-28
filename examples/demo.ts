/**
 * Creator MCP: 60-second demo. Runs all 5 tools in MOCK mode, no API keys needed.
 *   npm run demo
 * Respects NO_COLOR and non-TTY output (plain text when piped). No dependencies.
 */
import type { ToolContext, ToolDefinition } from "../src/tools/registry-types.js";
import type {
  BestTimeData,
  CaptionDraftData,
  CommentSummaryData,
  DeadlinesData,
  PostAnalyticsData,
  ToolResult,
  Urgency,
} from "../src/types.js";

// Force labelled sample data and keep stderr quiet before any src module loads.
process.env.CREATOR_MCP_MOCK = "1";
process.env.CREATOR_MCP_LOG_LEVEL ??= "warn";

const { loadConfig } = await import("../src/lib/config.js");
const { createConnectors } = await import("../src/connectors/index.js");
const { getPostAnalyticsTool, bestTimeToPostTool, summarizeCommentsTool, trackDeadlinesTool, draftCaptionTool } =
  await import("../src/tools/index.js");

// ---------- tiny ANSI helpers ----------
const COLOR =
  !process.env.NO_COLOR &&
  process.env.TERM !== "dumb" &&
  (Boolean(process.stdout.isTTY) || Boolean(process.env.FORCE_COLOR));
const sgr = (open: number, close: number) => (s: string) => (COLOR ? `\x1b[${open}m${s}\x1b[${close}m` : s);
const c = {
  bold: sgr(1, 22),
  dim: sgr(2, 22),
  red: sgr(31, 39),
  green: sgr(32, 39),
  yellow: sgr(33, 39),
  blue: sgr(34, 39),
  magenta: sgr(35, 39),
  cyan: sgr(36, 39),
  gray: sgr(90, 39),
  inverse: sgr(7, 27),
};
// eslint-disable-next-line no-control-regex -- matching ANSI escape codes is the point
const ANSI_RE = /\x1b\[[0-9;]*m/g;
/** Terminal display width: emoji count as 2 columns, joiners/variation selectors as 0. */
// eslint-disable-next-line no-misleading-character-class -- per-codepoint width check, not grapheme matching
const cw = (ch: string) => (/[\u200d\ufe0f\u0300-\u036f]/.test(ch) ? 0 : /\p{Emoji_Presentation}/u.test(ch) ? 2 : 1);
const vlen = (s: string) => [...s.replace(ANSI_RE, "")].reduce((n, ch) => n + cw(ch), 0);
const padR = (s: string, w: number) => s + " ".repeat(Math.max(0, w - vlen(s)));
const padL = (s: string, w: number) => " ".repeat(Math.max(0, w - vlen(s))) + s;
const trunc = (s: string, w: number) => {
  const clean = s.replace(/\s+/g, " ").trim();
  if (vlen(clean) <= w) return clean;
  let acc = "";
  for (const ch of clean) {
    if (vlen(acc) + cw(ch) > w - 1) break;
    acc += ch;
  }
  return acc + "…";
};
/** Word-wrap to width, at most maxLines (last line truncated with …). */
const wrap = (s: string, w: number, maxLines = 2): string[] => {
  const lines: string[] = [];
  let cur = "";
  for (const word of s.replace(/\s+/g, " ").trim().split(" ")) {
    if (cur && vlen(cur) + 1 + vlen(word) > w) {
      lines.push(cur);
      cur = word;
    } else cur = cur ? `${cur} ${word}` : word;
  }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines) return lines;
  return [...lines.slice(0, maxLines - 1), trunc(lines.slice(maxLines - 1).join(" "), w)];
};
const out = (s = "") => process.stdout.write(s + "\n");

const WIDTH = 76;
const fmtNum = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}k` : String(n);
const fmtPct = (r: number) => `${(r * 100).toFixed(1)}%`;
const bar = (score: number, width = 20) => {
  const filled = Math.round((Math.max(0, Math.min(100, score)) / 100) * width);
  return c.green("█".repeat(filled)) + c.gray("░".repeat(width - filled));
};
const fmtDate = (iso: string, tz = "Asia/Kolkata") =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(new Date(iso))
    .replace(",", "");

function section(n: number, tool: string, context: string) {
  out();
  out(`${c.inverse(c.bold(` ${n} `))} ${c.bold(c.cyan(tool))}  ${c.gray(context)}`);
}

let failures = 0;
function failed(r: ToolResult<unknown>): r is Extract<ToolResult<unknown>, { ok: false }> {
  if (r.ok) return false;
  failures += 1;
  out(`   ${c.red(c.bold("✖ " + r.error))}`);
  out(`   ${c.red("hint: " + r.hint)}`);
  return true;
}

async function call(
  tool: ToolDefinition,
  raw: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolResult<unknown>> {
  try {
    return await tool.handler(tool.inputSchema.parse(raw), ctx);
  } catch (e) {
    // handlers never throw by contract; schema parse could
    return {
      ok: false,
      source: "mock",
      generated_at: new Date().toISOString(),
      error: String(e),
      hint: "Check the demo input.",
    };
  }
}

// ---------- run ----------
const config = loadConfig(process.env);
const ctx: ToolContext = { config, connectors: createConnectors(config) };

const title = `${c.bold("CREATOR MCP")} ${c.gray("·")} demo ${c.gray("·")} ${c.yellow(c.bold("MOCK DATA"))} ${c.yellow("(sample numbers)")}`;
const sub = c.gray("5 read-only MCP tools · Instagram · YouTube · GitHub · Google Calendar");
out(c.gray("╭" + "─".repeat(WIDTH - 2) + "╮"));
out(c.gray("│ ") + padR(title, WIDTH - 4) + c.gray(" │"));
out(c.gray("│ ") + padR(sub, WIDTH - 4) + c.gray(" │"));
out(c.gray("╰" + "─".repeat(WIDTH - 2) + "╯"));

// 1. get_post_analytics
section(1, "get_post_analytics", "instagram · last 10 posts");
{
  const r = await call(getPostAnalyticsTool, { platform: "instagram", limit: 10 }, ctx);
  if (!failed(r)) {
    const d = r.data as PostAnalyticsData;
    const bestId = d.summary.best_post?.id;
    const worstId = d.summary.worst_post?.id;
    out(
      c.gray(
        `   ${padR("", 2)} ${padR("Post", 34)} ${padL("Views", 7)} ${padL("Likes", 7)} ${padL("Cmts", 5)} ${padL("Shares", 6)} ${padL("ER", 6)}`,
      ),
    );
    for (const p of d.posts) {
      const mark = p.id === bestId ? c.green("▲") : p.id === worstId ? c.red("▼") : " ";
      const row = `${padR(trunc(p.title, 34), 34)} ${padL(fmtNum(p.views), 7)} ${padL(fmtNum(p.likes), 7)} ${padL(fmtNum(p.comments), 5)} ${padL(p.shares === null ? "—" : fmtNum(p.shares), 6)} ${padL(fmtPct(p.engagement_rate), 6)}`;
      out(`   ${mark}  ${p.id === bestId ? c.green(row) : p.id === worstId ? c.red(row) : row}`);
    }
    out(
      c.gray(
        `   ${d.summary.post_count} posts · ${fmtNum(d.summary.total_views)} total views · ${fmtNum(d.summary.average_views)} avg`,
      ),
    );
    wrap(d.summary.observation, WIDTH - 6, 3).forEach((l, i) => out(`   ${i === 0 ? c.magenta("→") : " "} ${l}`));
  }
}

// 2. best_time_to_post
section(2, "best_time_to_post", "instagram · Asia/Kolkata");
{
  const r = await call(bestTimeToPostTool, { platform: "instagram", timezone: "Asia/Kolkata" }, ctx);
  if (!failed(r)) {
    const d = r.data as BestTimeData;
    d.ranked_slots.forEach((s, i) => {
      const slot = `${s.weekday} ${String(s.hour).padStart(2, "0")}:00`;
      const tag = s.is_default ? c.yellow(" default") : c.gray(` n=${s.sample_size}`);
      const line = `${i + 1}. ${padR(slot, 9)} ${bar(s.score)} ${padL(String(Math.round(s.score)), 3)}${tag}`;
      out(`   ${i === 0 ? c.bold(line) : line}`);
    });
    const conf = d.confidence === "high" ? c.green : d.confidence === "medium" ? c.yellow : c.red;
    out(`   confidence ${conf(c.bold(d.confidence))} ${c.gray(`(${d.posts_analyzed} posts analysed)`)}`);
    wrap(d.best_slot.reasoning, WIDTH - 6, 2).forEach((l, i) => out(`   ${i === 0 ? c.magenta("→") : " "} ${l}`));
    if (d.next_occurrence) out(`   ${c.magenta("→")} next slot: ${c.bold(fmtDate(d.next_occurrence, d.timezone))} IST`);
  }
}

// 3. summarize_comments
section(3, "summarize_comments", "instagram · latest post");
{
  const r = await call(summarizeCommentsTool, { platform: "instagram", latest: true }, ctx);
  if (!failed(r)) {
    const d = r.data as CommentSummaryData;
    const { positive, neutral, negative } = d.sentiment;
    const total = Math.max(1, positive + neutral + negative);
    const W = 30;
    const wp = Math.round((positive / total) * W);
    const wn = Math.round((negative / total) * W);
    const wu = Math.max(0, W - wp - wn);
    const pct = (n: number) => `${Math.round((n / total) * 100)}%`;
    out(`   ${c.gray(`${d.analyzed} of ${d.total_comments} comments · ${trunc(d.method.split(":")[0], WIDTH - 30)}`)}`);
    out(
      `   ${c.green("█".repeat(wp))}${c.gray("▒".repeat(wu))}${c.red("░".repeat(wn))}  ` +
        `${c.green(pct(positive) + " pos")} · ${c.gray(pct(neutral) + " neu")} · ${c.red(pct(negative) + " neg")}`,
    );
    out(
      `   themes  ${trunc(
        d.themes
          .slice(0, 4)
          .map((t) => `${t.theme} (${t.count})`)
          .join(" · "),
        WIDTH - 11,
      )}`,
    );
    for (const cm of d.representative_comments.slice(0, 3)) {
      const col = cm.sentiment === "positive" ? c.green : cm.sentiment === "negative" ? c.red : c.gray;
      out(`   ${col("●")} ${c.gray(padR("@" + cm.handle.replace(/^@/, ""), 16))} ${trunc(cm.text, WIDTH - 23)}`);
    }
    if (d.reply_angles[0])
      wrap(`reply angle: ${d.reply_angles[0]}`, WIDTH - 6, 2).forEach((l, i) =>
        out(`   ${i === 0 ? c.magenta("→") : " "} ${l}`),
      );
  }
}

// 4. track_deadlines
section(4, "track_deadlines", "calendar + github · next 30 days");
{
  const r = await call(trackDeadlinesTool, { source: "all", within_days: 30 }, ctx);
  if (!failed(r)) {
    const d = r.data as DeadlinesData;
    const badge: Record<Urgency, string> = {
      overdue: c.red(c.bold(padR("OVERDUE", 9))),
      today: c.red(padR("TODAY", 9)),
      this_week: c.yellow(padR("THIS WEEK", 9)),
      later: c.gray(padR("later", 9)),
    };
    const left = (n: number) => (n < 0 ? `${-n}d ago` : n === 0 ? "today" : `in ${n}d`);
    for (const x of d.deadlines.slice(0, 8)) {
      out(
        `   ${badge[x.urgency]} ${padR(fmtDate(x.due_at), 16)} ${padL(left(x.days_left), 7)}  ${c.gray(padR(x.source === "github" ? "GH" : "CAL", 3))} ${trunc(x.title, WIDTH - 43)}`,
      );
    }
    if (d.deadlines.length > 8) out(c.gray(`   … and ${d.deadlines.length - 8} more`));
  }
}

// 5. draft_caption
const TOPIC = "5 AI tools that save creators 10 hours a week";
section(5, "draft_caption", `"${TOPIC}" · instagram · cta: save`);
{
  const r = await call(draftCaptionTool, { topic: TOPIC, platform: "instagram", cta: "save" }, ctx);
  if (!failed(r)) {
    const d = r.data as CaptionDraftData;
    const inner = WIDTH - 7;
    d.variants.forEach((v, i) => {
      const head = ` ${String.fromCharCode(65 + i)} · ${v.style} `;
      out(`   ${c.gray("┌─")}${c.bold(head)}${c.gray("─".repeat(Math.max(0, inner - 1 - vlen(head))) + "┐")}`);
      const line = (s: string) => out(`   ${c.gray("│")} ${padR(s, inner - 1)}${c.gray("│")}`);
      line(c.bold(trunc(v.hook, inner - 2)));
      for (const l of wrap(v.body, inner - 2, 2)) line(l);
      line(c.cyan(trunc(v.comment_question, inner - 2)));
      for (const l of wrap(v.hashtags.join(" "), inner - 2, 2)) line(c.blue(l));
      out(`   ${c.gray("└" + "─".repeat(inner) + "┘")}`);
    });
    out(c.gray(`   engine: ${d.engine} · tone: ${d.tone} · full_caption + seed_comment included in JSON`));
  }
}

// ---------- footer ----------
out();
if (failures === 0) {
  out(`${c.green("✔")} All 5 tools ran in mock mode ${c.gray("·")} source: mock`);
  out(c.gray("  connect your AI (Claude, Duet, Codex, Cursor, ChatGPT): see docs/SETUP.md"));
} else {
  out(`${c.red("✖")} ${failures} of 5 tools failed ${c.gray("·")} see errors above`);
  process.exitCode = 1;
}
