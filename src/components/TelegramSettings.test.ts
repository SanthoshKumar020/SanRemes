// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/state/api", () => ({ api: fixture.api }));
const { TelegramSettings, normalizePair, pairCode, telegramView } = await import("./TelegramSettings");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let container: HTMLElement;

const STATUS = {
  enabled: false, tokenConfigured: false, botUsername: null, linked: false, linkedUsername: null,
  notifyOnNeedsYou: true, notifyOnMilestone: false,
};
const PAIR = {
  pairId: "pair-1", deepLink: "https://t.me/SanRemesBot?start=CODE123",
  expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(), status: "waiting",
};

async function mount() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root!.render(createElement(TelegramSettings)); });
  return container;
}

const button = (label: string) =>
  [...container.querySelectorAll<HTMLButtonElement>("button")].find((el) => el.textContent?.trim() === label);

async function click(label: string) {
  const el = button(label);
  expect(el, `button ${label}`).toBeTruthy();
  await act(async () => { el!.click(); });
}

beforeEach(() => { fixture.api.mockReset(); });
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  container?.remove();
});

describe("telegram pair helpers", () => {
  it("normalizes bare and wrapped pair answers, and reads the code from the link", () => {
    expect(normalizePair(PAIR)).toEqual(PAIR);
    expect(normalizePair({ pair: PAIR })).toEqual(PAIR);
    expect(normalizePair(null)).toBeNull();
    expect(normalizePair({ pair: null })).toBeNull();
    expect(pairCode(PAIR)).toBe("CODE123");
  });

  it("picks the view from status, pair and clock", () => {
    const now = Date.now();
    expect(telegramView("loading", null, null, now)).toBe("loading");
    expect(telegramView("relay-error", null, null, now)).toBe("relay-error");
    expect(telegramView("ready", STATUS, null, now)).toBe("enable");
    expect(telegramView("ready", STATUS, PAIR, now)).toBe("pair");
    expect(telegramView("ready", STATUS, { ...PAIR, expiresAt: new Date(now - 1).toISOString() }, now)).toBe("pair-expired");
    expect(telegramView("ready", { ...STATUS, linked: true }, PAIR, now)).toBe("linked");
  });
});

describe("TelegramSettings", () => {
  it("is scan-only by default: Enable, no token field, then QR and waiting", async () => {
    fixture.api.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/telegram/status") return STATUS;
      if (path === "/api/telegram/enable" && init?.method === "POST") return PAIR;
      throw new Error(`unexpected ${path}`);
    });
    await mount();
    expect(button("Enable Telegram")).toBeTruthy();
    expect(container.querySelector('input[type="password"]')).toBeNull();

    await click("Enable Telegram");
    expect(container.querySelector("svg")).toBeTruthy();
    expect(container.textContent).toContain("Waiting for you to tap Start");
    expect(container.textContent).toContain("CODE123");
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Pairing link"]')?.value).toBe(PAIR.deepLink);
    expect(button("Refresh QR")).toBeTruthy();
    expect(button("Cancel")).toBeTruthy();
  });

  it("shows Relay not set up yet with Retry and Advanced when status fails", async () => {
    fixture.api.mockRejectedValue(new Error("404"));
    await mount();
    expect(container.textContent).toContain("Relay not set up yet");
    expect(button("Retry")).toBeTruthy();
    expect(container.querySelector('input[type="password"]')).toBeNull();

    const advanced = container.querySelector<HTMLButtonElement>('button[aria-label="Advanced: use your own bot"]')!;
    await act(async () => { advanced.click(); });
    expect(container.querySelector('input[type="password"]')).toBeTruthy();
  });

  it("never displays a saved token", async () => {
    let saved = false;
    fixture.api.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/telegram/status") return { ...STATUS, tokenConfigured: saved, botUsername: saved ? "MyBot" : null };
      if (path === "/api/telegram/token" && init?.method === "POST") { saved = true; return {}; }
      if (path === "/api/telegram/pair" && init?.method === "POST") return PAIR;
      throw new Error(`unexpected ${path}`);
    });
    await mount();
    const advanced = container.querySelector<HTMLButtonElement>('button[aria-label="Advanced: use your own bot"]')!;
    await act(async () => { advanced.click(); });
    const input = container.querySelector<HTMLInputElement>('input[type="password"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "123456:FAKE-TOKEN-VALUE");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("Save & enable");
    expect(container.textContent).not.toContain("FAKE-TOKEN-VALUE");
    expect(container.querySelector('input[type="password"]')).toBeNull();
    expect(container.textContent).toContain("Waiting for you to tap Start");
  });

  it("renders the linked panel with toggles, commands and Unlink", async () => {
    fixture.api.mockResolvedValue({
      ...STATUS, enabled: true, linked: true, linkedUsername: "santhosh", botUsername: "SanRemesBot",
    });
    await mount();
    expect(container.textContent).toContain("Linked to @santhosh");
    expect(container.querySelector('button[aria-label="Ping me when it needs me"]')?.getAttribute("aria-checked")).toBe("true");
    expect(container.querySelector('button[aria-label="Ping me on milestones"]')?.getAttribute("aria-checked")).toBe("false");
    for (const command of ["/help", "/status", "/companies", "/needs", "/ask", "/pause", "/resume", "/unlink"]) {
      expect(container.textContent).toContain(command);
    }
    expect(button("Unlink")).toBeTruthy();
    // Relay users have no token to remove.
    expect(button("Remove token")).toBeUndefined();
  });
});
