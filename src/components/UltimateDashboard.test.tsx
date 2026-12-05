// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { Action, AppState } from "@/state/store";

let state: AppState;
let dispatched: Action[] = [];
const apiMock = vi.fn(async (path: string, _init?: RequestInit) => {
  if (path.startsWith("/api/review-queue")) return { now: 20_000, items: [{ id: "q1" }, { id: "q2" }] };
  if (path.startsWith("/api/decision-ledger")) return { now: 20_000, receipts: [{ id: "d1", confirmedAt: null }, { id: "d2", confirmedAt: 1000 }] };
  if (path.startsWith("/api/running")) return { now: 20_000, rows: [{ kind: "turn", id: "r1", botId: "b1", botName: "Ada", title: "Draft", startedAt: 5000, state: "running", threadId: "th1" }], waypoints: [{ id: "w1" }] };
  if (path.startsWith("/api/tasks")) return { version: 1, tasks: [
    { id: "t1", title: "Fix the login", state: "running", approvedTests: ["login works"], testResults: { "login works": "pass" }, history: [], createdAt: 1000, updatedAt: 2000 },
    { id: "t2", title: "Old job", state: "failed", history: [], createdAt: 1000, updatedAt: 2000 },
  ] };
  if (path.startsWith("/api/usage/traces")) return {
    from: "2026-12-01T00:00:00Z", to: "2026-12-03T00:00:00Z",
    totals: { durationMs: 10_000, costUsd: 0.02, tokens: 150, input: 100, output: 50 },
    roots: [{ id: "a", title: "Fix the login", startedAt: 2000, endedAt: 7000, running: false, timed: true, durationMs: 5000, tokens: 150, input: 100, output: 50, costUsd: 0.02 }],
  };
  return {
    from: "2026-12-01T00:00:00Z", to: "2026-12-03T00:00:00Z", groupBy: "day",
    groups: [], total: { key: "total", label: "total", turns: 2, input: 100, output: 50, cachedInput: 0, costUsd: 0.02, unpriced: 0 },
  };
});

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state, dispatch: (action: Action) => { dispatched.push(action); } }),
    api: (...args: Parameters<typeof actual.api>) => apiMock(...args),
  };
});

const { UltimateDashboard } = await import("./UltimateDashboard");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const cards = () => [...host.querySelectorAll("[data-dashboard-card]")];

beforeEach(() => {
  setLocale("en");
  state = { ...initialState, routines: [], routineRuns: [] };
  dispatched = [];
  apiMock.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const draw = async () => {
  await act(async () => { root.render(createElement(UltimateDashboard)); });
};

describe("UltimateDashboard", () => {
  it("renders sixteen cards across four groups", async () => {
    await draw();
    expect(cards()).toHaveLength(16);
    expect(text()).toContain("Approvals");
    expect(text()).toContain("Jobs");
    expect(text()).toContain("Usage");
    expect(text()).toContain("Activity");
  });

  it("hosts the cost dashboard instead of rebuilding it", async () => {
    await draw();
    expect(host.querySelector("[data-testid='token-cost-dashboard']")).not.toBeNull();
    expect(text()).toContain("Tokens and cost");
    expect(text()).toContain("5.0 tok/s");
  });

  it("counts approvals, live work and tasks from the live reads", async () => {
    await draw();
    const body = text();
    expect(body).toContain("Waiting for review");
    expect(body).toContain("Decisions to confirm");
    expect(body).toContain("0 queued · 1 running · 0 done · 1 failed");
  });

  it("shows honest empty states where there is no data source", async () => {
    await draw();
    expect(text()).toContain("No pairing requests are tracked yet");
    expect(text()).toContain("Open a running job to see its finish-time range");
    expect(text()).toContain("No runs recorded yet");
  });

  it("opens Needs You from an approvals card", async () => {
    await draw();
    const button = cards().find((card) => card.textContent?.includes("Waiting for review")) ?? null;
    expect(button?.tagName).toBe("BUTTON");
    await act(async () => { (button as HTMLElement).click(); });
    expect(dispatched).toContainEqual({ type: "showNeedsYou" });
  });
});
