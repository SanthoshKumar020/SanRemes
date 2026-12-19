// Next-agent service: the executor wiring around the deterministic core.
// Persists plan checkpoints, the skill library and the hash-chained audit log
// under <dataDir>/next-agent, renders timelines with FFmpeg (argv, never a
// shell string), measures QA from the real output and runs a bounded fix
// loop. Installs are only ever proposals: nothing here installs anything,
// and payment/OTP/password/CAPTCHA stay human-only via permissions.gate.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { defaultDataDir } from "../data-dir.ts";
import { AuditLog, type AuditEntry } from "./audit.ts";
import { skillFromTranscript } from "./learn-youtube.ts";
import { gate, type GateDecision } from "./permissions.ts";
import { createPlan, markStep, planProgress, resumeCheckpoint, serializeCheckpoint, videoEditPlan, type Plan, type StepStatus } from "./planner.ts";
import { SkillLibrary, type Skill } from "./skills.ts";
import { capabilityGaps, proposeInstall, type InstallProposal } from "./tool-acquisition.ts";
import { reflexionLoop } from "./verifier.ts";
import { ffmpegArgs, qaIssues, validateTimeline, type QaReport, type Timeline } from "./video-pipeline.ts";
import { applyMcpEditAction, createProject, EditHistory, exportProject, importProject, MCP_EDIT_TOOLS, projectToTimeline, type EditAction, type EditProject } from "./openreel.ts";
import { executeEditVideo, type EditVideoOptions, type EditVideoResult } from "./edit-video.ts";
import { profiler, TtlCache } from "./speed.ts";

const execFileAsync = promisify(execFile);
export type Platform = "win32" | "darwin" | "linux" | "android";

export interface RenderResult {
  output: string;
  qa: QaReport;
  issues: string[];
  iterations: number;
  passed: boolean;
  history: Array<{ iteration: number; issues: string[] }>;
}

export interface NextAgentService {
  status(): Promise<{ killed: boolean; tools: Record<string, boolean>; plans: number; skills: number; auditEntries: number; auditChainValid: boolean }>;
  createGoalPlan(goal: string): { plan: Plan; skillMatches: Skill[]; proposals: InstallProposal[] };
  listPlans(): Plan[];
  getPlan(id: string): Plan | null;
  markPlanStep(id: string, stepId: string, status: StepStatus, note?: string): Plan;
  proposals(needed: string[], installed: string[], platform: Platform): InstallProposal[];
  approveProposal(capability: string, platform: Platform): { proposal: InstallProposal; gate: GateDecision; instruction: string; executed: false } | null;
  learnSkill(name: string, goal: string, transcript: string, sourceUrl: string): Skill;
  searchSkills(query: string): Skill[];
  recordSkillRun(name: string, passed: boolean, failure?: string): Skill;
  render(planId: string | null, timeline: Timeline, output?: string): Promise<RenderResult>;
  getEditProject(): { project: EditProject; canUndo: boolean; canRedo: boolean; tools: typeof MCP_EDIT_TOOLS };
  applyEdit(action: EditAction): { project: EditProject; canUndo: boolean; canRedo: boolean };
  applyMcpEdit(toolName: string, action: EditAction): { project: EditProject; canUndo: boolean; canRedo: boolean };
  undoEdit(): { project: EditProject; canUndo: boolean; canRedo: boolean };
  redoEdit(): { project: EditProject; canUndo: boolean; canRedo: boolean };
  importEditProject(input: unknown): { project: EditProject; canUndo: boolean; canRedo: boolean };
  exportEditProject(): string;
  renderEditProject(planId: string | null, output?: string): Promise<RenderResult>;
  kill(reason: string): void;
  resume(): void;
  /** Persist coalesced writes now (kill/resume already flush). */
  flush(): void;
  audit(): AuditEntry[];
  /** Executor wiring: kill-switch check + audit line for real executors. */
  assertAlive(): void;
  logExecutor(event: string, detail: string): void;
  editVideo(input: string, instruction: string, output?: string, opts?: EditVideoOptions): Promise<EditVideoResult>;
}

function genericPlan(goal: string): Plan {
  return createPlan(goal, [
    { id: "intake", title: "Understand goal, snapshot inputs", tool: "planner", verify: "inputs listed, originals untouched" },
    { id: "gaps", title: "Check tools/assets, propose installs", tool: "tool-acquisition", dependsOn: ["intake"], verify: "every capability present or approved proposal" },
    { id: "learn", title: "Find or learn a skill for this", tool: "skills", dependsOn: ["intake"], verify: "skill found or draft tested on a sample" },
    { id: "execute", title: "Execute with permission gates", tool: "executor", dependsOn: ["gaps", "learn"], verify: "each action gated and audit-logged" },
    { id: "verify", title: "Verify against external checks", tool: "verifier", dependsOn: ["execute"], verify: "checks pass, not self-opinion" },
    { id: "deliver", title: "Human review and deliver", tool: "human-gate", dependsOn: ["verify"], verify: "user approved final" },
  ]);
}

