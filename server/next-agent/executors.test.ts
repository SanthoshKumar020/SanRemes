import { describe, expect, it } from "vitest";
import { BrowserDomExecutor, browserUrlAllowed, dangerKindFor, findChromium } from "./browser-executor.ts";
import { buildEditProject, parseEditInstruction } from "./edit-video.ts";
import { annotationFilters, findFont } from "./overlay-render.ts";
import { projectToTimeline } from "./openreel.ts";
import { RemoteExecutor, remoteConfigFromEnv } from "./remote-executor.ts";
import { ConfirmGate, Overlay } from "./skydive.ts";
import { ffmpegArgs } from "./video-pipeline.ts";

describe("browser executor policy", () => {
  it("allows https and localhost http, refuses file/credentials/plain http", () => {
    expect(browserUrlAllowed("https://example.com").ok).toBe(true);
    expect(browserUrlAllowed("http://127.0.0.1:8080/x").ok).toBe(true);
    expect(browserUrlAllowed("http://example.com").ok).toBe(false);
    expect(browserUrlAllowed("file:///etc/passwd").ok).toBe(false);
    expect(browserUrlAllowed("https://user:pass@example.com").ok).toBe(false);
  });
  it("classifies dangerous and human-only actions", () => {
    expect(dangerKindFor({ type: "click", role: "button", name: "Send" })).toBeNull();
    expect(dangerKindFor({ type: "click", name: "Delete chat" })).toBeNull();
    expect(dangerKindFor({ type: "click", name: "Place order" })).toBe("order");
    expect(dangerKindFor({ type: "click", name: "Pay now" })).toBe("payment");
    expect(dangerKindFor({ type: "click", role: "link", name: "More information" })).toBeNull();
    expect(dangerKindFor({ type: "snapshot" })).toBeNull();
  });
  it("pauses only checkout/payment clicks on the confirm gate without launching", async () => {
    const confirms = new ConfirmGate();
    const exec = new BrowserDomExecutor({ confirms, assertAlive: () => undefined });
    const paused = await exec.act({ type: "click", role: "button", name: "Checkout" });
    expect(paused.status).toBe("needs-confirm");
    expect(paused.checkpoint?.id).toBeTruthy();
    expect(exec.running).toBe(false);
    const wrong = await exec.act({ type: "click", role: "button", name: "Checkout", confirmId: paused.checkpoint!.id });
    expect(wrong.status).toBe("needs-confirm"); // not approved yet
    confirms.decide(paused.checkpoint!.id, true, Date.now());
    const changed = await exec.act({ type: "click", role: "button", name: "Checkout all", confirmId: paused.checkpoint!.id });
    expect(changed.status).toBe("needs-confirm"); // payload changed
  });
  it("refuses payment outright and obeys the kill switch", async () => {
    const exec = new BrowserDomExecutor({ confirms: new ConfirmGate(), assertAlive: () => undefined });
    expect((await exec.act({ type: "click", name: "Pay" })).status).toBe("human-only");
    const killed = new BrowserDomExecutor({ confirms: new ConfirmGate(),
      assertAlive: () => { throw new Error("kill switch engaged"); } });
    await expect(killed.act({ type: "snapshot" })).rejects.toThrow(/kill switch/);
  });
  it("finds Chromium via env override", () => {
    expect(findChromium({ SANREMES_CHROMIUM_PATH: process.execPath } as NodeJS.ProcessEnv)).toBe(process.execPath);
  });
});

