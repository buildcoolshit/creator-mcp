# Connectors

Each data source sits behind a small read-only interface (`src/connectors/types.ts`):

- `SocialConnector` (Instagram, YouTube): `listPosts({ limit, sinceDays })`, `listComments(postId, { limit })`, newest first.
- `DeadlineConnector` (GitHub, Calendar): `listDeadlines({ withinDays, now })`, items due from 7 days ago up to `withinDays` ahead.

`createConnectors(config)` in `src/connectors/index.ts` returns either all mock connectors (`CREATOR_MCP_MOCK=1`, default) or all real ones (`CREATOR_MCP_MOCK=0`). Read calls are cached in memory for 60s.

**Shared behaviour of real clients**

- `fetch` with a 10-second timeout (AbortController).
- One retry on network errors and `5xx`.
- `429` → `RATE_LIMITED`, `401`/`403` → `AUTH_FAILED`, other failures → `UPSTREAM_ERROR` / `NOT_FOUND` / `TIMEOUT`.
- Missing env vars → `MISSING_CREDENTIAL` naming the variables, raised **when the tool is called**, not at startup. So you can configure only YouTube and the other connectors fail politely.
- Tokens are sent only in request headers or query params to the official API host, and are never logged.

**Mock mode**

Mock connectors serve realistic, fixed seed data from `src/connectors/mock-data.ts`: posts with varied engagement across weekdays and hours, comments with mixed sentiment, and upcoming GitHub/Calendar deadlines relative to the current date. Every result built from mock data carries `source: "mock"`, `mock: true` and a note. Mock mode never calls the network.


---

## Instagram (Instagram Graph API)

| | |
|---|---|
| Env vars | `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_USER_ID` |
| Permissions | `instagram_basic`, `instagram_manage_insights` |
| Account needed | Instagram **Business or Creator** account, linked to a **Facebook Page**, plus a Meta developer app |
| Used by | `get_post_analytics`, `best_time_to_post`, `summarize_comments` (`platform: "instagram"`) |

**Endpoints (Graph API `https://graph.facebook.com/v21.0`, read only)**

- `GET /{ig-user-id}/media`: recent media with `id, caption, timestamp, like_count, comments_count, permalink, media_type`.
- `GET /{media-id}/insights`: per-post views and shares (needs `instagram_manage_insights`). Metric names differ by media type, so the client tries `views,shares`, then `plays,shares`, `reach,shares`, `reach`; `shares` is `null` when unavailable.
- `GET /{media-id}/comments`: comment `id`, `text`, `timestamp`, `username`, `like_count`.

**Getting a token**

1. Convert your Instagram account to Professional (Creator or Business) and link it to a Facebook Page.
2. Create an app at developers.facebook.com and add the Instagram Graph API product.
3. Generate a user token with `instagram_basic` + `instagram_manage_insights` (and `pages_show_list` / `pages_read_engagement` if the token tool asks for them to resolve the Page), then exchange it for a long-lived token (about 60 days).
4. Find your numeric Instagram user ID via `GET /me/accounts` → Page → `instagram_business_account`.

**Blocked on app review?** For your **own** account, no: in development mode, people with a role on the app (admin/developer/tester) can use these permissions. Serving **other** creators' accounts requires Meta app review and business verification. Long-lived tokens expire, so refresh them periodically.

**Not available:** personal (non-professional) Instagram accounts, Stories after they expire, any write action.

---

## YouTube (YouTube Data API v3)

| | |
|---|---|
| Env vars | `YOUTUBE_API_KEY`, `YOUTUBE_CHANNEL_ID` |
| Auth | API key (public data only), no OAuth |
| Used by | `get_post_analytics`, `best_time_to_post`, `summarize_comments` (`platform: "youtube"`) |

**Endpoints**

