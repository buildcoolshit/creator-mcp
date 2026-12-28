/**
 * Google Calendar connector: official Calendar API v3 (events.list), read-only.
 *
 * Auth: a Google Cloud service account, no googleapis dependency. We sign a JWT (RS256) with
 * node:crypto, exchange it at https://oauth2.googleapis.com/token for an access token with scope
 * calendar.readonly, and cache that token until shortly before it expires.
 *
 * Env:
 *  - GOOGLE_CALENDAR_ID: e.g. your Gmail address or xxx@group.calendar.google.com
 *  - GOOGLE_SERVICE_ACCOUNT_JSON: path to the service-account key file, or the JSON inline.
 * Setup: enable "Google Calendar API" in the project, then share the calendar with the service
 * account's client_email ("See all event details"). The key's contents are never logged.
 */
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import type { DeadlineItem } from "../types.js";
import type { DeadlineConnector } from "./types.js";
import type { Config } from "../lib/config.js";
import { ConnectorError, missingCredential } from "../lib/errors.js";
import { fetchJson } from "./http.js";

const SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://www.googleapis.com/calendar/v3";
const DAY = 86_400_000;
const SA_ENV = "GOOGLE_SERVICE_ACCOUNT_JSON";

interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}
interface GEvent {
  id: string;
  summary?: string;
  status?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
}

const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");

function badKey(reason: string): ConnectorError {
  return new ConnectorError(
    "calendar",
    "AUTH_FAILED",
    `calendar: could not use ${SA_ENV} (${reason}).`,
    `Set ${SA_ENV} to the path of a service-account key file, or its JSON contents, with client_email and private_key.`,
    [SA_ENV],
  );
}

export function parseServiceAccount(raw: string): ServiceAccount {
  let text = raw.trim();
  if (!text.startsWith("{")) {
    try {
      text = readFileSync(text, "utf8");
    } catch {
      throw badKey("file not readable");
    }
  }
  let obj: Partial<ServiceAccount>;
  try {
    obj = JSON.parse(text);
  } catch {
    throw badKey("not valid JSON");
  }
  if (!obj.client_email || !obj.private_key) throw badKey("missing client_email or private_key");
  return { client_email: obj.client_email, private_key: obj.private_key, token_uri: obj.token_uri };
}

/** Build a signed RS256 JWT assertion for the OAuth 2.0 JWT bearer grant. */
export function signServiceAccountJwt(sa: ServiceAccount, nowSec: number, scope = SCOPE): string {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({ iss: sa.client_email, scope, aud: sa.token_uri ?? TOKEN_URL, iat: nowSec, exp: nowSec + 3600 }),
  );
  const input = `${header}.${claims}`;
  try {
    const sig = createSign("RSA-SHA256").update(input).sign(sa.private_key);
    return `${input}.${b64url(sig)}`;
  } catch {
    throw badKey("private_key could not sign");
  }
}

/** UTC instant of 00:00 local time on `date` (YYYY-MM-DD) in IANA zone `tz`. */
export function zonedMidnight(date: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let offsetMs: number;
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
        .formatToParts(new Date(guess))
        .map((p) => [p.type, p.value]),
    );
    const asLocal = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
    offsetMs = asLocal - guess;
  } catch {
    offsetMs = 0; // unknown zone -> treat as UTC
  }
  return new Date(guess - offsetMs);
}

export class CalendarConnector implements DeadlineConnector {
  readonly name = "calendar" as const;
  readonly isMock = false;
  private token?: { value: string; expiresAt: number };

  constructor(private readonly cfg: Config["calendar"]) {}

  private async accessToken(saRaw: string): Promise<string> {
    if (this.token && Date.now() < this.token.expiresAt) return this.token.value;
    const sa = parseServiceAccount(saRaw);
    const assertion = signServiceAccountJwt(sa, Math.floor(Date.now() / 1000));
    const res = await fetchJson<{ access_token?: string; expires_in?: number }>(sa.token_uri ?? TOKEN_URL, {
      connector: "calendar",
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
      authEnvVars: [SA_ENV],
    });
    if (!res.access_token) throw badKey("token exchange returned no access_token");
    const ttlMs = Math.max(60, (res.expires_in ?? 3600) - 60) * 1000;
    this.token = { value: res.access_token, expiresAt: Date.now() + ttlMs };
    return res.access_token;
  }

  async listDeadlines(opts: { withinDays: number; now?: Date }): Promise<DeadlineItem[]> {
    const missing = [];
    if (!this.cfg.calendarId) missing.push("GOOGLE_CALENDAR_ID");
    if (!this.cfg.serviceAccountJson) missing.push(SA_ENV);
    if (missing.length) throw missingCredential("calendar", missing);

    const token = await this.accessToken(this.cfg.serviceAccountJson!);
    const now = (opts.now ?? new Date()).getTime();
    const params = new URLSearchParams({
      timeMin: new Date(now - 7 * DAY).toISOString(),
      timeMax: new Date(now + opts.withinDays * DAY).toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "100",
    });
    const res = await fetchJson<{ timeZone?: string; items?: GEvent[] }>(
      `${API}/calendars/${encodeURIComponent(this.cfg.calendarId!)}/events?${params.toString()}`,
      {
        connector: "calendar",
        headers: { Authorization: `Bearer ${token}` },
        authEnvVars: ["GOOGLE_CALENDAR_ID", SA_ENV],
      },
    );
    const calTz = res.timeZone ?? "UTC";
    return (res.items ?? [])
      .filter((e) => e.status !== "cancelled" && (e.start?.dateTime || e.start?.date))
      .map((e): DeadlineItem => {
        const due = e.start!.dateTime
          ? new Date(e.start!.dateTime)
          : zonedMidnight(e.start!.date!, e.start!.timeZone ?? calTz); // all-day -> local midnight
        return {
          id: `gcal_${e.id}`,
          title: e.summary?.trim() || "(untitled event)",
          due_at: due.toISOString(),
          source: "calendar",
          url: e.htmlLink ?? "https://calendar.google.com/",
        };
      });
  }
}
