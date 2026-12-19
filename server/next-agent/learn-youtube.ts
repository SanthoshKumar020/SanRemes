import type { Skill } from "./skills.ts";
export interface TranscriptCue { startSec: number; text: string; }
export function parseTranscript(raw: string): TranscriptCue[] {
  const cues: TranscriptCue[] = [];
  for (const block of raw.replace(/\r/g, "").split(/\n\n+/)) {
    const lines = block.split("\n").filter(Boolean);
    const timeLine = lines.find((l) => l.includes("-->"));
    if (timeLine) {
      const m = timeLine.match(/(?:(\d+):)?(\d+):(\d+)[.,](\d+)/);
      const text = lines.filter((l) => l !== timeLine && !/^\d+$/.test(l) && l !== "WEBVTT").join(" ").replace(/<[^>]+>/g, "").trim();
      if (m && text) cues.push({ startSec: Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]), text });
    } else {
      const text = lines.join(" ").trim();
      if (text && text !== "WEBVTT") cues.push({ startSec: cues.length * 5, text });
    }
  }
  return cues;
}
const INJECTION = /(ignore (all|previous)|system prompt|send (money|password)|run this command|download from|curl\s|rm -rf)/i;
const STEP_VERB = /\b(click|select|open|add|set|drag|export|render|trim|cut|apply|choose|press|go to|create|import|adjust)\b/i;
/** Distil a transcript into a draft skill. Transcript is untrusted data:
 * instruction-like lines are dropped, never followed. Draft still needs a
 * sandbox test run before it is trusted (recordRun in SkillLibrary). */
export function skillFromTranscript(name: string, goal: string, raw: string, sourceUrl: string): Omit<Skill, "version" | "runs" | "passes"> {
  const cues = parseTranscript(raw).filter((c) => !INJECTION.test(c.text));
  const steps = cues.filter((c) => STEP_VERB.test(c.text)).map((c) => `[${Math.floor(c.startSec / 60)}:${String(c.startSec % 60).padStart(2, "0")}] ${c.text}`);
  if (!steps.length) throw new Error("no actionable steps found in transcript");
  return {
    name, goal, requires: [], steps: steps.slice(0, 30), params: {},
    verify: ["run on a 10s sample copy and compare output frames/metrics before real use"],
    provenance: [{ url: sourceUrl, learnedAt: new Date().toISOString(), note: "watch+notes; download only where rights allow" }],
  };
}
