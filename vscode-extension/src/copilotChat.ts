/** GitHub Copilot through VS Code's Language Model API. No key, no CLI, no
 * device code: VS Code owns the GitHub session and the Copilot Chat extension
 * provides the models. The API streams; the panel collects the fragments and
 * shows one whole reply. This module never imports "vscode": the caller builds
 * real LanguageModelChatMessage values and passes them in as unknown, so the
 * module stays testable in plain Node with a fake language-model API.
 *
 * The API has no system role, so the system message is dropped here, never
 * folded into user text: Copilot's prompt-injection guard refuses requests
 * whose first user message carries identity and action instructions
 * ("Sorry, I can't assist with that."), even a bare greeting. The caller
 * keeps the role and the reply format as plain proposal wording on the
 * first user message instead. */

export interface CopilotModelInfo {
  id: string;
  name: string;
  family: string;
}

export type CopilotErrorCode = "no_models" | "unavailable" | "blocked" | "not_found" | "http_error";

export class CopilotError extends Error {
  readonly code: CopilotErrorCode;
  constructor(code: CopilotErrorCode, message: string) {
    super(message);
    this.name = "CopilotError";
    this.code = code;
  }
}

/** The smallest slice of a language model this module touches. */
export interface CopilotModel {
  readonly id: string;
  readonly name: string;
  readonly family: string;
  sendRequest(messages: readonly unknown[], options?: unknown, token?: unknown): PromiseLike<{ text: AsyncIterable<string> }>;
}

/** The smallest slice of vscode.lm this module touches, so tests can pass a
 * fake instead of the real API. */
export interface LanguageModelApi {
  selectChatModels(selector?: { vendor?: string; family?: string }): PromiseLike<CopilotModel[]>;
}

/** The stock refusal Copilot returns when its content filter declines a
 * request. It is the model's own reply, never an extension message. */
export const COPILOT_REFUSAL = "Sorry, I can't assist with that.";

/** Whether a collected reply is that stock refusal, alone or with trailing
 * text. A genuine refusal must never be shown as if it were an answer. */
export function isCopilotRefusal(text: string): boolean {
  const trimmed = text.trim();
  return trimmed === COPILOT_REFUSAL || trimmed.startsWith(`${COPILOT_REFUSAL} `) || trimmed.startsWith(`${COPILOT_REFUSAL}\n`);
}

/** Reply format for Copilot turns, appended to the first user message only.
 * Phrased as a proposal format: no "run", no "without asking", no tools
 * that do not exist in this mode. */
export const COPILOT_FORMAT_NOTE =
  "Reply format for this chat: when you propose changing a file, put the complete new contents in a fenced block marked edit: followed by the workspace-relative path (for example ```edit:src/app.ts). When you propose a command for me to run, put it in a ```shell fenced block.";

/** One turn for a Copilot request: user or assistant only. The API has no
 * system role, so the system message is dropped, never folded into user
 * text. */
export interface CopilotRequestMessage {
  role: "user" | "assistant";
  content: string;
}

/** Drops the system message and keeps the user/assistant turns in order.
 * The caller already flattened each message to plain text. */
export function copilotRequestMessages(
  messages: readonly { role: "system" | "user" | "assistant"; content: string }[],
): CopilotRequestMessage[] {
  const out: CopilotRequestMessage[] = [];
  for (const entry of messages) {
    if (entry.role === "system") continue;
    out.push({ role: entry.role, content: entry.content });
  }
  return out;
}

/** False on VS Code older than 1.90, where vscode.lm has no selectChatModels. */
export function lmAvailable(lm: unknown): boolean {
  const api = lm as { selectChatModels?: unknown } | null | undefined;
  return typeof api?.selectChatModels === "function";
}

export async function listCopilotModels(lm: LanguageModelApi): Promise<CopilotModelInfo[]> {
  const models = await lm.selectChatModels({ vendor: "copilot" });
  return models.map((model) => ({ id: model.id, name: model.name, family: model.family }));
}

