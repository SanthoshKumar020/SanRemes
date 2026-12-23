#!/usr/bin/env node
/**
 * Contract: script JSON in -> 9:16 MP4 + .srt + metadata .json out.
 * No network access and no posting; a human reviews and posts the result.
 * Kokoro adapter (optional): set KOKORO_CMD to an executable invoked as
 *   $KOKORO_CMD --text-file <txt> --out <wav> --voice <voice>
 * Without it, the audio track is a labelled placeholder (silence or tone).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";

const SAMPLE = {
  title: "SanRemes in 20 seconds",
  voice: "af_heart",
  disclosure: "Made with AI assistance (script/voice/edit); reviewed by a human before posting.",
  lines: [
    "One person. A whole company to run.",
    "SanRemes gives you a team of AI agents in one desktop app.",
    "You approve what posts, sends, or pays. Always.",
  ],
};
const VIDEO_EXT = new Set([".mp4", ".mov", ".webm", ".mkv"]);
const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp"]);

function usage() {
  return `Usage: node make-reel.mjs [--input script.json] [--out reel.mp4]
         [--capture capture.png|capture.mp4] [--srt captions.srt]
         [--voice af_heart] [--tone] [--dry-run]

  --dry-run   Print the render plan as JSON; needs no ffmpeg or Kokoro,
              writes nothing, and uses a built-in sample if no --input.
  --tone      Placeholder audio is a quiet tone instead of silence
              (only used when Kokoro is not configured).
Input JSON: { title?, voice?, disclosure?, capture?, srt?,
              lines: ["text" | {text, seconds?}],  // or script: string
              captions?: [{start, end, text}] }`;
}

function parseArgs(argv) {
  const args = { dryRun: false, tone: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--tone") args.tone = true;
    else if (a === "--help" || a === "-h") args.help = true;
    else if (["--input", "--out", "--capture", "--srt", "--voice"].includes(a)) {
      if (!argv[i + 1]) throw new Error(`${a} needs a value`);
      args[a.slice(2)] = argv[++i];
    } else throw new Error(`Unknown argument: ${a}`);
  }
  return args;
}

function normalizeLines(input) {
  let raw = input.lines;
  if (!raw && typeof input.script === "string")
    raw = input.script.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  if (!Array.isArray(raw) || raw.length === 0)
    throw new Error('Input needs "lines": [...] or "script": "..."');
  return raw.map((line) => {
    const text = typeof line === "string" ? line : line?.text;
    if (!text?.trim()) throw new Error(`Every line needs text: ${JSON.stringify(line)}`);
    const words = text.trim().split(/\s+/).length;
    const seconds = Number(line?.seconds) > 0 ? Number(line.seconds)
      : Math.max(2, Math.round((words / 2.5) * 10) / 10);
    return { text: text.trim(), seconds };
  });
}

function srtTime(sec) {
  const ms = Math.round(sec * 1000);
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:` +
    `${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
}

function buildCaptions(input, lines) {
  if (Array.isArray(input.captions) && input.captions.length)
    return input.captions.map((c) => ({
      start: Number(c.start), end: Number(c.end), text: String(c.text ?? ""),
    }));
  let t = 0;
  return lines.map((l) => {
    const cue = { start: t, end: t + l.seconds, text: l.text };
    t += l.seconds;
    return cue;
  });
}

function toSrt(cues) {
  return cues.map((c, i) =>
    `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join("\n");
}

function captureKind(path) {
  if (!path) return "placeholder-background";
  const ext = extname(path).toLowerCase();
  if (VIDEO_EXT.has(ext)) return "video";
  if (IMAGE_EXT.has(ext)) return "image";
  throw new Error(`Unsupported capture type "${ext}" (use png/jpg/webp/mp4/mov/webm)`);
}

function plan(input, args) {
  const lines = normalizeLines(input);
  const cues = buildCaptions(input, lines);
  const duration = Math.round(Math.max(
    lines.reduce((s, l) => s + l.seconds, 0),
    ...cues.map((c) => c.end || 0)) * 10) / 10;
  const out = resolve(args.out ?? "out/reel.mp4");
  const capture = args.capture ?? input.capture ?? null;
  const srtIn = args.srt ?? input.srt ?? null;
  const kokoroCmd = process.env.KOKORO_CMD || null;
  const voice = args.voice ?? input.voice ?? "af_heart";
  const disclosure = input.disclosure ?? SAMPLE.disclosure;
  const warnings = [];
  if (!kokoroCmd)
    warnings.push("KOKORO_CMD not set: audio will be a placeholder " +
      `${args.tone ? "tone" : "silence"} track, not a voice. Set KOKORO_CMD for Kokoro TTS.`);
  if (!capture)
    warnings.push("No product capture given: a plain placeholder background is rendered. " +
      "Add --capture with a real screenshot/recording before posting.");
  return {
    title: input.title ?? "Untitled reel",
    dryRun: args.dryRun, out, durationSeconds: duration,
    format: { width: 1080, height: 1920, aspect: "9:16", fps: 30, container: "mp4" },
    lines, captions: { source: srtIn ? `srt:${srtIn}` : "generated-from-lines", cues },
    capture: { path: capture, kind: captureKind(capture) },
    tts: { engine: kokoroCmd ? "kokoro" : "placeholder", voice,
           placeholder: kokoroCmd ? null : (args.tone ? "tone" : "silence"),
           kokoroCmd },
    sidecars: { srt: out.replace(/\.mp4$/i, "") + ".srt",
                metadata: out.replace(/\.mp4$/i, "") + ".json" },
    disclosure: {
      aiAssisted: true,
      aiVoice: Boolean(kokoroCmd),
      onScreenText: disclosure,
      captionText: disclosure,
      humanReviewRequired: true,
      posted: false,
    },
    steps: [
      kokoroCmd ? `Kokoro TTS via KOKORO_CMD (voice ${voice})`
                : `Placeholder ${args.tone ? "tone" : "silence"} audio (no Kokoro configured)`,
      `FFmpeg render 1080x1920 from ${captureKind(capture)} capture, captions burned in`,
      "Write .srt + metadata .json sidecars (disclosure + provenance)",
      "STOP: human watches the reel, then posts it manually. Nothing is uploaded.",
    ],
    warnings,
  };
}

function run(cmd, cmdArgs, label) {
  const r = spawnSync(cmd, cmdArgs, { stdio: "inherit" });
  if (r.error?.code === "ENOENT")
    throw new Error(`${label} not found ("${cmd}"). Install it or use --dry-run.`);
  if (r.status !== 0) throw new Error(`${label} failed with exit code ${r.status}`);
}

function ffmpegArgs(p, audioPath, srtPath) {
  const vf = "scale=1080:1920:force_original_aspect_ratio=increase," +
    "crop=1080:1920,fps=30,format=yuv420p";
  // libass parses ':' and quotes in the subtitles path; escape for the filter.
  const sub = srtPath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
  const filter = `${vf},subtitles='${sub}':force_style=` +
    `'FontSize=13,Alignment=2,MarginV=140,Outline=2'`;
  const base = ["-y"];
  if (p.capture.kind === "image")
    base.push("-loop", "1", "-i", resolve(p.capture.path));
  else if (p.capture.kind === "video")
    base.push("-stream_loop", "-1", "-i", resolve(p.capture.path));
  else
    base.push("-f", "lavfi", "-i", "color=c=0x101418:s=1080x1920:r=30");
  base.push("-i", audioPath, "-t", String(p.durationSeconds),
    "-vf", filter, "-map", "0:v", "-map", "1:a",
    "-c:v", "libx264", "-preset", "medium", "-crf", "20",
    "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", p.out);
  return base;
}

function render(p, input) {
  const dir = dirname(p.out);
  mkdirSync(dir, { recursive: true });
  const stem = join(dir, basename(p.out).replace(/\.mp4$/i, ""));
  const srtPath = p.captions.source.startsWith("srt:")
    ? resolve(p.captions.source.slice(4)) : p.sidecars.srt;
  if (srtPath === p.sidecars.srt) writeFileSync(srtPath, toSrt(p.captions.cues));
  else if (!existsSync(srtPath)) throw new Error(`Captions SRT not found: ${srtPath}`);
  if (p.capture.path && !existsSync(resolve(p.capture.path)))
    throw new Error(`Capture not found: ${p.capture.path}`);

  let audioPath = `${stem}.voice.wav`;
  if (p.tts.engine === "kokoro") {
    const txt = `${stem}.script.txt`;
    writeFileSync(txt, p.lines.map((l) => l.text).join("\n"));
    run(p.tts.kokoroCmd,
      ["--text-file", txt, "--out", audioPath, "--voice", p.tts.voice], "Kokoro");
    if (!existsSync(audioPath)) throw new Error(`Kokoro wrote no audio: ${audioPath}`);
  } else {
    const src = p.tts.placeholder === "tone"
      ? "sine=frequency=440:sample_rate=48000" : "anullsrc=r=48000:cl=stereo";
    const vol = p.tts.placeholder === "tone" ? ["-af", "volume=0.05"] : [];
    run("ffmpeg", ["-y", "-f", "lavfi", "-i", src, ...vol,
      "-t", String(p.durationSeconds), audioPath], "FFmpeg (placeholder audio)");
  }
  run("ffmpeg", ffmpegArgs(p, audioPath, srtPath), "FFmpeg");

  const metadata = { ...p, dryRun: false, renderedAt: new Date().toISOString(),
    inputTitle: input.title ?? null };
  writeFileSync(p.sidecars.metadata, JSON.stringify(metadata, null, 2) + "\n");
  return metadata;
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
    if (args.help) { console.log(usage()); return; }
    const input = args.input
      ? JSON.parse(readFileSync(resolve(args.input), "utf8"))
      : (args.dryRun ? SAMPLE : (() => { throw new Error("--input is required (or use --dry-run for the sample plan)"); })());
    const p = plan(input, args);
    if (args.dryRun) {
      console.log(JSON.stringify({ ...p, note:
        "Dry run: nothing rendered or written; ffmpeg/Kokoro not invoked." }, null, 2));
      return;
    }
    const done = render(p, input);
    console.log(JSON.stringify({ out: done.out, sidecars: done.sidecars,
      durationSeconds: done.durationSeconds, tts: done.tts,
      disclosure: done.disclosure, warnings: done.warnings }, null, 2));
  } catch (err) {
    console.error(`make-reel: ${err.message}\n\n${usage()}`);
    process.exitCode = 2;
  }
}

main();