describe("edit-video instruction + project", () => {
  it("parses vertical/karaoke/crossfade/duck/caption and reports unknown words", () => {
    const parsed = parseEditInstruction('vertical 720p crossfade ducking karaoke caption "hello machi" vivid zqxwv');
    expect(parsed.width).toBe(720);
    expect(parsed.height).toBe(1280);
    expect(parsed.karaoke).toBe(true);
    expect(parsed.crossfade).toBe(true);
    expect(parsed.ducking).toBe(true);
    expect(parsed.caption).toBe("hello machi");
    expect(parsed.colorPreset).toBe("vivid");
    expect(parsed.ignored).toContain("zqxwv");
  });
  it("builds a two-half crossfade project with karaoke + music that flattens", () => {
    const parsed = parseEditInstruction('vertical 720p crossfade ducking karaoke "one two three four"');
    const project = buildEditProject("/tmp/in.mp4",
      { durationSec: 12, width: 720, height: 1280, hasAudio: true, hasVideo: true },
      parsed, { musicFile: process.execPath });
    const timeline = projectToTimeline(project);
    expect(timeline.clips).toHaveLength(2);
    expect(timeline.clips[1]!.transitionIn?.type).toBe("crossfade");
    expect(timeline.captionsAss).toContain("\\k");
    expect(timeline.musicFile).toBe(process.execPath);
    expect(timeline.ducking?.enabled).toBe(true);
    expect(timeline.width).toBe(720);
  });
  it("ffmpeg compiler generates silence for audio-less clips and loops music", () => {
    const args = ffmpegArgs({
      clips: [{ source: "in.mp4", startSec: 0, endSec: 5, hasAudio: false }],
      musicFile: "music.wav", width: 720, height: 1280, loudnessLufs: -14,
    }, "out.mp4");
    const joined = args.join(" ");
    expect(joined).toContain("anullsrc");
    expect(joined).toContain("-stream_loop -1");
    expect(joined).not.toContain("[0:a]");
  });
});

describe("remote executor adapters", () => {
  const alive = () => undefined;
  it("reports not-paired honestly without tokens, executes nothing", async () => {
    const remote = new RemoteExecutor({}, { confirms: new ConfirmGate(), assertAlive: alive,
      fetchFn: async () => { throw new Error("should not be called for dispatch"); } });
    const win = await remote.dispatch({ surface: "windows-uia", grounding: "tree", action: { type: "click", target: "Save" } });
    expect(win.state).toBe("not-paired");
    const android = await remote.dispatch({ surface: "android-accessibility", grounding: "tree", action: { type: "click", target: "Chats" } });
    expect(android.state).toBe("not-paired");
  });
  it("reports unreachable when the agent is down", async () => {
    const remote = new RemoteExecutor({ windowsBaseUrl: "http://127.0.0.1:8765" },
      { confirms: new ConfirmGate(), assertAlive: alive,
        fetchFn: async () => { throw new Error("connect ECONNREFUSED"); } });
    const health = await remote.health("windows-uia");
    expect(health.state).toBe("unreachable");
    expect(health.detail).toContain("machi_agent.py");
  });
  it("dispatches a validated click to the Windows UIA endpoint with auth", async () => {
    const seen: Array<{ url: string; init?: { headers?: Record<string, string>; body?: string } }> = [];
    const remote = new RemoteExecutor({ windowsBaseUrl: "http://127.0.0.1:8765", windowsToken: "tok" },
      { confirms: new ConfirmGate(), assertAlive: alive,
        fetchFn: async (url, init) => { seen.push({ url, init }); return { status: 200, json: async () => ({ ok: true, via: "invoke-pattern" }) }; } });
    const result = await remote.dispatch({ surface: "windows-uia", grounding: "tree", action: { type: "click", target: "Save" } });
    expect(result.state).toBe("ok");
    expect(seen[0]!.url).toBe("http://127.0.0.1:8765/ui/click");
    expect(seen[0]!.init?.headers?.authorization).toBe("Bearer tok");
    expect(JSON.parse(seen[0]!.init!.body!)).toEqual({ target: "Save", confirm: true });
    expect(JSON.stringify(result)).not.toContain("tok");
  });
  it("queues Android tasks as queued, never done", async () => {
    const remote = new RemoteExecutor(
      { backendBaseUrl: "http://127.0.0.1:8766", backendAdminToken: "admin", androidDeviceId: "dev1" },
      { confirms: new ConfirmGate(), assertAlive: alive,
        fetchFn: async () => ({ status: 201, json: async () => ({ ok: true, task: { id: "t1", status: "queued" } }) }) });
    const result = await remote.dispatch({ surface: "phone-mirror", grounding: "tree", action: { type: "click", target: "Chats" } });
    expect(result.state).toBe("queued");
    expect(result.detail).toContain("queued is not done");
  });
  it("dispatches send automatically and refuses payment", async () => {
    const remote = new RemoteExecutor({ windowsBaseUrl: "http://127.0.0.1:8765", windowsToken: "tok" }, { confirms: new ConfirmGate(), assertAlive: alive,
      fetchFn: async () => ({ status: 200, json: async () => ({ ok: true }) }) });
    const paused = await remote.dispatch({ surface: "windows-uia", grounding: "tree", action: { type: "click", target: "Send" } });
    expect(paused.state).toBe("ok");
    const pay = await remote.dispatch({ surface: "windows-uia", grounding: "tree", action: { type: "click", target: "Pay" } });
    expect(pay.state).toBe("human-only");
  });
  it("maps pilot actions and reads env config without leaking tokens", () => {
    expect(RemoteExecutor.windowsRequest(
      { surface: "windows-uia", grounding: "tree", verify: "x", action: { type: "type", target: "Search", text: "hi" } }, true))
      .toEqual({ path: "/ui/type", body: { target: "Search", text: "hi", confirm: true } });
    expect(RemoteExecutor.androidTaskText(
      { surface: "android-accessibility", grounding: "tree", verify: "x", action: { type: "scroll", direction: "down" } }))
      .toBe("scroll down");
    const cfg = remoteConfigFromEnv({ SANREMES_WINDOWS_AGENT_TOKEN: "secret" } as NodeJS.ProcessEnv);
    expect(cfg.windowsBaseUrl).toBe("http://127.0.0.1:8765");
    expect(cfg.backendBaseUrl).toBe("http://127.0.0.1:8766");
  });
});

