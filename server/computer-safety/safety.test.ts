import { describe, expect, it } from "vitest";

import { hostControlGrantedRow } from "./safety.ts";

describe("hostControlGrantedRow", () => {
  it("names the computer, the take, and the changed field — and nothing secret", () => {
    const row = hostControlGrantedRow("comp-1");
    expect(row).toEqual({
      category: "config",
      action: "computer.hostControl.take",
      target: { kind: "team-computer", id: "comp-1" },
      changed: ["control"],
      after: { control: "held" },
    });
    expect(JSON.stringify(row)).not.toMatch(/lease|token|secret/i);
  });
});
