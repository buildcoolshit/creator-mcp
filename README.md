<!--
  HERO IMAGE: the architecture diagram is used as the hero until the Tinku banner exists.
  Once assets/hero.png is committed, swap the src below to "assets/hero.png"
  (prompt and specs: docs/tinku-asset-prompts.md). GitHub strips onerror, so there is
  no automatic fallback: only point at hero.png after the file is in the repo.
-->
<p align="center">
  <img src="assets/architecture.png" alt="Creator MCP: AI clients talk to one MCP server, which runs five read-only tools over Instagram, YouTube, GitHub and Google Calendar connectors" width="100%">
</p>

<h1 align="center">Creator MCP</h1>

<p align="center"><strong>One MCP server for a creator's whole workflow.</strong></p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <img alt="Node >= 22.12" src="https://img.shields.io/badge/node-%3E%3D22.12-339933?logo=node.js&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white">
  <img alt="MCP" src="https://img.shields.io/badge/MCP-server-111827">
  <a href="https://github.com/buildcoolshit/creator-mcp/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/buildcoolshit/creator-mcp/actions/workflows/ci.yml/badge.svg"></a>
</p>

---

## What is this?

Creator MCP is a [Model Context Protocol](https://modelcontextprotocol.io) server that gives AI clients such as Claude Desktop read-only access to a creator's Instagram, YouTube, GitHub and Google Calendar.
It exposes five focused tools (analytics, best posting time, comment themes, deadlines and caption drafts) that return structured, clearly sourced JSON.
It runs with zero API keys in mock mode, and every mock result is labelled as mock.

So you can ask, in plain English:

> *"Why did my last reel flop? When should I post the next one? Draft the caption and remind me before the hackathon deadline."*

…and the AI answers from tool calls, not guesses.

## Architecture

<p align="center">
  <img src="assets/architecture.png" alt="Creator MCP architecture diagram" width="100%">
</p>

| Layer | What it does |
|---|---|
| **1. AI clients** | Claude Desktop / Claude Code, or any MCP-compatible client. They see the same five tools. |
| **2. MCP server** | `src/server.ts` registers tools, validates inputs with zod, applies per-tool rate limits, logs to stderr with secret redaction. Transport: stdio (default) or Streamable HTTP. |
| **3. Tools** | Five read-only tools in `src/tools/`. Scoring, sentiment, deadline and caption logic are pure, deterministic functions. |
| **4. Connectors** | `src/connectors/`: one interface per data source, each with a mock and a real implementation (official APIs only). Read calls go through a 60s in-memory cache. |
| **5. Output** | Every tool returns the same envelope: `ok`, `source`, `generated_at`, `data` (or `error` + `hint`), plus `mock: true` and a note when the data is sample data. |

**How a request flows**

1. **Creator asks** in Claude: *"When should I post my next reel?"*
2. **AI picks a tool:** `best_time_to_post { platform: "instagram", timezone: "Asia/Kolkata" }`.
3. **MCP validates** the input schema and the rate limit, then calls the handler.
4. **Connector fetches** recent posts (real API or labelled mock data, cached for 60s).
5. **Clean answer back:** structured JSON, which the AI turns into plain English.

More detail: [docs/architecture.md](docs/architecture.md).

## Tools

All five tools are read-only. None of them posts, edits or deletes anything.

| Tool | What it does | Example prompt |
|---|---|---|
| `get_post_analytics` | Recent Instagram or YouTube posts with views, likes, comments, shares and engagement rate; best/worst post and a one-line observation computed from the numbers. | *"Why did my last reel flop compared to the others?"* |
| `best_time_to_post` | Buckets past posts by weekday and hour in your timezone (default `Asia/Kolkata`), ranks the top 3 slots with score, sample size and reasoning, plus a confidence level. Falls back to labelled defaults when there is too little data. | *"When should I post my next reel?"* |
| `summarize_comments` | Sentiment split (deterministic keyword heuristic, labelled as such), recurring themes, up to 3 representative comments and suggested reply angles for a post. | *"What are people saying on my latest video?"* |
| `track_deadlines` | Upcoming deadlines from Google Calendar and GitHub, sorted by due date with days left and urgency (`overdue` / `today` / `this_week` / `later`). | *"What's due in the next two weeks? Remind me before the hackathon deadline."* |
| `draft_caption` | Exactly 3 caption variants: hook, body, comment question, 5 to 8 hashtags, a seed comment and a ready-to-paste full caption. Template engine by default, no key needed; optional Claude-written captions with `CREATOR_MCP_CAPTION_ENGINE=llm`. | *"Draft a Hinglish caption for my reel on building an MCP server, CTA: save."* |

Full input/output reference: [docs/architecture.md](docs/architecture.md#tools-and-inputs).

## Get started

1. **Install and run the demo** (Node.js 22.12 or newer, no API keys):

   ```bash
   git clone https://github.com/buildcoolshit/creator-mcp.git
   cd creator-mcp
   npm install
   npm run build
   npm run demo      # all 5 tools against labelled mock data
   npm run app       # opens the Creator MCP app in your browser
   ```

2. **Connect your AI.** Claude Desktop, Claude Code, Codex and Cursor run it on your own computer. Claude Duet, Claude on claude.ai and ChatGPT reach it through Tailscale, with a secret token. Every client has its own short section in the **[setup guide](docs/SETUP.md)**.
3. **Ask your first question**, still on sample data: *"Use creator-mcp: why did my last reel flop, and when should I post the next one?"* When that works, switch on real data one connector at a time ([Real connectors](#real-connectors)).

**Paste this into your AI to begin:**

```text
Help me set up Creator MCP (https://github.com/buildcoolshit/creator-mcp) on this computer.
Follow docs/SETUP.md step by step: check Node.js is 22.12 or newer, clone, npm install,
npm run build, npm run demo. Then connect it to you (the AI I am talking to) using the
section of docs/SETUP.md for this client. Stay in mock mode (CREATOR_MCP_MOCK=1) until the
demo works. Never ask me to paste API keys or tokens into this chat: I will put them in
.env myself. When connected, call best_time_to_post and tell me the source it reports.
```

## The app

`npm run app` opens a small dashboard at `http://127.0.0.1:8788`, in the style of [Limmr](https://github.com/afknavs/limmr):

- **Home:** typical engagement, best time to post, deadlines this week, an engagement-by-hour heatmap, and the mood of your latest post's comments.
- **Posts, Best time, Comments, Deadlines, Captions:** one page per tool, with copy buttons for captions and reply ideas.
- **Accounts:** whether each connector is set up (yes or no only, never the key) and the exact steps and `.env` lines to connect it.
- **Your AIs:** copy-ready setup for Claude, Claude Duet, ChatGPT, Codex and Cursor, with this computer's real path already filled in.

It runs the same read-only tools your AI uses, so both always show the same numbers. It only listens on your own computer, and a "sample data" label stays on screen until you switch to real data.

### Mac app

The same app also comes as a normal Mac app, **Creator MCP.app**. It carries its own copy of Node.js, so the person using it needs no Node, npm or terminal.

- **Build it:** `./mac/build.sh` (needs Xcode command line tools and the official Node.js from nodejs.org). It writes `dist-mac/Creator MCP.app` and a zip. Set `ARCH=x86_64` for Intel Macs or `ARCH=universal` for both.
- **Settings** live in `~/Library/Application Support/Creator MCP/.env`. Open it from the menu bar: **Creator MCP → Edit Settings (.env)…**, then **Restart Server**.
- **Your AIs** pages inside the app give setup that points at the app's own Node, so Claude Desktop, Claude Code, Codex and Cursor work without installing anything else. Keep the app in `/Applications` so those paths stay valid.
- **First open:** the app isn't notarized by Apple yet, so macOS warns the first time. Open **System Settings → Privacy & Security** and click **Open Anyway**.

## Where it runs

| Setup | How it works | Guide |
|---|---|---|
| **This computer** | Your AI app starts the server itself over stdio. Nothing listens on the network. | [SETUP.md §3](docs/SETUP.md#3-connect-your-ai) |
| **A dot** (an always-on Linux box) | The server runs as a service in HTTP mode on `127.0.0.1`, guarded by a token. Your devices reach it over your private Tailscale network (`tailscale serve`). | [DOT.md](docs/DOT.md) |
| **Claude Duet, claude.ai, ChatGPT** | These apps run in the cloud, so they need a public HTTPS address. That comes only from **Tailscale Funnel** in front of HTTP mode, with the token in the URL. | [SETUP.md: hosted clients](docs/SETUP.md#hosted-clients-claude-duet-claudeai-chatgpt) |

## Real connectors

Set `CREATOR_MCP_MOCK=0` and fill in only the connectors you use (copy `.env.example` to `.env`). A connector with missing credentials returns a clear `MISSING_CREDENTIAL` error naming the env vars; it never silently serves fake data.

| Connector | Env vars | Where to get it | What it unlocks | Needs app review? |
|---|---|---|---|---|
| **Instagram** (Graph API) | `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_USER_ID` | A Meta developer app, an Instagram **Business or Creator** account linked to a **Facebook Page**, and a long-lived token with `instagram_basic` + `instagram_manage_insights`. | `get_post_analytics`, `best_time_to_post`, `summarize_comments` for Instagram | Not for your own account while the app is in development mode and you hold a role on it. Serving other people's accounts needs Meta app review. |
| **YouTube** (Data API v3) | `YOUTUBE_API_KEY`, `YOUTUBE_CHANNEL_ID` | Google Cloud Console → enable *YouTube Data API v3* → Credentials → API key. Channel ID (`UC…`) from YouTube → Settings → Advanced settings. | Same three tools for YouTube, using **public** data (views, likes, comments; shares are not exposed by this API and are returned as `null`). | No. Subject to the daily API quota. |
| **GitHub** (REST) | `GITHUB_TOKEN`, `GITHUB_USERNAME` | GitHub → Settings → Developer settings → **Fine-grained token**, read-only: *Metadata* and *Issues*. | `track_deadlines` (source `github`) | No. |
| **Google Calendar** | `GOOGLE_CALENDAR_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON` | Google Cloud → create a **service account** → JSON key. Enable the Calendar API. Share your calendar with the service account's email. Scope: `calendar.readonly`. | `track_deadlines` (source `calendar`) | No (service account, your own calendar). |

Per-connector endpoints, scopes and limits: [docs/connectors.md](docs/connectors.md).

### Optional: Claude-written captions

`draft_caption` uses deterministic templates by default. To have Claude write the three variants instead:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
export CREATOR_MCP_CAPTION_ENGINE=llm
```

- **Model:** `claude-opus-5-6` by default (override with `CREATOR_MCP_LLM_MODEL`), effort `low` (`CREATOR_MCP_LLM_EFFORT`). Opus 5.6 needs 30-day data retention; organizations on zero data retention should set `CREATOR_MCP_LLM_MODEL=claude-opus-5-5`.
- **What is sent:** only the caption request (topic, platform, tone, CTA, keywords). No analytics, comments or account data.
- **Safety net:** the reply is a schema-checked structured output, validated again by the server (exactly 3 styles, no hook that opens with the topic, 5–8 clean hashtags). Server-side refusal fallback is enabled on supported models. On any error (no credentials, rate limit, off-spec output) the tool returns the template drafts with a note saying why. `engine` in the result tells you which ran.
- **Cost:** each call is a billed Claude API request. The template engine stays free.

## Security & permissions

- **Read-only by default.** v1 ships no write tools; nothing is posted, edited or deleted. `CREATOR_MCP_ALLOW_WRITES` is reserved for the future and does nothing today.
- **Official APIs only.** No scraping, no unofficial Instagram automation, no password handling.
- **Secrets via environment only.** `.env` is gitignored, tokens are never logged (the logger redacts secrets and writes to stderr only, keeping the stdio protocol clean).
- **Mock data is always labelled:** `source: "mock"`, `mock: true` and a `note` on every mock result.
- **No commenter profiling.** Comment tools use public handles and text only; nothing is stored.
- **Least privilege:** read-only scopes per connector, 60s in-memory cache only, per-tool rate limits.

Full policy and how to report a vulnerability: [docs/security.md](docs/security.md).

## Demo output

Real output of `npm run demo` (mock mode, captured 28 Dec 2026; dates are relative to the day you run it):

```text
╭──────────────────────────────────────────────────────────────────────────╮
│ CREATOR MCP · demo · MOCK DATA (sample numbers)                          │
│ 5 read-only MCP tools · Instagram · YouTube · GitHub · Google Calendar   │
╰──────────────────────────────────────────────────────────────────────────╯

 1  get_post_analytics  instagram · last 10 posts
      Post                                 Views   Likes  Cmts Shares     ER
      I tried 5 AI video editors so you…    3.1k     140    40     12   6.2%
      GitHub Copilot ka secret feature …   17.4k    1.5k   104    330  11.1%
      Claude se poori website 10 min me…   16.8k    1.4k    96    310  10.9%
      Weekend project: AI resume review…   11.2k     720    48    130   8.0%
      ChatGPT vs Claude for coding: qui…    7.4k     410    27     60   6.7%
      3 AI tools jo har student ko pata…   14.9k    1.3k    88    270  10.9%
      Open-source AI models you can run…    9.3k     560    36     90   7.4%
   ▲  I built an AI that replies to my …  186.4k    9.8k   640  29.4k  21.4%
   ▼  5 websites every developer should…    5.1k     240    18     30   5.7%
      Notion + AI = second brain? Mera …    9.8k     610    39    105   7.7%
   10 posts · 281.4k total views · 28.1k avg
   → Shares are 3.0x likes on your best post ("I built an AI that replies
     to my DMs in…"), vs 0.17x on your other posts: people are sending it
     around.

 2  best_time_to_post  instagram · Asia/Kolkata
   1. Thu 19:00 ████████████████████ 100 n=5
   2. Tue 19:00 █████████████░░░░░░░  64 n=5
   3. Sat 11:00 ██████████░░░░░░░░░░  51 n=3
   confidence high (24 posts analysed)
   → 5 posts here averaged 18.7% engagement vs your typical 7.9% (2.4x your
     typical rate).
   → next slot: Thu 31 Dec 19:00 IST

 3  summarize_comments  instagram · latest post
   40 of 40 comments · keyword heuristic (deterministic)
   ███████████▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒░░░  38% pos · 53% neu · 10% neg
   themes  questions (10) · editing/visuals (7) · wants tutorial/part 2 (7)…
   ● @mock_viewer_07  Editing next level hai bhai 🔥 transitions were so s…
   ● @mock_viewer_24  Too long for a reel yaar, I skipped halfway
   ● @mock_viewer_15  Please make a part 2 with the paid tools!
   → reply angle: Several open questions: answer the most-liked one
     publicly; it doubles as an FAQ for everyone else.

 4  track_deadlines  calendar + github · next 30 days
   OVERDUE   Sun 27 Dec 18:00  1d ago  GH  #12 Handle YouTube quota errors …
   THIS WEEK Tue 29 Dec 19:00   in 1d  CAL Posting slot: reel "MCP demo in …
   THIS WEEK Thu 31 Dec 23:59   in 3d  CAL Mock Hackathon 2026: final proje…
   later     Wed 06 Jan 12:00   in 8d  GH  creator-mcp: v1.0 launch (milest…
   later     Sun 17 Jan 18:00  in 20d  CAL Creator meetup talk: slides due

 5  draft_caption  "5 AI tools that save creators 10 hours a week" · instagram · cta: save
   ┌─ A · curiosity ─────────────────────────────────────────────────────┐
   │ Ye galti zyaadatar creators karte hain… kya tum bhi? 👀             │
   │ 5 AI tools that save creators 10 hours a week ka ye simple sa       │
   │ tareeka bahut kam log use karte hain. 30 second do, farak khud dik… │
   │ Baad mein dhoondhna na pade, isliye save kar lo. Kaunsa tip best l… │
   │ #aitools #ai #tools #creators #reels #creatortips #indiancreators   │
   │ #contentcreator                                                     │
   └─────────────────────────────────────────────────────────────────────┘
   ┌─ B · bold-claim ────────────────────────────────────────────────────┐
   │ Agar tum ye already karte ho, toh tum top 1% mein ho 🔥             │
   │ 5 AI tools that save creators 10 hours a week pe maine jo seekha,   │
   │ sab seedha yahan hai. No fluff, sirf wo jo actually kaam karta hai. │
   │ Kaunsa point tum pehle try karoge? Save kar lo, baad mein kaam aay… │
   │ #aitools #ai #tools #creators #reels #creatortips #indiancreators   │
   │ #contentcreator                                                     │
   └─────────────────────────────────────────────────────────────────────┘
   ┌─ C · story ─────────────────────────────────────────────────────────┐
   │ Ye wahi cheez hai jo kaash kisi ne mujhe pehle bata di hoti.        │
   │ 5 AI tools that save creators 10 hours a week ke saath mera pehla   │
   │ experience disaster tha. Yahan wo sab hai jo maine galat kiya, taa… │
   │ Ye list kab use karoge? Abhi save kar lo 📌                         │
   │ #aitools #ai #tools #creators #reels #creatortips #indiancreators   │
   │ #contentcreator                                                     │
   └─────────────────────────────────────────────────────────────────────┘
   engine: template · tone: hinglish-creator · full_caption + seed_comment included in JSON

✔ All 5 tools ran in mock mode · source: mock
  connect your AI (Claude, Duet, Codex, Cursor, ChatGPT): see docs/SETUP.md
```

## Roadmap

- **Write actions behind permissions:** opt-in via `CREATOR_MCP_ALLOW_WRITES=1` *and* a per-tool confirmation step (e.g. schedule a post, reply to a comment).
- **More connectors:** X and LinkedIn.
- **Hosted HTTP mode with OAuth**, so remote clients such as ChatGPT connectors can use it over public HTTPS.
- **Analytics history store**, to track trends beyond what the platform APIs return per call.
- **Claude-assisted analysis:** optional plain-English explanations of `get_post_analytics` and comment themes, behind the same opt-in pattern as the caption engine.

## Project structure

```text
creator-mcp/
├── src/
│   ├── index.ts            # entry: stdio (default) or --http
│   ├── server.ts           # createServer(): tool registry, validation, rate limits
│   ├── types.ts            # shared contract: data + result envelope types
│   ├── tools/              # 5 tools + pure logic; optional Claude caption engine (caption-llm.ts)
│   ├── connectors/         # instagram, youtube, github, calendar, mock-data
│   ├── app/                # npm run app: local API for the dashboard
│   └── lib/                # config, logger, cache, errors, result, validation, time
├── app/                    # the dashboard UI (plain HTML, CSS, JS)
├── mac/                    # the Mac app: Swift window + build script
├── tests/                  # vitest: logic, tools, mock connectors, server, caption engine
├── examples/               # demo.ts, claude_desktop_config.json
├── docs/                   # SETUP (connect any AI), DOT (Linux + Tailscale), security, architecture, connectors
├── assets/                 # architecture.png (+ hero/social/logo when ready)
├── .github/workflows/ci.yml  # lint, typecheck, build, test, demo on Node 22 + 24
└── .env.example
```

## Contributing

Issues and PRs are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, how to add a tool or connector, and the PR checklist.

## License

[MIT](LICENSE) © 2026 Creator MCP contributors
