// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { EngineLimit } from "../../shared/limit-reset";

const fixture = vi.hoisted(() => ({ dispatch: vi.fn(), openBotSettings: vi.fn(), api: vi.fn(async (..._args: unknown[]) => ({})) }));
vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return { ...actual, useStore: () => ({ dispatch: fixture.dispatch }), api: (...args: unknown[]) => fixture.api(...args) };
});
vi.mock("./bot-panel/panel-link", () => ({ openBotSettings: (...args: unknown[]) => fixture.openBotSettings(...args) }));

const { setLocale } = await import("@/lib/i18n");
const limits = await import("@/lib/limit-resets");
const { ComposerLimitWarning } = await import("./ComposerLimitWarning");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.now();
const RESET = NOW + 5 * 3_600_000;
const engine = (used: number | null, blocked = false): EngineLimit =>
  ({ engine: "claude", name: "Claude", driver: "claude", window: "5-hour", usedPercent: used, resetsAt: RESET, blocked });

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const button = (label: string) =>
  [...host.querySelectorAll("button")].find((node) => node.textContent?.trim() === label) ?? null;
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};
function render(engineId: string | undefined) {
  flushSync(() => root.render(createElement(ComposerLimitWarning, { engine: engineId })));
}

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  fixture.dispatch.mockReset();
  fixture.openBotSettings.mockReset();
  fixture.api.mockReset();
  fixture.api.mockResolvedValue({});
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  const { act } = await import("react");
  await act(async () => root.unmount());
  host.remove();
});

describe("ComposerLimitWarning", () => {
  it("warns before the limit, with the reset time and a one-click switch", () => {
    limits.rememberLimits({ checkedAt: NOW, engines: [engine(92)] });
    render("claude");
    expect(text()).toContain("Claude: 92% used");
    expect(text()).toContain(limits.resetTime(RESET));
    click(button("Switch AI"));
    expect(fixture.openBotSettings).toHaveBeenCalledWith(fixture.dispatch, "model");
  });

  it("warns at the limit instead of the percent", () => {
    limits.rememberLimits({ checkedAt: NOW, engines: [engine(100, true)] });
    render("claude");
    expect(text()).toContain("Claude: at its limit");
    expect(text()).toContain(limits.resetTime(RESET));
    expect(button("Switch AI")).not.toBeNull();
  });

  it("stays silent while there is plenty left, when the AI reports no usage, and for another engine", () => {
    limits.rememberLimits({ checkedAt: NOW, engines: [engine(40)] });
    render("claude");
    expect(text()).toBe("");
    limits.rememberLimits({ checkedAt: NOW, engines: [engine(null)] });
    render("claude");
    expect(text()).toBe("");
    limits.rememberLimits({ checkedAt: NOW, engines: [engine(92)] });
    render("codex");
    expect(text()).toBe("");
    render(undefined);
    expect(text()).toBe("");
  });
});
