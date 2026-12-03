// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { Action, AppState } from "@/state/store";
import type { RunningTasksPayload } from "@/lib/running-tasks";

let state: AppState;
let dispatched: Action[] = [];
const apiMock = vi.fn(async (..._args: unknown[]) => ({ now: 20_000, rows: [] }) as RunningTasksPayload);

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state, dispatch: (action: Action) => { dispatched.push(action); } }),
    api: (...args: Parameters<typeof actual.api>) => apiMock(...args),
  };
});

const { LiveWorkerPanel } = await import("./LiveWorkerPanel");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";

beforeEach(async () => {
  setLocale("en");
  state = initialState;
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
  await act(async () => { root.render(createElement(LiveWorkerPanel)); });
};

const payload = (rows: RunningTasksPayload["rows"]): RunningTasksPayload => ({ now: 20_000, rows });

describe("LiveWorkerPanel", () => {
  it("shows each helper's task and current detail with elapsed time", async () => {
    apiMock.mockResolvedValue(payload([
      { kind: "turn", id: "r1", botId: "b1", botName: "Ada", title: "Draft the reply", detail: "Writing index.html", startedAt: 5000, state: "running", threadId: "th1" },
      { kind: "routine", id: "r2", botId: "b2", botName: "Dev", title: "Morning brief", startedAt: 1000, state: "waiting" },
    ]));
    await draw();
    expect(text()).toContain("Ada");
    expect(text()).toContain("Draft the reply");
    expect(text()).toContain("Writing index.html");
    expect(text()).toContain("15s");
    expect(text()).toContain("Dev");
    expect(text()).toContain("Morning brief");
  });

  it("says so when nothing is running", async () => {
    apiMock.mockResolvedValue(payload([]));
    await draw();
    expect(text()).toContain("Nothing is running right now.");
  });

  it("opens the helper's chat when its row is clicked", async () => {
    apiMock.mockResolvedValue(payload([
      { kind: "turn", id: "r1", botId: "b1", botName: "Ada", title: "Draft the reply", startedAt: 5000, state: "running", threadId: "th1" },
    ]));
    await draw();
    const button = [...host.querySelectorAll("button")].find((one) => one.textContent?.includes("Ada")) ?? null;
    expect(button).not.toBeNull();
    await act(async () => { button!.click(); });
    expect(dispatched).toContainEqual({ type: "switchTask", botId: "b1", threadId: "th1" });
  });
});
