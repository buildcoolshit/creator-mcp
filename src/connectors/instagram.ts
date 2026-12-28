/**
 * Instagram connector: official Instagram Graph API (graph.facebook.com), read-only.
 *
 * Requirements (Meta's rules, not ours):
 * - An Instagram Business or Creator account linked to a Facebook Page.
 * - A Meta app with the `instagram_basic` and `instagram_manage_insights` permissions
 *   (plus `pages_show_list` / `pages_read_engagement` to obtain the token). Using it for accounts
 *   other than the app's developers/testers requires Meta App Review.
 * - Env: INSTAGRAM_ACCESS_TOKEN (long-lived user/page token), INSTAGRAM_USER_ID (the IG business account id).
 *
 * The token is sent as the `access_token` query parameter as Meta documents; fetchJson strips the
 * query string from every error message, and this module never logs URLs.
 */
import type { Comment, Post } from "../types.js";
import type { SocialConnector } from "./types.js";
import type { Config } from "../lib/config.js";
import { ConnectorError, missingCredential } from "../lib/errors.js";
import { fetchJson } from "./http.js";

const GRAPH = "https://graph.facebook.com/v21.0";
const ENV = ["INSTAGRAM_ACCESS_TOKEN", "INSTAGRAM_USER_ID"];
const DAY = 86_400_000;

interface IgMedia {
  id: string;
  caption?: string;
  media_type?: string;
  permalink?: string;
  timestamp: string;
  like_count?: number;
  comments_count?: number;
}
interface IgInsight {
  name: string;
  values?: { value: number }[];
  total_value?: { value: number };
}
interface IgComment {
  id: string;
  text?: string;
  username?: string;
  timestamp: string;
  like_count?: number;
}

function firstLine(caption: string | undefined): string {
  const line = (caption ?? "")
    .split("\n")
    .map((s) => s.trim())
    .find((s) => s.length > 0);
  return line ?? "(no caption)";
}

function insightValue(data: IgInsight[], name: string): number | undefined {
  const m = data.find((d) => d.name === name);
  if (!m) return undefined;
  const v = m.total_value?.value ?? m.values?.[0]?.value;
  return typeof v === "number" ? v : undefined;
}

export class InstagramConnector implements SocialConnector {
  readonly name = "instagram" as const;
  readonly isMock = false;

  constructor(private readonly cfg: Config["instagram"]) {}

  private creds(): { token: string; userId: string } {
    const missing = [];
    if (!this.cfg.accessToken) missing.push(ENV[0]);
    if (!this.cfg.userId) missing.push(ENV[1]);
    if (missing.length) throw missingCredential("instagram", missing);
    return { token: this.cfg.accessToken!, userId: this.cfg.userId! };
  }

  private url(path: string, params: Record<string, string>, token: string): string {
    const qs = new URLSearchParams({ ...params, access_token: token });
    return `${GRAPH}/${path}?${qs.toString()}`;
  }

  private get<T>(path: string, params: Record<string, string>, token: string): Promise<T> {
    return fetchJson<T>(this.url(path, params, token), { connector: "instagram", authEnvVars: ENV });
  }

  /**
   * Views + shares for one media. Newer media expose `views`; older media or some types do not,
   * so fall back to `plays`, then `reach`, then 0. Insight failures never fail the whole listing.
   */
  private async insights(mediaId: string, token: string): Promise<{ views: number; shares: number | null }> {
    for (const metric of ["views,shares", "plays,shares", "reach,shares", "reach"]) {
      try {
        const res = await this.get<{ data: IgInsight[] }>(`${mediaId}/insights`, { metric }, token);
        const data = res.data ?? [];
        const views = insightValue(data, "views") ?? insightValue(data, "plays") ?? insightValue(data, "reach") ?? 0;
        const shares = insightValue(data, "shares") ?? null;
        return { views, shares };
      } catch (e) {
        // Unsupported metric for this media type -> try the next combination. Auth/rate errors bubble up.
        if (e instanceof ConnectorError && e.code === "UPSTREAM_ERROR") continue;
        throw e;
      }
    }
    return { views: 0, shares: null };
  }

  async listPosts(opts: { limit: number; sinceDays?: number }): Promise<Post[]> {
    const { token, userId } = this.creds();
    const limit = Math.max(1, Math.min(opts.limit, 50));
    const res = await this.get<{ data: IgMedia[] }>(
      `${encodeURIComponent(userId)}/media`,
      { fields: "id,caption,media_type,permalink,timestamp,like_count,comments_count", limit: String(limit) },
      token,
    );
    let media = (res.data ?? []).slice().sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
    if (opts.sinceDays !== undefined) {
      const cutoff = Date.now() - opts.sinceDays * DAY;
      media = media.filter((m) => Date.parse(m.timestamp) >= cutoff);
    }
    media = media.slice(0, limit);

    const insights = await Promise.all(media.map((m) => this.insights(m.id, token)));
    return media.map((m, i): Post => ({
      id: m.id,
      platform: "instagram",
      title: firstLine(m.caption),
      published_at: new Date(m.timestamp).toISOString(),
      views: insights[i].views,
      likes: m.like_count ?? 0,
      comments: m.comments_count ?? 0,
      shares: insights[i].shares,
      url: m.permalink ?? `https://www.instagram.com/`,
    }));
  }

  async listComments(postId: string, opts: { limit: number }): Promise<Comment[]> {
    const { token } = this.creds();
    const limit = Math.max(1, Math.min(opts.limit, 100));
    const res = await this.get<{ data: IgComment[] }>(
      `${encodeURIComponent(postId)}/comments`,
      { fields: "id,text,username,timestamp,like_count", limit: String(limit) },
      token,
    );
    return (res.data ?? [])
      .map((c): Comment => ({
        id: c.id,
        post_id: postId,
        author_handle: c.username ? `@${c.username}` : "@unknown",
        text: c.text ?? "",
        published_at: new Date(c.timestamp).toISOString(),
        like_count: c.like_count ?? 0,
      }))
      .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))
      .slice(0, limit);
  }
}
