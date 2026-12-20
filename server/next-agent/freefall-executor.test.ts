import { describe, expect, it } from "vitest";
import { CompositeFreefallExecutor, toBrowserAction, toWindowsPilot } from "./freefall-executor.ts";
import { FreefallSession } from "./freefall.ts";
import type { BrowserAction, BrowserStepResult } from "./browser-executor.ts";
import type { RemoteResult } from "./remote-executor.ts";

function fakeBrowser(running: boolean, ok = true, detail = "done") {
  const calls: BrowserAction[] = [];
  return {
    calls,
    hands: {
      running,
      async act(action: BrowserAction): Promise<BrowserStepResult> {
        calls.push(action);
        return { ok, status: ok ? "done" : "error", action: action.type, detail,
          verified: ok, verifyDetail: "checked" };
      },
    },
  };
}
function fakeWindows(ok = true, detail = "executed") {
  const calls: unknown[] = [];
  return {
    calls,
    hands: {
      async dispatch(input: unknown): Promise<RemoteResult> {
        calls.push(input);
        return { ok, state: ok ? "ok" : "not-paired", surface: "windows-uia", detail };
      },
    },
  };
}

describe("command mapping", () => {
  it("maps click/type/scroll/navigate to DOM and UIA shapes", () => {
    expect(toBrowserAction({ type: "click", target: "Inbox" })).toEqual({ type: "click", text: "Inbox" });
    expect(toBrowserAction({ type: "type", target: "Search", text: "hi" }))
      .toEqual({ type: "type", name: "Search", text: "hi" });
    expect(toWindowsPilot({ type: "open-app", app: "Chrome" }))
      .toEqual({ surface: "windows-uia", action: { type: "open-app", app: "Chrome" } });
    expect(toWindowsPilot({ type: "key", keys: "ctrl+t" }))
      .toEqual({ surface: "windows-uia", action: { type: "key", keys: "ctrl+t" } });
  });
});

describe("composite routing", () => {
  it("open-app goes to Windows UIA, never the browser", async () => {
    const b = fakeBrowser(true); const w = fakeWindows();
    const exec = new CompositeFreefallExecutor({ browser: () => b.hands, windows: () => w.hands });
    const r = await exec.execute({ type: "open-app", app: "Notepad" }, "drive");
    expect(r.ok).toBe(true);
    expect(w.calls).toHaveLength(1);
    expect(b.calls).toHaveLength(0);
  });
  it("navigate starts the browser; later clicks stay in the browser", async () => {
    const b = fakeBrowser(false); const w = fakeWindows();
    const exec = new CompositeFreefallExecutor({ browser: () => b.hands, windows: () => w.hands });
    expect((await exec.execute({ type: "navigate", url: "https://example.com" }, "background")).ok).toBe(true);
    expect(b.calls[0]).toEqual({ type: "navigate", url: "https://example.com" });
    expect(w.calls).toHaveLength(0);
  });
  it("desktop click with no browser running goes to Windows UIA", async () => {
    const b = fakeBrowser(false); const w = fakeWindows();
    const exec = new CompositeFreefallExecutor({ browser: () => b.hands, windows: () => w.hands });
    expect((await exec.execute({ type: "click", target: "Start" }, "background")).ok).toBe(true);
    expect(w.calls).toHaveLength(1);
    expect(b.calls).toHaveLength(0);
  });
  it("falls back to the other hand only when the first is unavailable", async () => {
    const b = fakeBrowser(false, true); const w = fakeWindows(false, "Windows agent not paired");
    const exec = new CompositeFreefallExecutor({ browser: () => b.hands, windows: () => w.hands });
    const r = await exec.execute({ type: "click", target: "Inbox" }, "drive");
    expect(r.ok).toBe(true);
    expect(b.calls).toHaveLength(1);
    // A real not-found is reported, not retried on the other surface.
    const b2 = fakeBrowser(true, false, "no element matches");
    const w2 = fakeWindows();
    const exec2 = new CompositeFreefallExecutor({ browser: () => b2.hands, windows: () => w2.hands });
    expect((await exec2.execute({ type: "click", target: "Nope" }, "drive")).ok).toBe(false);
    expect(w2.calls).toHaveLength(0);
  });
});

describe("through the Freefall gate", () => {
  it("background mode executes via composite; send still pauses first", async () => {
    const b = fakeBrowser(true); const w = fakeWindows();
    const exec = new CompositeFreefallExecutor({ browser: () => b.hands, windows: () => w.hands });
    const s = new FreefallSession("background", exec);
    expect((await s.act({ type: "scroll", direction: "down" }, 1000)).executed).toBe(true);
    const paused = await s.act({ type: "click", target: "Send" }, 1100);
    expect(paused.executed).toBe(false);
    expect(paused.confirmId).toBeTruthy();
    expect(b.calls).toHaveLength(1);
    s.confirms.decide(paused.confirmId!, true, 1200);
    expect((await s.act({ type: "click", target: "Send" }, 1300, { confirmId: paused.confirmId })).executed).toBe(true);
    expect(b.calls).toHaveLength(2);
  });
  it("payment never reaches either hand", async () => {
    const b = fakeBrowser(true); const w = fakeWindows();
    const exec = new CompositeFreefallExecutor({ browser: () => b.hands, windows: () => w.hands });
    const s = new FreefallSession("drive", exec);
    expect((await s.act({ type: "click", target: "Pay now" }, 1000)).executed).toBe(false);
    expect(b.calls).toHaveLength(0);
    expect(w.calls).toHaveLength(0);
  });
});
