#!/usr/bin/env -S node --experimental-strip-types
// Measured latency bench for the next-agent / Skydive-style layer.
// Offline fixtures only: no live model, no desktop, no network. Numbers are
// this machine, this commit — compare before/after on the same machine.
//   node --experimental-strip-types scripts/bench-next-agent-speed.ts
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { instantLocalPath } from "../server/next-agent/openultron.ts";
import { intakeCommand, ScreenStream } from "../server/next-agent/skydive.ts";
import { createNextAgentService, measureQa } from "../server/next-agent/service.ts";

function stats(samples: number[]) {
  const s = [...samples].sort((a, b) => a - b);
  const pick = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
  return { n: s.length, p50Ms: +pick(0.5).toFixed(3), p95Ms: +pick(0.95).toFixed(3),
    meanMs: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(3) };
}
async function bench(name: string, iterations: number, fn: (i: number) => unknown) {
  for (let i = 0; i < Math.min(50, iterations); i++) await fn(i); // warmup
  const samples: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    await fn(i);
    samples.push(performance.now() - t0);
  }
  return { name, ...stats(samples) };
}

const results = [];
const commands = [
  "hey machi youtube open pannu", "edit this video vertical captions",
  "whatsapp la sanremes ku hi message anupu", "scroll pannu", "status ena aachu",
  "zepto la dosa order pannu", "play a song machi", "chrome open panni new tamil movies list search pannu",
];
results.push(await bench("instantLocalPath", 5000, (i) => instantLocalPath(commands[i % commands.length]!)));
results.push(await bench("intakeCommand-partial", 5000, (i) =>
  intakeCommand(commands[i % commands.length]!, { final: false, source: "voice" })));

const labels = Array.from({ length: 200 }, (_, i) => `Button ${i} label text`);
let frameMs = 0;
results.push(await bench("screenStream.push-200labels", 2000, () => {
  const stream = new ScreenStream("synthetic-test", { maxFps: 100000 });
  frameMs += 1;
  stream.push({ atMs: frameMs, width: 1920, height: 1080, app: "chrome", title: "YouTube", labels }, true);
  stream.isSettled(frameMs);
}));

const dir = mkdtempSync(join(tmpdir(), "sanremes-bench-"));
const svc = createNextAgentService({ dataDir: dir });
results.push(await bench("service.status", 30, () => svc.status()));
results.push(await bench("service.createGoalPlan", 200, (i) => svc.createGoalPlan(`edit video number ${i}`)));

// QA measurement on a real generated clip: 4 ffmpeg passes today.
const clip = join(dir, "clip.mp4");
execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=duration=3:size=320x240:rate=24",
  "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-shortest", clip]);
results.push(await bench("measureQa-3s-clip", 5, () => measureQa(clip, false)));

let commit = "unknown";
try { commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(); } catch { /* noop */ }
console.log(JSON.stringify({ commit, node: process.version, results }, null, 2));
