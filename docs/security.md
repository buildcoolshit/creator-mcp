# Security & permissions

Creator MCP connects an AI client to accounts a creator cares about. The defaults are chosen so that a fresh install can't change anything, leak anything, or pretend sample data is real.

## 1. Read-only by default

- **v1 has no write tools.** All five tools are registered with `readOnly: true` and only call read endpoints. Nothing is posted, edited, scheduled, replied to or deleted.
- `CREATOR_MCP_ALLOW_WRITES` exists in config (default off) and is **reserved**. In v1 it changes nothing: there is no write code to enable.
- Future write tools (see the roadmap) will need both `CREATOR_MCP_ALLOW_WRITES=1` and a per-tool confirmation step.

## 2. Official APIs only

- Instagram Graph API, YouTube Data API v3, GitHub REST API and Google Calendar API v3 are the only network targets.
- **No scraping**, no headless browsers, no unofficial or reverse-engineered Instagram endpoints.
- **No password handling.** The server never asks for, accepts or stores an account password. It uses tokens or keys you create yourself in each platform's developer console.

## 3. Secrets live only in the environment

- Credentials are read once, in `src/lib/config.ts`, from environment variables (or a local `.env` you create from `.env.example`).
- `.env`, `.env.*` (except `.env.example`) and `service-account*.json` are gitignored.
- `GOOGLE_SERVICE_ACCOUNT_JSON` should preferably be a **path** to a key file stored outside the repo.
- Error messages and hints name the **env var** that is missing or rejected, never its value.

## 4. Logging

- Logs go to **stderr only**. In stdio mode, stdout carries the MCP protocol and must stay clean.
- The logger **redacts** secret-looking fields (tokens, keys, authorization headers, service account material) before writing.
- The config object is never logged.
- Level is controlled by `CREATOR_MCP_LOG_LEVEL` (`debug` | `info` | `warn` | `error`, default `info`).

You can check this yourself:

```bash
grep -rnE "console\.log|process\.stdout" src/      # should not print secrets or protocol noise
grep -rnE "(TOKEN|API_KEY|SERVICE_ACCOUNT)" src/ | grep -i log
```

## 5. Mock data is always labelled

Mock mode (`CREATOR_MCP_MOCK=1`, the default) serves realistic sample data so the demo works with zero keys. Every mock result carries all three labels:

```json
{
  "ok": true,
  "source": "mock",
  "mock": true,
  "note": "MOCK DATA: realistic sample numbers, not your account. Set CREATOR_MCP_MOCK=0 and credentials for real data.",
  "generated_at": "…",
  "data": { "…": "…" }
}
```

With `CREATOR_MCP_MOCK=0`, a connector with missing credentials returns a `MISSING_CREDENTIAL` error at call time. It **never** falls back to sample data silently.

## 6. Commenter privacy

- `summarize_comments` uses each comment's **public handle and text only**. No names, emails, profile data or follower lists are requested.
- Nothing is persisted: no database, no files. Representative comments are truncated to 140 characters.
- The tool summarises themes and sentiment of a post's comments. It does not build profiles of individual people.

## 7. Caching

- Read calls are cached **in memory** for 60 seconds by default (`CREATOR_MCP_CACHE_TTL_MS`).
- The cache lives in the server process and disappears when it stops. Nothing is written to disk.

## 8. Rate limiting and failure handling

- Each tool has a per-tool rate limit in the server (default 30 calls per minute per tool), so a looping client can't burn through API quotas.
- Upstream `429` responses become a `RATE_LIMITED` error; `401`/`403` become `AUTH_FAILED`. Requests time out after 10 seconds and retry once on network errors and `5xx`.
- Tool handlers never throw: every failure comes back as `{ ok: false, error, hint }`, and the server keeps running.

## 9. Least-privilege scopes

| Connector | What to grant | What not to grant |
|---|---|---|
| Instagram | `instagram_basic`, `instagram_manage_insights` | `instagram_content_publish`, `instagram_manage_comments`, messaging permissions |
| YouTube | API key restricted to *YouTube Data API v3* (public data) | OAuth scopes such as `youtube` or `youtube.force-ssl` |
| GitHub | Fine-grained PAT, **read-only**: Metadata + Issues, only the repos you need | Classic PATs with `repo` scope, any write permission |
| Google Calendar | Service account, scope `calendar.readonly`; share only the calendar you want read ("See all event details") | `calendar` (read/write), domain-wide delegation |

Restrict the YouTube API key in Google Cloud Console (API restriction to YouTube Data API v3) and set an expiry on the GitHub token.

## 10. HTTP mode and remote access

`npm run start:http` serves Streamable HTTP on `127.0.0.1` only (port `CREATOR_MCP_HTTP_PORT`, default 8787). It never binds a public interface.

- **Tailscale is the only supported way in.** `tailscale serve` for your own devices (private tailnet), `tailscale funnel` for cloud apps (Claude Duet, claude.ai, ChatGPT). Don't port-forward or use other tunnels. See [SETUP.md](SETUP.md) and [DOT.md](DOT.md).
- **Token required for real data.** With `CREATOR_MCP_HTTP_TOKEN` set, every MCP request must carry it, as `Authorization: Bearer <token>` or as the `/mcp/<token>` URL that cloud connectors use. The token is compared in constant time, must be at least 24 characters, and is never logged. A wrong token in the URL looks like an unknown page (404). HTTP mode with `CREATOR_MCP_MOCK=0` refuses to start without a token.
- **Treat a Funnel URL like a password:** it carries the token. To revoke it, generate a new token and restart; the old URL stops working at once.
- Without a token, HTTP mode serves mock data only, on `127.0.0.1`.

## 11. Optional LLM caption engine

Off by default. With `CREATOR_MCP_CAPTION_ENGINE=llm`, `draft_caption` sends only the caption request (topic, platform, tone, CTA, keywords) to the Claude API, never analytics, comments or account data. Credentials are resolved by the Anthropic SDK (`ant auth login` or `ANTHROPIC_API_KEY`); the server never reads, logs or returns them, and API error bodies are not passed through to tool output. The request fields are wrapped as data in the prompt, and the reply is schema-checked and validated before use; anything off-spec falls back to templates.

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

- Use GitHub's private vulnerability reporting: the repository's **Security** tab → **Report a vulnerability**.
- Include what you found, steps to reproduce, and the impact. Don't include real tokens; if you think one leaked, revoke it first.
- We aim to acknowledge reports within a few days and will credit you in the fix unless you prefer otherwise.
