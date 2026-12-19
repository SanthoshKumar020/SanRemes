// Overlay proof render: composite supervisor annotations onto a real
// screenshot PNG with FFmpeg drawbox/drawtext (this FFmpeg build does not
// rasterize SVG, verified empirically — an SVG overlay came out blank).
// The native always-on-top overlay window belongs to the Electron shell and
// is not claimed here; this produces the same annotations burned onto the
// frame so the user can see exactly what the agent highlighted.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { promisify } from "node:util";
import { redactSecrets } from "./openultron.ts";
import type { Annotation, Overlay } from "./skydive.ts";

const execFileAsync = promisify(execFile);
const COLOR = "0xf59e0b";

const FONT_CANDIDATES = [
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
  "C:/Windows/Fonts/arialbd.ttf",
  "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
];
export function findFont(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.SANREMES_OVERLAY_FONT && existsSync(env.SANREMES_OVERLAY_FONT)) return env.SANREMES_OVERLAY_FONT;
  return FONT_CANDIDATES.find((f) => existsSync(f)) ?? null;
}

const escText = (s: string) => redactSecrets(s).replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'").slice(0, 80);
const escPath = (p: string) => p.replace(/\\/g, "/").replace(/:/g, "\\:");

export function annotationFilters(annotations: Annotation[], font: string | null): string[] {
  const filters: string[] = [];
  const label = (x: number, y: number, text: string) => {
    if (!font || !text) return;
    filters.push(`drawtext=fontfile='${escPath(font)}':text='${escText(text)}':x=${Math.max(0, Math.round(x))}:y=${Math.max(0, Math.round(y))}:fontsize=20:fontcolor=${COLOR}:box=1:boxcolor=black@0.65:boxborderw=6`);
  };
  const box = (x: number, y: number, w: number, h: number, thickness = 3) =>
    filters.push(`drawbox=x=${Math.round(x)}:y=${Math.round(y)}:w=${Math.max(2, Math.round(w))}:h=${Math.max(2, Math.round(h))}:color=${COLOR}:t=${thickness}`);
  for (const a of annotations) {
    switch (a.kind) {
      case "box": box(a.x, a.y, a.w, a.h); if (a.label) label(a.x, a.y - 34, a.label); break;
      case "circle": box(a.x - a.r, a.y - a.r, a.r * 2, a.r * 2); if (a.label) label(a.x - a.r, a.y - a.r - 34, a.label); break;
      case "cursor":
        box(a.x - 10, a.y - 10, 20, 20, 3);
        filters.push(`drawbox=x=${Math.round(a.x - 3)}:y=${Math.round(a.y - 3)}:w=6:h=6:color=${COLOR}:t=fill`);
        break;
      case "label": label(a.x, a.y, a.text); break;
      case "arrow": {
        const steps = 24;
        for (let i = 0; i <= steps; i++) {
          const x = a.x1 + ((a.x2 - a.x1) * i) / steps;
          const y = a.y1 + ((a.y2 - a.y1) * i) / steps;
          filters.push(`drawbox=x=${Math.round(x - 2)}:y=${Math.round(y - 2)}:w=4:h=4:color=${COLOR}:t=fill`);
        }
        box(a.x2 - 9, a.y2 - 9, 18, 18, 3);
        if (a.label) label(a.x1, a.y1 - 34, a.label);
        break;
      }
    }
  }
  return filters;
}

export interface OverlayRenderResult {
  output: string;
  annotations: number;
  svg: string;
  detail: string;
}

export async function renderOverlayOnFrame(
  framePng: Buffer, overlay: Overlay, width: number, height: number,
  output: string, nowMs: number = Date.now(),
): Promise<OverlayRenderResult> {
  const annotations = overlay.active(nowMs);
  const svg = overlay.toSvg(width, height, nowMs);
  mkdirSync(dirname(output), { recursive: true });
  const tmpFrame = `${output}.frame.png`;
  writeFileSync(tmpFrame, framePng);
  const filters = annotationFilters(annotations, findFont());
  const args = ["-y", "-i", tmpFrame];
  if (filters.length) args.push("-vf", filters.join(","));
  args.push("-frames:v", "1", output);
  await execFileAsync("ffmpeg", args, { timeout: 60_000 });
  return { output, annotations: annotations.length, svg,
    detail: `${annotations.length} annotation(s) composited onto the real screenshot frame at ${output} ` +
      "(burned-in proof render; native always-on-top window is Electron-shell work, not claimed)" };
}
