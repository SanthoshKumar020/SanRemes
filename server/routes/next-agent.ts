// Next-level agent core, wired: checkpointed plans, permission-gated install
// proposals (never executed here), skill learning from transcripts, FFmpeg
// timeline render with measured QA and a bounded fix loop, audit + kill
// switch. Admin scope by default (request-auth requiredScope), so only the
// owner reaches these. Not AGI: a deterministic loop with human gates.
//   GET  /api/next-agent/status
//   POST /api/next-agent/plans { goal }            GET /api/next-agent/plans[/:id]
//   POST /api/next-agent/plans/:id/steps/:step { status, note? }
//   POST /api/next-agent/proposals { needed, installed?, platform? }
//   POST /api/next-agent/proposals/approve { capability, platform? }
//   POST /api/next-agent/skills/learn { name, goal, transcript, sourceUrl }
//   GET  /api/next-agent/skills?q=                 POST /api/next-agent/skills/:name/run { passed, failure? }
//   POST /api/next-agent/render { planId?, timeline, output? }
//   POST /api/next-agent/kill { reason? }          POST /api/next-agent/resume
//   GET  /api/next-agent/audit
//   GET  /api/next-agent/edit/project|export   POST /api/next-agent/edit/actions|mcp|undo|redo|import|render
import { sharedNextAgentService } from "../next-agent/chat-intercept.ts";
import type { NextAgentService, Platform } from "../next-agent/service.ts";
import { hudStatus, instantLocalPath, modelRouter, redactSecrets, routeModel, validateUiaAction } from "../next-agent/openultron.ts";
import { profiler } from "../next-agent/speed.ts";
import type { StepStatus } from "../next-agent/planner.ts";
import type { Timeline } from "../next-agent/video-pipeline.ts";
import { importProject, projectToTimeline, type EditAction } from "../next-agent/openreel.ts";
import { createMirrorSession, FLOWS, Overlay, SkydiveManager, validatePilotAction, type Annotation, type StreamSource } from "../next-agent/skydive.ts";
import { BrowserDomExecutor, type BrowserAction } from "../next-agent/browser-executor.ts";
import { RemoteExecutor, remoteConfigFromEnv } from "../next-agent/remote-executor.ts";
import { renderOverlayOnFrame } from "../next-agent/overlay-render.ts";
import { JarvisManager } from "../next-agent/jarvis.ts";
import { classifyTask, SkyvernManager, type ExtractSchema, type WorkflowBlock } from "../next-agent/skyvern.ts";
import { demoPlanner, FreefallMcp, FreefallSession, parseCommandLine, type FreefallMode } from "../next-agent/freefall.ts";
import { createFreefallDecider, createFreefallPlanner } from "../next-agent/freefall-planner.ts";
import { CompositeFreefallExecutor } from "../next-agent/freefall-executor.ts";
import { LocalDesktopExecutor } from "../next-agent/local-desktop-executor.ts";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PASS, type RouteHandler } from "./table.ts";

const PLATFORMS: Platform[] = ["win32", "darwin", "linux", "android"];
const STEP_STATUSES: StepStatus[] = ["pending", "running", "done", "failed", "blocked", "skipped"];

function record(body: unknown): Record<string, unknown> {
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}
function str(value: unknown): string { return typeof value === "string" ? value : ""; }
function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}
function platformOf(value: unknown): Platform {
  return PLATFORMS.includes(value as Platform) ? (value as Platform)
    : process.platform === "win32" || process.platform === "darwin" ? process.platform : "linux";
}

