import type { SourceLabel, ToolFailure, ToolResult, ToolSuccess } from "../types.js";
import { ConnectorError } from "./errors.js";

export const MOCK_NOTE =
  "MOCK DATA: realistic sample numbers, not your account. Set CREATOR_MCP_MOCK=0 and credentials for real data.";

export function ok<T>(source: SourceLabel, data: T, mock: boolean): ToolSuccess<T> {
  const r: ToolSuccess<T> = { ok: true, source: mock ? "mock" : source, generated_at: new Date().toISOString(), data };
  if (mock) {
    r.mock = true;
    r.note = MOCK_NOTE;
  }
  return r;
}

export function fail(source: SourceLabel, error: string, hint: string): ToolFailure {
  return { ok: false, source, generated_at: new Date().toISOString(), error, hint };
}

/** Convert anything thrown inside a tool into a ToolFailure. Never rethrows. */
export function toFailure(source: SourceLabel, err: unknown): ToolFailure {
  if (err instanceof ConnectorError) return fail(source, err.message, err.hint);
  const msg = err instanceof Error ? err.message : String(err);
  return fail(
    source,
    `Unexpected error: ${msg}`,
    "Check server logs (stderr). If it persists, open an issue with the tool name and input.",
  );
}

export type AnyToolResult = ToolResult<unknown>;
