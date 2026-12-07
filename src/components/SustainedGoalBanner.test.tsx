// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  api: vi.fn(),
  goals: [] as Array<{ botId: string; botName: string; goal: Record<string, unknown> }>,
}));
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return {
    ...original,
    useStore: () => ({ state: { ...original.initialState, bots: [] }, dispatch: vi.fn() }),
    api: fixture.api,
  };
});
vi.mock("@/lib/clarity-goals", () => ({
  useSharedGoals: () => ({ goals: fixture.goals, loading: false }),
}));

import { SustainedGoalBanner } from "./SustainedGoalBanner";

afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

function render() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  return { host, root };
}

it("shows the thread's active sustained goal and completes it", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.goals = [{
    botId: "b1",
    botName: "Bot",
    goal: { id: "g1", title: "Review the tests", status: "active", createdAt: 1, updatedAt: 1, threadId: "t1", runId: "run-1" },
  }];
  fixture.api.mockResolvedValueOnce({});
  const { host, root } = render();
  await act(async () => root.render(createElement(SustainedGoalBanner, { threadId: "t1" })));
  expect(host.textContent).toContain("Review the tests");
  const button = host.querySelector("button")!;
  expect(button.textContent).toBe("Complete");
  await act(async () => button.click());
  expect(fixture.api).toHaveBeenCalledWith("/api/bots/b1/goals/g1", {
    method: "PATCH",
    body: JSON.stringify({ status: "done", recap: "Closed by you." }),
  });
  await act(async () => root.unmount());
});

it("renders nothing when the thread has no active sustained goal", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.goals = [{
    botId: "b1",
    botName: "Bot",
    goal: { id: "g1", title: "Review the tests", status: "done", createdAt: 1, updatedAt: 1, threadId: "t1", runId: "run-1" },
  }];
  const { host, root } = render();
  await act(async () => root.render(createElement(SustainedGoalBanner, { threadId: "t1" })));
  expect(host.textContent).toBe("");
  await act(async () => root.unmount());
});
