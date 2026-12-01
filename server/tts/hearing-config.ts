import { z } from "zod";
import { isLoopbackVoiceStudioUrl } from "./voicestudio.ts";

/** How the person is heard. hearWith "device": the device's own dictation. hearWith "voicestudio": the same clips go
 * to the VoiceStudio the person runs on this computer instead, at voiceStudioBaseUrl (loopback only, default
 * 127.0.0.1:3900), with voiceStudioModel naming an installed engine there; "" or absent lets VoiceStudio pick its own
 * default engine. hearLanguage: the ISO 639 code they speak; "" or absent lets the listener detect it. */
export const hearingConfigShape = {
  hearWith: z.enum(["device", "voicestudio"]).optional(),
  hearLanguage: z.union([z.literal(""), z.string().trim().toLowerCase().regex(/^[a-z]{2,3}$/)]).optional(),
  voiceStudioBaseUrl: z
    .string()
    .trim()
    .max(2048)
    .refine(
      (value) => !value || isLoopbackVoiceStudioUrl(value),
      "the VoiceStudio address must be a loopback address (http://127.0.0.1:3900)",
    )
    .optional(),
  voiceStudioModel: z.string().trim().max(128).optional(),
};
