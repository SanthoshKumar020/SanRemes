import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BrowserDomExecutor, externalOpenCommand, findSystemBrowser, playwrightCoreDirs,
  systemBrowserCandidates, type PwChromium,
} from "./browser-executor.ts";
import { CompositeFreefallExecutor } from "./freefall-executor.ts";
import { FreefallSession, type PlannerProvider } from "./freefall.ts";
import {
  appCommand, buildPowerShellScript, escapeSendKeys, LocalDesktopExecutor,
  powerShellPayload, sendKeysFor, type SpawnFn,
} from "./local-desktop-executor.ts";
import { ConfirmGate } from "./skydive.ts";

const root = join(import.meta.dirname, "..", "..");
const alive = () => undefined;

describe("packaged dependencies", () => {
  it("playwright-core is a pinned runtime dependency, staged into the package", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      version: string;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
      scripts: Record<string, string>;
    };
    expect(pkg.version).toBe("1.1.0");
    expect(pkg.dependencies["playwright-core"]).toBe("1.65.2");
    expect(pkg.devDependencies["playwright-core"]).toBeUndefined();
    expect(pkg.scripts["build:playwright"]).toContain("prepare-playwright");
    expect(pkg.scripts["package:prepare"]).toContain("build:playwright");
    const builder = readFileSync(join(root, "electron-builder.yml"), "utf8");
    expect(builder).toContain("from: dist-native/playwright-core");
    expect(builder).toContain("to: playwright-core");
    const workflow = readFileSync(join(root, ".github/workflows/package-win.yml"), "utf8");
    expect(workflow).toContain("playwright-core/index.mjs");
  });
  it("loader looks in packaged Resources before node_modules", () => {
    const dirs = playwrightCoreDirs(
      { SANREMES_RESOURCES_PATH: "/res" } as NodeJS.ProcessEnv, "/res/server");
    expect(dirs[0]).toBe(join("/res", "playwright-core"));
    expect(dirs).toContain(join("/res", "playwright-core"));
  });
});

