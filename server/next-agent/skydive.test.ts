import { describe, expect, it } from "vitest";
import {
  bestGrounding, ConfirmGate, createMirrorSession, flowForIntent, FLOWS,
  intakeCommand, Overlay, ScreenStream, SkydiveManager, SkydiveSession,
  validatePilotAction,
} from "./skydive.ts";

describe("screen stream abstraction", () => {
  it("throttles to maxFps, fingerprints, settles, detects change", () => {
    const s = new ScreenStream("desktop-capture", { maxFps: 10 });
    const a = s.push({ atMs: 0, width: 1920, height: 1080, app: "Resolve", title: "Edit", labels: ["Timeline", "Export"] });
    expect(a).not.toBeNull();
    expect(s.push({ atMs: 50, width: 1920, height: 1080, app: "Resolve", labels: [] })).toBeNull(); // throttled
    const b = s.push({ atMs: 200, width: 1920, height: 1080, app: "Resolve", title: "Edit", labels: ["Timeline", "Export"] });
    expect(b!.fingerprint).toBe(a!.fingerprint);
    expect(s.isSettled(500)).toBe(true);
    expect(s.changedSince(a!.fingerprint)).toBe(false);
    s.push({ atMs: 600, width: 1920, height: 1080, app: "WhatsApp", labels: ["Send"] });
    expect(s.changedSince(a!.fingerprint)).toBe(true);
    s.addRedactionZone({ x: 0, y: 0, w: 100, h: 40, reason: "password field" });
    expect(s.stats().redactionZones).toBe(1);
  });
  it("redacts secrets from frame labels/titles", () => {
    const s = new ScreenStream("phone-mirror");
    const f = s.push({ atMs: 0, width: 1080, height: 2400, title: "otp 123456", labels: ["password=hunter2"] });
    expect(JSON.stringify(f)).not.toMatch(/123456|hunter2/);
  });
});

describe("overlay annotation", () => {
  it("highlights target, expires, renders escaped SVG", () => {
    const o = new Overlay();
    o.highlightTarget({ x: 10, y: 20, w: 100, h: 40 }, "Send <button>", 1000);
    o.show({ kind: "circle", x: 50, y: 50, r: 30, label: "here" }, 1000, 500);
    expect(o.active(1200).length).toBe(3);
    expect(o.active(2000).length).toBe(2); // circle expired
    const svg = o.toSvg(800, 600, 1200);
    expect(svg).toContain("<rect");
    expect(svg).toContain("Send &lt;button&gt;");
    o.clear();
    expect(o.active(1200).length).toBe(0);
  });
});

describe("partial-transcript early start", () => {
  it("prepares reversible steps on partial, holds send back", () => {
    const p = intakeCommand("whatsapp la SanRemes ku hi send", { final: false, source: "voice" });
    expect(p.intent).toBe("whatsapp");
    expect(p.prepare).toContain("search-contact");
    expect(p.heldBack).toContain("send-message");
    expect(p.gate?.decision).toBe("ask");
    const f = intakeCommand("whatsapp la SanRemes ku hi send pannu", { final: true, source: "voice" });
    expect(f.heldBack).toEqual([]);
    expect(f.gate?.decision).toBe("ask"); // still pauses before send
  });
  it("payment is human-only even on final; stop detected in Tanglish", () => {
    expect(intakeCommand("zepto order pay pannu", { final: true, source: "text" }).gate?.decision).toBe("human-only");
    expect(intakeCommand("machi vendam niruthu", { final: false, source: "voice" }).stop).toBe(true);
    expect(intakeCommand("edit this video in davinci", { final: false, source: "voice" }).prepare).toContain("open-editor");
    expect(intakeCommand("play anirudh song", { final: true, source: "voice" }).intent).toBe("play-music");
  });
});