async function toolPresent(cmd: string): Promise<boolean> {
  try { await execFileAsync(cmd, ["-version"], { timeout: 10_000 }); return true; } catch { return false; }
}

async function run(cmd: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  const { stdout, stderr } = await execFileAsync(cmd, args, { timeout: 600_000, maxBuffer: 32 * 1024 * 1024 });
  return { stdout: String(stdout), stderr: String(stderr) };
}

/** Measure QA from the rendered file itself: probe duration, loudnorm
 * analysis, blackdetect and silencedetect. Captions are burned in at render
 * time, so presence means the burn-in filter ran with an existing file —
 * this does not OCR frames and does not claim to. */
export async function measureQa(file: string, captionsBurnedIn: boolean): Promise<QaReport> {
  const probe = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  const durationSec = Number.parseFloat(probe.stdout.trim()) || 0;
  const ratio = async (args: string[], re: RegExp): Promise<number> => {
    if (!durationSec) return 0;
    const out = await run("ffmpeg", ["-i", file, ...args, "-f", "null", "-"]).catch((e: { stderr?: string }) => ({ stdout: "", stderr: e.stderr ?? "" }));
    let total = 0;
    for (const m of out.stderr.matchAll(re)) total += Number.parseFloat(m[1]!);
    return Math.min(1, total / durationSec);
  };
  // The three analysis passes read the same file independently; running
  // them sequentially tripled QA latency for no reason.
  const [loudnessLufs, blackFrameRatio, silenceRatio] = await Promise.all([
    run("ffmpeg", ["-i", file, "-vn", "-af", "loudnorm=print_format=json", "-f", "null", "-"])
      .then((loud) => {
        const m = loud.stderr.match(/"input_i"\s*:\s*"(-?[\d.]+)"/);
        return m ? Number.parseFloat(m[1]!) : -70;
      })
      .catch(() => -70), // silent/no-audio output keeps the -70 floor, QA will flag it
    ratio(["-vf", "blackdetect=d=0.1:pix_th=0.10", "-an"], /black_duration:([\d.]+)/g),
    ratio(["-vn", "-af", "silencedetect=noise=-50dB:d=0.5"], /silence_duration: ([\d.]+)/g),
  ]);
  return { durationSec, loudnessLufs, blackFrameRatio, silenceRatio, captionsPresent: captionsBurnedIn };
}

