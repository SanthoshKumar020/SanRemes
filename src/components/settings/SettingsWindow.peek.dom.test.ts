// @vitest-environment happy-dom
// Default, the real Settings window in a browser tab: search and links reach Power settings without leaving Simple.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { AppSettingsSection } from "@/state/store";

const fx = vi.hoisted(() => ({
  section: "overview" as AppSettingsSection,
  listeners: new Set<() => void>(),
  dispatch: vi.fn(),
  setPowerMode: vi.fn(),
  features: {} as Record<string, boolean>,
}));
const { marker } = vi.hoisted(() => ({ marker: (name: string) => () => `MARKER:${name};` }));

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  const { useSyncExternalStore } = await import("react");
  const subscribe = (listener: () => void) => { fx.listeners.add(listener); return () => { fx.listeners.delete(listener); }; };
  return {
    ...actual,
    api: () => new Promise(() => {}),
    useStore: () => {
      const section = useSyncExternalStore(subscribe, () => fx.section);
      return { state: { ...actual.initialState, appSettingsSection: section, config: { composio: { configured: false }, features: fx.features }, instances: [], bots: [] }, dispatch: fx.dispatch };
    },
  };
});
vi.mock("@/lib/interface-mode", () => ({ usePowerMode: () => false, setPowerMode: fx.setPowerMode }));
vi.mock("@/lib/analytics", () => ({ analyticsEnabled: () => false, setAnalyticsEnabled: vi.fn(), track: vi.fn() }));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => true }));
vi.mock("../DesktopCapabilities", () => ({ useDesktopCapabilities: () => ({ capabilities: {} }) }));
vi.mock("../EnginesSettings", () => ({ EnginesSettings: marker("engines") }));
vi.mock("../keys/KeysPage", () => ({ KeysPage: marker("keys") }));
vi.mock("../AutomaticRecoverySettings", () => ({ AutomaticRecoverySettings: marker("backup-model") }));
vi.mock("../DecisionModelSettings", () => ({ DecisionModelSettings: marker("routing") }));
vi.mock("../ImageGenerationSettings", () => ({ ImageGenerationSettings: marker("images") }));
vi.mock("../ConnectorHubSettings", () => ({ ConnectorHubSettings: marker("connector-hub") }));
vi.mock("../CustomDomainSettings", () => ({ CustomDomainSettings: () => null }));
vi.mock("../WindowPlaceTitle", () => ({ useWindowPlace: () => null, windowPlaceName: () => "This computer" }));

const { SettingsModal } = await import("../SettingsModal");

let host: HTMLDivElement;
let root: Root;

const field = () => document.querySelector<HTMLInputElement>("[data-settings-search]")!;
const hit = (id: string) => document.querySelector<HTMLButtonElement>(`[data-settings-hit="${id}"]`)!;
const body = () => document.querySelector<HTMLElement>("[data-settings-page-body]")!;
const header = () => document.querySelector<HTMLElement>("[data-settings-header]")!;

