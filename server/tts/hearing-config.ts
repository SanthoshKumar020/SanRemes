import { z } from "zod";
import { isLoopbackVoiceStudioUrl } from "./voicestudio.ts";

/** How the person is heard. hearWith "elevenlabs": dictation and Take turns go to Scribe with their own ElevenLabs
 * key on every computer. hearWith "voicestudio": the same clips go to the VoiceStudio the person runs on this
 * computer instead, at voiceStudioBaseUrl (loopback only, default 127.0.0.1:3900), with voiceStudioModel naming an
 * installed engine there; "" or absent lets VoiceStudio pick its own default engine. hearLanguage: the ISO 639 code
 * they speak to Scribe; "" or absent lets Scribe detect it. */
export const hearingConfigShape = {
  hearWith: z.enum(["device", "elevenlabs", "voicestudio"]).optional(),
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
