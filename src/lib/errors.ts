/**
 * Errors that tools turn into { ok:false, error, hint }.
 * Never put a token or secret into message/hint.
 */
export type ConnectorErrorCode =
  | "MISSING_CREDENTIAL"
  | "AUTH_FAILED"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "UPSTREAM_ERROR"
  | "TIMEOUT"
  | "PERMISSION_DENIED";

export class ConnectorError extends Error {
  constructor(
    public readonly connector: string,
    public readonly code: ConnectorErrorCode,
    message: string,
    public readonly hint: string,
    /** For MISSING_CREDENTIAL: the env var(s) to set. */
    public readonly envVars: string[] = [],
  ) {
    super(message);
    this.name = "ConnectorError";
  }
}

export function missingCredential(connector: string, envVars: string[]): ConnectorError {
  return new ConnectorError(
    connector,
    "MISSING_CREDENTIAL",
    `${connector}: missing credential ${envVars.join(", ")} (mock mode is off).`,
    `Set ${envVars.join(" and ")} in your environment or .env, or run with CREATOR_MCP_MOCK=1 to use labelled sample data.`,
    envVars,
  );
}
