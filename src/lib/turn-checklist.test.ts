import { describe, expect, it } from "vitest";

import { setLocale } from "@/lib/i18n";
import type { Message } from "@/state/store";
import { isLiveTurnRun, turnChecklist, turnSteps } from "./turn-checklist";

const step = (over: Record<string, unknown> = {}): Message => ({
  id: "s1", role: "bot", kind: "activity", text: "", at: 1000, turnId: "t1",
  tool: { name: "Bash", ok: true },
  ...over,
}) as unknown as Message;

const answer = (over: Record<string, unknown> = {}): Message => ({
  id: "a1", role: "bot", kind: "text", text: "Done", at: 2000, turnId: "t1", turnTerminal: true,
  ...over,
}) as unknown as Message;

describe("turnSteps", () => {
  it("keeps only the turn's own tool steps, in order", () => {
    const steps = turnSteps([
      step({ id: "s1" }),
      step({ id: "s2", turnId: "t2" }),
      step({ id: "s3", tool: { name: "Read", ok: true } }),
      answer(),
    ], "t1");
    expect(steps.map((message) => message.id)).toEqual(["s1", "s3"]);
  });

  it("returns nothing without a turn", () => {
    expect(turnSteps([step()], undefined)).toEqual([]);
  });
});

describe("isLiveTurnRun", () => {
  it("is live while the chat is busy and the turn has no answer", () => {
    expect(isLiveTurnRun([step()], [step()], true)).toBe(true);
  });

  it("is not live once the turn's answer arrives", () => {
    expect(isLiveTurnRun([step()], [step(), answer()], true)).toBe(false);
  });

  it("is not live when the chat is idle", () => {
    expect(isLiveTurnRun([step()], [step()], false)).toBe(false);
  });

  it("is not live without steps or without a turn", () => {
    expect(isLiveTurnRun([], [step()], true)).toBe(false);
    expect(isLiveTurnRun([step({ turnId: undefined })], [step()], true)).toBe(false);
  });
});

describe("turnChecklist", () => {
  it("counts done, failed and the running step", () => {
    setLocale("en");
    const data = turnChecklist([
      step({ id: "s1" }),
      step({ id: "s2", tool: { name: "Read", ok: false } }),
      step({ id: "s3", tool: { name: "Write", ok: undefined } }),
    ]);
    expect(data.done).toBe(1);
    expect(data.failed).toBe(1);
    expect(data.total).toBe(3);
    expect(data.active?.id).toBe("s3");
    expect(data.steps.map((item) => item.status)).toEqual(["done", "failed", "active"]);
    expect(data.steps[0]?.label).toBe("Run a command");
  });

  it("is empty with no steps", () => {
    const data = turnChecklist([]);
    expect(data).toEqual({ steps: [], done: 0, total: 0, failed: 0, active: undefined });
  });
});
