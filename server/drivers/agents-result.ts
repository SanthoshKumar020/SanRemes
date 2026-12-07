import { redactSecretsInText } from "../../shared/redact.ts";
import { TOOL_RESULT_MAX_CHARS, TOOL_RESULT_PREVIEW_CHARS, toolResultPrefix } from "../tool-results.ts";
import { compressToolResult, toolCompressionEnabled } from "../tool-result-compress.ts";
import type { ToolCallResult } from "./agents-call.ts";
import type { Json } from "./agents-client.ts";

/** The internal API's answer as the tool result the model reads. A refusal that only says there is nothing left for this
 * message to do — `instructionOnly`, as coordinate_bots answers a stale `answers` — is an instruction to finish, not a
 * failed call: the bot reads it and ends its turn. Anything that broke stays a failure. */
export function apiAnswer(accepted: boolean, status: number, body: Json): ToolCallResult {
  if (!accepted) return { text: String(body.error ?? `HTTP ${status}`), ...(body.instructionOnly === true ? {} : { isError: true }) };
  return { text: JSON.stringify(body), ...(body.error ? { isError: true } : {}) };
}

/** The operation already happened. Saving overflow must never retry it or
 * turn a successful operation into a failed MCP call. Only cache I/O is timed. */
export async function boundedAgentResult(text: string, save: (text: string, truncated: boolean) => Promise<unknown>, options?: { compress?: boolean }): Promise<string> {
  if (text.length <= 24_000) return text;
  const redacted = redactSecretsInText(text);
  const retained = toolResultPrefix(redacted, TOOL_RESULT_MAX_CHARS);
  const truncated = retained.length < redacted.length;
  // The summary reads the retained text, never the full result: every fact it names is in the saved result.
  const summary = compressToolResult(retained, { enabled: options?.compress ?? toolCompressionEnabled() });
  const prefix = summary.compressed ? summary.text : toolResultPrefix(redacted, TOOL_RESULT_PREVIEW_CHARS);
  const offset = summary.compressed ? summary.headChars : prefix.length;
  const showing = summary.compressed
    ? `showing a compressed summary — the first ${offset} characters plus ${summary.factLines} key lines from the rest of this result`
    : `showing the first ${prefix.length} characters`;
  try {
    const saved = await save(retained, truncated) as { id?: unknown; truncated?: unknown } | null;
    if (!saved || typeof saved.id !== "string" || !/^r-[0-9a-f-]{36}$/.test(saved.id)) throw new Error("Invalid saved result");
    const fetch = `call tool_result_read with id "${saved.id}" and offset ${offset}` +
      (summary.compressed ? `, or with query "..." to search the saved result for matching lines` : "");
    return `${prefix}\n\n[Large tool result: ${showing}. ${truncated || saved.truncated
      ? "Only a bounded portion was retained; the remaining tail was omitted."
      : "The remaining redacted result is temporarily saved."} If a missing detail is needed, ${fetch}. Saved results expire after one hour, on app restart, or under cache pressure. Do not repeat an action just to retrieve its output.]`;
  } catch {
    return `${prefix}\n\n[Large tool result: ${showing}. The remaining output could not be saved. The original operation was not retried. Do not repeat an action just to retrieve its output.]`;
  }
}