export function createNextAgentService(options: { dataDir?: string } = {}): NextAgentService {
  const dir = join(options.dataDir ?? defaultDataDir(), "next-agent");
  mkdirSync(dir, { recursive: true });
  const plansFile = join(dir, "plans.json");
  const skillsFile = join(dir, "skills.json");
  const auditFile = join(dir, "audit.json");
  const stateFile = join(dir, "state.json");
  const readJson = <T,>(file: string, fallback: T): T => {
    try { return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : fallback; } catch { return fallback; }
  };

  const plans = new Map<string, Plan>();
  for (const raw of readJson<string[]>(plansFile, [])) {
    try { const plan = resumeCheckpoint(raw); plans.set(plan.id, plan); } catch { /* skip a corrupt checkpoint, keep the rest */ }
  }
  const skills = SkillLibrary.fromJSON(JSON.stringify(readJson<Skill[]>(skillsFile, [])));
  const audit = AuditLog.fromEntries(readJson<AuditEntry[]>(auditFile, []));
  if (readJson<{ killed?: boolean }>(stateFile, {}).killed) audit.killSwitch("restored from previous session");
  const editFile = join(dir, "edit-project.autosave.json");
  let editHistory: EditHistory;
  try { editHistory = existsSync(editFile) ? EditHistory.fromAutosave(readFileSync(editFile, "utf8")) : new EditHistory(createProject()); }
  catch { editHistory = new EditHistory(createProject()); }
  const saveEdit = () => scheduleSave("edit");
  const editState = () => ({ project: editHistory.current, canUndo: editHistory.canUndo, canRedo: editHistory.canRedo });

  // Writes are coalesced: rewriting the whole audit/plans file on every
  // append is O(n^2) over a session. A 100ms debounce collapses bursts
  // (plan creation, step marks, executor logs) into one write per file;
  // kill/resume/flush persist synchronously. Trade-off: a hard crash can
  // lose the last <100ms of audit lines — never a gate decision, which is
  // checked in memory before acting.
  const dirty = new Set<string>();
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  const writers: Record<string, () => void> = {
    plans: () => writeFileSync(plansFile, JSON.stringify([...plans.values()].map(serializeCheckpoint))),
    skills: () => writeFileSync(skillsFile, skills.toJSON()),
    audit: () => writeFileSync(auditFile, JSON.stringify(audit.list())),
    edit: () => writeFileSync(editFile, editHistory.autosave()),
  };
  const flush = () => {
    clearTimeout(flushTimer); flushTimer = undefined;
    for (const key of dirty) writers[key]?.();
    dirty.clear();
  };
  const scheduleSave = (key: string) => {
    dirty.add(key);
    flushTimer ??= setTimeout(flush, 100);
    flushTimer.unref?.();
  };
  const savePlans = () => scheduleSave("plans");
  const saveSkills = () => scheduleSave("skills");
  const log = (event: string, detail: string) => { audit.append(event, detail); scheduleSave("audit"); };
  const saveState = () => writeFileSync(stateFile, JSON.stringify({ killed: audit.isKilled }));
  const toolCache = new TtlCache<boolean>(60_000);
  let chainCache = { length: -1, valid: true };

  return {
    async status() {
      return profiler.span("service.status", async () => {
        // Tool presence barely changes; spawning ffmpeg/ffprobe on every
        // status/HUD poll cost ~60ms measured. Cache 60s, singleflight.
        const [ffmpeg, ffprobe] = await Promise.all([
          toolCache.through("ffmpeg", () => toolPresent("ffmpeg")),
          toolCache.through("ffprobe", () => toolPresent("ffprobe")),
        ]);
        // Chain validity only changes when entries append; cache by length.
        const entries = audit.list();
        if (chainCache.length !== entries.length) {
          chainCache = { length: entries.length, valid: audit.verifyChain() };
        }
        return { killed: audit.isKilled, tools: { ffmpeg, ffprobe }, plans: plans.size,
          skills: skills.list().length, auditEntries: entries.length, auditChainValid: chainCache.valid };
      });
    },
    createGoalPlan(goal) {
      audit.assertAlive();
      const plan = /\b(video|reel|edit|clip|short)\b/i.test(goal) ? videoEditPlan(goal) : genericPlan(goal);
      plans.set(plan.id, plan); savePlans();
      log("plan-created", `${plan.id}: ${plan.goal} (${plan.steps.length} steps)`);
      return { plan, skillMatches: skills.search(goal), proposals: [] };
    },
    listPlans: () => [...plans.values()],
    getPlan: (id) => plans.get(id) ?? null,
    markPlanStep(id, stepId, status, note) {
      audit.assertAlive();
      const plan = plans.get(id);
      if (!plan) throw new Error(`unknown plan ${id}`);
      markStep(plan, stepId, status, note); savePlans();
      log("step-marked", `${id}/${stepId} -> ${plan.steps.find((s) => s.id === stepId)?.status}${note ? `: ${note}` : ""}`);
      return plan;
    },
    proposals(needed, installed, plat) {
      const gaps = capabilityGaps(needed, installed, plat);
      log("proposals", gaps.map((g) => `${g.candidate.capability} via ${g.candidate.channel} (tier ${g.gate.tier}, ${g.gate.decision})`).join("; ") || "no gaps");
      return gaps;
    },
    approveProposal(capability, plat) {
      const proposal = proposeInstall(capability, plat, []);
      if (!proposal) return null;
      const decision = gate({ kind: proposal.candidate.channel === "play-store" ? "play-store-install" : "install-pinned-oss", detail: `Install ${proposal.candidate.tool}` }, true);
      // Approval is recorded, never executed here: the user runs the command
      // or taps Install in the Play Store listing themselves.
      log("proposal-approved", `${capability} via ${proposal.candidate.channel}; not executed by agent`);
      const instruction = proposal.candidate.channel === "play-store"
        ? `Open https://play.google.com/store/apps/details?id=${proposal.candidate.packageId} and tap Install yourself.`
        : `Run this yourself, then re-check: ${proposal.command}`;
      return { proposal, gate: decision, instruction, executed: false };
    },
    learnSkill(name, goal, transcript, sourceUrl) {
      audit.assertAlive();
      const draft = skillFromTranscript(name, goal, transcript, sourceUrl);
      const stored = skills.add(draft); saveSkills();
      log("skill-learned", `${name} v${stored.version} from ${sourceUrl} (draft: needs a passing sample run before trust)`);
      return stored;
    },
    searchSkills: (query) => skills.search(query),
    recordSkillRun(name, passed, failure) {
      const skill = skills.recordRun(name, passed, failure); saveSkills();
      log("skill-run", `${name}: ${passed ? "passed" : `failed (${failure ?? "no detail"})`} (${skill.passes}/${skill.runs})`);
      return skill;
    },
    async render(planId, timeline, output) {
      audit.assertAlive();
      if (timeline.captionsAss && !timeline.captionsFile) {
        const captionsFile = join(dir, "renders", `captions-${Date.now().toString(36)}.ass`);
        mkdirSync(dirname(captionsFile), { recursive: true });
        writeFileSync(captionsFile, timeline.captionsAss);
        timeline = { ...timeline, captionsFile };
      }
      const errors = validateTimeline(timeline);
      if (errors.length) throw new Error(errors.join("; "));
      for (const clip of timeline.clips) if (!existsSync(clip.source)) throw new Error(`clip source not found: ${clip.source}`);
      const out = output ?? join(dir, "renders", `${planId ?? "render"}-${Date.now().toString(36)}.mp4`);
      if (!/\.(mp4|mov|webm|mkv)$/i.test(out)) throw new Error("output must end .mp4/.mov/.webm/.mkv");
      mkdirSync(dirname(out), { recursive: true });
      const plan = planId ? plans.get(planId) : undefined;
      if (planId && !plan) throw new Error(`unknown plan ${planId}`);
      const mark = (step: string, status: StepStatus, note?: string) => {
        if (plan?.steps.some((s) => s.id === step)) { markStep(plan, step, status, note); savePlans(); }
      };
      mark("render", "running");
      let loudnessTarget = timeline.loudnessLufs;
      let lastQa: QaReport | null = null;
      try {
        const outcome = await reflexionLoop(
          async (issues) => {
            audit.assertAlive();
            // Bounded deterministic fix: if loudness measured off target,
            // shift the loudnorm target by the measured error and re-render.
            if (issues.some((i) => i.startsWith("loudness")) && lastQa) {
              loudnessTarget = Math.max(-24, Math.min(-9, loudnessTarget + (timeline.loudnessLufs - lastQa.loudnessLufs)));
            }
            await run("ffmpeg", ffmpegArgs({ ...timeline, loudnessLufs: loudnessTarget }, out));
            lastQa = await measureQa(out, Boolean(timeline.captionsFile && existsSync(timeline.captionsFile)));
            return lastQa;
          },
          (qa) => qaIssues(qa, timeline).map((issue) => ({ name: issue.split(" ")[0]!, passed: false, detail: issue })),
          3,
        );
        const issues = qaIssues(outcome.value, timeline);
        mark("render", "done", out);
        mark("qa", "running");
        mark("qa", outcome.passed ? "done" : "failed", issues.join("; ") || "QA passed");
        log("render", `${out}: ${outcome.iterations} iteration(s), QA ${outcome.passed ? "passed" : `issues: ${issues.join("; ")}`}`);
        return { output: out, qa: outcome.value, issues, iterations: outcome.iterations, passed: outcome.passed, history: outcome.history };
      } catch (error) {
        mark("render", "failed", error instanceof Error ? error.message : String(error));
        log("render-failed", `${out}: ${error instanceof Error ? error.message : String(error)}`);
        throw error;
      }
    },
    getEditProject: () => ({ ...editState(), tools: MCP_EDIT_TOOLS }),
    applyEdit(action) {
      audit.assertAlive();
      editHistory.apply(action); saveEdit();
      log("edit-action", action.type);
      return editState();
    },
    applyMcpEdit(toolName, action) {
      audit.assertAlive();
      applyMcpEditAction(editHistory, toolName, { action }); saveEdit();
      log("edit-mcp-action", `${toolName}: ${action.type}`);
      return editState();
    },
    undoEdit() { audit.assertAlive(); editHistory.undo(); saveEdit(); log("edit-undo", editHistory.current.id); return editState(); },
    redoEdit() { audit.assertAlive(); editHistory.redo(); saveEdit(); log("edit-redo", editHistory.current.id); return editState(); },
    importEditProject(input) {
      audit.assertAlive();
      editHistory = new EditHistory(importProject(input)); saveEdit();
      log("edit-import", editHistory.current.name);
      return editState();
    },
    exportEditProject: () => exportProject(editHistory.current),
    async renderEditProject(planId, output) {
      const timeline = projectToTimeline(editHistory.current);
      const ext = editHistory.current.exportPreset.container;
      return this.render(planId, timeline, output ?? join(dir, "renders", `${editHistory.current.id}-${Date.now().toString(36)}.${ext}`));
    },
    kill(reason) { audit.killSwitch(reason); saveState(); scheduleSave("audit"); flush(); },
    resume() { audit.resetKillSwitch(); saveState(); scheduleSave("audit"); flush(); },
    flush,
    audit: () => audit.list(),
    assertAlive() { audit.assertAlive(); },
    logExecutor(event, detail) { log(event, detail); },
    async editVideo(input, instruction, output, opts) {
      audit.assertAlive();
      const result = await executeEditVideo(
        (timeline, out) => this.render(null, timeline, out), input, instruction, output, opts);
      log("edit-video", `${input} -> ${result.render.output}: ${result.note}; QA ${result.render.passed ? "passed" : result.render.issues.join("; ")}`);
      return result;
    },
  };
}

export { planProgress };