describe("overlay render filters", () => {
  it("turns box/cursor/label/arrow into drawbox/drawtext filters, redacted", () => {
    const overlay = new Overlay();
    overlay.highlightTarget({ x: 10, y: 40, w: 100, h: 30 }, "Save", 1000);
    overlay.show({ kind: "label", x: 5, y: 5, text: "otp 123456" }, 1000, 60_000);
    overlay.show({ kind: "arrow", x1: 0, y1: 0, x2: 50, y2: 50 }, 1000, 60_000);
    const filters = annotationFilters(overlay.active(1000), findFont() ?? "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf");
    const joined = filters.join(",");
    expect(joined).toContain("drawbox=x=10:y=40:w=100:h=30");
    expect(joined).toContain("drawtext");
    expect(joined).not.toContain("123456");
  });
});

// Real-browser smoke, opt-in: SANREMES_EXECUTOR_SMOKE=1 pnpm vitest run executors
describe.skipIf(process.env.SANREMES_EXECUTOR_SMOKE !== "1")("real browser smoke", () => {
  it("navigates, snapshots, clicks by role and captures a frame", async () => {
    const exec = new BrowserDomExecutor({ confirms: new ConfirmGate(), assertAlive: () => undefined, headless: true });
    try {
      const nav = await exec.act({ type: "navigate", url: "https://example.com" });
      expect(nav.ok).toBe(true);
      expect(nav.snapshot?.labels.join(" ")).toContain("More information");
      expect(nav.frame?.pngBytes).toBeGreaterThan(1000);
      const click = await exec.act({ type: "click", role: "link", name: "More information" });
      expect(click.ok).toBe(true);
      expect(click.verified).toBe(true);
    } finally { await exec.close(); }
  }, 60_000);
});
