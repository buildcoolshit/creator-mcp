import type { z } from "zod";
import type { ConnectorRegistry } from "../connectors/types.js";
import type { Config } from "../lib/config.js";
import type { ToolResult } from "../types.js";
import type { CaptionLlm } from "./caption-llm.js";

export interface ToolContext {
  connectors: ConnectorRegistry;
  config: Config;
  now?: () => Date; // injectable clock for tests
  /** Optional LLM caption engine; when absent and CREATOR_MCP_CAPTION_ENGINE=llm, a Claude client is created lazily. */
  captionLlm?: CaptionLlm;
}

/**
 * One tool = one file in src/tools exporting a ToolDefinition.
 * inputSchema is a zod object; the server passes its .shape to the MCP SDK.
 * handler must NEVER throw: catch and return toFailure(...).
 */
export interface ToolDefinition<S extends z.ZodObject = z.ZodObject> {
  name: string;
  title: string;
  description: string;
  inputSchema: S;
  readOnly: true;
  handler: (input: z.infer<S>, ctx: ToolContext) => Promise<ToolResult<unknown>>;
}
