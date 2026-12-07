// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { TraceListResponse, UsageSummaryResponse } from "@/lib/token-cost";

const summary: UsageSummaryResponse = {
  from: "2026-12-01T00:00:00Z", to: "2026-12-03T00:00:00Z", groupBy: "day",
  groups: [{ key: "day:2026-12-01", label: "2026-12-01", turns: 2, input: 100, output: 50, cachedInput: 0, costUsd: 0.02, unpriced: 0 }],
  total: { key: "total", label: "total", turns: 2, input: 100, output: 50, cachedInput: 0, costUsd: 0.02, unpriced: 0 },
};
const traces: TraceListResponse = {
  from: "2026-12-01T00:00:00Z", to: "2026-12-03T00:00:00Z",
  totals: { durationMs: 10_000, costUsd: 0.02, tokens: 150, input: 100, output: 50 },
  roots: [
    { id: "a", title: "Fix the login", startedAt: 2000, endedAt: 7000, running: false, timed: true, durationMs: 5000, tokens: 150, input: 100, output: 50, costUsd: 0.02 },
    { id: "b", title: "Morning brief", startedAt: 1000, endedAt: 2000, running: false, timed: false, durationMs: 1000, tokens: 10, input: 10, output: 0, costUsd: null },
  ],
};

const apiMock = vi.fn(async (path: string, _init?: RequestInit) => (path.startsWith("/api/usage/traces") ? traces : summary));

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return { ...actual, api: (...args: Parameters<typeof actual.api>) => apiMock(...args) };
});

const { TokenCostDashboard } = await import("./TokenCostDashboard");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";

beforeEach(() => {
  setLocale("en");
  apiMock.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const draw = async (compact = false) => {
  await act(async () => { root.render(createElement(TokenCostDashboard, { compact })); });
};

describe("TokenCostDashboard", () => {
  it("shows totals, overall speed, and each session with its own speed", async () => {
    await draw();
    expect(text()).toContain("Tokens and cost");
    expect(text()).toContain("$0.02");
    expect(text()).toContain("5.0 tok/s");
    expect(text()).toContain("Fix the login");
    expect(text()).toContain("10.0 tok/s");
    expect(text()).toContain("Morning brief");
  });

  it("says a session has no speed when it was never timed", async () => {
    await draw();
    expect(text()).toContain("Not timed");
  });

  it("shows no speed at all when nothing timed was recorded", async () => {
    apiMock.mockImplementation(async (path: string) =>
      path.startsWith("/api/usage/traces") ? { ...traces, totals: { durationMs: 0, costUsd: null, tokens: 0, input: 0, output: 0 } } : summary);
    await draw();
    expect(text()).toContain("No timed turns yet");
  });

  it("says so when there are no sessions", async () => {
    apiMock.mockImplementation(async (path: string) =>
      path.startsWith("/api/usage/traces") ? { ...traces, roots: [], totals: { durationMs: 0, costUsd: null, tokens: 0, input: 0, output: 0 } } : summary);
    await draw();
    expect(text()).toContain("No sessions yet.");
  });

  it("compact hides the session list", async () => {
    await draw(true);
    expect(text()).toContain("$0.02");
    expect(text()).not.toContain("Fix the login");
  });
});
