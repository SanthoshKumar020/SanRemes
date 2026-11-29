/** Pasted images: the webview hands the host a base64 data URL, the host
 * keeps it per turn and attaches it only when the active provider can
 * actually see images. The Bot API takes text only, so images never go
 * there. Capability is per model, not per provider: several providers
 * offer vision only on some of their models. */

export type ImageProvider = "copilot" | "openai" | "anthropic" | "gemini" | "groq" | "deepseek" | "xai" | "mistral";

export interface PastedImage {
  id: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
  addedAt: number;
}

/** One image may be ~5 MB (OpenAI and Claude cap a single image around
 * 5 MB); at most 4 images ride one turn. */
export const MAX_IMAGE_BYTES = 5_000_000;
export const MAX_IMAGES_PER_TURN = 4;
export const SUPPORTED_IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;

export const IMAGE_NOT_SUPPORTED_NOTE = "This provider cannot see images — the image was kept with this turn but not sent. Describe it in words, or switch to a provider that supports images.";
export const BOT_API_IMAGE_NOTE = "The Bot API is text-only, so this image was not sent to the bot. Describe it in words instead.";

export interface ImageCapability {
  /** Whether the provider's configured models in this extension see images. */
  supportsImages: boolean;
  /** Vision-capable models on this provider, when support is model-gated. */
  visionModels?: string[];
  /** What the panel tells the person when images cannot be sent. */
  note: string;
}

/** Verified against provider docs 2026-11-29. OpenAI, Claude and Gemini
 * take base64 images on their chat models (OpenAI image_url data URLs,
 * Claude image blocks, Gemini inline_data). Copilot takes images through
 * vscode.lm data parts, model-dependent. Mistral Large 4 carries a vision
 * encoder (docs.mistral.ai/inference/conversations/vision). Grok 4 is
 * natively multimodal (xAI image-understanding guide). Groq vision needs
 * a vision model — llama-4-scout/maverick or qwen3-vl
 * (console.groq.com/docs/vision) — not the gpt-oss models this extension
 * configures. DeepSeek vision needs deepseek-flash
 * (api-docs.deepseek.com/guides/vision) — not deepseek-chat, deepseek-
 * reasoner or deepseek-v4-pro. */
export const IMAGE_CAPABILITIES: Record<ImageProvider, ImageCapability> = {
  copilot: { supportsImages: true, note: "Copilot image support depends on the model — some Copilot models cannot see images." },
  openai: { supportsImages: true, note: "" },
  anthropic: { supportsImages: true, note: "" },
  gemini: { supportsImages: true, note: "" },
  groq: {
    supportsImages: false,
    visionModels: ["meta-llama/llama-4-scout-17b-16e-instruct", "meta-llama/llama-4-maverick-17b-128e-instruct", "qwen/qwen3-vl-32b"],
    note: "Groq's configured models cannot see images. A Groq vision model (Llama 4 Scout/Maverick or Qwen3-VL) can — pick one as a custom model first.",
  },
  deepseek: {
    supportsImages: false,
    visionModels: ["deepseek-flash"],
    note: "DeepSeek's configured models cannot see images. Only deepseek-flash takes images — pick it as a custom model first.",
  },
  xai: { supportsImages: true, note: "" },
  mistral: { supportsImages: true, note: "Mistral image support needs a vision model such as Mistral Large 4 — mistral-small-latest cannot see images." },
};

/** Model-gated support: a provider that is "no" overall still sees images
 * when the active model is one of its vision models. */
export function imageSupport(provider: ImageProvider, model?: string): { supported: boolean; note: string } {
  const capability = IMAGE_CAPABILITIES[provider];
  if (model && capability.visionModels?.includes(model)) return { supported: true, note: "" };
  if (provider === "mistral" && model === "mistral-small-latest") return { supported: false, note: IMAGE_CAPABILITIES.mistral.note };
  return { supported: capability.supportsImages, note: capability.note || IMAGE_NOT_SUPPORTED_NOTE };
}

export function parsePastedImage(
  dataUrl: string,
  opts: { now?: number; id?: string } = {},
): { image?: PastedImage; error?: string } {
  const match = dataUrl.match(/^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return { error: "That paste was not an image — only PNG, JPEG, WebP and GIF images can be attached." };
  const mimeType = match[1];
  if (!(SUPPORTED_IMAGE_MIMES as readonly string[]).includes(mimeType)) {
    return { error: `Images of type ${mimeType} are not supported — use PNG, JPEG, WebP or GIF.` };
  }
  const sizeBytes = Math.floor((match[2].length * 3) / 4);
  if (sizeBytes > MAX_IMAGE_BYTES) {
    return { error: `That image is about ${(sizeBytes / 1_000_000).toFixed(1)} MB — images over 5 MB cannot be attached.` };
  }
  return {
    image: {
      id: opts.id ?? `img-${opts.now ?? Date.now()}`,
      mimeType,
      dataUrl,
      sizeBytes,
      addedAt: opts.now ?? Date.now(),
    },
  };
}

export interface TurnImages {
  attached: PastedImage[];
  held: PastedImage[];
  /** Plain note for the panel when images were held back, null when all sent. */
  note: string | null;
}

/** Decide what happens to pasted images on this turn. Bot API mode holds
 * them all; a provider that cannot see images holds them; anything over
 * the per-turn cap is held with the rest. */
export function attachImagesToTurn(
  images: PastedImage[],
  opts: { chatMode: "bot" | "direct"; provider?: ImageProvider; model?: string },
): TurnImages {
  if (opts.chatMode === "bot") {
    return { attached: [], held: images, note: images.length > 0 ? BOT_API_IMAGE_NOTE : null };
  }
  const provider = opts.provider ?? "groq";
  const { supported, note } = imageSupport(provider, opts.model);
  if (!supported) return { attached: [], held: images, note: images.length > 0 ? note : null };
  const attached = images.slice(0, MAX_IMAGES_PER_TURN);
  const held = images.slice(MAX_IMAGES_PER_TURN);
  return {
    attached,
    held,
    note: held.length > 0 ? `Only ${MAX_IMAGES_PER_TURN} images can go in one turn — ${held.length} were held back.` : null,
  };
}
