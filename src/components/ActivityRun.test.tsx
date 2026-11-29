import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import type { Message } from "@/state/store";

const mode = vi.hoisted(() => ({ power: false }));
vi.mock("@/lib/interface-mode", () => ({ usePowerMode: () => mode.power }));

const { ActivityRun } = await import("./ActivityRun");

afterEach(() => {
  mode.power = false;
});

const step = (over: Record<string, unknown> = {}): Message => ({
  id: "s1", role: "bot", kind: "activity", text: "", at: 1000,
  tool: { name: "Bash", label: "Run a command", ok: true },
  ...over,
}) as unknown as Message;

const render = (messages: Message[]) =>
  renderToStaticMarkup(createElement(ActivityRun, { messages, children: null }));

describe("ActivityRun", () => {
  it("a finished run reads its steps and how long it took", () => {
    setLocale("en");
    const html = render([
      step({ id: "s1", at: 1000 }),
      step({ id: "s2", at: 30000, tool: { name: "Read", label: "Read a file", ok: true } }),
    ]);
    expect(html).toContain("2 steps");
    expect(html).toContain("Worked for 29s");
  });

  it("a run with no measurable span shows steps without a duration", () => {
    setLocale("en");
    const html = render([step({ id: "s1", at: 1000 }), step({ id: "s2", at: 1000 })]);
    expect(html).toContain("2 steps");
    expect(html).not.toContain("Worked");
  });
});