export function createNextAgentRoutes(deps: { service?: NextAgentService } = {}): RouteHandler {
  let service = deps.service;
  const svc = () => (service ??= sharedNextAgentService());
  const sky = new SkydiveManager();
  const jarvis = new JarvisManager(sky); // shares session + confirm gate with skydive routes
  let browser: BrowserDomExecutor | null = null;
  const browserExec = () => {
    // Visible foreground window on a desktop (drive mode must be seen);
    // headless where there is no display, or when explicitly requested.
    const headless = process.env.SANREMES_BROWSER_HEADLESS === "1"
      || (process.platform !== "win32" && process.platform !== "darwin"
        && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY);
    browser ??= new BrowserDomExecutor({ confirms: sky.confirms, assertAlive: () => svc().assertAlive(), headless });
    browser.setStream(sky.session?.stream);
    return browser;
  };
  let skyvern: SkyvernManager | null = null;
  const skyvernMgr = () => (skyvern ??= new SkyvernManager(browserExec(),
    { downloadDir: join(tmpdir(), "sanremes-downloads") }));
  const remoteExec = () => new RemoteExecutor(remoteConfigFromEnv(), {
    confirms: sky.confirms, assertAlive: () => svc().assertAlive(),
  });
  // The server runs on the user's own PC: desktop actions run locally via
  // PowerShell UIAutomation with no pairing. The paired MACHI remote agent
  // is only a fallback when the local hand is unavailable.
  const localExec = () => new LocalDesktopExecutor({
    confirms: sky.confirms, assertAlive: () => svc().assertAlive(),
  });
  // Freefall-style voice+screen session; shares the confirm gate with
  // skydive/jarvis. Drive/background execute through the composite hands:
  // browser DOM for web, local desktop for apps. Planner is model-backed
  // when a provider key is configured in the environment (free-first
  // Groq > Gemini > OpenAI > Claude), else the scripted demo.
  const freefall = new FreefallSession("dry-run",
    new CompositeFreefallExecutor({ browser: browserExec, windows: localExec, remote: remoteExec }), sky.confirms,
    createFreefallPlanner() ?? demoPlanner, createFreefallDecider());
  const freefallMcp = new FreefallMcp(freefall);
  return async ({ req, res, url, path, method, json, readBody }) => {
    if (!path.startsWith("/api/next-agent/")) return PASS;
    res.setHeader("cache-control", "no-store");
    const rest = path.slice("/api/next-agent/".length);
    try {
      if (rest === "status" && method === "GET") return json(res, 200, await svc().status());
      if (rest === "hud" && method === "GET") {
        const s = await svc().status();
        return json(res, 200, hudStatus({ state: s.killed ? "stopped" : "ready", killed: s.killed, plans: s.plans, skills: s.skills, lastAction: "status check" }));
      }
      if (rest === "audit" && method === "GET") return json(res, 200, { entries: svc().audit() });
      if (rest === "speed" && method === "GET") {
        return json(res, 200, { latency: profiler.all(), modelRouting: modelRouter.stats(),
          note: "Measured on this machine only; no vendor speed claims." });
      }
      if (rest === "skydive/session" && method === "GET") {
        return json(res, 200, { session: sky.session?.status() ?? null, pendingConfirms: sky.confirms.pending(), flows: Object.keys(FLOWS) });
      }
      if (rest === "skydive/overlay" && method === "GET") {
        const now = Date.now();
        return json(res, 200, { annotations: sky.session?.overlay.active(now) ?? [],
          svg: sky.session?.overlay.toSvg(1920, 1080, now) ?? "" });
      }
      if (rest === "jarvis/status" && method === "GET") return json(res, 200, jarvis.status(Date.now()));
      if (rest === "freefall/status" && method === "GET") return json(res, 200, freefall.status(Date.now()));
      if (rest === "freefall/companion" && method === "GET") {
        const now = Date.now();
        return json(res, 200, { companion: freefall.companion.state(freefall.mode, freefall.state),
          annotations: freefall.companion.annotations(now), svg: freefall.companion.toSvg(1920, 1080, now) });
      }
      if (rest === "skyvern/status" && method === "GET") return json(res, 200, skyvernMgr().status());
      if (rest === "skyvern/workflows" && method === "GET") return json(res, 200, { workflows: skyvernMgr().listWorkflows(), runs: skyvernMgr().listRuns() });
      if (rest === "jarvis/screen" && method === "GET") return json(res, 200, jarvis.screen(Date.now()));
      if (rest === "edit/project" && method === "GET") return json(res, 200, svc().getEditProject());
      if (rest === "edit/export" && method === "GET") return json(res, 200, { projectJson: svc().exportEditProject() });
      if (rest === "plans" && method === "GET") return json(res, 200, { plans: svc().listPlans() });
      if (rest === "skills" && method === "GET") return json(res, 200, { skills: svc().searchSkills(url.searchParams.get("q") ?? "") });
      const planMatch = rest.match(/^plans\/([\w-]+)$/);
      if (planMatch && method === "GET") {
        const plan = svc().getPlan(planMatch[1]!);
        return plan ? json(res, 200, { plan }) : json(res, 404, { error: "no such plan" });
      }
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      const body = record(await readBody(req, 2_000_000));
      if (rest === "chat") {
        const message = str(body.message).trim();
        if (!message) return json(res, 400, { error: "message is required" });
        const instant = instantLocalPath(message);
        if (instant.intent === "edit-video" && instant.goal) {
          return json(res, 201, { ...instant, route: routeModel([], true), ...svc().createGoalPlan(instant.goal) });
        }
        if (instant.handled) return json(res, 200, { ...instant, route: routeModel([], true) });
        return json(res, 200, { handled: false, route: routeModel(strList(body.providers), false),
          reply: "Local-la mudiyala machi, model route paarunga.", echo: redactSecrets(message) });
      }
      if (rest === "uia/validate") return json(res, 200, validateUiaAction(body.action));
      if (rest === "skydive/session") {
        const goal = str(body.goal).trim();
        if (!goal) return json(res, 400, { error: "goal is required" });
        const sources: StreamSource[] = ["desktop-capture", "android-mediaprojection", "browser-screencast", "phone-mirror", "synthetic-test"];
        const source = sources.includes(body.source as StreamSource) ? body.source as StreamSource : "desktop-capture";
        return json(res, 201, { session: sky.startSession(goal, source, Date.now()).status() });
      }
      if (rest === "skydive/command") {
        const transcript = str(body.transcript || body.message).trim();
        if (!transcript) return json(res, 400, { error: "transcript is required" });
        return json(res, 200, sky.command(transcript, {
          final: body.final !== false, source: body.source === "voice" ? "voice" : "text", nowMs: Date.now(),
        }));
      }
      if (rest === "skydive/frame") {
        if (!sky.session) return json(res, 409, { error: "no live session; POST skydive/session first" });
        const frame = sky.session.stream.push({ atMs: Date.now(), width: Number(body.width) || 1920,
          height: Number(body.height) || 1080, app: str(body.app), title: str(body.title), labels: strList(body.labels) });
        return json(res, 200, { frame, settled: sky.session.stream.isSettled(Date.now()) });
      }
      if (rest === "skydive/control") {
        if (!sky.session) return json(res, 409, { error: "no live session" });
        const now = Date.now(); const action = str(body.action);
        if (action === "interrupt") sky.session.interrupt(str(body.reason) || "user stop", now);
        else if (action === "takeover") sky.session.takeover(now);
        else if (action === "resume") sky.session.resume(now);
        else if (action === "steer") sky.session.steer(str(body.goal), now);
        else if (action === "begin") sky.session.beginActing(now);
        else if (action === "step") return json(res, 200, { ...sky.session.stepVerdict(now), session: sky.session.status() });
        else return json(res, 400, { error: "action must be interrupt|takeover|resume|steer|begin|step" });
        return json(res, 200, { session: sky.session.status() });
      }
      if (rest === "skydive/confirm") {
        const now = Date.now();
        if (body.decide) {
          const cp = sky.confirms.decide(str(body.id), body.approve === true, now);
          if (cp?.status === "approved") sky.session?.resume(now);
          return cp ? json(res, 200, { checkpoint: cp }) : json(res, 404, { error: "no such checkpoint" });
        }
        if (!str(body.kind) || !str(body.summary)) return json(res, 400, { error: "kind and summary are required" });
        const cp = sky.confirms.request(str(body.kind), str(body.summary), str(body.payload), now);
        if (cp.status === "pending") sky.session?.pauseForConfirm(now);
        return json(res, 201, { checkpoint: cp });
      }
      if (rest === "skydive/pilot/validate") return json(res, 200, validatePilotAction(body));
      if (rest === "skydive/mirror") {
        return json(res, 201, { mirror: createMirrorSession(str(body.deviceLabel) || "phone", body.platform === "ios" ? "ios" : "android") });
      }
      if (rest === "plans") {
        const goal = str(body.goal).trim();
        if (!goal) return json(res, 400, { error: "goal is required, e.g. { \"goal\": \"edit this video into a reel\" }" });
        return json(res, 201, svc().createGoalPlan(goal));
      }
      const stepMatch = rest.match(/^plans\/([\w-]+)\/steps\/([\w-]+)$/);
      if (stepMatch) {
        const status = str(body.status) as StepStatus;
        if (!STEP_STATUSES.includes(status)) return json(res, 400, { error: `status must be one of ${STEP_STATUSES.join(", ")}` });
        return json(res, 200, { plan: svc().markPlanStep(stepMatch[1]!, stepMatch[2]!, status, str(body.note) || undefined) });
      }
      if (rest === "proposals") {
        return json(res, 200, { proposals: svc().proposals(strList(body.needed), strList(body.installed), platformOf(body.platform)) });
      }
      if (rest === "proposals/approve") {
        const capability = str(body.capability);
        if (!capability) return json(res, 400, { error: "capability is required" });
        const approved = svc().approveProposal(capability, platformOf(body.platform));
        return approved ? json(res, 200, approved) : json(res, 404, { error: `no install candidate known for ${capability}` });
      }
      if (rest === "skills/learn") {
        const [name, goal, transcript, sourceUrl] = [str(body.name), str(body.goal), str(body.transcript), str(body.sourceUrl)];
        if (!name || !goal || !transcript || !sourceUrl) return json(res, 400, { error: "name, goal, transcript and sourceUrl are required" });
        return json(res, 201, { skill: svc().learnSkill(name, goal, transcript, sourceUrl), trusted: false, note: "Draft skill: run it on a sample and POST /skills/:name/run before trusting it." });
      }
      const runMatch = rest.match(/^skills\/([\w-]+)\/run$/);
      if (runMatch) {
        return json(res, 200, { skill: svc().recordSkillRun(runMatch[1]!, body.passed === true, str(body.failure) || undefined) });
      }
      if (rest === "edit/actions") {
        const action = body.action as EditAction | undefined;
        if (!action?.type) return json(res, 400, { error: "action { type, ... } is required" });
        return json(res, 200, svc().applyEdit(action));
      }
      if (rest === "edit/mcp") {
        const action = body.action as EditAction | undefined;
        if (!str(body.tool) || !action?.type) return json(res, 400, { error: "tool and action { type, ... } are required" });
        return json(res, 200, svc().applyMcpEdit(str(body.tool), action));
      }
      if (rest === "edit/undo") return json(res, 200, svc().undoEdit());
      if (rest === "edit/redo") return json(res, 200, svc().redoEdit());
      if (rest === "edit/import") return json(res, 200, svc().importEditProject(body.project ?? body.projectJson ?? body));
      if (rest === "edit/render") return json(res, 200, await svc().renderEditProject(str(body.planId) || null, str(body.output) || undefined));
      if (rest === "render") {
        const timeline = body.project ? projectToTimeline(importProject(body.project)) : body.timeline as Timeline | undefined;
        if (!timeline || !Array.isArray(timeline.clips)) return json(res, 400, { error: "timeline { clips: [{source,startSec,endSec}], width, height, loudnessLufs } or project is required" });
        return json(res, 200, await svc().render(str(body.planId) || null, timeline, str(body.output) || undefined));
      }
      if (rest === "executor/browser") {
        const action = body.action as BrowserAction | undefined;
        if (!action?.type) return json(res, 400, { error: "action { type: navigate|click|type|scroll|key|snapshot|screenshot, ... } is required" });
        const result = await browserExec().act(action);
        svc().logExecutor("browser-executor", `${action.type}: ${result.status} — ${result.verifyDetail}`);
        return json(res, result.ok ? 200 : 409, result);
      }
      if (rest === "executor/browser/close") {
        await browser?.close(); browser = null;
        return json(res, 200, { closed: true });
      }
      if (rest === "executor/edit-video") {
        const input = str(body.input).trim();
        const instruction = str(body.instruction).trim();
        if (!input || !instruction) return json(res, 400, { error: "input (clip path) and instruction are required" });
        const result = await svc().editVideo(input, instruction, str(body.output) || undefined,
          { musicFile: str(body.musicFile) || undefined, name: str(body.name) || undefined });
        return json(res, 200, result);
      }
      if (rest === "executor/remote/health") {
        const surface = body.surface === "android-accessibility" ? "android-accessibility" : "windows-uia";
        return json(res, 200, await remoteExec().health(surface));
      }
      if (rest === "executor/remote/dispatch") {
        const result = await remoteExec().dispatch(body.action ?? body, str(body.confirmId) || undefined);
        svc().logExecutor("remote-executor", `${result.surface}: ${result.state} — ${result.detail}`);
        return json(res, result.ok ? 200 : 409, result);
      }
      if (rest === "executor/remote/screen") return json(res, 200, await remoteExec().windowsScreen());
      if (rest === "executor/remote/task") {
        if (!str(body.taskId)) return json(res, 400, { error: "taskId is required" });
        return json(res, 200, await remoteExec().androidTask(str(body.taskId)));
      }
      if (rest === "executor/overlay") {
        const exec = browserExec();
        if (!exec.lastFramePng) return json(res, 409, { error: "no browser frame yet; POST executor/browser navigate/screenshot first" });
        const overlay = sky.session?.overlay ?? new Overlay();
        const now = Date.now();
        const annotations = Array.isArray(body.annotations) ? body.annotations as Annotation[] : [];
        for (const a of annotations) overlay.show(a, now, 60_000);
        const output = str(body.output) || join(tmpdir(), `sanremes-overlay-${now.toString(36)}.png`);
        const result = await renderOverlayOnFrame(exec.lastFramePng, overlay, 1280, 800, output, now);
        svc().logExecutor("overlay-render", result.detail);
        return json(res, 200, result);
      }
      if (rest === "jarvis/devices") {
        const kind = body.kind === "laptop" ? "laptop" : "phone";
        return json(res, 201, { device: jarvis.registerDevice({ id: str(body.id) || undefined, kind,
          label: str(body.label) || undefined, capabilities: strList(body.capabilities).length ? strList(body.capabilities) : undefined }, Date.now()) });
      }
      if (rest === "jarvis/voice") {
        const transcript = str(body.transcript || body.message).trim();
        if (!transcript) return json(res, 400, { error: "transcript is required" });
        return json(res, 200, jarvis.voice({ deviceId: str(body.deviceId) || "phone-1", transcript,
          final: body.final !== false, source: body.source === "text" ? "text" : "voice",
          providers: strList(body.providers) }, Date.now()));
      }
      if (rest === "jarvis/control") {
        return json(res, 200, jarvis.control({ action: str(body.action), reason: str(body.reason) || undefined,
          goal: str(body.goal) || undefined, confirmId: str(body.confirmId) || undefined,
          approve: body.approve === true }, Date.now()));
      }
      if (rest === "jarvis/confirm") {
        if (!str(body.kind) || !str(body.summary)) return json(res, 400, { error: "kind and summary are required" });
        return json(res, 201, { checkpoint: jarvis.requestConfirm(str(body.kind), str(body.summary), str(body.payload), Date.now()) });
      }
      if (rest === "jarvis/screen/frame") {
        return json(res, 200, jarvis.screenFrame({ width: Number(body.width) || undefined,
          height: Number(body.height) || undefined, app: str(body.app), title: str(body.title),
          labels: strList(body.labels) }, Date.now()));
      }
      if (rest === "jarvis/overlay") {
        const annotation = body.annotation as Annotation | undefined;
        if (!annotation?.kind) return json(res, 400, { error: "annotation { kind, ... } is required" });
        jarvis.annotate(annotation, Date.now(), Number(body.ttlMs) || 4000);
        return json(res, 200, jarvis.screen(Date.now()));
      }
      if (rest === "jarvis/speech-done") return json(res, 200, { spoken: jarvis.speechDone() });
      if (rest.startsWith("skyvern/")) {
        const mgr = skyvernMgr();
        const page = mgr.aiPage;
        const prompt = str(body.prompt || body.message).trim();
        const schema = (body.schema && typeof body.schema === "object" ? body.schema : {}) as ExtractSchema;
        if (rest === "skyvern/classify") return json(res, 200, { kind: classifyTask(prompt, { selector: str(body.selector) || undefined, reusable: body.reusable === true }) });
        if (rest === "skyvern/act") {
          if (!prompt) return json(res, 400, { error: "prompt is required, e.g. { \"prompt\": \"click Apply now\" }" });
          const r = await page.act(prompt, { selector: str(body.selector) || undefined, confirmId: str(body.confirmId) || undefined });
          svc().logExecutor("skyvern-act", `${r.via}: ${r.detail}`);
          return json(res, r.ok ? 200 : 409, r);
        }
        if (rest === "skyvern/extract") return json(res, 200, await page.extract(prompt, schema));
        if (rest === "skyvern/validate") return json(res, 200, await page.validate(prompt));
        if (rest === "skyvern/prompt") return json(res, 200, await page.prompt(prompt, schema));
        if (rest === "skyvern/form") {
          const data = record(body.data);
          const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)]));
          if (Object.keys(fields).length === 0) return json(res, 400, { error: "data { field: value } is required" });
          return json(res, 200, await page.fillForm(fields, { submit: body.submit === true, confirmId: str(body.confirmId) || undefined }));
        }
        if (rest === "skyvern/download") {
          if (!str(body.url)) return json(res, 400, { error: "url is required" });
          const run = await mgr.runWorkflow([{ type: "download", url: str(body.url) }], "download");
          return json(res, run.status === "done" ? 200 : 409, run);
        }
        if (rest === "skyvern/workflows") {
          const blocks = Array.isArray(body.blocks) ? body.blocks as WorkflowBlock[] : [];
          if (!blocks.length) return json(res, 400, { error: "blocks[] is required" });
          return json(res, 201, { workflow: mgr.createWorkflow(str(body.name) || "workflow", blocks) });
        }
        if (rest === "skyvern/workflow/run") {
          const blocks = Array.isArray(body.blocks) ? body.blocks as WorkflowBlock[] : null;
          if (!str(body.id) && !blocks) return json(res, 400, { error: "id or blocks[] is required" });
          const run = await mgr.runWorkflow(str(body.id) || blocks!, str(body.name) || "adhoc");
          svc().logExecutor("skyvern-workflow", `${run.workflowId}: ${run.status}`);
          return json(res, run.status === "done" ? 200 : 409, run);
        }
        return json(res, 404, { error: "no such skyvern route" });
      }
      if (rest.startsWith("freefall/")) {
        const now = Date.now();
        if (rest === "freefall/mode") {
          const modes: FreefallMode[] = ["dry-run", "background", "drive", "guide"];
          if (!modes.includes(body.mode as FreefallMode)) return json(res, 400, { error: `mode must be one of ${modes.join(", ")}` });
          freefall.setMode(body.mode as FreefallMode);
          return json(res, 200, freefall.status(now));
        }
        if (rest === "freefall/talk") {
          const phase = str(body.phase);
          if (phase === "press") { freefall.pressTalk(now); return json(res, 200, freefall.status(now)); }
          if (phase === "partial") return json(res, 200, freefall.partialTranscript(str(body.transcript), now));
          if (phase === "release") return json(res, 200, { results: await freefall.releaseTalk(str(body.transcript), now), status: freefall.status(now) });
          return json(res, 400, { error: "phase must be press | partial | release" });
        }
        if (rest === "freefall/act") {
          const cmd = parseCommandLine(str(body.command));
          if (!cmd) return json(res, 400, { error: "unparseable command line" });
          return json(res, 200, await freefall.act(cmd, now, { confirmId: str(body.confirmId) || undefined }));
        }
        if (rest === "freefall/task") {
          if (!str(body.goal).trim()) return json(res, 400, { error: "goal is required" });
          return json(res, 200, { results: await freefall.runGoal(str(body.goal), now), status: freefall.status(now) });
        }
        if (rest === "freefall/stop") { freefall.stop(now); return json(res, 200, freefall.status(now)); }
        if (rest === "freefall/mcp") return json(res, 200, await freefallMcp.handleRpc(body) ?? {});
        return json(res, 404, { error: "no such freefall route" });
      }
      if (rest === "kill") { svc().kill(str(body.reason) || "stopped by user"); return json(res, 200, { killed: true }); }
      if (rest === "resume") { svc().resume(); return json(res, 200, { killed: false }); }
      return json(res, 404, { error: "no such next-agent route" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return json(res, /kill switch/.test(message) ? 409 : 400, { error: message });
    }
  };
}
