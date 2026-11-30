// HyperFrames render jobs: a video brief becomes a project directory the
// HyperFrames CLI renders to mp4. Pure construction only — nothing here runs
// the CLI or ffmpeg — so a job can be built, inspected and tested without a
// render. The four kinds cover the local video path: title cards, kinetic
// captions, explainers and slideshows, in landscape or vertical 1080x1920
// for reels. The page is one deterministic HTML timeline: every element's
// visibility is a keyframe over the total duration, so the same project
// renders the same frames every time.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { buildRenderArgs } from "../motion-hyperframes.ts";

export type HyperframesOrientation = "landscape" | "vertical";
export type HyperframesJobKind = "title-cards" | "kinetic-captions" | "explainer" | "slideshow";

export interface HyperframesCaption {
  text: string;
  startSeconds: number;
  endSeconds: number;
}

export interface HyperframesSlide {
  image: string;
  caption?: string;
  seconds?: number;
}

export interface HyperframesVideoJob {
  kind: HyperframesJobKind;
  title?: string;
  lines?: readonly string[];
  captions?: readonly HyperframesCaption[];
  slides?: readonly HyperframesSlide[];
  orientation?: HyperframesOrientation;
  secondsPerScene?: number;
  fps?: number;
  background?: string;
  accent?: string;
}

export interface HyperframesProjectFile {
  path: string;
  contents: string;
}

export interface HyperframesRenderSpec {
  kind: HyperframesJobKind;
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
  outFileName: string;
  files: HyperframesProjectFile[];
  renderArgs: (projectDir: string, outFile: string) => string[];
}

export const HYPERFRAMES_MAX_SCENES = 8;
export const HYPERFRAMES_MAX_CAPTIONS = 32;
export const HYPERFRAMES_MAX_SLIDES = 16;
export const HYPERFRAMES_MAX_LINE_CHARS = 120;

const LANDSCAPE = { width: 1280, height: 720 };
const VERTICAL = { width: 1080, height: 1920 };
const DEFAULT_SECONDS_PER_SCENE = 3;
const DEFAULT_FPS = 30;
const DEFAULT_BACKGROUND = "#1a1a2e";
const DEFAULT_ACCENT = "#ffffff";

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function pct(value: number): string {
  return `${Math.round(value * 1000) / 1000}%`;
}

function windowKeyframes(name: string, start: number, end: number, total: number): string {
  const fade = 0.5 / total;
  const on = start / total;
  const off = end / total;
  const visibleAt = Math.min(on + fade, off);
  const fadeAt = Math.max(off - fade, visibleAt);
  return `@keyframes ${name} { 0%, ${pct(on)} { opacity: 0; } ${pct(visibleAt)}%, ${pct(fadeAt)} { opacity: 1; } ${pct(off)}%, 100% { opacity: 0; } }`;
}

function sceneLines(job: HyperframesVideoJob): string[] {
  const lines = (job.lines ?? []).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) throw new Error("Say what the video should show.");
  if (lines.length > HYPERFRAMES_MAX_SCENES) throw new Error(`At most ${HYPERFRAMES_MAX_SCENES} scenes fit one video.`);
  for (const line of lines) {
    if (line.length > HYPERFRAMES_MAX_LINE_CHARS) throw new Error("Keep each scene under 120 characters so it fits its card.");
  }
  return lines;
}

function checkedCaptions(job: HyperframesVideoJob): HyperframesCaption[] {
  const captions = [...(job.captions ?? [])];
  if (!captions.length) throw new Error("Kinetic captions need at least one captioned line with a start and end time.");
  if (captions.length > HYPERFRAMES_MAX_CAPTIONS) throw new Error(`At most ${HYPERFRAMES_MAX_CAPTIONS} captions fit one video.`);
  for (const caption of captions) {
    if (!caption.text.trim()) throw new Error("A caption with no words cannot be shown.");
    if (!Number.isFinite(caption.startSeconds) || caption.startSeconds < 0) throw new Error("A caption cannot start before the video does.");
    if (!Number.isFinite(caption.endSeconds) || caption.endSeconds <= caption.startSeconds) {
      throw new Error("A caption must end after it starts.");
    }
  }
  return captions;
}

function checkedSlides(job: HyperframesVideoJob): HyperframesSlide[] {
  const slides = [...(job.slides ?? [])];
  if (!slides.length) throw new Error("A slideshow needs at least one image.");
  if (slides.length > HYPERFRAMES_MAX_SLIDES) throw new Error(`At most ${HYPERFRAMES_MAX_SLIDES} slides fit one video.`);
  for (const slide of slides) {
    if (!slide.image.trim()) throw new Error("A slide needs an image file.");
    if (slide.seconds !== undefined && (!Number.isFinite(slide.seconds) || slide.seconds <= 0)) {
      throw new Error("A slide must stay on screen for more than no time at all.");
    }
  }
  return slides;
}