function mapCopilotError(error: unknown): CopilotError {
  const code = (error as { code?: unknown } | null)?.code;
  const message = error instanceof Error ? error.message : "Copilot did not answer.";
  if (code === "NoPermissions") {
    return new CopilotError(
      "unavailable",
      "Copilot would not answer — sign in with GitHub in the Copilot Chat extension and allow this extension to use Copilot.",
    );
  }
  if (code === "Blocked") return new CopilotError("blocked", "Copilot refused this request (quota or content limits).");
  if (code === "NotFound") return new CopilotError("not_found", "That Copilot model is no longer available — pick another model.");
  return new CopilotError("http_error", message);
}

/** Progress of a Copilot reply while it is still streaming: milliseconds
 * since the request started and characters collected so far. */
export interface CopilotProgress {
  elapsedMs: number;
  chars: number;
}

export interface SendCopilotMessageOptions {
  onProgress?: (progress: CopilotProgress) => void;
}

/** Sends the messages to a Copilot model and collects the streamed fragments
 * into one reply. The stored model id wins; an unknown id falls back to the
 * first available model. The caller sends user/assistant turns only — the
 * API has no system role. onProgress, when given, reports each fragment as
 * it arrives; the reply is still one whole string. A stock refusal throws
 * instead of being returned as an answer. */
export async function sendCopilotMessage(
  lm: LanguageModelApi,
  modelId: string | undefined,
  messages: readonly unknown[],
  token?: unknown,
  opts: SendCopilotMessageOptions = {},
): Promise<string> {
  const models = await lm.selectChatModels({ vendor: "copilot" });
  const model = (modelId ? models.find((candidate) => candidate.id === modelId) : undefined) ?? models[0];
  if (!model) {
    throw new CopilotError(
      "no_models",
      "No Copilot model is available. Install the GitHub Copilot Chat extension and sign in with GitHub, then try again.",
    );
  }
  let response: { text: AsyncIterable<string> };
  try {
    response = await model.sendRequest(messages, undefined, token);
  } catch (error) {
    throw mapCopilotError(error);
  }
  const started = Date.now();
  let text = "";
  try {
    for await (const fragment of response.text) {
      text += fragment;
      opts.onProgress?.({ elapsedMs: Date.now() - started, chars: text.length });
    }
  } catch (error) {
    throw mapCopilotError(error);
  }
  if (isCopilotRefusal(text)) {
    throw new CopilotError(
      "blocked",
      "Copilot refused that request — its content filter declined it, not the extension. Run SanRemes: Test Direct Connection: if the test answers, this request was refused; if it does not, check the GitHub sign-in and Copilot allowance, or pick another provider.",
    );
  }
  return text;
}

export type CopilotProbeResult =
  | { ok: true; model: CopilotModelInfo }
  | { ok: false; code: CopilotErrorCode; message: string };

/** Model availability plus a tiny probe: any reply at all proves Copilot
 * answers for this person. The caller builds the probe message — this module
 * never constructs LanguageModelChatMessage values, so it stays testable
 * without VS Code. */
export async function probeCopilot(lm: LanguageModelApi, probeMessages: readonly unknown[]): Promise<CopilotProbeResult> {
  let models: CopilotModelInfo[];
  try {
    models = await listCopilotModels(lm);
  } catch (error) {
    const mapped = mapCopilotError(error);
    return { ok: false, code: mapped.code, message: mapped.message };
  }
  if (models.length === 0) {
    return {
      ok: false,
      code: "no_models",
      message: "No Copilot model is available. Install the GitHub Copilot Chat extension and sign in with GitHub, then try again.",
    };
  }
  try {
    await sendCopilotMessage(lm, models[0].id, probeMessages);
    return { ok: true, model: models[0] };
  } catch (error) {
    if (error instanceof CopilotError) return { ok: false, code: error.code, message: error.message };
    return { ok: false, code: "http_error", message: error instanceof Error ? error.message : "Copilot did not answer." };
  }
}

/** What the panel tells the person when no Copilot model is available. */
export const COPILOT_INSTALL_HINT =
  "Install the GitHub Copilot Chat extension from the Extensions view and sign in with GitHub.";