- `GET /youtube/v3/channels?part=contentDetails&id={channelId}`: find the uploads playlist.
- `GET /youtube/v3/playlistItems?part=contentDetails&playlistId=…`: recent video IDs.
- `GET /youtube/v3/videos?part=snippet,statistics&id=…`: title, publish time, views, likes, comment count.
- `GET /youtube/v3/commentThreads?part=snippet&videoId=…`: top-level comments (author display name/handle, text, time, likes).

**Getting a key**

1. Google Cloud Console → create/select a project → **APIs & Services → Library** → enable **YouTube Data API v3**.
2. **Credentials → Create credentials → API key.** Restrict it to the YouTube Data API v3.
3. Channel ID: YouTube → **Settings → Advanced settings** (starts with `UC`).

**Limits:** public statistics only. **Shares are not exposed** by the Data API, so `shares` is `null` and engagement uses likes + comments. Watch time, retention and impressions need the YouTube Analytics API with OAuth (not in v1). Requests count against the project's daily quota. Comments disabled on a video → empty comment list.

**Blocked on app review?** No.

---

## GitHub (REST API)

| | |
|---|---|
| Env vars | `GITHUB_TOKEN`, `GITHUB_USERNAME` |
| Token | Fine-grained personal access token, **read-only**: *Metadata* and *Issues* |
| Used by | `track_deadlines` (`source: "github"` or `"all"`) |

**What counts as a deadline:** open milestones with a `due_on` date in your 10 most recently pushed repos, plus (with a token) open issues assigned to you whose milestone has a due date.

**Endpoints**

- `GET /users/{username}/repos?sort=pushed&per_page=10`: your most recently active repos.
- `GET /repos/{owner}/{repo}/milestones?state=open`: milestones with `due_on` in the window.
- `GET /issues?filter=assigned&state=open` (token only): assigned issues; pull requests are skipped.

`GITHUB_USERNAME` is required. `GITHUB_TOKEN` is optional but recommended: without it only public repos are read, GitHub's 60 requests/hour anonymous limit applies, and assigned issues are skipped.

Requests send `Authorization: Bearer <token>` and `X-GitHub-Api-Version` headers.

**Getting a token:** GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate**. Select only the repos you need, set *Metadata: Read* and *Issues: Read*, and set an expiry.

**Blocked on app review?** No.

---

## Google Calendar (Calendar API v3)

| | |
|---|---|
| Env vars | `GOOGLE_CALENDAR_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON` |
| Auth | Service account, scope `https://www.googleapis.com/auth/calendar.readonly` |
| Used by | `track_deadlines` (`source: "calendar"` or `"all"`) |

**Endpoints** (no `googleapis` dependency: the RS256 JWT is signed with `node:crypto`, and the access token is cached until 60 s before expiry)

- `POST https://oauth2.googleapis.com/token`: exchange a signed service-account JWT for a short-lived access token (read-only scope).
- `GET /calendar/v3/calendars/{calendarId}/events?timeMin=…&timeMax=…&singleEvents=true&orderBy=startTime`: events in the window.

**Setup**

1. Google Cloud Console → enable **Google Calendar API**.
2. **IAM & Admin → Service accounts → Create**, then **Keys → Add key → JSON**. Save the file **outside the repo**.
3. In Google Calendar → your calendar's **Settings and sharing → Share with specific people**, add the service account's email (`…@….iam.gserviceaccount.com`) with **See all event details**.
4. `GOOGLE_CALENDAR_ID` = the calendar ID from **Integrate calendar** (your Gmail address for the primary calendar).
5. `GOOGLE_SERVICE_ACCOUNT_JSON` = absolute path to the key file (recommended) or the inline JSON on one line.

**Blocked on app review?** No: a service account reading a calendar you shared with it needs no OAuth consent screen. Domain-wide delegation is not used.

---

## Summary: what works with keys today

| Connector | Works with your own credentials | Needs Meta/Google review |
|---|---|---|
| Instagram | Yes, for your own professional account (app in dev mode, you have a role on it) | Only to serve other people's accounts |
| YouTube | Yes (public data) | No |
| GitHub | Yes | No |
| Google Calendar | Yes (shared with a service account) | No |
