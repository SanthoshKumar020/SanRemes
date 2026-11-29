/** GitHub Copilot through VS Code's Language Model API. No key, no CLI, no
 * device code: VS Code owns the GitHub session and the Copilot Chat extension
 * provides the models. The API streams; the panel collects the fragments and
 * shows one whole reply. This module never imports "vscode": the caller builds
 * real LanguageModelChatMessage values and passes them in as unknown, so the
 * module stays testable in plain Node with a fake language-model API. */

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
 * first available model. The Language Model API has no system role, so the
 * caller folds the system prompt into the first user message. onProgress,
 * when given, reports each fragment as it arrives; the reply is still one
 * whole string. */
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
