# Architecture

![Creator MCP architecture](../assets/architecture.png)

Creator MCP is one Node.js process that speaks MCP over stdio (default) or Streamable HTTP. It is split into five layers so each part can be tested on its own and so real and mock data go through exactly the same code.

```text
AI client ──MCP──▶ server ──▶ tool handler ──▶ pure logic
 (Claude,          (validate,    (fetch via          (scoring, sentiment,
  others)           rate-limit,   connectors)         urgency, captions)
                    log)              │
                                      ▼
                               connectors (mock | real) ──▶ official APIs
                                      │
                                 60s TTL cache
```

## Layers

1. **AI clients.** Claude Desktop, Claude Code, or any MCP-compatible client. They discover the tools via `tools/list` and call them with JSON arguments.
2. **MCP server** (`src/index.ts`, `src/server.ts`). Builds the server with `@modelcontextprotocol/sdk`, registers every tool from `src/tools/index.ts`, validates arguments against each tool's zod schema, applies a per-tool rate limit, and logs to stderr. `src/index.ts` picks the transport: stdio by default, Streamable HTTP with `--http`.
3. **Tools** (`src/tools/*.ts`). One file per tool exporting a `ToolDefinition`. Handlers fetch from connectors, hand the data to a pure logic module, and wrap the result in the envelope. Handlers never throw.
4. **Connectors** (`src/connectors/*.ts`). One interface per kind of source (`SocialConnector`, `DeadlineConnector`), each with a mock and a real implementation. `createConnectors(config)` picks mock or real from config and wraps read calls in a TTL cache.
5. **Output.** A single result envelope (below) that the AI turns into a plain-English answer.

## File map