describe("system browser detection", () => {
  it("finds Chrome under Program Files before Edge on Windows", () => {
    const env = { ProgramFiles: "C:\\Program Files", "ProgramFiles(x86)": "C:\\Program Files (x86)",
      LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local" } as NodeJS.ProcessEnv;
    const candidates = systemBrowserCandidates(env, "win32");
    expect(candidates[0]).toMatchObject({
      executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", channel: "chrome" });
    expect(candidates.some((c) => c.executablePath.endsWith("Microsoft\\Edge\\Application\\msedge.exe")
      && c.channel === "msedge")).toBe(true);
    const edgeOnly = findSystemBrowser(env, "win32", (p) => p.includes("msedge"));
    expect(edgeOnly?.channel).toBe("msedge");
    expect(findSystemBrowser(env, "win32", () => false)).toBeNull();
  });
  it("external open uses start on Windows", () => {
    expect(externalOpenCommand("win32", "https://www.youtube.com"))
      .toEqual({ command: "cmd.exe", args: ["/c", "start", "", "https://www.youtube.com"] });
  });
});

function fakeChromium(launchImpl?: (opts: Record<string, unknown>) => void) {
  const launches: Array<Record<string, unknown>> = [];
  const persistent: Array<{ dir: string; opts: Record<string, unknown> }> = [];
  let url = "about:blank";
  const locator = {
    count: async () => 1,
    first: () => locator,
    click: async () => { url = "https://www.youtube.com/watch?v=abc"; },
    fill: async () => undefined,
    inputValue: async () => "",
    getAttribute: async () => null,
    boundingBox: async () => null,
    ariaSnapshot: async () => "- link \"video\"",
  };
  const page = {
    goto: async (next: string) => { url = next; },
    bringToFront: async () => undefined,
    title: async () => "YouTube",
    url: () => url,
    getByRole: () => locator, getByText: () => locator,
    getByLabel: () => locator, getByPlaceholder: () => locator,
    locator: () => locator,
    evaluate: async () => [],
    screenshot: async () => Buffer.from("png"),
    mouse: { wheel: async () => undefined },
    keyboard: { press: async () => undefined },
    waitForTimeout: async () => undefined,
    viewportSize: () => ({ width: 1280, height: 800 }),
  };
  const context = { newPage: async () => page, close: async () => undefined, pages: () => [page] };
  const chromium = {
    launch: async (opts: Record<string, unknown>) => {
      launches.push(opts);
      launchImpl?.(opts);
      return { newContext: async () => context, close: async () => undefined };
    },
    launchPersistentContext: async (dir: string, opts: Record<string, unknown>) => {
      persistent.push({ dir, opts });
      return context;
    },
  } as unknown as PwChromium;
  return { chromium, launches, persistent };
}

describe("browser executor out of the box", () => {
  it("launches headed system Chrome by executablePath; YouTube first video plays", async () => {
    const fake = fakeChromium();
    const exec = new BrowserDomExecutor({
      confirms: new ConfirmGate(), assertAlive: alive, platform: "win32",
      env: {} as NodeJS.ProcessEnv,
      systemBrowser: { executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        channel: "chrome", label: "Google Chrome" },
      loadPlaywright: async () => ({ chromium: fake.chromium }),
    });
    const nav = await exec.act({ type: "navigate", url: "https://www.youtube.com" });
    expect(nav.ok).toBe(true);
    expect(fake.launches[0]).toMatchObject({ headless: false,
      executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" });
    const click = await exec.act({ type: "click",
      selector: "ytd-rich-item-renderer a#thumbnail", first: true });
    expect(click.ok).toBe(true);
    expect(click.snapshot?.url).toContain("youtube.com/watch");
    await exec.close();
  });
  it("persistent profile is opt-in via launchPersistentContext", async () => {
    const fake = fakeChromium();
    const exec = new BrowserDomExecutor({
      confirms: new ConfirmGate(), assertAlive: alive, platform: "win32",
      env: {} as NodeJS.ProcessEnv, systemBrowser: null,
      persistentProfileDir: "C:\\Users\\u\\sanremes-profile",
      loadPlaywright: async () => ({ chromium: fake.chromium }),
    });
    expect((await exec.launch()).ok).toBe(true);
    expect(fake.persistent[0]?.dir).toBe("C:\\Users\\u\\sanremes-profile");
    expect(fake.launches).toHaveLength(0);
    await exec.close();
  });
  it("unavailable launch fails once (cached) and navigate falls back to start", async () => {
    const fake = fakeChromium(() => { throw new Error("no browser"); });
    const spawned: Array<{ command: string; args: string[] }> = [];
    const exec = new BrowserDomExecutor({
      confirms: new ConfirmGate(), assertAlive: alive, platform: "win32",
      env: { HOME: "/nonexistent-home" } as NodeJS.ProcessEnv, systemBrowser: null,
      loadPlaywright: async () => ({ chromium: fake.chromium }),
      spawnExternal: async (command, args) => { spawned.push({ command, args }); },
    });
    const nav = await exec.act({ type: "navigate", url: "https://www.youtube.com" });
    expect(nav.ok).toBe(true);
    expect(nav.detail).toContain("uncontrolled");
    expect(nav.detail).toContain("unavailable");
    expect(spawned).toEqual([{ command: "cmd.exe", args: ["/c", "start", "", "https://www.youtube.com"] }]);
    const launchesAfterNav = fake.launches.length;
    expect(launchesAfterNav).toBeGreaterThan(0);
    const click = await exec.act({ type: "click", text: "first video" });
    expect(click.ok).toBe(false);
    expect(click.detail).toContain("unavailable");
    expect(fake.launches).toHaveLength(launchesAfterNav); // cached, no retry spam
  });
  it("missing playwright-core is an honest unavailable, external open still works", async () => {
    const opened: string[] = [];
    const exec = new BrowserDomExecutor({
      confirms: new ConfirmGate(), assertAlive: alive, platform: "win32",
      loadPlaywright: async () => null,
      openExternal: async (url) => { opened.push(url); },
    });
    const nav = await exec.act({ type: "navigate", url: "https://example.com" });
    expect(nav.ok).toBe(true);
    expect(nav.detail).toContain("shell.openExternal");
    expect(opened).toEqual(["https://example.com"]);
  });
});

function fakeSpawn(reply: { code?: number; ok?: boolean; detail?: string } = {}) {
  const calls: Array<{ command: string; args: string[]; env: NodeJS.ProcessEnv }> = [];
  const spawnFn: SpawnFn = async (command, args, env) => {
    calls.push({ command, args, env });
    return { code: reply.code ?? 0,
      stdout: JSON.stringify({ ok: reply.ok ?? true, detail: reply.detail ?? "done" }),
      stderr: "" };
  };
  return { calls, spawnFn };
}
const pilot = (action: Record<string, unknown>) => ({ surface: "windows-uia", action });

describe("local desktop executor (no pairing)", () => {
  it("click-by-name runs PowerShell UIA with the payload in env, not in script", async () => {
    const fake = fakeSpawn({ detail: "clicked 'Save' via UIA InvokePattern" });
    const exec = new LocalDesktopExecutor({ confirms: new ConfirmGate(), assertAlive: alive,
      platform: "win32", env: { SystemRoot: "C:\\Windows" } as NodeJS.ProcessEnv, spawnFn: fake.spawnFn });
    const r = await exec.dispatch(pilot({ type: "click", target: "Save $(evil)" }));
    expect(r).toMatchObject({ ok: true, surface: "local-desktop" });
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]!.command).toBe("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    const script = Buffer.from(fake.calls[0]!.args.at(-1)!, "base64").toString("utf16le");
    expect(script).toContain("UIAutomationClient");
    expect(script).toContain("InvokePattern");
    expect(script).toContain("mouse_event");
    expect(script).not.toContain("$(evil)");
    const payload = JSON.parse(Buffer.from(fake.calls[0]!.env.SANREMES_FF_PAYLOAD!, "base64").toString("utf8"));
    expect(payload).toEqual({ target: "Save $(evil)" });
  });
  it("open-app, type, scroll, key and back map to PowerShell actions", async () => {
    const fake = fakeSpawn();
    const exec = new LocalDesktopExecutor({ confirms: new ConfirmGate(), assertAlive: alive,
      platform: "win32", spawnFn: fake.spawnFn });
    expect((await exec.dispatch(pilot({ type: "open-app", app: "Chrome" }))).ok).toBe(true);
    expect(powerShellPayload({ type: "open-app", app: "Chrome" }))
      .toEqual({ app: "Chrome", command: "chrome.exe" });
    expect((await exec.dispatch(pilot({ type: "type", target: "Search", text: "a+b" }))).ok).toBe(true);
    expect(powerShellPayload({ type: "type", target: "Search", text: "a+b" }).sendKeys).toBe("a{+}b");
    expect((await exec.dispatch(pilot({ type: "scroll", direction: "down" }))).ok).toBe(true);
    expect(buildPowerShellScript({ type: "scroll", direction: "down" })).toContain("0x0800");
    expect((await exec.dispatch(pilot({ type: "key", keys: "ctrl+t" }))).ok).toBe(true);
    expect(sendKeysFor("ctrl+t")).toBe("^t");
    expect(sendKeysFor("Alt+ArrowLeft")).toBe("%{LEFT}");
    expect(sendKeysFor("ctrl+evil")).toBeNull();
    expect((await exec.dispatch(pilot({ type: "back" }))).ok).toBe(true);
    expect(fake.calls).toHaveLength(5);
    expect(escapeSendKeys("100% (ok)")).toBe("100{%} {(}ok{)}");
    expect(appCommand("Chrome; rm -rf")).toBeNull();
    expect(appCommand("notepad")).toBe("notepad.exe");
  });
  it("safety gates unchanged: payment refused, checkout pauses, nothing spawns", async () => {
    const fake = fakeSpawn();
    const confirms = new ConfirmGate();
    const exec = new LocalDesktopExecutor({ confirms, assertAlive: alive,
      platform: "win32", spawnFn: fake.spawnFn });
    expect((await exec.dispatch(pilot({ type: "click", target: "Pay now" }))).state).toBe("human-only");
    const paused = await exec.dispatch(pilot({ type: "click", target: "Checkout" }));
    expect(paused.state).toBe("needs-confirm");
    expect(paused.checkpoint?.id).toBeTruthy();
    expect(fake.calls).toHaveLength(0);
    confirms.decide(paused.checkpoint!.id, true, Date.now());
    expect((await exec.dispatch(pilot({ type: "click", target: "Checkout" }),
      paused.checkpoint!.id)).ok).toBe(true);
    expect(fake.calls).toHaveLength(1);
  });
  it("off Windows it is unavailable once and spawns nothing", async () => {
    const fake = fakeSpawn();
    const exec = new LocalDesktopExecutor({ confirms: new ConfirmGate(), assertAlive: alive,
      platform: "linux", spawnFn: fake.spawnFn });
    const r = await exec.dispatch(pilot({ type: "open-app", app: "Chrome" }));
    expect(r.ok).toBe(false);
    expect(r.detail).toContain("unavailable");
    expect(fake.calls).toHaveLength(0);
  });
});

describe("composite: local first, paired MACHI only as fallback", () => {
  it("open-app uses local; remote only when local is unavailable, once each", async () => {
    const localCalls: unknown[] = []; const remoteCalls: unknown[] = [];
    const browser = { running: false, act: async () => ({ ok: true, status: "done" as const,
      action: "navigate", detail: "done", verified: true, verifyDetail: "ok" }) };
    const localOk = { dispatch: async (input: unknown) => { localCalls.push(input);
      return { ok: true, state: "ok" as const, surface: "local-desktop", detail: "opened" }; } };
    const remote = { dispatch: async (input: unknown) => { remoteCalls.push(input);
      return { ok: true, state: "ok" as const, surface: "windows-uia", detail: "remote opened" }; } };
    const exec = new CompositeFreefallExecutor({ browser: () => browser,
      windows: () => localOk, remote: () => remote });
    expect((await exec.execute({ type: "open-app", app: "Notepad" }, "drive")).ok).toBe(true);
    expect(localCalls).toHaveLength(1);
    expect(remoteCalls).toHaveLength(0);

    const localDown = { dispatch: async () => ({ ok: false, state: "error" as const,
      surface: "local-desktop", detail: "local desktop executor unavailable on linux" }) };
    const exec2 = new CompositeFreefallExecutor({ browser: () => browser,
      windows: () => localDown, remote: () => remote });
    const r = await exec2.execute({ type: "open-app", app: "Notepad" }, "drive");
    expect(r.ok).toBe(true);
    expect(r.detail).toContain("paired MACHI");
    expect(remoteCalls).toHaveLength(1);
  });
  it("key chords go to the local desktop when the browser is not running", async () => {
    const localCalls: unknown[] = [];
    const exec = new CompositeFreefallExecutor({
      browser: () => ({ running: false, act: async () => { throw new Error("browser must not run"); } }),
      windows: () => ({ dispatch: async (input: unknown) => { localCalls.push(input);
        return { ok: true, state: "ok" as const, surface: "local-desktop", detail: "pressed" }; } }),
    });
    expect((await exec.execute({ type: "key", keys: "ctrl+t" }, "drive")).ok).toBe(true);
    expect(localCalls).toEqual([{ surface: "windows-uia", action: { type: "key", keys: "ctrl+t" } }]);
  });
});

describe("no retry spam", () => {
  it("unavailable executor replans at most once", async () => {
    let plans = 0;
    const planner: PlannerProvider = {
      name: "counting",
      async *plan() { plans++; yield "navigate https://www.youtube.com\n"; },
    };
    const session = new FreefallSession("drive", {
      name: "dead", backgroundCapable: true,
      execute: async () => ({ ok: false, detail: "browser executor unavailable: playwright-core unavailable" }),
    }, new ConfirmGate(), planner);
    await session.runGoal("youtube play", 1000);
    expect(plans).toBe(2);
    const status = session.status(1100) as { lastRun: { attempts: number } };
    expect(status.lastRun.attempts).toBe(2);
  });
});
