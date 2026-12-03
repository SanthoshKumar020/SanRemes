import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { delegationGateFor, setDelegationGate } from "./delegation-gate.ts";

function dir(): string {
  return mkdtempSync(join(tmpdir(), "sanremes-delegation-gate-"));
}

describe("delegation gate", () => {
  it("is off unless the person turns it on", () => {
    const dataDir = dir();
    expect(delegationGateFor("bot-1", dataDir)).toBe("off");
    expect(setDelegationGate("bot-1", "ask", dataDir)).toBe(true);
    expect(delegationGateFor("bot-1", dataDir)).toBe("ask");
    expect(delegationGateFor("bot-2", dataDir)).toBe("off");
  });

  it("turns off again, and forgets the bot", () => {
    const dataDir = dir();
    setDelegationGate("bot-1", "ask", dataDir);
    expect(setDelegationGate("bot-1", "off", dataDir)).toBe(true);
    expect(delegationGateFor("bot-1", dataDir)).toBe("off");
  });

  it("refuses an unusable bot id or mode", () => {
    const dataDir = dir();
    expect(setDelegationGate("", "ask", dataDir)).toBe(false);
    expect(setDelegationGate("x".repeat(129), "ask", dataDir)).toBe(false);
    expect(setDelegationGate("bot-1", "maybe" as never, dataDir)).toBe(false);
    expect(delegationGateFor("bot-1", dataDir)).toBe("off");
  });

  it("survives a corrupt file by starting off", () => {
    const dataDir = dir();
    writeFileSync(join(dataDir, "delegation-gate.json"), "[1,2");
    expect(delegationGateFor("bot-1", dataDir)).toBe("off");
    expect(setDelegationGate("bot-1", "ask", dataDir)).toBe(true);
  });
});
