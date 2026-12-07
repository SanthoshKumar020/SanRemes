// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { VoiceStudioSetting } from "./VoiceStudioSetting";

const apiMock = vi.hoisted(() => vi.fn());
const dispatchMock = vi.hoisted(() => vi.fn());
const fixture = vi.hoisted(() => ({ config: null as unknown }));
vi.mock("@/state/store", () => ({
  api: apiMock,
  useStore: () => ({ state: { config: fixture.config }, dispatch: dispatchMock }),
}));

let host: HTMLDivElement;
let root: Root;

const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };
const show = async () => { await act(async () => { root.render(createElement(VoiceStudioSetting)); }); await settle(); };

beforeEach(() => {
  setLocale("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.config = { tts: {} };
  apiMock.mockImplementation(async (path: string) => {
    if (path === "/api/tts/voicestudio/status") return { reachable: true, models: ["whisperx", "faster-whisper"] };
    throw new Error(`unexpected api call: ${path}`);
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("VoiceStudioSetting", () => {
  it("is off by default and asks nothing of the server until it is turned on", async () => {
    await show();
    expect(host.textContent).toContain("Hear me with VoiceStudio");
    expect(apiMock).not.toHaveBeenCalled();
    const toggle = host.querySelector<HTMLButtonElement>('button[aria-label="Hear me with VoiceStudio"]')!;
    expect(toggle.getAttribute("aria-checked")).toBe("false");
  });

  it("when turned on, says VoiceStudio is running when it answers", async () => {
    fixture.config = { tts: { hearWith: "voicestudio" } };
    await show();
    expect(host.textContent).toContain("VoiceStudio is running (2 engines installed).");
    const toggle = host.querySelector<HTMLButtonElement>('button[aria-label="Hear me with VoiceStudio"]')!;
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  it("switches hearing to VoiceStudio when turned on", async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === "/api/tts/voicestudio/status") return { reachable: true, models: [] };
      if (path === "/api/config") {
        fixture.config = { tts: { hearWith: "voicestudio" } };
        return fixture.config;
      }
      throw new Error(`unexpected api call: ${path}`);
    });
    await show();
    const toggle = host.querySelector<HTMLButtonElement>('button[aria-label="Hear me with VoiceStudio"]')!;
    await act(async () => { toggle.click(); });
    await settle();
    expect(apiMock).toHaveBeenCalledWith("/api/config", { method: "PUT", body: JSON.stringify({ tts: { hearWith: "voicestudio" } }) });
    expect(dispatchMock).toHaveBeenCalledWith({ type: "configStatus", config: { tts: { hearWith: "voicestudio" } } });
  });

  it("says plainly when VoiceStudio is not answering", async () => {
    fixture.config = { tts: { hearWith: "voicestudio" } };
    apiMock.mockImplementation(async (path: string) => {
      if (path === "/api/tts/voicestudio/status") return { reachable: false, models: [], error: "VoiceStudio is not answering there. Start VoiceStudio and try again." };
      throw new Error(`unexpected api call: ${path}`);
    });
    await show();
    expect(host.textContent).toContain("VoiceStudio is not answering there. Start VoiceStudio and try again.");
  });

  it("refuses a non-loopback address without calling the server", async () => {
    fixture.config = { tts: { hearWith: "voicestudio" } };
    await show();
    const input = host.querySelector<HTMLInputElement>('input[aria-label="VoiceStudio address"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "http://192.168.1.50:3900");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const save = [...host.querySelectorAll("button")].find((button) => button.textContent === "Save")!;
    await act(async () => { save.click(); });
    await settle();
    expect(apiMock).not.toHaveBeenCalledWith("/api/config", expect.anything());
    expect(host.textContent).toContain("must be a loopback address");
  });
});
