/**
 * GitHub connector: official GitHub REST API, read-only.
 *
 * Deadlines come from:
 *  1. open milestones with a `due_on` date in the user's 10 most recently pushed public repos
 *     (GET /users/{username}/repos?sort=pushed&per_page=10 -> GET /repos/{o}/{r}/milestones?state=open)
 *  2. open issues assigned to the token's user whose milestone has a due date (GET /issues?filter=assigned).
 *     This needs a token, so it is skipped without one.
 *
 * Env:
 *  - GITHUB_USERNAME: required.
 *  - GITHUB_TOKEN: optional but recommended. Without it, only public repos are read and the
 *    unauthenticated rate limit (60 req/h) applies. A fine-grained token with read-only
 *    "Issues" + "Metadata" access is enough; classic tokens need no scopes for public data.
 */
import type { DeadlineItem } from "../types.js";
import type { DeadlineConnector } from "./types.js";
import type { Config } from "../lib/config.js";
import { missingCredential } from "../lib/errors.js";
import { fetchJson } from "./http.js";

const API = "https://api.github.com";
const DAY = 86_400_000;

interface GhRepo {
  full_name: string;
  archived?: boolean;
}
interface GhMilestone {
  id: number;
  number: number;
  title: string;
  due_on: string | null;
  html_url: string;
}
interface GhIssue {
  id: number;
  number: number;
  title: string;
  html_url: string;
  pull_request?: unknown;
  repository?: { full_name?: string };
  milestone?: { due_on: string | null; title: string } | null;
}

export class GitHubConnector implements DeadlineConnector {
  readonly name = "github" as const;
  readonly isMock = false;

  constructor(private readonly cfg: Config["github"]) {}

  private get<T>(path: string): Promise<T> {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "creator-mcp",
    };
    if (this.cfg.token) headers.Authorization = `Bearer ${this.cfg.token}`;
    return fetchJson<T>(`${API}${path}`, { connector: "github", headers, authEnvVars: ["GITHUB_TOKEN"] });
  }

  async listDeadlines(opts: { withinDays: number; now?: Date }): Promise<DeadlineItem[]> {
    const username = this.cfg.username;
    if (!username) throw missingCredential("github", ["GITHUB_USERNAME"]);
    const now = (opts.now ?? new Date()).getTime();
    const from = now - 7 * DAY;
    const to = now + opts.withinDays * DAY;
    const inWindow = (iso: string | null | undefined): iso is string => {
      if (!iso) return false;
      const t = Date.parse(iso);
      return t >= from && t <= to;
    };

    const repos = await this.get<GhRepo[]>(`/users/${encodeURIComponent(username)}/repos?sort=pushed&per_page=10`);
    const milestoneLists = await Promise.all(
      repos
        .filter((r) => !r.archived)
        .map(async (r) => {
          const ms = await this.get<GhMilestone[]>(`/repos/${r.full_name}/milestones?state=open&per_page=50`);
          return ms
            .filter((m) => inWindow(m.due_on))
            .map((m): DeadlineItem => ({
              id: `gh_milestone_${m.id}`,
              title: `${r.full_name.split("/")[1]}: ${m.title} (milestone)`,
              due_at: new Date(m.due_on!).toISOString(),
              source: "github",
              url: m.html_url,
            }));
        }),
    );
    const items = milestoneLists.flat();

    if (this.cfg.token) {
      const issues = await this.get<GhIssue[]>(`/issues?filter=assigned&state=open&per_page=50`);
      for (const i of issues) {
        if (i.pull_request || !inWindow(i.milestone?.due_on)) continue;
        const repo = i.repository?.full_name?.split("/")[1];
        items.push({
          id: `gh_issue_${i.id}`,
          title: `#${i.number} ${i.title}${repo ? ` (${repo})` : ""}`,
          due_at: new Date(i.milestone!.due_on!).toISOString(),
          source: "github",
          url: i.html_url,
        });
      }
    }
    return items;
  }
}
