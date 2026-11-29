// @vitest-environment happy-dom
import { act, createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Action, AppState, Bot } from "@/state/store";

let state: AppState;
let dispatched: Action[] = [];
const apiMock = vi.fn(async (..._args: unknown[]) => ({}));
const calls: Array<{ path: string; options?: unknown }> = [];

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state, dispatch: (action: Action) => { dispatched.push(action); } }),
    api: (...args: Parameters<typeof actual.api>) => apiMock(...args),
  };
});
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => true }));

const { WatchSection } = await import("./WatchSection");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const bot: Bot = {
  id: "b1", threadId: "t1", name: "Ada", title: "", description: "",
  color: "blue", notifications: false, unread: false, busy: false, messages: [], section: "",
  modelSelection: { instanceId: "claude", model: "fake" },
} as unknown as Bot;

const routine = {
  id: "r1", name: "Morning check", botId: "b1", enabled: true, checks: [],
  prompt: "Check the page", target: "bot", runOn: "sanremes",
  schedule: { type: "daily", at: 540 }, durationMinutes: 30, nextRunAt: Date.now() + 3600_000, createdAt: 1, updatedAt: 1,
};

const watch = {
  id: "w1", name: "Pricing", url: "https://example.com/pricing", routineId: "r1",
  digest: "abc", lastCheckedAt: null, lastChangedAt: null,
};

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  dispatched = [];
  calls.length = 0;
  apiMock.mockReset();
  apiMock.mockImplementation(async (...args: unknown[]) => {
    const path = args[0] as string;
    const options = args[1] as { method?: string } | undefined;
    calls.push({ path, options });
    if (typeof path === "string" && path.includes("/browser-watches")) {
      if (options && options.method === "POST") return { watches: [watch] };
      return { watches: [watch] };
    }
    if (typeof path === "string" && path.includes("/api/routines/")) return { routine: { ...routine, checks: ["browser"] } };
    return {};
  });
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

function setInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  flushSync(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function renderSection() {
  state = { ...initialState, bots: [bot], routines: [routine as never] };
  await act(async () => {
    root.render(createElement(WatchSection));
  });
  await act(async () => {
    await Promise.resolve();
  });
}

describe("WatchSection", () => {
  it("lists watches with their routine and check state", async () => {
    await renderSection();
    expect(host.textContent).toContain("Pricing");
    expect(host.textContent).toContain("https://example.com/pricing");
    expect(host.textContent).toContain("Morning check");
    expect(host.textContent).toContain("Not checked yet");
  });

  it("says the routine does not check pages yet", async () => {
    await renderSection();
    expect(host.textContent).toContain("does not check pages yet");
  });

  it("adds a watch, turning the page check on for its routine first", async () => {
    await renderSection();
    const name = host.querySelector("#clarity-watch-name") as HTMLInputElement;
    const url = host.querySelector("#clarity-watch-url") as HTMLInputElement;
    setInput(name, "Pricing");
    setInput(url, "https://example.com/pricing");
    const add = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Add watch"));
    expect(add).toBeDefined();
    await act(async () => {
      add!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {
      await Promise.resolve();
    });
    const patch = calls.find((call) => call.path === "/api/routines/r1");
    expect(patch).toBeDefined();
    expect(JSON.stringify(patch!.options)).toContain("browser");
    const post = calls.find((call) => call.path === "/api/bots/b1/browser-watches" && (call.options as { method?: string } | undefined)?.method === "POST");
    expect(post).toBeDefined();
    expect(JSON.stringify(post!.options)).toContain("Pricing");
    expect(dispatched).toContainEqual(expect.objectContaining({ type: "routinePatched" }));
  });

  it("shows one line when there are no watches", async () => {
    apiMock.mockImplementation(async (...args: unknown[]) => {
      const path = args[0] as string;
      if (typeof path === "string" && path.includes("/browser-watches")) return { watches: [] };
      return {};
    });
    await renderSection();
    expect(host.textContent).toContain("No page watches yet");
  });
});

describe("WatchSection templates", () => {
  const useButton = (name: string) => {
    const row = [...host.querySelectorAll("li")].find((entry) => entry.textContent?.includes(name));
    expect(row, `template row ${name}`).toBeDefined();
    return row!.querySelector("button")!;
  };

  it("lists the ready-made rules", async () => {
    await renderSection();
    expect(host.textContent).toContain("Ready-made rules");
    for (const label of ["Watch a page for changes", "Watch my inbox", "Watch a price", "Watch a job posting"]) {
      expect(host.textContent).toContain(label);
    }
  });

  it("enables the inbox rule in one tap", async () => {
    await renderSection();
    await act(async () => {
      useButton("Watch my inbox").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {
      await Promise.resolve();
    });
    const post = calls.find((call) => call.path === "/api/bots/b1/browser-watches" && (call.options as { method?: string } | undefined)?.method === "POST");
    expect(post).toBeDefined();
    expect(JSON.stringify(post!.options)).toContain("Watch my inbox");
    expect(JSON.stringify(post!.options)).toContain("https://mail.google.com/mail/u/0/#inbox");
  });

  it("prefills the name for a rule that still needs its page address, and adds nothing yet", async () => {
    await renderSection();
    await act(async () => {
      useButton("Watch a page for changes").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect((host.querySelector("#clarity-watch-name") as HTMLInputElement).value).toBe("Watch a page for changes");
    expect((host.querySelector("#clarity-watch-url") as HTMLInputElement).value).toBe("");
    expect(calls.some((call) => (call.options as { method?: string } | undefined)?.method === "POST")).toBe(false);
  });
});
