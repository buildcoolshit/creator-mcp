/**
 * YouTube connector: official YouTube Data API v3, read-only, API key auth.
 *
 * - Env: YOUTUBE_API_KEY (Google Cloud project with "YouTube Data API v3" enabled),
 *        YOUTUBE_CHANNEL_ID (the UC... id of the channel; public data only).
 * - The key is sent in the `X-goog-api-key` header, so it never appears in a URL.
 * - Quota: channels + playlistItems + videos = 3 units per listing; commentThreads = 1 unit.
 * - shares is always null: the Data API does not expose share counts (YouTube Analytics API does,
 *   but that needs OAuth; see roadmap).
 */
import type { Comment, Post } from "../types.js";
import type { SocialConnector } from "./types.js";
import type { Config } from "../lib/config.js";
import { ConnectorError, missingCredential } from "../lib/errors.js";
import { fetchJson } from "./http.js";

const API = "https://www.googleapis.com/youtube/v3";
const ENV = ["YOUTUBE_API_KEY", "YOUTUBE_CHANNEL_ID"];
const DAY = 86_400_000;

interface ChannelsRes {
  items?: { contentDetails?: { relatedPlaylists?: { uploads?: string } } }[];
}
interface PlaylistItemsRes {
  items?: { contentDetails?: { videoId?: string; videoPublishedAt?: string } }[];
}
interface VideosRes {
  items?: {
    id: string;
    snippet?: { title?: string; publishedAt?: string };
    statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
  }[];
}
interface CommentThreadsRes {
  items?: {
    id: string;
    snippet?: {
      topLevelComment?: {
        id: string;
        snippet?: {
          authorDisplayName?: string;
          textOriginal?: string;
          textDisplay?: string;
          publishedAt?: string;
          likeCount?: number;
        };
      };
    };
  }[];
}

const num = (s: string | undefined) => (s === undefined ? 0 : Number(s) || 0);

export class YouTubeConnector implements SocialConnector {
  readonly name = "youtube" as const;
  readonly isMock = false;
  private uploadsPlaylist?: string;

  constructor(private readonly cfg: Config["youtube"]) {}

  private creds(): { key: string; channelId: string } {
    const missing = [];
    if (!this.cfg.apiKey) missing.push(ENV[0]);
    if (!this.cfg.channelId) missing.push(ENV[1]);
    if (missing.length) throw missingCredential("youtube", missing);
    return { key: this.cfg.apiKey!, channelId: this.cfg.channelId! };
  }

  private get<T>(path: string, params: Record<string, string>, key: string): Promise<T> {
    return fetchJson<T>(`${API}/${path}?${new URLSearchParams(params).toString()}`, {
      connector: "youtube",
      headers: { "X-goog-api-key": key },
      authEnvVars: ["YOUTUBE_API_KEY"],
    });
  }

  private async uploads(key: string, channelId: string): Promise<string> {
    if (this.uploadsPlaylist) return this.uploadsPlaylist;
    const res = await this.get<ChannelsRes>("channels", { part: "contentDetails", id: channelId }, key);
    const id = res.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
    if (!id) {
      throw new ConnectorError(
        "youtube",
        "NOT_FOUND",
        "youtube: channel not found or has no uploads playlist.",
        "Check YOUTUBE_CHANNEL_ID: it should be the channel id that starts with UC (not the @handle).",
      );
    }
    this.uploadsPlaylist = id;
    return id;
  }

  async listPosts(opts: { limit: number; sinceDays?: number }): Promise<Post[]> {
    const { key, channelId } = this.creds();
    const limit = Math.max(1, Math.min(opts.limit, 50));
    const playlistId = await this.uploads(key, channelId);
    const pl = await this.get<PlaylistItemsRes>(
      "playlistItems",
      { part: "contentDetails", playlistId, maxResults: String(limit) },
      key,
    );
    const ids = (pl.items ?? []).map((i) => i.contentDetails?.videoId).filter((v): v is string => !!v);
    if (ids.length === 0) return [];

    const vids = await this.get<VideosRes>("videos", { part: "snippet,statistics", id: ids.join(",") }, key);
    let posts = (vids.items ?? []).map((v): Post => ({
      id: v.id,
      platform: "youtube",
      title: v.snippet?.title ?? "(untitled)",
      published_at: new Date(v.snippet?.publishedAt ?? 0).toISOString(),
      views: num(v.statistics?.viewCount),
      likes: num(v.statistics?.likeCount), // 0 when the creator hides likes
      comments: num(v.statistics?.commentCount),
      shares: null,
      url: `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`,
    }));
    posts.sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
    if (opts.sinceDays !== undefined) {
      const cutoff = Date.now() - opts.sinceDays * DAY;
      posts = posts.filter((p) => Date.parse(p.published_at) >= cutoff);
    }
    return posts.slice(0, limit);
  }

  async listComments(postId: string, opts: { limit: number }): Promise<Comment[]> {
    const { key } = this.creds();
    const limit = Math.max(1, Math.min(opts.limit, 100));
    const res = await this.get<CommentThreadsRes>(
      "commentThreads",
      { part: "snippet", videoId: postId, maxResults: String(limit), order: "time", textFormat: "plainText" },
      key,
    );
    return (res.items ?? [])
      .map((t): Comment | null => {
        const c = t.snippet?.topLevelComment;
        if (!c) return null;
        const s = c.snippet ?? {};
        const handle = s.authorDisplayName ?? "unknown";
        return {
          id: c.id,
          post_id: postId,
          author_handle: handle.startsWith("@") ? handle : `@${handle}`,
          text: s.textOriginal ?? s.textDisplay ?? "",
          published_at: new Date(s.publishedAt ?? 0).toISOString(),
          like_count: s.likeCount ?? 0,
        };
      })
      .filter((c): c is Comment => c !== null)
      .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))
      .slice(0, limit);
  }
}