describe("session interrupt / steer / takeover", () => {
  it("barge-in stop, steer replaces goal, takeover yields until resume", () => {
    const s = new SkydiveSession();
    s.start("edit video", 0); s.beginActing(10);
    s.takeover(20);
    expect(s.state).toBe("takeover");
    expect(s.stepVerdict(30).verdict).toBe("not-acting");
    expect(s.resume(40)).toBe(true);
    s.beginActing(50);
    s.steer("play music", 60);
    expect(s.goal).toBe("play music");
    expect(s.state).toBe("planning");
    s.beginActing(70);
    expect(s.interrupt("voice stop", 80)).toBe(true);
    expect(s.state).toBe("interrupted");
  });
  it("loop detection and step budget", () => {
    const s = new SkydiveSession("synthetic-test", { maxSteps: 3 });
    s.start("x", 0); s.beginActing(0);
    for (let i = 0; i < 3; i++) {
      s.stream.push({ atMs: i * 1000, width: 100, height: 100, app: "A", labels: ["same"] });
      s.stepVerdict(i * 1000 + 500);
    }
    expect(s.stepVerdict(4000).verdict).toBe("budget-exhausted");
    expect(s.state).toBe("failed");
  });
  it("manager: voice stop interrupts, final command steers", () => {
    const m = new SkydiveManager();
    m.startSession("edit video", "desktop-capture", 0);
    m.session!.beginActing(10);
    const steered = m.command("play music", { final: true, source: "voice", nowMs: 20 });
    expect(steered.flow?.id).toBe("play-music");
    m.session!.beginActing(30);
    m.command("machi stop", { final: false, source: "voice", nowMs: 40 });
    expect(m.session!.state).toBe("interrupted");
  });
});

describe("pause before send/delete", () => {
  it("one-time, payload-bound, expiring approval; payment rejected outright", () => {
    const g = new ConfirmGate();
    const cp = g.request("send-message", "Send 'hi' to SanRemes", "hi|SanRemes", 0);
    expect(cp.status).toBe("pending");
    expect(g.consume(cp.id, "hi|SanRemes", 10)).toBe(false); // not approved yet
    g.decide(cp.id, true, 20);
    expect(g.consume(cp.id, "bye|SanRemes", 30)).toBe(false); // payload mismatch
    expect(g.consume(cp.id, "hi|SanRemes", 30)).toBe(true);
    expect(g.consume(cp.id, "hi|SanRemes", 40)).toBe(false); // one-time only
    const pay = g.request("payment", "Pay 500", "500", 0);
    expect(pay.status).toBe("rejected");
    expect(pay.gate.decision).toBe("human-only");
    const old = g.request("delete", "Delete file", "f", 0, 1000);
    expect(g.decide(old.id, true, 2000)?.status).toBe("expired");
  });
});

describe("pilot adapters + mirroring + flows", () => {
  it("validates across surfaces, gates dangerous targets, prefers tree grounding", () => {
    const click = validatePilotAction({ surface: "windows-uia", grounding: "tree", action: { type: "click", target: "Export" } });
    expect(click.ok).toBe(true);
    const send = validatePilotAction({ surface: "phone-mirror", action: { type: "click", target: "Send" } });
    expect(send.gate?.decision).toBe("ask");
    expect(validatePilotAction({ surface: "browser-dom", action: { type: "navigate", url: "http://x" } }).ok).toBe(false);
    expect(validatePilotAction({ surface: "browser-dom", action: { type: "navigate", url: "https://example.com" } }).ok).toBe(true);
    expect(validatePilotAction({ surface: "android-accessibility", action: { type: "scroll", direction: "down" } }).ok).toBe(true);
    const coord = validatePilotAction({ surface: "windows-uia", grounding: "coordinates", action: { type: "click", target: "OK" } }).action!;
    expect(bestGrounding([coord, click.action!])!.grounding).toBe("tree");
  });
  it("mirror session needs user pairing; flows gate send/payment/delete", () => {
    const m = createMirrorSession("Oppo K13", "android");
    expect(m.state).toBe("pairing-pending");
    expect(m.note).toContain("never pairs silently");
    expect(flowForIntent("whatsapp")!.steps.some((s) => s.gateKind === "send-message")).toBe(true);
    expect(flowForIntent("grocery-order")!.steps.some((s) => s.gateKind === "payment")).toBe(true);
    expect(flowForIntent("edit-video")!.id).toBe("edit-video-davinci");
    expect(Object.keys(FLOWS)).toEqual(expect.arrayContaining(
      ["edit-video-davinci", "whatsapp-mirror", "zepto-mirror", "play-music", "build-snake-game", "draw-paint"]));
    for (const flow of Object.values(FLOWS)) for (const step of flow.steps) expect(step.verify.length).toBeGreaterThan(3);
  });
});