function pageShell(width: number, height: number, background: string, accent: string, body: string, styles: string): string {
  return `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><style>\n`
    + `body { margin: 0; width: ${width}px; height: ${height}px; background: ${background}; color: ${accent}; font-family: sans-serif; overflow: hidden; }\n`
    + `.card { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 80px; opacity: 0; }\n`
    + `.card h1 { font-size: 56px; margin: 0 0 24px; }\n`
    + `.card p { font-size: 32px; margin: 0; line-height: 1.4; }\n`
    + `.caption { position: absolute; left: 0; right: 0; bottom: 12%; text-align: center; font-size: 48px; font-weight: 700; padding: 0 64px; opacity: 0; }\n`
    + `.caption .word { display: inline-block; opacity: 0; animation: word-in 0.3s ease-out both; }\n`
    + `@keyframes word-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }\n`
    + `.slide { position: absolute; inset: 0; opacity: 0; }\n`
    + `.slide img { width: 100%; height: 100%; object-fit: cover; }\n`
    + `.slide figcaption { position: absolute; left: 0; right: 0; bottom: 0; padding: 32px 48px; font-size: 36px; font-weight: 700; text-align: center; background: rgba(0, 0, 0, 0.55); }\n`
    + `${styles}</style></head><body>\n${body}</body></html>\n`;
}

/** One full-screen title card per line, fading in sequence. */
export function buildHyperframesProject(job: HyperframesVideoJob, now: () => number = Date.now): HyperframesRenderSpec {
  const size = job.orientation === "vertical" ? VERTICAL : LANDSCAPE;
  const fps = job.fps ?? DEFAULT_FPS;
  if (!Number.isFinite(fps) || fps <= 0) throw new Error("The frame rate must be more than zero.");
  const secondsPerScene = job.secondsPerScene ?? DEFAULT_SECONDS_PER_SCENE;
  if (!Number.isFinite(secondsPerScene) || secondsPerScene <= 0) throw new Error("Each scene must last more than no time at all.");
  const background = job.background ?? DEFAULT_BACKGROUND;
  const accent = job.accent ?? DEFAULT_ACCENT;
  const title = job.title?.trim();

  let durationSeconds: number;
  let body = "";
  let styles = "";

  if (job.kind === "title-cards" || job.kind === "explainer") {
    const lines = sceneLines(job);
    durationSeconds = lines.length * secondsPerScene;
    const cards = lines.map((line, index) => {
      const start = index * secondsPerScene;
      const end = (index + 1) * secondsPerScene;
      styles += `${windowKeyframes(`card-${index}`, start, end, durationSeconds)}\n`;
      const heading = job.kind === "explainer" && index === 0 && title ? `<h1>${escapeHtml(title)}</h1>` : "";
      const text = job.kind === "explainer" && index === 0 && title ? `<p>${escapeHtml(line)}</p>` : `<h1>${escapeHtml(line)}</h1>`;
      return `<section class="card" style="animation: card-${index} ${durationSeconds}s linear both;">${heading}${text}</section>\n`;
    }).join("");
    body = cards;
  } else if (job.kind === "kinetic-captions") {
    const captions = checkedCaptions(job);
    durationSeconds = Math.max(...captions.map((caption) => caption.endSeconds));
    body = captions.map((caption, index) => {
      styles += `${windowKeyframes(`caption-${index}`, caption.startSeconds, caption.endSeconds, durationSeconds)}\n`;
      const words = caption.text.split(/\s+/).filter(Boolean).map((word, wordIndex) =>
        `<span class="word" style="animation-delay: ${(caption.startSeconds + wordIndex * 0.08).toFixed(2)}s">${escapeHtml(word)}</span>`,
      ).join(" ");
      return `<div class="caption" style="animation: caption-${index} ${durationSeconds}s linear both;">${words}</div>\n`;
    }).join("");
  } else {
    const slides = checkedSlides(job);
    const seconds = slides.map((slide) => slide.seconds ?? secondsPerScene);
    durationSeconds = seconds.reduce((sum, value) => sum + value, 0);
    let cursor = 0;
    body = slides.map((slide, index) => {
      const start = cursor;
      cursor += seconds[index];
      styles += `${windowKeyframes(`slide-${index}`, start, cursor, durationSeconds)}\n`;
      const caption = slide.caption?.trim() ? `<figcaption>${escapeHtml(slide.caption)}</figcaption>` : "";
      return `<figure class="slide" style="animation: slide-${index} ${durationSeconds}s linear both;"><img src="${escapeHtml(slide.image)}" alt="">${caption}</figure>\n`;
    }).join("");
  }

  return {
    kind: job.kind,
    width: size.width,
    height: size.height,
    fps,
    durationSeconds,
    outFileName: `hyperframes-${job.kind}-${now()}.mp4`,
    files: [{ path: "index.html", contents: pageShell(size.width, size.height, background, accent, body, styles) }],
    renderArgs: (projectDir: string, outFile: string) => buildRenderArgs(projectDir, outFile),
  };
}

/** Write a built spec's files into a project directory the CLI can render. */
export function writeHyperframesProject(dir: string, spec: HyperframesRenderSpec): string {
  mkdirSync(dir, { recursive: true });
  for (const file of spec.files) writeFileSync(join(dir, file.path), file.contents);
  return dir;
}
