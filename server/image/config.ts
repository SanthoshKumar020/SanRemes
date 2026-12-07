// The image settings file: the engine override and the paths the backends
// look for, kept in image.json (0600) beside the other per-server files.
// Everything defaults to automatic: the hardware picks the engine, the model
// dir defaults under the data folder, and each engine is found on PATH.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

import { writeFileAtomic } from "../atomic.ts";

export const IMAGE_SETTINGS_FILE = "image.json";

export const IMAGE_ENGINE_IDS = ["sdcpp", "fastsd-cpu", "diffusers"] as const;
export type ImageEngineId = (typeof IMAGE_ENGINE_IDS)[number];

const settingsSchema = z.object({
  version: z.literal(1),
  /** Which engine generates: "auto" lets the hardware decide, or one engine id. */
  engine: z.enum(["auto", ...IMAGE_ENGINE_IDS]).default("auto"),
  /** Where models download to; empty means the default under the data folder. */
  modelDir: z.string().default(""),
  /** Full path to the sd-cli binary; empty means look on PATH. */
  sdcppPath: z.string().default(""),
  /** Python executable for the Diffusers sidecar; empty means python3 on PATH. */
  pythonPath: z.string().default(""),
}).strict();

export type ImageSettings = z.infer<typeof settingsSchema>;

export const DEFAULT_IMAGE_SETTINGS: ImageSettings = { version: 1, engine: "auto", modelDir: "", sdcppPath: "", pythonPath: "" };

export function createImageSettingsStore(dataDir: string) {
  const file = join(dataDir, IMAGE_SETTINGS_FILE);
  const read = (): ImageSettings => {
    try {
      const parsed = settingsSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
      if (parsed.success) return parsed.data;
      console.warn(`image settings: ${file} is not a settings file; using defaults`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.warn(`image settings: ${file} is unreadable; using defaults`);
    }
    return { ...DEFAULT_IMAGE_SETTINGS };
  };
  return {
    read,
    save(patch: Partial<Omit<ImageSettings, "version">>): ImageSettings {
      const next = { ...read(), ...patch, version: 1 as const };
      writeFileAtomic(file, `${JSON.stringify(next)}\n`, { mode: 0o600 });
      return next;
    },
  };
}

export type ImageSettingsStore = ReturnType<typeof createImageSettingsStore>;