| Path | Role |
|---|---|
| `src/index.ts` | Entry point. Loads config, creates the server, connects stdio or HTTP (`--http`). |
| `src/server.ts` | `createServer()`: tool registration, input validation, rate limiting, logging. |
| `src/types.ts` | Shared contract: `Post`, `Comment`, `DeadlineItem`, result envelope, every tool's output shape. |
| `src/tools/registry-types.ts` | `ToolDefinition`, `ToolContext` (connectors, config, injectable clock). |
| `src/tools/index.ts` | `tools`: the list of all five tool definitions. |
| `src/tools/get-post-analytics.ts` etc. | One file per tool: schema + handler. |
| `src/tools/best-time-logic.ts` | `rankPostingSlots()`: weekday/hour bucketing, scores shrunk toward your *median* post (so one breakout can't inflate the baseline), confidence. |
| `src/tools/comment-logic.ts` | `classifySentiment()`, `extractThemes()`, `summarizeComments()`. |
| `src/tools/deadline-logic.ts` | `classifyUrgency()`, `buildDeadlineRows()`. |
| `src/tools/caption-logic.ts` | `draftCaptions()`: seeded template engine; `normalizeHashtags()`, `assembleFullCaption()`. |
| `src/tools/caption-llm.ts` | Optional Claude caption engine (`CREATOR_MCP_CAPTION_ENGINE=llm`) with validation and template fallback. |
| `src/app/handler.ts`, `src/app/main.ts`, `app/` | The local app (`npm run app`): static UI plus a JSON API on 127.0.0.1 that calls the same tools via `runTool`. Host check and same-origin POSTs only. |
| `mac/` | The Mac app: `CreatorMCP.swift` (AppKit + WebKit window that starts the bundled Node server on a free 127.0.0.1 port and stops it on quit), `build.sh` (bundles Node + server, compiles, signs ad hoc, zips), `make-icon.swift`, `Info.plist`. |
| `src/lib/http-auth.ts` | HTTP-mode token check (bearer header or `/mcp/<token>`), startup guard for real data. |
| `src/lib/dotenv.ts` | Minimal `.env` loader (never overrides set vars; blank values count as unset). |
| `src/connectors/types.ts` | `SocialConnector`, `DeadlineConnector`, `ConnectorRegistry`. |
| `src/connectors/{instagram,youtube,github,calendar}.ts` | Real API clients. |
| `src/connectors/mock-data.ts` | Seed data and mock connectors. |
| `src/connectors/http.ts` | `fetchJson()`: 10 s timeout, one retry on network/5xx, typed errors, query strings stripped from messages. |
| `src/connectors/cached.ts` | TTL cache wrapper for real connectors (successful reads only). |
| `src/connectors/index.ts` | `createConnectors(config)`: mock vs real, plus caching. |
| `src/lib/config.ts` | `loadConfig()`: the only place env vars (and secrets) are read. |
| `src/lib/errors.ts` | `ConnectorError`, `missingCredential()`. |
| `src/lib/result.ts` | `ok()`, `fail()`, `toFailure()`, `MOCK_NOTE`. |
| `src/lib/cache.ts` | `TtlCache` with `get` / `set` / `wrap`. |
| `src/lib/logger.ts` | stderr logger with secret redaction. |
| `src/lib/validation.ts`, `src/lib/time.ts` | Shared validation helpers, timezone helpers. |

## Tools and inputs

| Tool | Input | Output `data` type |
|---|---|---|
| `get_post_analytics` | `platform: "instagram" \| "youtube"`, `limit` 1..20 (default 5), `since_days?` 1..365 | `PostAnalyticsData` |
| `best_time_to_post` | `platform`, `timezone` IANA (default `Asia/Kolkata`), `days_ahead?` 1..30 (default 7) | `BestTimeData` |
| `summarize_comments` | `platform`, `post_id?`, `latest` (default `true`), `limit` 1..200 (default 50) | `CommentSummaryData` |
| `track_deadlines` | `within_days` 1..90 (default 14), `source: "calendar" \| "github" \| "all"` (default `all`) | `DeadlinesData` |
| `draft_caption` | `topic` (2..120 chars), `platform`, `tone` (default `hinglish-creator`), `cta?: "comment" \| "share" \| "follow" \| "save"` (default `comment`), `keywords?` (max 8) | `CaptionDraftData` |

All output types are defined in `src/types.ts`.

## Result envelope

Every tool returns the same shape, as JSON text content.

**Success** (`ToolSuccess<T>`):

```json
{
  "ok": true,
  "source": "mock",
  "generated_at": "2026-12-28T09:30:00.000Z",
  "mock": true,
  "note": "MOCK DATA: realistic sample numbers, not your account. Set CREATOR_MCP_MOCK=0 and credentials for real data.",
  "data": {
    "platform": "instagram",
    "timezone": "Asia/Kolkata",
    "posts_analyzed": 24,
    "confidence": "high",
    "best_slot": {
      "weekday": "Thu",
      "hour": 19,
      "label": "Thu 19:00–20:00 (Asia/Kolkata)",
      "score": 100,
      "sample_size": 5,
      "reasoning": "…",
      "is_default": false
    },
    "ranked_slots": ["…top 3 TimeSlot objects…"],
    "next_occurrence": "2026-12-31T13:30:00.000Z",
    "note": "…"
  }
}
```

(Numbers above illustrate the shape only; see the README's demo output for real values.)

- `source` is the connector name (`instagram`, `youtube`, `github`, `calendar`, `github+calendar`) or `mock`.
- `mock: true` and `note` are present **whenever** the data is sample data, and absent otherwise.

## Error format

**Failure** (`ToolFailure`):

```json
{
  "ok": false,
  "source": "youtube",
  "generated_at": "2026-12-28T09:30:00.000Z",
  "error": "youtube: missing credential YOUTUBE_API_KEY, YOUTUBE_CHANNEL_ID (mock mode is off).",
  "hint": "Set YOUTUBE_API_KEY and YOUTUBE_CHANNEL_ID in your environment or .env, or run with CREATOR_MCP_MOCK=1 to use labelled sample data."
}
```

Connectors throw `ConnectorError` with one of these codes; `toFailure()` turns it into the envelope above:

| Code | When |
|---|---|
| `MISSING_CREDENTIAL` | Mock is off and required env vars are not set (raised at call time, not startup). |
| `AUTH_FAILED` | Upstream returned 401/403. |
| `PERMISSION_DENIED` | The token lacks a needed permission/scope. |
| `RATE_LIMITED` | Upstream returned 429. |
| `NOT_FOUND` | Post, channel or calendar doesn't exist. |
| `TIMEOUT` | No response within 10 seconds. |
| `UPSTREAM_ERROR` | Other upstream failure after one retry. |

Anything unexpected becomes `"Unexpected error: …"` with a hint to check stderr logs. Handlers never throw, so one failing connector can't crash the server.

## Caching

- `TtlCache` in `src/lib/cache.ts`, in memory, keyed per connector + method + arguments.
- Default TTL 60 seconds (`CREATOR_MCP_CACHE_TTL_MS`). No disk, no database.
- Repeated questions in one conversation ("and on YouTube?", "now show the worst post") don't re-hit APIs or quotas.

## Determinism

The parts that produce judgements are pure functions with no network, randomness or wall-clock reads (the clock is injected via `ToolContext.now`):

- **Best time:** posts bucketed by weekday + hour in the requested timezone and scored by engagement. Confidence by sample size: fewer than 8 posts → `low`, 8–19 → `medium`, 20 or more → `high`. With fewer than 5 posts it returns defaults (Tue 19:00, Thu 19:00, Sat 11:00) marked `is_default: true`.
- **Sentiment:** keyword heuristic, labelled in the `method` field, so the AI can say how it was computed.
- **Deadlines:** urgency (`overdue` / `today` / `this_week` / `later`) computed against an injected `now` in `Asia/Kolkata` by default.
- **Captions:** templates selected by a hash of the topic string, so the same input gives the same 3 variants. `engine: "template"`. With `CREATOR_MCP_CAPTION_ENGINE=llm`, `src/tools/caption-llm.ts` asks Claude for a structured output, `toCaptionDraft()` validates it against the same contract, and any failure falls back to the template engine with a note (`engine` says which ran). The engine is injectable via `ToolContext.captionLlm`, so tests never hit the network.

Same input, same output: easy to test, and easy to trust in a live demo.
