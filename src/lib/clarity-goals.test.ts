import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.fn();

vi.mock("@/state/store", () => ({ api: (...args: unknown[]) => apiMock(...args) }));

const { loadBotGoals } = await import("./clarity-goals");

const GOAL = { id: "g1", title: "Ship the game", status: "active", createdAt: 1, updatedAt: 2 };

beforeEach(() => {
  apiMock.mockReset();
});

describe("loadBotGoals", () => {
  it("returns the bot's goals", async () => {
    apiMock.mockResolvedValue({ goals: [GOAL] });
    await expect(loadBotGoals("bot-1")).resolves.toEqual([GOAL]);
    expect(apiMock).toHaveBeenCalledExactlyOnceWith("/api/bots/bot-1/goals");
  });

  it("returns an empty list when the server cannot be reached", async () => {
    apiMock.mockRejectedValue(new Error("down"));
    await expect(loadBotGoals("bot-1")).resolves.toEqual([]);
  });

  it("returns an empty list for a malformed payload", async () => {
    apiMock.mockResolvedValueOnce({ goals: "nope" });
    await expect(loadBotGoals("bot-1")).resolves.toEqual([]);
    apiMock.mockResolvedValueOnce({});
    await expect(loadBotGoals("bot-1")).resolves.toEqual([]);
  });

  it("drops goals that fail validation", async () => {
    apiMock.mockResolvedValue({ goals: [GOAL, { id: "bad", title: "No status", createdAt: 1, updatedAt: 2 }, "nope", null] });
    await expect(loadBotGoals("bot-1")).resolves.toEqual([GOAL]);
  });
});
