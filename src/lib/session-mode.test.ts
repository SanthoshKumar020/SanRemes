import { describe, expect, it } from "vitest";

import { SESSION_MODES, isSessionMode, sessionModeLabelKey } from "./session-mode";

describe("isSessionMode", () => {
  it("accepts only the four modes the route accepts", () => {
    for (const mode of ["normal", "read-only", "debug", "plan"]) expect(isSessionMode(mode)).toBe(true);
    for (const value of ["", "ask", "loud", null, undefined, 3]) expect(isSessionMode(value)).toBe(false);
    expect(SESSION_MODES).toEqual(["normal", "read-only", "debug", "plan"]);
  });
});

describe("sessionModeLabelKey", () => {
  it("names each mode for the menu", () => {
    expect(sessionModeLabelKey("normal")).toBe("chat.turnMode.normal");
    expect(sessionModeLabelKey("read-only")).toBe("chat.turnMode.ask");
    expect(sessionModeLabelKey("debug")).toBe("chat.turnMode.debug");
    expect(sessionModeLabelKey("plan")).toBe("chat.turnMode.plan");
  });
});
