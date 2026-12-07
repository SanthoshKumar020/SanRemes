import { describe, expect, it } from "vitest";

import { branchPrompt, listReplaySteps, parseReplaySteps } from "./session-replay";

describe("parseReplaySteps", () => {
  it("keeps the action, time, outcome and screenshot of each step, oldest first", () => {
    expect(
      parseReplaySteps({
        steps: [
          { step: 2, at: 2000, action: "Clicked the pricing link", ok: true, imageUrl: "/api/threads/t1/evidence/g1/step-000002.jpg" },
          { step: 1, at: 1000, action: "Opened example.com", ok: true, imageUrl: "/api/threads/t1/evidence/g1/step-000001.jpg" },
          { step: 3, at: 3000, action: "Filled the search box", ok: false, imageUrl: null },
        ],
      }),
    ).toEqual([
      { step: 1, at: 1000, action: "Opened example.com", ok: true, imageUrl: "/api/threads/t1/evidence/g1/step-000001.jpg" },
      { step: 2, at: 2000, action: "Clicked the pricing link", ok: true, imageUrl: "/api/threads/t1/evidence/g1/step-000002.jpg" },
      { step: 3, at: 3000, action: "Filled the search box", ok: false, imageUrl: null },
    ]);
  });

  it("rejects a list that is not a list of steps", () => {
    expect(parseReplaySteps({})).toBeNull();
    expect(parseReplaySteps({ steps: [{ step: 1, at: 1 }] })).toBeNull();
    expect(parseReplaySteps({ steps: [{ step: 1, at: 1, action: "Opened a page", ok: true, imageUrl: 7 }] })).toBeNull();
  });
});

describe("listReplaySteps", () => {
  it("asks the evidence list for the thread, up to 500 steps", async () => {
    const seen: string[] = [];
    const steps = await listReplaySteps("t1", async (path) => {
      seen.push(path);
      return { steps: [{ step: 1, at: 1000, action: "Opened example.com", ok: true, imageUrl: null }] };
    });
    expect(seen).toEqual(["/api/threads/t1/evidence?limit=500"]);
    expect(steps).toHaveLength(1);
  });

  it("fails plainly when the list is not a list of steps", async () => {
    await expect(listReplaySteps("t1", async () => ({ steps: "nope" }))).rejects.toThrow("does not understand");
  });
});

describe("branchPrompt", () => {
  it("names the step and what it did", () => {
    expect(branchPrompt({ step: 2, at: 2000, action: "Clicked the pricing link", ok: true, imageUrl: null })).toBe(
      "Continue from step 2: Clicked the pricing link",
    );
  });
});
