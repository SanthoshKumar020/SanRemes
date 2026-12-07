import { describe, expect, it } from "vitest";

import {
  classifyMessage,
  decide,
  deciderRoutesValid,
  DECIDER_COMPLEX_AT,
  DECIDER_READ_CHARS,
  DEFAULT_DECIDER_ROUTES,
} from "./decider.ts";

describe("classifyMessage", () => {
  it("routes greetings and single fact questions simple", () => {
    expect(classifyMessage("hello")).toMatchObject({ route: "simple" });
    expect(classifyMessage("what is the capital of France?").route).toBe("simple");
    expect(classifyMessage("is the build done yet?").route).toBe("simple");
    expect(classifyMessage("").route).toBe("simple");
  });

  it("routes rebuild, debug, and planning asks complex", () => {
    expect(classifyMessage("refactor the auth module to use sessions").route).toBe("complex");
    expect(classifyMessage("debug why the login fails on retry").route).toBe("complex");
    expect(classifyMessage("design a plan to migrate the database").route).toBe("complex");
    expect(classifyMessage("research the best free vector database and compare options").route).toBe("complex");
  });

  it("treats code blocks and numbered steps as complex signals", () => {
    expect(classifyMessage("explain this:\n```ts\nconst x = 1;\n```").route).toBe("complex");
    expect(classifyMessage("do these:\n1. open the file\n2. change the port\n3. restart the server").route).toBe("complex");
  });

  it("reads at most 2,000 characters: a complex word past the cut does not flip the route", () => {
    const padding = "a ".repeat(1100);
    const message = `${padding} refactor everything`;
    expect(message.length).toBeGreaterThan(DECIDER_READ_CHARS);
    const classification = classifyMessage(message);
    expect(classification.readChars).toBe(DECIDER_READ_CHARS);
    expect(classification.route).toBe("simple");
    expect(classifyMessage(`${"a ".repeat(10)} refactor everything`).route).toBe("complex");
  });

  it("exposes its score and signals, with the complex threshold named", () => {
    const classification = classifyMessage("refactor the auth module");
    expect(classification.score).toBeGreaterThanOrEqual(DECIDER_COMPLEX_AT);
    expect(classification.signals).toContain("rebuild word");
  });
});

describe("decide", () => {
  it("returns the route's models in try order, defaults included", () => {
    const simple = decide("hello");
    expect(simple.route).toBe("simple");
    expect(simple.models).toEqual(DEFAULT_DECIDER_ROUTES.simple);
    const complex = decide("refactor the auth module to use sessions");
    expect(complex.route).toBe("complex");
    expect(complex.models).toEqual(DEFAULT_DECIDER_ROUTES.complex);
  });

  it("uses a caller-supplied route table, and falls back to defaults when it is unusable", () => {
    const custom = decide("hello", { simple: ["local-a"], complex: ["cloud-b", "local-c"] });
    expect(custom.models).toEqual(["local-a"]);
    const fallback = decide("hello", { simple: [], complex: ["cloud-b"] });
    expect(fallback.models).toEqual(DEFAULT_DECIDER_ROUTES.simple);
  });
});

describe("deciderRoutesValid", () => {
  it("accepts a table with a model on each route and rejects the rest", () => {
    expect(deciderRoutesValid(DEFAULT_DECIDER_ROUTES)).toBe(true);
    expect(deciderRoutesValid({ simple: ["a"], complex: [] })).toBe(false);
    expect(deciderRoutesValid({ simple: ["a"] })).toBe(false);
    expect(deciderRoutesValid({ simple: [""], complex: ["b"] })).toBe(false);
    expect(deciderRoutesValid(null)).toBe(false);
  });
});