function search(value: string) {
  flushSync(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), value);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  setLocale("en");
  fx.section = "overview";
  fx.features = {};
  fx.dispatch.mockReset();
  fx.setPowerMode.mockReset();
  fx.dispatch.mockImplementation((action: { type: string; section?: AppSettingsSection }) => {
    if (action.type === "toggleAppSettings" && action.section) fx.section = action.section;
    for (const listener of Array.from(fx.listeners)) listener();
  });
  vi.stubGlobal("ogb", undefined);
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("an Advanced setting found from Simple", () => {
  it("opens on its page, marked, and Default stays on; clearing the search puts it away", async () => {
    flushSync(() => root.render(createElement(SettingsModal)));
    search("routing");
    expect(hit("routing").textContent).toContain("Power mode");
    flushSync(() => hit("routing").click());
    expect(fx.section).toBe("ai-models");
    await vi.waitFor(() => expect(body().textContent).toContain("MARKER:routing;"));
    const peek = document.querySelector<HTMLElement>('[data-settings-peek="routing"]')!;
    expect(peek.textContent).toContain("Power mode only");
    expect(body().textContent).not.toContain("MARKER:backup-model;");
    expect(body().textContent).not.toContain("MARKER:images;");
    expect(fx.setPowerMode).not.toHaveBeenCalled();

    search("");
    expect(body().textContent).not.toContain("MARKER:routing;");
    expect(fx.section).toBe("ai-models");
    expect(fx.setPowerMode).not.toHaveBeenCalled();
  });

  it("opens Connector Hub from search in Default, marked, and only that section shows", async () => {
    flushSync(() => root.render(createElement(SettingsModal)));
    search("connector hub");
    expect(hit("connector-hub").textContent).toContain("Power mode");
    flushSync(() => hit("connector-hub").click());
    expect(fx.section).toBe("ai-models");
    await vi.waitFor(() => expect(body().textContent).toContain("MARKER:connector-hub;"));
    const peek = document.querySelector<HTMLElement>('[data-settings-peek="connector-hub"]')!;
    expect(peek.textContent).toContain("Power mode only");
    expect(body().textContent).not.toContain("MARKER:backup-model;");
    expect(body().textContent).not.toContain("MARKER:routing;");
    expect(body().textContent).not.toContain("MARKER:images;");
    expect(fx.setPowerMode).not.toHaveBeenCalled();

    search("");
    expect(body().textContent).not.toContain("MARKER:connector-hub;");
    expect(fx.section).toBe("ai-models");
    expect(fx.setPowerMode).not.toHaveBeenCalled();
  });

  it("opens an Advanced row on General with just its section, marked, and clearing the search goes back to General", async () => {
    flushSync(() => root.render(createElement(SettingsModal)));
    search("analytics");
    flushSync(() => hit("analytics").click());
    expect(fx.section).toBe("general");
    await vi.waitFor(() => expect(document.querySelector('[data-settings-peek="privacy"]')?.textContent).toContain("Power mode only"));
    expect(body().querySelector('[data-settings-block="privacy"]')).not.toBeNull();
    expect(body().querySelector('[data-settings-block="typing-more"]')).toBeNull();
    expect(body().querySelector('[data-settings-block="open-at-login"]')).toBeNull();
    expect(header().textContent).not.toContain("Power mode only");
    expect(fx.setPowerMode).not.toHaveBeenCalled();

    search("");
    expect(fx.section).toBe("general");
    expect(document.querySelector("[data-settings-peek]")).toBeNull();
    expect(document.querySelector('[data-settings-page="general"]')).not.toBeNull();
  });

  it("opens General whole, at its Simple level, with no mark beside its title", async () => {
    flushSync(() => root.render(createElement(SettingsModal)));
    search("general");
    flushSync(() => hit("page:general").click());
    await vi.waitFor(() => expect(body().getAttribute("data-settings-page-body")).toBe("general"));
    expect(header().textContent).not.toContain("Power mode only");
    expect(body().querySelector('[data-settings-block="typing"]')).not.toBeNull();
    expect(body().querySelector('[data-settings-block="notifications"]')).not.toBeNull();
    expect(body().querySelector('[data-settings-block="privacy"]')).toBeNull();
    expect(document.querySelector("[data-settings-peek]")).toBeNull();
    expect(fx.setPowerMode).not.toHaveBeenCalled();
  });

  it("shows only what a link asks for: Decision and extraction, not the rest of AI's Advanced sections", async () => {
    fx.section = "decisionModel";
    flushSync(() => root.render(createElement(SettingsModal)));
    await vi.waitFor(() => expect(body().textContent).toContain("MARKER:routing;"));
    expect(document.querySelector('[data-settings-peek="routing"]')?.textContent).toContain("Power mode only");
    expect(body().textContent).not.toContain("MARKER:backup-model;");
    expect(fx.setPowerMode).not.toHaveBeenCalled();
  });

  it("opens an old link to Activity at the top of Privacy & data in the desktop app, where only a browser has Activity", async () => {
    vi.stubGlobal("ogb", { platform: "darwin" });
    fx.section = "activity";
    flushSync(() => root.render(createElement(SettingsModal)));
    await vi.waitFor(() => expect(body().getAttribute("data-settings-page-body")).toBe("privacy-data"));
    expect(body().querySelector('[data-settings-block="storage"]')).not.toBeNull();
    expect(body().querySelector('[data-settings-block="activity"]')).toBeNull();
    expect(header().textContent).not.toContain("Power mode only");
    expect(fx.setPowerMode).not.toHaveBeenCalled();
  });

  it("finds no Repeat computer tasks without AI where the server can't repeat saved steps, so no mark sits over an empty section", async () => {
    flushSync(() => root.render(createElement(SettingsModal)));
    search("repeat");
    expect(hit("saved-steps")).toBeNull();
    flushSync(() => root.unmount());
    fx.features = { savedStepsHere: true };
    root = createRoot(host);
    flushSync(() => root.render(createElement(SettingsModal)));
    search("repeat");
    flushSync(() => hit("saved-steps").click());
    await vi.waitFor(() => expect(document.querySelector('[data-settings-peek="automation"]')?.textContent).toContain("Power mode only"));
    expect(body().querySelector('[data-settings-block="automation"]')?.textContent).toContain("Repeat computer tasks without AI");
  });
});
