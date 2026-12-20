import { describe, expect, it } from "vitest";
import {
  FrameDiffer, FreefallMcp, FreefallSession, heuristicDecider, modeActs,
  parseCommandLine, parseCommandStream, type FreefallCommand, type FreefallExecutor,
} from "./freefall.ts";
import { frameFingerprint, type ScreenFrame } from "./skydive.ts";

function fakeExecutor(backgroundCapable = true) {
  const calls: FreefallCommand[] = [];
  const exec: FreefallExecutor = {
    name: "fake", backgroundCapable,
    async execute(cmd) { calls.push(cmd); return { ok: true, detail: "done" }; },
  };
  return { exec, calls };
}
const frame = (labels: string[], atMs = 0): ScreenFrame => ({
  seq: 1, atMs, source: "synthetic-test", width: 1920, height: 1080,
  app: "Chrome", title: "Inbox", labels,
  fingerprint: frameFingerprint("Chrome", "Inbox", labels),
});

describe("modes", () => {
  it("dry-run and guide never execute; drive does", async () => {
    for (const mode of ["dry-run", "guide"] as const) {
      const { exec, calls } = fakeExecutor();
      const s = new FreefallSession(mode, exec);
      const r = await s.act({ type: "click", target: "Inbox" }, 1000);
      expect(r.executed).toBe(false);
      expect(calls).toHaveLength(0);
      expect(modeActs(mode)).toBe(false);
    }
    const { exec, calls } = fakeExecutor();
    const s = new FreefallSession("drive", exec);
    expect((await s.act({ type: "click", target: "Inbox" }, 1000)).executed).toBe(true);
    expect(calls).toHaveLength(1);
  });
  it("background refuses a pointer-only executor", async () => {
    const { exec, calls } = fakeExecutor(false);
    const s = new FreefallSession("background", exec);
    const r = await s.act({ type: "click", target: "Inbox" }, 1000);
    expect(r.executed).toBe(false);
    expect(r.reason).toMatch(/background/);
    expect(calls).toHaveLength(0);
  });
});

describe("safety gate in every acting mode", () => {
  it("send pauses for payload-bound approval, then executes once", async () => {
    const { exec, calls } = fakeExecutor();
    const s = new FreefallSession("drive", exec);
    const cmd: FreefallCommand = { type: "click", target: "Send" };
    const paused = await s.act(cmd, 1000);
    expect(paused.executed).toBe(false);
    expect(paused.confirmId).toBeTruthy();
    expect(calls).toHaveLength(0);
    s.confirms.decide(paused.confirmId!, true, 1100);
    expect((await s.act(cmd, 1200, { confirmId: paused.confirmId })).executed).toBe(true);
    // Approval is single-use: replaying it pauses again.
    expect((await s.act(cmd, 1300, { confirmId: paused.confirmId })).executed).toBe(false);
    expect(calls).toHaveLength(1);
  });
  it("payment is human-only even in drive mode with approval", async () => {
    const { exec, calls } = fakeExecutor();
    const s = new FreefallSession("drive", exec);
    const r = await s.act({ type: "click", target: "Pay now" }, 1000);
    expect(r.executed).toBe(false);
    expect(r.gate?.decision).toBe("human-only");
    expect(calls).toHaveLength(0);
  });
});

describe("push-to-talk", () => {
  it("partials prepare, release plans and acts per mode; stop word stops", async () => {
    const { exec } = fakeExecutor();
    const s = new FreefallSession("drive", exec);
    s.pressTalk(0);
    const p = s.partialTranscript("scroll", 100);
    expect(p.prepare).toContain("scroll");
    const results = await s.releaseTalk("scroll down", 500);
    expect(results.some((r) => r.executed)).toBe(true);
    s.pressTalk(1000);
    expect(s.partialTranscript("machi niruthu", 1100).stop).toBe(true);
    expect(s.state).toBe("stopped");
  });
  it("dry-run talk-through executes nothing", async () => {
    const { exec, calls } = fakeExecutor();
    const s = new FreefallSession("dry-run", exec);
    s.pressTalk(0);
    const results = await s.releaseTalk("open Chrome", 500);
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => !r.executed)).toBe(true);
    expect(calls).toHaveLength(0);
  });
});

describe("changed-frame diffing", () => {
  it("unchanged frame forwards nothing; changed tile is isolated", () => {
    const d = new FrameDiffer(4, 4);
    const a = d.diff(frame(["0,0:Inbox", "3,3:Send"], 0));
    expect(a.changed).toBe(true);
    const b = d.diff(frame(["0,0:Inbox", "3,3:Send"], 100));
    expect(b.changed).toBe(false);
    expect(b.changedTiles).toHaveLength(0);
    const c = d.diff(frame(["0,0:Inbox", "3,3:Delete"], 200));
    expect(c.changed).toBe(true);
    expect(c.changedTiles).toEqual([expect.objectContaining({ col: 3, row: 3 })]);
    expect(c.changeRatio).toBeLessThan(0.2);
  });
});

describe("planner command grammar + decider", () => {
  it("parses streamed lines, drops garbage", () => {
    expect(parseCommandLine('click "Send"')).toEqual({ type: "click", target: "Send" });
    expect(parseCommandLine("press ctrl+t")).toEqual({ type: "key", keys: "ctrl+t" });
    expect(parseCommandLine("scroll up")).toEqual({ type: "scroll", direction: "up" });
    expect(parseCommandLine("rm -rf /")).toBeNull();
    expect(parseCommandStream('open "Chrome"\nnonsense here\nscroll down')).toHaveLength(2);
  });
  it("heuristic decider answers bounded questions offline", async () => {
    expect((await heuristicDecider.decide("risky", "delete the file")).answer).toBe(true);
    expect((await heuristicDecider.decide("risky", "scroll down")).answer).toBe(false);
    expect((await heuristicDecider.decide("for-me", "hey google play music")).answer).toBe(false);
    expect((await heuristicDecider.decide("done", "message sent")).answer).toBe(true);
  });
});

describe("companion overlay + MCP", () => {
  it("shows planned action and target before acting", async () => {
    const { exec } = fakeExecutor();
    const s = new FreefallSession("guide", exec);
    await s.act({ type: "click", target: "Send" }, 1000, { bounds: { x: 10, y: 20, w: 80, h: 32 } });
    const st = s.status(1100) as { companion: { plannedAction: string; target: unknown } };
    expect(st.companion.plannedAction).toContain("Send");
    expect(st.companion.target).toEqual({ x: 10, y: 20, w: 80, h: 32 });
    expect(s.companion.toSvg(800, 600, 1100)).toContain("<rect");
  });
  it("MCP tools pass through the same mode + gate", async () => {
    const { exec, calls } = fakeExecutor();
    const mcp = new FreefallMcp(new FreefallSession("dry-run", exec));
    const list = await mcp.handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(JSON.stringify(list)).toContain("freefall_act");
    const dry = await mcp.callTool("freefall_act", { command: 'click "Inbox"' }) as { executed: boolean };
    expect(dry.executed).toBe(false);
    await mcp.callTool("freefall_mode", { mode: "drive" });
    const paused = await mcp.callTool("freefall_act", { command: 'click "Delete"' }) as { executed: boolean; confirmId?: string };
    expect(paused.executed).toBe(false);
    expect(paused.confirmId).toBeTruthy();
    expect(calls).toHaveLength(0);
  });
});
